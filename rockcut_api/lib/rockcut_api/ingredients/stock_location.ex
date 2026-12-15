defmodule RockcutApi.Ingredients.StockLocation do
  @moduledoc """
  D67 §8.1 (decision 10): a place stock is kept, Warehouse and On-site to
  start. Names are unique in any case among all rows, active or not (the
  index is `name COLLATE NOCASE`). A movement names one (`location_id`); a
  lot's on hand there is the sum of its movements there.
  """
  use Ecto.Schema
  import Ecto.Changeset

  schema "stock_locations" do
    field :name, :string
    field :position, :integer
    field :active, :boolean, default: true

    timestamps(type: :utc_datetime)
  end

  def changeset(location, attrs) do
    location
    |> cast(attrs, [:name, :position, :active])
    |> update_change(:name, &String.trim/1)
    |> validate_required([:name, :position])
    |> validate_length(:name, max: 60)
    |> unique_constraint(:name,
      name: "stock_locations_name_index",
      message: "is already a location"
    )
  end
end
