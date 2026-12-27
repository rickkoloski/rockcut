defmodule RockcutApi.Repo.Migrations.D68BrandCategoriesAndFields do
  @moduledoc """
  D68 plan "Data", migration 2 (spec §4.5, §2.32–33, §14 A1):

    * `brand_categories` (UDM Product Category): Ale (knockout 68 °F) and
      Lager (53 °F), names unique ignoring case;
    * on `brands`: attenuation low / typical / high (%), a knockout
      temperature override, whirlpool and hop stand minute overrides, the
      default `process_template_id` (D46), and `category_id`, **required**.

  Every existing brand goes in Ale (Stop 1 lead decisions 3: the import
  places the 19 recipes' brands by the yeast rule; no name matching here).
  SQLite can't add a required reference in place, so `brands` is rebuilt
  as `ChangeBatchesForSchedule` rebuilds `batches`: foreign keys off, the
  rows copied, `foreign_key_check` empty before the commit. `batches` and
  `recipes` point at `brands` by name, so at the new table afterwards.
  """
  use Ecto.Migration

  @disable_ddl_transaction true
  @disable_migration_lock true

  @columns ~w(id name style description target_abv target_ibu target_srm status inserted_at updated_at)
  @now "strftime('%Y-%m-%dT%H:%M:%SZ', 'now')"

  def up do
    repo().query!("""
    CREATE TABLE IF NOT EXISTS "brand_categories" (
      "id" INTEGER PRIMARY KEY AUTOINCREMENT,
      "name" TEXT NOT NULL,
      "knockout_temp_f" DECIMAL NOT NULL,
      "position" INTEGER DEFAULT 0 NOT NULL,
      "inserted_at" TEXT NOT NULL, "updated_at" TEXT NOT NULL
    )
    """)

    repo().query!(
      ~s|CREATE UNIQUE INDEX IF NOT EXISTS "brand_categories_lower_name_index" ON "brand_categories" (lower("name"))|
    )

    for {name, knockout, position} <- [{"Ale", 68, 0}, {"Lager", 53, 1}] do
      repo().query!(
        """
        INSERT INTO brand_categories (name, knockout_temp_f, position, inserted_at, updated_at)
        VALUES (?, ?, ?, #{@now}, #{@now}) ON CONFLICT DO NOTHING
        """,
        [name, knockout, position]
      )
    end

    rebuild(
      """
      CREATE TABLE "brands_new" (
        "id" INTEGER PRIMARY KEY AUTOINCREMENT,
        "name" TEXT NOT NULL, "style" TEXT, "description" TEXT,
        "target_abv" DECIMAL, "target_ibu" DECIMAL, "target_srm" DECIMAL,
        "status" TEXT DEFAULT 'active' NOT NULL,
        "category_id" INTEGER NOT NULL CONSTRAINT "brands_category_id_fkey" REFERENCES "brand_categories"("id") ON DELETE RESTRICT,
        "attenuation_low_pct" DECIMAL, "attenuation_typical_pct" DECIMAL, "attenuation_high_pct" DECIMAL,
        "knockout_temp_f" DECIMAL,
        "whirlpool_min" INTEGER, "hop_stand_min" INTEGER,
        "process_template_id" INTEGER CONSTRAINT "brands_process_template_id_fkey" REFERENCES "process_templates"("id") ON DELETE SET NULL,
        "inserted_at" TEXT NOT NULL, "updated_at" TEXT NOT NULL
      )
      """,
      @columns ++ ["category_id"],
      @columns ++ ["(SELECT id FROM brand_categories WHERE name = 'Ale')"],
      [
        ~s|CREATE UNIQUE INDEX "brands_name_index" ON "brands" ("name")|,
        ~s|CREATE INDEX "brands_category_id_index" ON "brands" ("category_id")|,
        ~s|CREATE INDEX "brands_process_template_id_index" ON "brands" ("process_template_id")|
      ]
    )
  end

  def down do
    rebuild(
      """
      CREATE TABLE "brands_new" (
        "id" INTEGER PRIMARY KEY AUTOINCREMENT,
        "name" TEXT NOT NULL, "style" TEXT, "description" TEXT,
        "target_abv" DECIMAL, "target_ibu" DECIMAL, "target_srm" DECIMAL,
        "status" TEXT DEFAULT 'active' NOT NULL,
        "inserted_at" TEXT NOT NULL, "updated_at" TEXT NOT NULL
      )
      """,
      @columns,
      @columns,
      [~s|CREATE UNIQUE INDEX "brands_name_index" ON "brands" ("name")|]
    )

    repo().query!(~s|DROP TABLE IF EXISTS "brand_categories"|)
  end

  defp rebuild(create_sql, into, from, index_sqls) do
    into = Enum.map_join(into, ", ", &~s|"#{&1}"|)
    from = Enum.map_join(from, ", ", &if(&1 =~ "SELECT", do: &1, else: ~s|"#{&1}"|))

    repo().checkout(fn ->
      repo().query!("PRAGMA foreign_keys = OFF")

      try do
        {:ok, _} =
          repo().transaction(fn ->
            repo().query!(create_sql)
            repo().query!(~s|INSERT INTO "brands_new" (#{into}) SELECT #{from} FROM "brands"|)
            repo().query!(~s|DROP TABLE "brands"|)
            repo().query!(~s|ALTER TABLE "brands_new" RENAME TO "brands"|)
            Enum.each(index_sqls, fn sql -> repo().query!(sql) end)

            case repo().query!("PRAGMA foreign_key_check") do
              %{rows: []} -> :ok
              %{rows: rows} -> raise "foreign_key_check failed: #{inspect(rows)}"
            end
          end)
      after
        repo().query!("PRAGMA foreign_keys = ON")
      end
    end)
  end
end
