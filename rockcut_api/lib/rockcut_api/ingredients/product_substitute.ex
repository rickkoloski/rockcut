defmodule RockcutApi.Ingredients.ProductSubstitute do
  @moduledoc """
  D67 §6.3 (decision 8): one entry in a grain product's ordered list of
  substitutes. One-way: A listing B doesn't make B list A.
  `Ingredients.Substitutes` writes them.
  """
  use Ecto.Schema

  schema "product_substitutes" do
    field :position, :integer, default: 0
    belongs_to :product, RockcutApi.Ingredients.Product
    belongs_to :substitute_product, RockcutApi.Ingredients.Product

    timestamps(type: :utc_datetime)
  end
end
