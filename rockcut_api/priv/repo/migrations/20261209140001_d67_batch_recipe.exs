defmodule RockcutApi.Repo.Migrations.D67BatchRecipe do
  @moduledoc """
  D67 plan "Data (migrations)" item 2 (spec §4.1):

    * `batches.recipe_version_id`: the recipe version the batch will brew
      (nullable: a brand with no recipe yet). A version with a batch on it
      can't be deleted (`ON DELETE RESTRICT`, and `Recipes.used_by/1`
      refuses first with a sentence). A split's part has none of its own
      (L3): `batches_part_recipe`.
    * `batches.turns`: 1–3 when the batch has a recipe, NULL when it
      hasn't (`batches_turns`).
    * `batches.day_one_turns`: NULL unless the batch is brewed over two
      days; then 0..turns (`batches_day_one_turns`). NULL = the default
      split (larger half first).

  No rebuild: SQLite's `ADD COLUMN` takes a named CHECK that reads the
  row's other columns, and every existing row passes (all three NULL).
  `down` drops the three columns in reverse order (a column can't be
  dropped while another column's check reads it); it refuses while any
  batch has a recipe (rollback on prod needs the pre-release snapshot).
  """
  use Ecto.Migration

  def up do
    execute("""
    ALTER TABLE "batches" ADD COLUMN "recipe_version_id" INTEGER
      CONSTRAINT "batches_recipe_version_id_fkey" REFERENCES "recipe_versions"("id") ON DELETE RESTRICT
      CONSTRAINT "batches_part_recipe" CHECK (split_parent_id IS NULL OR recipe_version_id IS NULL)
    """)

    execute("""
    ALTER TABLE "batches" ADD COLUMN "turns" INTEGER
      CONSTRAINT "batches_turns" CHECK (
        (recipe_version_id IS NULL AND turns IS NULL) OR
        (recipe_version_id IS NOT NULL AND turns BETWEEN 1 AND 3)
      )
    """)

    execute("""
    ALTER TABLE "batches" ADD COLUMN "day_one_turns" INTEGER
      CONSTRAINT "batches_day_one_turns" CHECK (
        day_one_turns IS NULL OR
        (brew_two_days = 1 AND turns IS NOT NULL AND day_one_turns BETWEEN 0 AND turns)
      )
    """)

    create index(:batches, [:recipe_version_id])
  end

  def down do
    case repo().query!("SELECT id FROM batches WHERE recipe_version_id IS NOT NULL ORDER BY id") do
      %{rows: []} ->
        :ok

      %{rows: rows} ->
        raise "Batches #{Enum.map_join(rows, ", ", &hd/1)} have recipes; " <>
                "restore the pre-release snapshot instead."
    end

    drop index(:batches, [:recipe_version_id])
    execute(~s|ALTER TABLE "batches" DROP COLUMN "day_one_turns"|)
    execute(~s|ALTER TABLE "batches" DROP COLUMN "turns"|)
    execute(~s|ALTER TABLE "batches" DROP COLUMN "recipe_version_id"|)
  end
end
