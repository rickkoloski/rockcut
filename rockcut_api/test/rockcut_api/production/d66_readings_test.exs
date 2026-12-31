defmodule RockcutApi.Production.D66ReadingsTest do
  @moduledoc """
  D66 Stop 3 (spec §5.4–5.7, §8, §15 "Brewing a turn"; decisions 8, 12,
  18–21; L2, L8, L9, L11–L13, L18): readings, the gravity ledger, IBU per
  lot, the hop swap, the sugar calculator, the bittering default's draft
  and Add line on a recipe-less turn.

  Made-up `[TEST]` recipes and stock.
  """
  use RockcutApiWeb.ConnCase, async: false

  import Ecto.Query
  import RockcutApi.PersonaFixtures, except: [reload: 1]
  import RockcutApi.ProductionFixtures

  alias RockcutApi.{AccountsFixtures, IngredientFixtures, RecipeFixtures, Recipes, Repo}
  alias RockcutApi.{StaffCodes, Tasks}
  alias RockcutApi.Brewing.{BrewTurn, Ingredient, IngredientCategory}
  alias RockcutApi.Ingredients.Movement
  alias RockcutApi.Production.{BrewDay, BrewTurnReading, TurnCalc, TurnEvent}
  alias RockcutApi.Recipes.{BrewLog, Calc, HopSwap, Ledger, Line, Version}
  alias RockcutApi.Scheduling.Recurrence

  @fixtures Path.expand("../../fixtures/d66", __DIR__)

  setup do
    p = personas(~w(owner breweryMgr brewer1 brewer2))
    c = IngredientFixtures.grain_catalog!()
    h = IngredientFixtures.hop_catalog!(c)
    g1 = IngredientFixtures.stocked_lot!(c.product, ~D[2026-01-05], "400", "G-1")
    g2 = IngredientFixtures.stocked_lot!(c.product, ~D[2026-02-05], "1000", "G-2")
    h1 = IngredientFixtures.hop_lot!(h.hop_product, ~D[2026-01-05], "1.4", "12.0", "H-12")
    h2 = IngredientFixtures.hop_lot!(h.hop_product, ~D[2026-02-05], "20", "14.0", "H-14")
    s = sugars!()

    brand = brand!("[TEST] Readings brand")

    brand =
      brand
      |> Ecto.Changeset.change(
        target_ibu: Decimal.new(30),
        attenuation_typical_pct: Decimal.new(75)
      )
      |> Repo.update!()

    recipe = RecipeFixtures.recipe!(brand, %{name: "[TEST] Readings A"})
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
      section: "hop_brew_day",
      ingredient_id: h.citra.id,
      form: "T90 Pellet",
      amount: 2,
      amount_text: "2",
      unit: "lb",
      use: "boil",
      minutes: 60,
      bittering: true
    })

    RecipeFixtures.line!(draft, %{
      section: "hop_brew_day",
      ingredient_id: h.citra.id,
      form: "T90 Pellet",
      amount: 1,
      amount_text: "1",
      unit: "lb",
      use: "whirlpool",
      minutes: 20
    })

    {:ok, v} = Recipes.publish(draft.id, "minor", p["owner"])
    mgr = p["breweryMgr"]
    {:ok, _} = StaffCodes.set(p["brewer1"], "1111", mgr)
    {:ok, _} = StaffCodes.set(p["brewer2"], "2222", mgr)

    %{
      p: p,
      user: p["brewer1"],
      c: c,
      h: h,
      g1: g1,
      g2: g2,
      h1: h1,
      h2: h2,
      s: s,
      brand: brand,
      v: v,
      template: ale_template!()
    }
  end

  # Sugars: dextrose (91.3 %), DME (96 %), and honey with no extract value.
  defp sugars! do
    cat = Repo.insert!(%IngredientCategory{name: "Sugars and Extracts", key: "sugars"})
    maker = IngredientFixtures.party!("[TEST] Sugar Co", ~w(manufacturer))
    dextrose = Repo.insert!(%Ingredient{name: "[TEST] Dextrose", category_id: cat.id})
    dme = Repo.insert!(%Ingredient{name: "[TEST] DME", category_id: cat.id})
    honey = Repo.insert!(%Ingredient{name: "[TEST] Honey", category_id: cat.id})
    dex_p = IngredientFixtures.product!(dextrose, maker, extract_fgdb: "91.3")
    dme_p = IngredientFixtures.product!(dme, maker, extract_fgdb: "96")
    honey_p = IngredientFixtures.product!(honey, maker)
    lot = IngredientFixtures.stocked_lot!(dex_p, ~D[2026-01-05], "500", "D-1")
    %{dextrose: dex_p, dme: dme_p, honey: honey_p, dextrose_lot: lot}
  end

  defp plan(ctx, extra \\ %{}) do
    plan!(
      ctx.brand,
      ctx.template,
      Tasks.today(),
      Map.merge(%{"recipe_version_id" => ctx.v.id, "turns" => "2", "volume_bbl" => "14"}, extra)
    )
  end

  defp start!(batch, n, user) do
    {:ok, {turn, _}} = BrewDay.start_turn(batch, n, %{}, user)
    turn
  end

  defp turn(batch, n), do: Repo.get_by!(BrewTurn, batch_id: batch.id, turn_number: n)

  defp lines(batch, n) do
    {_read, lines, _salts} = BrewDay.turn_lines(reload(batch), turn(batch, n))
    lines
  end

  defp line(batch, n, fun), do: Enum.find(lines(batch, n), fun)

  defp calc(batch, n, opts \\ []) do
    b = reload(batch)
    t = turn(batch, n)
    {_read, lines, _} = BrewDay.turn_lines(b, t)

    TurnCalc.build(
      b,
      t,
      lines,
      TurnCalc.readings(t.id),
      Keyword.put_new(opts, :others, TurnCalc.turn_summaries(b, t))
    )
  end

  defp set!(batch, n, attrs, user) do
    {:ok, r} = BrewDay.set_reading(reload(batch), n, attrs, user)
    r
  end

  defp d(v), do: Decimal.new(v)

  describe "the reading keys (one list in BrewLog, L11)" do
    test "the sheet's keys, D66's extra keys and the kettle fill rows; nothing else" do
      for key <-
            ~w(mash_in strike_temp strike_ph rest_1 rest_1_temp rest_2_ph vorlauf lauter_start
               first_gravity first_ph lauter_end max_temp last_gravity kettle_temp boil
               preboil_volume preboil_gravity preboil_ph flame_out kettle_volume
               flame_out_gravity post_boil_ph hop_stand hop_stand_temp whirlpool whirl_rest
               knockout_start og knockout_ph knockout_end knockout_volume heatx_temp ferm_temp
               set_temp fill_3_grant_ph fill_9_kettle_gravity),
          do: assert({:ok, _} = BrewLog.reading_spec(key), key)

      assert {:ok, %{kind: :gravity, unit: "sg"}} = BrewLog.reading_spec("og")
      assert {:ok, %{kind: :time}} = BrewLog.reading_spec("rest_3")
      assert {:ok, %{kind: :ph}} = BrewLog.reading_spec("fill_4_grant_ph")

      for key <- ~w(fill_2_grant_ph rest_0 rest_21 fill_4_mash_ph actual_og notes),
          do: assert(BrewLog.reading_spec(key) == :error, key)

      assert BrewLog.kettle_fill_bbls(8.3) == [3, 4, 5, 6, 7, 8, 9]
    end

    test "the screen's rows carry the sheet's targets, in Brew Log order", ctx do
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      rows = calc(batch, 1).rows
      keys = Enum.map(rows, & &1.key)
      assert Enum.take(keys, 3) == ["mash_in", "strike_temp", "strike_ph"]

      for {a, b} <- [
            {"lauter_end", "preboil_gravity"},
            {"preboil_gravity", "flame_out_gravity"},
            {"flame_out_gravity", "og"},
            {"og", "knockout_volume"}
          ],
          do: assert(Enum.find_index(keys, &(&1 == a)) < Enum.find_index(keys, &(&1 == b)))

      og = Enum.find(rows, &(&1.key == "og"))
      assert og.section == "knockout" and og.target =~ "°P" and is_float(og.target_sg)
      assert Enum.find(rows, &(&1.key == "fill_3_kettle_gravity")).section == "kettle_fill"
      assert Enum.find(rows, &(&1.key == "first_ph")).label == "First pH"
      assert Enum.find(rows, &(&1.key == "knockout_ph")).label == "Knockout pH"
    end
  end

  describe "readings (§5.4, L2, L18)" do
    # D66 local QA gap 4: 14.22 and 14.23 °P both stored 1.0578 (SG to 4
    # places) and came back 14.2 / 14.3; SG to 6 places brings back what was typed.
    test "°P typed to two decimals comes back the same after a save and a reread", ctx do
      batch = plan(ctx)
      t = start!(batch, 1, ctx.user)

      stored =
        for typed <- ~w(14.21 14.22 14.23 14.24 14.25 1.05 -13.5 43.9) do
          key = "og"
          existing = Repo.get_by(BrewTurnReading, brew_turn_id: t.id, key: key)
          lock = existing && existing.lock_version
          set!(batch, 1, %{key: key, value: typed, unit: "plato", lock_version: lock}, ctx.user)
          sg = Repo.get_by!(BrewTurnReading, brew_turn_id: t.id, key: key).value
          back = sg |> Decimal.to_float() |> Calc.plato() |> Float.round(2)
          assert back == String.to_float(typed), "#{typed} °P came back #{back} (SG #{sg})"
          sg
        end

      assert length(Enum.uniq_by(stored, &Decimal.to_string/1)) == length(stored)
    end

    test "set as SG or °P, change (History keeps the old value), clear", ctx do
      batch = plan(ctx)
      t = start!(batch, 1, ctx.user)

      r = set!(batch, 1, %{key: "og", value: "1.0590"}, ctx.user)
      assert Decimal.eq?(r.reading.value, d("1.059")) and r.reading.unit == "sg"

      # 4987: °P accepted, stored as SG by the one cubic.
      r2 =
        set!(
          batch,
          1,
          %{key: "og", value: "14.5", unit: "plato", lock_version: r.reading.lock_version},
          ctx.user
        )

      assert_in_delta Decimal.to_float(r2.reading.value), Calc.sg(14.5), 0.00006
      assert r2.reading.lock_version == 2

      # Matt: in °P every number is °P, so 1.0 °P is typed and stored as its SG.
      low =
        set!(
          batch,
          1,
          %{key: "preboil_gravity", value: "1.0", unit: "plato"},
          ctx.user
        )

      assert_in_delta Decimal.to_float(low.reading.value), Calc.sg(1.0), 0.00006

      # Matt: up to two decimals in °P (14.25 and 1.05 are °P, never SG).
      for {key, p} <- [{"flame_out_gravity", 14.25}, {"first_gravity", 1.05}] do
        r = set!(batch, 1, %{key: key, value: to_string(p), unit: "plato"}, ctx.user)
        assert_in_delta Decimal.to_float(r.reading.value), Calc.sg(p), 0.00006
      end

      {:ok, _} =
        BrewDay.clear_reading(
          reload(batch),
          1,
          "og",
          %{lock_version: r2.reading.lock_version},
          ctx.user
        )

      refute Repo.get_by(BrewTurnReading, brew_turn_id: t.id, key: "og")

      events =
        Repo.all(
          from(e in TurnEvent,
            where:
              e.brew_turn_id == ^t.id and e.kind in ["reading", "reading_cleared"] and
                fragment("json_extract(?, '$.key')", e.payload) == "og",
            order_by: e.id
          )
        )

      assert [first, second, cleared] = events
      assert first.payload["old"] == nil and first.payload["new"] == "1.059"
      assert second.payload["old"] == "1.059"
      assert cleared.kind == "reading_cleared" and cleared.payload["old"] == second.payload["new"]
    end

    test "ranges (Brewing.Ranges), places, and keys that aren't readings", ctx do
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      b = reload(batch)

      for {attrs, words} <- [
            {%{key: "og", value: "1.3"},
             "Enter SG from 0.950 to 1.200. For °P like 14.5, switch to °P."},
            {%{key: "og", value: "14.5"}, "switch to °P"},
            {%{key: "og", value: "60", unit: "plato"}, "Enter °P from −13.5 to 43.9"},
            # Matt: the toggle decides; 1.059 as °P is refused, never read as SG.
            {%{key: "og", value: "1.059", unit: "plato"}, "For an SG like 1.059, switch to SG."},
            {%{key: "og", value: "1.050", unit: "plato"}, "with up to two decimals"},
            {%{key: "og", value: "14.255", unit: "plato"}, "switch to SG"},
            {%{key: "mash_temp", value: "300"}, "temperature from 0 to 250"},
            {%{key: "knockout_ph", value: "5.123"}, "at most 2 decimals"},
            {%{key: "knockout_volume", value: "-1"}, "volume from 0 to 100"},
            {%{key: "og", value: "abc"}, "as a number"},
            {%{key: "actual_og", value: "1.05"}, "isn't a reading"},
            {%{key: "boil", at: "25:00"}, "HH:MM"}
          ] do
        assert {:error, {:invalid, %{base: [msg]}}} = BrewDay.set_reading(b, 1, attrs, ctx.user)
        assert msg =~ words, inspect({attrs, msg})
      end

      refute Repo.exists?(BrewTurnReading)
    end

    test "a time row: Now, or a Denver wall-clock time on the brew date (L2)", ctx do
      batch = plan(ctx)
      t = start!(batch, 1, ctx.user)
      # D73: a time in the future is refused, so one that has come at any hour.
      r = set!(batch, 1, %{key: "mash_in", at: "00:00"}, ctx.user)
      local = DateTime.shift_zone!(r.reading.at, Recurrence.zone())
      assert {local.hour, local.minute} == {0, 0}
      assert DateTime.to_date(local) == t.brew_date
      assert BrewDay.reading_text(r.reading) == "00:00"

      now = set!(batch, 1, %{key: "boil", at: "now"}, ctx.user)
      assert abs(DateTime.diff(now.reading.at, DateTime.utc_now())) < 5
    end

    test "per-reading staleness: someone else's value, or one cleared since", ctx do
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      set!(batch, 1, %{key: "og", value: "1.050"}, ctx.p["brewer2"])

      # The screen had no OG: someone else's is there now.
      assert {:error, {:stale_reading, r}} =
               BrewDay.set_reading(reload(batch), 1, %{key: "og", value: "1.052"}, ctx.user)

      assert r.entered_by.id == ctx.p["brewer2"].id

      # Another reading at the same time is fine (per reading, LEAD 3).
      set!(batch, 1, %{key: "knockout_ph", value: "5.2"}, ctx.user)

      ok = set!(batch, 1, %{key: "og", value: "1.052", lock_version: r.lock_version}, ctx.user)
      assert ok.reading.lock_version == r.lock_version + 1

      assert {:error, {:stale_reading, _}} =
               BrewDay.clear_reading(reload(batch), 1, "og", %{lock_version: 1}, ctx.user)

      {:ok, _} =
        BrewDay.clear_reading(reload(batch), 1, "og", %{lock_version: 2}, ctx.p["brewer2"])

      assert {:error, {:stale_reading, nil}} =
               BrewDay.set_reading(
                 reload(batch),
                 1,
                 %{key: "og", value: "1.053", lock_version: 2},
                 ctx.user
               )
    end

    test "the same client id twice saves once", ctx do
      batch = plan(ctx)
      t = start!(batch, 1, ctx.user)
      attrs = %{key: "preboil_volume", value: "8.3", client_id: Ecto.UUID.generate()}
      first = set!(batch, 1, attrs, ctx.user)
      again = set!(batch, 1, attrs, ctx.user)
      assert again.repeat and again.reading.id == first.reading.id
      assert again.reading.lock_version == 1

      assert Repo.aggregate(
               from(e in TurnEvent, where: e.brew_turn_id == ^t.id and e.kind == "reading"),
               :count
             ) == 1
    end

    test "a turn not started takes no reading", ctx do
      batch = plan(ctx)

      assert {:error, {:invalid, %{base: ["Start turn 1 first."]}}} =
               BrewDay.set_reading(batch, 1, %{key: "og", value: "1.05"}, ctx.user)
    end

    test "Finish lists OG and knockout volume from the readings table", ctx do
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      {:ok, preview} = BrewDay.finish_turn(reload(batch), 1, %{preview: true}, ctx.user)
      assert preview.missing == ["OG", "Knockout volume"]

      set!(batch, 1, %{key: "og", value: "1.050"}, ctx.user)
      set!(batch, 1, %{key: "knockout_volume", value: "6.8"}, ctx.user)
      {:ok, preview} = BrewDay.finish_turn(reload(batch), 1, %{preview: true}, ctx.user)
      assert preview.missing == []
    end

    test "the device enters a reading only with a code, as that person", ctx do
      device = AccountsFixtures.device_fixture(%{home: "brewery", name: "Brewhouse"})
      token = AccountsFixtures.device_token_fixture(device, "Brewhouse Tab")
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      base = "/api/production/batches/#{batch.id}/turns/1"

      assert %{"error" => "staff_code_required"} =
               call_device(token, :post, base <> "/readings", %{key: "og", value: "1.05"})
               |> json_response(422)

      body =
        call_device(token, :post, base <> "/readings", %{
          key: "og",
          value: "14.5",
          unit: "plato",
          staff_code: "2222"
        })
        |> json_response(200)

      assert body["data"]["reading"]["by"]["name"] == ctx.p["brewer2"].name
      assert body["data"]["reading"]["device"] == "Brewhouse"
      assert body["data"]["readings"]["og"]["unit"] == "sg"
      r = Repo.get_by!(BrewTurnReading, key: "og")
      assert r.entered_by_id == ctx.p["brewer2"].id and r.device_id == device.id
    end
  end

  describe "the ledger (decision 21, §5.5, L13)" do
    test "no readings, the plan: the expected OG is the recipe's", ctx do
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      t = calc(batch, 1).targets
      assert_in_delta t.expected_og, t.og, 1.0e-6
      assert_in_delta t.volume_expected, t.volume_target, 1.0e-6
      assert t.og > 0
    end

    test "a measurement overrides the ledger from that point on", ctx do
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      before = calc(batch, 1)

      below = Float.round(before.ledger.preboil.plato - 2, 1)
      set!(batch, 1, %{key: "preboil_gravity", value: to_string(below), unit: "plato"}, ctx.user)
      low = calc(batch, 1)
      assert_in_delta low.ledger.preboil.plato, below, 0.01
      assert low.targets.expected_og < before.targets.expected_og
      assert low.ledger.preboil.measured == ["preboil_gravity"]

      # End of boil wins over pre-boil from there on.
      set!(batch, 1, %{key: "flame_out_gravity", value: "1.070"}, ctx.user)
      high = calc(batch, 1)
      assert high.targets.expected_og > before.targets.expected_og
      assert_in_delta high.ledger.end_of_boil.plato, Calc.plato(1.070), 0.01

      # The OG itself: what was measured.
      set!(batch, 1, %{key: "og", value: "1.055"}, ctx.user)
      assert_in_delta calc(batch, 1).targets.expected_og, Calc.plato(1.055), 1.0e-6

      # A volume keeps the extract and moves the gravity.
      set!(batch, 1, %{key: "knockout_volume", value: "8.0"}, ctx.user)
      vol = calc(batch, 1)
      assert_in_delta vol.ledger.fermenter_volume, 8.0, 1.0e-6
      assert vol.targets.volume_measured
    end

    test "a pre-boil volume alone keeps the grain's extract, so the gravity follows" do
      base = %{
        lines: [%{section: "grist", lb: 300.0, extract_fgdb: 80.0, moisture_pct: 4.0}],
        efficiency_pct: 75,
        kettle_loss_bbl: 0.2,
        water_to_fermenter_bbl: 0,
        volumes: %{preboil: 8.0, end_of_boil: 7.5, shrink: 0.96},
        attenuation_pct: 75,
        readings: %{}
      }

      plain = Ledger.turn(base)
      wet = Ledger.turn(%{base | readings: %{preboil_volume: 9.0}})
      assert_in_delta wet.preboil.extract, plain.preboil.extract, 1.0e-9
      assert wet.preboil.plato < plain.preboil.plato
      # The boil-off is the recipe's: 9.0 − 0.5 at the end of the boil.
      assert_in_delta wet.end_of_boil.volume, 8.5, 1.0e-9
      assert_in_delta plain.fg, plain.og * 0.25, 1.0e-9
      assert plain.abv > 0
    end

    test "the batch blends its turns by extract and volume (L13)" do
      a = %{extract: Ledger.extract_of(12.0, 7.0), volume: 7.0}
      b = %{extract: Ledger.extract_of(14.0, 7.0), volume: 7.0}
      %{og: og, volume: vol} = Ledger.blend([a, b])
      assert vol == 14.0
      assert og > 12.9 and og < 13.1
      assert Ledger.blend([]) == nil
    end

    test "a grain lot with another extract changes the expected OG, never the lb (decision 8)",
         ctx do
      # The expected lot is G-1 (the product's 81.5 %); the brewer draws G-2 at 70 %.
      IngredientFixtures.lot_features!(ctx.g2, extract_fgdb: "70.0")
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      grain = line(batch, 1, &(&1.section == "grist"))
      planned = calc(batch, 1).targets

      {:ok, r} =
        BrewDay.check(
          reload(batch),
          1,
          %{
            line_id: grain.batch_line_id,
            amount: "315",
            lots: [%{lot_id: ctx.g2.id, amount: "315"}]
          },
          ctx.user
        )

      assert Decimal.eq?(r.check.amount, d("315"))
      assert Enum.map(r.check.movements, & &1.lot_id) == [ctx.g2.id]

      after_check = calc(batch, 1).targets
      assert after_check.expected_og < planned.expected_og
      # The target is the recipe's (its expected lot), unchanged.
      assert_in_delta after_check.og, planned.og, 1.0e-9
    end
  end

  describe "IBU per lot (§5.6)" do
    test "a spill's weighted alpha, the turn's total so far, and the batch average", ctx do
      fixture = Jason.decode!(File.read!(Path.join(@fixtures, "weighted_alpha.json")))
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      bitter = line(batch, 1, & &1.bittering)
      before = calc(batch, 1)
      assert before.targets.ibu_turn == 0.0
      assert before.targets.ibu_batch == nil

      {:ok, r} =
        BrewDay.check(reload(batch), 1, %{line_id: bitter.batch_line_id, amount: "2"}, ctx.user)

      # The fixture's lots are this setup's: H-12 (1.4 lb at 12.0) and H-14.
      assert Enum.map(r.check.movements, &Decimal.to_string(Decimal.negate(&1.quantity))) ==
               Enum.map(fixture["check"], & &1["amount"])

      out = calc(batch, 1)
      h = out.hops[bitter.batch_line_id]
      assert_in_delta h.alpha, fixture["weighted_alpha"], 1.0e-9
      assert h.checked

      input = Recipes.CalcInput.build(Recipes.get_version(ctx.v.id))
      c = Calc.calculate(input)
      line_in = Enum.find(input.lines, & &1.bittering)

      want =
        Calc.line_ibu(
          input,
          %{line_in | alpha_pct: 12.6, amount: 2, unit: "lb"},
          c.gravity,
          c.volumes
        )

      assert_in_delta h.ibu, want.modified_tinseth, 1.0e-6
      assert_in_delta out.targets.ibu_turn, h.ibu, 1.0e-9
      assert out.targets.ibu_projected > out.targets.ibu_turn
      assert_in_delta out.targets.ibu_batch, h.ibu, 1.0e-9
    end
  end

  describe "the hop swap (decision 19), every branch" do
    defp hop(id, attrs),
      do:
        Map.merge(
          %{id: id, name: "Hop #{id}", checked: false, bittering: false, lb: 1.0, ibu: 0.0},
          attrs
        )
        |> then(&Map.put_new(&1, :ibu_per_lb, &1.ibu / max(&1.lb, 1.0e-9)))
        |> then(&Map.put_new(&1, :planned_ibu, &1.ibu))

    defp swap(lines, extra \\ %{}),
      do: HopSwap.suggest(Map.merge(%{lines: lines, target: 30, tolerance: 2, turn: 1}, extra))

    test "no target; within the tolerance: nothing to suggest" do
      lines = [hop(1, %{bittering: true, lb: 2.0, ibu: 25.0}), hop(2, %{ibu: 6.0})]
      assert %{status: "no_target", suggestions: []} = swap(lines, %{target: nil})
      assert %{status: "within", suggestions: []} = swap(lines, %{target: 32})
      assert %{status: "within"} = swap(lines, %{target: 29})
    end

    test "before the bittering, over: the bittering at the amount that hits the target" do
      lines = [hop(1, %{bittering: true, lb: 2.0, ibu: 20.0}), hop(2, %{ibu: 16.0})]
      %{status: "over", phase: "before_bittering", suggestions: [s]} = swap(lines)
      assert s.kind == "bittering" and s.line_id == 1
      # 6 IBU over at 10 IBU/lb: 0.6 lb less.
      assert_in_delta s.lb, 1.4, 1.0e-9
    end

    test "before the bittering, over even at 0: bittering 0 and reduce the line that took it over" do
      lines = [
        hop(1, %{bittering: true, lb: 1.0, ibu: 5.0}),
        hop(2, %{lb: 2.0, ibu: 40.0, ibu_per_lb: 20.0, planned_ibu: 30.0}),
        hop(3, %{lb: 1.0, ibu: 10.0})
      ]

      %{status: "over", suggestions: [b, r]} = swap(lines)
      assert b.kind == "bittering" and b.lb == 0.0
      # 55 total, 25 over; bittering gives 5; 20 more from line 2 at 20/lb.
      assert r.kind == "reduce_line" and r.line_id == 2
      assert_in_delta r.lb, 1.0, 1.0e-9
    end

    test "never negative" do
      lines = [
        hop(1, %{bittering: true, lb: 1.0, ibu: 1.0}),
        hop(2, %{lb: 1.0, ibu: 100.0, ibu_per_lb: 50.0, planned_ibu: 10.0})
      ]

      %{suggestions: suggestions} = swap(lines)
      assert Enum.all?(suggestions, &(&1.lb >= 0.0))
      assert Enum.find(suggestions, &(&1.kind == "reduce_line")).lb == 0.0
    end

    test "before the bittering, under: the bittering raised" do
      lines = [hop(1, %{bittering: true, lb: 1.0, ibu: 10.0}), hop(2, %{ibu: 5.0})]
      %{status: "under", suggestions: [s]} = swap(lines)
      assert s.kind == "bittering"
      assert_in_delta s.lb, 2.5, 1.0e-9
    end

    test "after the bittering, over: the current addition (skip, keep, a portion)" do
      lines = [
        hop(1, %{bittering: true, checked: true, lb: 2.0, ibu: 30.0}),
        hop(2, %{checked: true, lb: 0.5, ibu: 3.0}),
        hop(3, %{lb: 2.0, ibu: 8.0}),
        hop(4, %{lb: 1.0, ibu: 2.0})
      ]

      %{status: "over", phase: "after_bittering", suggestions: [s]} = swap(lines)
      assert s.kind == "current_addition" and s.line_id == 3
      # 43 total, 13 over; line 3 gives 8 at 4/lb: all of it can't fix it, so 0.
      assert s.lb == 0.0
      assert Enum.map(s.choices, & &1.kind) == ["skip", "keep"]

      lines =
        List.replace_at(lines, 0, hop(1, %{bittering: true, checked: true, lb: 2.0, ibu: 22.0}))

      %{suggestions: [s]} = swap(lines)
      # 35 total, 5 over: 2.0 − 5/4 = 0.75 lb.
      assert_in_delta s.lb, 0.75, 1.0e-9
      assert Enum.map(s.choices, & &1.kind) == ["skip", "keep", "portion"]
    end

    test "after the bittering, over with every hop in: told, nothing to suggest; under: told" do
      lines = [hop(1, %{bittering: true, checked: true, lb: 2.0, ibu: 40.0})]
      assert %{status: "over", suggestions: []} = swap(lines)
      lines = [hop(1, %{bittering: true, checked: true, lb: 2.0, ibu: 10.0}), hop(2, %{ibu: 2.0})]
      assert %{status: "under", suggestions: []} = swap(lines)
    end

    test "turn 2: aim for the recipe target, or bring the batch average back" do
      lines = [hop(1, %{bittering: true, lb: 2.0, ibu: 20.0}), hop(2, %{ibu: 10.0})]
      batch = %{turns: 1, average: 36.0}

      assert %{status: "within", aim_target: 30.0} =
               swap(lines, %{turn: 2, aim: "recipe", batch: batch})

      # Turn 1 was 36: turn 2 aims for 24 to bring the average back to 30.
      %{status: "over", aim_target: aim, suggestions: [s]} =
        swap(lines, %{turn: 2, aim: "batch_average", batch: batch})

      assert_in_delta aim, 24.0, 1.0e-9
      assert_in_delta s.lb, 1.4, 1.0e-9
      # Turn 1 has nothing to bring back.
      assert %{aim_target: 30.0} = swap(lines, %{aim: "batch_average", batch: batch})
    end

    test "the turn screen offers it from the lots drawn (and the aims on turn 2)", ctx do
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      out = calc(batch, 1)
      assert out.swap.aims == []
      assert out.swap.status in ["within", "over", "under"]
      start!(batch, 2, ctx.user)
      assert calc(batch, 2, aim: "batch_average").swap.aims == ["recipe", "batch_average"]
    end
  end

  describe "the sugar calculator (decision 18, L9)" do
    defp kettle_ledger(og_extract) do
      Ledger.turn(%{
        lines: [%{section: "grist", lb: og_extract, extract_fgdb: 100.0, moisture_pct: 0.0}],
        efficiency_pct: 100,
        kettle_loss_bbl: 0.2,
        water_to_fermenter_bbl: 0,
        volumes: %{preboil: 8.3, end_of_boil: 7.4, shrink: 0.96},
        attenuation_pct: 75,
        readings: %{}
      })
    end

    test "nothing within 0.5 °P; then lb of each sugar, dextrose first, 0.5 lb steps" do
      sugars = [
        %{product_id: 2, name: "[TEST] DME", extract_pct: 96.0},
        %{product_id: 3, name: "[TEST] Honey", extract_pct: nil},
        %{product_id: 1, name: "[TEST] Dextrose", extract_pct: 91.3}
      ]

      l = kettle_ledger(250.0)
      assert Ledger.sugar(l, l.og + 0.5, sugars) == nil
      assert Ledger.sugar(l, nil, sugars) == nil

      offer = Ledger.sugar(l, l.og + 0.7, sugars)
      assert [%{product_id: 1, lb: dex}, %{product_id: 2, lb: dme}] = offer.options
      assert Float.round(dex * 2) == dex * 2 and dex > dme

      # Adding that much dextrose to the kettle reaches the target (within half a lb's worth).
      l2 = kettle_ledger(250.0 + dex * 0.913)
      assert_in_delta l2.og, l.og + 0.7, 0.05
    end

    test "§15: pre-boil 13.2 °P at 8.3 bbl → offered; accept → check it off → expected OG up",
         ctx do
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      assert calc(batch, 1).sugar == nil

      set!(batch, 1, %{key: "preboil_volume", value: "8.3"}, ctx.user)
      assert calc(batch, 1).sugar == nil
      # Below the plan: this made-up recipe is weaker than §15's (the Playwright spec uses 13.2).
      set!(batch, 1, %{key: "preboil_gravity", value: "4.0", unit: "plato"}, ctx.user)
      out = calc(batch, 1)
      offer = out.sugar
      assert offer.target - offer.expected > 0.5
      assert [%{name: dex_name, lb: lb} | _] = offer.options
      assert dex_name =~ "Dextrose"
      refute Enum.any?(offer.options, &(&1.name =~ "Honey"))

      {:ok, line} =
        BrewDay.add_line(
          reload(batch),
          1,
          %{
            section: "sugar",
            product_id: ctx.s.dextrose.id,
            amount_text: to_string(lb),
            use: "kettle"
          },
          ctx.user
        )

      assert line.added_on_brew_day and line.brew_turn_number == 1
      after_add = calc(batch, 1)
      assert after_add.targets.expected_og > out.targets.expected_og
      # The recipe's target leaves out lines added on brew day.
      assert_in_delta after_add.targets.og, out.targets.og, 1.0e-9

      {:ok, r} =
        BrewDay.check(reload(batch), 1, %{line_id: line.id, amount: to_string(lb)}, ctx.user)

      assert [m] = r.check.movements
      assert m.lot_id == ctx.s.dextrose_lot.id and m.kind == "used"
      checked = calc(batch, 1)
      assert checked.targets.expected_og >= out.targets.expected_og
      # The OG is in: no more offer.
      set!(batch, 1, %{key: "og", value: "1.040"}, ctx.user)
      assert calc(batch, 1).sugar == nil

      # Turn 2 doesn't list turn 1's added line.
      refute line(batch, 2, &(&1.batch_line_id == line.id))
    end
  end

  # D66 local QA gap 12: a finished turn's targets came from today's lot
  # order (A: 10.8 → 10.6 °P when its lot ran out; D, nothing checked, the
  # same). They now come from the lots recorded: a checked line's drawn lots,
  # an unchecked line's lot as it was at Finish.
  describe "a finished turn's targets don't follow later lot changes (local QA gap 12)" do
    test "finish turn 1 (checked) and turn 2 (nothing checked), empty the lot: the figures stay",
         ctx do
      alias RockcutApi.Ingredients.Movement
      alias RockcutApi.Production.{BatchPage, TurnBrewLog, TurnPitches}
      IngredientFixtures.lot_features!(ctx.g1, extract_fgdb: "80")
      IngredientFixtures.lot_features!(ctx.g2, extract_fgdb: "70")
      batch = plan(ctx)

      start!(batch, 1, ctx.user)

      for l <- lines(batch, 1), BrewDay.brew_day?(l) do
        {:ok, _} =
          BrewDay.check(
            reload(batch),
            1,
            %{line_id: l.id, amount: Decimal.to_string(l.planned)},
            ctx.user
          )
      end

      finish = fn n ->
        t = turn(batch, n)

        {:ok, _} =
          BrewDay.finish_turn(reload(batch), n, %{"lock_version" => t.lock_version}, ctx.user)
      end

      finish.(1)
      # Turn 2: started and finished with nothing checked (QA's D).
      start!(reload(batch), 2, ctx.user)
      finish.(2)

      figures = fn ->
        b = reload(batch)

        turns =
          for n <- [1, 2] do
            t = calc(batch, n).targets
            %{sheet: sheet} = TurnBrewLog.build(b, turn(batch, n))

            {Float.round(t.og, 4), Float.round(t.ibu_turn * 1.0, 4),
             Float.round(t.ibu_projected * 1.0, 4), sheet.header.og}
          end

        page = BatchPage.build(b)
        {turns, page.summary.ibu, Float.round(TurnPitches.need(b).needed, 2)}
      end

      before = figures.()

      # Turn 1 drew all 315 lb from G-1 (80 %); turn 2 expected G-1 too.
      on_hand =
        Repo.one(from(m in Movement, where: m.lot_id == ^ctx.g1.id, select: sum(m.quantity)))

      assert Decimal.gt?(on_hand, 0)

      Repo.insert!(%Movement{
        lot_id: ctx.g1.id,
        location_id: RockcutApi.Ingredients.Locations.default_id_for_lot(ctx.g1.id),
        kind: "used",
        quantity: Decimal.negate(on_hand),
        occurred_on: Tasks.today()
      })

      assert figures.() == before
    end
  end

  # D66 local QA gaps 5 and 15: the accepted sugar makes up a shortfall; the
  # pitch cells, the Brew Log's Target OG and its pitch weight stay on the
  # recipe's target (QA: A 18,599 → 20,316 billion; Brew Log 12.8 °P against
  # the screen's 10.8).
  describe "an accepted brew-day sugar doesn't raise the target (local QA gaps 5, 15)" do
    test "the pitch need, the Brew Log's Target OG and pitch agree with the screen, before and after",
         ctx do
      alias RockcutApi.Production.{TurnBrewLog, TurnPitches}
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      set!(batch, 1, %{key: "preboil_volume", value: "8.3"}, ctx.user)
      set!(batch, 1, %{key: "preboil_gravity", value: "4.0", unit: "plato"}, ctx.user)
      out = calc(batch, 1)
      %{lb: lb} = hd(out.sugar.options)

      seen = fn ->
        b = reload(batch)
        %{sheet: sheet} = TurnBrewLog.build(b, turn(batch, 1))
        pitch = Enum.find(sheet.steps, &(is_map(&1) and &1[:keys] == ["pitch"]))
        {TurnPitches.need(b).needed, sheet.header.og, pitch, calc(batch, 1).targets.og}
      end

      og_target = fn ->
        %{sheet: sheet} = TurnBrewLog.build(reload(batch), turn(batch, 1))
        Enum.find(sheet.steps, &(&1[:keys] == ["og", "knockout_ph"])).target
      end

      {cells, log_og, pitch, screen_og} = seen.()
      assert cells > 0
      assert pitch, "the Brew Log's pitch row"
      assert log_og =~ :erlang.float_to_binary(screen_og * 1.0, decimals: 1)
      target = og_target.()
      assert target =~ :erlang.float_to_binary(screen_og * 1.0, decimals: 1)

      {:ok, _} =
        BrewDay.add_line(
          reload(batch),
          1,
          %{
            section: "sugar",
            product_id: ctx.s.dextrose.id,
            amount_text: to_string(lb),
            use: "kettle"
          },
          ctx.user
        )

      {cells2, log_og2, pitch2, screen_og2} = seen.()
      assert_in_delta screen_og2, screen_og, 1.0e-9

      assert_in_delta cells2,
                      cells,
                      1.0e-6,
                      "pitch cells #{cells} → #{cells2} after accepting the sugar"

      assert pitch2 == pitch, "Brew Log pitch #{inspect(pitch)} → #{inspect(pitch2)}"
      # D72 Stop 6e §1 (Matt, 2026-12-23): the header's Calc OG is the turn as planned, its
      # lines added on brew day included, so it rises; the steps' OG target stays the recipe's.
      assert String.to_float(log_og2) > String.to_float(log_og)
      assert og_target.() == target, "Brew Log OG target #{target} → #{og_target.()}"
      # The Brew Log still lists the sugar.
      %{sheet: sheet} = TurnBrewLog.build(reload(batch), turn(batch, 1))
      assert Enum.any?(sheet.additions, &(&1.item =~ "Dextrose"))
    end
  end

  describe "Add line on a recipe-less turn (L8, LEAD 5)" do
    test "added, checked off and drawn like any other line; shown on its turn", ctx do
      batch = plan!(brand!("[TEST] No recipe readings"), ctx.template, Tasks.today())
      start!(batch, 1, ctx.user)
      out = calc(batch, 1)
      assert out.targets == nil
      assert Enum.any?(out.rows, &(&1.key == "og" and &1.target == nil))

      {:ok, added} =
        BrewDay.add_line(
          reload(batch),
          1,
          %{section: "grist", product_id: ctx.c.product.id, amount_text: "110", use: "mash"},
          ctx.user
        )

      assert added.recipe_version_id == nil and added.added_on_brew_day

      [l] = lines(batch, 1)
      assert l.batch_line_id == added.id and l.added_on_brew_day and l.group == :mash

      {:ok, r} = BrewDay.check(reload(batch), 1, %{line_id: added.id, sacks: "2"}, ctx.user)
      assert Decimal.eq?(r.check.amount, d("110"))
      assert [%Movement{batch_id: bid, kind: "used"}] = r.check.movements
      assert bid == batch.id

      assert {:error, {:invalid, %{base: [msg]}}} =
               BrewDay.remove_added_line(reload(batch), 1, added.id, ctx.user)

      assert msg =~ "Un-check it first"
      {:ok, _} = BrewDay.uncheck(r.check.id, %{}, ctx.user)
      {:ok, _} = BrewDay.remove_added_line(reload(batch), 1, added.id, ctx.user)
      assert lines(batch, 1) == []

      # A reading on a recipe-less turn.
      set!(batch, 1, %{key: "og", value: "1.048"}, ctx.user)
    end

    test "a use after brew day, an unknown section and a missing amount are refused", ctx do
      batch = plan!(brand!("[TEST] No recipe refusals"), ctx.template, Tasks.today())
      start!(batch, 1, ctx.user)
      b = reload(batch)

      assert {:error, {:invalid, %{base: [m1]}}} =
               BrewDay.add_line(
                 b,
                 1,
                 %{
                   section: "sugar",
                   product_id: ctx.s.dextrose.id,
                   amount_text: "5",
                   use: "fermenter"
                 },
                 ctx.user
               )

      assert m1 =~ "after brew day"

      assert {:error, {:invalid, %{base: [m2]}}} =
               BrewDay.add_line(b, 1, %{section: "yeast"}, ctx.user)

      assert m2 =~ "Pick what to add"

      assert {:error, {:invalid, %{base: ["Enter the amount."]}}} =
               BrewDay.add_line(
                 b,
                 1,
                 %{section: "grist", product_id: ctx.c.product.id, use: "mash"},
                 ctx.user
               )

      assert lines(batch, 1) == []
    end

    test "Undo start takes the turn's unchecked added lines with it", ctx do
      batch = plan(ctx)
      start!(batch, 1, ctx.user)

      {:ok, line} =
        BrewDay.add_line(
          reload(batch),
          1,
          %{section: "sugar", product_id: ctx.s.dextrose.id, amount_text: "5", use: "kettle"},
          ctx.user
        )

      {:ok, _} = BrewDay.undo_start(reload(batch), 1, %{}, ctx.user)
      refute Repo.get(RockcutApi.Production.BatchRecipeLine, line.id)
    end
  end

  describe "the bittering default (decision 20)" do
    test "after a hop lot change: offered at those lots' alpha; Yes makes a draft", ctx do
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      assert calc(batch, 1).bittering_default == nil
      whirl = line(batch, 1, &(&1.use == "whirlpool"))

      # The whirlpool hop drawn from H-14 (14 %) instead of the expected H-12.
      {:ok, _} =
        BrewDay.check(
          reload(batch),
          1,
          %{line_id: whirl.batch_line_id, amount: "1", lots: [%{lot_id: ctx.h2.id, amount: "1"}]},
          ctx.user
        )

      offer = calc(batch, 1).bittering_default
      assert offer.version_id == ctx.v.id
      assert offer.suggested_lb != offer.current_lb

      body =
        call(ctx.user, :post, "/api/batches/#{batch.id}/turns/1/bittering_draft", %{
          lb: offer.suggested_lb
        })
        |> json_response(200)

      draft = Repo.get!(Version, body["data"]["version_id"])
      assert draft.status == "draft" and draft.recipe_id == ctx.v.recipe_id
      bitter = Repo.one!(from(l in Line, where: l.version_id == ^draft.id and l.bittering))
      assert_in_delta Decimal.to_float(bitter.amount), offer.suggested_lb, 0.01

      # The published version is unchanged.
      published = Repo.one!(from(l in Line, where: l.version_id == ^ctx.v.id and l.bittering))
      assert Decimal.eq?(published.amount, d(2))
    end

    # D66 local QA gap 8: the lot picked with Change… (the line's own lot)
    # was the turn's expected lot, so its alpha never differed and the
    # question never came. It is compared with the recipe's expected lot now.
    test "after Change… to another hop lot and a check: the question comes", ctx do
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      bitter = line(batch, 1, &(&1.section == "hop_brew_day" and &1.use == "boil"))

      {:ok, _} =
        RockcutApi.Production.BatchCopy.change_line(
          reload(batch),
          bitter.batch_line_id,
          %{"preferred_lot_id" => ctx.h2.id},
          scope: :turn,
          turn: 1,
          actor: ctx.user
        )

      bitter = line(batch, 1, &(&1.batch_line_id == bitter.batch_line_id))
      {:ok, r} = BrewDay.check(reload(batch), 1, %{line_id: bitter.id, amount: "2"}, ctx.user)
      assert Enum.all?(r.check.movements, &(&1.lot_id == ctx.h2.id))

      offer = calc(batch, 1).bittering_default
      assert offer, "no bittering-default question after the lot change"
      assert offer.version_id == ctx.v.id
      # 14 % instead of 12 %: less hop hits the brand IBU.
      assert offer.suggested_lb < offer.current_lb
    end
  end

  describe "°P and SG (§8, 4987): one cubic, one shared table" do
    test "Calc.plato/1 and sg/1 against the table vitest reads too" do
      %{"rows" => rows} = Jason.decode!(File.read!(Path.join(@fixtures, "gravity_table.json")))
      assert length(rows) >= 10

      for %{"sg" => sg, "plato" => p} <- rows do
        assert_in_delta Calc.plato(sg * 1.0), p, 0.0001
        assert_in_delta Calc.sg(p * 1.0), sg, 0.00001
      end

      # §15: 1.059 SG is 14.5 °P.
      assert Float.round(Calc.plato(1.059), 1) == 14.5
    end
  end

  describe "the screen" do
    test "readings, rows, targets and the sugar offer in the turn's read", ctx do
      batch = plan(ctx)
      base = "/api/production/batches/#{batch.id}/turns/1"
      call(ctx.user, :post, base <> "/start", %{}) |> json_response(200)

      body =
        call(ctx.user, :post, base <> "/readings", %{
          key: "preboil_gravity",
          value: "4",
          unit: "plato",
          client_id: Ecto.UUID.generate()
        })
        |> json_response(200)

      data = body["data"]
      assert data["readings"]["preboil_gravity"]["lock_version"] == 1
      assert is_list(data["rows"]) and data["targets"]["og"] > 0
      assert data["sugar"]["options"] != []
      assert data["turn"]["recipe_less"] == false

      cleared =
        call(ctx.user, :delete, base <> "/readings/preboil_gravity", %{lock_version: 1})
        |> json_response(200)

      assert cleared["data"]["readings"] == %{}

      stale =
        call(ctx.user, :post, base <> "/readings", %{key: "og", value: "1.05", lock_version: 3})
        |> json_response(409)

      assert stale["error"] == "stale_reading"
    end
  end
end
