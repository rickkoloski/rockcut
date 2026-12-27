defmodule RockcutApiWeb.IngredientTotalsController do
  @moduledoc """
  D61 §3.6: inventory totals as of a date (`/api/ingredient_totals/inventory`)
  and order totals (`/api/ingredient_totals/orders`). Any Brewery member.
  """
  use RockcutApiWeb, :controller

  alias RockcutApi.Ingredients.{Orders, Valuation}

  action_fallback RockcutApiWeb.FallbackController

  def inventory(conn, params) do
    with {:ok, totals} <- Valuation.inventory_totals(params) do
      json(conn, %{data: with_planned_need(totals)})
    end
  end

  # D67 §7: today's planned need on each row (the product's unit, at its
  # display places; nil when none) and its total per unit, for the Planned
  # need column and Copy. One `Planning.need/1` for the page.
  defp with_planned_need(%{rows: rows, total: total} = totals) do
    need = RockcutApi.Planning.need()

    rows =
      Enum.map(rows, fn r ->
        case RockcutApi.Planning.for_product(need, r.product_id) do
          nil -> Map.put(r, :planned_need, nil)
          n -> Map.put(r, :planned_need, RockcutApi.Planning.Need.display(n.total, r.unit))
        end
      end)

    by_unit =
      rows
      |> Enum.filter(& &1.planned_need)
      |> Enum.group_by(& &1.unit)
      |> Enum.sort_by(&elem(&1, 0))
      |> Enum.map(fn {unit, rs} ->
        %{unit: unit, quantity: rs |> Enum.map(& &1.planned_need) |> Enum.reduce(&Decimal.add/2)}
      end)

    %{totals | rows: rows, total: Map.put(total, :planned_need_by_unit, by_unit)}
  end

  def orders(conn, params) do
    with {:ok, totals} <- Orders.order_totals(params) do
      json(conn, %{data: totals})
    end
  end
end
