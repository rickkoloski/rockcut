defmodule RockcutApi.Seeds.D66CleanupTest do
  # D66 Stop 0: setup's cleanup stage deletes [TEST-TEMP] brands with their
  # recipes (versions, lines, steps and salts), the batches planned on them
  # (and those batches' substitutes), in an order the foreign keys accept;
  # never a [SEED] or real brand or its recipe.
  use RockcutApi.DataCase, async: false
  @moduletag :capture_log

  import Ecto.Query
  alias RockcutApi.{Accounts, Recipes, Repo}
  alias RockcutApi.Brewing.{Batch, Brand}
  alias RockcutApi.Production.BatchSubstitution
  alias RockcutApi.Recipes.{Line, Recipe, Version}
  alias RockcutApi.Scheduling.Position
  alias RockcutApi.Seeds.Synthetic
  alias RockcutApi.AccountsFixtures

  setup do
    for key <- ~w(brewery bar office sales), do: AccountsFixtures.department_fixture(key)

    for {name, dept} <- [
          {"Brewer", "brewery"},
          {"Bar-open", "bar"},
          {"Bar-mid", "bar"},
          {"Bar-close", "bar"},
          {"Office", "office"},
          {"Sales", "sales"}
        ] do
      Repo.insert!(%Position{
        name: name,
        active: true,
        department_id: AccountsFixtures.department_fixture(dept).id
      })
    end

    # The catalog the [SEED] recipes name (as synthetic_test's D68 Stop 2 test).
    RockcutApi.IngredientFixtures.grain_catalog!()
    RockcutApi.IngredientFixtures.d65_catalog!()
    RockcutApi.IngredientFixtures.yeast_catalog!()
    {:ok, _} = Synthetic.setup()
    :ok
  end

  test "a [TEST-TEMP] brand with a published recipe, a planned batch and a substitute is gone after setup; a [SEED] brand's recipe stays" do
    brewer = Accounts.get_user_by_email("brewer1@rockcut-test.com")
    seed = Repo.one!(from(r in Recipe, where: r.name == "[SEED] Sample Trail Pale"))
    assert "[SEED]" <> _ = Repo.get(Brand, seed.brand_id).name

    seed_version =
      Repo.one!(
        from(v in Version, where: v.recipe_id == ^seed.id and v.status == "published", limit: 1)
      )

    seed_lines = Repo.aggregate(from(l in Line, where: l.version_id == ^seed_version.id), :count)
    assert seed_lines > 0

    {:ok, brand} =
      RockcutApi.Brewing.create_brand(%{
        "name" => "[TEST-TEMP] D66 cleanup",
        "category_id" => RockcutApi.Brewing.ale_id()
      })

    # A copy of the sample, named "<recipe> <x.y>" (not tagged: it goes with its brand).
    {:ok, recipe} =
      Recipes.create_recipe(
        %{"brand_id" => brand.id, "from_version_id" => seed_version.id},
        brewer
      )

    refute String.starts_with?(recipe.name, "[TEST-TEMP]")
    [draft] = recipe.versions
    {:ok, published} = Recipes.publish(draft.id, "minor", brewer)
    version_id = published.id
    lines = Repo.all(from(l in Line, where: l.version_id == ^version_id))
    assert lines != []

    batch =
      Repo.insert!(%Batch{
        brand_id: brand.id,
        status: "planned",
        recipe_version_id: version_id,
        turns: 2
      })

    line = Enum.find(lines, & &1.product_id)

    Repo.insert!(%BatchSubstitution{
      batch_id: batch.id,
      recipe_line_id: line.id,
      product_id: line.product_id,
      amount: Decimal.new("1")
    })

    {:ok, real_brand} =
      RockcutApi.Brewing.create_brand(%{
        "name" => "Real D66 Lager",
        "category_id" => RockcutApi.Brewing.ale_id()
      })

    {:ok, real} =
      Recipes.create_recipe(
        # Named: a copy's default "[SEED] … 1.0" is a [SEED] row (D67 Stop 2 rebuilds those).
        %{
          "brand_id" => real_brand.id,
          "from_version_id" => seed_version.id,
          "name" => "Real D66 Lager"
        },
        brewer
      )

    {:ok, _} = Synthetic.setup()

    refute Repo.get(Brand, brand.id)
    refute Repo.get(Recipe, recipe.id)
    refute Repo.exists?(from(v in Version, where: v.recipe_id == ^recipe.id))
    refute Repo.exists?(from(l in Line, where: l.version_id == ^version_id))
    refute Repo.get(Batch, batch.id)
    refute Repo.exists?(from(s in BatchSubstitution, where: s.batch_id == ^batch.id))

    # The [SEED] recipe it was copied from is rebuilt by the setup (a new id),
    # with its brand and the same lines; a real brand's recipe is untouched.
    rebuilt = Repo.one!(from(r in Recipe, where: r.name == "[SEED] Sample Trail Pale"))
    assert "[SEED]" <> _ = Repo.get(Brand, rebuilt.brand_id).name

    now =
      Repo.one!(
        from(v in Version,
          where: v.recipe_id == ^rebuilt.id and v.status == "published",
          limit: 1
        )
      )

    assert Repo.aggregate(from(l in Line, where: l.version_id == ^now.id), :count) == seed_lines
    assert Repo.get(Brand, real_brand.id)
    assert Repo.get(Recipe, real.id)
    assert Repo.exists?(from(v in Version, where: v.recipe_id == ^real.id))
  end
end
