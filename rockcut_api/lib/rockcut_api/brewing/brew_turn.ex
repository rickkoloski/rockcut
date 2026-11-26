defmodule RockcutApi.Brewing.BrewTurn do
  use Ecto.Schema
  import Ecto.Changeset
  import RockcutApi.Brewing.Ranges

  schema "brew_turns" do
    field :turn_number, :integer
    field :brew_date, :date

    # Per-turn actuals
    field :actual_og, :decimal
    field :actual_volume, :decimal
    field :actual_efficiency, :decimal

    field :notes, :string

    belongs_to :batch, RockcutApi.Brewing.Batch
    # D68 §4.1: the recipe version brewed; nullable until D66.
    belongs_to :recipe_version, RockcutApi.Recipes.Version

    timestamps(type: :utc_datetime)
  end

  def changeset(brew_turn, attrs) do
    brew_turn
    |> cast(attrs, [
      :batch_id,
      :recipe_version_id,
      :turn_number,
      :brew_date,
      :actual_og,
      :actual_volume,
      :actual_efficiency,
      :notes
    ])
    |> validate_required([:batch_id, :turn_number])
    |> validate_number(:turn_number, greater_than: 0)
    |> validate_gravity(:actual_og)
    |> validate_range(:actual_volume, 0, 10_000)
    |> validate_range(:actual_efficiency, 0, 100)
    |> unique_constraint([:batch_id, :turn_number])
    |> foreign_key_constraint(:batch_id)
    |> foreign_key_constraint(:recipe_version_id)
    |> RockcutApi.Changeset.validate_parents([:batch_id, :recipe_version_id])
  end
end
