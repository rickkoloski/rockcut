defmodule RockcutApi.Repo.Migrations.D72BrewTurnReadingDecimals do
  @moduledoc """
  D72 Stop 0, task 7098 (spec decision 28, L10): a reading keeps how many
  digits were typed after the point (`decimals`; nil = as stored, for the
  readings written before D72), so History, the batch Log and the Brew Log
  show °P as typed (14.22 stays 14.22, 14.2 stays 14.2).

  Reversible: `down` drops the column.
  """
  use Ecto.Migration

  def change do
    alter table(:brew_turn_readings) do
      add :decimals, :integer
    end
  end
end
