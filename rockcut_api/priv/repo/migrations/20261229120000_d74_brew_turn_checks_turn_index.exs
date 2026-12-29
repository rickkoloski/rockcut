defmodule RockcutApi.Repo.Migrations.D74BrewTurnChecksTurnIndex do
  @moduledoc """
  D74 Stop 4 (Matt, 2026-12-29): a plain index on `brew_turn_checks
  (brew_turn_id)`. The table's three indexes on it are partial (a line, a
  salt, a client id), so SQLite scanned every check ever made to find one
  turn's (`BrewDay.checks/1`, the turn page's continued lots). An index
  only: no data changes, and `down` drops it.
  """
  use Ecto.Migration

  def up do
    create index(:brew_turn_checks, [:brew_turn_id], name: :brew_turn_checks_brew_turn_id_index)
  end

  def down do
    drop index(:brew_turn_checks, [:brew_turn_id], name: :brew_turn_checks_brew_turn_id_index)
  end
end
