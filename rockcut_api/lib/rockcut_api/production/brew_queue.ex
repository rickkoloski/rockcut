defmodule RockcutApi.Production.BrewQueue do
  @moduledoc """
  D66 spec §5.1, "Added at the gate" (Matt, 2026-12-16): what the Brew
  buttons open.

    * `next_turn/1`: a batch's next unfinished turn (`%{number, status}`), or
      nil when every turn is finished. A batch with no recipe has one turn,
      whose row is made when it starts (L8).
    * `list/1`: the Brewery Dashboard's Brew card: `today`, the batches whose
      brew day is today (and the day before or after, for an early or late
      brew), and `others`, every other planned or brewing batch with a turn
      left, by brew day. Never a pencilled batch, a split's part (its parent
      brews), a batch checked off with No brew record, or one whose brew-day
      steps are all done.

  Three queries whatever the number of batches: the batches, their brew-day
  steps and their turns.
  """
  import Ecto.Query

  alias RockcutApi.{Repo, Tasks}
  alias RockcutApi.Brewing.{Batch, Brand, BrewTurn}
  alias RockcutApi.Production.{Batches, Step, StepType}

  @doc "Days either side of a brew day on which Brew is offered."
  def window_days, do: 1

  @doc "Whether `today` is within a brew day's window (`days` is the batch's brew-day dates)."
  def in_window?(days, %Date{} = today) when is_list(days) do
    Enum.any?(days, fn d -> abs(Date.diff(today, d)) <= window_days() end)
  end

  @doc "The batch's next unfinished turn, or nil (`%{number, status}`)."
  def next_turn(%Batch{} = batch) do
    turns =
      Repo.all(
        from(t in BrewTurn, where: t.batch_id == ^batch.id, select: {t.turn_number, t.status})
      )

    next_of(batch, turns)
  end

  @doc false
  def next_of(%Batch{} = batch, turns) do
    total = max(batch.turns || 1, Enum.max([0 | Enum.map(turns, &elem(&1, 0))]))
    status = Map.new(turns)

    Enum.find_value(1..total//1, fn n ->
      case Map.get(status, n, "not_started") do
        "finished" -> nil
        s -> %{number: n, status: s}
      end
    end)
  end

  @doc "The Dashboard's Brew card (see the moduledoc)."
  def list(%Date{} = today \\ Tasks.today()) do
    batches =
      Repo.all(
        from(b in Batch,
          where:
            b.status in ["planned", "brewing"] and b.pencilled == false and
              is_nil(b.split_parent_id),
          preload: [brand: ^from(br in Brand, select: struct(br, [:id, :name]))]
        )
      )

    ids = Enum.map(batches, & &1.id)

    steps =
      Repo.all(
        from(s in Step,
          join: t in StepType,
          on: t.id == s.step_type_id,
          where: s.batch_id in ^ids and t.behavior == "brew",
          order_by: s.id,
          select: {s.batch_id, s.due_on, s.done_on, s.no_brew_record}
        )
      )
      |> Enum.group_by(&elem(&1, 0))

    turns =
      Repo.all(
        from(t in BrewTurn,
          where: t.batch_id in ^ids,
          select: {t.batch_id, t.turn_number, t.status}
        )
      )
      |> Enum.group_by(&elem(&1, 0), fn {_, n, s} -> {n, s} end)

    pnums = Batches.p_numbers()

    rows =
      for b <- batches,
          brew = Map.get(steps, b.id, []),
          brew != [],
          not Enum.any?(brew, fn {_, _, _, no_record} -> no_record end),
          not Enum.all?(brew, fn {_, _, done, _} -> done != nil end),
          next = next_of(b, Map.get(turns, b.id, [])),
          next != nil do
        days = brew |> Enum.map(&elem(&1, 1)) |> Enum.reject(&is_nil/1)

        %{
          batch_id: b.id,
          label: Batches.number_label(b, pnums),
          brand: b.brand && b.brand.name,
          status: b.status,
          brew_date: Enum.min(days, Date, fn -> nil end),
          turns: b.turns || 1,
          next_turn: next.number,
          next_status: next.status,
          in_window: in_window?(days, today)
        }
      end
      |> Enum.sort_by(&{&1.brew_date || ~D[9999-12-31], &1.batch_id}, fn {d1, i1}, {d2, i2} ->
        case Date.compare(d1, d2) do
          :lt -> true
          :gt -> false
          :eq -> i1 <= i2
        end
      end)

    {now, rest} = Enum.split_with(rows, & &1.in_window)
    %{today: now, others: rest}
  end
end
