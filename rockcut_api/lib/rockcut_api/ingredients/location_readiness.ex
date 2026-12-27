defmodule RockcutApi.Ingredients.LocationReadiness do
  @moduledoc """
  D67 §8.3 (decision 12, L12): whether stock of an ingredient type in a
  location is available for use. A type with no row for a location is not
  (a new location starts unticked for every type).
  """
  use Ecto.Schema

  schema "location_readiness" do
    field :category_key, :string
    field :available, :boolean, default: false
    belongs_to :location, RockcutApi.Ingredients.StockLocation

    timestamps(type: :utc_datetime)
  end
end
