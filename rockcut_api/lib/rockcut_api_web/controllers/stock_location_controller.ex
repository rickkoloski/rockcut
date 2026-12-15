defmodule RockcutApiWeb.StockLocationController do
  @moduledoc """
  D67 §8.2, §11: the Locations list (Ingredient settings). Anyone in Brewery
  and the brewhouse device read it (`Authz` `:ingredients` `:read`); owners
  and Brewery managers add, rename, reorder and deactivate (`:brewery_settings`
  `:manage`, the rule the Ready to use settings share). The writes are
  people-only routes.
  """
  use RockcutApiWeb, :controller

  alias RockcutApi.Authz
  alias RockcutApi.Ingredients.Locations

  action_fallback RockcutApiWeb.FallbackController

  def index(conn, _params) do
    with :ok <- allow(conn, :read, :ingredients), do: json(conn, body(conn, Locations.list()))
  end

  def create(conn, params) do
    with :ok <- allow(conn, :manage, :brewery_settings),
         {:ok, location} <- Locations.create(params) do
      conn |> put_status(:created) |> json(%{data: location(location)})
    end
  end

  def update(conn, %{"id" => id} = params) do
    with :ok <- allow(conn, :manage, :brewery_settings),
         {:ok, location} <- Locations.update(Locations.get!(id), Map.delete(params, "id")) do
      json(conn, %{data: location(location)})
    end
  end

  def order(conn, params) do
    with :ok <- allow(conn, :manage, :brewery_settings),
         {:ok, list} <- Locations.reorder(params["ids"]) do
      json(conn, body(conn, list))
    end
  end

  defp body(conn, list) do
    %{
      data: Enum.map(list, &location/1),
      can_manage: Authz.can?(conn.assigns.current_user, :manage, :brewery_settings)
    }
  end

  def location(l), do: %{id: l.id, name: l.name, position: l.position, active: l.active}

  defp allow(conn, action, resource) do
    if Authz.can?(conn.assigns.current_user, action, resource),
      do: :ok,
      else: {:error, :forbidden}
  end
end
