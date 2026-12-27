defmodule RockcutApi.Recipes.Recipe do
  @moduledoc """
  D68 spec §4.1: a recipe of a brand (UDM Product Component, the bill of
  materials), with its versions. The name is unique within the brand,
  ignoring case (§14 A5); `status` is `in_use` or `retired`; `position`
  orders a brand's recipes.
  """
  use Ecto.Schema
  import Ecto.Changeset

  @statuses ~w(in_use retired)

  schema "recipes" do
    field :name, :string
    field :status, :string, default: "in_use"
    field :position, :integer, default: 0

    belongs_to :brand, RockcutApi.Brewing.Brand
    has_many :versions, RockcutApi.Recipes.Version
    # D67 §9.3: "1.2 deleted by …", newest first.
    has_many :notes, RockcutApi.Recipes.Note

    timestamps(type: :utc_datetime)
  end

  def statuses, do: @statuses

  def changeset(recipe, attrs) do
    recipe
    |> cast(attrs, [:brand_id, :name, :status, :position])
    |> update_change(:name, &String.trim/1)
    |> validate_required([:brand_id, :name])
    |> validate_length(:name, max: 100)
    |> validate_inclusion(:status, @statuses)
    |> validate_number(:position, greater_than_or_equal_to: 0)
    |> unique_constraint(:name,
      name: :recipes_brand_id_lower_name_index,
      message: "This brand already has a recipe with that name"
    )
    |> foreign_key_constraint(:brand_id)
    |> RockcutApi.Changeset.validate_parents([:brand_id])
  end
end
