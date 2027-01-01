defmodule RockcutApi.Fermentation.RemovedLine do
  @moduledoc """
  D73 (spec §6, L9): a dry hop or fermenter line taken off one batch with
  **Remove from this batch** (on a split's part, **Remove from this part**),
  keyed as `Fermentation.Check` is: `kind`, `recipe_day`, and the item.

    * On a **part** the row is what removes the line: `Fermentation.Lines`
      and planned need both leave it out. The parent, its recipe, and the
      other parts don't change.
    * On an **unsplit batch** the line is skipped in the batch's own recipe,
      and the row names the copy lines that were (`copy_line_ids`), so the
      screen can show it and Undo can put back exactly those.

  `production_step_id` is the step the removal checked off (nil: none), which
  Undo opens again. Written only by `Fermentation.Checks`.
  """
  use Ecto.Schema

  schema "fermentation_removed_lines" do
    field :kind, :string
    field :recipe_day, :integer
    field :form, :string
    field :copy_line_ids, {:array, :integer}, default: []
    field :removed_at, :utc_datetime

    belongs_to :batch, RockcutApi.Brewing.Batch
    belongs_to :product, RockcutApi.Ingredients.Product
    belongs_to :ingredient, RockcutApi.Brewing.Ingredient
    belongs_to :production_step, RockcutApi.Production.Step
    belongs_to :removed_by, RockcutApi.Accounts.User
    belongs_to :device, RockcutApi.Accounts.User

    timestamps(type: :utc_datetime)
  end

  @doc "The item (`{:hop, ingredient_id, form}` or `{:product, id}`)."
  def item(%{kind: "dry_hop", ingredient_id: i, form: f}), do: {:hop, i, f}
  def item(%{product_id: p}), do: {:product, p}
end
