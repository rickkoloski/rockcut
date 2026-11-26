defmodule RockcutApi.Recipes.Salt do
  @moduledoc """
  D68 spec §4.4: a water-salt ingredient (D65) on a version, in oz for the
  mash, the lauter and the kettle. One row per salt per version.
  """
  use Ecto.Schema
  import Ecto.Changeset
  import RockcutApi.Brewing.Ranges

  schema "recipe_salts" do
    field :mash_oz, :decimal, default: Decimal.new(0)
    field :lauter_oz, :decimal, default: Decimal.new(0)
    field :kettle_oz, :decimal, default: Decimal.new(0)

    belongs_to :version, RockcutApi.Recipes.Version
    belongs_to :ingredient, RockcutApi.Brewing.Ingredient

    timestamps(type: :utc_datetime)
  end

  @amounts [:mash_oz, :lauter_oz, :kettle_oz]

  def changeset(salt, attrs) do
    salt
    |> cast(attrs, [:version_id, :ingredient_id | @amounts])
    |> validate_required([:version_id, :ingredient_id | @amounts])
    |> validate_range(@amounts, 0, 1_000)
    |> validate_places(@amounts, 3)
    |> unique_constraint([:version_id, :ingredient_id],
      message: "This salt is on the version already"
    )
    |> foreign_key_constraint(:version_id)
    |> RockcutApi.Changeset.validate_parents([:version_id, :ingredient_id])
  end
end
