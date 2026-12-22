defmodule RockcutApi.Production.D72PitchWeightTest do
  @moduledoc """
  D72 Stop 0, task 7093 (D66 DEV QA GAP 6; spec decision 22, §7.2): one
  weight to pitch. `Ledger.pitch_for_planned/2` answers each of the four
  states; the Pitch form's brink weight, the turn screen's Pitch target row
  and the Brew Log's pitch row come from it, so they agree; none of them
  uses the recipe's nominal count (`Calc`'s `slurry_lb`).

  Made-up `[TEST]` strains, brinks and recipes only.
  """
  use RockcutApiWeb.ConnCase, async: false

  import RockcutApi.PersonaFixtures, except: [reload: 1]
  import RockcutApi.ProductionFixtures

  alias RockcutApi.{IngredientFixtures, RecipeFixtures, Recipes, Repo, Tasks}
  alias RockcutApi.Brewing.BrewTurn
  alias RockcutApi.Production.{BrewDay, TurnBrewLog}
  alias RockcutApi.Recipes.{Calc, CalcInput, Ledger}
  alias RockcutApi.Yeast.{Counts, Harvests}

  describe "Ledger.pitch_for_planned/2 (pure)" do
    # QA's numbers: 31,464 billion cells at YB4's 1,500 M/mL → 49 lb.
    @need %{needed: 31_464.0, pitched: 0.0, left: 31_464.0, volume_bbl: 14.9}

    test "a brink with a count: the weight, rounded to 0.5 lb" do
      brink = %{brink: "YB4", count: Decimal.new(1500), counted_on: ~D[2026-12-12], density: 8.8}

      assert {:weight, 49.0, %{brink: "YB4", counted_on: ~D[2026-12-12]} = info} =
               Ledger.pitch_for_planned(@need, brink)

      assert Decimal.equal?(info.count, 1500)
      assert Ledger.pitch_text({:weight, 49.0, info}) == "49.0 lb"
      # The same cells at the nominal 1,000 M/mL would be 73 lb: the count matters.
      assert {:weight, 73.0, _} = Ledger.pitch_for_planned(@need, %{brink | count: 1000})
      # Nothing left to pitch.
      assert {:weight, nil, _} = Ledger.pitch_for_planned(%{@need | left: 0.0}, brink)
    end

    test "a brink with no count: Count needed" do
      assert :count_needed =
               Ledger.pitch_for_planned(@need, %{brink: "YB2", count: nil, density: 8.8})

      assert Ledger.pitch_text(:count_needed) == "Count needed"
    end

    test "a lot: the count from the product's pitch size" do
      lot = %{lot: "Y-3", product: "[TEST] WLP001", pitch_bbl: Decimal.new(7), unit: "pitchables"}
      assert {:units, 3, info} = Ledger.pitch_for_planned(@need, lot)
      assert Ledger.pitch_text({:units, 3, info}) == "3 pitchables"
      assert {:units, nil, _} = Ledger.pitch_for_planned(@need, %{lot | pitch_bbl: nil})
    end

    test "none: Selection needed" do
      assert :selection_needed = Ledger.pitch_for_planned(@need, nil)
      assert Ledger.pitch_text(:selection_needed) == "Selection needed"
    end
  end

  describe "the Pitch form, the turn screen's target and the Brew Log agree" do
    setup do
      p = personas(~w(owner brewer1))
      c = IngredientFixtures.grain_catalog!()
      y = IngredientFixtures.yeast_catalog!()
      us05 = IngredientFixtures.yeast_product!(y.chico, y.fermentis, "[TEST] US-05")
      IngredientFixtures.stocked_lot!(c.product, ~D[2026-01-05], "2000", "G-1")
      brand = brand!("[TEST] Pitch weight brand")
      recipe = RecipeFixtures.recipe!(brand, %{name: "[TEST] Pitch weight"})
      draft = RecipeFixtures.version!(recipe)

      RecipeFixtures.line!(draft, %{
        section: "grist",
        product_id: c.product.id,
        amount: 315,
        amount_text: "315",
        unit: "lb",
        use: "mash"
      })

      RecipeFixtures.line!(draft, %{
        section: "yeast",
        product_id: us05.id,
        use: "pitch",
        pitch_rate: Decimal.new("1.5")
      })

      {:ok, v} = Recipes.publish(draft.id, "minor", p["owner"])

      batch =
        plan!(brand, ale_template!(), Tasks.today(), %{
          "recipe_version_id" => v.id,
          "turns" => "2",
          "volume_bbl" => "14"
        })

      %{user: p["brewer1"], us05: us05, v: v, batch: batch, today: Tasks.today()}
    end

    defp brink!(ctx, name, count) do
      brink = IngredientFixtures.brink!(name)
      source = IngredientFixtures.batch!("T#{System.unique_integer([:positive])}", "completed")

      {:ok, _} =
        Harvests.harvest(
          %{
            "brink_id" => brink.id,
            "lb" => "200",
            "occurred_on" => Date.to_iso8601(Date.add(ctx.today, -6)),
            "batch_id" => source.id,
            "product_ids" => [ctx.us05.id],
            "generation" => 2
          },
          ctx.user
        )

      if count do
        {:ok, _} =
          Counts.create(
            %{
              "brink_id" => brink.id,
              "counted_on" => Date.to_iso8601(Date.add(ctx.today, -2)),
              "viable_millions_per_ml" => "#{count}",
              "viability_pct" => "95"
            },
            ctx.user
          )
      end

      brink
    end

    defp turn(batch, n), do: Repo.get_by!(BrewTurn, batch_id: batch.id, turn_number: n)

    defp screen(ctx) do
      base = "/api/production/batches/#{ctx.batch.id}/turns/1"
      call(ctx.user, :get, base) |> json_response(200) |> Map.fetch!("data")
    end

    defp target_row(screen), do: Enum.find(screen["rows"], &(&1["key"] == "pitch"))["target"]

    defp sheet_row(ctx) do
      %{sheet: sheet} = TurnBrewLog.build(reload(ctx.batch), turn(ctx.batch, 1))
      Enum.find(sheet.steps, &(&1[:keys] == ["pitch"])).target
    end

    test "before a pitch: Selection needed on the target and the sheet; the form's brink weight",
         ctx do
      yb4 = brink!(ctx, "[TEST] YB4", 1500)
      {:ok, {_turn, _}} = BrewDay.start_turn(reload(ctx.batch), 1, %{}, ctx.user)

      s = screen(ctx)
      assert target_row(s) == "Selection needed"
      assert sheet_row(ctx) == "Selection needed"

      assert s["yeast"]["planned"] == %{
               "state" => "selection_needed",
               "text" => "Selection needed"
             }

      # The form's weight for YB4: cells left ÷ 1,500 M/mL × 8.8 lb/gal.
      form_lb = Enum.find(s["yeast"]["brinks"], &(&1["id"] == yb4.id))["lb"]
      left = s["yeast"]["need"]["left"]
      assert form_lb == Ledger.slurry_lb(left, 1500, 8.8)

      # Never the recipe's nominal count.
      nominal = ctx.v.id |> Recipes.get_version() |> CalcInput.build() |> Calc.calculate()
      refute target_row(s) == "#{Float.round(nominal.yeast.slurry_lb, 1)} lb"
    end

    test "pitched from YB4 at the form's weight: the target row and the Brew Log say the same",
         ctx do
      yb4 = brink!(ctx, "[TEST] YB4", 1500)
      {:ok, {_turn, _}} = BrewDay.start_turn(reload(ctx.batch), 1, %{}, ctx.user)
      form_lb = Enum.find(screen(ctx)["yeast"]["brinks"], &(&1["id"] == yb4.id))["lb"]
      assert form_lb > 0

      {:ok, _} =
        BrewDay.pitch(
          reload(ctx.batch),
          1,
          %{source: "brink", brink_id: yb4.id, product_id: ctx.us05.id, lb: "#{form_lb}"},
          ctx.user
        )

      s = screen(ctx)
      text = :erlang.float_to_binary(form_lb * 1.0, decimals: 1) <> " lb"
      assert target_row(s) == text
      assert sheet_row(ctx) == text

      assert %{"state" => "weight", "lb" => ^form_lb, "brink" => "[TEST] YB4", "text" => ^text} =
               s["yeast"]["planned"]
    end

    test "pitched from a brink with no count by the pitch day: Count needed", ctx do
      yb2 = brink!(ctx, "[TEST] YB2", nil)
      {:ok, {_turn, _}} = BrewDay.start_turn(reload(ctx.batch), 1, %{}, ctx.user)

      {:ok, _} =
        BrewDay.pitch(
          reload(ctx.batch),
          1,
          %{source: "brink", brink_id: yb2.id, product_id: ctx.us05.id, lb: "20"},
          ctx.user
        )

      assert target_row(screen(ctx)) == "Count needed"
      assert sheet_row(ctx) == "Count needed"
    end
  end
end
