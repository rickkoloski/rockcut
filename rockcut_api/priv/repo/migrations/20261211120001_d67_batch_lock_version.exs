defmodule RockcutApi.Repo.Migrations.D67BatchLockVersion do
  @moduledoc """
  D67 local QA gap 8: a stale batch-dialog save silently overwrote someone
  else's recipe change. The batch dialog's writes send back the version they
  opened; one from an older version is refused (409 with a sentence) and the
  dialog shows the current values. Additive, default 1 (as orders,
  contracts, products and yeast counts). Rollback drops the column.
  """
  use Ecto.Migration

  def change do
    alter table(:batches) do
      add :lock_version, :integer, null: false, default: 1
    end
  end
end
