defmodule RockcutApi.Production.D72GristGroupTest do
  use ExUnit.Case, async: true

  alias RockcutApi.Production.BrewDay

  # D72 Stop 2: a grist line goes in Mash with or without a use (the recipe's grist lines carry none).
  test "grist is the mash's, use or not" do
    assert BrewDay.group(%{section: "grist", use: nil}) == :mash
    assert BrewDay.group(%{section: "grist", use: "mash"}) == :mash
    assert BrewDay.brew_day?(%{section: "grist", use: nil})
    # The rest unchanged.
    assert BrewDay.group(%{section: "hop_brew_day", use: "boil"}) == :boil
    assert BrewDay.group(%{section: "sugar", use: nil}) == :boil
    assert BrewDay.group(%{section: "process_aid", use: "mash"}) == :mash
  end
end
