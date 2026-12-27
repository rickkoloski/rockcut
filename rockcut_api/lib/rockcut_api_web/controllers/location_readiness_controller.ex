defmodule RockcutApiWeb.LocationReadinessController do
  @moduledoc """
  D67 §8.3: Brewery settings → Ready to use: per ingredient type, which
  locations are available for use and the lead time (0–14 days). Anyone in
  Brewery and the brewhouse device read it; owners and Brewery managers
  change it (`Authz` `:brewery_settings`). No flag yet (Stop 5).
  """
  use RockcutApiWeb, :controller

  alias RockcutApi.Authz
  alias RockcutApi.Ingredients.Locations

  action_fallback RockcutApiWeb.FallbackController

  def show(conn, _params) do
    with :ok <- allow(conn, :read), do: json(conn, body(conn, Locations.readiness()))
  end

  def update(conn, params) do
    with :ok <- allow(conn, :manage),
         {:ok, readiness} <- Locations.update_readiness(params) do
      json(conn, body(conn, readiness))
    end
  end

  defp body(conn, %{locations: locations, types: types}) do
    %{
      data: %{
        locations: Enum.map(locations, &RockcutApiWeb.StockLocationController.location/1),
        types: types
      },
      can_manage: Authz.can?(conn.assigns.current_user, :manage, :brewery_settings)
    }
  end

  defp allow(conn, action) do
    if Authz.can?(conn.assigns.current_user, action, :brewery_settings),
      do: :ok,
      else: {:error, :forbidden}
  end
end
