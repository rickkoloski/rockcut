defmodule RockcutApi.Ingredients.D74OnHandExactTest do
  @moduledoc """
  D74 Stop 4 (brief step 7): on hand added up in the database
  (`Inventory.exact_sums/2`, behind `on_hand_by_lot/1` and
  `Locations.on_hand/1`) is exactly the `Decimal.add/2` sum of the rows as
  Ecto reads them: the same value, coefficient and exponent, for whole
  numbers, 0.1 + 0.2, 3-decimal hop amounts, negatives, a sum of 0, and the
  rows the database can't prove (7 decimals, 1e9 and over), which are added
  up row by row. (A whole-number REAL can't be stored: the column's NUMERIC
  affinity keeps it as an INTEGER.)
  """
  use RockcutApi.DataCase, async: false

  import Ecto.Query
  import RockcutApi.IngredientFixtures

  alias RockcutApi.Brewing.IngredientLot
  alias RockcutApi.Ingredients.{Inventory, Locations, Movement}

  setup do
    c = grain_catalog!()
    %{product: c.product}
  end

  defp lot!(product, quantities) do
    lot = stocked_lot!(product, ~D[2026-01-05], hd(quantities))

    for q <- tl(quantities) do
      Repo.insert!(%Movement{
        lot_id: lot.id,
        location_id: Locations.default_id_for_lot(lot.id),
        kind: "used",
        quantity: Decimal.new(q),
        occurred_on: ~D[2026-02-01]
      })
    end

    lot
  end

  # Today's sum: every row read by Ecto, added with Decimal.add/2.
  defp reference(lot_ids) do
    from(m in Movement, where: m.lot_id in ^lot_ids, select: {m.lot_id, m.quantity})
    |> Repo.all()
    |> Enum.reduce(%{}, fn {id, q}, acc -> Map.update(acc, id, q, &Decimal.add(&1, q)) end)
  end

  defp same!(lots) do
    ids = Enum.map(lots, & &1.id)
    ref = reference(ids)
    got = Inventory.on_hand_by_lot(ids)

    for id <- ids do
      want = Map.get(ref, id, Decimal.new(0))
      # Struct equality: sign, coefficient and exponent, not just the value.
      assert got[id] == want, "lot #{id}: #{inspect(got[id])} != #{inspect(want)}"
    end

    for l <- Inventory.put_on_hand(Enum.map(ids, &Repo.get!(IngredientLot, &1))) do
      assert l.on_hand == Map.get(ref, l.id, Decimal.new(0))
    end

    by_location = Locations.on_hand(ids)

    for id <- ids, ref[id] do
      assert Enum.reduce(Map.values(by_location[id]), &Decimal.add/2) == ref[id]
    end

    got
  end

  test "0.1 + 0.2, 3-decimal hop amounts, whole numbers and negatives", %{product: p} do
    lots = [
      lot!(p, ["0.1", "0.2"]),
      lot!(p, ["11", "-1.537", "-2.125", "-0.333", "-0.005"]),
      lot!(p, ["380", "-55", "-110"]),
      lot!(p, ["55.5", "-0.25", "-0.000001"]),
      lot!(p, ["1.5", "1.5"]),
      lot!(p, ["3.5", "-3.5"]),
      lot!(p, ["123456.123456", "-0.000123"])
    ]

    got = same!(lots)
    assert got[Enum.at(lots, 0).id] == Decimal.new("0.3")
    assert got[Enum.at(lots, 1).id] == Decimal.new("7.000")
    assert got[Enum.at(lots, 4).id] == Decimal.new("3.0")
    assert got[Enum.at(lots, 5).id] == Decimal.new("0.0")
    # They were added up in the database, not row by row.
    assert map_size(Inventory.exact_sums(Enum.map(lots, & &1.id), :lot)) == length(lots)
  end

  test "rows the database can't prove are added up row by row, with the same result", %{
    product: p
  } do
    seven = lot!(p, ["10", "-0.0000001"])
    big = lot!(p, ["2000000000", "-1"])
    none = Repo.insert!(%IngredientLot{ingredient_id: p.ingredient_id, product_id: p.id})
    ids = [seven.id, big.id, none.id]

    # Neither is proven in the database (7 decimals; 1e9 and over), so both come
    # from their rows; a lot with no movements has no group.
    assert Inventory.exact_sums(ids, :lot) |> Map.keys() |> Enum.sort() ==
             Enum.sort([seven.id, big.id])

    got = same!([seven, big, none])
    assert got[seven.id] == Decimal.new("9.9999999")
    assert got[big.id] == Decimal.new("1999999999")
    assert got[none.id] == Decimal.new(0)
  end
end
