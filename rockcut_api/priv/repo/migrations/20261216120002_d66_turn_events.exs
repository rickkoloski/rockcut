defmodule RockcutApi.Repo.Migrations.D66TurnEvents do
  @moduledoc """
  D66 Stop 2 (spec §6.3, L18): a turn's History. One row per change: start,
  check, un-check, correction, change of a line, finish, hand-over (and
  Stop 3's readings). `kind`, `payload` (JSON: old and new values, the line,
  the lots), who (`by_id`), on which device (`device_id`) and when (`at`).
  The batch's log timeline reads it with `batch_log_entries` (Stop 5).
  """
  use Ecto.Migration

  def change do
    create table(:turn_events) do
      add :brew_turn_id, references(:brew_turns, on_delete: :delete_all), null: false
      add :kind, :string, null: false
      add :payload, :map, null: false, default: "{}"
      add :by_id, references(:users, on_delete: :nilify_all)
      add :device_id, references(:users, on_delete: :nilify_all)
      add :at, :utc_datetime, null: false
      timestamps(type: :utc_datetime, updated_at: false)
    end

    create index(:turn_events, [:brew_turn_id, :at])
    create index(:turn_events, [:by_id])
    create index(:turn_events, [:device_id])
  end
end
