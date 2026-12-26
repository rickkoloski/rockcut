defmodule RockcutApi.Fermentation.D69QaFix3Test do
  @moduledoc """
  D69 QA fix 3 (local QA recheck 2, `stepwise_results/d69_local_qa_recheck2_report.md`):

    * GAP 24: a split parent keeps what it checked before the split, recipe
      lines and + Add additions: its batch page's Recipe table lists them
      (Used, Added), and its Fermentation screen shows them read-only (no ⋮;
      the parts check now).

  Made-up `[TEST]` recipes and stock.
  """
  use RockcutApi.DataCase, async: false

  import RockcutApi.PersonaFixtures, only: [personas: 1]
  import RockcutApi.ProductionFixtures

  alias RockcutApi.{IngredientFixtures, RecipeFixtures, Recipes, Repo, Tasks}
  alias RockcutApi.Brewing.Batch
  alias RockcutApi.Fermentation.{Added, Checks, Screen}
  alias RockcutApi.Production.{BatchPage, BrewDay, Splits, Steps, Undo}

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

    brand = brand!("[TEST] QA fix 3 split")

    draft =
      RecipeFixtures.version!(RecipeFixtures.recipe!(brand, %{name: "[TEST] QA fix 3 split"}))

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

  defp aid(ctx, amount, day),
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

  defp row(page, key), do: Enum.find(page.recipe, &(&1.key == key))

  describe "GAP 24: a split parent keeps what it checked before the split" do
    test "the batch page's Recipe table: a checked + Add addition as an unsplit batch has it, and a checked recipe line's Used",
         ctx do
      [hop] = Checks.lines(ctx.batch)
      aid_key = add!(ctx.batch, aid(ctx, "50", 3), ctx.user)

      {:ok, _} =
        Checks.check(
          ctx.batch,
          %{"lines" => [%{"key" => aid_key}, %{"key" => hop.key}]},
          ctx.user
        )

      unsplit = BatchPage.build(Repo.get!(Batch, ctx.batch.id))
      aid_unsplit = row(unsplit, "ferm:#{aid_key}")
      assert aid_unsplit.added and Decimal.eq?(aid_unsplit.used, d(50))
      hop_unsplit = Enum.find(unsplit.recipe, &(&1.section == "hop_dry"))
      assert Decimal.eq?(hop_unsplit.used, d(2))

      [_p1, _p2] = split!(ctx.batch, ctx)
      page = BatchPage.build(Repo.get!(Batch, ctx.batch.id))

      aid_row = row(page, "ferm:#{aid_key}")
      assert aid_row, "the parent's page lost the checked aid"
      assert aid_row.added and Decimal.eq?(aid_row.used, d(50))
      assert Decimal.eq?(aid_row.planned, d(50))

      hop_row = Enum.find(page.recipe, &(&1.section == "hop_dry"))
      assert hop_row.used && Decimal.eq?(hop_row.used, d(2))
    end

    test "the parent's Fermentation screen: its checked lines, read-only, on their day", ctx do
      aid_key = add!(ctx.batch, aid(ctx, "50", 3), ctx.user)
      {:ok, _} = Checks.check(ctx.batch, %{"lines" => [%{"key" => aid_key}]}, ctx.user)
      [_, _] = split!(ctx.batch, ctx)

      screen = Screen.build(Repo.get!(Batch, ctx.batch.id))
      assert [line] = Enum.filter(screen.lines, &(&1.key == aid_key))
      assert line.check != nil and line.read_only and line.recipe_day == 3
      # Nothing else of the parent's shows: the parts hold the rest.
      assert Enum.all?(screen.lines, & &1.read_only)
    end

    test "an unsplit batch and a part: parent_checked is empty", ctx do
      assert Checks.parent_checked(ctx.batch) == []
      [p1, _] = split!(ctx.batch, ctx)
      assert Checks.parent_checked(p1) == []
    end
  end
end
