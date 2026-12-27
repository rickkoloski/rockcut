defmodule RockcutApi.Recipes.PublishTest do
  @moduledoc """
  D68 spec §4.1, plan "Versions": `Recipes.publish/3` takes the next number
  at that moment (x.(y+1) or (x+1).0; a recipe's first is 1.0), clears the
  draft's name, leaves the other drafts, and refuses a published version.
  The numbering is read and written in one `BEGIN IMMEDIATE` transaction:
  the last test publishes at once over real connections (its own database
  file, as `D63BrewerySettingsTest`), and every draft takes its own number.
  """
  use ExUnit.Case, async: false

  alias RockcutApi.{Recipes, Repo}
  alias RockcutApi.Accounts.User
  alias RockcutApi.Recipes.Version

  describe "the rule" do
    setup do
      pid = Ecto.Adapters.SQL.Sandbox.start_owner!(Repo, shared: true)
      on_exit(fn -> Ecto.Adapters.SQL.Sandbox.stop_owner(pid) end)
      user = RockcutApi.AccountsFixtures.user_fixture()
      %{user: user}
    end

    test "first 1.0 (minor or major), then minor 1.1, major 2.0, minor 2.1", %{user: u} do
      import RockcutApi.RecipeFixtures
      recipe = recipe!()

      for {kind, want} <- [
            {"minor", {1, 0}},
            {"minor", {1, 1}},
            {"major", {2, 0}},
            {"minor", {2, 1}}
          ] do
        draft = version!(recipe)
        assert {:ok, v} = Recipes.publish(draft.id, kind, u)
        assert {v.major, v.minor} == want
        assert %{status: "published", name: nil, published_by_id: id} = v
        assert id == u.id
        assert v.lock_version == draft.lock_version + 1
        assert %DateTime{} = v.published_at
      end

      other = recipe!()
      assert {:ok, %{major: 1, minor: 0}} = Recipes.publish(version!(other).id, "major", u)
    end

    test "the other drafts stay drafts with their names; a published version is refused", %{
      user: u
    } do
      import RockcutApi.RecipeFixtures
      recipe = recipe!()
      citra = version!(recipe, %{name: "Citra short"})
      try = version!(recipe, %{name: "Try 152 °F"})

      assert {:ok, published} = Recipes.publish(citra.id, "minor", u)
      assert %{status: "draft", name: "Try 152 °F", major: nil} = Repo.get!(Version, try.id)

      assert {:error,
              {:invalid, %{base: ["Version 1.0 is published. Make a new draft to change it."]}}} =
               Recipes.publish(published.id, "minor", u)

      assert {:error, {:invalid, %{kind: ["must be minor or major"]}}} =
               Recipes.publish(try.id, "patch", u)

      assert {:error, :not_found} = Recipes.publish(-1, "minor", u)
      # Nothing changed by the refusals.
      assert %{status: "draft", lock_version: 1} = Repo.get!(Version, try.id)
      assert {:ok, %{major: 1, minor: 1}} = Recipes.publish(try.id, "minor", u)
    end
  end

  describe "at once" do
    setup do
      path = Path.join(System.tmp_dir!(), "rockcut_d68p_#{System.unique_integer([:positive])}.db")

      {:ok, pid} =
        Repo.start_link(
          name: nil,
          database: path,
          pool: DBConnection.ConnectionPool,
          pool_size: 4,
          busy_timeout: 10_000,
          log: false
        )

      previous = Repo.put_dynamic_repo(pid)

      on_exit(fn ->
        Repo.put_dynamic_repo(previous)
        for f <- [path, path <> "-wal", path <> "-shm"], do: File.rm(f)
      end)

      Ecto.Migrator.run(Repo, migrations(), :up, all: true, log: false)
      %{repo: pid}
    end

    defp migrations do
      for file <-
            Path.wildcard(Application.app_dir(:rockcut_api, "priv/repo/migrations/*.exs"))
            |> Enum.sort() do
        [version | _] = file |> Path.basename() |> String.split("_", parts: 2)
        [_, name] = Regex.run(~r/defmodule\s+([\w.]+)/, File.read!(file))
        module = Module.concat([name])
        unless Code.ensure_loaded?(module), do: Code.require_file(file)
        {String.to_integer(version), module}
      end
    end

    @tag :capture_log
    test "six drafts published at once take six different numbers", c do
      import RockcutApi.RecipeFixtures
      user = Repo.insert!(%User{email: "p@rockcut-test.com", name: "P", password_hash: "x"})

      for round <- 1..5 do
        recipe = recipe!(nil, %{name: "Round #{round}"})
        drafts = for _ <- 1..6, do: version!(recipe)

        results =
          drafts
          |> Enum.with_index()
          |> Enum.map(fn {d, i} ->
            Task.async(fn ->
              Repo.put_dynamic_repo(c.repo)
              Recipes.publish(d.id, if(rem(i, 2) == 0, do: "minor", else: "major"), user)
            end)
          end)
          |> Task.await_many(30_000)

        numbers = for {:ok, v} <- results, do: {v.major, v.minor}
        assert length(numbers) == 6
        assert numbers |> Enum.uniq() |> length() == 6
        assert {1, 0} in numbers
      end
    end
  end
end
