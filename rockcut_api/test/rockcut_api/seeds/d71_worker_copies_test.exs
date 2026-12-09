defmodule RockcutApi.Seeds.D71WorkerCopiesTest do
  # Not async: the guard test flips the global :deploy_env.
  use RockcutApi.DataCase, async: false
  @moduletag :capture_log

  import Ecto.Query
  alias RockcutApi.{Accounts, Repo}
  alias RockcutApi.Accounts.User
  alias RockcutApi.Notifications.Notification
  alias RockcutApi.Scheduling.{Position, Shift}
  alias RockcutApi.Tasks.{Task, TaskAssignee}
  alias RockcutApi.Seeds.Synthetic
  alias RockcutApi.AccountsFixtures

  @originals ~w(brewer1 brewer2 breweryMgr)
  @copy_keys for k <- @originals, n <- 1..4, do: "#{k}W#{n}"

  @positions [
    {"Brewer", "brewery"},
    {"Bar-open", "bar"},
    {"Bar-mid", "bar"},
    {"Bar-close", "bar"},
    {"Office", "office"},
    {"Sales", "sales"}
  ]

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

  defp roles(%User{} = user) do
    user
    |> Repo.preload([memberships: :department], force: true)
    |> Map.fetch!(:memberships)
    |> Map.new(&{&1.department.key, &1.role})
  end

  defp copy_users do
    Map.new(Synthetic.worker_copies(), fn c -> {c.key, Accounts.get_user_by_email(c.email)} end)
  end

  test "worker_copies/0 names the 12 copies from their originals" do
    copies = Synthetic.worker_copies()
    assert Enum.map(copies, & &1.key) == @copy_keys

    c = Enum.find(copies, &(&1.key == "breweryMgrW4"))
    assert c.original == "breweryMgr" and c.worker == 4
    assert c.email == "brewery.manager.w4@rockcut-test.com"
    assert c.name == "Morgan Mash W4"

    c = Enum.find(copies, &(&1.key == "brewer1W1"))
    assert c.email == "brewer1.w1@rockcut-test.com" and c.name == "Jake Brewer W1"

    keys = Enum.map(Synthetic.personas(), & &1.key)
    assert Enum.all?(@copy_keys, &(&1 in keys))
    assert Enum.all?(@copy_keys, &Synthetic.worker_copy?/1)
    refute Synthetic.worker_copy?("brewer1")
    refute Enum.any?(Synthetic.base_personas(), &(&1.key in @copy_keys))
  end

  test "after setup the copies exist, active, not schedulable, with their original's roles" do
    {:ok, _} = Synthetic.setup()

    for c <- Synthetic.worker_copies(), user = copy_users()[c.key] do
      assert user, "#{c.key} should exist"
      original = Accounts.get_user_by_email(Synthetic.persona!(c.original).email)

      assert user.name == c.name
      assert user.active
      refute user.schedulable
      refute user.is_owner
      refute user.must_reset_password
      assert user.kind == "person"
      assert roles(user) == roles(original)
      assert roles(user) != %{}
    end

    assert roles(copy_users()["breweryMgrW2"]) == %{"brewery" => "manager"}
    assert roles(copy_users()["brewer2W3"]) == %{"brewery" => "employee"}
  end

  test "the copies get no scenario rows" do
    {:ok, _} = Synthetic.setup()
    ids = copy_users() |> Map.values() |> Enum.map(& &1.id)

    refute Repo.exists?(from(s in Shift, where: s.assignee_id in ^ids or s.created_by_id in ^ids))
    refute Repo.exists?(from(n in Notification, where: n.user_id in ^ids))
    refute Repo.exists?(from(a in TaskAssignee, where: a.user_id in ^ids))
    refute Repo.exists?(from(t in Task, where: t.created_by_id in ^ids))
    assert Enum.all?(Map.values(copy_users()), &is_nil(&1.staff_code_digest))

    # The originals keep theirs.
    brewer1 = Accounts.get_user_by_email("brewer1@rockcut-test.com")
    assert Repo.exists?(from(s in Shift, where: s.assignee_id == ^brewer1.id))
  end

  test "the owner's roster has none of the copies" do
    {:ok, _} = Synthetic.setup()
    owner = Accounts.get_user_by_email("owner@rockcut-test.com") |> Repo.preload(:memberships)
    roster = Accounts.list_roster(owner)
    names = Enum.map(roster, & &1.name)

    assert "Jake Brewer" in names
    assert "Morgan Mash" in names
    refute Enum.any?(names, &(&1 =~ ~r/ W\d$/))

    copy_ids = copy_users() |> Map.values() |> MapSet.new(& &1.id)
    refute Enum.any?(roster, &MapSet.member?(copy_ids, &1.id))
  end

  test "status/0 lists the copies; mint_tokens/0 returns one for each" do
    {:ok, _} = Synthetic.setup()
    status = Map.new(Synthetic.status(), &{&1.key, &1})

    for key <- @copy_keys do
      assert %{exists: true, active: true, authenticates: true} = status[key]
    end

    tokens = Synthetic.mint_tokens()

    for c <- Synthetic.worker_copies() do
      assert %{email: email, token: token} = tokens[c.key]
      assert email == c.email
      # Assert on the token's shape only; never print it.
      assert is_binary(token) and String.starts_with?(token, "ses_")
    end
  end

  test "setup twice makes no duplicates" do
    {:ok, _} = Synthetic.setup()
    {:ok, _} = Synthetic.setup()

    for c <- Synthetic.worker_copies() do
      assert Repo.aggregate(from(u in User, where: u.email == ^c.email), :count) == 1
      assert map_size(roles(Accounts.get_user_by_email(c.email))) == 1
    end
  end

  test "setup puts the default Brewery Daily items back, active and in order (Stop 5, probe 2)" do
    alias RockcutApi.Tasks.DailyItem
    {:ok, _} = Synthetic.setup()
    brewery = Repo.get_by!(RockcutApi.Accounts.Department, key: "brewery")

    items = fn ->
      Repo.all(from(i in DailyItem, where: i.department_id == ^brewery.id, order_by: i.position))
    end

    defaults = DailyItem.defaults()
    assert Enum.map(items.(), & &1.name) == defaults

    # A run that died mid-test: every default retired, and two swapped.
    for i <- items.(),
        do: i |> Ecto.Changeset.change(active: false, position: 5 - i.position) |> Repo.update!()

    refute Enum.any?(items.(), & &1.active)

    {:ok, _} = Synthetic.setup()
    assert Enum.map(items.(), &{&1.name, &1.active}) == Enum.map(defaults, &{&1, true})
  end

  test "outside DEV/local the guard refuses and no copy is made" do
    previous = Application.get_env(:rockcut_api, :deploy_env)
    Application.put_env(:rockcut_api, :deploy_env, "prod")

    try do
      assert_raise RuntimeError, ~r/Refusing/, fn -> Synthetic.setup() end
      assert_raise RuntimeError, ~r/Refusing/, fn -> Synthetic.mint_tokens() end
      assert_raise RuntimeError, ~r/Refusing/, fn -> Synthetic.mint_token("brewer1W1") end
    after
      Application.put_env(:rockcut_api, :deploy_env, previous)
    end

    assert Repo.aggregate(User, :count) == 0
  end
end
