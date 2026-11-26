defmodule RockcutApi.RecipeFixtures do
  @moduledoc """
  D68: recipes, versions, lines and salts for tests, through the changesets
  (Stop 2 adds the API). A version starts as a draft with recipe A's values
  (`Recipes.Samples`).
  """
  alias RockcutApi.{Brewing, Repo}
  alias RockcutApi.Recipes.{Line, Recipe, Salt, Version}

  def brand!(attrs \\ %{}) do
    {:ok, brand} =
      Brewing.create_brand(
        Map.merge(%{name: "[TEST] Recipe brand #{System.unique_integer([:positive])}"}, attrs)
      )

    brand
  end

  def recipe!(brand \\ nil, attrs \\ %{}) do
    brand = brand || brand!()

    %Recipe{}
    |> Recipe.changeset(Map.merge(%{brand_id: brand.id, name: brand.name}, attrs))
    |> Repo.insert!()
  end

  @draft %{
    target_yield_bbl: 7,
    fermenter_loss_bbl: "0.5",
    kettle_loss_bbl: "0.21",
    mash_efficiency_pct: 75,
    boil_min: 60
  }

  def version!(recipe \\ nil, attrs \\ %{}) do
    recipe = recipe || recipe!()
    n = Repo.aggregate(Ecto.assoc(recipe, :versions), :count) + 1

    %Version{}
    |> Version.changeset(
      Map.merge(%{recipe_id: recipe.id, name: "Draft #{n}"}, @draft)
      |> Map.merge(attrs)
    )
    |> Repo.insert!()
  end

  def line!(version, attrs) do
    %Line{}
    |> Line.changeset(Map.merge(%{version_id: version.id}, attrs))
    |> Repo.insert!()
  end

  @doc """
  A draft with stock behind it: Rahr 2-Row (81.5 % FGDB, 2.0 °L; a 550 lb
  lot) at 300 lb, and Citra T90 Pellet (a 22 lb lot at 12.0 % alpha) at
  2 lb for 60 minutes. `%{version, catalog, hops, grain_lot, hop_lot}`.
  """
  def stocked_version! do
    c = RockcutApi.IngredientFixtures.grain_catalog!()
    h = RockcutApi.IngredientFixtures.hop_catalog!(c)
    grain_lot = RockcutApi.IngredientFixtures.stocked_lot!(c.product, ~D[2026-01-05], "550")
    hop_lot = RockcutApi.IngredientFixtures.hop_lot!(h.hop_product, ~D[2026-01-05], "22", "12.0")
    version = version!()

    line!(version, %{
      section: "grist",
      product_id: c.product.id,
      amount: 300,
      unit: "lb",
      use: "mash"
    })

    line!(version, %{
      section: "hop_brew_day",
      ingredient_id: h.citra.id,
      form: "T90 Pellet",
      amount: 2,
      unit: "lb",
      use: "boil",
      minutes: 60
    })

    %{version: version, catalog: c, hops: h, grain_lot: grain_lot, hop_lot: hop_lot}
  end

  def salt!(version, attrs) do
    %Salt{}
    |> Salt.changeset(Map.merge(%{version_id: version.id}, attrs))
    |> Repo.insert!()
  end
end
