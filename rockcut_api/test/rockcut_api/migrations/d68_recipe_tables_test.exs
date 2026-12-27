defmodule RockcutApi.Migrations.D68RecipeTablesTest do
  @moduledoc """
  D68 Stop 1 migrations run for real (plan "Data", M1–M3), on a database
  file of its own (as `D64YeastTest`), starting at D63 (prod `v2026.11.25`):

    * M1 refuses, naming the table, while an old recipe table or
      `brew_turns` has a row, and changes nothing;
    * M2 puts every brand in Ale (batches still point at them) with Ale
      68 °F and Lager 53 °F;
    * M3: one `ibu_equation` (Modified Tinseth), the mash and slurry numbers;
    * the database's own checks on the new tables;
    * the three roll back on an empty database and migrate again.
  """
  use ExUnit.Case, async: false

  alias RockcutApi.Repo

  @before 20_261_124_120_007
  @m1 20_261_126_120_001
  @last 20_261_126_120_003
  @now "2026-11-26T12:00:00Z"

  setup do
    path = Path.join(System.tmp_dir!(), "rockcut_d68_#{System.unique_integer([:positive])}.db")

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

  defp rows(sql, params \\ []), do: Repo.query!(sql, params).rows
  defp versions, do: List.flatten(rows("SELECT version FROM schema_migrations"))

  defp refused(sql, params \\ []) do
    assert_raise Exqlite.Error, fn -> Repo.query!(sql, params) end
  end

  describe "M1 refuses old rows" do
    test "a recipe: the sentence names recipes, and nothing changes" do
      brand = insert!("brands", %{"name" => "Pale"})
      insert!("recipes", %{"brand_id" => brand, "batch_size" => 15})

      error = assert_raise RuntimeError, fn -> migrate(:up, to: @last) end
      assert error.message =~ "Can't rebuild the recipe tables: recipes has 1 row."
      refute @m1 in versions()
      assert rows("SELECT count(*) FROM recipes") == [[1]]
      assert rows("SELECT name FROM sqlite_master WHERE name = 'recipe_versions'") == []
    end

    test "a water profile and a brew turn: named before recipes, in the brief's order" do
      brand = insert!("brands", %{"name" => "Pale"})
      recipe = insert!("recipes", %{"brand_id" => brand, "batch_size" => 15})
      insert!("water_profiles", %{"recipe_id" => recipe})
      batch = insert!("batches", %{"brand_id" => brand, "status" => "planned"})
      insert!("brew_turns", %{"batch_id" => batch, "recipe_id" => recipe, "turn_number" => 1})

      error = assert_raise RuntimeError, fn -> migrate(:up, to: @last) end
      assert error.message =~ "water_profiles has 1 row"

      Repo.query!("DELETE FROM water_profiles")
      error = assert_raise RuntimeError, fn -> migrate(:up, to: @last) end
      assert error.message =~ "recipes has 1 row"

      Repo.query!("DELETE FROM brew_turns")
      Repo.query!("DELETE FROM recipes")
      assert [_, _, _] = migrate(:up, to: @last)
    end
  end

  describe "after M1–M3" do
    setup do
      pale = insert!("brands", %{"name" => "Pale", "target_ibu" => 40, "status" => "seasonal"})
      dunkel = insert!("brands", %{"name" => "Dunkel"})
      batch = insert!("batches", %{"brand_id" => dunkel, "status" => "planned"})
      assert [_, _, _] = migrate(:up, to: @last)
      %{pale: pale, dunkel: dunkel, batch: batch}
    end

    test "every brand is in Ale, its fields kept; batches still point at it", c do
      assert rows("SELECT name, knockout_temp_f FROM brand_categories ORDER BY position") ==
               [["Ale", 68], ["Lager", 53]]

      assert rows("""
             SELECT b.id, b.name, b.target_ibu, b.status, c.name FROM brands b
             JOIN brand_categories c ON c.id = b.category_id ORDER BY b.id
             """) == [
               [c.pale, "Pale", 40, "seasonal", "Ale"],
               [c.dunkel, "Dunkel", nil, "active", "Ale"]
             ]

      assert rows("SELECT brand_id FROM batches") == [[c.dunkel]]
      assert rows("PRAGMA foreign_key_check") == []
      # Required now.
      refused("INSERT INTO brands (name, inserted_at, updated_at) VALUES ('X', ?, ?)", [
        @now,
        @now
      ])

      refused("DELETE FROM brand_categories WHERE name = 'Ale'")
    end

    test "settings: one equation, Modified Tinseth; the mash and slurry numbers" do
      assert rows("""
             SELECT ibu_equation, mash_rest_min, vorlauf_min, lauter_min,
                    slurry_billion_cells_per_ml, slurry_density_lb_per_gal
             FROM brewery_settings
             """) == [["modified_tinseth", 45, 15, 90, 1, 8.8]]

      columns = Enum.map(rows("PRAGMA table_info(brewery_settings)"), &Enum.at(&1, 1))
      refute "ibu_equation_hold" in columns
      refute "ibu_equation_print" in columns
    end

    test "brew turns: recipe_version_id, nullable; recipe_id gone", c do
      insert!("brew_turns", %{"batch_id" => c.batch, "turn_number" => 1})
      columns = Enum.map(rows("PRAGMA table_info(brew_turns)"), &Enum.at(&1, 1))
      assert "recipe_version_id" in columns
      refute "recipe_id" in columns
    end

    test "the database's checks", c do
      recipe = insert!("recipes", %{"brand_id" => c.pale, "name" => "Pale"})
      # Recipe names unique within a brand, ignoring case; another brand may.
      refused(
        "INSERT INTO recipes (brand_id, name, inserted_at, updated_at) VALUES (?, 'PALE', ?, ?)",
        [c.pale, @now, @now]
      )

      insert!("recipes", %{"brand_id" => c.dunkel, "name" => "Pale"})

      refused(
        "INSERT INTO recipes (brand_id, name, status, inserted_at, updated_at) VALUES (?, 'X', 'gone', ?, ?)",
        [c.pale, @now, @now]
      )

      draft = fn name ->
        insert!("recipe_versions", %{
          "recipe_id" => recipe,
          "name" => name,
          "target_yield_bbl" => 7,
          "fermenter_loss_bbl" => 0.5,
          "kettle_loss_bbl" => 0.21,
          "mash_efficiency_pct" => 75,
          "boil_min" => 60
        })
      end

      v = draft.("Draft 1")
      # Draft names unique within the recipe, ignoring case.
      assert_raise Exqlite.Error, fn -> draft.("draft 1") end
      draft.("Citra short")

      # A published version is numbered and unnamed; a draft named and unnumbered.
      refused("UPDATE recipe_versions SET status = 'published' WHERE id = ?", [v])
      refused("UPDATE recipe_versions SET major = 1, minor = 0 WHERE id = ?", [v])

      Repo.query!(
        "UPDATE recipe_versions SET status = 'published', major = 1, minor = 0, name = NULL WHERE id = ?",
        [v]
      )

      other = draft.("Draft 2")
      # Unique (recipe, major, minor).
      refused(
        "UPDATE recipe_versions SET status = 'published', major = 1, minor = 0, name = NULL WHERE id = ?",
        [other]
      )

      Repo.query!(
        "UPDATE recipe_versions SET status = 'published', major = 1, minor = 1, name = NULL WHERE id = ?",
        [other]
      )

      line = fn attrs -> insert!("recipe_lines", Map.merge(%{"version_id" => v}, attrs)) end

      # Section and use values.
      line.(%{"section" => "grist", "use" => "mash"})
      line.(%{"section" => "sugar", "use" => "fermenter"})
      line.(%{"section" => "hop_dry"})
      assert_raise Exqlite.Error, fn -> line.(%{"section" => "grain"}) end
      assert_raise Exqlite.Error, fn -> line.(%{"section" => "grist", "use" => "boil"}) end
      assert_raise Exqlite.Error, fn -> line.(%{"section" => "hop_dry", "use" => "boil"}) end
      assert_raise Exqlite.Error, fn -> line.(%{"section" => "sugar", "use" => "mash"}) end

      # Bittering only on a Boil hop, at most one per version. (1, as Ecto
      # stores a boolean; raw exqlite would bind `true` as the text "true".)
      assert_raise Exqlite.Error, fn ->
        line.(%{"section" => "hop_brew_day", "use" => "whirlpool", "bittering" => 1})
      end

      assert_raise Exqlite.Error, fn ->
        line.(%{"section" => "grist", "use" => "mash", "bittering" => 1})
      end

      line.(%{"section" => "hop_brew_day", "use" => "boil", "bittering" => 1})

      assert_raise Exqlite.Error, fn ->
        line.(%{"section" => "hop_brew_day", "use" => "boil", "bittering" => 1})
      end

      line.(%{
        "section" => "hop_brew_day",
        "use" => "boil",
        "bittering" => 1,
        "version_id" => other
      })

      refused(
        "INSERT INTO recipe_steps (version_id, type, inserted_at, updated_at) VALUES (?, 'sparge', ?, ?)",
        [v, @now, @now]
      )
    end
  end

  test "the three roll back on an empty database and migrate again" do
    assert [_, _, _] = migrate(:up, to: @last)
    assert [_, _, _] = migrate(:down, to: @m1)

    refute Enum.any?([@m1, @last], &(&1 in versions()))

    assert rows("SELECT ibu_equation_hold, ibu_equation_print FROM brewery_settings") == [
             ["rc_2026", "rc_2026"]
           ]

    assert rows(
             "SELECT name FROM sqlite_master WHERE name IN ('brand_categories', 'recipe_versions')"
           ) == []

    assert "recipe_id" in Enum.map(rows("PRAGMA table_info(brew_turns)"), &Enum.at(&1, 1))

    assert [_, _, _] = migrate(:up, to: @last)
    assert rows("SELECT ibu_equation FROM brewery_settings") == [["modified_tinseth"]]
    assert rows("PRAGMA foreign_key_check") == []
  end
end
