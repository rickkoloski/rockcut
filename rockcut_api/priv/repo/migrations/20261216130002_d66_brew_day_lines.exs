defmodule RockcutApi.Repo.Migrations.D66BrewDayLines do
  @moduledoc """
  D66 Stop 3 (L8, LEAD 5; decision 18): lines added on brew day.

  A line added from a turn screen (Add line on a recipe-less turn, the sugar
  calculator's kettle sugar) is a `batch_recipe_lines` row marked
  `added_on_brew_day` that belongs to **that turn only**:

  - `brew_turn_number`: the turn it was added on (nil = every turn of the
    set, as before). `BatchCopy.lines_for_turn/2` lists a turn's own lines
    with its set.
  - `recipe_version_id` may be NULL: a batch with no recipe has no set, so
    its turn's added lines name no version.

  SQLite can't drop a NOT NULL, so the table is rebuilt as D67's
  `20261210120001` rebuilt `inventory_movements`: foreign keys off, every row
  copied with its id, the old table dropped and the new one renamed in its
  place (`brew_turn_checks` and `batch_turn_overrides` keep pointing at
  `batch_recipe_lines` by name), `foreign_key_check` empty before the commit.
  This table isn't on prod (D66 makes it).

  `down` deletes the version-less rows (and their checks and turn values),
  then rebuilds the table as it was.
  """
  use Ecto.Migration

  @disable_ddl_transaction true
  @disable_migration_lock true

  @columns ~w(id batch_id recipe_version_id source_line_id section position product_id
              ingredient_id form amount unit amount_text use minutes day note bittering auto
              pitch_rate preferred_lot_id skipped added_on_brew_day inserted_at updated_at)

  def up, do: rebuild(true)

  def down do
    rebuild(false)
  end

  defp rebuild(up?) do
    in_transaction_without_fks(fn ->
      unless up? do
        q!(
          "DELETE FROM brew_turn_checks WHERE batch_recipe_line_id IN " <>
            "(SELECT id FROM batch_recipe_lines WHERE recipe_version_id IS NULL)"
        )

        q!(
          "DELETE FROM batch_turn_overrides WHERE batch_recipe_line_id IN " <>
            "(SELECT id FROM batch_recipe_lines WHERE recipe_version_id IS NULL)"
        )

        q!(
          "UPDATE inventory_movements SET brew_turn_check_id = NULL WHERE brew_turn_check_id NOT IN " <>
            "(SELECT id FROM brew_turn_checks)"
        )

        q!("DELETE FROM batch_recipe_lines WHERE recipe_version_id IS NULL")
      end

      version_null = if up?, do: "", else: " NOT NULL"
      turn_col = if up?, do: ~s|, "brew_turn_number" INTEGER|, else: ""

      q!("""
      CREATE TABLE "batch_recipe_lines_new" (
        "id" INTEGER PRIMARY KEY AUTOINCREMENT,
        "batch_id" INTEGER NOT NULL CONSTRAINT "batch_recipe_lines_batch_id_fkey"
          REFERENCES "batches"("id") ON DELETE CASCADE,
        "recipe_version_id" INTEGER#{version_null} CONSTRAINT "batch_recipe_lines_recipe_version_id_fkey"
          REFERENCES "recipe_versions"("id") ON DELETE RESTRICT,
        "source_line_id" INTEGER CONSTRAINT "batch_recipe_lines_source_line_id_fkey"
          REFERENCES "recipe_lines"("id") ON DELETE SET NULL,
        "section" TEXT NOT NULL,
        "position" INTEGER DEFAULT 0 NOT NULL,
        "product_id" INTEGER CONSTRAINT "batch_recipe_lines_product_id_fkey"
          REFERENCES "ingredient_products"("id") ON DELETE RESTRICT,
        "ingredient_id" INTEGER CONSTRAINT "batch_recipe_lines_ingredient_id_fkey"
          REFERENCES "ingredients"("id") ON DELETE RESTRICT,
        "form" TEXT,
        "amount" DECIMAL,
        "unit" TEXT,
        "amount_text" TEXT,
        "use" TEXT,
        "minutes" DECIMAL,
        "day" INTEGER,
        "note" TEXT,
        "bittering" INTEGER DEFAULT false NOT NULL,
        "auto" INTEGER DEFAULT false NOT NULL,
        "pitch_rate" DECIMAL,
        "preferred_lot_id" INTEGER CONSTRAINT "batch_recipe_lines_preferred_lot_id_fkey"
          REFERENCES "ingredient_lots"("id") ON DELETE SET NULL,
        "skipped" INTEGER DEFAULT false NOT NULL,
        "added_on_brew_day" INTEGER DEFAULT false NOT NULL,
        "inserted_at" TEXT NOT NULL,
        "updated_at" TEXT NOT NULL#{turn_col}
      )
      """)

      cols = Enum.map_join(@columns, ", ", &~s|"#{&1}"|)

      q!(
        ~s|INSERT INTO "batch_recipe_lines_new" (#{cols}) SELECT #{cols} FROM "batch_recipe_lines"|
      )

      %{rows: [[old]]} = q!("SELECT count(*) FROM batch_recipe_lines")
      %{rows: [[new]]} = q!("SELECT count(*) FROM batch_recipe_lines_new")
      if old != new, do: raise("batch_recipe_lines: #{old} rows, #{new} copied")

      q!(~s|DROP TABLE "batch_recipe_lines"|)
      q!(~s|ALTER TABLE "batch_recipe_lines_new" RENAME TO "batch_recipe_lines"|)

      for {name, cols} <- [
            {"batch_id_recipe_version_id", ~s|"batch_id", "recipe_version_id"|},
            {"recipe_version_id", ~s|"recipe_version_id"|},
            {"source_line_id", ~s|"source_line_id"|},
            {"product_id", ~s|"product_id"|},
            {"ingredient_id", ~s|"ingredient_id"|},
            {"preferred_lot_id", ~s|"preferred_lot_id"|}
          ] do
        q!(~s|CREATE INDEX "batch_recipe_lines_#{name}_index" ON "batch_recipe_lines" (#{cols})|)
      end
    end)
  end

  defp q!(sql, params \\ []), do: repo().query!(sql, params)

  defp in_transaction_without_fks(fun) do
    repo().checkout(fn ->
      q!("PRAGMA foreign_keys = OFF")

      try do
        {:ok, _} =
          repo().transaction(fn ->
            fun.()

            case q!("PRAGMA foreign_key_check") do
              %{rows: []} -> :ok
              %{rows: rows} -> raise "foreign_key_check failed: #{inspect(rows)}"
            end
          end)
      after
        q!("PRAGMA foreign_keys = ON")
      end
    end)
  end
end
