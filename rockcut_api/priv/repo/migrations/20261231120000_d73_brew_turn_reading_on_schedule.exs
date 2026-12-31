defmodule RockcutApi.Repo.Migrations.D73BrewTurnReadingOnSchedule do
  @moduledoc """
  D73 (spec §4.3, §8): a time reading entered with **On schedule**. False on
  every reading there is; `down` drops the column.
  """
  use Ecto.Migration

  def change do
    alter table(:brew_turn_readings) do
      add :on_schedule, :boolean, null: false, default: false
    end
  end
end
