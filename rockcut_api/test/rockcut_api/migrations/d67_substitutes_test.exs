defmodule RockcutApi.Migrations.D67SubstitutesTest do
  @moduledoc """
  D67 Stop 5 (`d67_substitutes`) run for real on a database file of its own
  (as `D67StockLocationsTest`), every migration up to the one before it.

  Up: both tables; no self, no duplicate pair, amount > 0, one substitution
  per batch and line; deleting a product drops its list rows on both sides;
  a batch or recipe line takes its substitutions with it; a product used as
  a batch's substitute can't be deleted. Down: both tables gone, and up
  again works.
  """
  use ExUnit.Case, async: false

  alias RockcutApi.Repo

  @version 20_261_210_130_001
  @before 20_261_210_120_001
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
    Repo.query!("PRAGMA foreign_keys = ON")
    :ok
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

  defp count(table), do: hd(hd(Repo.query!("SELECT count(*) FROM #{table}").rows))

  defp table?(name),
    do:
      Repo.query!("SELECT count(*) FROM sqlite_master WHERE type = 'table' AND name = ?", [name]).rows ==
        [[1]]

  defp fails?(sql, params) do
    match?({:error, _}, Repo.query(sql, params))
  end

  defp product!(ingredient, name),
    do:
      insert!("ingredient_products", %{
        "ingredient_id" => ingredient,
        "name" => "[T] #{name}",
        "unit" => "lb"
      })

  defp fixtures do
    category = insert!("ingredient_categories", %{"name" => "[T] Grains"})
    ingredient = insert!("ingredients", %{"name" => "[T] Pilsner", "category_id" => category})
    a = product!(ingredient, "A")
    b = product!(ingredient, "B")
    c = product!(ingredient, "C")

    brand_category =
      insert!("brand_categories", %{"name" => "[T] Ale", "knockout_temp_f" => "65"})

    brand = insert!("brands", %{"name" => "[T] Brand", "category_id" => brand_category})
    recipe = insert!("recipes", %{"brand_id" => brand, "name" => "[T] Recipe"})

    version =
      insert!("recipe_versions", %{
        "recipe_id" => recipe,
        "status" => "published",
        "major" => 1,
        "minor" => 0,
        "target_yield_bbl" => "7",
        "fermenter_loss_bbl" => "0",
        "kettle_loss_bbl" => "0",
        "mash_efficiency_pct" => "75",
        "boil_min" => 60
      })

    line =
      insert!("recipe_lines", %{
        "version_id" => version,
        "section" => "grist",
        "product_id" => a,
        "amount" => "100",
        "unit" => "lb"
      })

    batch = insert!("batches", %{"brand_id" => brand, "batch_number" => "[T]1"})
    %{a: a, b: b, c: c, line: line, batch: batch, brand: brand}
  end

  test "up: constraints and deletes; down drops both tables" do
    migrate(:up, to: @version)
    assert table?("product_substitutes") and table?("batch_substitutions")

    f = fixtures()
    sub = &insert!("product_substitutes", %{"product_id" => &1, "substitute_product_id" => &2})
    sub.(f.a, f.b)
    sub.(f.b, f.a)
    sub.(f.c, f.a)

    assert fails?(
             "INSERT INTO product_substitutes (product_id, substitute_product_id, inserted_at, updated_at) VALUES (?, ?, ?, ?)",
             [f.a, f.a, @now, @now]
           )

    assert fails?(
             "INSERT INTO product_substitutes (product_id, substitute_product_id, inserted_at, updated_at) VALUES (?, ?, ?, ?)",
             [f.a, f.b, @now, @now]
           )

    bs = fn amount ->
      Repo.query(
        "INSERT INTO batch_substitutions (batch_id, recipe_line_id, product_id, amount, inserted_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
        [f.batch, f.line, f.b, amount, @now, @now]
      )
    end

    assert {:error, _} = bs.("0")
    assert {:ok, _} = bs.("100")
    assert {:error, _} = bs.("90")

    # A product a batch uses as its substitute can't go.
    assert fails?("DELETE FROM ingredient_products WHERE id = ?", [f.b])

    # The batch takes its substitution with it.
    Repo.query!("DELETE FROM batches WHERE id = ?", [f.batch])
    assert count("batch_substitutions") == 0

    # The recipe line does too.
    batch = insert!("batches", %{"brand_id" => f.brand, "batch_number" => "[T]2"})

    Repo.query!(
      "INSERT INTO batch_substitutions (batch_id, recipe_line_id, product_id, amount, inserted_at, updated_at) VALUES (?, ?, ?, '50', ?, ?)",
      [batch, f.line, f.b, @now, @now]
    )

    Repo.query!("DELETE FROM recipe_lines WHERE id = ?", [f.line])
    assert count("batch_substitutions") == 0

    # A product going drops its list rows on both sides.
    Repo.query!("DELETE FROM ingredient_products WHERE id = ?", [f.a])
    assert count("product_substitutes") == 0

    migrate(:down, to: @version)
    refute table?("product_substitutes") or table?("batch_substitutions")
    migrate(:up, to: @version)
    assert table?("product_substitutes") and table?("batch_substitutions")
  end
end
