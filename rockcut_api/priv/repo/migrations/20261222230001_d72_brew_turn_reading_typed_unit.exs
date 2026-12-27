defmodule RockcutApi.Repo.Migrations.D72BrewTurnReadingTypedUnit do
  @moduledoc """
  D72 Stop 6b gap 12 (L10): a gravity reading keeps the unit it was typed in
  (`typed_unit`: "plato" or "sg"), beside the digits typed (`decimals`), so
  one typed in SG shows in SG as typed (1.0577) in the Turn log, History,
  the batch Log and the Brew Log. The value stays stored as SG. Readings
  written before this have none (nil): shown as before.

  Reversible: `down` drops the column.
  """
  use Ecto.Migration

  def up do
    alter table(:brew_turn_readings) do
      add :typed_unit, :string
    end
  end

  def down do
    alter table(:brew_turn_readings) do
      remove :typed_unit
    end
  end
end
