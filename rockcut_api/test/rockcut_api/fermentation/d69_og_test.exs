defmodule RockcutApi.Fermentation.D69OgTest do
  @moduledoc """
  D69 Stop 5 (§6.2, §7, decisions 19–20, L12): `Fermentation.Og` from the
  mock's numbers (#57: two turns, dextrose 40 lb on day 6; #61: turn 3 the
  next day), a single turn, no knockout gravity yet, a split part; then the
  loader and the screen (SG-typed knockouts, + Add addition sugar, an
  un-checked addition rippling, Set FG's ABV). Made-up `[TEST]` data.
  """
  use RockcutApi.DataCase, async: false

  import RockcutApi.PersonaFixtures, only: [personas: 1]
  import RockcutApi.ProductionFixtures
  import Ecto.Query, only: [from: 2]

  alias RockcutApi.{IngredientFixtures, RecipeFixtures, Recipes, Repo, Tasks}
  alias RockcutApi.Fermentation.{Added, Check, Checks, Fg, Og, Reading, Readings, Screen}
  alias RockcutApi.Ingredients.ProductFeatureValue
  alias RockcutApi.Production.{BrewDay, BrewTurnReading, Steps}
  alias RockcutApi.Recipes.Calc

  defp t(iso), do: DateTime.from_iso8601(iso <> ":00-07:00") |> elem(1)
  defp r1(x), do: x && Float.round(x, 1)

  # #57 Crusher (mock): turns 1 and 2 on Tue 12/15, dextrose 40 lb (91.3 %) on day 6.
  @t57 [
    %{turn: 1, at: "2026-12-15T09:05", plato: 15.3, volume: 14.8},
    %{turn: 2, at: "2026-12-15T11:52", plato: 15.1, volume: 14.8}
  ]

  defp turns(rows),
    do:
      Enum.map(
        rows,
        &(&1 |> Map.update!(:at, fn a -> t(a) end) |> Map.put(:gravity_measured, true))
      )

  defp dextrose(at, lb \\ 40, opts \\ []) do
    %{
      check_id: Keyword.get(opts, :id, 1),
      name: "Dextrose",
      at: t(at),
      day: Keyword.get(opts, :day, 6),
      amount: lb,
      unit: "lb",
      lb: lb,
      kind: "sugar",
      extract_pct: 91.3,
      brix: nil
    }
  end

  describe "Og.compute/1 (pure, the mock's numbers)" do
    test "#57: eOG 15.2 → 15.6 °P from day 6; readings before keep their ABV" do
      l = Og.compute(%{turns: turns(@t57), additions: [dextrose("2026-12-21T15:00")], share: 1.0})

      assert {r1(l.og), r1(l.eog), r1(l.volume)} == {15.2, 15.6, 29.6}
      assert l.turns == [1, 2] and l.measured
      assert l.additions == [%{name: "Dextrose", day: 6, amount: 40, unit: "lb"}]
      assert Enum.map(l.timeline, & &1.cause.kind) == ~w(turn turn addition)

      day5 = t("2026-12-20T08:00")
      day6_before = t("2026-12-21T08:12")
      day6_after = t("2026-12-21T15:30")
      assert r1(Og.eog_at(l, day5)) == 15.2
      assert r1(Og.eog_at(l, day6_before)) == 15.2
      assert r1(Og.eog_at(l, t("2026-12-21T15:00"))) == 15.6
      assert r1(Og.eog_at(l, day6_after)) == 15.6

      # A reading before the dextrose keeps the ABV it had with no addition at all.
      none = Og.compute(%{turns: turns(@t57), additions: [], share: 1.0})
      assert Og.abv(Og.eog_at(l, day5), 4.0) == Og.abv(Og.eog_at(none, day5), 4.0)
      assert Og.abv(Og.eog_at(l, day6_after), 4.0) > Og.abv(Og.eog_at(l, day5), 4.0)

      # The ledger: two knockouts and the addition; the blend; the eOG row.
      assert Enum.map(l.rows, & &1.kind) == ~w(turn turn addition)
      add = List.last(l.rows)
      assert_in_delta add.extract, 40 * 0.913, 1.0e-9
      assert r1(l.eog_row.plato) == 15.6
      assert_in_delta l.eog_row.added_extract, 36.52, 0.01

      assert_in_delta l.blend.extract,
                      Enum.sum(for r <- l.rows, r.kind == "turn", do: r.extract),
                      1.0e-6
    end

    test "#61: turn 3 the next day: OG 15.2 → 15.0, volume 29.6 → 44.6 bbl, the ABV dips" do
      rows = @t57 ++ [%{turn: 3, at: "2026-12-16T10:40", plato: 14.6, volume: 15.0}]
      l = Og.compute(%{turns: turns(rows), additions: [], share: 1.0})

      assert {r1(l.og), r1(l.eog), r1(l.volume), l.turns} == {15.0, 15.0, 44.6, [1, 2, 3]}

      before = t("2026-12-16T08:00")
      after_ = t("2026-12-16T16:00")
      [a, b, c] = l.timeline
      assert {r1(a.og), r1(b.og), r1(c.og)} == {15.3, 15.2, 15.0}
      assert {r1(b.volume), r1(c.volume)} == {29.6, 44.6}

      # The ledger's extract column (the mock: 622, 613, 600; 1,835 blended).
      extracts = for r <- l.rows, do: round(r.extract)
      for {got, mock} <- Enum.zip(extracts, [622, 613, 600]), do: assert(abs(got - mock) <= 2)
      assert abs(round(l.blend.extract) - 1835) <= 5
      assert l.blend.turns == 3

      # Readings on the eOG in force then: 1.2 % before turn 3, 0.8 % after.
      assert {Og.abv(Og.eog_at(l, before), 13.1), Og.attenuation(Og.eog_at(l, before), 13.1)} ==
               {1.2, 14}

      assert {Og.abv(Og.eog_at(l, after_), 13.6), Og.attenuation(Og.eog_at(l, after_), 13.6)} ==
               {0.8, 9}
    end

    test "a single turn: OG = its knockout, eOG the same, measured" do
      l = Og.compute(%{turns: turns([hd(@t57)]), additions: [], share: 1.0})
      assert_in_delta l.og, 15.3, 1.0e-9
      assert l.eog == l.og and l.measured and l.eog_row == nil
      assert Og.eog_at(l, t("2026-12-15T09:00")) == nil
      assert Og.eog_at(l, t("2026-12-15T09:05")) == l.og
    end

    test "no knockout gravity yet: OG —, no ABV; the volume still counts" do
      turn = %{
        turn: 1,
        at: t("2026-12-15T12:00"),
        plato: nil,
        volume: 7.0,
        gravity_measured: false
      }

      l = Og.compute(%{turns: [turn], additions: [dextrose("2026-12-16T10:00")], share: 1.0})
      assert {l.og, l.eog, l.volume} == {nil, nil, 7.0}
      assert Og.abv(Og.eog_at(l, t("2026-12-17T08:00")), 4.0) == nil

      # Turn 1 measured, turn 2 not: known until turn 2's knockout, unknown after.
      l2 =
        Og.compute(%{
          turns: [hd(turns(@t57)), %{turn | turn: 2, at: t("2026-12-15T13:00")}],
          additions: [],
          share: 1.0
        })

      assert r1(Og.eog_at(l2, t("2026-12-15T12:00"))) == 15.3
      assert Og.eog_at(l2, t("2026-12-15T14:00")) == nil

      assert Og.compute(%{turns: [], additions: [], share: 1.0}).og == nil
    end

    test "a split part: the tank's gravity, its own additions scaled to the tank, its share of the volume" do
      whole =
        Og.compute(%{turns: turns(@t57), additions: [dextrose("2026-12-21T15:00")], share: 1.0})

      part =
        Og.compute(%{
          turns: turns(@t57),
          additions: [dextrose("2026-12-21T15:00", 20)],
          share: 0.5
        })

      assert_in_delta part.eog, whole.eog, 1.0e-9
      assert_in_delta part.volume, 14.8, 1.0e-9
    end

    test "a split part (lead decisions 5_2 #4): the parent's eOG at the split, then its own additions" do
      parent = %{dextrose("2026-12-17T10:00") | check_id: 1} |> Map.put(:whole_tank, true)
      own = dextrose("2026-12-21T15:00", 20, id: 2)

      whole = Og.compute(%{turns: turns(@t57), additions: [parent], share: 1.0})
      only_parent = Og.compute(%{turns: turns(@t57), additions: [parent], share: 0.5})

      both =
        Og.compute(%{
          turns: turns(@t57),
          additions: [parent, %{dextrose("2026-12-21T15:00", 40, id: 2) | check_id: 2}],
          share: 1.0
        })

      part = Og.compute(%{turns: turns(@t57), additions: [parent, own], share: 0.5})

      # Before its own addition, the part's eOG is the parent's at the split.
      assert_in_delta only_parent.eog, whole.eog, 1.0e-9
      assert r1(Og.eog_at(part, t("2026-12-18T10:00"))) == r1(whole.eog)
      # Its own 20 lb in half the tank is the whole tank's 40 lb.
      assert_in_delta part.eog, both.eog, 1.0e-9
      assert Enum.map(part.rows, &Map.get(&1, :before_split)) == [nil, nil, true, false]
      assert Enum.map(part.additions, & &1.amount) == [40, 20]
    end

    test "fruit counts by Brix; an addition in gal (no weight) adds nothing, as Calc" do
      fruit = %{dextrose("2026-12-21T15:00", 100) | kind: "fruit", extract_pct: nil, brix: 10.0}
      l = Og.compute(%{turns: turns(@t57), additions: [fruit], share: 1.0})
      assert_in_delta List.last(l.rows).extract, 10.0, 1.0e-9
      # 10 °Brix fruit is weaker than the wort: by weight, as Calc's eOG, it thins it.
      assert l.eog < l.og

      gal = %{dextrose("2026-12-21T15:00", 5) | unit: "gal", lb: nil}
      l = Og.compute(%{turns: turns(@t57), additions: [gal], share: 1.0})
      assert_in_delta l.eog, l.og, 1.0e-9
    end
  end

  ## The loader and the screen

  setup do
    p = personas(~w(owner brewer1))
    c = IngredientFixtures.grain_catalog!()
    d = IngredientFixtures.d65_catalog!()
    IngredientFixtures.stocked_lot!(c.product, ~D[2026-01-05], "2000", "G-1")
    dextrose = IngredientFixtures.none_product!(d.dextrose, "Powder", "lb")

    Repo.insert!(%ProductFeatureValue{
      product_id: dextrose.id,
      feature_type_id: IngredientFixtures.feature_type!("extract_fgdb").id,
      value: Decimal.new("91.3")
    })

    brand = brand!("[TEST] Og brand")
    recipe = RecipeFixtures.recipe!(brand, %{name: "[TEST] Og A"})
    draft = RecipeFixtures.version!(recipe)

    RecipeFixtures.line!(draft, %{
      section: "grist",
      product_id: c.product.id,
      amount: 300,
      unit: "lb",
      use: "mash"
    })

    {:ok, v} = Recipes.publish(draft.id, "minor", p["owner"])
    %{user: p["brewer1"], dextrose: dextrose, brand: brand, v: v}
  end

  # Brewed today; each turn's knockout typed in SG (or none when `og` is nil).
  defp brewed!(ctx, turns, og) do
    batch =
      plan!(
        ctx.brand,
        ale_template!("Ale #{System.unique_integer([:positive])}"),
        Tasks.today(),
        %{
          "recipe_version_id" => ctx.v.id,
          "turns" => to_string(turns),
          "volume_bbl" => to_string(7 * turns)
        }
      )

    for n <- 1..turns do
      {:ok, _} = BrewDay.start_turn(reload(batch), n, %{}, ctx.user)

      if og do
        {:ok, _} =
          BrewDay.set_reading(
            reload(batch),
            n,
            %{"key" => "og", "value" => og, "unit" => "sg"},
            ctx.user
          )

        {:ok, _} =
          BrewDay.set_reading(
            reload(batch),
            n,
            %{"key" => "knockout_volume", "value" => "7"},
            ctx.user
          )
      end

      {:ok, _} = BrewDay.finish_turn(reload(batch), n, %{}, ctx.user)
    end

    {:ok, _} = Steps.complete(hd(BrewDay.brew_steps(batch.id)).id, %{}, ctx.user)
    reload(batch)
  end

  defp ago(s), do: DateTime.add(DateTime.utc_now(:second), -s)

  # Knockouts 4 h ago; a reading 3 h ago; dextrose 2 h ago; a reading 1 h ago.
  defp with_dextrose!(ctx, batch) do
    Repo.update_all(
      from(r in BrewTurnReading,
        join: t in assoc(r, :brew_turn),
        where: t.batch_id == ^batch.id and r.key == "og"
      ),
      set: [entered_at: ago(4 * 3600)]
    )

    {:ok, %{reading: early}} =
      Readings.add(batch, %{"gravity" => "8.0", "gravity_unit" => "plato"}, ctx.user)

    Repo.update_all(from(r in Reading, where: r.id == ^early.id), set: [at: ago(3 * 3600)])

    {:ok, %{key: key}} =
      Added.add(
        batch,
        %{
          "day" => 0,
          "section" => "sugar",
          "product_id" => ctx.dextrose.id,
          "amount_text" => "40"
        },
        ctx.user
      )

    {:ok, _} = Checks.check(batch, %{"lines" => [%{"key" => key}]}, ctx.user)

    Repo.update_all(from(c in Check, where: c.batch_id == ^batch.id),
      set: [added_at: ago(2 * 3600)]
    )

    {:ok, %{reading: late}} =
      Readings.add(batch, %{"gravity" => "6.0", "gravity_unit" => "plato"}, ctx.user)

    Repo.update_all(from(r in Reading, where: r.id == ^late.id), set: [at: ago(3600)])

    %{early: Repo.get!(Reading, early.id), late: Repo.get!(Reading, late.id), key: key}
  end

  describe "the loader and the screen (§4.2, §7)" do
    test "SG-typed knockouts, + Add addition sugar: Targets This batch, the ledger, each reading on the eOG then",
         ctx do
      batch = brewed!(ctx, 2, "1.059")
      %{early: early, late: late} = with_dextrose!(ctx, batch)

      s = Screen.build(reload(batch))
      og = Calc.plato(1.059)
      b = s.targets.batch

      assert_in_delta b.og, og, 1.0e-6
      assert b.og_measured and b.og_turns == [1, 2]
      assert b.eog > b.og
      assert [%{name: "Dextrose (Corn Sugar)", day: 0, unit: "lb"} = a] = b.eog_additions
      assert Decimal.eq?(a.amount, 40)
      assert_in_delta b.volume, s.og_ledger.volume, 1.0e-9

      l = s.og_ledger
      assert Enum.map(l.rows, & &1.kind) == ~w(turn turn addition)
      assert Enum.all?(Enum.take(l.rows, 2), &(&1.typed_unit == "sg" and &1.volume_measured))
      # QA fix 4 gap 27: no knockout time typed, so its brew day with no time.
      assert hd(l.rows).date == RockcutApi.Fermentation.Links.first_brew_on(reload(batch))
      assert hd(l.rows).time == nil
      assert s.eog == b.eog

      [re, rl] = Enum.sort_by(s.readings, & &1.at, DateTime)
      assert re.id == early.id and rl.id == late.id
      assert_in_delta re.eog, og, 1.0e-6
      assert re.abv == Og.abv(og, 8.0)
      assert_in_delta rl.eog, b.eog, 1.0e-9
      assert rl.abv == Og.abv(b.eog, 6.0) and rl.attenuation == Og.attenuation(b.eog, 6.0)
    end

    test "an un-checked addition ripples on the next load; a stored FG's ABV stays until FG is set again",
         ctx do
      batch = brewed!(ctx, 1, "1.059")
      %{early: early, late: late} = with_dextrose!(ctx, batch)
      og = Calc.plato(1.059)
      eog = Og.ledger(reload(batch)).eog

      # L12 as amended (QA fix 1, GAP 6): from a reading or typed, the eOG in force now.
      {:ok, b} = Fg.set(reload(batch), %{"reading_id" => to_string(early.id)}, ctx.user)
      assert Decimal.to_float(b.fg_abv) == Og.abv(eog, 8.0)
      {:ok, b} = Fg.set(reload(batch), %{"reading_id" => to_string(late.id)}, ctx.user)
      assert Decimal.to_float(b.fg_abv) == Og.abv(eog, 6.0)
      {:ok, b} = Fg.set(reload(batch), %{"gravity" => "5.0", "gravity_unit" => "plato"}, ctx.user)
      assert Decimal.to_float(b.fg_abv) == Og.abv(eog, 5.0)
      # Lead decisions 5_2 #2: nothing changed since: no "ABV now" line.
      assert Screen.build(reload(batch)).fg.abv_now == nil

      check = Repo.one!(from(c in Check, where: c.batch_id == ^batch.id))
      {:ok, _} = Checks.uncheck(check.id, %{"lock_version" => check.lock_version}, ctx.user)

      s = Screen.build(reload(batch))
      assert_in_delta s.targets.batch.eog, og, 1.0e-6
      assert s.targets.batch.eog_additions == []
      assert Enum.all?(s.readings, &(abs(&1.eog - og) < 1.0e-6))

      # The stored FG keeps the ABV it was set with; the Targets show it.
      assert Decimal.to_float(reload(batch).fg_abv) == Og.abv(eog, 5.0)
      assert s.targets.batch.abv == Og.abv(eog, 5.0)
      # …and the FG box says what it is now: "ABV now 6.8 % · Change… to update".
      assert s.fg.abv_now == Og.abv(og, 5.0)
      assert s.fg.abv_now != Decimal.to_float(s.fg.abv |> Decimal.new())
    end

    # QA fix 1 (GAP 6): a sugar checked after FG is set raises the eOG.
    test "QA fix 1: Set FG, then a sugar: the FG box and the Summary say ABV now", ctx do
      # GAP 6, a typed FG and one from a reading taken before the sugar (L12 as amended).
      for how <- [:typed, :reading] do
        batch = brewed!(ctx, 1, "1.059")

        Repo.update_all(
          from(x in BrewTurnReading,
            join: t in assoc(x, :brew_turn),
            where: t.batch_id == ^batch.id and x.key == "og"
          ),
          set: [entered_at: ago(4 * 3600)]
        )

        {:ok, %{reading: r}} =
          Readings.add(batch, %{"gravity" => "3.0", "gravity_unit" => "plato"}, ctx.user)

        Repo.update_all(from(x in Reading, where: x.id == ^r.id), set: [at: ago(3600)])

        attrs =
          if how == :typed,
            do: %{"gravity" => "3.0", "gravity_unit" => "plato"},
            else: %{"reading_id" => to_string(r.id)}

        {:ok, b} = Fg.set(reload(batch), attrs, ctx.user)
        stored = Decimal.to_float(b.fg_abv)
        assert Screen.build(reload(batch)).fg.abv_now == nil

        {:ok, %{key: key}} =
          Added.add(
            batch,
            %{
              "day" => 0,
              "section" => "sugar",
              "product_id" => ctx.dextrose.id,
              "amount_text" => "40"
            },
            ctx.user
          )

        {:ok, _} = Checks.check(reload(batch), %{"lines" => [%{"key" => key}]}, ctx.user)
        s = Screen.build(reload(batch))
        assert s.fg.abv && Decimal.to_float(Decimal.new(s.fg.abv)) == stored
        assert is_number(s.fg.abv_now) and s.fg.abv_now > stored

        page =
          RockcutApi.Fermentation.BatchSection.build(
            reload(batch),
            RockcutApi.Production.BatchPage.build(reload(batch))
          )

        assert page.summary.abv_now == s.fg.abv_now
      end
    end

    test "a split part's eOG starts from the parent's at the split (lead decisions 5_2 #4)",
         ctx do
      batch = brewed!(ctx, 1, "1.059")
      with_dextrose!(ctx, batch)
      parent = Og.ledger(reload(batch))
      fv = tank!("[TEST] FV og split")

      {:ok, %{part_ids: [_p1, p2]}} =
        RockcutApi.Production.Splits.split(reload(batch), %{
          "due_on" => Date.to_iso8601(Date.add(Tasks.today(), 1)),
          "parts" => [
            %{"stays" => true, "volume_bbl" => "3.5"},
            %{"tank_id" => fv.id, "volume_bbl" => "3.5"}
          ]
        })

      part = Repo.get!(RockcutApi.Brewing.Batch, p2)
      # Not split yet (the Split isn't checked off): everything in the tank counts.
      l = Og.ledger(part)
      assert_in_delta l.eog, parent.eog, 1.0e-9
      assert l.eog > l.og
      assert_in_delta l.volume, 3.5, 1.0e-6
      assert [%{before_split: true}] = Enum.filter(Og.json(l).rows, &(&1.kind == "addition"))

      # Split 2.5 h ago, before the dextrose (2 h ago): the part never got it.
      split =
        Repo.all(
          from(s in RockcutApi.Production.Step,
            where: s.batch_id == ^batch.id,
            preload: :step_type
          )
        )
        |> Enum.find(&(Steps.behavior(&1) == "split"))

      {:ok, _} = Steps.complete(split.id, %{}, ctx.user)

      Repo.update_all(from(s in RockcutApi.Production.Step, where: s.id == ^split.id),
        set: [completed_at: ago(div(5 * 3600, 2))]
      )

      l = Og.ledger(Repo.get!(RockcutApi.Brewing.Batch, p2))
      assert_in_delta l.eog, l.og, 1.0e-9
      assert_in_delta l.og, parent.og, 1.0e-9
    end

    test "no knockout reading yet: OG —, no ABV", ctx do
      batch = brewed!(ctx, 1, nil)
      {:ok, _} = Readings.add(batch, %{"gravity" => "6.0", "gravity_unit" => "plato"}, ctx.user)
      s = Screen.build(reload(batch))

      assert {s.targets.batch.og, s.targets.batch.eog, s.eog} == {nil, nil, nil}
      assert [%{abv: nil, attenuation: nil}] = s.readings
      assert s.targets.batch.volume != nil
    end
  end
end
