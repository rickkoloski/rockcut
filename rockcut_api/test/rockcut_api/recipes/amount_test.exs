defmodule RockcutApi.Recipes.AmountTest do
  @moduledoc """
  D68 Stop 2 lead decisions 5: the amount parser, case by case (its
  moduledoc's table is the contract Stop 3's `amountExpr.ts` follows).
  """
  use ExUnit.Case, async: true

  alias RockcutApi.Recipes.Amount

  @bad "Use numbers with + − x / ( ), such as 55 x 1.5"
  @negative "Amounts can't be negative."

  defp ok(text, unit, label \\ nil) do
    assert {:ok, value} = Amount.parse(text, unit, label), text
    value && Decimal.to_string(value, :normal)
  end

  test "numbers and the operators" do
    assert ok("55", "lb") == "55"
    assert ok("55 x 1.5", "lb") == "82.5"
    for t <- ["55 X 1.5", "55 × 1.5", "55*1.5", " 55x1.5 "], do: assert(ok(t, "lb") == "82.5")
    assert ok("(10 + 5) / 2", "lb") == "7.5"
    assert ok("10 − 2", "lb") == "8"
    assert ok("10 - 2", "lb") == "8"
    assert ok(".5", "lb") == "0.5"
    assert ok("2 + 3 x 4", "lb") == "14"
    assert ok("55 / 7", "lb") == "7.8571"
    assert ok("0", "lb") == "0"
  end

  test "units convert to the line's" do
    assert ok("8 oz", "lb") == "0.5"
    assert ok("2 x 8 oz", "lb") == "1"
    assert ok("8 OZ", "lb") == "0.5"
    assert ok("100 g", "lb") == "0.2205"
    assert ok("1 kg", "lb") == "2.2046"
    assert ok("1 lb", "oz") == "16"
    assert ok("2 lbs", "lb") == "2"
    assert ok("250 mL", "L") == "0.25"
    assert ok("1 L", "mL") == "1000"
    assert ok("16 fl oz", "mL") == "473.1765"
    assert ok("3 tablets", "each", "tablets") == "3"
    assert ok("2 bricks", "each", "bricks") == "2"
    assert ok("10 g", "g") == "10"
  end

  test "blank clears" do
    assert Amount.parse("", "lb") == {:ok, nil}
    assert Amount.parse("   ", "lb") == {:ok, nil}
    assert Amount.parse(nil, "lb") == {:ok, nil}
  end

  test "refused with the sentence" do
    for {t, unit} <- [
          {"5 x", "lb"},
          {"abc", "lb"},
          {"1,5", "lb"},
          {"2 lb", "each"},
          {"3 tablets", "lb"},
          {"8 mL", "lb"},
          {"1 lb", "mL"},
          {"5 / 0", "lb"},
          {"(5", "lb"},
          {"5)", "lb"},
          {"5 furlongs", "lb"},
          {"x 5", "lb"},
          {"5 5", "lb"},
          {"1e3", "lb"},
          {"5.", "lb"}
        ] do
      assert Amount.parse(t, unit) == {:error, @bad}, t
    end

    assert Amount.parse(5, "lb") == {:error, @bad}
  end

  test "negative" do
    assert Amount.parse("-5", "lb") == {:error, @negative}
    assert Amount.parse("2 - 5", "lb") == {:error, @negative}
    assert Amount.parse("−1 oz", "lb") == {:error, @negative}
  end
end
