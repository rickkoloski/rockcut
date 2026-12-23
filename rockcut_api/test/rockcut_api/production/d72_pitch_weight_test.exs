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

  require Ecto.Query

  import RockcutApi.PersonaFixtures, except: [reload: 1]
  import RockcutApi.ProductionFixtures

  alias RockcutApi.{AccountsFixtures, IngredientFixtures, RecipeFixtures, Recipes, Repo}
  alias RockcutApi.{StaffCodes, Tasks}
  alias RockcutApi.Brewing.BrewTurn
  alias RockcutApi.Production.{BrewDay, PlannedPitch, TurnBrewLog}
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
    setup :recipe_batch

    test "before a pitch: Selection needed on the target and the sheet; the form's brink weight",
         ctx do
      yb4 = brink!(ctx, "[TEST] YB4", 1500)
      {:ok, {_turn, _}} = BrewDay.start_turn(reload(ctx.batch), 1, %{}, ctx.user)

      s = screen(ctx)
      assert target_row(s) == "Selection needed"
      assert sheet_row(ctx) == "Selection needed"

      assert %{"state" => "selection_needed", "text" => "Selection needed"} =
               s["yeast"]["planned"]

      # The form's weight for YB4: cells left ÷ 1,500 M/mL × 8.8 lb/gal.
      form_lb = Enum.find(s["yeast"]["brinks"], &(&1["id"] == yb4.id))["lb"]
      left = s["yeast"]["need"]["left"]
      assert form_lb == Ledger.slurry_lb(left, 1500, 8.8)

      # Never the recipe's nominal count.
      nominal = ctx.v.id |> Recipes.get_version() |> CalcInput.build() |> Calc.calculate()
      refute target_row(s) == "#{Float.round(nominal.yeast.slurry_lb, 1)} lb"
    end

    test "pitched from YB4 with none planned (lead decision 2): the target, the sheet and Post Boil follow what was pitched",
         ctx do
      yb4 = brink!(ctx, "[TEST] YB4", 1500)
      {:ok, {_turn, _}} = BrewDay.start_turn(reload(ctx.batch), 1, %{}, ctx.user)
      before = screen(ctx)
      assert target_row(before) == "Selection needed"
      form_lb = Enum.find(before["yeast"]["brinks"], &(&1["id"] == yb4.id))["lb"]
      assert form_lb > 0
      half = form_lb / 2

      {:ok, _} =
        BrewDay.pitch(
          reload(ctx.batch),
          1,
          %{source: "brink", brink_id: yb4.id, product_id: ctx.us05.id, lb: "#{half}"},
          ctx.user
        )

      s = screen(ctx)
      # The same weight function on the pitched source: the whole need at YB4's count.
      whole = Ledger.slurry_lb(before["yeast"]["need"]["needed"], 1500, 8.8)
      want = :erlang.float_to_binary(whole * 1.0, decimals: 1) <> " lb"
      assert target_row(s) == want
      # Stop 6b gap 16: the sheet names what was pitched and where from.
      assert sheet_row(ctx) == "#{want} from [TEST] YB4"
      assert sheet_label(ctx) == "Pitch #{PlannedPitch.sheet_name(ctx.us05)}"
      assert %{"state" => "weight", "brink" => "[TEST] YB4"} = s["yeast"]["planned"]
      # Post Boil: what was pitched and what's still needed, at YB4's count.
      left = Ledger.slurry_lb(s["yeast"]["need"]["left"], 1500, 8.8)

      assert s["yeast"]["pitched_text"] ==
               "Pitched #{fmt_lb(half)} lb from [TEST] YB4 · " <>
                 :erlang.float_to_binary(left * 1.0, decimals: 1) <> " lb more needed"
    end

    # D72 Stop 6a gap 8: QA saw "9095 billion" beside grouped numbers.
    test "cells still needed with no weight to give are grouped (\"31,464 billion\")", ctx do
      {:ok, {_turn, _}} = BrewDay.start_turn(reload(ctx.batch), 1, %{}, ctx.user)

      {:ok, _} =
        BrewDay.pitch(
          reload(ctx.batch),
          1,
          %{source: "none", product_id: ctx.us05.id, lb: "2"},
          ctx.user
        )

      s = screen(ctx)
      left = s["yeast"]["need"]["left"]
      assert left >= 1000
      assert s["yeast"]["pitched_text"] =~ ~r/ · \d{1,3}(,\d{3})+ billion cells more needed$/
    end
  end

  describe "D72 Stop 4: the planned source (§7.1, §7.2)" do
    setup :recipe_batch

    setup ctx do
      device = AccountsFixtures.device_fixture(%{home: "brewery", name: "Brewhouse"})
      token = AccountsFixtures.device_token_fixture(device, "Brewhouse Tab")
      {:ok, _} = StaffCodes.set(ctx.p["brewer1"], "1111", ctx.p["breweryMgr"])
      {:ok, _} = StaffCodes.set(ctx.p["brewer2"], "2222", ctx.p["breweryMgr"])
      Map.merge(ctx, %{device: device, token: token})
    end

    defp plan_source(ctx, key) do
      call(ctx.user, :patch, "/api/production/batches/#{ctx.batch.id}", %{
        planned_pitch_source: key
      })
    end

    defp page_source(ctx) do
      call(ctx.user, :get, "/api/production/batches/#{ctx.batch.id}/page")
      |> json_response(200)
      |> get_in(["data", "batch", "planned_pitch_source"])
    end

    test "a brink with a count: the weight, the same on the target, Post Boil, the Brew Log, the batch page and the Pitch form",
         ctx do
      yb4 = brink!(ctx, "[TEST] YB4", 1500)
      plan_source(ctx, "brink:#{yb4.id}") |> json_response(200)

      # Before Start: the batch page and the turn screen.
      page = page_source(ctx)
      assert page["state"] == "weight"
      lb = page["lb"]
      text = :erlang.float_to_binary(lb * 1.0, decimals: 1) <> " lb"
      assert page["text"] == text
      counted = Date.add(ctx.today, -2)

      assert page["detail"] ==
               "#{text} from [TEST] YB4 · 1,500 M/mL counted #{counted.month}/#{counted.day}"

      assert page["key"] == "brink:#{yb4.id}" and page["empty"] == false

      {:ok, {_turn, _}} = BrewDay.start_turn(reload(ctx.batch), 1, %{}, ctx.user)
      s = screen(ctx)
      assert target_row(s) == text
      # Stop 6b gap 16: the sheet names the brink's strain and the brink, as the turn does.
      assert sheet_row(ctx) == "#{text} from [TEST] YB4"
      assert sheet_label(ctx) == "Pitch #{PlannedPitch.sheet_name(ctx.us05)}"
      assert s["yeast"]["planned_source"]["detail"] == page["detail"]
      # The Pitch form opens with it chosen and this weight filled in.
      assert Enum.find(s["yeast"]["brinks"], &(&1["id"] == yb4.id))["lb"] == lb
      assert s["yeast"]["planned_source"]["kind"] == "brink"

      # History.
      texts =
        call(ctx.user, :get, "/api/production/batches/#{ctx.batch.id}/history")
        |> json_response(200)
        |> Map.fetch!("data")
        |> Enum.map(& &1["text"])

      assert "#{ctx.user.name} changed the planned pitch source: none → [TEST] YB4" in texts
    end

    test "a brink with no count: Count needed everywhere", ctx do
      yb2 = brink!(ctx, "[TEST] YB2", nil)
      plan_source(ctx, "brink:#{yb2.id}") |> json_response(200)
      page = page_source(ctx)
      assert page["state"] == "count_needed"

      assert page["detail"] ==
               "Count needed: [TEST] YB2 has no cell count. Count it to see the weight to pitch."

      {:ok, {_turn, _}} = BrewDay.start_turn(reload(ctx.batch), 1, %{}, ctx.user)
      assert target_row(screen(ctx)) == "Count needed"
      assert sheet_row(ctx) == "Count needed"
    end

    test "a bricks lot (no pitch size, lead decision 1): Pitch size needed, and where one is set",
         ctx do
      product =
        IngredientFixtures.yeast_product!(
          ctx.y.california,
          ctx.y.white_labs,
          "[TEST] Bricks",
          "Dry"
        )

      lot = IngredientFixtures.stocked_lot!(product, ~D[2026-12-01], "3", "Y-B1")
      plan_source(ctx, "lot:#{lot.id}") |> json_response(200)
      page = page_source(ctx)
      assert page["state"] == "units"
      assert page["text"] == "Pitch size needed"

      assert page["detail"] =~
               ~r/^Pitch size needed: .*Y-B1.* has no pitch size\. A pitch size is set on a Liquid yeast product \(Ingredients → Yeast Strains\); bricks have none\.$/
    end

    test "a pitchables lot: the count from its pitch size", ctx do
      lot = pitchables_lot!(ctx, "7")
      plan_source(ctx, "lot:#{lot.id}") |> json_response(200)
      page = page_source(ctx)
      assert page["state"] == "units"
      n = page["quantity"]
      assert is_integer(n) and n >= 1
      assert page["text"] == "#{n} pitchables"
      assert page["detail"] == "#{n} pitchables from [TEST] WLP001 lot Y-7"

      {:ok, {_turn, _}} = BrewDay.start_turn(reload(ctx.batch), 1, %{}, ctx.user)
      assert target_row(screen(ctx)) == "#{n} pitchables"
      # Stop 6b gap 16: a lot of another strain than the recipe's (US-05): the sheet names the lot's strain.
      assert sheet_row(ctx) == "#{n} pitchables from [TEST] WLP001 lot Y-7"
      assert sheet_label(ctx) == "Pitch #{PlannedPitch.sheet_name(Repo.preload(lot, :product).product)}"
      assert sheet_label(ctx) =~ "[TEST] WLP001"
      refute sheet_label(ctx) =~ "US-05"
    end

    test "none: Selection needed, with the cells", ctx do
      page = page_source(ctx)
      assert page["state"] == "selection_needed" and page["kind"] == nil

      assert page["detail"] =~
               ~r/^Selection needed: Needs [\d,]+ billion cells\. Pick a brink or a lab lot\.$/
    end

    test "refusals: both at once, a lot that isn't yeast, a brink that isn't there", ctx do
      yb4 = brink!(ctx, "[TEST] YB4", 1500)
      lot = pitchables_lot!(ctx, "7")

      both =
        call(ctx.user, :patch, "/api/production/batches/#{ctx.batch.id}", %{
          planned_yeast_brink_id: yb4.id,
          planned_yeast_lot_id: lot.id
        })

      assert inspect(json_response(both, 422)) =~
               "Pick a brink or a lot as the planned pitch source, not both."

      grain = IngredientFixtures.stocked_lot!(ctx.grain, ~D[2026-01-05], "10", "G-9")

      assert inspect(json_response(plan_source(ctx, "lot:#{grain.id}"), 422)) =~
               "Pick a yeast lot (bricks or pitchables) as the planned pitch source."

      assert json_response(plan_source(ctx, "brink:999999"), 422)["errors"] != nil
      assert reload(ctx.batch).planned_yeast_brink_id == nil
    end

    test "a dumped brink stays named and says it's empty", ctx do
      yb4 = brink!(ctx, "[TEST] YB4", 1500)
      plan_source(ctx, "brink:#{yb4.id}") |> json_response(200)

      RockcutApi.Repo.update_all(
        Ecto.Query.from(h in RockcutApi.Yeast.Harvest, where: h.brink_id == ^yb4.id),
        set: [status: "dumped"]
      )

      page = page_source(ctx)
      assert page["name"] == "[TEST] YB4" and page["empty"] == true
    end

    test "the picker: the recipe's strain first, the rest under Other strains", ctx do
      yb4 = brink!(ctx, "[TEST] YB4", 1500)
      lot = pitchables_lot!(ctx, "7")

      body =
        call(ctx.user, :get, "/api/production/batches/#{ctx.batch.id}/pitch_sources")
        |> json_response(200)

      counted = Date.add(ctx.today, -2)
      [first | _] = body["data"]["options"]["matching"]
      assert first["key"] == "brink:#{yb4.id}"
      assert first["label"] == "[TEST] YB4 · 1,500 M/mL counted #{counted.month}/#{counted.day}"
      others = body["data"]["options"]["others"]
      other = Enum.find(others, &(&1["key"] == "lot:#{lot.id}"))
      assert other["label"] == "[TEST] WLP001 lot Y-7 · 4 pitchables left"
      assert body["data"]["options"]["strain"] == "[TEST] US-05"
    end

    test "changed on the turn screen: the device with Staff 1's code, logged on the turn",
         ctx do
      yb4 = brink!(ctx, "[TEST] YB4", 1500)
      lot = pitchables_lot!(ctx, "7")
      plan_source(ctx, "brink:#{yb4.id}") |> json_response(200)
      path = "/api/production/batches/#{ctx.batch.id}/turns/1/planned_pitch_source"

      # No code: refused.
      assert %{"error" => "staff_code_required"} =
               call_device(ctx.token, :put, path, %{planned_pitch_source: "lot:#{lot.id}"})
               |> json_response(422)

      body =
        call_device(ctx.token, :put, path, %{
          planned_pitch_source: "lot:#{lot.id}",
          staff_code: "1111"
        })
        |> json_response(200)

      assert body["recorded_as"] == ctx.p["brewer1"].name
      assert body["data"]["yeast"]["planned_source"]["key"] == "lot:#{lot.id}"
      assert reload(ctx.batch).planned_yeast_lot_id == lot.id

      [event | _] = body["data"]["history"]

      assert event["text"] ==
               "#{ctx.p["brewer1"].name} changed the planned pitch source: [TEST] YB4 → [TEST] WLP001 lot Y-7"

      assert event["device"] == "Brewhouse"

      # The batch page's Log says the same.
      log =
        call(ctx.user, :get, "/api/production/batches/#{ctx.batch.id}/page")
        |> json_response(200)
        |> get_in(["data", "log"])

      assert Enum.any?(log, &(&1["text"] == event["text"]))

      # The batch dialogs refuse it from a device (turn screen only).
      assert call_device(ctx.token, :patch, "/api/production/batches/#{ctx.batch.id}", %{
               planned_pitch_source: "brink:#{yb4.id}",
               staff_code: "1111"
             }).status == 403

      # Someone outside the Brewery can't.
      assert call(ctx.p["bartender1"], :put, path, %{planned_pitch_source: ""}).status == 403
    end

    test "Edit Batch sets it too", ctx do
      yb4 = brink!(ctx, "[TEST] YB4", 1500)

      call(ctx.user, :patch, "/api/batches/#{ctx.batch.id}", %{
        planned_pitch_source: "brink:#{yb4.id}"
      })
      |> json_response(200)

      assert reload(ctx.batch).planned_yeast_brink_id == yb4.id

      shown =
        call(ctx.user, :get, "/api/batches/#{ctx.batch.id}")
        |> json_response(200)
        |> get_in(["data", "planned_pitch_source", "name"])

      assert shown == "[TEST] YB4"
    end
  end

  defp recipe_batch(_ctx) do
    p = personas(~w(owner breweryMgr brewer1 brewer2 bartender1))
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

    %{
      p: p,
      user: p["brewer1"],
      us05: us05,
      y: y,
      grain: c.product,
      v: v,
      batch: batch,
      today: Tasks.today()
    }
  end

  # A Liquid [TEST] WLP001 (pitch size 7 bbl) lot Y-<n> with 4 pitchables.
  defp pitchables_lot!(ctx, n) do
    product =
      IngredientFixtures.yeast_product!(
        ctx.y.california,
        ctx.y.white_labs,
        "[TEST] WLP001",
        "Liquid"
      )

    lot = IngredientFixtures.stocked_lot!(product, ~D[2026-12-01], "4", "Y-#{n}")
    IngredientFixtures.lot_features!(lot, %{"pitch_bbl" => "7"})
    lot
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

  defp fmt_lb(x),
    do: "#{x}" |> Decimal.new() |> Decimal.normalize() |> Decimal.to_string(:normal)

  defp target_row(screen), do: Enum.find(screen["rows"], &(&1["key"] == "pitch"))["target"]

  defp sheet_row(ctx), do: sheet_pitch(ctx).target
  defp sheet_label(ctx), do: sheet_pitch(ctx).label

  defp sheet_pitch(ctx) do
    %{sheet: sheet} = TurnBrewLog.build(reload(ctx.batch), turn(ctx.batch, 1))
    Enum.find(sheet.steps, &(&1[:keys] == ["pitch"]))
  end
end
