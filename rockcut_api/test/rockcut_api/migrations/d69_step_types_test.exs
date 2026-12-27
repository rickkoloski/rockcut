defmodule RockcutApi.Migrations.D69StepTypesTest do
  @moduledoc """
  D69 Stop 1 migration 1 (`20261225100001`) run for real on a database
  file of its own: the seeded types get their behaviors and become built
  in; Gravity check's `has_result` goes off; FG check is added after
  Gravity check; a renamed or retired type is logged and left; `down` puts
  everything back.
  """
  use ExUnit.Case, async: false

  import ExUnit.CaptureLog

  alias RockcutApi.Repo

  @before 20_261_223_140_001
  @last 20_261_225_100_001
  @now "2026-11-21T12:00:00Z"

  setup do
    path = Path.join(System.tmp_dir!(), "rockcut_d69s1_#{System.unique_integer([:positive])}.db")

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

  defp types,
    do:
      rows(
        "SELECT name, behavior, built_in, has_result, position FROM production_step_types " <>
          "WHERE retired_at IS NULL ORDER BY position"
      )

  test "behaviors set, FG check after Gravity check; down puts it back" do
    before = types()
    log = capture_log(fn -> migrate(:up, to: @last) end)
    after_ = types()

    assert ["PDH", "addition", 1, 0, _] = Enum.find(after_, &(hd(&1) == "PDH"))

    assert ["Gravity check", "gravity_check", 1, 0, gp] =
             Enum.find(after_, &(hd(&1) == "Gravity check"))

    assert ["FG check", "fg_check", 1, 1, fp] = Enum.find(after_, &(hd(&1) == "FG check"))
    assert fp == gp + 1
    assert ["Plug dump", "plug_dump", 1, 0, _] = Enum.find(after_, &(hd(&1) == "Plug dump"))
    assert ["Diacetyl test", "plain", 0, 1, _] = Enum.find(after_, &(hd(&1) == "Diacetyl test"))
    # Positions stay one list with no gaps.
    assert Enum.map(after_, &List.last/1) == Enum.to_list(1..length(after_))
    refute log =~ "no not-retired"

    migrate(:down, to: @last)
    assert types() == before
  end

  test "a renamed or retired type is logged and left as it is" do
    Repo.query!("UPDATE production_step_types SET name = 'Final DH' WHERE name = 'FDH'")
    Repo.query!("UPDATE production_step_types SET retired_at = ? WHERE name = 'Fining'", [@now])

    log = capture_log(fn -> migrate(:up, to: @last) end)
    assert log =~ ~s|no not-retired plain step type named "fdh"; addition not set on it|
    assert log =~ ~s|no not-retired plain step type named "fining"|

    assert [["plain", 0]] =
             rows("SELECT behavior, built_in FROM production_step_types WHERE name = 'Final DH'")

    assert [["plain"]] = rows("SELECT behavior FROM production_step_types WHERE name = 'Fining'")
  end

  test "an FG check already there gets the behavior; down keeps a used one as plain" do
    id =
      insert!("production_step_types", %{
        "name" => "FG Check",
        "behavior" => "plain",
        "position" => 99
      })

    migrate(:up, to: @last)

    assert [["fg_check", 1, 1]] =
             rows(
               "SELECT behavior, has_result, built_in FROM production_step_types WHERE id = ?",
               [id]
             )

    assert [[1]] =
             rows("SELECT count(*) FROM production_step_types WHERE lower(name) = 'fg check'")

    t = insert!("process_templates", %{"name" => "Uses FG"})
    insert!("template_steps", %{"template_id" => t, "step_type_id" => id, "day_offset" => 9})
    migrate(:down, to: @last)

    assert [["plain", 0]] =
             rows("SELECT behavior, built_in FROM production_step_types WHERE id = ?", [id])
  end
end
