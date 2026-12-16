defmodule RockcutApi.Yeast.Backdating do
  @moduledoc """
  D66 decision 24(b), pure: where yeast added by hand on `on` goes among a
  brink's records. **Backdating is history that never takes over recorded
  entries.**

  A record is `%{id, start, end, open, events}`: `start` its first harvest
  (or add) day, `end` the day it was emptied (nil while it's in the brink),
  `events` every entry and count on it as `%{kind, on}` (`kind` an entry kind
  or `"count"`). A record's span is `start ≤ day < end` (open: no end), so
  yeast added on the day a record was emptied starts after it.

  `place/2` answers:

    * `:new`: no record's span holds the day and none starts after it: an
      ordinary add (an empty brink, or after everything).
    * `{:replaced_by, next, closes_on}`: the day is before a record and in
      no span. The new record is history: it closes the day before the next
      known record starts (`closes_on`), with no question, whatever order
      the records were entered in.
    * `{:ask_replace, record}`: the day is inside the open record's span and
      nothing on it is dated after the day: ask "dumped and replaced".
    * `{:refuse, record, event}`: the day is inside a record's span and
      `event` is the first thing on it dated after the day. `sentence/2`
      words it ("YB2 has a count on 12/10 after this date.").
  """

  @type event :: %{kind: String.t(), on: Date.t()}
  @type yeast_record :: %{
          required(:id) => term(),
          required(:start) => Date.t() | nil,
          required(:end) => Date.t() | nil,
          required(:events) => [event()],
          optional(:open) => boolean()
        }

  @doc "Where yeast added on `on` goes (see the moduledoc)."
  @spec place([yeast_record()], Date.t()) ::
          :new
          | {:replaced_by, yeast_record(), Date.t()}
          | {:ask_replace, yeast_record()}
          | {:refuse, yeast_record(), event()}
  def place(records, %Date{} = on) do
    records = Enum.reject(records, &is_nil(&1.start))

    case Enum.find(records, &inside?(&1, on)) do
      nil ->
        records
        |> Enum.filter(&Date.after?(&1.start, on))
        |> Enum.min_by(& &1.start, Date, fn -> nil end)
        |> case do
          nil -> :new
          next -> {:replaced_by, next, Date.add(next.start, -1)}
        end

      record ->
        case first_after(record, on) do
          nil -> {:ask_replace, record}
          event -> {:refuse, record, event}
        end
    end
  end

  @doc ~S|The refusal: "YB2 has a count on 12/10 after this date."|
  def sentence(brink_name, %{kind: "emptied", on: on}),
    do: "#{brink_name} was emptied on #{on.month}/#{on.day}, after this date."

  def sentence(brink_name, %{kind: kind, on: on}),
    do: "#{brink_name} has #{word(kind)} on #{on.month}/#{on.day} after this date."

  defp inside?(%{start: start, end: finish}, on),
    do: not Date.after?(start, on) and (is_nil(finish) or Date.before?(on, finish))

  # The first event after `on`; a closed record always has one (it was
  # emptied after `on`), even if its closing entry is missing.
  defp first_after(record, on) do
    later =
      record.events
      |> Enum.filter(&Date.after?(&1.on, on))
      |> Enum.min_by(& &1.on, Date, fn -> nil end)

    cond do
      later -> later
      record.end -> %{kind: "emptied", on: record.end}
      true -> nil
    end
  end

  defp word("count"), do: "a count"
  defp word("pitched"), do: "a pitch"
  defp word("dumped"), do: "a dump"
  defp word("adjusted"), do: "a weight change"
  defp word("harvested"), do: "a harvest"
  defp word(other), do: "an entry (#{other})"
end
