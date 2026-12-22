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

  # D66 local QA gap 20: the reseed failed with FOREIGN KEY constraint failed
  # deleting batch copy lines that a turn's check-off named (RESTRICT). Setup
  # now removes a [TEST-TEMP] batch's brew-day rows (checks with their stock
  # movements, readings, pitches, turn events, turns) and any check on a
  # [TEST-TEMP] product's copy line, before the rows they point at.
  test "a [TEST-TEMP] batch's brew day and a check on a [TEST-TEMP] product's line go with setup; the stock comes back" do
    import RockcutApi.ProductionFixtures, only: [plan!: 4, ale_template!: 1]

    alias RockcutApi.Brewing.{BrewTurn, IngredientLot}
    alias RockcutApi.Ingredients.Movement
    alias RockcutApi.IngredientFixtures

    alias RockcutApi.Production.{
      BatchRecipeLine,
      BrewDay,
      BrewTurnCheck,
      BrewTurnPitch,
      BrewTurnReading,
      TurnEvent
    }

    brewer = Accounts.get_user_by_email("brewer1@rockcut-test.com")
    owner = Accounts.get_user_by_email("owner@rockcut-test.com")

    base =
      Repo.one!(
        from(c in RockcutApi.Brewing.IngredientCategory, where: c.name == "Base", limit: 1)
      )

    maker = IngredientFixtures.party!("D66 gap 20 maltster", ~w(manufacturer))

    real_grain =
      Repo.insert!(%RockcutApi.Brewing.Ingredient{name: "D66 gap 20 Pils", category_id: base.id})

    real = IngredientFixtures.product!(real_grain, maker, extract_fgdb: "80", color_lovibond: "2")
    real_lot = IngredientFixtures.stocked_lot!(real, ~D[2026-01-05], "500", "GAP20-REAL")

    temp_grain =
      Repo.insert!(%RockcutApi.Brewing.Ingredient{
        name: "[TEST-TEMP] D66 gap 20 Munich",
        category_id: base.id
      })

    temp = IngredientFixtures.product!(temp_grain, maker, extract_fgdb: "78", color_lovibond: "9")
    IngredientFixtures.stocked_lot!(temp, ~D[2026-01-05], "500", "GAP20-TEMP")

    yeast =
      Repo.one!(
        from(p in RockcutApi.Ingredients.Product,
          join: i in RockcutApi.Brewing.Ingredient,
          on: i.id == p.ingredient_id,
          join: c in RockcutApi.Brewing.IngredientCategory,
          on: c.id == i.category_id,
          where: c.key == "yeast",
          limit: 1,
          select: p
        )
      )

    template = ale_template!("D66 gap 20 template")

    # The same lines (a real product and a [TEST-TEMP] one) on a recipe of a
    # [TEST-TEMP] brand and of a real brand, a 1-turn batch planned on each.
    published = fn name ->
      {:ok, brand} =
        RockcutApi.Brewing.create_brand(%{
          "name" => name,
          "category_id" => RockcutApi.Brewing.ale_id()
        })

      draft =
        brand.id
        |> then(&Repo.get!(Brand, &1))
        |> RockcutApi.RecipeFixtures.recipe!(%{name: name})
        |> RockcutApi.RecipeFixtures.version!()

      for {product, lb} <- [{real, 100}, {temp, 50}] do
        RockcutApi.RecipeFixtures.line!(draft, %{
          section: "grist",
          product_id: product.id,
          amount: lb,
          amount_text: "#{lb}",
          unit: "lb",
          use: "mash"
        })
      end

      {:ok, v} = Recipes.publish(draft.id, "minor", owner)
      {brand, %{"recipe_version_id" => v.id, "turns" => "1", "volume_bbl" => "7"}}
    end

    {temp_brand, temp_attrs} = published.("[TEST-TEMP] D66 gap 20")
    {real_brand, real_attrs} = published.("Real D66 gap 20")
    today = RockcutApi.Tasks.today()
    temp_batch = plan!(temp_brand, template, today, temp_attrs)
    real_batch = plan!(real_brand, template, Date.add(today, -1), real_attrs)

    brew = fn batch ->
      {:ok, {_turn, _}} = BrewDay.start_turn(batch, 1, %{}, brewer)
      batch = Repo.get!(Batch, batch.id)
      turn = Repo.get_by!(BrewTurn, batch_id: batch.id, turn_number: 1)
      {_read, lines, _salts} = BrewDay.turn_lines(batch, turn)

      for l <- lines do
        {:ok, _} = BrewDay.check(batch, 1, %{line_id: l.batch_line_id, amount: "10"}, brewer)
      end

      {batch, turn}
    end

    {temp_batch, temp_turn} = brew.(temp_batch)
    {:ok, _} = BrewDay.set_reading(temp_batch, 1, %{key: "mash_temp", value: "152"}, brewer)

    {:ok, _} =
      BrewDay.pitch(temp_batch, 1, %{source: "none", product_id: yeast.id, lb: "5"}, brewer)

    {real_batch, real_turn} = brew.(real_batch)

    on_hand = fn lot ->
      Repo.one(from(m in Movement, where: m.lot_id == ^lot.id, select: sum(m.quantity)))
      |> Decimal.normalize()
    end

    # Both batches drew 10 lb from the real lot.
    assert Decimal.eq?(on_hand.(real_lot), 480)

    temp_checks =
      Repo.all(from(c in BrewTurnCheck, where: c.brew_turn_id == ^temp_turn.id, select: c.id))

    assert length(temp_checks) == 2
    assert Repo.exists?(from(r in BrewTurnReading, where: r.brew_turn_id == ^temp_turn.id))
    assert Repo.exists?(from(p in BrewTurnPitch, where: p.brew_turn_id == ^temp_turn.id))
    assert Repo.exists?(from(e in TurnEvent, where: e.brew_turn_id == ^temp_turn.id))

    temp_line =
      Repo.one!(
        from(l in BatchRecipeLine,
          where: l.batch_id == ^real_batch.id and l.product_id == ^temp.id
        )
      )

    assert Repo.exists?(from(c in BrewTurnCheck, where: c.batch_recipe_line_id == ^temp_line.id))

    {:ok, _} = Synthetic.setup()

    # The [TEST-TEMP] batch and everything its brew day made, and its draw on the real lot.
    refute Repo.get(Batch, temp_batch.id)
    refute Repo.get(BrewTurn, temp_turn.id)
    refute Repo.exists?(from(c in BrewTurnCheck, where: c.id in ^temp_checks))
    refute Repo.exists?(from(m in Movement, where: m.brew_turn_check_id in ^temp_checks))
    refute Repo.exists?(from(r in BrewTurnReading, where: r.brew_turn_id == ^temp_turn.id))
    refute Repo.exists?(from(p in BrewTurnPitch, where: p.brew_turn_id == ^temp_turn.id))
    refute Repo.exists?(from(e in TurnEvent, where: e.brew_turn_id == ^temp_turn.id))

    # The real batch keeps its turn and its real line's check; the [TEST-TEMP]
    # product's line, its check and its lot are gone.
    assert Repo.get(Batch, real_batch.id)
    refute Repo.get(BatchRecipeLine, temp_line.id)
    refute Repo.exists?(from(c in BrewTurnCheck, where: c.batch_recipe_line_id == ^temp_line.id))
    refute Repo.exists?(from(l in IngredientLot, where: l.product_id == ^temp.id))
    assert [_] = Repo.all(from(c in BrewTurnCheck, where: c.brew_turn_id == ^real_turn.id))
    assert Decimal.eq?(on_hand.(real_lot), 490)
  end
end
