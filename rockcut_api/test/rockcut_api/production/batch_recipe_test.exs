defmodule RockcutApi.Production.BatchRecipeTest do
  @moduledoc """
  D67 Stop 2 (spec §4.1–4.2, L3, L4, L15): the recipe on a batch in the
  context. Defaults (turns rounding and clamping, the brand's recipe by
  position, the newest published version), refusals (a draft, another
  brand's, a retired recipe, a brewed batch, a split's part), the brand
  change, turns by day, History lines, `used_by` with batches and
  `attach_recipes`. Recipes are made-up `[TEST]` ones (target yield 7 bbl).
  """
  use RockcutApi.DataCase, async: false

  import RockcutApi.ProductionFixtures

  alias RockcutApi.{AccountsFixtures, RecipeFixtures, Recipes, Repo}
  alias RockcutApi.Brewing.Batch
  alias RockcutApi.Production.{AttachRecipes, BatchHistory, BatchRecipe, Batches}
  alias RockcutApi.Recipes.Version
  alias RockcutApiWeb.JSONHelpers

  setup do
    %{user: AccountsFixtures.owner_fixture(), template: ale_template!()}
  end

  # A published version of `recipe` (minor by default), target yield `yield`.
  defp published!(recipe, user, attrs \\ %{}) do
    v = RecipeFixtures.version!(recipe, attrs)
    {:ok, v} = Recipes.publish(v.id, "minor", user)
    v
  end

  defp plan(ctx, brand, extra) do
    plan!(brand, ctx.template, ~D[2026-12-20], extra)
  end

  defp fields(batch) do
    b = Repo.get!(Batch, batch.id)
    {b.recipe_version_id, b.turns, b.day_one_turns}
  end

  defp history(batch), do: batch.id |> BatchHistory.list() |> Enum.map(& &1.text)

  defp sentence({:error, {:invalid, %{base: [s]}}}), do: s

  describe "pure rules" do
    test "default turns: round(volume ÷ yield), kept between 1 and 3" do
      d = &Decimal.new/1
      assert BatchRecipe.default_turns(d.("14"), d.("7")) == 2
      assert BatchRecipe.default_turns(d.("10"), d.("7")) == 1
      assert BatchRecipe.default_turns(d.("10.5"), d.("7")) == 2
      assert BatchRecipe.default_turns(d.("28"), d.("7")) == 3
      assert BatchRecipe.default_turns(d.("2"), d.("7")) == 1
      assert BatchRecipe.default_turns(nil, d.("7")) == 1
    end

    test "turns by day (L4): one day keeps all; two days split larger half first" do
      assert BatchRecipe.turns_by_day(nil, true, nil) == nil
      assert BatchRecipe.turns_by_day(3, false, 1) == {3, 0}
      assert BatchRecipe.turns_by_day(2, true, nil) == {1, 1}
      assert BatchRecipe.turns_by_day(3, true, nil) == {2, 1}
      assert BatchRecipe.turns_by_day(1, true, nil) == {1, 0}
      # 1 turn: the choice is which day.
      assert BatchRecipe.turns_by_day(1, true, 0) == {0, 1}
      assert BatchRecipe.turns_by_day(3, true, 3) == {3, 0}
      assert BatchRecipe.turns_by_day(3, true, 1) == {1, 2}
      # A split that doesn't fit falls back to the default.
      assert BatchRecipe.turns_by_day(2, true, 3) == {1, 1}
    end

    test "a part's share is its volume ÷ the parent's" do
      assert BatchRecipe.share(Decimal.new("7"), Decimal.new("14")) == Decimal.new("0.5000")
      assert BatchRecipe.share(nil, Decimal.new("14")) == nil
    end
  end

  describe "defaults on plan" do
    test "the brand's recipe in use first by position, its newest published version; turns from the volume",
         ctx do
      brand = brand!("[TEST] Default brand")
      second = RecipeFixtures.recipe!(brand, %{name: "[TEST] Second", position: 1})
      first = RecipeFixtures.recipe!(brand, %{name: "[TEST] First", position: 0})
      published!(second, ctx.user)
      published!(first, ctx.user)
      newest = published!(first, ctx.user)
      # A newer draft isn't offered.
      RecipeFixtures.version!(first)

      batch = plan(ctx, brand, %{"volume_bbl" => "14"})
      assert fields(batch) == {newest.id, 2, nil}
      assert Version.display_label(newest) == "1.1"
    end

    test "a retired recipe is skipped; a brand with none plans without a recipe", ctx do
      brand = brand!("[TEST] Retired brand")
      retired = RecipeFixtures.recipe!(brand, %{name: "[TEST] Old"})
      published!(retired, ctx.user)
      {:ok, _} = Recipes.update_recipe(retired, %{"status" => "retired"})

      assert fields(plan(ctx, brand, %{})) == {nil, nil, nil}
    end

    test "a named version wins; a draft, another brand's or a retired recipe is refused", ctx do
      brand = brand!("[TEST] Named brand")
      r = RecipeFixtures.recipe!(brand, %{name: "[TEST] Named"})
      v1 = published!(r, ctx.user)
      _v2 = published!(r, ctx.user)
      batch = plan(ctx, brand, %{"recipe_version_id" => v1.id, "turns" => "3"})
      assert fields(batch) == {v1.id, 3, nil}

      draft = RecipeFixtures.version!(r)

      assert {:error, {:invalid, %{base: [s]}}} =
               Batches.plan(plan_attrs(ctx, brand, %{"recipe_version_id" => draft.id}))

      assert s =~ "is a draft. Pick a published version."

      other = RecipeFixtures.recipe!(brand!("[TEST] Other brand"), %{name: "[TEST] Other"})
      ov = published!(other, ctx.user)

      assert sentence(Batches.plan(plan_attrs(ctx, brand, %{"recipe_version_id" => ov.id}))) ==
               "That recipe is for another brand. Pick one of this brand's recipes."

      assert sentence(Batches.plan(plan_attrs(ctx, brand, %{"turns" => "4"}))) ==
               "Turns are 1, 2 or 3."

      {:ok, _} = Recipes.update_recipe(r, %{"status" => "retired"})

      assert sentence(Batches.plan(plan_attrs(ctx, brand, %{"recipe_version_id" => v1.id}))) =~
               "is retired. Pick a recipe in use."

      # No recipe in use any more: turns are ignored, not refused.
      assert {:ok, {b, _}} = Batches.plan(plan_attrs(ctx, brand, %{"turns" => "4"}))
      assert fields(b) == {nil, nil, nil}
    end

    test "no recipe named as null plans without one", ctx do
      brand = brand!("[TEST] Null brand")
      published!(RecipeFixtures.recipe!(brand, %{name: "[TEST] Null"}), ctx.user)
      assert fields(plan(ctx, brand, %{"recipe_version_id" => nil})) == {nil, nil, nil}
    end
  end

  defp plan_attrs(ctx, brand, extra) do
    Map.merge(
      %{
        "brand_id" => brand.id,
        "template_id" => ctx.template.id,
        "brew_on" => "2026-12-20",
        "volume_bbl" => "14"
      },
      extra
    )
  end

  describe "changing it" do
    setup ctx do
      brand = brand!("[TEST] Change brand")
      r = RecipeFixtures.recipe!(brand, %{name: "[TEST] Change"})
      v10 = published!(r, ctx.user)
      v11 = published!(r, ctx.user, %{name: "Citra short"})
      batch = plan(ctx, brand, %{"recipe_version_id" => v10.id, "volume_bbl" => "14"})
      Map.merge(ctx, %{brand: brand, recipe: r, v10: v10, v11: v11, batch: batch})
    end

    test "version and turns, with History lines", ctx do
      {:ok, _} =
        Batches.update(Batches.get(ctx.batch.id), %{"recipe_version_id" => ctx.v11.id},
          actor: ctx.user
        )

      assert fields(ctx.batch) == {ctx.v11.id, 2, nil}

      {:ok, _} = Batches.update(Batches.get(ctx.batch.id), %{"turns" => 3}, actor: ctx.user)
      assert fields(ctx.batch) == {ctx.v11.id, 3, nil}

      {:ok, _} =
        Batches.update(Batches.get(ctx.batch.id), %{"recipe_version_id" => ""}, actor: ctx.user)

      assert fields(ctx.batch) == {nil, nil, nil}

      # D67 QA gap 1: the turns reset is a line too.
      assert history(ctx.batch) == [
               "Turns 3 → none",
               "Recipe: [TEST] Change 1.1 · Citra short → none",
               "Turns 2 → 3",
               "[TEST] Change 1.0 → 1.1 · Citra short"
             ]

      assert [%{user_id: id}, _, _, _] = BatchHistory.list(ctx.batch.id)
      assert id == ctx.user.id
    end

    test "sending what it has is no change and no line", ctx do
      {:ok, _} =
        Batches.update(
          Batches.get(ctx.batch.id),
          %{"recipe_version_id" => ctx.v10.id, "turns" => 2},
          actor: ctx.user
        )

      assert history(ctx.batch) == []
    end

    test "a brand change clears the recipe and takes the new brand's default", ctx do
      other = brand!("[TEST] New brand")
      nr = RecipeFixtures.recipe!(other, %{name: "[TEST] New"})
      nv = published!(nr, ctx.user)
      Repo.update_all(from_batch(ctx.batch), set: [brand_id: other.id])

      {:ok, _} = Batches.update(Batches.get(ctx.batch.id), %{}, brand_changed: true)
      assert fields(ctx.batch) == {nv.id, 2, nil}

      # A brand with none clears it.
      none = brand!("[TEST] None brand")
      Repo.update_all(from_batch(ctx.batch), set: [brand_id: none.id])
      {:ok, _} = Batches.update(Batches.get(ctx.batch.id), %{}, brand_changed: true)
      assert fields(ctx.batch) == {nil, nil, nil}
    end

    test "a brewed batch refuses a change; the same value is fine", ctx do
      Repo.update_all(from_batch(ctx.batch), set: [status: "fermenting", batch_number: "9101"])
      b = Batches.get(ctx.batch.id)

      assert {:error, {:invalid, %{base: [s]}}} =
               Batches.update(b, %{"recipe_version_id" => ctx.v11.id})

      assert s == BatchRecipe.brewed_sentence()
      assert {:error, {:invalid, _}} = Batches.update(b, %{"turns" => 3})
      assert {:ok, _} = Batches.update(b, %{"turns" => 2, "recipe_version_id" => ctx.v10.id})
      assert fields(ctx.batch) == {ctx.v10.id, 2, nil}
    end

    test "a split's part refuses recipe fields and shows its parent's with its share", ctx do
      Repo.update_all(from_batch(ctx.batch), set: [status: "fermenting", batch_number: "9102"])

      part =
        Repo.insert!(%Batch{
          brand_id: ctx.brand.id,
          status: "fermenting",
          split_parent_id: ctx.batch.id,
          part_number: 1,
          volume_bbl: Decimal.new("7")
        })

      assert {:error, {:invalid, %{base: [s]}}} =
               Batches.update(part, %{"recipe_version_id" => ctx.v10.id})

      assert s == BatchRecipe.part_sentence()

      json =
        part.id
        |> then(&Repo.get!(Batch, &1))
        |> Repo.preload(recipe_version: :recipe, split_parent: [recipe_version: :recipe])
        |> JSONHelpers.batch_recipe()

      assert json.recipe_from_parent
      assert json.recipe_version_id == ctx.v10.id
      assert json.recipe_label == "[TEST] Change 1.0"
      assert json.share == 0.5
      assert json.turns == 2
      refute json.recipe_editable

      # The table refuses a part's own recipe too.
      assert_raise Exqlite.Error, ~r/batches_part_recipe/, fn ->
        Repo.update_all(from_batch(part), set: [recipe_version_id: ctx.v10.id, turns: 1])
      end
    end

    test "used_by names the batch; Delete version is refused", ctx do
      pnum = Batches.p_numbers()[ctx.batch.id]
      assert Recipes.used_by(ctx.v10.id) == [pnum]

      assert {:error, {:invalid, %{base: ["Used by " <> _]}}} =
               Recipes.delete_published(ctx.v10.id, ctx.user)

      # Brewed: "#41".
      Repo.update_all(from_batch(ctx.batch), set: [status: "fermenting", batch_number: "41"])
      assert Recipes.used_by(ctx.v10.id) == ["#41"]
      assert Recipes.used_by(ctx.v11.id) == []
    end
  end

  describe "turns by day on a two-day brew" do
    setup ctx do
      brand = brand!("[TEST] Two-day brand")
      r = RecipeFixtures.recipe!(brand, %{name: "[TEST] Two-day"})
      v = published!(r, ctx.user)

      batch =
        plan(ctx, brand, %{"volume_bbl" => "21", "brew_two_days" => true})

      Map.merge(ctx, %{v: v, batch: batch})
    end

    defp set(ctx, attrs), do: Batches.update(Batches.get(ctx.batch.id), attrs, actor: ctx.user)

    defp split_of(ctx) do
      b = Repo.get!(Batch, ctx.batch.id)
      BatchRecipe.turns_by_day(b.turns, b.brew_two_days, b.day_one_turns)
    end

    test "3 turns default 2 + 1; a changed split is kept; History says so", ctx do
      assert fields(ctx.batch) == {ctx.v.id, 3, nil}
      assert split_of(ctx) == {2, 1}

      {:ok, _} = set(ctx, %{"day_one_turns" => 1})
      assert fields(ctx.batch) == {ctx.v.id, 3, 1}
      assert split_of(ctx) == {1, 2}
      assert history(ctx.batch) == ["Turns by day 2 + 1 → 1 + 2"]

      # Choosing the default stores blank (it follows the default from then on).
      {:ok, _} = set(ctx, %{"day_one_turns" => 2})
      assert fields(ctx.batch) == {ctx.v.id, 3, nil}
    end

    test "a kept split survives a turns change only while it still fits", ctx do
      {:ok, _} = set(ctx, %{"day_one_turns" => 0})
      {:ok, _} = set(ctx, %{"turns" => 2})
      assert fields(ctx.batch) == {ctx.v.id, 2, 0}
      assert split_of(ctx) == {0, 2}

      {:ok, _} = set(ctx, %{"turns" => 3, "day_one_turns" => 3})
      assert split_of(ctx) == {3, 0}
      {:ok, _} = set(ctx, %{"turns" => 2})
      # 3 on day 1 doesn't fit 2 turns: back to the default 1 + 1.
      assert fields(ctx.batch) == {ctx.v.id, 2, nil}
      assert split_of(ctx) == {1, 1}

      # A blank split follows the default when turns change.
      {:ok, _} = set(ctx, %{"turns" => 3})
      assert split_of(ctx) == {2, 1}
    end

    test "1 turn on day 2; more than turns on day 1 is refused", ctx do
      {:ok, _} = set(ctx, %{"turns" => 1, "day_one_turns" => 0})
      assert split_of(ctx) == {0, 1}

      assert {:error, {:invalid, %{base: [s]}}} = set(ctx, %{"day_one_turns" => 2})
      assert s == "Day 1 takes 0 to 1 turns; day 2 takes the rest."
    end

    test "a one-day batch never keeps a split", ctx do
      one = plan(ctx, Repo.get!(RockcutApi.Brewing.Brand, ctx.batch.brand_id), %{})
      {:ok, _} = Batches.update(Batches.get(one.id), %{"day_one_turns" => 0})
      assert {_, _, nil} = fields(one)
    end
  end

  describe "attach_recipes (L15)" do
    test "dry run writes nothing; the real run attaches the brand's default", ctx do
      with_recipe = brand!("[TEST] Attach brand")
      r = RecipeFixtures.recipe!(with_recipe, %{name: "[TEST] Attach"})
      without = brand!("[TEST] Bare brand")

      # Planned before the recipe existed: no recipe yet.
      a = plan(ctx, with_recipe, %{"volume_bbl" => "14"})
      x = plan(ctx, with_recipe, %{"volume_bbl" => "7", "pencilled" => true})
      bare = plan(ctx, without, %{})
      v = published!(r, ctx.user)

      {:ok, dry} = AttachRecipes.run()
      assert dry.dry_run
      assert dry.attached == 2
      assert dry.without == 1

      assert %{recipe: "[TEST] Attach 1.0", planned: 1, pencilled: 1} =
               Enum.find(dry.brands, &(&1.brand == "[TEST] Attach brand"))

      assert fields(a) == {nil, nil, nil}
      assert AttachRecipes.format({:ok, dry}) =~ "DRY RUN"

      {:ok, real} = AttachRecipes.run(dry_run: false)
      refute real.dry_run
      assert fields(a) == {v.id, 2, nil}
      assert fields(x) == {v.id, 1, nil}
      assert fields(bare) == {nil, nil, nil}
      assert history(a) == ["Recipe: none → [TEST] Attach 1.0 (release)"]

      # Run again: nothing left to attach to the brand with a recipe.
      {:ok, again} = AttachRecipes.run(dry_run: false)
      assert again.attached == 0
      assert again.without == 1
    end
  end

  defp from_batch(batch) do
    import Ecto.Query, only: [from: 2]
    from(b in Batch, where: b.id == ^batch.id)
  end
end
