defmodule RockcutApi.Repo.Migrations.D67StockLocations do
  @moduledoc """
  D67 Stop 3 (spec §8.1, §8.3; decisions 10–12, L11, L12; plan "Data" item 3).

  - `stock_locations` (name, position, active): seeded **Warehouse** (1) and
    **On-site** (2). Names are unique in any case among all rows, active or
    not (`name COLLATE NOCASE`).
  - `inventory_movements.location_id`, NOT NULL. SQLite can't add a NOT NULL
    column without a default, so the table is rebuilt as D65's
    `20261121120002` rebuilt `ingredient_products`: foreign keys off, every
    row copied with its id and its location filled in the same INSERT, the
    old table dropped, `foreign_key_check` empty before the commit. No other
    table points at `inventory_movements`.
  - **The fill rule** (decision 11): by the lot's ingredient's category key
    (its own, else its parent's, as `Ingredients.Catalog.key/1`): `grains`
    and `hops` → Warehouse; everything else (a category with no key too) →
    On-site. `RockcutApi.Ingredients.Locations.default_name_for_key/1` is the
    same rule for new rows, and a test holds them together.
  - Kind `moved`: there is no CHECK on `kind` (the schema validates it), so
    nothing changes in the table for it.
  - `location_readiness` (category_key, location_id, available) and
    `category_settings` (category_key, lead_days 0–14), one row per ingredient
    type that counts as need (§8.3): `grains`, `hops`, `sugars`, `fruits`,
    `spices` (the Catalog keys) and `water_salts`, `process_aids` (Other
    Consumables' two children, which share its key; Catalog knows them by
    name). Seeded: On-site available for every type, Warehouse for grains
    only, lead time 1 everywhere. A location added later gets no readiness
    rows: unticked for every type (L12).

  `down` drops the three tables and the column (rebuilt back). The `moved`
  pairs net to 0 on each lot, so they are deleted first; if any lot's `moved`
  rows don't sum to 0, `down` refuses (restore the pre-release snapshot).
  Where stock sat is lost.
  """
  use Ecto.Migration

  @disable_ddl_transaction true
  @disable_migration_lock true

  @columns ~w(id lot_id kind quantity occurred_on partner_party_id note entered_by_id
              inserted_at updated_at purchase_order_line_id unit_cost batch_id)

  @types ~w(grains hops sugars fruits spices water_salts process_aids)

  @now "strftime('%Y-%m-%dT%H:%M:%SZ', 'now')"

  def up do
    in_transaction_without_fks(fn ->
      q!("""
      CREATE TABLE "stock_locations" (
        "id" INTEGER PRIMARY KEY AUTOINCREMENT,
        "name" TEXT NOT NULL,
        "position" INTEGER NOT NULL,
        "active" INTEGER DEFAULT true NOT NULL,
        "inserted_at" TEXT NOT NULL,
        "updated_at" TEXT NOT NULL
      )
      """)

      q!(
        ~s|CREATE UNIQUE INDEX "stock_locations_name_index" ON "stock_locations" ("name" COLLATE NOCASE)|
      )

      q!("""
      INSERT INTO stock_locations (name, position, active, inserted_at, updated_at)
      VALUES ('Warehouse', 1, true, #{@now}, #{@now}), ('On-site', 2, true, #{@now}, #{@now})
      """)

      rebuild_movements!(
        ~s|"location_id" INTEGER NOT NULL CONSTRAINT "inventory_movements_location_id_fkey"
          REFERENCES "stock_locations"("id") ON DELETE RESTRICT,|,
        ["location_id"],
        """
        SELECT #{Enum.map_join(@columns, ", ", &"m.#{&1}")},
          CASE WHEN coalesce(c.key, p.key) IN ('grains', 'hops')
            THEN (SELECT id FROM stock_locations WHERE name = 'Warehouse')
            ELSE (SELECT id FROM stock_locations WHERE name = 'On-site') END
        FROM inventory_movements m
        JOIN ingredient_lots l ON l.id = m.lot_id
        JOIN ingredients i ON i.id = l.ingredient_id
        LEFT JOIN ingredient_categories c ON c.id = i.category_id
        LEFT JOIN ingredient_categories p ON p.id = c.parent_id
        """
      )

      q!(
        ~s|CREATE INDEX "inventory_movements_location_id_index" ON "inventory_movements" ("location_id")|
      )

      q!(
        ~s|CREATE INDEX "inventory_movements_lot_id_location_id_index" ON "inventory_movements" ("lot_id", "location_id")|
      )

      q!("""
      CREATE TABLE "location_readiness" (
        "id" INTEGER PRIMARY KEY AUTOINCREMENT,
        "category_key" TEXT NOT NULL,
        "location_id" INTEGER NOT NULL CONSTRAINT "location_readiness_location_id_fkey"
          REFERENCES "stock_locations"("id") ON DELETE CASCADE,
        "available" INTEGER DEFAULT false NOT NULL,
        "inserted_at" TEXT NOT NULL,
        "updated_at" TEXT NOT NULL
      )
      """)

      q!(
        ~s|CREATE UNIQUE INDEX "location_readiness_category_key_location_id_index" ON "location_readiness" ("category_key", "location_id")|
      )

      q!(
        ~s|CREATE INDEX "location_readiness_location_id_index" ON "location_readiness" ("location_id")|
      )

      q!("""
      CREATE TABLE "category_settings" (
        "id" INTEGER PRIMARY KEY AUTOINCREMENT,
        "category_key" TEXT NOT NULL,
        "lead_days" INTEGER DEFAULT 1 NOT NULL
          CONSTRAINT "category_settings_lead_days_range" CHECK (lead_days BETWEEN 0 AND 14),
        "inserted_at" TEXT NOT NULL,
        "updated_at" TEXT NOT NULL
      )
      """)

      q!(
        ~s|CREATE UNIQUE INDEX "category_settings_category_key_index" ON "category_settings" ("category_key")|
      )

      for key <- @types do
        q!(
          """
          INSERT INTO location_readiness (category_key, location_id, available, inserted_at, updated_at)
          SELECT ?, id, CASE WHEN name = 'On-site' OR (name = 'Warehouse' AND ? = 'grains')
            THEN true ELSE false END, #{@now}, #{@now}
          FROM stock_locations
          """,
          [key, key]
        )

        q!(
          "INSERT INTO category_settings (category_key, lead_days, inserted_at, updated_at) " <>
            "VALUES (?, 1, #{@now}, #{@now})",
          [key]
        )
      end
    end)
  end

  def down do
    case q!("""
         SELECT lot_id FROM inventory_movements WHERE kind = 'moved'
         GROUP BY lot_id HAVING sum(quantity) != 0 ORDER BY lot_id
         """) do
      %{rows: []} ->
        :ok

      %{rows: rows} ->
        raise "The moves on lots #{Enum.map_join(rows, ", ", &hd/1)} don't net to 0; " <>
                "restore the pre-release snapshot."
    end

    in_transaction_without_fks(fn ->
      q!("DELETE FROM inventory_movements WHERE kind = 'moved'")
      q!(~s|DROP TABLE "category_settings"|)
      q!(~s|DROP TABLE "location_readiness"|)

      rebuild_movements!(
        "",
        [],
        "SELECT #{Enum.map_join(@columns, ", ", &"m.#{&1}")} FROM inventory_movements m"
      )

      q!(~s|DROP TABLE "stock_locations"|)
    end)
  end

  # The table as it is before D67 (20261122120004), with `extra_column` (SQL,
  # ending in a comma, or "") added; `select` gives @columns ++ `extra`.
  defp rebuild_movements!(extra_column, extra, select) do
    cols = Enum.map_join(@columns ++ extra, ", ", &~s|"#{&1}"|)

    q!("""
    CREATE TABLE "inventory_movements_new" (
      "id" INTEGER PRIMARY KEY AUTOINCREMENT,
      "lot_id" INTEGER NOT NULL CONSTRAINT "inventory_movements_lot_id_fkey"
        REFERENCES "ingredient_lots"("id") ON DELETE CASCADE,
      "kind" TEXT NOT NULL,
      "quantity" DECIMAL NOT NULL,
      "occurred_on" TEXT NOT NULL,
      "partner_party_id" INTEGER CONSTRAINT "inventory_movements_partner_party_id_fkey"
        REFERENCES "parties"("id") ON DELETE RESTRICT,
      "note" TEXT,
      "entered_by_id" INTEGER CONSTRAINT "inventory_movements_entered_by_id_fkey"
        REFERENCES "users"("id") ON DELETE SET NULL,
      "inserted_at" TEXT NOT NULL,
      "updated_at" TEXT NOT NULL,
      "purchase_order_line_id" INTEGER CONSTRAINT "inventory_movements_purchase_order_line_id_fkey"
        REFERENCES "purchase_order_lines"("id") ON DELETE RESTRICT,
      "unit_cost" DECIMAL,
      #{extra_column}
      "batch_id" INTEGER CONSTRAINT "inventory_movements_batch_id_fkey"
        REFERENCES "batches"("id") ON DELETE RESTRICT
    )
    """)

    q!(~s|INSERT INTO "inventory_movements_new" (#{cols}) #{select}|)

    %{rows: [[old]]} = q!("SELECT count(*) FROM inventory_movements")
    %{rows: [[new]]} = q!("SELECT count(*) FROM inventory_movements_new")
    if old != new, do: raise("inventory_movements: #{old} rows, #{new} copied")

    q!(~s|DROP TABLE "inventory_movements"|)
    q!(~s|ALTER TABLE "inventory_movements_new" RENAME TO "inventory_movements"|)

    for {name, cols} <- [
          {"lot_id_occurred_on", ~s|"lot_id", "occurred_on"|},
          {"partner_party_id", ~s|"partner_party_id"|},
          {"purchase_order_line_id", ~s|"purchase_order_line_id"|},
          {"batch_id", ~s|"batch_id"|}
        ] do
      q!(~s|CREATE INDEX "inventory_movements_#{name}_index" ON "inventory_movements" (#{cols})|)
    end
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
