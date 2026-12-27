defmodule RockcutApi.Repo.Migrations.D66Stop5TurnsAndLog do
  @moduledoc """
  D66 Stop 5 (spec decision 26, §9, §11, §16; task 4986):

    * `brew_turns` loses the old Brew Turn dialog's columns (`actual_og`,
      `actual_volume`, `actual_efficiency`) and `knockout_volume_bbl`: the
      dialog is gone and the turn screen keeps its readings in
      `brew_turn_readings` (OG, knockout volume). Prod has 0 brew turns; the
      local and DEV databases had no values in them (checked 2026-12-16).
    * `batch_log_entries`, the batch's log timeline, records who added a note
      and on which device (Add note, the brewhouse device with a staff code).
      Its `timestamp` stays UTC; the API now reads and shows it as Denver
      wall-clock time (4986). No row needs fixing: prod and the local dev
      database have 0 log entries.

  `down` brings the turn columns back empty.
  """
  use Ecto.Migration

  def up do
    alter table(:brew_turns) do
      remove :actual_og
      remove :actual_volume
      remove :actual_efficiency
      remove :knockout_volume_bbl
    end

    alter table(:batch_log_entries) do
      add :entered_by_id, references(:users, on_delete: :nilify_all)
      add :device_id, references(:users, on_delete: :nilify_all)
    end

    create index(:batch_log_entries, [:entered_by_id])
    create index(:batch_log_entries, [:device_id])
    create index(:batch_log_entries, [:batch_id, :timestamp])
  end

  def down do
    drop index(:batch_log_entries, [:batch_id, :timestamp])
    drop index(:batch_log_entries, [:device_id])
    drop index(:batch_log_entries, [:entered_by_id])

    alter table(:batch_log_entries) do
      remove :device_id
      remove :entered_by_id
    end

    alter table(:brew_turns) do
      add :knockout_volume_bbl, :decimal
      add :actual_og, :decimal
      add :actual_volume, :decimal
      add :actual_efficiency, :decimal
    end
  end
end
