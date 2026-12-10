defmodule RockcutApi.Migrations.D67StockLocationsTest do
  @moduledoc """
  D67 Stop 3 (`d67_stock_locations`) run for real. It rebuilds
  `inventory_movements` with foreign keys off, which SQLite can't do inside a
  transaction, so (as `ProductLockVersionAndGrainOnlyOfferFormTest`) it runs on
  a database file of its own, every migration up to the one before it.

  Up: the fill rule per category (decision 11): grains (a sub-category too)
  and hops → Warehouse; sugars, fruits, spices, Water Salts, Process Aids,
  another Other Consumables child, yeast and a category with no key →
  On-site; every row kept with its id and values; `location_id` NOT NULL;
  the two locations, names unique in any case; readiness and lead time seeded
  per §8.3. Down: the column and the three tables gone, `moved` pairs removed,
  every other row back as it was; unbalanced moves refuse.
  """
  use ExUnit.Case, async: false

  alias RockcutApi.Repo

  @version 20_261_210_120_001
  @before 20_261_209_140_002
  @now "2026-12-10T12:00:00Z"

  setup do
    path =
      Path.join(System.tmp_dir!(), "rockcut_migration_#{System.unique_integer([:positive])}.db")

    {:ok, pid} =
      Repo.start_link(
        name: nil,
        database: path,
        pool: DBConnection.ConnectionPool,
        pool_size: 1,
        log: false
      )

    previous = Repo.put_dynamic_repo(pid)

    on_exit(fn ->
      Repo.put_dynamic_repo(previous)
      for f <- [path, path <> "-wal", path <> "-shm"], do: File.rm(f)
    end)

    migrate(:up, to: @before)
    %{pid: pid}
  end

  defp migrations do
    for file <-
          Path.wildcard(Application.app_dir(:rockcut_api, "priv/repo/migrations/*.exs"))
          |> Enum.sort() do
      [version | _] = file |> Path.basename() |> String.split("_", parts: 2)
      [_, name] = Regex.run(~r/defmodule\s+([\w.]+)/, File.read!(file))
      module = Module.concat([name])
      unless Code.ensure_loaded?(module), do: Code.require_file(file)
      {String.to_integer(version), module}
    end
  end

  defp migrate(direction, opts) do
    Ecto.Migrator.run(
      Repo,
      migrations(),
      direction,
      Keyword.merge([log: false, log_migrations_sql: false, log_migrator_sql: false], opts)
    )
  end

  defp insert!(table, row) do
    row = Map.merge(%{"inserted_at" => @now, "updated_at" => @now}, row)
    columns = Map.keys(row)

    Repo.query!(
      "INSERT INTO #{table} (#{Enum.join(columns, ", ")}) VALUES " <>
        "(#{Enum.map_join(columns, ", ", fn _ -> "?" end)})",
      Enum.map(columns, &Map.fetch!(row, &1))
    )

    %{rows: [[id]]} = Repo.query!("SELECT last_insert_rowid()")
    id
  end

  defp one(sql, params) do
    case Repo.query!(sql, params).rows do
      [[v]] -> v
      [] -> nil
    end
  end

  # A top-level category by key (earlier migrations seed some), made if missing.
  defp top(key, name) do
    one("SELECT id FROM ingredient_categories WHERE key = ?", [key]) ||
      insert!("ingredient_categories", %{"name" => name, "key" => key})
  end

  defp child(parent, name) do
    one("SELECT id FROM ingredient_categories WHERE parent_id = ? AND name = ?", [parent, name]) ||
      insert!("ingredient_categories", %{"name" => name, "parent_id" => parent})
  end

  # A lot of a new ingredient in `category`, with movements `[{kind, qty}]`.
  defp lot!(category, name, movements) do
    ingredient = insert!("ingredients", %{"name" => "[T] #{name}", "category_id" => category})
    lot = insert!("ingredient_lots", %{"ingredient_id" => ingredient, "lot_number" => name})

    ids =
      for {kind, qty} <- movements do
        insert!("inventory_movements", %{
          "lot_id" => lot,
          "kind" => kind,
          "quantity" => qty,
          "occurred_on" => "2026-12-01",
          "note" => "#{name} #{kind}"
        })
      end

    {lot, ids}
  end

  defp location(name), do: one("SELECT id FROM stock_locations WHERE name = ?", [name])

  defp column(table, name) do
    Repo.query!("SELECT name, \"notnull\" FROM pragma_table_info('#{table}') WHERE name = ?", [
      name
    ]).rows
  end

  defp table?(name),
    do: one("SELECT count(*) FROM sqlite_master WHERE type = 'table' AND name = ?", [name]) == 1

  defp movements,
    do:
      Repo.query!(
        "SELECT id, lot_id, kind, CAST(quantity AS TEXT), occurred_on, note FROM inventory_movements ORDER BY id"
      ).rows

  defp categories do
    grains = top("grains", "Grains")
    consumables = top("consumables", "Other Consumables")
    no_key = insert!("ingredient_categories", %{"name" => "[T] Unkeyed"})

    [
      {"grain", top("grains", "Grains"), "Warehouse"},
      {"grain sub-category", child(grains, "[T] Specialty"), "Warehouse"},
      {"hops", top("hops", "Hops"), "Warehouse"},
      {"sugars", top("sugars", "Sugars and Extracts"), "On-site"},
      {"fruits", top("fruits", "Fruits"), "On-site"},
      {"spices", top("spices", "Spices & Flavorings"), "On-site"},
      {"water salts", child(consumables, "Water Salts"), "On-site"},
      {"process aids", child(consumables, "Process Aids"), "On-site"},
      {"other consumable", child(consumables, "[T] Cleaners"), "On-site"},
      {"yeast", top("yeast", "Yeast Strains"), "On-site"},
      {"no key", no_key, "On-site"}
    ]
  end

  test "up fills every movement by its lot's category; down puts the table back" do
    lots =
      for {label, category, expected} <- categories() do
        {lot, ids} = lot!(category, label, [{"opening", 40}, {"used", -15}])
        {label, lot, ids, expected}
      end

    before = movements()

    assert [_] = migrate(:up, to: @version)

    # Every row kept, values unchanged.
    assert movements() == before
    assert column("inventory_movements", "location_id") == [["location_id", 1]]

    for {label, _lot, ids, expected} <- lots, id <- ids do
      got =
        one(
          "SELECT s.name FROM inventory_movements m JOIN stock_locations s ON s.id = m.location_id WHERE m.id = ?",
          [id]
        )

      assert {label, got} == {label, expected}
    end

    # The locations: Warehouse 1, On-site 2, active; names unique in any case.
    assert Repo.query!("SELECT name, position, active FROM stock_locations ORDER BY position").rows ==
             [["Warehouse", 1, 1], ["On-site", 2, 1]]

    assert_raise Exqlite.Error, ~r/UNIQUE/, fn ->
      insert!("stock_locations", %{"name" => "on-SITE", "position" => 3})
    end

    # Ready to use (§8.3): On-site for every type, Warehouse for grains only; lead time 1.
    keys = ~w(fruits grains hops process_aids spices sugars water_salts)

    assert Repo.query!("""
           SELECT r.category_key FROM location_readiness r JOIN stock_locations s ON s.id = r.location_id
           WHERE s.name = 'On-site' AND r.available ORDER BY 1
           """).rows == Enum.map(keys, &[&1])

    assert Repo.query!("""
           SELECT r.category_key, r.available FROM location_readiness r
           JOIN stock_locations s ON s.id = r.location_id WHERE s.name = 'Warehouse' ORDER BY 1
           """).rows == Enum.map(keys, &[&1, if(&1 == "grains", do: 1, else: 0)])

    assert Repo.query!("SELECT category_key, lead_days FROM category_settings ORDER BY 1").rows ==
             Enum.map(keys, &[&1, 1])

    assert_raise Exqlite.Error, ~r/CHECK/, fn ->
      Repo.query!("UPDATE category_settings SET lead_days = 15 WHERE category_key = 'hops'")
    end

    # NOT NULL, and the foreign key to the locations holds.
    {_, hop_lot, _, _} = Enum.find(lots, &(elem(&1, 0) == "hops"))

    assert_raise Exqlite.Error, ~r/NOT NULL/, fn ->
      insert!("inventory_movements", %{
        "lot_id" => hop_lot,
        "kind" => "used",
        "quantity" => -1,
        "occurred_on" => "2026-12-02"
      })
    end

    assert_raise Exqlite.Error, fn ->
      Repo.query!("DELETE FROM stock_locations WHERE id = ?", [location("Warehouse")])
    end

    assert Repo.query!("PRAGMA foreign_key_check").rows == []

    # A move (a pair netting 0 on the lot) goes on down; everything else comes back.
    for {qty, at} <- [{-4, "Warehouse"}, {4, "On-site"}] do
      insert!("inventory_movements", %{
        "lot_id" => hop_lot,
        "kind" => "moved",
        "quantity" => qty,
        "occurred_on" => "2026-12-03",
        "location_id" => location(at)
      })
    end

    assert [_] = migrate(:down, step: 1)

    assert movements() == before
    assert column("inventory_movements", "location_id") == []
    refute table?("stock_locations")
    refute table?("location_readiness")
    refute table?("category_settings")
    assert Repo.query!("PRAGMA foreign_key_check").rows == []

    # And up again from there.
    assert [_] = migrate(:up, to: @version)
    assert movements() == before
  end

  test "down refuses when a lot's moves don't net to 0, and changes nothing" do
    {lot, _} = lot!(top("hops", "Hops"), "unbalanced", [{"opening", 10}])
    assert [_] = migrate(:up, to: @version)

    insert!("inventory_movements", %{
      "lot_id" => lot,
      "kind" => "moved",
      "quantity" => -4,
      "occurred_on" => "2026-12-03",
      "location_id" => location("Warehouse")
    })

    assert_raise RuntimeError, ~r/don't net to 0/, fn -> migrate(:down, step: 1) end
    assert column("inventory_movements", "location_id") == [["location_id", 1]]
    assert table?("stock_locations")
  end
end
