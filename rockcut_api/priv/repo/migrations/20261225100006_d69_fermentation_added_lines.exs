defmodule RockcutApi.Repo.Migrations.D69FermentationAddedLines do
  @moduledoc """
  D69 Stop 3 (decision 43, spec §5.2): **+ Add addition**, an unplanned dry
  hop or fermenter line on one batch, typed on a day stage of the
  Fermentation screen. The recipe and the batch's copy sets are unchanged:
  the line is on the batch, not on a version's copy set (a line on a copy
  set would be summed per turn, "2 turns × …"), and `amount` is **the
  batch's total**, as typed.

  The line's day (`recipe_day`, the stage's day from the first brew day) and
  `kind` (`dry_hop` / `other`) tie it to the day's addition step through
  `fermentation_links` as any other line; the item (`product_id`, or a
  hop's `ingredient_id` + `form`), `section` (`hop_dry`, `sugar`, `fruit`,
  `spice`, `process_aid`), `use` (`fermenter`; nil for a dry hop), the
  amount in the item's `unit` with `amount_text` as typed, the lot to draw
  first (`preferred_lot_id`), who, on which device, and `client_id`. One per
  item, day and kind on a batch. Remove from this batch deletes the row
  (its `batch_events` row stays).

  Reversible: `down` drops the table.
  """
  use Ecto.Migration

  def change do
    create table(:fermentation_added_lines) do
      add :batch_id, references(:batches, on_delete: :delete_all), null: false
      add :recipe_day, :integer, null: false
      add :kind, :string, null: false
      add :section, :string, null: false
      add :use, :string
      add :ingredient_id, references(:ingredients, on_delete: :restrict)
      add :product_id, references(:ingredient_products, on_delete: :restrict)
      add :form, :string
      add :amount, :decimal, null: false
      add :amount_text, :string
      add :unit, :string, null: false
      add :preferred_lot_id, references(:ingredient_lots, on_delete: :nilify_all)
      add :by_id, references(:users, on_delete: :nilify_all)
      add :device_id, references(:users, on_delete: :nilify_all)
      add :client_id, :string
      timestamps(type: :utc_datetime)
    end

    execute(
      """
      CREATE UNIQUE INDEX fermentation_added_lines_item_index ON fermentation_added_lines
        (batch_id, recipe_day, kind, COALESCE(product_id, 0), COALESCE(ingredient_id, 0),
         COALESCE(form, ''))
      """,
      "DROP INDEX fermentation_added_lines_item_index"
    )

    create unique_index(:fermentation_added_lines, [:batch_id, :client_id],
             where: "client_id IS NOT NULL",
             name: :fermentation_added_lines_client_id_index
           )

    create index(:fermentation_added_lines, [:product_id])
    create index(:fermentation_added_lines, [:ingredient_id])
    create index(:fermentation_added_lines, [:preferred_lot_id])
    create index(:fermentation_added_lines, [:by_id])
    create index(:fermentation_added_lines, [:device_id])
  end
end
