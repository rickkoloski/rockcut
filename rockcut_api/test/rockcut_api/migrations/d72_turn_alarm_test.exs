defmodule RockcutApi.Migrations.D72TurnAlarmTest do
  @moduledoc """
  D72 Stop 3 (`d72_users_turn_alarm`, spec §6.4, decision 21): people get
  `off`, every existing device `alarm_wake`, and a device made later
  `alarm_wake` at creation. Down then up inside the test's transaction
  (SQLite's DDL is transactional).
  """
  use RockcutApi.DataCase, async: false

  import RockcutApi.PersonaFixtures

  alias RockcutApi.{Accounts, AccountsFixtures}

  @version 20_261_222_140_002
  @migration RockcutApi.Repo.Migrations.D72UsersTurnAlarm

  setup_all do
    Code.require_file("priv/repo/migrations/20261222140002_d72_users_turn_alarm.exs")
    :ok
  end

  defp alarm(id),
    do: Repo.query!("SELECT turn_alarm FROM users WHERE id = ?", [id]).rows |> List.flatten()

  defp columns,
    do: Repo.query!("SELECT name FROM pragma_table_info('users')").rows |> List.flatten()

  test "a person off, an existing device alarm_wake; a new device alarm_wake; down drops it" do
    p = personas(~w(brewer1))
    device = AccountsFixtures.device_fixture(%{home: "brewery", name: "Brewhouse"})

    assert :ok = Ecto.Migrator.down(Repo, @version, @migration, log: false)
    refute "turn_alarm" in columns()

    assert :ok = Ecto.Migrator.up(Repo, @version, @migration, log: false)
    assert alarm(p["brewer1"].id) == ["off"]
    assert alarm(device.id) == ["alarm_wake"]

    later = AccountsFixtures.device_fixture(%{home: "bar", name: "Taproom later"})
    assert Accounts.get_user!(later.id).turn_alarm == "alarm_wake"
  end
end
