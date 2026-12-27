defmodule RockcutApi.Repo.Migrations.D69FermentationChecks do
  @moduledoc """
  D69 Stop 1 (spec §5.2–5.3, L8): a dry hop or fermenter line checked off
  after brew day, on the batch (not a turn). One row per summed line: the
  item (`product_id`, or a hop's `ingredient_id` + `form`) on one recipe
  day (`recipe_day`) and `kind` (`dry_hop` / `other`), across the brewed
  turns. The amount in the item's unit, `source_needed` (what couldn't be
  drawn), when it went in (`added_at`) and was checked (`checked_at`), who
  and on which device, the screen's `client_id` (a repeat answers the
  first), `lock_version`, and `group_key` (the lines checked together by
  one group Check). Its `used` movements name it
  (`inventory_movements.fermentation_check_id`). One check per line: a
  unique index on the batch, day, kind and item.
  """
  use Ecto.Migration

  def change do
    create table(:fermentation_checks) do
      add :batch_id, references(:batches, on_delete: :delete_all), null: false
      add :recipe_day, :integer, null: false
      add :kind, :string, null: false
      add :ingredient_id, references(:ingredients, on_delete: :restrict)
      add :product_id, references(:ingredient_products, on_delete: :restrict)
      add :form, :string
      add :amount, :decimal, null: false
      add :unit, :string, null: false
      add :source_needed, :decimal, null: false, default: 0
      add :added_at, :utc_datetime, null: false
      add :checked_at, :utc_datetime, null: false
      add :checked_by_id, references(:users, on_delete: :nilify_all)
      add :device_id, references(:users, on_delete: :nilify_all)
      add :client_id, :string
      add :lock_version, :integer, null: false, default: 1
      add :group_key, :string
      timestamps(type: :utc_datetime)
    end

    execute(
      """
      CREATE UNIQUE INDEX fermentation_checks_line_index ON fermentation_checks
        (batch_id, recipe_day, kind, COALESCE(product_id, 0), COALESCE(ingredient_id, 0),
         COALESCE(form, ''))
      """,
      "DROP INDEX fermentation_checks_line_index"
    )

    create unique_index(:fermentation_checks, [:batch_id, :client_id],
             where: "client_id IS NOT NULL",
             name: :fermentation_checks_client_id_index
           )

    create index(:fermentation_checks, [:checked_by_id])
    create index(:fermentation_checks, [:device_id])
    create index(:fermentation_checks, [:product_id])
    create index(:fermentation_checks, [:ingredient_id])

    alter table(:inventory_movements) do
      add :fermentation_check_id, references(:fermentation_checks, on_delete: :nilify_all)
    end

    create index(:inventory_movements, [:fermentation_check_id])
  end
end
