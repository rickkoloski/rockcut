defmodule RockcutApi.Production.BatchSubstitution do
  @moduledoc """
  D67 §6.2 item 2 (L10): a batch uses a substitute grain for one recipe
  line: `product_id` instead of the line's product, `amount` per turn in the
  line's unit (the line's own amount unless the brewer changed it). One per
  batch and line. Planned need reads it (`Planning.NeedInput`); D66 copies
  it into the batch's own recipe. `Production.Substitutions` writes them.
  """
  use Ecto.Schema

  schema "batch_substitutions" do
    field :amount, :decimal
    belongs_to :batch, RockcutApi.Brewing.Batch
    belongs_to :recipe_line, RockcutApi.Recipes.Line
    belongs_to :product, RockcutApi.Ingredients.Product

    timestamps(type: :utc_datetime)
  end
end
