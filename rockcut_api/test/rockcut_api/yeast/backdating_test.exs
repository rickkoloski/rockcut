defmodule RockcutApi.Yeast.BackdatingTest do
  @moduledoc "D66 decision 24(b): one test per branch, before any screen (Stop 4 item 7)."
  use ExUnit.Case, async: true

  alias RockcutApi.Yeast.Backdating

  defp d(s), do: Date.from_iso8601!(s)

  defp rec(id, start, finish, events \\ []),
    do: %{
      id: id,
      start: d(start),
      end: finish && d(finish),
      open: is_nil(finish),
      events: Enum.map(events, fn {k, on} -> %{kind: k, on: d(on)} end)
    }

  test "an empty brink: an ordinary add" do
    assert Backdating.place([], d("2026-12-10")) == :new
  end

  test "after every record (the last one emptied): an ordinary add" do
    r =
      rec(1, "2026-11-01", "2026-11-20", [{"harvested", "2026-11-01"}, {"pitched", "2026-11-20"}])

    assert Backdating.place([r], d("2026-12-01")) == :new
    # The day it was emptied is after its span, not inside it.
    assert Backdating.place([r], d("2026-11-20")) == :new
  end

  test "before the open record: closes the day before it starts, no question" do
    open = rec(2, "2026-12-10", nil, [{"harvested", "2026-12-10"}, {"count", "2026-12-12"}])
    assert {:replaced_by, %{id: 2}, closes} = Backdating.place([open], d("2026-12-01"))
    assert closes == d("2026-12-09")
  end

  test "before a closed record, in any entry order: the next record by date, not by id" do
    later = rec(1, "2026-12-01", "2026-12-08", [{"pitched", "2026-12-08"}])
    earlier = rec(5, "2026-11-10", "2026-11-20", [{"pitched", "2026-11-20"}])
    # Between the two (after the earlier one closed): replaced by the later one.
    assert {:replaced_by, %{id: 1}, closes} = Backdating.place([later, earlier], d("2026-11-25"))
    assert closes == d("2026-11-30")
    # Before both: replaced by the earlier one, though it was entered last.
    assert {:replaced_by, %{id: 5}, closes} = Backdating.place([later, earlier], d("2026-11-01"))
    assert closes == d("2026-11-09")
  end

  test "the day before the next record: a record of one day" do
    open = rec(2, "2026-12-10", nil)
    assert {:replaced_by, _, closes} = Backdating.place([open], d("2026-12-09"))
    assert closes == d("2026-12-09")
  end

  test "inside the open record with nothing after the day: ask dumped and replaced" do
    open = rec(2, "2026-12-01", nil, [{"harvested", "2026-12-01"}, {"count", "2026-12-05"}])
    assert {:ask_replace, %{id: 2}} = Backdating.place([open], d("2026-12-08"))
    # An entry on the day itself is not after it.
    assert {:ask_replace, _} = Backdating.place([open], d("2026-12-05"))
    # Its first day is inside it.
    assert {:ask_replace, _} = Backdating.place([rec(3, "2026-12-01", nil)], d("2026-12-01"))
  end

  test "inside a record with a later entry: refused, naming the first one after the day" do
    open =
      rec(2, "2026-12-01", nil, [
        {"harvested", "2026-12-01"},
        {"pitched", "2026-12-14"},
        {"count", "2026-12-10"}
      ])

    assert {:refuse, %{id: 2}, event} = Backdating.place([open], d("2026-12-05"))
    assert event == %{kind: "count", on: d("2026-12-10")}
    assert Backdating.sentence("YB2", event) == "YB2 has a count on 12/10 after this date."
  end

  test "inside a closed record: refused by its closing entry" do
    closed =
      rec(1, "2026-11-01", "2026-11-20", [{"harvested", "2026-11-01"}, {"dumped", "2026-11-20"}])

    assert {:refuse, _, event} = Backdating.place([closed], d("2026-11-10"))
    assert Backdating.sentence("YB1", event) == "YB1 has a dump on 11/20 after this date."

    # Its closing entry missing: still refused (it was emptied after the day).
    bare = rec(1, "2026-11-01", "2026-11-20")
    assert {:refuse, _, event} = Backdating.place([bare], d("2026-11-10"))
    assert Backdating.sentence("YB1", event) == "YB1 was emptied on 11/20, after this date."
  end

  test "a record with no start (a voided one) is left out" do
    assert Backdating.place([%{id: 9, start: nil, end: nil, events: []}], d("2026-12-01")) == :new
  end

  describe "later?/2 and record_start/2 (LEAD 3: by date, the same date by id)" do
    test "by date first, then the tie" do
      assert Backdating.later?({~D[2026-12-12], 1}, {~D[2026-12-10], 9})
      refute Backdating.later?({~D[2026-12-10], 9}, {~D[2026-12-12], 1})
      assert Backdating.later?({~D[2026-12-10], 9}, {~D[2026-12-10], 1})
      refute Backdating.later?({~D[2026-12-10], 1}, {~D[2026-12-10], 9})
      t = ~U[2026-12-10 12:00:00Z]
      # Insert times tie inclusively (a count in the same second counts as since).
      assert Backdating.later?({~D[2026-12-10], t}, {~D[2026-12-10], t})
    end

    test "a record starts at its first harvest, else its insert date" do
      r = %{id: 4, inserted_at: ~U[2026-12-16 09:00:00Z]}

      entries = [
        %{kind: "harvested", occurred_on: ~D[2026-12-09]},
        %{kind: "pitched", occurred_on: ~D[2026-12-01]},
        %{kind: "harvested", occurred_on: ~D[2026-12-05]}
      ]

      assert Backdating.record_start(r, entries) == {~D[2026-12-05], 4}
      assert Backdating.record_start(r, []) == {~D[2026-12-16], 4}
    end
  end

end
