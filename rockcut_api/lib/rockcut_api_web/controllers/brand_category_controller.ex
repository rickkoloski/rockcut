defmodule RockcutApiWeb.BrandCategoryController do
  @moduledoc """
  D68 §4.5, §9: the brand categories (Ale, Lager) and their knockout
  defaults. Read like the Brewery settings (Brewery members, owners, the
  brewhouse device); changed by Brewery managers and owners (`Authz`
  `:brewery_settings`).
  """
  use RockcutApiWeb, :controller

  import Ecto.Query
  alias RockcutApi.{Authz, Repo}
  alias RockcutApi.Brewing.BrandCategory

  action_fallback RockcutApiWeb.FallbackController

  def index(conn, _params) do
    with :ok <- allow(conn, :read) do
      rows = Repo.all(from(c in BrandCategory, order_by: [c.position, c.id]))
      json(conn, %{data: Enum.map(rows, &category/1)})
    end
  end

  def update(conn, %{"id" => id} = params) do
    with :ok <- allow(conn, :manage),
         %BrandCategory{} = c <- Repo.get(BrandCategory, id) || {:error, :not_found},
         {:ok, c} <-
           c |> BrandCategory.changeset(Map.take(params, ["knockout_temp_f"])) |> Repo.update() do
      json(conn, %{data: category(c)})
    end
  end

  defp category(c),
    do: %{id: c.id, name: c.name, knockout_temp_f: c.knockout_temp_f, position: c.position}

  defp allow(conn, action) do
    if Authz.can?(conn.assigns.current_user, action, :brewery_settings),
      do: :ok,
      else: {:error, :forbidden}
  end
end
