defmodule RockcutApi.Formulas.Functions.BrewingCalcs do
  @moduledoc """
  The D6 brewing formulas, on `RockcutApi.Recipes.Calc` since D68 (DR-2:
  real gravity, not the old fixed 1.050): `est_og` is a recipe version's OG
  in °P and `est_ibu` its IBU in the Brewery settings' default equation.
  """

  alias RockcutApi.Recipes
  alias RockcutApi.Recipes.Version

  @doc "A recipe version's IBU in the default equation (spec §5.3), to 1 decimal."
  def est_ibu(context, params) do
    with {:ok, version} <- fetch_version(context.repo, params) do
      {:ok, %{value: Float.round(Recipes.calc(version).ibu.default, 1)}}
    end
  end

  @doc "A recipe version's OG in °P (spec §5.2), to 2 decimals."
  def est_og(context, params) do
    with {:ok, version} <- fetch_version(context.repo, params) do
      {:ok, %{value: Float.round(Recipes.calc(version).gravity.og, 2)}}
    end
  end

  # D68 Stop 0: a deleted (or missing) version is that call's error with a
  # sentence, not a raised Ecto error in the batch.
  defp fetch_version(repo, params) do
    id = params["recipe_version_id"] || params[:recipe_version_id]

    case RockcutApi.Ids.parse(id) && repo.get(Version, RockcutApi.Ids.parse(id)) do
      nil -> {:error, :not_found, "Recipe version not found"}
      version -> {:ok, version}
    end
  end
end
