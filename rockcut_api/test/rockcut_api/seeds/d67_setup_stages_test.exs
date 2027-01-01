defmodule RockcutApi.Seeds.D67SetupStagesTest do
  # D67 Stop 0 (task 6710): the synthetic setup runs in stages, each in its own
  # transaction. Twice gives the same rows; a stage that fails rolls back alone,
  # the stages before it stay, and a rerun finishes cleanly.
  use RockcutApi.DataCase, async: false
  @moduletag :capture_log

  import Ecto.Query
  alias RockcutApi.Repo
  alias RockcutApi.Accounts.User
  alias RockcutApi.Scheduling.{Position, Shift}
  alias RockcutApi.Brewing.Batch
  alias RockcutApi.Tasks.Task
  alias RockcutApi.Seeds.Synthetic
  alias RockcutApi.AccountsFixtures

  @positions [
    {"Brewer", "brewery"},
    {"Bar-open", "bar"},
    {"Bar-mid", "bar"},
    {"Bar-close", "bar"},
    {"Office", "office"},
    {"Sales", "sales"}
  ]

  # History a setup adds to on purpose (never cleaned up), and sessions.
  @grows ~w(schema_migrations audit_log task_events idea_events beer_board_events user_sessions)

  setup do
    for key <- ~w(brewery bar office sales), do: AccountsFixtures.department_fixture(key)

    for {name, dept} <- @positions do
      Repo.insert!(%Position{
        name: name,
        active: true,
        department_id: AccountsFixtures.department_fixture(dept).id
      })
    end

    :ok
  end

  defp counts do
    %{rows: rows} =
      Repo.query!(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'"
      )

    for [t] <- rows, t not in @grows, into: %{} do
      {t, Repo.query!(~s[SELECT count(*) FROM "#{t}"]).rows |> hd() |> hd()}
    end
  end

  test "the stages, in order" do
    assert Enum.map(Synthetic.stages(), &elem(&1, 0)) == [
             :cleanup,
             :temp_people,
             :people,
             :access,
             :scenario_people,
             :scenario_boards,
             :scenario_production,
             :scenario_inventory,
             :scenario_recipes,
             :scenario_fermentation,
             :scenario_d73
           ]
  end

  test "setup twice: the same rows" do
    {:ok, n} = Synthetic.setup()
    first = counts()
    assert {:ok, ^n} = Synthetic.setup()
    assert counts() == first
  end

  test "a later stage that fails leaves the earlier ones committed; a rerun finishes cleanly" do
    {:ok, _} = Synthetic.setup()
    clean = counts()
    seeded_tasks = from(t in Task, where: like(t.title, "[SEED]%"))
    assert Repo.aggregate(seeded_tasks, :count) > 0

    log =
      ExUnit.CaptureLog.capture_log(fn ->
        assert_raise RuntimeError, ~r/injected failure in stage scenario_boards/, fn ->
          Synthetic.setup(RockcutApi.Tasks.today(), fail_at: :scenario_boards)
        end
      end)

    assert log =~ "Synthetic setup stage scenario_boards failed after"

    # Committed: the people and the first scenario part (shifts) ...
    assert Repo.aggregate(from(u in User, where: like(u.email, "%@rockcut-test.com")), :count) > 0
    assert Repo.aggregate(from(s in Shift, where: like(s.notes, "[SEED]%")), :count) > 0
    # ... while the boards' stage rolled back: the first scenario part cleared
    # the [SEED] board tasks and nothing rebuilt them. The stages after it never
    # ran (production keeps the last setup's [SEED] batches; it clears its own).
    assert Repo.aggregate(seeded_tasks, :count) == 0
    assert Repo.aggregate(from(b in Batch, where: like(b.notes, "[SEED]%")), :count) > 0
    refute counts() == clean

    assert {:ok, _} = Synthetic.setup()
    assert counts() == clean
  end
end
