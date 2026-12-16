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

  # D66 Stop 1 (brief item 12): setup's "[SEED]…" recipe delete is limited to
  # the seeded brands and to the "[SEED] <brand>" recipe it puts on each
  # seeded batch's brand. A real brand's copy of a [SEED] recipe keeps its
  # default name ("[SEED] Sample Trail Pale 1.0") and stays.
  test "setup rebuilds a seeded batch brand's [SEED] recipe; a real brand's \"[SEED] … 1.0\" copy stays" do
    brewer = Accounts.get_user_by_email("brewer1@rockcut-test.com")

    {brand_id, brand_name} =
      Repo.one!(
        from(b in Batch,
          join: br in Brand,
          on: br.id == b.brand_id,
          where: like(b.notes, "[SEED]%") and not is_nil(b.recipe_version_id),
          select: {br.id, br.name},
          limit: 1
        )
      )

    seeded = Repo.get_by!(Recipe, brand_id: brand_id, name: "[SEED] #{brand_name}")
    sample = Repo.one!(from(r in Recipe, where: r.name == "[SEED] Sample Trail Pale"))

    sample_version =
      Repo.one!(
        from(v in Version, where: v.recipe_id == ^sample.id and v.status == "published", limit: 1)
      )

    {:ok, real_brand} =
      RockcutApi.Brewing.create_brand(%{
        "name" => "Real D66 Stop 1 Ale",
        "category_id" => RockcutApi.Brewing.ale_id()
      })

    {:ok, real} =
      Recipes.create_recipe(
        %{"brand_id" => real_brand.id, "from_version_id" => sample_version.id},
        brewer
      )

    assert "[SEED] Sample Trail Pale " <> _ = real.name

    {:ok, _} = Synthetic.setup()

    # The seeded brand's recipe was deleted and made again; the real one is the same row.
    refute Repo.get(Recipe, seeded.id)
    assert Repo.get_by(Recipe, brand_id: brand_id, name: "[SEED] #{brand_name}")
    assert %Recipe{name: name} = Repo.get(Recipe, real.id)
    assert name == real.name
    assert Repo.exists?(from(v in Version, where: v.recipe_id == ^real.id))
  end
end
