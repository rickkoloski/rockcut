defmodule RockcutApi.Repo.Migrations.D66RebuildBrewTurns do
  @moduledoc """
  D66 Stop 1 (spec decision 26, §4.1a; Stop 1 brief lead decision 1): the
  `brew_turns` table rebuilt, one row per turn of a batch.

  - `turn_number` (> 0, unique per batch), `recipe_version_id` (nil = the
    batch's recipe; set = the turn's own pick, §4.1a), `status`
    `not_started | in_progress | finished`, `brew_date`, `started_at` /
    `started_by_id`, `finished_at` / `finished_by_id`, `holder_id` (who holds
    the turn screen, Stop 2), `knockout_volume_bbl`, `notes`,
    `lock_version`.
  - The old dialog's `actual_og`, `actual_volume` and `actual_efficiency`
    stay until Stop 5 removes the dialog.

  SQLite can't add checks to a table, so it's made again: the old rows are
  copied (prod has none; DEV reseeds), then every batch with turns (not a
  split's part) gets a row for each turn it doesn't have. People who go
  leave the turn (`SET NULL`); a version can't go while a turn picks it.

  `down` makes the old table again with the rows' old columns.
  """
  use Ecto.Migration

  @old_columns ~w(id batch_id recipe_version_id turn_number brew_date actual_og actual_volume
    actual_efficiency notes inserted_at updated_at)

  def up do
    create table(:brew_turns_d66) do
      add :batch_id, references(:batches, on_delete: :delete_all), null: false

      add :turn_number, :integer,
        null: false,
        check: %{name: "brew_turns_turn_positive", expr: "turn_number > 0"}

      add :recipe_version_id, references(:recipe_versions, on_delete: :restrict)

      add :status, :string,
        null: false,
        default: "not_started",
        check: %{
          name: "brew_turns_status",
          expr: "status IN ('not_started', 'in_progress', 'finished')"
        }

      add :brew_date, :date
      add :started_at, :utc_datetime
      add :started_by_id, references(:users, on_delete: :nilify_all)
      add :finished_at, :utc_datetime
      add :finished_by_id, references(:users, on_delete: :nilify_all)
      add :holder_id, references(:users, on_delete: :nilify_all)
      add :knockout_volume_bbl, :decimal
      add :notes, :text
      add :actual_og, :decimal
      add :actual_volume, :decimal
      add :actual_efficiency, :decimal
      add :lock_version, :integer, null: false, default: 1
      timestamps(type: :utc_datetime)
    end

    cols = Enum.join(@old_columns, ", ")
    execute("INSERT INTO brew_turns_d66 (#{cols}) SELECT #{cols} FROM brew_turns")

    drop table(:brew_turns)
    rename table(:brew_turns_d66), to: table(:brew_turns)

    create unique_index(:brew_turns, [:batch_id, :turn_number])
    create index(:brew_turns, [:recipe_version_id])
    create index(:brew_turns, [:started_by_id])
    create index(:brew_turns, [:finished_by_id])
    create index(:brew_turns, [:holder_id])

    # A row for every turn each batch has (a part brews its parent's turns).
    execute("""
    WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 3)
    INSERT INTO brew_turns (batch_id, turn_number, status, lock_version, inserted_at, updated_at)
    SELECT b.id, n.i, 'not_started', 1, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'),
           strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
    FROM batches b JOIN n ON n.i <= b.turns
    WHERE b.turns IS NOT NULL AND b.split_parent_id IS NULL
      AND NOT EXISTS (SELECT 1 FROM brew_turns t WHERE t.batch_id = b.id AND t.turn_number = n.i)
    """)
  end

  def down do
    create table(:brew_turns_d68) do
      add :batch_id, references(:batches, on_delete: :delete_all), null: false
      add :recipe_version_id, references(:recipe_versions, on_delete: :restrict)
      add :turn_number, :integer, null: false
      add :brew_date, :date
      add :actual_og, :decimal
      add :actual_volume, :decimal
      add :actual_efficiency, :decimal
      add :notes, :text
      timestamps(type: :utc_datetime)
    end

    cols = Enum.join(@old_columns, ", ")
    execute("INSERT INTO brew_turns_d68 (#{cols}) SELECT #{cols} FROM brew_turns")

    drop table(:brew_turns)
    rename table(:brew_turns_d68), to: table(:brew_turns)

    create index(:brew_turns, [:batch_id])
    create index(:brew_turns, [:recipe_version_id])
    create unique_index(:brew_turns, [:batch_id, :turn_number])
  end
end
