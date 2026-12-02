defmodule RockcutApi.Brewing.BrandCategory do
  @moduledoc """
  D68 spec §4.5, §14 A1: a brand's product category (UDM Product Category):
  Ale or Lager, holding the knockout temperature default (68 / 53 °F).
  Every brand is in exactly one; styles can be added later as more.
  """
  use Ecto.Schema
  import Ecto.Changeset
  import RockcutApi.Brewing.Ranges

  schema "brand_categories" do
    field :name, :string
    field :knockout_temp_f, :decimal
    field :position, :integer, default: 0

    has_many :brands, RockcutApi.Brewing.Brand, foreign_key: :category_id

    timestamps(type: :utc_datetime)
  end

  def changeset(category, attrs) do
    category
    |> cast(attrs, [:name, :knockout_temp_f, :position])
    |> validate_required([:name, :knockout_temp_f])
    |> validate_length(:name, max: 40)
    |> validate_range(:knockout_temp_f, 32, 100)
    |> validate_places(:knockout_temp_f, 1)
    |> unique_constraint(:name, name: :brand_categories_lower_name_index)
  end
end
