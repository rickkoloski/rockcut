defmodule RockcutApi.Fermentation.D69QaFix2Test do
  @moduledoc """
  D69 QA fix 2 (local QA recheck 1, GAP 19): a split takes the batch's
  + Add addition lines onto its parts at their shares, as the recipe lines;
  a checked one stays on the parent's record; Undo split sums the parts'
  added lines back onto the parent (a line added on a part included).

  Made-up `[TEST]` recipes and stock.
  """
  use RockcutApi.DataCase, async: false

  import RockcutApi.PersonaFixtures, only: [personas: 1]
  import RockcutApi.ProductionFixtures
  import Ecto.Query, only: [from: 2]

  alias RockcutApi.{IngredientFixtures, RecipeFixtures, Recipes, Repo, Tasks}
  alias RockcutApi.Brewing.Batch
  alias RockcutApi.Fermentation.{Added, AddedLine, Checks}
  alias RockcutApi.Production.{BrewDay, Splits, Steps, Undo}

  setup do
    p = personas(~w(owner brewer1))
    c = IngredientFixtures.grain_catalog!()
    h = IngredientFixtures.hop_catalog!(c)
    d = IngredientFixtures.d65_catalog!()
    IngredientFixtures.stocked_lot!(c.product, ~D[2026-01-05], "2000", "G-1")
    IngredientFixtures.hop_lot!(h.hop_product, ~D[2026-01-05], "40", "12.0", "CT-24-01")
    dextrose = IngredientFixtures.none_product!(d.dextrose, "Powder", "lb")
    amylo = IngredientFixtures.none_product!(d.whirlfloc, "Liquid", "mL")
    IngredientFixtures.stocked_lot!(dextrose, ~D[2026-01-05], "50", "DX-1")
    molasses = IngredientFixtures.none_product!(d.molasses, "Liquid", "lb")
    IngredientFixtures.stocked_lot!(molasses, ~D[2026-01-05], "50", "MO-1")
    IngredientFixtures.stocked_lot!(amylo, ~D[2026-01-05], "500", "AM-1")

    brand = brand!("[TEST] QA fix 2 split")

    draft =
      RecipeFixtures.version!(RecipeFixtures.recipe!(brand, %{name: "[TEST] QA fix 2 split"}))

    RecipeFixtures.line!(draft, %{
      section: "grist",
      product_id: c.product.id,
      amount: 300,
      unit: "lb",
      use: "mash"
    })

    RecipeFixtures.line!(draft, %{
      section: "hop_dry",
      ingredient_id: h.citra.id,
      form: "T90 Pellet",
      amount: 2,
      unit: "lb",
      day: 7
    })

    {:ok, v} = Recipes.publish(draft.id, "minor", p["owner"])

    batch =
      plan!(brand, ale_template!("Ale #{System.unique_integer([:positive])}"), Tasks.today(), %{
        "recipe_version_id" => v.id,
        "turns" => "1",
        "volume_bbl" => "7"
      })

    {:ok, _} = BrewDay.start_turn(reload(batch), 1, %{}, p["brewer1"])

    for {key, value, unit} <- [{"og", "1.059", "sg"}, {"knockout_volume", "7", nil}] do
      attrs = %{"key" => key, "value" => value}
      attrs = if unit, do: Map.put(attrs, "unit", unit), else: attrs
      {:ok, _} = BrewDay.set_reading(reload(batch), 1, attrs, p["brewer1"])
    end

    {:ok, _} = BrewDay.finish_turn(reload(batch), 1, %{}, p["brewer1"])
    {:ok, _} = Steps.complete(hd(BrewDay.brew_steps(batch.id)).id, %{}, p["brewer1"])

    %{
      user: p["brewer1"],
      batch: reload(batch),
      h: h,
      dextrose: dextrose,
      molasses: molasses,
      amylo: amylo
    }
  end

  defp d(x), do: Decimal.new(to_string(x))

  defp add!(batch, attrs, user) do
    {:ok, r} = Added.add(Repo.get!(Batch, batch.id), attrs, user)
    r.key
  end

  defp hop9(ctx),
    do: %{
      "day" => 9,
      "section" => "hop_dry",
      "ingredient_id" => ctx.h.citra.id,
      "form" => "T90 Pellet",
      "amount_text" => "9"
    }

  defp aid(ctx, amount, day \\ 9),
    do: %{
      "day" => day,
      "section" => "process_aid",
      "product_id" => ctx.amylo.id,
      "amount_text" => amount
    }

  defp split!(batch, ctx) do
    fv = tank!("[TEST] FV split #{System.unique_integer([:positive])}")

    {:ok, {%{part_ids: ids}, _token}} =
      Undo.track(ctx.user, %{batches: [batch.id]}, fn ->
        Splits.split(Repo.get!(Batch, batch.id), %{
          "due_on" => Date.to_iso8601(Date.add(Tasks.today(), 5)),
          "parts" => [
            %{"stays" => true, "volume_bbl" => "3.5"},
            %{"tank_id" => fv.id, "volume_bbl" => "3.5"}
          ]
        })
      end)

    Enum.map(ids, &Repo.get!(Batch, &1))
  end

  defp amount(batch, key) do
    case Enum.find(Checks.lines(Repo.get!(Batch, batch.id)), &(&1.key == key)) do
      nil -> nil
      l -> l.amount
    end
  end

  defp need(batch, item) do
    need = RockcutApi.Planning.need(today: Tasks.today())

    for x <- need.entries, x.batch_id == batch.id, x.item == item, x.counted, reduce: d(0) do
      acc -> Decimal.add(acc, x.amount)
    end
  end

  defp added(batch),
    do:
      Repo.all(from(a in AddedLine, where: a.batch_id == ^batch.id, order_by: a.id))
      |> Enum.map(&{&1.kind, &1.recipe_day, Decimal.normalize(&1.amount)})

  test "a split puts the added lines on the parts by share; their need and lines follow", ctx do
    hop_key = add!(ctx.batch, hop9(ctx), ctx.user)
    aid_key = add!(ctx.batch, aid(ctx, "50"), ctx.user)

    [p1, p2] = split!(ctx.batch, ctx)

    for part <- [p1, p2] do
      assert Decimal.eq?(amount(part, hop_key), d("4.5"))
      assert Decimal.eq?(amount(part, aid_key), d(25))
      # The recipe's day 7 hop (1 lb each) and the added day 9 hop (4.5 lb each).
      assert Decimal.eq?(need(part, {:hop, ctx.h.citra.id, "T90 Pellet"}), d("5.5"))
      assert Decimal.eq?(need(part, {:product, ctx.amylo.id}), d(25))
    end

    # The parent has no lines and no need of its own while split (its parts carry them).
    assert Checks.lines(Repo.get!(Batch, ctx.batch.id)) == []
    assert Decimal.eq?(need(ctx.batch, {:product, ctx.amylo.id}), d(0))
  end

  test "Undo split: the parent's lines as they were, plus a line added on a part", ctx do
    hop_key = add!(ctx.batch, hop9(ctx), ctx.user)
    aid_key = add!(ctx.batch, aid(ctx, "50"), ctx.user)
    before = added(ctx.batch)

    [p1, _p2] = split!(ctx.batch, ctx)
    # On part 1: Coriander-like: a process aid on another day, and 10 mL more of the same aid.
    other_key = add!(p1, aid(ctx, "4", 11), ctx.user)
    add!(p1, aid(ctx, "10"), ctx.user)
    assert Decimal.eq?(amount(p1, aid_key), d(35))

    assert {:ok, _} = Splits.undo_split(Repo.get!(Batch, ctx.batch.id))
    parent = Repo.get!(Batch, ctx.batch.id)

    assert Decimal.eq?(amount(parent, hop_key), d(9))
    assert Decimal.eq?(amount(parent, aid_key), d(60))
    assert Decimal.eq?(amount(parent, other_key), d(4))
    assert Decimal.eq?(need(parent, {:product, ctx.amylo.id}), d(64))

    # Split and undone again with nothing changed: exactly as before.
    [_, _] = split!(parent, ctx)
    assert {:ok, _} = Splits.undo_split(Repo.get!(Batch, ctx.batch.id))
    assert length(added(parent)) == length(before) + 1
    assert {"dry_hop", _, hop} = Enum.find(added(parent), &(elem(&1, 0) == "dry_hop"))
    assert Decimal.eq?(hop, d(9))
  end

  test "a checked added line stays on the parent's record; its parts get none of it", ctx do
    aid_key = add!(ctx.batch, aid(ctx, "50", 3), ctx.user)
    hop_key = add!(ctx.batch, hop9(ctx), ctx.user)
    {:ok, _} = Checks.check(ctx.batch, %{"lines" => [%{"key" => aid_key}]}, ctx.user)

    [p1, p2] = split!(ctx.batch, ctx)

    for part <- [p1, p2] do
      assert amount(part, aid_key) == nil
      assert Decimal.eq?(amount(part, hop_key), d("4.5"))
    end

    assert {:ok, _} = Splits.undo_split(Repo.get!(Batch, ctx.batch.id))
    parent = Repo.get!(Batch, ctx.batch.id)
    assert [%{check: %{}} = l] = Enum.filter(Checks.lines(parent), &(&1.key == aid_key))
    assert Decimal.eq?(l.amount, d(50))
    assert Decimal.eq?(amount(parent, hop_key), d(9))
  end

  test "Undo split with a part's addition checked: refused (it drew stock), nothing lost", ctx do
    hop_key = add!(ctx.batch, hop9(ctx), ctx.user)
    [p1, _] = split!(ctx.batch, ctx)
    {:ok, _} = Checks.check(p1, %{"lines" => [%{"key" => hop_key}]}, ctx.user)

    assert {:error, {:batch_has_stock, _}} = Splits.undo_split(Repo.get!(Batch, ctx.batch.id))
    assert Repo.get(Batch, p1.id)
  end

  test "the Gantt's Undo of a split puts the added lines back as they were", ctx do
    add!(ctx.batch, aid(ctx, "50"), ctx.user)
    before = added(ctx.batch)
    fv = tank!("[TEST] FV token")

    {:ok, {%{part_ids: [p1, _]}, token}} =
      Undo.track(ctx.user, %{batches: [ctx.batch.id]}, fn ->
        Splits.split(Repo.get!(Batch, ctx.batch.id), %{
          "due_on" => Date.to_iso8601(Date.add(Tasks.today(), 5)),
          "parts" => [
            %{"stays" => true, "volume_bbl" => "3.5"},
            %{"tank_id" => fv.id, "volume_bbl" => "3.5"}
          ]
        })
      end)

    assert [_] = added(Repo.get!(Batch, p1))
    assert {:ok, _} = Undo.undo(ctx.user, token)
    assert added(ctx.batch) == before
    assert Repo.get(Batch, p1) == nil
  end

  test "a recipe line checked on the parent before the split: the parts have none of it", ctx do
    [hop] = Checks.lines(ctx.batch)
    {:ok, _} = Checks.check(ctx.batch, %{"lines" => [%{"key" => hop.key}]}, ctx.user)

    for part <- split!(ctx.batch, ctx) do
      assert amount(part, hop.key) == nil
      assert Decimal.eq?(need(part, {:hop, ctx.h.citra.id, "T90 Pellet"}), d(0))
    end
  end

  describe "minor: the eOG Log line and ABV" do
    test "one group Check of two fermentables: one eOG line naming both", ctx do
      sugar = fn product, amount ->
        %{
          "day" => 3,
          "section" => "sugar",
          "product_id" => product.id,
          "amount_text" => amount
        }
      end

      # DEV fix 3 (gap 1): a sugar with no extract set doesn't move the eOG; these have one.
      for {product, pct} <- [{ctx.dextrose, "91.3"}, {ctx.molasses, "82"}] do
        Repo.insert!(%RockcutApi.Ingredients.ProductFeatureValue{
          product_id: product.id,
          feature_type_id: IngredientFixtures.feature_type!("extract_fgdb").id,
          value: Decimal.new(pct)
        })
      end

      a = add!(ctx.batch, sugar.(ctx.dextrose, "20"), ctx.user)
      b = add!(ctx.batch, sugar.(ctx.molasses, "20"), ctx.user)

      {:ok, _} =
        Checks.check(
          ctx.batch,
          %{"lines" => [%{"key" => a}, %{"key" => b}], "client_id" => "two-sugars"},
          ctx.user
        )

      log = RockcutApi.Fermentation.Screen.build(Repo.get!(Batch, ctx.batch.id)).log
      assert [eog] = Enum.filter(log, &(&1.kind == "eog_changed"))
      assert eog.text =~ ~r/^eOG \d+\.\d → \d+\.\d °P · /
      assert eog.text =~ "Dextrose (Corn Sugar) day "
      assert eog.text =~ ", Black Strap Molasses day "
    end

    test "the Log's FG line says ABV with one decimal" do
      text =
        RockcutApi.Production.TurnSentences.text("fg_set", %{
          "fg_plato" => 3.0,
          "abv" => "6"
        })

      assert text =~ "· 6.0 % ABV"
    end
  end
end
