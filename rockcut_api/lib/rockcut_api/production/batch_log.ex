defmodule RockcutApi.Production.BatchLog do
  @moduledoc """
  D66 Stop 5 (spec decision 26, §9 "Log", §11; task 4986): a batch's log
  timeline. `batch_log_entries` stay the batch's own log (notes now, D69's
  readings later); the turns' `turn_events` (brew-day events, corrections,
  hand-overs, readings, pitches) and (D69) the batch's `batch_events`
  (fermentation checks, `source: "batch"`) are merged in, oldest first.

  Times are Denver wall-clock on the way in and out (L2, 4986): a note's
  `at` is `"now"` (the default), `"YYYY-MM-DDTHH:MM"` or `"HH:MM"` (today)
  in Denver, stored as UTC; each entry carries its Denver `date` and
  `time`. The old Log Entry dialog sent the wall-clock time as if it were
  UTC; prod and the local dev database had no entries, so no row is
  corrected.
  """
  import Ecto.Query

  alias RockcutApi.Repo
  alias RockcutApi.Accounts.User
  alias RockcutApi.Brewing.{Batch, BatchLogEntry, BrewTurn}
  alias RockcutApi.Production.TurnEvent
  alias RockcutApi.Scheduling.Recurrence

  @doc """
  The batch's timeline, oldest first: `[%{source: "note" | "turn" | "batch", id, at,
  date, time, turn, kind, payload, text, gravity, temperature, ph, by,
  device}]`. Three queries, whatever the number of turns.
  """
  def timeline(batch_id) do
    entries =
      Repo.all(
        from(e in BatchLogEntry,
          where: e.batch_id == ^batch_id,
          order_by: [e.timestamp, e.id],
          preload: [:entered_by, :device]
        )
      )
      |> Enum.map(&entry/1)

    events =
      Repo.all(
        from(e in TurnEvent,
          join: t in BrewTurn,
          on: t.id == e.brew_turn_id,
          where: t.batch_id == ^batch_id,
          order_by: [e.at, e.id],
          preload: [:by, :device],
          select: {e, t.turn_number}
        )
      )
      |> Enum.map(fn {e, n} -> event(e, n) end)

    # D69 Stop 1: the batch's own events (fermentation checks), one query.
    batch_events =
      Repo.all(
        from(e in RockcutApi.Production.BatchEvent,
          where: e.batch_id == ^batch_id,
          order_by: [e.at, e.id],
          preload: [:by, :device]
        )
      )
      |> Enum.map(&batch_event/1)

    (entries ++ events ++ batch_events)
    |> Enum.sort_by(&{DateTime.to_unix(&1.at), &1.order})
    |> Enum.map(&Map.delete(&1, :order))
  end

  @doc """
  Add a note to the batch's log (`attrs`: `notes`, `at`, `client_id`: a
  repeat answers the first), as `actor` (the
  person; on the brewhouse device the staff code's, `actor.on_device_id`
  the device). `{:ok, entry}`; a blank note, a bad time or a time in the
  future is `{:error, {:invalid, …}}`.
  """
  def add_note(%Batch{} = batch, attrs, %User{} = actor) do
    attrs = Map.new(attrs, fn {k, v} -> {to_string(k), v} end)
    text = if is_binary(attrs["notes"]), do: String.trim(attrs["notes"]), else: ""

    client_id =
      case attrs["client_id"] do
        id when is_binary(id) and id != "" -> String.slice(id, 0, 64)
        _ -> nil
      end

    # D69 QA fix 1 (GAP 10): a note sent again (Save again after a lost
    # answer) with its client id answers the first; nothing new.
    case client_id &&
           Repo.get_by(BatchLogEntry,
             batch_id: batch.id,
             client_id: client_id,
             event_type: "note"
           ) do
      %BatchLogEntry{} = first -> {:ok, Repo.preload(first, [:entered_by, :device])}
      nil -> insert_note(batch, attrs, text, client_id, actor)
    end
  end

  defp insert_note(batch, attrs, text, client_id, actor) do
    with :ok <- if(text == "", do: invalid(:notes, "Write the note first."), else: :ok),
         {:ok, at} <- parse_at(attrs["at"]) do
      %BatchLogEntry{entered_by_id: actor.id, device_id: Map.get(actor, :on_device_id)}
      |> BatchLogEntry.changeset(%{
        batch_id: batch.id,
        timestamp: at,
        event_type: "note",
        notes: text,
        client_id: client_id
      })
      |> Repo.insert()
      |> case do
        {:ok, e} -> {:ok, Repo.preload(e, [:entered_by, :device])}
        other -> other
      end
    end
  end

  @doc """
  A Denver wall-clock time as UTC (4986): `"now"` or blank (now),
  `"YYYY-MM-DDTHH:MM"` (seconds allowed) or `"HH:MM"` (today, Denver). A
  time more than a minute ahead is refused.
  """
  def parse_at(blank) when blank in [nil, "", "now"], do: {:ok, now()}

  def parse_at(value) when is_binary(value) do
    value = String.trim(value)

    naive =
      cond do
        Regex.match?(~r/\A\d{1,2}:\d{2}\z/, value) ->
          with {:ok, t} <- Time.from_iso8601(pad(value) <> ":00"),
               do: NaiveDateTime.new(today(), t)

        Regex.match?(~r/\A\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2})?\z/, value) ->
          value = String.replace(value, " ", "T")
          value = if String.length(value) == 16, do: value <> ":00", else: value
          NaiveDateTime.from_iso8601(value)

        true ->
          :error
      end

    with {:ok, naive} <- naive,
         {:ok, at} <- denver(naive) do
      if DateTime.compare(at, DateTime.add(now(), 60)) == :gt,
        do: invalid(:at, "The time can't be in the future."),
        else: {:ok, at}
    else
      _ -> invalid(:at, "Enter the date and time as YYYY-MM-DD HH:MM.")
    end
  end

  def parse_at(_), do: invalid(:at, "Enter the date and time as YYYY-MM-DD HH:MM.")

  defp pad(<<_h::binary-size(1), ":", _::binary>> = v), do: "0" <> v
  defp pad(v), do: v

  defp denver(naive) do
    case DateTime.from_naive(naive, Recurrence.zone()) do
      {:ok, dt} -> {:ok, utc(dt)}
      {:ambiguous, first, _} -> {:ok, utc(first)}
      {:gap, _, after_gap} -> {:ok, utc(after_gap)}
      _ -> :error
    end
  end

  defp utc(dt), do: dt |> DateTime.shift_zone!("Etc/UTC") |> DateTime.truncate(:second)

  defp today, do: now() |> DateTime.shift_zone!(Recurrence.zone()) |> DateTime.to_date()
  defp now, do: DateTime.utc_now(:second)

  defp invalid(field, sentence), do: {:error, {:invalid, %{field => [sentence]}}}

  ## JSON shapes

  @doc false
  def entry(%BatchLogEntry{} = e) do
    %{
      source: "note",
      id: e.id,
      order: 0,
      at: e.timestamp,
      turn: nil,
      kind: e.event_type,
      payload: %{},
      text: e.notes,
      gravity: e.gravity,
      temperature: e.temperature,
      ph: e.ph,
      by: person(e.entered_by),
      device: name(e.device)
    }
    |> with_clock()
  end

  defp event(%TurnEvent{} = e, n) do
    %{
      source: "turn",
      id: e.id,
      order: 1,
      at: e.at,
      turn: n,
      kind: e.kind,
      payload: e.payload,
      # D72 (decision 30): the turn History's sentence.
      text: RockcutApi.Production.TurnSentences.text(e),
      gravity: nil,
      temperature: nil,
      ph: nil,
      by: person(e.by),
      device: name(e.device)
    }
    |> with_clock()
  end

  defp batch_event(%RockcutApi.Production.BatchEvent{} = e) do
    %{
      source: "batch",
      id: e.id,
      order: 2,
      at: e.at,
      turn: nil,
      kind: e.kind,
      payload: e.payload,
      text: RockcutApi.Production.TurnSentences.text(e),
      # D69 Stop 3 (decision 17): a reading's or FG's sentence in SG, for a
      # viewer whose unit is SG (nil: the same in either unit).
      text_sg:
        if(RockcutApi.Production.TurnSentences.gravity_kind?(e.kind),
          do: RockcutApi.Production.TurnSentences.text(e.kind, e.payload, :sg)
        ),
      gravity: nil,
      temperature: nil,
      ph: nil,
      by: person(e.by),
      device: name(e.device)
    }
    |> with_clock()
  end

  @doc false
  def with_clock(%{at: %DateTime{} = at} = m) do
    local = DateTime.shift_zone!(at, Recurrence.zone())
    Map.merge(m, %{date: DateTime.to_date(local), time: Calendar.strftime(local, "%H:%M")})
  end

  def with_clock(m), do: Map.merge(m, %{date: nil, time: nil})

  defp person(%User{id: id, name: name}), do: %{id: id, name: name}
  defp person(_), do: nil

  defp name(%User{name: name}), do: name
  defp name(_), do: nil
end
