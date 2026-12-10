defmodule RockcutApi.Repo.Migrations.D67UserReferenceIndexes do
  # D67 Stop 0 (task 6710): deleting a user makes SQLite check every table that
  # points at users; without an index that's a full scan per user. These are
  # the event and log tables that grow with every run (a DEV copy after many
  # runs: task_events 56k rows, audit_log 30k, idea_events 17k), so the
  # synthetic setup's delete of 108 throwaway people took ~1 s locally; with
  # them, 41 ms. Indexes only; nothing else changes.
  use Ecto.Migration

  def change do
    create_if_not_exists index(:task_events, [:actor_id])
    create_if_not_exists index(:task_events, [:device_id])
    create_if_not_exists index(:audit_log, [:target_id])
    create_if_not_exists index(:idea_events, [:actor_id])
    create_if_not_exists index(:beer_board_events, [:actor_id])
    create_if_not_exists index(:beer_board_events, [:device_id])
  end
end
