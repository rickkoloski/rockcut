defmodule RockcutApiWeb.RecipeController do
  @moduledoc """
  D68 Stop 2: `/api/recipes` (flat params). Brewery members, owners and the
  brewhouse device read; Brewery members and owners write (`Authz`
  `:recipes`). The writes are people-only routes.
  """
  use RockcutApiWeb, :controller

  alias RockcutApi.{Authz, Recipes}
  alias RockcutApiWeb.RecipeJSON

  action_fallback RockcutApiWeb.FallbackController

  def index(conn, params) do
    with :ok <- allow(conn, :read),
         do: json(conn, %{data: Enum.map(Recipes.list_recipes(params), &RecipeJSON.list_item/1)})
  end

  def show(conn, %{"id" => id}) do
    with :ok <- allow(conn, :read),
         %{} = r <- Recipes.get_recipe(id) || {:error, :not_found},
         do: json(conn, %{data: with_planned(RecipeJSON.recipe(r), r)})
  end

  # D67 QA gap 10: the planned batches on it, which Retire names first.
  defp with_planned(json, r), do: Map.put(json, :planned_batches, Recipes.planned_batches(r.id))

  def create(conn, params) do
    with :ok <- allow(conn, :write),
         {:ok, r} <- Recipes.create_recipe(params, conn.assigns.current_user) do
      conn |> put_status(:created) |> json(%{data: RecipeJSON.recipe(r)})
    end
  end

  def update(conn, %{"id" => id} = params) do
    with :ok <- allow(conn, :write),
         %{} = r <- Recipes.get_recipe(id) || {:error, :not_found},
         {:ok, r} <- Recipes.update_recipe(r, params),
         do: json(conn, %{data: RecipeJSON.recipe(r)})
  end

  defp allow(conn, action) do
    if Authz.can?(conn.assigns.current_user, action, :recipes),
      do: :ok,
      else: {:error, :forbidden}
  end
end
