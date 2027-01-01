defmodule RockcutApi.Repo.Migrations.D73FermentationRemovedLines do
  @moduledoc """
  D73 Stop 5 (spec §6, §8, L9): a dry hop or fermenter line taken off a
  batch with Remove from this batch (or from a split's part). One row per
  batch and line, keyed as `fermentation_checks` keys it: `kind`,
  `recipe_day`, and the item (`product_id`, or a hop's `ingredient_id` +
  `form`), so a removal stays when the line's step moves. With who, on which
  device, and when; the step the removal checked off (nil: none); and, on an
  unsplit batch, the copy lines it skipped (`copy_line_ids`; empty on a
  part). Nothing is filled in. `down` drops the table.
  """
  use Ecto.Migration

  def change do
    create table(:fermentation_removed_lines) do
      add :batch_id, references(:batches, on_delete: :delete_all), null: false
      add :kind, :string, null: false
      add :recipe_day, :integer, null: false
      add :product_id, references(:ingredient_products, on_delete: :delete_all)
      add :ingredient_id, references(:ingredients, on_delete: :delete_all)
      add :form, :string
      add :copy_line_ids, {:array, :integer}, null: false, default: "[]"
      add :production_step_id, references(:production_steps, on_delete: :nilify_all)
      add :removed_at, :utc_datetime, null: false
      add :removed_by_id, references(:users, on_delete: :nilify_all)
      add :device_id, references(:users, on_delete: :nilify_all)
      timestamps(type: :utc_datetime)
    end

    execute(
      """
      CREATE UNIQUE INDEX fermentation_removed_lines_line_index ON fermentation_removed_lines
        (batch_id, recipe_day, kind, COALESCE(product_id, 0), COALESCE(ingredient_id, 0),
         COALESCE(form, ''))
      """,
      "DROP INDEX fermentation_removed_lines_line_index"
    )

    create index(:fermentation_removed_lines, [:product_id])
    create index(:fermentation_removed_lines, [:ingredient_id])
    create index(:fermentation_removed_lines, [:production_step_id])
    create index(:fermentation_removed_lines, [:removed_by_id])
    create index(:fermentation_removed_lines, [:device_id])
  end
end
