defmodule RockcutApi.Fermentation.AddedLine do
  @moduledoc """
  D69 decision 43 (spec §5.2): a line added with **+ Add addition** on one
  batch: a dry hop or fermenter line on one day (`recipe_day`, from the
  first brew day) and `kind`, its item, `section`, `use`, the **batch's
  total** `amount` in the item's `unit` (`amount_text` as typed), the lot to
  draw first, who, on which device, `client_id`. Not on the recipe or a copy
  set. Written only by `Fermentation.Added`; read by `Fermentation.Lines`
  and planned need.
  """
  use Ecto.Schema

  schema "fermentation_added_lines" do
    field :recipe_day, :integer
    field :kind, :string
    field :section, :string
    field :use, :string
    field :form, :string
    field :amount, :decimal
    field :amount_text, :string
    field :unit, :string
    field :client_id, :string

    belongs_to :batch, RockcutApi.Brewing.Batch
    belongs_to :ingredient, RockcutApi.Brewing.Ingredient
    belongs_to :product, RockcutApi.Ingredients.Product
    belongs_to :preferred_lot, RockcutApi.Brewing.IngredientLot
    belongs_to :by, RockcutApi.Accounts.User
    belongs_to :device, RockcutApi.Accounts.User

    timestamps(type: :utc_datetime)
  end

  @doc "The item (`{:hop, ingredient_id, form}` or `{:product, id}`)."
  def item(%__MODULE__{kind: "dry_hop", ingredient_id: i, form: f}), do: {:hop, i, f}
  def item(%__MODULE__{product_id: p}), do: {:product, p}
end
