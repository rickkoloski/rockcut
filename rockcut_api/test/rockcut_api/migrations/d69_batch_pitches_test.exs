defmodule RockcutApi.Migrations.D69BatchPitchesTest do
  @moduledoc """
  D69 Stop 4 migration `20261225100007` run for real, on a database file of
  its own: pitches on two batches (one with two turns) get their turn's
  batch; `brew_turn_id` becomes nullable while `batch_id` is required; a lot
  movement keeps pointing at its pitch; `down` drops the turn-less rows and
  `up` again keeps every brew-day pitch with its batch.
  """
  use ExUnit.Case, async: false

  import ExUnit.CaptureIO

  alias RockcutApi.Repo

  @before 20_261_225_100_006
  # This migration's own version: `down` to it (QA fix 1 added a later one).
  @this 20_261_225_100_007
  @now "2026-12-25T12:00:00Z"

  setup do
    path = Path.join(System.tmp_dir!(), "rockcut_d69s4_#{System.unique_integer([:positive])}.db")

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

  defp batch! do
    n = System.unique_integer([:positive])

    category =
      insert!("brand_categories", %{"name" => "[TEST-TEMP] cat #{n}", "knockout_temp_f" => 66})

    brand = insert!("brands", %{"name" => "[TEST-TEMP] brand #{n}", "category_id" => category})
    insert!("batches", %{"brand_id" => brand, "status" => "fermenting"})
  end

  defp turn!(batch, n), do: insert!("brew_turns", %{"batch_id" => batch, "turn_number" => n})

  defp pitch!(turn, source \\ "none"),
    do:
      insert!("brew_turn_pitches", %{
        "brew_turn_id" => turn,
        "source" => source,
        "lb" => 12,
        "pitched_on" => "2026-12-20"
      })

  defp up!, do: capture_io(fn -> migrate(:up, all: true) end)

  test "every pitch gets its turn's batch; down then up keeps them" do
    a = batch!()
    b = batch!()
    [a1, a2] = [turn!(a, 1), turn!(a, 2)]
    b1 = turn!(b, 1)
    pa1 = pitch!(a1)
    pa2 = pitch!(a2, "lot")
    pb1 = pitch!(b1)

    ic = insert!("ingredient_categories", %{"name" => "[TEST-TEMP] Yeast"})
    ing = insert!("ingredients", %{"name" => "[TEST-TEMP] US-05", "category_id" => ic})
    lot = insert!("ingredient_lots", %{"ingredient_id" => ing})
    [[loc]] = rows("SELECT id FROM stock_locations ORDER BY position LIMIT 1")

    move =
      insert!("inventory_movements", %{
        "lot_id" => lot,
        "kind" => "used",
        "quantity" => -1,
        "occurred_on" => "2026-12-20",
        "location_id" => loc,
        "batch_id" => a,
        "brew_turn_pitch_id" => pa2
      })

    out = up!()
    assert out =~ "backfilled batch_id on 3 of 3 pitch(es)"

    assert rows("SELECT id, brew_turn_id, batch_id FROM brew_turn_pitches ORDER BY id") ==
             [[pa1, a1, a], [pa2, a2, a], [pb1, b1, b]]

    assert rows("SELECT brew_turn_pitch_id FROM inventory_movements WHERE id = ?", [move]) == [
             [pa2]
           ]

    assert rows("PRAGMA foreign_key_check") == []

    # An Add to pitch: the batch, no turn; a pitch with no batch is refused.
    added =
      insert!("brew_turn_pitches", %{
        "batch_id" => b,
        "source" => "none",
        "lb" => 5,
        "pitched_on" => "2026-12-22",
        "client_id" => "c1"
      })

    assert_raise Exqlite.Error, ~r/NOT NULL/, fn ->
      insert!("brew_turn_pitches", %{"source" => "none", "pitched_on" => "2026-12-22"})
    end

    # The per-batch client id is unique among turn-less pitches.
    assert_raise Exqlite.Error, ~r/UNIQUE/, fn ->
      insert!("brew_turn_pitches", %{
        "batch_id" => b,
        "source" => "none",
        "pitched_on" => "2026-12-22",
        "client_id" => "c1"
      })
    end

    migrate(:down, to: @this)
    assert rows("SELECT id FROM brew_turn_pitches WHERE id = ?", [added]) == []
    assert rows("SELECT id FROM brew_turn_pitches ORDER BY id") == [[pa1], [pa2], [pb1]]

    assert_raise Exqlite.Error, ~r/NOT NULL/, fn ->
      insert!("brew_turn_pitches", %{"source" => "none", "pitched_on" => "2026-12-22"})
    end

    out = up!()
    assert out =~ "backfilled batch_id on 3 of 3 pitch(es)"

    assert rows("SELECT id, brew_turn_id, batch_id FROM brew_turn_pitches ORDER BY id") ==
             [[pa1, a1, a], [pa2, a2, a], [pb1, b1, b]]

    assert rows("SELECT brew_turn_pitch_id FROM inventory_movements WHERE id = ?", [move]) == [
             [pa2]
           ]

    # The turn's cascade still works: a deleted turn takes its pitch.
    Repo.query!("PRAGMA foreign_keys = ON")
    Repo.query!("DELETE FROM brew_turns WHERE id = ?", [b1])
    assert rows("SELECT id FROM brew_turn_pitches WHERE id = ?", [pb1]) == []
  end
end
