defmodule RockcutApi.Production.RepairLineNames do
  @moduledoc """
  D72 Stop 0, task 7092: the one-time repair for History lines written
  under a swapped hop's old name.

  Before D72 a turn's own hop (Change… → another hop, this turn) kept the
  batch line's hop name, so `checked`, `corrected` and `unchecked` turn
  events stored the old name ("Checked Hop B T90 Pellet: 2 lb (2 from
  HA3)") while the check drew the new hop's lot. A copy line itself stores
  no name (it is read from its ingredient or product each time), so the
  stored names are only in those events' payloads.

  A row is wrong when every lot the event names belongs to one hop
  (ingredient + form) and the event's `line` names another; its `line`
  becomes that hop's name. Only those rows, nothing else in the payload.
  Idempotent: a second run finds none.

  **Dry run by default** (`dry_run: false` writes, in one `BEGIN IMMEDIATE`
  transaction).
  """
  import Ecto.Query, only: [from: 2]

  alias RockcutApi.Repo
  alias RockcutApi.Brewing.{BrewTurn, IngredientCategory, IngredientLot}
  alias RockcutApi.Production.TurnEvent

  @kinds ~w(checked corrected unchecked)

  @doc """
  `{:ok, %{dry_run, rows: [%{event_id, batch_id, turn, kind, from, to}]}}`:
  the rows changed (or, in a dry run, the rows that would change).
  """
  def run(opts \\ []) do
    dry_run = Keyword.get(opts, :dry_run, true)

    Repo.transaction(
      fn ->
        events =
          Repo.all(
            from(e in TurnEvent,
              join: t in BrewTurn,
              on: t.id == e.brew_turn_id,
              where: e.kind in @kinds,
              order_by: e.id,
              select: {e, t.batch_id, t.turn_number}
            )
          )

        names = hop_names(Enum.flat_map(events, fn {e, _, _} -> lot_ids(e) end))

        rows =
          for {e, batch_id, n} <- events,
              to = expected(e, names),
              to != nil and e.payload["line"] != to do
            unless dry_run do
              e
              |> Ecto.Changeset.change(payload: Map.put(e.payload, "line", to))
              |> Repo.update!()
            end

            %{
              event_id: e.id,
              batch_id: batch_id,
              turn: n,
              kind: e.kind,
              from: e.payload["line"],
              to: to
            }
          end

        %{dry_run: dry_run, rows: rows}
      end,
      mode: :immediate
    )
  end

  @doc "The report in plain lines (ids and hop names only)."
  def format({:ok, %{dry_run: dry, rows: rows}}) do
    head =
      "#{if dry, do: "Dry run: would change", else: "Changed"} #{length(rows)} History line(s)."

    Enum.join(
      [
        head
        | Enum.map(
            rows,
            &"  event #{&1.event_id} (batch #{&1.batch_id} turn #{&1.turn}, #{&1.kind}): #{&1.from} → #{&1.to}"
          )
      ],
      "\n"
    )
  end

  def format({:error, reason}), do: "Not run: #{inspect(reason)}"

  # The hop every lot of the event belongs to (nil: none, mixed, or not a hop).
  defp expected(e, names) do
    case e |> lot_ids() |> Enum.map(&Map.get(names, &1)) |> Enum.uniq() do
      [name] when is_binary(name) -> name
      _ -> nil
    end
  end

  # The lots an event names: a correction's new lots (else its old ones).
  defp lot_ids(%TurnEvent{kind: "corrected", payload: p}) do
    case ids(get_in(p, ["new", "lots"])) do
      [] -> ids(get_in(p, ["old", "lots"]))
      list -> list
    end
  end

  defp lot_ids(%TurnEvent{payload: p}), do: ids(p["lots"])

  defp ids(lots) when is_list(lots), do: for(%{"lot_id" => id} <- lots, is_integer(id), do: id)
  defp ids(_), do: []

  # Each hop lot's name as the turn screen gives it ("Citra T90 Pellet").
  defp hop_names([]), do: %{}

  defp hop_names(lot_ids) do
    Repo.all(
      from(l in IngredientLot,
        join: p in assoc(l, :product),
        join: i in assoc(p, :ingredient),
        left_join: c in IngredientCategory,
        on: c.id == i.category_id,
        left_join: pc in IngredientCategory,
        on: pc.id == c.parent_id,
        where: l.id in ^Enum.uniq(lot_ids) and coalesce(c.key, pc.key) == "hops",
        select: {l.id, i.name, p.form}
      )
    )
    |> Map.new(fn {id, name, form} ->
      {id, Enum.join(Enum.reject([name, form], &is_nil/1), " ")}
    end)
  end
end
