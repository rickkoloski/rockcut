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

  # D68 Stop 7 (gap 19): at most 10 lb of a salt in one place, said as a
  # sentence (the editor shows it on the cell).
  @max_oz 160
  def max_oz, do: @max_oz
  def max_message, do: "Use at most #{@max_oz} oz (10 lb) of a salt in one place."
  def negative_message, do: "Amounts can't be negative."

  defp validate_salt_amounts(cs) do
    Enum.reduce(@amounts, cs, fn field, cs ->
      validate_change(cs, field, fn _, value ->
        cond do
          Decimal.negative?(value) -> [{field, negative_message()}]
          Decimal.gt?(value, @max_oz) -> [{field, max_message()}]
          true -> []
        end
      end)
    end)
  end

  def changeset(salt, attrs) do
    salt
    |> cast(attrs, [:version_id, :ingredient_id | @amounts])
    |> validate_required([:version_id, :ingredient_id | @amounts])
    |> validate_salt_amounts()
    |> validate_places(@amounts, 3)
    |> unique_constraint([:version_id, :ingredient_id],
      message: "This salt is on the version already"
    )
    |> foreign_key_constraint(:version_id)
    |> RockcutApi.Changeset.validate_parents([:version_id, :ingredient_id])
  end
end
