defmodule RockcutApi.Repo.Migrations.D67Substitutes do
  @moduledoc """
  D67 Stop 5 (spec §6.2 item 2, §6.3; decisions 7–8, L10, L13; plan "Data"
  item 4).

  - `product_substitutes` (product_id, substitute_product_id, position): a
    grain product's ordered list of other grain products it can be swapped
    for. One-way (A lists B doesn't make B list A). No self
    (`product_substitutes_not_self`), no duplicates (unique pair). "Grain
    only" crosses tables, so the changeset enforces it (422 sentence).
    Positions aren't unique: a reorder rewrites them all in one write.
    Deleting either product removes the row (`ON DELETE CASCADE`): a list
    entry means nothing without both products.
  - `batch_substitutions` (batch_id, recipe_line_id, product_id, amount): one
    per batch and recipe line (unique), the amount in the line's unit (> 0;
    the line's own amount unless the brewer changes it, L10).
    * The batch goes → its substitutions go with it (`CASCADE`).
    * The recipe line goes (its version deleted; a batch's version can't be,
      so this is only ever an unused version) → the substitution goes
      (`CASCADE`). Changing a batch's recipe or version removes its
      substitutions in code (they name the old version's lines).
    * The substitute product can't be deleted while a batch uses it
      (`RESTRICT`); `Products` refuses first with a sentence ("… is the
      substitute on batch #41.").

  Reversible: `down` drops both tables (the substitutions are lost; nothing
  else points at them).
  """
  use Ecto.Migration

  def change do
    create table(:product_substitutes) do
      add :product_id, references(:ingredient_products, on_delete: :delete_all), null: false

      add :substitute_product_id, references(:ingredient_products, on_delete: :delete_all),
        null: false,
        check: %{
          name: "product_substitutes_not_self",
          expr: "substitute_product_id != product_id"
        }

      add :position, :integer, null: false, default: 0
      timestamps(type: :utc_datetime)
    end

    create unique_index(:product_substitutes, [:product_id, :substitute_product_id])
    create index(:product_substitutes, [:substitute_product_id])

    create table(:batch_substitutions) do
      add :batch_id, references(:batches, on_delete: :delete_all), null: false
      add :recipe_line_id, references(:recipe_lines, on_delete: :delete_all), null: false
      add :product_id, references(:ingredient_products, on_delete: :restrict), null: false

      add :amount, :decimal,
        null: false,
        check: %{name: "batch_substitutions_amount_positive", expr: "amount > 0"}

      timestamps(type: :utc_datetime)
    end

    create unique_index(:batch_substitutions, [:batch_id, :recipe_line_id])
    create index(:batch_substitutions, [:recipe_line_id])
    create index(:batch_substitutions, [:product_id])
  end
end
