defmodule RockcutApi.NumberTextTest do
  use ExUnit.Case, async: true
  doctest RockcutApi.NumberText

  alias RockcutApi.NumberText
  alias RockcutApi.Production.TurnSentences, as: S

  # D72 Stop 6b gap 17: grouped like the UI's num/2.
  test "group leaves what isn't a plain number alone" do
    assert NumberText.group("999") == "999"
    assert NumberText.group("1000") == "1,000"
    assert NumberText.group("—") == "—"
    assert NumberText.group(nil) == nil
  end

  test "the Turn log and History group amounts" do
    assert S.text("corrected", %{
             line: "Pilsner",
             old: %{amount: "2600"},
             new: %{amount: "2610", unit: "lb"}
           }) ==
             "Changed Pilsner: 2,600 → 2,610 lb"
  end
end
