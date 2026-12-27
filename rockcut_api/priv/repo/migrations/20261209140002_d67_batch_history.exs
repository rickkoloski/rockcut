defmodule RockcutApi.Repo.Migrations.D67BatchHistory do
  @moduledoc """
  D67 Stop 2 (spec §4.2–4.3; lead, 2026-12-09): a batch's History, one
  line per change worth reading later ("Recipe A 1.0 → 1.1", "Turns 2 →
  3", a Publish → Move). Who made it (`user_id`) and, on a shared device,
  which device (`device_id`, D50). Lines go with their batch. Undo of the
  write that added a line removes it (`Production.Undo` tracks the table by
  batch).
  """
  use Ecto.Migration

  def change do
    create table(:batch_history) do
      add :batch_id, references(:batches, on_delete: :delete_all), null: false
      add :user_id, references(:users, on_delete: :nilify_all)
      add :device_id, references(:users, on_delete: :nilify_all)
      add :text, :string, null: false
      timestamps(type: :utc_datetime, updated_at: false)
    end

    create index(:batch_history, [:batch_id])
    create index(:batch_history, [:user_id])
    create index(:batch_history, [:device_id])
  end
end
