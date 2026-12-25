defmodule RockcutApi.Production.D72Stop6eTest do
  @moduledoc """
  D72 Stop 6e (QA recheck 4, and Matt's Brew Log changes of 2026-12-23), on
  the API:

    * gap 32: an open turn's actual IBU and the Brew Log's % extract follow
      the grist lot drawn, as a finished turn's do: Finish changes no number;
    * §1–2: the Brew Log header's calc is the turn as planned (the lots
      drawn on a checked line), on the brand's Effective OG target, no °P;
    * §3: `brands.target_eog` (0–40 °P), in `Calc`'s targets, flagged ± 1.0;
    * §4: each hop's Calc and Act IBU, the Totals row;
    * §5 and gap 33: salts and additions as checked; additions' When;
    * §6: the first rest's pH on the turn screen and the sheet;
    * lead decisions 1: the hop form short on the Brew Log (T90, Cryo,
      Leaf), no "AA" in the Lot / AA text.

  Made-up `[TEST]` recipes and stock only.
  """
  use RockcutApiWeb.ConnCase, async: false

  import RockcutApi.PersonaFixtures, except: [reload: 1]
  import RockcutApi.ProductionFixtures

  alias RockcutApi.{IngredientFixtures, RecipeFixtures, Recipes, Repo, Tasks}
  alias RockcutApi.Brewing.{Brand, BrewTurn}
  alias RockcutApi.Production.{BrewDay, PlannedPitch, TurnBrewLog, TurnCalc, TurnPitches}
  alias RockcutApi.Yeast.{Counts, Harvests}
  alias RockcutApi.Recipes.{Calc, CalcInput}

  setup do
    p = personas(~w(owner brewer1))
    c = IngredientFixtures.grain_catalog!()
    h = IngredientFixtures.hop_catalog!(c)
    d = IngredientFixtures.d65_catalog!()
    g1 = IngredientFixtures.stocked_lot!(c.product, ~D[2026-01-05], "2000", "G-1")
    g2 = IngredientFixtures.stocked_lot!(c.product, ~D[2026-02-05], "2000", "G-2")
    IngredientFixtures.lot_features!(g2, extract_fgdb: "76.0", color_lovibond: "6.0")
    h1 = IngredientFixtures.hop_lot!(h.hop_product, ~D[2026-01-05], "10", "12.0", "H-12")
    h2 = IngredientFixtures.hop_lot!(h.hop_product, ~D[2026-02-05], "20", "15.0", "H-15")
    maker = IngredientFixtures.party!("[TEST] 6e Sugar Co", ~w(manufacturer))
    dextrose = IngredientFixtures.product!(d.dextrose, maker, extract_fgdb: "91.3")
    IngredientFixtures.stocked_lot!(dextrose, ~D[2026-01-05], "500", "DX-1")
    y = IngredientFixtures.yeast_catalog!()
    us05 = IngredientFixtures.yeast_product!(y.chico, y.fermentis, "[TEST] 6e US-05")
    gypsum = IngredientFixtures.none_product!(d.gypsum, "Powder", "lb", "[TEST] 6e Gypsum")
    IngredientFixtures.stocked_lot!(gypsum, ~D[2026-01-05], "10", "GY-1")

    brand =
      brand!("[TEST] Stop 6e brand")
      |> Ecto.Changeset.change(
        target_ibu: Decimal.new(40),
        target_srm: Decimal.new(5),
        target_eog: Decimal.new("10.8"),
        attenuation_typical_pct: Decimal.new(75)
      )
      |> Repo.update!()

    recipe = RecipeFixtures.recipe!(brand, %{name: "[TEST] Stop 6e"})
    draft = RecipeFixtures.version!(recipe)

    for {type, temp, minutes, pos} <- [{"infusion_rest", 122, 20, 0}, {"mash_step", 152, 40, 1}] do
      Repo.insert!(%Recipes.Step{
        version_id: draft.id,
        type: type,
        temp_f: Decimal.new(temp),
        minutes: Decimal.new(minutes),
        position: pos
      })
    end

    RecipeFixtures.line!(draft, %{
      section: "grist",
      product_id: c.product.id,
      amount: 390,
      amount_text: "390",
      unit: "lb",
      use: "mash",
      preferred_lot_id: g1.id
    })

    RecipeFixtures.line!(draft, %{
      section: "hop_brew_day",
      ingredient_id: h.citra.id,
      form: "T90 Pellet",
      amount: Decimal.new("1.0"),
      amount_text: "1.0",
      unit: "lb",
      use: "boil",
      minutes: 60,
      bittering: true,
      preferred_lot_id: h1.id
    })

    RecipeFixtures.line!(draft, %{
      section: "hop_brew_day",
      ingredient_id: h.citra.id,
      form: "T90 Pellet",
      amount: Decimal.new("2.0"),
      amount_text: "2.0",
      unit: "lb",
      use: "boil",
      minutes: 20,
      preferred_lot_id: h1.id
    })

    RecipeFixtures.line!(draft, %{
      section: "sugar",
      product_id: dextrose.id,
      amount: Decimal.new("20.0"),
      amount_text: "20.0",
      unit: "lb",
      use: "kettle",
      minutes: 15
    })

    # Stop 6g gap 38: a yeast line, so the batch has a need to pitch.
    RecipeFixtures.line!(draft, %{
      section: "yeast",
      product_id: us05.id,
      use: "pitch",
      pitch_rate: Decimal.new("1.5")
    })

    RecipeFixtures.salt!(draft, %{
      ingredient_id: d.gypsum.id,
      mash_oz: Decimal.new("2"),
      lauter_oz: Decimal.new(0),
      kettle_oz: Decimal.new("1.35")
    })

    {:ok, v} = Recipes.publish(draft.id, "minor", p["owner"])

    %{
      p: p,
      user: p["brewer1"],
      g1: g1,
      g2: g2,
      h1: h1,
      h2: h2,
      brand: brand,
      us05: us05,
      v: v,
      template: ale_template!()
    }
  end

  defp plan(ctx) do
    plan!(ctx.brand, ctx.template, Tasks.today(), %{
      "recipe_version_id" => ctx.v.id,
      "turns" => "2",
      "volume_bbl" => "14"
    })
  end

  defp start!(batch, n, user) do
    {:ok, {turn, _}} = BrewDay.start_turn(reload(batch), n, %{}, user)
    turn
  end

  defp turn(batch, n), do: Repo.get_by(BrewTurn, batch_id: batch.id, turn_number: n)

  defp lines(batch, n) do
    {_read, lines, _salts} = BrewDay.turn_lines(reload(batch), turn(batch, n))
    lines
  end

  defp line(batch, section, minutes \\ nil) do
    Enum.find(
      lines(batch, 1),
      &(&1.section == section and (minutes == nil or Decimal.eq?(&1.minutes, minutes)))
    )
  end

  defp targets(batch, n) do
    b = reload(batch)
    t = turn(batch, n)
    {_read, lines, _} = BrewDay.turn_lines(b, t)
    TurnCalc.build(b, t, lines, TurnCalc.readings(t.id), summary: true).targets
  end

  defp sheet(batch, n), do: TurnBrewLog.build(reload(batch), turn(batch, n)).sheet

  defp check!(batch, line, amount, lot, user) do
    {:ok, _} =
      BrewDay.check(
        reload(batch),
        1,
        %{line_id: line.batch_line_id, amount: amount, lots: [%{lot_id: lot.id, amount: amount}]},
        user
      )
  end

  defp finish!(batch, user) do
    t = turn(batch, 1)
    {:ok, _} = BrewDay.finish_turn(reload(batch), 1, %{"lock_version" => t.lock_version}, user)
  end

  # Everything a turn's numbers show: the screen's IBU so far and projected, its
  # expected OG, and the Brew Log's header, grist extract and hop IBUs.
  defp figures(batch) do
    t = targets(batch, 1)
    s = sheet(batch, 1)

    {Float.round(t.ibu_turn, 6), Float.round(t.ibu_projected, 6), Float.round(t.expected_og, 6),
     s.header.og, s.header.eog, s.header.ibu, s.header.ibu_actual, s.header.srm,
     Enum.map(s.grist, & &1.extract),
     Enum.map(s.hops, &{&1.calc_ibu, &1.recorded && &1.recorded.ibu})}
  end

  describe "gap 32: an open turn follows the grist lot drawn, as a finished one" do
    test "the malt from G-2 (76 %) and a hop from H-15: the same numbers open and finished",
         ctx do
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      check!(batch, line(batch, "grist"), "390", ctx.g2, ctx.user)
      check!(batch, line(batch, "hop_brew_day", 60), "1.0", ctx.h2, ctx.user)

      open = figures(batch)
      s = sheet(batch, 1)
      assert [%{extract: "76.0%", recorded: %{lot: "G-2"}}] = s.grist

      finish!(batch, ctx.user)
      assert figures(batch) == open
    end

    test "an open turn reads as a second turn finished with the same draws", ctx do
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      check!(batch, line(batch, "grist"), "390", ctx.g2, ctx.user)
      check!(batch, line(batch, "hop_brew_day", 60), "1.0", ctx.h2, ctx.user)
      open_ibu = targets(batch, 1).ibu_turn

      # At the recipe's lot the same check would read lower (higher gravity).
      ibu_g1 = fn ->
        other = plan(ctx)
        start!(other, 1, ctx.user)
        check!(other, line(other, "grist"), "390", ctx.g1, ctx.user)
        check!(other, line(other, "hop_brew_day", 60), "1.0", ctx.h2, ctx.user)
        targets(other, 1).ibu_turn
      end

      assert ibu_g1.() < open_ibu
      finish!(batch, ctx.user)
      assert_in_delta targets(batch, 1).ibu_turn, open_ibu, 1.0e-9
    end
  end

  describe "§1–2: the Brew Log header, the turn as planned" do
    test "no °P, the Effective OG target; the calc follows the lot drawn, not a pick", ctx do
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      h = sheet(batch, 1).header
      assert h.eog_target == "10.8" and h.srm_target == "5.0" and h.ibu_target == "40.0"
      refute h.og =~ "°P"
      before = h

      check!(batch, line(batch, "grist"), "390", ctx.g2, ctx.user)
      h = sheet(batch, 1).header
      assert String.to_float(h.og) < String.to_float(before.og)
      assert String.to_float(h.srm) > String.to_float(before.srm)
      # The turn screen's Recipe expected stays the recipe (gap 14 / 29).
      assert_in_delta targets(batch, 1).og, String.to_float(before.og), 0.05
    end
  end

  describe "§3: the brand's Effective OG target" do
    test "0–40 °P; Calc carries it and flags a recipe more than 1.0 °P off", ctx do
      bad = Brand.changeset(ctx.brand, %{"target_eog" => "40.5"})
      assert {"must be between 0 and 40", _} = bad.errors[:target_eog]
      assert Brand.changeset(ctx.brand, %{"target_eog" => "12.5"}).valid?

      v = Recipes.get_version(ctx.v.id)
      c = Calc.calculate(CalcInput.build(v))
      assert c.targets.eog == 10.8
      eog = c.gravity.eog

      flag = fn target ->
        ctx.brand |> Ecto.Changeset.change(target_eog: target) |> Repo.update!()
        Calc.calculate(CalcInput.build(Recipes.get_version(ctx.v.id))).targets.off
      end

      refute "eog" in flag.(Decimal.from_float(Float.round(eog + 0.9, 2)))
      assert "eog" in flag.(Decimal.from_float(Float.round(eog + 1.1, 2)))
      assert "eog" in flag.(Decimal.from_float(Float.round(eog - 1.1, 2)))
      refute "eog" in flag.(nil)
    end
  end

  describe "§4: hops' Calc and Act" do
    test "Calc at the plan and the lot drawn, Act at the amount used; Totals", ctx do
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      s = sheet(batch, 1)
      assert Enum.all?(s.hops, &(&1.calc_ibu != nil and &1.recorded == nil))
      assert s.hop_total_lb == "3.0"

      check!(batch, line(batch, "hop_brew_day", 60), "1.1", ctx.h2, ctx.user)
      s = sheet(batch, 1)
      [bitter, late] = s.hops
      calc = String.to_float(bitter.calc_ibu)
      act = String.to_float(bitter.recorded.ibu)
      # Calc is 1.0 lb at 15 %; Act 1.1 lb of it.
      assert_in_delta act / calc, 1.1, 0.02
      assert late.recorded == nil
      assert s.hop_total_lb == "3.1"
      assert s.header.ibu_actual == bitter.recorded.ibu

      sum = String.to_float(bitter.calc_ibu) + String.to_float(late.calc_ibu)
      assert_in_delta sum, String.to_float(s.header.ibu), 0.11
    end
  end

  describe "§5 and gap 33: salts and additions as checked" do
    test "the salt's oz checked by step, the sugar's lb used, When with where and when", ctx do
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      base = "/api/production/batches/#{batch.id}/turns/1"
      salts = call(ctx.user, :get, base) |> json_response(200) |> get_in(["data", "salts"])
      mash = Enum.find(salts, &(&1["salt_part"] == "mash"))

      call(ctx.user, :post, base <> "/checks", %{
        salt_id: mash["salt_id"],
        salt_part: "mash",
        amount: "2.5"
      })
      |> json_response(200)

      sugar = line(batch, "sugar")

      {:ok, _} =
        BrewDay.check(reload(batch), 1, %{line_id: sugar.batch_line_id, amount: "22"}, ctx.user)

      s = sheet(batch, 1)
      [salt] = s.salts
      assert salt.mash == "2.0" and salt.kettle == "1.35"
      assert salt.recorded == %{"mash" => "2.5"}

      [dex] = s.additions
      assert dex.amount == "20.0" and dex.recorded == %{amount: "22.0"}
      assert dex.when == "Kettle • 15 min"
    end
  end

  describe "§6: the steps" do
    test "no addition rows; every rest one Temp / pH row; the first rest's pH saved", ctx do
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      s = sheet(batch, 1)
      labels = Enum.map(s.steps, & &1.label)
      refute Enum.any?(labels, &(&1 =~ "Citra" or &1 =~ "Dextrose"))

      assert [
               %{keys: ["rest_1_temp", "rest_1_ph"], split: true, target: "122 °F"},
               %{keys: ["rest_2_temp", "rest_2_ph"], split: true, target: "152 °F"}
             ] = Enum.filter(s.steps, &(&1.label == "Temp / pH"))

      # The turn screen: Temp then Rest pH for each rest, the first too.
      b = reload(batch)
      t = turn(batch, 1)
      {_r, ls, _} = BrewDay.turn_lines(b, t)
      rows = TurnCalc.build(b, t, ls, %{}, summary: true).rows
      keys = Enum.map(rows, & &1.key)
      i = Enum.find_index(keys, &(&1 == "rest_1_temp"))

      assert Enum.at(rows, i + 1) |> Map.take([:key, :label, :kind]) ==
               %{key: "rest_1_ph", label: "Rest pH", kind: :ph}

      {:ok, _} =
        BrewDay.set_reading(reload(batch), 1, %{key: "rest_1_ph", value: "5.35"}, ctx.user)

      {:ok, _} =
        BrewDay.set_reading(reload(batch), 1, %{key: "rest_1_temp", value: "122"}, ctx.user)

      row = Enum.find(sheet(batch, 1).steps, &(&1[:keys] == ["rest_1_temp", "rest_1_ph"]))
      assert row.values == ["122 °F", "5.35"]
    end
  end

  describe "lead decisions 1: the Brew Log's hop form short, no AA in the lot" do
    test "T90 Pellet → T90, Whole leaf → Leaf, Cryo and Extract as they are" do
      alias RockcutApi.Recipes.BrewLog
      assert BrewLog.short_form("T90 Pellet") == "T90"
      assert BrewLog.short_form("Whole leaf") == "Leaf"
      assert BrewLog.short_form("Cryo") == "Cryo"
      assert BrewLog.short_form("Extract") == "Extract"
      assert BrewLog.hop_name("Hallertau Mittelfrüh", "T90 Pellet") == "Hallertau Mittelfrüh T90"
      assert BrewLog.hop_name("Mosaic", nil) == "Mosaic"
    end

    test "the hop row reads \"Citra T90\", the lot \"H-12 · 12.0%\", open and checked; the turn screen keeps the form",
         ctx do
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      s = sheet(batch, 1)
      assert Enum.map(s.hops, & &1.hop) == ["Citra T90", "Citra T90"]

      assert Enum.map(s.hops, & &1.lot) == ["H-12 · 12.0%", "H-12 · 12.0%"]

      check!(batch, line(batch, "hop_brew_day", 60), "1.1", ctx.h2, ctx.user)
      [bitter, _] = sheet(batch, 1).hops
      assert bitter.recorded.lot == "H-15 · 15.0%"
      refute Enum.any?(sheet(batch, 1).steps, &(&1.label =~ "Pellet"))

      # Everywhere else the form stays "T90 Pellet".
      assert BrewDay.line_name(line(batch, "hop_brew_day", 60)) =~ "T90 Pellet"
    end
  end

  # Stop 6f gap 34: the whole of what the turn screen shows (but the clock), floats
  # rounded so a sum's order can't tell an open turn from a finished one.
  defp screen_numbers(batch) do
    b = reload(batch)
    t = turn(batch, 1)
    {_read, lines, _} = BrewDay.turn_lines(b, t)

    TurnCalc.build(b, t, lines, TurnCalc.readings(t.id), summary: true)
    |> Map.drop([:clock])
    |> rounded()
  end

  defp rounded(f) when is_float(f), do: Float.round(f, 6)
  defp rounded(%Decimal{} = d), do: d
  defp rounded(%_{} = s), do: s
  defp rounded(%{} = m), do: Map.new(m, fn {k, v} -> {k, rounded(v)} end)
  defp rounded(l) when is_list(l), do: Enum.map(l, &rounded/1)
  defp rounded(v), do: v

  describe "Stop 6f gap 34: the turn screen's Current turn follows the lots drawn" do
    test "SRM from the malt drawn (G-2, 6 °L) while open, as the Brew Log's Color", ctx do
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      before = targets(batch, 1).srm
      check!(batch, line(batch, "grist"), "390", ctx.g2, ctx.user)

      t = targets(batch, 1)
      assert t.srm > before + 1.0
      assert :erlang.float_to_binary(t.srm, decimals: 1) == sheet(batch, 1).header.srm
      # Recipe expected stays the recipe's.
      assert_in_delta t.recipe.srm, before, 1.0e-9
    end

    test "every number on the screen is the same open and finished", ctx do
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      check!(batch, line(batch, "grist"), "390", ctx.g2, ctx.user)
      check!(batch, line(batch, "hop_brew_day", 60), "1.0", ctx.h2, ctx.user)

      open = screen_numbers(batch)
      finish!(batch, ctx.user)
      finished = screen_numbers(batch)

      for key <- Map.keys(open), do: assert({key, finished[key]} == {key, open[key]})
    end
  end

  describe "Stop 6f gap 35 (Matt, not a gap): a saved Change's lot counts before the check" do
    test "Change… This turn with lot H-15 moves the Calc; the line's own pick doesn't", ctx do
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      hop = line(batch, "hop_brew_day", 60)
      before = sheet(batch, 1)
      before_ibu = targets(batch, 1).ibu_projected

      # A pick in Change lot or split lots… is the screen's only: nothing is sent, so
      # nothing on the API moves until the line is checked.
      assert sheet(batch, 1).header == before.header

      {:ok, _} =
        RockcutApi.Production.BatchCopy.change_line(
          reload(batch),
          hop.batch_line_id,
          %{"preferred_lot_id" => ctx.h2.id},
          scope: :turn,
          turn: 1,
          actor: ctx.user
        )

      after_change = sheet(batch, 1)
      refute line(batch, "hop_brew_day", 60).check
      [hop_row | _] = after_change.hops
      assert hop_row.recorded == nil
      # 12 % → 15 %: the line's Calc and the header's calc go up, by 15/12 on the line.
      assert String.to_float(after_change.header.ibu) > String.to_float(before.header.ibu)
      [before_row | _] = before.hops

      assert_in_delta String.to_float(hop_row.calc_ibu),
                      String.to_float(before_row.calc_ibu) * 15 / 12,
                      0.06

      assert targets(batch, 1).ibu_projected > before_ibu
    end
  end

  # Stop 6g gap 38: a brink with yeast and a count, planned as the batch's source.
  defp planned_brink!(ctx, batch) do
    brink = IngredientFixtures.brink!("[TEST] 6g YB")
    source = IngredientFixtures.batch!("T#{System.unique_integer([:positive])}", "completed")
    today = Tasks.today()

    {:ok, _} =
      Harvests.harvest(
        %{
          "brink_id" => brink.id,
          "lb" => "200",
          "occurred_on" => Date.to_iso8601(Date.add(today, -6)),
          "batch_id" => source.id,
          "product_ids" => [ctx.us05.id],
          "generation" => 2
        },
        ctx.user
      )

    {:ok, _} =
      Counts.create(
        %{
          "brink_id" => brink.id,
          "counted_on" => Date.to_iso8601(Date.add(today, -2)),
          "viable_millions_per_ml" => "1410",
          "viability_pct" => "95"
        },
        ctx.user
      )

    batch |> reload() |> Ecto.Changeset.change(planned_yeast_brink_id: brink.id) |> Repo.update!()
  end

  # Every yeast figure: the need, the Pitch section (its need, brink weights,
  # lots, planned weight), the planned source's sentence, the targets' and the
  # Brew Log's pitch row.
  defp yeast_figures(batch) do
    b = reload(batch)
    t = turn(batch, 1)
    {read, _lines, _} = BrewDay.turn_lines(b, t)
    screen = TurnPitches.screen(b, t, read.lines)

    %{
      need: rounded(TurnPitches.need(b)),
      screen_need: rounded(screen.need),
      brinks: Enum.map(screen.brinks, &{&1.name, &1.lb}),
      lots: Enum.map(screen.lots, &{&1.lot_number, &1.quantity}),
      planned: screen.planned,
      source: PlannedPitch.json(b),
      # The targets rows' Pitch target: "52.0 lb".
      rows: texts(TurnCalc.build(b, t, read_lines(b, t), TurnCalc.readings(t.id)).rows),
      sheet: pitch_texts(sheet(batch, 1))
    }
  end

  defp read_lines(b, t) do
    {_read, lines, _} = BrewDay.turn_lines(b, t)
    lines
  end

  # Every text that names the planned brink (the pitch weight "… lb from …").
  defp pitch_texts(term) do
    term
    |> texts()
    |> Enum.filter(&String.contains?(&1, "6g YB"))
  end

  defp texts(s) when is_binary(s), do: [s]
  defp texts(%Decimal{}), do: []
  defp texts(%_{} = s), do: s |> Map.from_struct() |> texts()
  defp texts(%{} = m), do: m |> Map.values() |> Enum.flat_map(&texts/1)
  defp texts(l) when is_list(l), do: Enum.flat_map(l, &texts/1)
  defp texts(t) when is_tuple(t), do: t |> Tuple.to_list() |> texts()
  defp texts(_), do: []

  describe "Stop 6g gap 38: the yeast need follows the lots drawn, open or finished" do
    test "the malt from G-2 lowers the need while open; Finish moves no yeast figure", ctx do
      batch = plan(ctx)
      planned_brink!(ctx, batch)
      before = TurnPitches.need(reload(batch)).needed
      start!(batch, 1, ctx.user)
      check!(batch, line(batch, "grist"), "390", ctx.g2, ctx.user)

      open = yeast_figures(batch)
      # 76 % against the recipe's lot: turn 1's OG is lower, so fewer cells.
      assert open.need.needed < before - 1.0
      assert [{"[TEST] 6g YB", lb}] = open.brinks
      assert is_number(lb)
      assert open.sheet == ["#{open.planned.text} from [TEST] 6g YB"]
      assert open.planned.text in open.rows

      finish!(batch, ctx.user)
      finished = yeast_figures(batch)

      for key <- Map.keys(open), do: assert({key, finished[key]} == {key, open[key]})
    end
  end
end
