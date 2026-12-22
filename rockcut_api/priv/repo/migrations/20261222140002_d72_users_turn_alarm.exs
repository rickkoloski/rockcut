defmodule RockcutApi.Repo.Migrations.D72UsersTurnAlarm do
  @moduledoc """
  D72 Stop 3 (spec §6.4, decision 21): `users.turn_alarm`, the turn screen's
  bell: `off` | `alarm` | `alarm_wake` (alarm, and keep the screen on).
  Default `off` for people; every existing device account (`kind = device`)
  gets `alarm_wake` (new devices get it at creation, `User.device_create_changeset/1`).

  Reversible: `down` drops the column.
  """
  use Ecto.Migration

  def up do
    alter table(:users) do
      add :turn_alarm, :string, null: false, default: "off"
    end

    execute("UPDATE users SET turn_alarm = 'alarm_wake' WHERE kind = 'device'")
  end

  def down do
    alter table(:users) do
      remove :turn_alarm
    end
  end
end
