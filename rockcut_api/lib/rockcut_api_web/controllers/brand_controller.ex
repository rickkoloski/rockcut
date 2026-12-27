defmodule RockcutApiWeb.BrandController do
  use RockcutApiWeb, :controller

  alias RockcutApi.Brewing
  import RockcutApiWeb.JSONHelpers, only: [brand: 1]

  action_fallback RockcutApiWeb.FallbackController

  def index(conn, _params) do
    brands = Brewing.list_brands()
    json(conn, %{data: Enum.map(brands, &brand/1)})
  end

  def create(conn, params) do
    with {:ok, b} <- Brewing.create_brand(params) do
      conn
      |> put_status(:created)
      |> json(%{data: brand(b)})
    end
  end

  def show(conn, %{"id" => id}) do
    b = Brewing.get_brand!(id)
    json(conn, %{data: brand(b)})
  end

  # D68 §9: a brand's recipe fields are a recipe writer's (Brewery members
  # and owners: the same people as the rest of the brand, by `Authz`).
  @recipe_fields ~w(category_id attenuation_low_pct attenuation_typical_pct attenuation_high_pct
                    knockout_temp_f whirlpool_min hop_stand_min process_template_id)

  def update(conn, %{"id" => id} = params) do
    b = Brewing.get_brand!(id)

    with :ok <- recipe_fields(conn, params),
         {:ok, b} <- Brewing.update_brand(b, params) do
      json(conn, %{data: brand(b)})
    end
  end

  defp recipe_fields(conn, params) do
    if Enum.any?(@recipe_fields, &Map.has_key?(params, &1)) and
         not RockcutApi.Authz.can?(conn.assigns.current_user, :write, :recipes),
       do: {:error, :forbidden},
       else: :ok
  end

  def delete(conn, %{"id" => id}) do
    b = Brewing.get_brand!(id)

    with {:ok, _} <- Brewing.delete_brand(b) do
      send_resp(conn, :no_content, "")
    end
  end
end
