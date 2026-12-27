defmodule RockcutApi.Repo.Migrations.D69BatchEvents do
  @moduledoc """
  D69 Stop 1 (plan "Log, History, notes"): a batch's fermentation History,
  as `turn_events` is a turn's. One row per change: a line checked, changed
  or un-checked (Stop 1), and later readings, FG, pitches and plug dumps.
  `kind`, `payload` (JSON: the line, amounts, lots, old and new values),
  who (`by_id`), on which device (`device_id`) and when (`at`). The batch
  page's Log reads it with `turn_events` and `batch_log_entries`.
  """
  use Ecto.Migration

  def change do
    create table(:batch_events) do
      add :batch_id, references(:batches, on_delete: :delete_all), null: false
      add :kind, :string, null: false
      add :payload, :map, null: false, default: "{}"
      add :by_id, references(:users, on_delete: :nilify_all)
      add :device_id, references(:users, on_delete: :nilify_all)
      add :at, :utc_datetime, null: false
      timestamps(type: :utc_datetime, updated_at: false)
    end

    create index(:batch_events, [:batch_id, :at])
    create index(:batch_events, [:by_id])
    create index(:batch_events, [:device_id])
  end
end
