defmodule RockcutApiWeb.IngredientReorderController do
  @moduledoc "D61 §3.5: the To order list (`/api/ingredient_reorder`). Any Brewery member."
  use RockcutApiWeb, :controller

  alias RockcutApi.Ingredients.Reorder
  import RockcutApiWeb.JSONHelpers, only: [reorder_row: 1]

  def index(conn, _params) do
    json(conn, %{data: Enum.map(Reorder.list(), &reorder_row/1)})
  end

  @doc """
  GET /api/ingredient_reorder/target?product_id&quantity (D67 §6.2 item 1,
  L8): the offer, whole packs and the supplier's single open order (or none)
  for a shortage. People only (the route is in the people-only scope).
  """
  def target(conn, params) do
    with id when not is_nil(id) <- RockcutApi.Ids.parse(params["product_id"]),
         %RockcutApi.Ingredients.Product{} <-
           RockcutApi.Repo.get(RockcutApi.Ingredients.Product, id),
         {:ok, quantity} <- quantity(params["quantity"]),
         {:ok, target} <- Reorder.order_target(id, quantity) do
      json(conn, %{data: target})
    else
      {:error, :no_offer} ->
        conn
        |> put_status(:unprocessable_entity)
        |> json(%{
          errors: %{base: ["This product has no active offer. Add one on its page first."]}
        })

      {:error, :quantity} ->
        conn
        |> put_status(:unprocessable_entity)
        |> json(%{errors: %{quantity: ["must be more than 0"]}})

      _ ->
        conn |> put_status(:not_found) |> json(%{errors: %{detail: "Not Found"}})
    end
  end

  defp quantity(raw) when is_binary(raw) do
    case Decimal.parse(raw) do
      {d, ""} -> if Decimal.gt?(d, 0), do: {:ok, d}, else: {:error, :quantity}
      _ -> {:error, :quantity}
    end
  end

  defp quantity(_), do: {:error, :quantity}
end
