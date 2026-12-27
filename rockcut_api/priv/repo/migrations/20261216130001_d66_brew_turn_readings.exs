defmodule RockcutApi.Repo.Migrations.D66BrewTurnReadings do
  @moduledoc """
  D66 Stop 3 (spec §5.4, decision 12, L2, L11, L12, L18): a turn's readings.

  `brew_turn_readings`: one row per turn and reading key (the keys are
  `Recipes.BrewLog.reading_spec/1`'s: the Brew Log's time and reading rows,
  `flame_out_gravity`, `post_boil_ph`, `knockout_volume` and the kettle fill
  rows `fill_<bbl>_…`). A time row keeps `at` (UTC; entered as Denver wall
  clock), every other row `value` in its `unit` (gravity as SG, °F, bbl,
  pH). Who entered it, on which device, when (`entered_at`), the screen's
  `client_id` (a repeat of the same save answers the first) and
  `lock_version` (a change to a reading someone else changed is refused).
  A change or a clear keeps the old value in `turn_events` (L18: History),
  so the table holds only what is current.

  Reversible: `down` drops the table.
  """
  use Ecto.Migration

  def change do
    create table(:brew_turn_readings) do
      add :brew_turn_id, references(:brew_turns, on_delete: :delete_all), null: false
      add :key, :string, null: false
      add :value, :decimal
      add :at, :utc_datetime
      add :unit, :string, null: false

      add :entered_by_id, references(:users, on_delete: :nilify_all)
      add :device_id, references(:users, on_delete: :nilify_all)
      add :entered_at, :utc_datetime, null: false
      add :client_id, :string
      add :lock_version, :integer, null: false, default: 1
      timestamps(type: :utc_datetime)
    end

    create unique_index(:brew_turn_readings, [:brew_turn_id, :key])
    create index(:brew_turn_readings, [:entered_by_id])
    create index(:brew_turn_readings, [:device_id])
  end
end
