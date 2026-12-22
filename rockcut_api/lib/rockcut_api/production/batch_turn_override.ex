defmodule RockcutApi.Production.BatchTurnOverride do
  @moduledoc """
  D66 §4.1 (decision 3): one turn's own values for one line of a batch's
  copy. Each field set here wins over the batch line for that turn only;
  nil = the batch line's. `fields/0` lists what a turn can override.
  """
  use Ecto.Schema

  @fields ~w(amount unit amount_text product_id ingredient_id form use minutes preferred_lot_id
    skipped)a

  @doc "The fields a turn can override."
  def fields, do: @fields

  schema "batch_turn_overrides" do
    field :turn_number, :integer
    field :amount, :decimal
    field :unit, :string
    field :amount_text, :string
    field :form, :string
    field :use, :string
    field :minutes, :decimal
    field :skipped, :boolean

    belongs_to :batch, RockcutApi.Brewing.Batch
    belongs_to :batch_recipe_line, RockcutApi.Production.BatchRecipeLine
    belongs_to :product, RockcutApi.Ingredients.Product
    belongs_to :ingredient, RockcutApi.Brewing.Ingredient
    belongs_to :preferred_lot, RockcutApi.Brewing.IngredientLot

    timestamps(type: :utc_datetime)
  end
end
