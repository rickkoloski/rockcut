defmodule RockcutApi.Fermentation.D73AbvTest do
  @moduledoc """
  D73 §5: the actual and listed ABV rules on their own (`Fermentation.Abv`):
  the spec's table, every tenth, rounding, each row of the listed table, and
  the events' sentences. No database.
  """
  use ExUnit.Case, async: true

  alias RockcutApi.Brewing.Batch
  alias RockcutApi.Fermentation.Abv
  alias RockcutApi.Production.TurnSentences

  defp d(nil), do: nil
  defp d(x), do: Decimal.new(to_string(x))

  defp batch(fields) do
    fields =
      Map.new(fields, fn {k, v} ->
        if k in [:fg_abv, :actual_abv, :recorded_abv, :listed_abv, :listed_abv_actual],
          do: {k, d(v)},
          else: {k, v}
      end)

    struct(Batch, Map.merge(%{status: "fermenting"}, fields))
  end

  defp listed(fields, target \\ "5.0", tol \\ "0.3", opts \\ []),
    do: Abv.listed(batch(fields), d(target), d(tol), opts)

  describe "the actual ABV" do
    test "the recorded one, else Set FG's, else the one typed before D69" do
      assert Abv.actual(batch(fg_abv: "7.4", actual_abv: "6.0", recorded_abv: "4.2")) ==
               %{value: 4.2, source: :recorded, calculated: 7.4}

      assert Abv.actual(batch(fg_abv: "7.4", actual_abv: "6.0")) ==
               %{value: 7.4, source: :calculated, calculated: 7.4}

      assert Abv.actual(batch(actual_abv: "6.0")) ==
               %{value: 6.0, source: :calculated, calculated: 6.0}

      assert Abv.actual(batch([])) == %{value: nil, source: nil, calculated: nil}
      assert Abv.actual(batch(recorded_abv: "0")).value == 0.0
    end

    test "rounded to tenths, half up" do
      for {from, to} <- [{"5.25", 5.3}, {"5.349", 5.3}, {"5.35", 5.4}, {"5.24999", 5.2}],
          do: assert({from, Abv.actual(batch(fg_abv: from)).value} == {from, to})
    end

    test "shown: the actual; with none at all and no FG, the latest reading's" do
      assert Abv.shown(batch([]), 6.1) == %{value: 6.1, source: :latest}
      assert Abv.shown(batch([]), nil) == %{value: nil, source: nil}
      assert Abv.shown(batch(recorded_abv: "4.2"), 6.1) == %{value: 4.2, source: :recorded}

      assert Abv.shown(batch(fg_plato: "2.5", fg_abv: "6.4"), 6.1) ==
               %{value: 6.4, source: :calculated}

      # Typed before D69: the same number as the list and the ABV box, whatever the latest reading says.
      for latest <- [nil, 6.1],
          do:
            assert(
              Abv.shown(batch(actual_abv: "5.9"), latest) == %{value: 5.9, source: :calculated}
            )

      # An FG saved before its OG was known has no ABV; the latest reading's isn't its own.
      assert Abv.shown(batch(fg_plato: "2.5"), 6.1) == %{value: nil, source: nil}
    end
  end

  describe "the suggestion" do
    test "the spec's table" do
      for {target, actual, suggested, flag} <- [
            {"5.0", "5.2", 5.0, nil},
            {"5.0", "5.3", 5.0, nil},
            {"5.0", "5.5", 5.2, "Actual is 0.5 over target. Listed at 5.2%."},
            {"5.0", "4.4", 4.7, "Actual is 0.6 under target. Listed at 4.7%."},
            {nil, "5.5", 5.5, nil}
          ] do
        l = listed([fg_abv: actual], target)
        assert {actual, l.value, l.flag} == {actual, suggested, flag}
        assert {l.source, l.suggested, l.text} == {:suggested, suggested, nil}
      end

      l = listed([])
      assert {l.value, l.source, l.flag} == {nil, nil, nil}
      assert l.text == "Not set until the ABV is known"
    end

    test "every tenth from 3.0 to 9.0: within the tolerance, never further from the target" do
      for tol <- [0, 2, 3, 50], a <- 30..90 do
        s = round(Abv.suggested(a / 10, 5.0, tol / 10) * 10)
        assert abs(s - a) <= tol, "actual #{a}, tolerance #{tol}: #{s}"
        assert abs(s - 50) <= abs(a - 50)
        # The closest there is: the target itself, or exactly the tolerance away.
        assert s == 50 or abs(s - a) == tol

        l = listed([fg_abv: a / 10], "5.0", tol / 10)
        assert l.value == s / 10
        assert is_nil(l.flag) == abs(a - 50) <= tol
      end
    end

    test "rounds the actual, the target, and the tolerance before the math" do
      # 5.349 is 5.3: within 0.3 of 5.0. 5.35 is 5.4: 0.4 over.
      assert Abv.suggested(d("5.349"), d("5.0"), d("0.3")) == 5.0
      assert Abv.suggested(d("5.35"), d("5.0"), d("0.3")) == 5.1
      assert Abv.suggested(d("5.25"), d("4.95"), d("0.3")) == 5.0
      assert Abv.suggested(nil, d("5.0"), d("0.3")) == nil
    end
  end

  describe "the listed ABV" do
    test "a dumped batch and the parent of a split have none, whatever is saved" do
      saved = [fg_abv: "5.5", listed_abv: "5.0", listed_abv_source: "brewer"]
      none = %{value: nil, source: nil, suggested: nil, flag: nil, text: nil, accepted: false}
      assert listed([status: "dumped"] ++ saved) == none

      for status <- ["fermenting", "completed"],
          do: assert(listed([status: status] ++ saved, "5.0", "0.3", split_parent: true) == none)
    end

    test "set by a brewer, open or packaged" do
      for status <- ["fermenting", "completed"] do
        by = fn listed, against, actual ->
          l =
            listed(
              status: status,
              fg_abv: actual,
              listed_abv: listed,
              listed_abv_source: "brewer",
              listed_abv_actual: against
            )

          assert {l.value, l.source} == {String.to_float(listed), :brewer}
          {l.accepted, l.flag}
        end

        # Within, exactly at, and outside the tolerance of the same actual.
        assert by.("5.4", "5.5", "5.5") == {false, nil}
        assert by.("5.2", "5.5", "5.5") == {false, nil}
        assert by.("5.0", "5.5", "5.5") == {true, nil}
        # The actual changed since: outside again, or now within.
        assert by.("5.0", "5.5", "5.6") == {false, "Listed is 0.6 from the actual."}
        assert by.("5.0", "5.5", "5.2") == {false, nil}
        # Saved with no actual known: one that arrives later is a different one.
        assert by.("5.0", nil, "5.6") == {false, "Listed is 0.6 from the actual."}
        assert by.("5.0", nil, nil) == {false, nil}
      end
    end

    test "packaged: the saved number, flagged only outside the tolerance now" do
      p = [status: "completed", listed_abv: "5.0", listed_abv_source: "packaged"]
      l = listed([fg_abv: "5.3", listed_abv_actual: "5.3"] ++ p)
      assert {l.value, l.source, l.flag} == {5.0, :packaged, nil}

      # The actual it was saved against excuses only a brewer's number.
      for against <- ["5.2", "5.6"] do
        l = listed([recorded_abv: "5.6", listed_abv_actual: against] ++ p)
        assert {l.value, l.flag, l.accepted} == {5.0, "Listed is 0.6 from the actual.", false}
        assert l.suggested == 5.3
      end

      # A changed target or tolerance moves the suggestion and the flag, not the number.
      l = listed([fg_abv: "5.3"] ++ p, "6.0", "0.2")
      assert {l.value, l.suggested} == {5.0, 5.5}
      assert l.flag == "Listed is 0.3 from the actual."
    end

    test "packaged with nothing saved: Not set, with the suggestion when there is one" do
      l = listed(status: "completed", fg_abv: "5.5")
      assert {l.value, l.source, l.text, l.suggested, l.flag} == {nil, nil, "Not set", 5.2, nil}
      l = listed(status: "completed")
      assert {l.text, l.suggested} == {"Not set", nil}
    end

    test "open again: a number saved at packaging doesn't count" do
      l = listed(fg_abv: "5.5", listed_abv: "4.9", listed_abv_source: "packaged")
      assert {l.value, l.source} == {5.2, :suggested}
    end

    test "a changed tolerance or target moves an open batch's suggestion" do
      assert listed([fg_abv: "5.5"], "5.0", "0.2").value == 5.3
      assert listed([fg_abv: "5.5"], "5.4", "0.3").value == 5.4
    end
  end

  test "each event's sentence" do
    say = &TurnSentences.text/2
    old = &%{"abv" => &1, "source" => &2}

    assert say.("abv_recorded", %{
             old: old.("7.4", "calculated"),
             new: %{abv: "4.2", note: "Blended"},
             calculated: "7.4"
           }) == "Recorded actual ABV 4.2 % (calculated 7.4 %) · Blended"

    assert say.("abv_recorded", %{old: old.("4.2", "recorded"), new: %{abv: "4.3"}}) ==
             "Changed actual ABV 4.2 % → 4.3 %"

    assert say.("abv_recorded", %{old: old.("4.2", "recorded"), new: %{abv: "4.2", note: "Lab"}}) ==
             "Changed the note on actual ABV 4.2 % · Lab"

    assert say.("abv_carried_over", %{abv: "4.2", note: nil}) ==
             "Actual ABV 4.2 % carried over from the batch at the split"

    assert say.("abv_cleared", %{old: old.("4.2", "recorded"), calculated: "7.4"}) ==
             "Cleared actual ABV 4.2 %: calculated 7.4 %"

    assert say.("abv_cleared", %{old: old.("4.2", "recorded"), calculated: nil}) ==
             "Cleared actual ABV 4.2 %: none calculated"

    listed = fn from, source, to, new_source, actual ->
      say.("abv_listed", %{
        old: old.(from, source),
        new: %{abv: to, source: new_source},
        actual: actual
      })
    end

    assert listed.("5.2", "suggested", "5.0", "brewer", "5.5") ==
             "Changed listed ABV 5.2 % → 5.0 % (actual 5.5 %)"

    assert listed.(nil, nil, "4.8", "brewer", nil) == "Set listed ABV 4.8 %"

    assert listed.("5.0", "brewer", "5.0", "brewer", "5.6") ==
             "Kept listed ABV 5.0 % (actual 5.6 %)"

    assert listed.("5.0", "brewer", "5.2", "packaged", "5.5") ==
             "Changed listed ABV 5.0 % → 5.2 %, as suggested (actual 5.5 %)"

    assert listed.(nil, nil, "5.2", "packaged", "5.5") ==
             "Set listed ABV 5.2 %, as suggested (actual 5.5 %)"

    assert say.("abv_listed_cleared", %{old: old.("5.0", "brewer"), suggested: "5.2"}) ==
             "Cleared listed ABV 5.0 %: suggested 5.2 %"

    assert say.("abv_listed_cleared", %{old: old.("5.0", "packaged"), unpackaged: true}) ==
             "Cleared listed ABV 5.0 %: no longer packaged"

    assert say.("abv_listed_packaged", %{new: %{abv: "5.0"}, actual: "5.2"}) ==
             "Saved listed ABV 5.0 % at packaging (actual 5.2 %)"
  end
end
