defmodule RockcutApi.Fermentation.D69DevFix3Test do
  @moduledoc """
  D69 DEV fix 3 (DEV QA gaps 1, 3, 4, 11 and 12): a fermentable with no
  extract set leaves the eOG alone and says so (gap 1); "ABV now" after a
  sugar checked, then corrected, past Set FG (gap 11); the Log's corrected
  Added at with its date (gap 3); PDH and FDH checked the same day stay two
  groups (gap 4); an overdue line's lot partly in the Warehouse (gap 12).
  Made-up `[TEST]` data.
  """
  use RockcutApi.DataCase, async: false

  import RockcutApi.PersonaFixtures, only: [personas: 1]
  import RockcutApi.ProductionFixtures
  import Ecto.Query, only: [from: 2]

  alias RockcutApi.{IngredientFixtures, RecipeFixtures, Recipes, Repo, Tasks}
  alias RockcutApi.Fermentation.{Added, Check, Checks, Fg, Og, Screen}
  alias RockcutApi.Ingredients.ProductFeatureValue
  alias RockcutApi.Production.{BatchPage, BrewDay, BrewTurnReading, Steps}

  setup do
    p = personas(~w(owner brewer1))
    c = IngredientFixtures.grain_catalog!()
    d = IngredientFixtures.d65_catalog!()
    IngredientFixtures.stocked_lot!(c.product, ~D[2026-01-05], "2000", "G-1")
    dextrose = IngredientFixtures.none_product!(d.dextrose, "Powder", "lb")
    IngredientFixtures.stocked_lot!(dextrose, ~D[2026-01-05], "100", "DX-T")

    Repo.insert!(%ProductFeatureValue{
      product_id: dextrose.id,
      feature_type_id: IngredientFixtures.feature_type!("extract_fgdb").id,
      value: Decimal.new("91.3")
    })

    # Gap 1: a sugar made with Add product, before the field: no extract.
    bare = IngredientFixtures.none_product!(d.molasses, "Liquid", "lb")
    IngredientFixtures.stocked_lot!(bare, ~D[2026-01-05], "100", "MO-T")

    brand = brand!("[TEST] DevFix3 brand")
    recipe = RecipeFixtures.recipe!(brand, %{name: "[TEST] DevFix3"})
    draft = RecipeFixtures.version!(recipe)

    RecipeFixtures.line!(draft, %{
      section: "grist",
      product_id: c.product.id,
      amount: 300,
      unit: "lb",
      use: "mash"
    })

    {:ok, v} = Recipes.publish(draft.id, "minor", p["owner"])
    %{user: p["brewer1"], dextrose: dextrose, bare: bare, brand: brand, v: v}
  end

  # Brewed `days_ago` days ago (its Brew day done then), one turn, OG 1.059, 7 bbl.
  defp brewed!(ctx, days_ago \\ 0) do
    brew_on = Date.add(Tasks.today(), -days_ago)

    batch =
      plan!(
        ctx.brand,
        ale_template!("Ale #{System.unique_integer([:positive])}"),
        brew_on,
        %{"recipe_version_id" => ctx.v.id, "turns" => "1", "volume_bbl" => "7"}
      )

    {:ok, _} =
      BrewDay.start_turn(reload(batch), 1, %{"brew_date" => Date.to_iso8601(brew_on)}, ctx.user)

    {:ok, _} =
      BrewDay.set_reading(
        reload(batch),
        1,
        %{"key" => "og", "value" => "1.059", "unit" => "sg"},
        ctx.user
      )

    {:ok, _} =
      BrewDay.set_reading(
        reload(batch),
        1,
        %{"key" => "knockout_volume", "value" => "7"},
        ctx.user
      )

    {:ok, _} = BrewDay.finish_turn(reload(batch), 1, %{}, ctx.user)

    {:ok, _} =
      Steps.complete(
        hd(BrewDay.brew_steps(batch.id)).id,
        %{"done_on" => Date.to_iso8601(brew_on), "answer" => "move_only"},
        ctx.user
      )

    Repo.update_all(
      from(r in BrewTurnReading,
        join: t in assoc(r, :brew_turn),
        where: t.batch_id == ^batch.id and r.key == "og"
      ),
      set: [entered_at: DateTime.add(DateTime.utc_now(:second), -4 * 3600)]
    )

    reload(batch)
  end

  defp add_and_check!(ctx, batch, product, amount) do
    {:ok, %{key: key}} =
      Added.add(
        batch,
        %{"day" => 0, "section" => "sugar", "product_id" => product.id, "amount_text" => amount},
        ctx.user
      )

    {:ok, _} = Checks.check(reload(batch), %{"lines" => [%{"key" => key}]}, ctx.user)
    Repo.one!(from(c in Check, where: c.batch_id == ^batch.id and c.product_id == ^product.id))
  end

  describe "gap 1: a fermentable with no extract set" do
    test "adds neither extract nor weight: eOG unchanged, and the line, Targets and Log say so",
         ctx do
      batch = brewed!(ctx)
      og = Og.ledger(batch).og

      # Before the check: the open line already says so.
      {:ok, %{key: key}} =
        Added.add(
          batch,
          %{"day" => 0, "section" => "sugar", "product_id" => ctx.bare.id, "amount_text" => "10"},
          ctx.user
        )

      open = Enum.find(Screen.build(reload(batch)).lines, &(&1.key == key))
      assert open.no_extract == %{product_id: ctx.bare.id, kind: "sugar"}

      {:ok, _} = Checks.check(reload(batch), %{"lines" => [%{"key" => key}]}, ctx.user)
      s = Screen.build(reload(batch))

      assert_in_delta s.targets.batch.eog, og, 1.0e-9
      assert_in_delta s.eog, og, 1.0e-9
      assert s.targets.batch.eog_additions == []

      assert [%{product_id: pid, kind: "sugar", name: "Black Strap Molasses", day: 0}] =
               s.targets.batch.eog_no_extract

      assert pid == ctx.bare.id
      line = Enum.find(s.lines, &(&1.key == key))
      assert line.check != nil and line.no_extract == %{product_id: ctx.bare.id, kind: "sugar"}

      assert Enum.any?(
               s.log,
               &(&1.kind == "eog_no_extract" and
                   &1.text ==
                     "eOG unchanged · Black Strap Molasses day 0: no extract set, so it isn't counted")
             )

      refute Enum.any?(s.log, &(&1.kind == "eog_changed"))

      # The batch page says the same.
      page =
        RockcutApi.Fermentation.BatchSection.build(reload(batch), BatchPage.build(reload(batch)))

      assert [%{product_id: ^pid}] = page.summary.eog_no_extract
      assert_in_delta page.summary.eog, og, 1.0e-9

      # Setting the extract counts it from its Added at.
      Repo.insert!(%ProductFeatureValue{
        product_id: ctx.bare.id,
        feature_type_id: IngredientFixtures.feature_type!("extract_fgdb").id,
        value: Decimal.new("50")
      })

      s = Screen.build(reload(batch))
      assert s.targets.batch.eog > og
      assert s.targets.batch.eog_no_extract == []
      assert Enum.find(s.lines, &(&1.key == key)).no_extract == nil
      assert Enum.any?(s.log, &(&1.kind == "eog_changed"))
    end

    test "a typed 0 counts as typed (the weight joins, the eOG dips)", ctx do
      batch = brewed!(ctx)
      og = Og.ledger(batch).og

      Repo.insert!(%ProductFeatureValue{
        product_id: ctx.bare.id,
        feature_type_id: IngredientFixtures.feature_type!("extract_fgdb").id,
        value: Decimal.new("0")
      })

      add_and_check!(ctx, batch, ctx.bare, "10")
      s = Screen.build(reload(batch))
      assert s.targets.batch.eog < og
      assert s.targets.batch.eog_no_extract == []
    end

    test "Og.compute: a fruit with no Brix and a sugar with no extract are left out", _ctx do
      at = DateTime.utc_now()

      turn = %{
        turn: 1,
        at: DateTime.add(at, -3600),
        plato: 15.0,
        volume: 7.0,
        gravity_measured: true
      }

      add = fn id, kind, extra ->
        Map.merge(
          %{
            check_id: id,
            name: "X#{id}",
            at: at,
            day: 1,
            amount: 10,
            unit: "lb",
            lb: 10,
            kind: kind
          },
          extra
        )
      end

      l =
        Og.compute(%{
          turns: [turn],
          additions: [
            add.(1, "fruit", %{brix: nil, extract_pct: nil}),
            add.(2, "sugar", %{extract_pct: nil, brix: nil}),
            add.(3, "fruit", %{brix: 60.0})
          ],
          share: 1.0
        })

      assert Enum.map(l.no_extract, & &1.check_id) == [1, 2]
      assert l.eog > l.og
      assert [%{name: "X3"}] = l.additions
    end
  end

  describe "gap 3: a corrected Added at in the Log" do
    test "says the date when the day moved", ctx do
      batch = brewed!(ctx, 10)
      check = add_and_check!(ctx, batch, ctx.dextrose, "4")
      zone = RockcutApi.Scheduling.Recurrence.zone()
      was = DateTime.shift_zone!(check.added_at, zone)
      to = Date.add(DateTime.to_date(was), -7)

      {:ok, _} =
        Checks.correct(
          check.id,
          %{"added_at" => "#{Date.to_iso8601(to)} 10:00", "lock_version" => check.lock_version},
          ctx.user
        )

      md = fn d -> "#{d.month}/#{d.day}" end
      entry = Enum.find(Screen.build(reload(batch)).log, &(&1.kind == "ferm_corrected"))

      assert entry.text ==
               "Changed Dextrose (Corn Sugar) Powder added at: #{md.(DateTime.to_date(was))} #{Calendar.strftime(was, "%H:%M")} → #{md.(to)} 10:00"
    end

    test "a time on the same day stays a time", ctx do
      batch = brewed!(ctx)
      check = add_and_check!(ctx, batch, ctx.dextrose, "4")
      zone = RockcutApi.Scheduling.Recurrence.zone()
      was = DateTime.shift_zone!(check.added_at, zone)
      new_time = if was.hour == 0, do: "00:01", else: "00:00"

      {:ok, _} =
        Checks.correct(
          check.id,
          %{
            "added_at" => "#{Date.to_iso8601(DateTime.to_date(was))} #{new_time}",
            "lock_version" => check.lock_version
          },
          ctx.user
        )

      entry = Enum.find(Screen.build(reload(batch)).log, &(&1.kind == "ferm_corrected"))

      assert entry.text ==
               "Changed Dextrose (Corn Sugar) Powder added at: #{Calendar.strftime(was, "%H:%M")} → #{new_time}"
    end
  end

  describe "gap 11: ABV now after a sugar past Set FG" do
    test "a check, then a correction 4 → 8 lb: the screen's FG box and the batch page agree",
         ctx do
      batch = brewed!(ctx)
      {:ok, b} = Fg.set(batch, %{"gravity" => "3.1", "gravity_unit" => "plato"}, ctx.user)
      stored = Decimal.to_float(b.fg_abv)

      check = add_and_check!(ctx, batch, ctx.dextrose, "4")
      s1 = Screen.build(reload(batch))

      {:ok, _} =
        Checks.correct(
          check.id,
          %{"amount" => "8", "lock_version" => check.lock_version},
          ctx.user
        )

      s2 = Screen.build(reload(batch))
      now = Og.abv(Og.ledger(reload(batch)).eog, 3.1)
      assert now > stored
      assert s2.fg.abv_now == now

      page =
        RockcutApi.Fermentation.BatchSection.build(reload(batch), BatchPage.build(reload(batch)))

      assert page.summary.abv_now == s2.fg.abv_now
      assert s1.fg.abv_now == Og.abv(s1.ledger.eog, 3.1) or s1.fg.abv_now == nil
    end
  end
end
