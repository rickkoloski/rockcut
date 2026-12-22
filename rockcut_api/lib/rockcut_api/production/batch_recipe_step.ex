defmodule RockcutApi.Production.BatchRecipeStep do
  @moduledoc "D66 §4.1: a brew-day step of a batch's copy set (as `Recipes.Step`), with the version's step it came from."
  use Ecto.Schema

  schema "batch_recipe_steps" do
    field :position, :integer, default: 0
    field :type, :string
    field :temp_f, :decimal
    field :minutes, :decimal
    field :note, :string

    belongs_to :batch, RockcutApi.Brewing.Batch
    belongs_to :recipe_version, RockcutApi.Recipes.Version
    belongs_to :source_step, RockcutApi.Recipes.Step

    timestamps(type: :utc_datetime)
  end
end
