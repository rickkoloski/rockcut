defmodule RockcutApi.Repo.Migrations.D69BatchNoteClientId do
  @moduledoc """
  D69 QA fix 1 (GAP 10): + Add note sent again after a lost answer (Save
  again, Retry) adds one note. `batch_log_entries` gains a nullable
  `client_id`; a repeat for the same batch answers the first
  (`batch_log_entries_batch_client`, rows with a client id only). Existing
  rows keep a null client id. `down` drops the index and the column.
  """
  use Ecto.Migration

  def change do
    alter table(:batch_log_entries) do
      add :client_id, :string
    end

    create unique_index(:batch_log_entries, [:batch_id, :client_id],
             where: "client_id IS NOT NULL",
             name: :batch_log_entries_batch_client
           )
  end
end
