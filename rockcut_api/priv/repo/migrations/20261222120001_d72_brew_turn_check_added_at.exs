defmodule RockcutApi.Repo.Migrations.D72BrewTurnCheckAddedAt do
  @moduledoc """
  D72 Stop 2 (spec §5.1, decision 10): a check-off keeps when the line went
  in (`added_at`), apart from when it was recorded (`checked_at`). Every
  check written before D72 gets `added_at = checked_at`.

  Reversible: `down` drops the column.
  """
  use Ecto.Migration

  def up do
    alter table(:brew_turn_checks) do
      add :added_at, :utc_datetime
    end

    execute("UPDATE brew_turn_checks SET added_at = checked_at WHERE added_at IS NULL")
  end

  def down do
    alter table(:brew_turn_checks) do
      remove :added_at
    end
  end
end
