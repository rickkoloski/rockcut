defmodule RockcutApi.Fermentation.Check do
  @moduledoc """
  D69 §5.2–5.3 (decisions 4–7, L8): one summed dry hop or fermenter line
  checked off on a batch: the item (`product_id`, or a hop's
  `ingredient_id` + `form`) on one recipe day and kind, across the brewed
  turns; the amount in the item's unit, `source_needed`, when it went in
  (`added_at`) and was checked, who and on which device, `client_id`,
  `lock_version`, and `group_key` (the lines one group Check checked). Its
  `used` movements name it (`inventory_movements.fermentation_check_id`).
  Written only by `Fermentation.Checks`.
  """
  use Ecto.Schema

  schema "fermentation_checks" do
    field :recipe_day, :integer
    field :kind, :string
    field :form, :string
    field :amount, :decimal
    field :unit, :string
    field :source_needed, :decimal, default: Decimal.new(0)
    field :added_at, :utc_datetime
    field :checked_at, :utc_datetime
    field :client_id, :string
    field :lock_version, :integer, default: 1
    field :group_key, :string

    belongs_to :batch, RockcutApi.Brewing.Batch
    belongs_to :ingredient, RockcutApi.Brewing.Ingredient
    belongs_to :product, RockcutApi.Ingredients.Product
    belongs_to :checked_by, RockcutApi.Accounts.User
    belongs_to :device, RockcutApi.Accounts.User

    has_many :movements, RockcutApi.Ingredients.Movement, foreign_key: :fermentation_check_id

    timestamps(type: :utc_datetime)
  end

  @doc "The line item this check is for (`{:hop, ingredient_id, form}` or `{:product, id}`)."
  def item(%__MODULE__{kind: "dry_hop", ingredient_id: i, form: f}), do: {:hop, i, f}
  def item(%__MODULE__{product_id: p}), do: {:product, p}
end
