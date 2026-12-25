defmodule RockcutApi.Production.D66BatchCopyTest do
  @moduledoc """
  D66 Stop 1 (spec §4, §4.1a, §15 "The batch's own recipe"; plan Risks): a
  batch's own copy of its recipe, a recipe per turn, and what reads them.

    * turn rows kept in step with `turns`; a started turn is never dropped;
    * `ensure_copy!/2`: idempotent, D67 substitutions applied;
    * `change_line/4` in each scope, skip, split, replace, `lock_version`;
    * a turn's own recipe (`BrewTurns.set_recipe/5`);
    * planned need per turn, and the drift guard: Need lists, per turn, the
      lines `lines_for_turn/2` gives (and the batch body's turns agree);
    * Publish → Move batches (decision 4, §4.1a), the replace refusal, Make a
      draft (L14, scaling).

  Made-up `[TEST]` recipes and stock.
  """
  use RockcutApi.DataCase, async: false

  import Ecto.Query
  import RockcutApi.ProductionFixtures

  alias RockcutApi.{AccountsFixtures, IngredientFixtures, RecipeFixtures, Recipes, Repo, Tasks}
  alias RockcutApi.Brewing.{BrewTurn, Ingredient}
  alias RockcutApi.Ingredients.Product
  alias RockcutApi.Planning.{Need, NeedInput}

  alias RockcutApi.Production.{
    BatchCopy,
    BatchHistory,
    BatchRecipe,
    BatchRecipeLine,
    BatchSubstitution,
    BatchTurnOverride,
    Batches,
    BrewTurns
  }

  alias RockcutApi.Recipes.{Line, Version}
  alias RockcutApiWeb.BatchRecipeController

  setup do
    user = AccountsFixtures.user_fixture(%{name: "Copy Brewer"})
    c = IngredientFixtures.grain_catalog!()
    h = IngredientFixtures.hop_catalog!(c)
    IngredientFixtures.stocked_lot!(c.product, ~D[2026-01-05], "1100", "G-1")
    IngredientFixtures.hop_lot!(h.hop_product, ~D[2026-01-05], "44", "12.0", "H-1")

    other_grain = IngredientFixtures.product!(c.two_row, c.root_shoot)
    hops_category = Repo.get!(RockcutApi.Brewing.IngredientCategory, h.citra.category_id)
    mosaic = Repo.insert!(%Ingredient{name: "Mosaic", category_id: hops_category.id})

    mosaic_product =
      Repo.insert!(%Product{
        ingredient_id: mosaic.id,
        manufacturer_party_id: h.ych.id,
        form: "T90 Pellet",
        origin: "USA"
      })

    brand = brand!("[TEST] Copy brand")
    recipe = RecipeFixtures.recipe!(brand, %{name: "[TEST] Recipe A"})
    draft = RecipeFixtures.version!(recipe)

    RecipeFixtures.line!(draft, %{
      section: "grist",
      product_id: c.product.id,
      amount: 55,
      amount_text: "55",
      unit: "lb",
      use: "mash"
    })

    RecipeFixtures.line!(draft, %{
      section: "hop_brew_day",
      ingredient_id: h.citra.id,
      form: "T90 Pellet",
      amount: 2,
      amount_text: "2",
      unit: "lb",
      use: "boil",
      minutes: 60
    })

    {:ok, a10} = Recipes.publish(draft.id, "minor", user)

    # A 1.1: 3 lb of Citra.
    {:ok, d2} = Recipes.new_draft(a10.id, %{}, user)

    hop2 =
      Repo.one!(from(l in Line, where: l.version_id == ^d2.id and l.section == "hop_brew_day"))

    hop2 |> Ecto.Changeset.change(amount: Decimal.new(3), amount_text: "3") |> Repo.update!()
    {:ok, a11} = Recipes.publish(d2.id, "minor", user)

    other_recipe = RecipeFixtures.recipe!(brand, %{name: "[TEST] Recipe B"})
    bd = RecipeFixtures.version!(other_recipe)

    RecipeFixtures.line!(bd, %{
      section: "grist",
      product_id: c.product.id,
      amount: 60,
      amount_text: "60",
      unit: "lb",
      use: "mash"
    })

    {:ok, b10} = Recipes.publish(bd.id, "minor", user)

    %{
      user: user,
      c: c,
      h: h,
      other_grain: other_grain,
      mosaic: mosaic,
      mosaic_product: mosaic_product,
      brand: brand,
      a10: a10,
      a11: a11,
      b10: b10,
      template: ale_template!()
    }
  end

  defp plan(ctx, extra \\ %{}) do
    plan!(
      ctx.brand,
      ctx.template,
      Date.add(Tasks.today(), 3),
      Map.merge(
        %{"recipe_version_id" => ctx.a10.id, "turns" => "2", "volume_bbl" => "14"},
        extra
      )
    )
  end

  defp version_line(version, section),
    do: Repo.one!(from(l in Line, where: l.version_id == ^version.id and l.section == ^section))

  defp copy_line(batch, section, vid \\ nil) do
    vid = vid || reload(batch).recipe_version_id

    Repo.all(
      from(l in BatchRecipeLine,
        where: l.batch_id == ^batch.id and l.recipe_version_id == ^vid and l.section == ^section,
        order_by: [l.position, l.id]
      )
    )
  end

  defp lock(batch), do: reload(batch).lock_version

  defp need_entries(batch) do
    Need.compute(NeedInput.build(today: Tasks.today())).by_batch |> Map.get(batch.id, [])
  end

  defp hop_total(batch) do
    batch
    |> need_entries()
    |> Enum.filter(&(&1.section == "hop_brew_day"))
    |> Enum.map(& &1.amount)
    |> Enum.reduce(Decimal.new(0), &Decimal.add/2)
  end

  defp amount_of(read, section) do
    read.lines |> Enum.filter(&(&1.section == section)) |> Enum.map(& &1.amount)
  end

  describe "turn rows (lead decision 1)" do
    test "a row per turn, kept in step; a started turn is never dropped", ctx do
      batch = plan(ctx)

      assert Enum.map(BrewTurns.list(batch.id), &{&1.turn_number, &1.status}) ==
               [{1, "not_started"}, {2, "not_started"}]

      {:ok, _} = Batches.update(reload(batch), %{"turns" => "3"})
      assert Enum.map(BrewTurns.list(batch.id), & &1.turn_number) == [1, 2, 3]

      {:ok, _} = Batches.update(reload(batch), %{"turns" => "1"})
      assert Enum.map(BrewTurns.list(batch.id), & &1.turn_number) == [1]

      {:ok, _} = Batches.update(reload(batch), %{"turns" => "2"})

      Repo.update_all(from(t in BrewTurn, where: t.batch_id == ^batch.id and t.turn_number == 2),
        set: [status: "in_progress"]
      )

      # Turns 2 → 1 would drop the started turn 2 (D67 locks a brewed batch's
      # turns; this is the turn rule under it).
      assert {:error, {:invalid, %{base: [sentence]}}} =
               Repo.transaction(fn ->
                 BrewTurns.sync!(%{reload(batch) | turns: 1})
               end)

      assert sentence == "Turn 2 has started, so this batch can't have fewer than 2 turns."
      assert length(BrewTurns.list(batch.id)) == 2
    end

    test "no recipe: no turn rows", ctx do
      batch = plan(ctx)
      {:ok, _} = Batches.update(reload(batch), %{"recipe_version_id" => nil})
      assert BrewTurns.list(batch.id) == []
    end
  end

  describe "ensure_copy!/2" do
    test "copies the version once, with the batch's substitute applied", ctx do
      batch = plan(ctx)
      grain = version_line(ctx.a10, "grist")

      Repo.insert!(%BatchSubstitution{
        batch_id: batch.id,
        recipe_line_id: grain.id,
        product_id: ctx.other_grain.id,
        amount: Decimal.new("50")
      })

      {:ok, results} =
        Repo.transaction(fn ->
          [
            BatchCopy.ensure_copy!(reload(batch), ctx.a10.id),
            BatchCopy.ensure_copy!(reload(batch), ctx.a10.id)
          ]
        end)

      assert results == [:copied, :exists]

      assert Repo.aggregate(from(l in BatchRecipeLine, where: l.batch_id == ^batch.id), :count) ==
               2

      [g] = copy_line(batch, "grist")
      assert g.product_id == ctx.other_grain.id
      assert Decimal.eq?(g.amount, 50)
      assert g.source_line_id == grain.id
      refute Repo.exists?(from(s in BatchSubstitution, where: s.batch_id == ^batch.id))
    end
  end

  describe "change_line/4" do
    test "batch scope: the first change copies; the batch shows its own recipe; Need follows",
         ctx do
      batch = plan(ctx)
      hop = version_line(ctx.a10, "hop_brew_day")
      before = lock(batch)

      assert {:ok, _} =
               BatchCopy.change_line(batch, hop.id, %{"amount_text" => "2.5"},
                 of: "version",
                 lock_version: before,
                 actor: ctx.user
               )

      assert lock(batch) == before + 1
      assert BatchCopy.copied?(batch.id, ctx.a10.id)

      for n <- [1, 2],
          do:
            assert(
              amount_of(BatchCopy.lines_for_turn(reload(batch), n), "hop_brew_day")
              |> Enum.map(&Decimal.to_string/1) == ["2.5"]
            )

      assert Decimal.eq?(hop_total(batch), 5)

      body = BatchRecipeController.body(reload(batch), false)
      assert body.batch.own_recipe_label == "Own recipe · from [TEST] Recipe A 1.0"
      assert Enum.any?(BatchHistory.list(batch.id), &(&1.text =~ "2 → 2.5 lb"))
    end

    test "a stale lock_version is refused and changes nothing", ctx do
      batch = plan(ctx)
      hop = version_line(ctx.a10, "hop_brew_day")

      assert {:error, {:stale, id}} =
               BatchCopy.change_line(batch, hop.id, %{"amount_text" => "9"},
                 of: "version",
                 lock_version: lock(batch) - 1
               )

      assert id == batch.id
      refute BatchCopy.copied?(batch.id, ctx.a10.id)
    end

    test "turn scope: that turn only; Need counts each turn's own amount", ctx do
      batch = plan(ctx)
      hop = version_line(ctx.a10, "hop_brew_day")

      {:ok, _} =
        BatchCopy.change_line(batch, hop.id, %{"amount_text" => "3"},
          of: "version",
          scope: :turn,
          turn: 1
        )

      assert amount_of(BatchCopy.lines_for_turn(reload(batch), 1), "hop_brew_day")
             |> Enum.map(&Decimal.to_string/1) == ["3"]

      assert amount_of(BatchCopy.lines_for_turn(reload(batch), 2), "hop_brew_day")
             |> Enum.map(&Decimal.to_string/1) == ["2"]

      assert Decimal.eq?(hop_total(batch), 5)
      [line] = copy_line(batch, "hop_brew_day")
      assert Decimal.eq?(line.amount, 2)
    end

    test "remaining scope: this turn and later unstarted turns on the same version", ctx do
      batch = plan(ctx, %{"turns" => "3"})
      hop = version_line(ctx.a10, "hop_brew_day")
      # Turn 3 brews 1.1: not one of this line's turns.
      {:ok, _} = BrewTurns.set_recipe(reload(batch), 3, ctx.a11.id, ctx.user)

      {:ok, _} =
        BatchCopy.change_line(batch, hop.id, %{"amount_text" => "4"},
          of: "version",
          scope: :remaining,
          turn: 1
        )

      [line] = copy_line(batch, "hop_brew_day")

      assert Repo.all(
               from(o in BatchTurnOverride,
                 where: o.batch_recipe_line_id == ^line.id,
                 order_by: o.turn_number,
                 select: o.turn_number
               )
             ) == [1, 2]

      # 4 + 4 on 1.0's copy, 3 on 1.1's lines.
      assert Decimal.eq?(hop_total(batch), 11)
    end

    test "a turn scope on a turn that brews another version is refused", ctx do
      batch = plan(ctx)
      {:ok, _} = BrewTurns.set_recipe(reload(batch), 2, ctx.b10.id, ctx.user)
      hop = version_line(ctx.a10, "hop_brew_day")

      assert {:error, {:invalid, %{base: [sentence]}}} =
               BatchCopy.change_line(batch, hop.id, %{"amount_text" => "4"},
                 of: "version",
                 scope: :turn,
                 turn: 2
               )

      assert sentence =~ "Turn 2 brews another recipe"
    end

    test "skip: kept and marked, at 0 for Need", ctx do
      batch = plan(ctx)
      hop = version_line(ctx.a10, "hop_brew_day")
      {:ok, _} = BatchCopy.skip_line(batch, hop.id, of: "version")
      read = BatchCopy.lines_for_turn(reload(batch), 1)
      assert [%{skipped: true}] = Enum.filter(read.lines, &(&1.section == "hop_brew_day"))
      refute Enum.any?(need_entries(batch), &(&1.section == "hop_brew_day"))

      # Back in.
      [line] = copy_line(batch, "hop_brew_day")
      {:ok, _} = BatchCopy.change_line(batch, line.id, %{"skipped" => false})
      assert Decimal.eq?(hop_total(batch), 4)
    end

    test "split: two lines from one, both in Need; replace: another variety", ctx do
      batch = plan(ctx)
      grain = version_line(ctx.a10, "grist")
      hop = version_line(ctx.a10, "hop_brew_day")

      {:ok, _} =
        BatchCopy.split_line(
          batch,
          grain.id,
          %{"amount_text" => "20", "product_id" => ctx.other_grain.id},
          of: "version"
        )

      [first, second] = copy_line(batch, "grist")
      assert {Decimal.to_string(first.amount), first.product_id} == {"35", ctx.c.product.id}
      assert {Decimal.to_string(second.amount), second.product_id} == {"20", ctx.other_grain.id}
      assert second.source_line_id == grain.id

      [h] = copy_line(batch, "hop_brew_day")

      {:ok, _} =
        BatchCopy.replace_line(batch, h.id, %{
          "ingredient_id" => ctx.mosaic.id,
          "form" => "T90 Pellet"
        })

      [h] = copy_line(batch, "hop_brew_day")
      assert h.ingredient_id == ctx.mosaic.id
      assert h.source_line_id == hop.id

      items = need_entries(batch) |> Enum.map(& &1.item) |> Enum.uniq() |> Enum.sort()

      assert items ==
               Enum.sort([
                 {:product, ctx.c.product.id},
                 {:product, ctx.other_grain.id},
                 {:hop, ctx.mosaic.id, "T90 Pellet"}
               ])

      # Split amounts out of range are refused.
      assert {:error, {:invalid, %{base: [s]}}} =
               BatchCopy.split_line(batch, first.id, %{"amount_text" => "35"})

      assert s =~ "less than the line's 35 lb"
    end

    test "packaged batches and split parts refuse a change", ctx do
      batch = plan(ctx)
      hop = version_line(ctx.a10, "hop_brew_day")

      reload(batch)
      |> Ecto.Changeset.change(status: "completed", batch_number: "D66-1")
      |> Repo.update!()

      assert {:error,
              {:invalid, %{base: ["This batch is packaged, so its recipe can't change."]}}} =
               BatchCopy.change_line(batch, hop.id, %{"amount_text" => "3"}, of: "version")
    end
  end

  describe "a recipe per turn (§4.1a)" do
    test "set, clear, refused for a draft and once the turn is finished; Need per turn; Mixed recipes",
         ctx do
      batch = plan(ctx)
      before = lock(batch)
      {:ok, turn} = BrewTurns.set_recipe(reload(batch), 2, ctx.a11.id, ctx.user, before)
      assert turn.recipe_version_id == ctx.a11.id
      assert lock(batch) == before + 1

      # Turn 1 on 1.0 (2 lb), turn 2 on 1.1 (3 lb).
      assert Decimal.eq?(hop_total(batch), 5)
      body = BatchRecipeController.body(reload(batch), false)
      assert body.batch.mixed
      assert Enum.map(body.turns, & &1.label) == ["[TEST] Recipe A 1.0", "[TEST] Recipe A 1.1"]

      # Stale.
      assert {:error, {:conflict, _}} =
               BrewTurns.set_recipe(reload(batch), 2, nil, ctx.user, before)

      {:ok, d} = Recipes.new_draft(ctx.a10.id, %{}, ctx.user)

      assert {:error, {:invalid, %{base: [draft_sentence]}}} =
               BrewTurns.set_recipe(reload(batch), 2, d.id, ctx.user)

      assert draft_sentence =~ "is a draft"

      {:ok, cleared} = BrewTurns.set_recipe(reload(batch), 2, nil, ctx.user)
      assert cleared.recipe_version_id == nil

      Repo.update_all(from(t in BrewTurn, where: t.batch_id == ^batch.id and t.turn_number == 1),
        set: [status: "finished"]
      )

      assert {:error, {:invalid, %{base: [fixed]}}} =
               BrewTurns.set_recipe(reload(batch), 1, ctx.a11.id, ctx.user)

      assert fixed == "Turn 1 has started brewing, so its recipe can't change."
    end

    test "a turn on another recipe gets its own copy when its line is changed", ctx do
      batch = plan(ctx)
      {:ok, _} = BrewTurns.set_recipe(reload(batch), 2, ctx.b10.id, ctx.user)
      b_grain = version_line(ctx.b10, "grist")

      {:ok, _} =
        BatchCopy.change_line(batch, b_grain.id, %{"amount_text" => "65"},
          of: "version",
          scope: :turn,
          turn: 2
        )

      assert BatchCopy.copied?(batch.id, ctx.b10.id)
      refute BatchCopy.copied?(batch.id, ctx.a10.id)

      assert amount_of(BatchCopy.lines_for_turn(reload(batch), 2), "grist")
             |> Enum.map(&Decimal.to_string/1) == ["65"]
    end
  end

  describe "the drift guard (plan Risks)" do
    test "Need lists, for each turn, the lines lines_for_turn/2 gives", ctx do
      batch = plan(ctx, %{"turns" => "3"})
      hop = version_line(ctx.a10, "hop_brew_day")
      grain = version_line(ctx.a10, "grist")

      {:ok, _} =
        BatchCopy.change_line(batch, hop.id, %{"amount_text" => "2.5"}, of: "version")

      [h] = copy_line(batch, "hop_brew_day")

      {:ok, _} =
        BatchCopy.change_line(batch, h.id, %{"amount_text" => "1"}, scope: :turn, turn: 2)

      {:ok, _} = BrewTurns.set_recipe(reload(batch), 3, ctx.b10.id, ctx.user)

      [g] = copy_line(batch, "grist")
      {:ok, _} = BatchCopy.skip_line(batch, g.id, scope: :turn, turn: 1)
      _ = grain

      # Per turn: {section, amount} from the one reader, without skipped lines and yeast.
      reader =
        for n <- 1..3 do
          BatchCopy.lines_for_turn(reload(batch), n).lines
          |> Enum.reject(&(&1.skipped or &1.section == "yeast"))
          |> Enum.map(&{&1.section, Decimal.normalize(&1.amount)})
          |> Enum.sort()
        end

      # Need's entries are per (set, day) × the turns they name; spread them back.
      from_need =
        batch
        |> need_entries()
        |> Enum.flat_map(fn e ->
          per = Decimal.div(e.amount, length(e.turn_numbers))
          for n <- e.turn_numbers, do: {n, {e.section, Decimal.normalize(per)}}
        end)
        |> Enum.group_by(&elem(&1, 0), &elem(&1, 1))

      assert for(n <- 1..3, do: Enum.sort(Map.get(from_need, n, []))) == reader

      # The batch body's turns name the versions the reader used.
      body = BatchRecipeController.body(reload(batch), false)

      assert Enum.map(body.turns, & &1.version_id) ==
               for(n <- 1..3, do: BatchCopy.lines_for_turn(reload(batch), n).version_id)
    end
  end

  describe "Publish → Move batches (decision 4, §4.1a)" do
    test "lists a following batch; not one with its own copy, nor one whose turns all have their own pick",
         ctx do
      follows = plan(ctx)
      own = plan(ctx)
      picked = plan(ctx)

      {:ok, _} =
        BatchCopy.change_line(own, version_line(ctx.a10, "grist").id, %{"amount_text" => "50"},
          of: "version"
        )

      for n <- [1, 2],
          do: {:ok, _} = BrewTurns.set_recipe(reload(picked), n, ctx.a10.id, ctx.user)

      # Publish 1.2 from 1.1.
      {:ok, d} = Recipes.new_draft(ctx.a11.id, %{}, ctx.user)
      {:ok, a12} = Recipes.publish(d.id, "minor", ctx.user)
      ids = a12 |> BatchRecipe.move_candidates() |> Enum.map(& &1.batch_id)
      assert follows.id in ids
      refute own.id in ids
      refute picked.id in ids

      # Moving: the batch's version only; a turn's own pick stays.
      {:ok, _} = BrewTurns.set_recipe(reload(follows), 2, ctx.a11.id, ctx.user)
      assert {:ok, [_]} = BatchRecipe.move_batches(a12.id, [follows.id], ctx.user)
      assert reload(follows).recipe_version_id == a12.id

      assert Repo.get_by!(BrewTurn, batch_id: follows.id, turn_number: 2).recipe_version_id ==
               ctx.a11.id

      assert {:error, {:invalid, %{base: [s]}}} =
               BatchRecipe.move_batches(a12.id, [own.id], ctx.user)

      assert s =~ "on its own recipe"
    end
  end

  describe "the batch's recipe changed on the dialog (§4.1, L16)" do
    test "asks first when the batch has its own copy; replacing drops the copy; turns with a pick keep it",
         ctx do
      batch = plan(ctx)

      {:ok, _} =
        BatchCopy.change_line(batch, version_line(ctx.a10, "grist").id, %{"amount_text" => "50"},
          of: "version"
        )

      {:ok, _} = BrewTurns.set_recipe(reload(batch), 2, ctx.a11.id, ctx.user)

      assert {:error, :replace_own_recipe} =
               Batches.update(reload(batch), %{"recipe_version_id" => ctx.b10.id})

      assert reload(batch).recipe_version_id == ctx.a10.id

      {:ok, _} =
        Batches.update(reload(batch), %{"recipe_version_id" => ctx.b10.id, "replace_copy" => true})

      assert reload(batch).recipe_version_id == ctx.b10.id
      refute BatchCopy.copied?(batch.id, ctx.a10.id)
      assert BatchCopy.turn_version(reload(batch), 1) == ctx.b10.id
      assert BatchCopy.turn_version(reload(batch), 2) == ctx.a11.id
    end

    test "a batch without a copy changes without asking", ctx do
      batch = plan(ctx)
      assert {:ok, _} = Batches.update(reload(batch), %{"recipe_version_id" => ctx.b10.id})
    end
  end

  describe "Make a draft recipe from this batch (§4.2, L14)" do
    test "the turn's lines (its own values, skipped left out), on the turn's recipe, not scaled",
         ctx do
      batch = plan(ctx)
      hop = version_line(ctx.a10, "hop_brew_day")
      grain = version_line(ctx.a10, "grist")

      {:ok, _} =
        BatchCopy.change_line(batch, hop.id, %{"amount_text" => "2.5"},
          of: "version",
          scope: :turn,
          turn: 2
        )

      [g] = copy_line(batch, "grist")
      {:ok, _} = BatchCopy.skip_line(batch, g.id, scope: :turn, turn: 1)
      _ = grain

      {:ok, draft} = BatchCopy.make_draft(reload(batch), 2, ctx.user)
      draft = Repo.preload(draft, :lines)
      assert draft.status == "draft"
      assert draft.recipe_id == ctx.a10.recipe_id
      assert draft.name =~ "turn 2"

      assert Enum.sort(
               Enum.map(
                 draft.lines,
                 &{&1.section, Decimal.to_string(Decimal.normalize(&1.amount))}
               )
             ) ==
               [{"grist", "55"}, {"hop_brew_day", "2.5"}]

      # Turn 1 skips the grain.
      {:ok, d1} = BatchCopy.make_draft(reload(batch), 1, ctx.user)
      assert Enum.map(Repo.preload(d1, :lines).lines, & &1.section) == ["hop_brew_day"]

      # D72 7095: no scaling. A 3.5 bbl knockout on a 7 bbl recipe keeps the amounts.
      # Stop 5: the turn's knockout volume reading (the old column is gone).
      t2 = Repo.get_by!(BrewTurn, batch_id: batch.id, turn_number: 2)

      Repo.insert!(%RockcutApi.Production.BrewTurnReading{
        brew_turn_id: t2.id,
        key: "knockout_volume",
        value: Decimal.new("3.5"),
        unit: "bbl",
        entered_at: DateTime.utc_now(:second)
      })

      {:ok, d2} = BatchCopy.make_draft(reload(batch), 2, ctx.user, name: "Scaled")

      unscaled =
        Repo.preload(d2, :lines).lines |> Map.new(&{&1.section, Decimal.normalize(&1.amount)})

      assert Decimal.eq?(unscaled["grist"], 55)
      assert Decimal.eq?(unscaled["hop_brew_day"], "2.5")
      assert Repo.get!(Version, d2.id).name == "Scaled"
    end
  end
end
