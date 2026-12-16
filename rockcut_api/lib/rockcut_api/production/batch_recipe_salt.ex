defmodule RockcutApi.Production.BatchRecipeSalt do
  @moduledoc "D66 §4.1: a water salt of a batch's copy set, in oz for the mash, lauter and kettle (as `Recipes.Salt`)."
  use Ecto.Schema

  schema "batch_recipe_salts" do
    field :mash_oz, :decimal, default: Decimal.new(0)
    field :lauter_oz, :decimal, default: Decimal.new(0)
    field :kettle_oz, :decimal, default: Decimal.new(0)

    belongs_to :batch, RockcutApi.Brewing.Batch
    belongs_to :recipe_version, RockcutApi.Recipes.Version
    belongs_to :ingredient, RockcutApi.Brewing.Ingredient

    timestamps(type: :utc_datetime)
  end
end
