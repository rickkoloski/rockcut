defmodule RockcutApi.Fermentation.D69ReadingsTest do
  @moduledoc """
  D69 Stop 3 (§5.2 + Add addition, §6, decisions 8–18, 41, 43, L10–L12;
  lead decisions 2_1 #2 and 3_1): readings (bounds, the gravity-or-temperature
  rule, the typed unit kept, idempotency, a stale `lock_version`, refused
  once packaged), Set FG and its history, ABV per L12, `fg_missing` on the
  Crash step, Gravity check needs a reading, FG check with and without one
  (Pass, Fail and the retest), + Add addition (one turn and a double batch,
  its link, its need, summed into a recipe line, refused when checked or
  packaged or on a parent with parts), and the Log merge of Gantt step
  check-offs. Made-up `[TEST]` recipes and stock.
  """
  use RockcutApi.DataCase, async: false

  import RockcutApi.PersonaFixtures, only: [personas: 1]
  import RockcutApi.ProductionFixtures
  import Ecto.Query, only: [from: 2]

  alias RockcutApi.{IngredientFixtures, RecipeFixtures, Recipes, Repo, Tasks}
  alias RockcutApi.Fermentation.{Added, AddedLine, Checks, Fg, Link, Og, Readings, Screen}
  alias RockcutApi.Production.{BatchChanges, BatchEvent, BrewDay, Step, Steps, TurnSentences}
  alias RockcutApi.Recipes.Calc

  setup do
    p = personas(~w(owner brewer1))
    c = IngredientFixtures.grain_catalog!()
    h = IngredientFixtures.hop_catalog!(c)
    d = IngredientFixtures.d65_catalog!()
    IngredientFixtures.stocked_lot!(c.product, ~D[2026-01-05], "2000", "G-1")
    IngredientFixtures.hop_lot!(h.hop_product, ~D[2026-01-05], "30", "12.0", "CT-24-01")
    dextrose = IngredientFixtures.none_product!(d.dextrose, "Powder", "lb")

    brand = brand!("[TEST] Readings brand")
    recipe = RecipeFixtures.recipe!(brand, %{name: "[TEST] Readings A"})
    draft = RecipeFixtures.version!(recipe)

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
      amount: "1.5",
      unit: "lb",
      day: 7
    })

    {:ok, v} = Recipes.publish(draft.id, "minor", p["owner"])
    %{user: p["brewer1"], owner: p["owner"], h: h, dextrose: dextrose, brand: brand, v: v}
  end

  defp brewed!(ctx, turns \\ 1, brewed \\ 1) do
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

    for n <- 1..brewed do
      {:ok, _} = BrewDay.start_turn(reload(batch), n, %{}, ctx.user)

      # D69 Stop 5 (§7): the OG needs each turn's knockout gravity.
      {:ok, _} =
        BrewDay.set_reading(
          reload(batch),
          n,
          %{"key" => "og", "value" => "1.059", "unit" => "sg"},
          ctx.user
        )

      {:ok, _} = BrewDay.finish_turn(reload(batch), n, %{}, ctx.user)
    end

    {:ok, _} = Steps.complete(hd(BrewDay.brew_steps(batch.id)).id, %{}, ctx.user)
    reload(batch)
  end

  defp add_step!(batch, type_name, day, extra \\ %{}) do
    {:ok, %{step_ids: [id | _]}} =
      BatchChanges.add_step(
        batch,
        Map.merge(
          %{
            "step_type_id" => type!(type_name).id,
            "due_on" => Date.to_iso8601(Date.add(Tasks.today(), day))
          },
          extra
        )
      )

    Repo.get!(Step, id) |> Repo.preload([:step_type, :phase])
  end

  defp sentence!(result) do
    {:error, {:invalid, %{base: [s]}}} = result
    s
  end

  defp events(batch, kind),
    do: Repo.all(from(e in BatchEvent, where: e.batch_id == ^batch.id and e.kind == ^kind))

  describe "readings (§6.1, L10, L11)" do
    test "°P as typed, SG as typed, ABV and attenuation from the knockout OG", ctx do
      batch = brewed!(ctx)
      og = Og.ledger(batch).og
      assert is_float(og)

      {:ok, %{reading: r, repeat: false}} =
        Readings.add(
          batch,
          %{"gravity" => "3.05", "gravity_unit" => "plato", "temp_f" => "70", "ph" => "4.4"},
          ctx.user
        )

      assert {r.typed_unit, r.typed_text, Decimal.to_string(r.gravity_plato)} ==
               {"plato", "3.05", "3.05"}

      {:ok, %{reading: s}} =
        Readings.add(batch, %{"gravity" => "1.0121", "gravity_unit" => "sg"}, ctx.user)

      assert {s.typed_unit, s.typed_text} == {"sg", "1.0121"}
      assert_in_delta Decimal.to_float(s.gravity_plato), Calc.plato(1.0121), 0.0001

      [one, _] = Screen.readings_json(batch, Og.ledger(batch), Tasks.today())
      assert one.abv == Float.round(Calc.abv(og, 3.05), 1)
      assert one.attenuation == round((1 - 3.05 / og) * 100)

      [e1, e2] = events(batch, "ferm_reading_added")
      assert TurnSentences.text(e1) == "Reading: 3.05 °P, 70°F, pH 4.4"

      assert TurnSentences.text(e1.kind, e1.payload, :sg) =~
               ~r/^Reading: 1\.0\d\d SG, 70°F, pH 4\.4$/

      # Decision 17: the viewer's unit; typed in SG shows as typed in SG.
      assert TurnSentences.text(e2.kind, e2.payload, :sg) == "Reading: 1.0121 SG"
      assert TurnSentences.text(e2) =~ ~r/^Reading: 3\.\d °P$/
    end

    test "the rule, the bounds and the refusals", ctx do
      batch = brewed!(ctx)

      assert sentence!(Readings.add(batch, %{"ph" => "4.4"}, ctx.user)) =~
               "pH alone isn't a reading"

      assert sentence!(Readings.add(batch, %{}, ctx.user)) == "Enter a gravity or a temperature."

      assert sentence!(
               Readings.add(batch, %{"gravity" => "1.059", "gravity_unit" => "plato"}, ctx.user)
             ) =~
               "switch to SG"

      assert sentence!(
               Readings.add(batch, %{"gravity" => "14.5", "gravity_unit" => "sg"}, ctx.user)
             ) =~
               "switch to °P"

      assert sentence!(Readings.add(batch, %{"temp_f" => "200"}, ctx.user)) =~ "25–120 °F"
      assert sentence!(Readings.add(batch, %{"temp_f" => "68", "ph" => "15"}, ctx.user)) =~ "pH"

      later = DateTime.add(DateTime.utc_now(), 600) |> denver()

      assert sentence!(Readings.add(batch, %{"temp_f" => "68", "at" => later}, ctx.user)) ==
               "The time can't be in the future."

      before = Tasks.today() |> Date.add(-1) |> Date.to_iso8601() |> Kernel.<>(" 08:00")

      assert sentence!(Readings.add(batch, %{"temp_f" => "68", "at" => before}, ctx.user)) =~
               "before brew day"

      # A planned batch: not yet; packaged: never.
      planned =
        plan!(
          ctx.brand,
          ale_template!("Ale p#{System.unique_integer([:positive])}"),
          Date.add(Tasks.today(), 5)
        )

      assert sentence!(Readings.add(planned, %{"temp_f" => "68"}, ctx.user)) =~ "after Brew day"

      {:ok, %{reading: r}} = Readings.add(batch, %{"temp_f" => "68"}, ctx.user)
      reload(batch) |> Ecto.Changeset.change(status: "completed") |> Repo.update!()
      assert sentence!(Readings.add(batch, %{"temp_f" => "68"}, ctx.user)) =~ "packaged"
      assert sentence!(Readings.change(r.id, %{"temp_f" => "66"}, ctx.user)) =~ "packaged"
      assert sentence!(Readings.remove(r.id, %{}, ctx.user)) =~ "packaged"
    end

    test "client_id answers the first; a stale lock_version is a conflict; change and remove are logged",
         ctx do
      batch = brewed!(ctx)
      attrs = %{"temp_f" => "68", "client_id" => "c-1"}
      {:ok, %{reading: r, repeat: false}} = Readings.add(batch, attrs, ctx.user)
      {:ok, %{reading: again, repeat: true}} = Readings.add(batch, attrs, ctx.user)
      assert again.id == r.id

      {:ok, changed} =
        Readings.change(
          r.id,
          %{
            "temp_f" => "66",
            "gravity" => "4",
            "gravity_unit" => "plato",
            "lock_version" => r.lock_version
          },
          ctx.user
        )

      assert changed.lock_version == r.lock_version + 1

      assert {:error, {:stale_reading, _}} =
               Readings.change(
                 r.id,
                 %{"temp_f" => "65", "lock_version" => r.lock_version},
                 ctx.user
               )

      [e] = events(batch, "ferm_reading_changed")
      assert TurnSentences.text(e) =~ "no gravity → 4 °P; 68°F → 66°F"

      {:ok, _} = Readings.remove(r.id, %{"lock_version" => changed.lock_version}, ctx.user)
      [gone] = events(batch, "ferm_reading_removed")
      assert TurnSentences.text(gone) =~ "Removed the reading of"
      assert Readings.list(batch.id) == []
    end
  end

  describe "Set FG (§6.3, L12)" do
    test "from a reading and typed; ABV per L12; history in events; refused once packaged", ctx do
      batch = brewed!(ctx)
      og = Og.ledger(batch).og

      {:ok, %{reading: r}} =
        Readings.add(batch, %{"gravity" => "2.6", "gravity_unit" => "plato"}, ctx.user)

      {:ok, b} = Fg.set(batch, %{"reading_id" => r.id, "note" => "steady 3 days"}, ctx.user)
      assert Decimal.eq?(b.fg_plato, Decimal.new("2.6")) and b.fg_reading_id == r.id
      assert Decimal.to_float(b.fg_abv) == Float.round(Calc.abv(og, 2.6), 1)
      assert b.fg_set_by_id == ctx.user.id

      {:ok, b} = Fg.set(batch, %{"gravity" => "1.0096", "gravity_unit" => "sg"}, ctx.user)
      assert b.fg_reading_id == nil and b.fg_typed_unit == "sg" and b.fg_typed_text == "1.0096"
      assert Decimal.to_float(b.fg_abv) == Float.round(Calc.abv(og, Calc.plato(1.0096)), 1)

      [set] = events(batch, "fg_set")
      [changed] = events(batch, "fg_changed")

      assert TurnSentences.text(set) =~
               ~r/^Set FG 2\.6 °P · \d+\.\d % ABV \(reading \d+\/\d+\) · steady 3 days$/

      assert TurnSentences.text(changed.kind, changed.payload, :sg) =~ ~r/→ 1\.0096 SG/

      assert length(Screen.fg_json(reload(batch)).history) == 2

      assert sentence!(Fg.set(batch, %{}, ctx.user)) == "Pick a reading or enter the FG."
      reload(batch) |> Ecto.Changeset.change(status: "completed") |> Repo.update!()
      assert sentence!(Fg.set(batch, %{"reading_id" => r.id}, ctx.user)) =~ "packaged"
    end
  end

  describe "the Crash reminder and the checks (§6.3, §6.4)" do
    test "checking off the step that starts Crash returns fg_missing until FG is set; never refused",
         ctx do
      batch = brewed!(ctx)
      crash = RockcutApi.Production.default_crash_phase_id()
      assert crash
      step = add_step!(batch, "Set temp", 2, %{"temperature" => "34"})
      Repo.update!(Ecto.Changeset.change(step, phase_id: crash, temperature: 34))

      {:ok, {:preview, p}} = Steps.complete(step.id, %{}, ctx.user, preview: true)
      assert p.fg_missing

      {:ok, done} = Steps.complete(step.id, %{"answer" => "move_only"}, ctx.user)
      assert done.fg_missing

      other = add_step!(batch, "Set temp", 3, %{"temperature" => "34"})
      Repo.update!(Ecto.Changeset.change(other, phase_id: crash, temperature: 34))

      {:ok, %{reading: r}} =
        Readings.add(batch, %{"gravity" => "2.5", "gravity_unit" => "plato"}, ctx.user)

      {:ok, _} = Fg.set(batch, %{"reading_id" => r.id}, ctx.user)
      {:ok, {:preview, p}} = Steps.complete(other.id, %{}, ctx.user, preview: true)
      refute p.fg_missing
    end

    test "Gravity check needs a reading and saves it with the check-off", ctx do
      batch = brewed!(ctx)
      step = add_step!(batch, "Gravity check", 0)
      {:ok, {:preview, p}} = Steps.complete(step.id, %{}, ctx.user, preview: true)
      assert p.needs_reading and p.takes_reading and not p.needs_result

      assert {:error, :reading_required} = Steps.complete(step.id, %{}, ctx.user)

      assert {:error, :reading_required} =
               Steps.complete(step.id, %{"reading" => %{"ph" => "4.4"}}, ctx.user)

      {:ok, done} =
        Steps.complete(
          step.id,
          %{"reading" => %{"gravity" => "3", "gravity_unit" => "plato", "temp_f" => "70"}},
          ctx.user
        )

      assert done.reading_id
      [r] = Readings.list(batch.id)
      assert r.production_step_id == step.id
      [e] = events(batch, "ferm_reading_added")
      assert TurnSentences.text(e) == "Gravity check: 3 °P, 70°F"
    end

    test "FG check: Pass with a reading, Pass with none (latest as context), Fail with a retest",
         ctx do
      batch = brewed!(ctx)
      first = add_step!(batch, "FG check", 0)
      {:ok, {:preview, p}} = Steps.complete(first.id, %{}, ctx.user, preview: true)
      assert p.needs_result and p.takes_reading and not p.needs_reading

      # No reading and no result: the result is required.
      assert {:error, :result_required} = Steps.complete(first.id, %{}, ctx.user)

      {:ok, _} =
        Steps.complete(
          first.id,
          %{"result" => "pass", "reading" => %{"gravity" => "2.5", "gravity_unit" => "plato"}},
          ctx.user
        )

      [e] = events(batch, "fg_check")
      assert TurnSentences.text(e) == "FG check · Pass · 2.5 °P"
      # The FG check's reading is said once, in its own event.
      assert events(batch, "ferm_reading_added") == []
      [r] = Readings.list(batch.id)
      assert r.production_step_id == first.id

      second = add_step!(batch, "FG check", 0)
      {:ok, _} = Steps.complete(second.id, %{"result" => "pass"}, ctx.user)
      [_, e2] = Enum.sort_by(events(batch, "fg_check"), & &1.id)

      assert TurnSentences.text(e2) =~
               ~r/^FG check · Pass · no new reading \(latest 2\.5 °P, \d+\/\d+\)$/

      assert length(Readings.list(batch.id)) == 1
      # It never sets FG on its own (decision 8).
      assert reload(batch).fg_plato == nil

      third = add_step!(batch, "FG check", 0)

      {:ok, done} =
        Steps.complete(
          third.id,
          %{"result" => "fail", "fail_action" => "retest", "retest_days" => "2"},
          ctx.user
        )

      retest = Repo.get!(Step, done.retest_id) |> Repo.preload(:step_type)
      assert retest.step_type.name == "FG check"
      assert retest.due_on == Date.add(Tasks.today(), 2)
      [_, _, e3] = Enum.sort_by(events(batch, "fg_check"), & &1.id)
      assert TurnSentences.text(e3) =~ "FG check · Fail · retest in 2 days · no new reading"
    end

    test "an FG check on a batch with no readings says no new reading", ctx do
      batch = brewed!(ctx)
      step = add_step!(batch, "FG check", 0)
      {:ok, _} = Steps.complete(step.id, %{"result" => "pass"}, ctx.user)
      [e] = events(batch, "fg_check")
      assert TurnSentences.text(e) == "FG check · Pass · no new reading"
    end
  end

  describe "+ Add addition (decision 43; lead decisions 3_1)" do
    test "one turn: a new line, the batch's total, its own link, its need, then Remove", ctx do
      batch = brewed!(ctx)
      step = add_step!(batch, "Addition", 3)

      {:ok, %{key: key, repeat: false}} =
        Added.add(
          batch,
          %{
            "day" => 3,
            "section" => "sugar",
            "product_id" => ctx.dextrose.id,
            "amount_text" => "40",
            "client_id" => "a-1"
          },
          ctx.user
        )

      {:ok, %{repeat: true}} =
        Added.add(
          batch,
          %{
            "day" => 3,
            "section" => "sugar",
            "product_id" => ctx.dextrose.id,
            "amount_text" => "40",
            "client_id" => "a-1"
          },
          ctx.user
        )

      line = Enum.find(Checks.lines(batch), &(&1.key == key))
      assert Decimal.eq?(line.amount, 40) and line.per_turn == [] and line.step_id == step.id
      assert line.added.amount |> Decimal.eq?(40)

      assert Repo.exists?(
               from(l in Link,
                 where: l.batch_id == ^batch.id and l.recipe_day == 3 and l.kind == "other"
               )
             )

      [e] = events(batch, "ferm_added")
      # Lead decisions 6_1 #3: the sentence drops the library's "· None".
      assert TurnSentences.text(e) ==
               "Added #{String.replace_suffix(line.name, " · None", "")} 40 lb to this batch (day 3, Addition)"

      need = RockcutApi.Planning.need(today: Tasks.today())

      [n] =
        for x <- need.entries,
            x.batch_id == batch.id,
            x.item == {:product, ctx.dextrose.id},
            do: x

      assert n.counted and Decimal.eq?(n.amount, 40) and n.use_day == Date.add(Tasks.today(), 3)

      {:ok, _} = Checks.remove(batch, key, ctx.user)
      assert Repo.all(from(a in AddedLine, where: a.batch_id == ^batch.id)) == []
      [gone] = events(batch, "ferm_removed")
      assert TurnSentences.text(gone) =~ "Removed the 40 lb of"
    end

    test "a double batch: the same hop on the recipe line's day is summed into it; Remove takes only the added part",
         ctx do
      batch = brewed!(ctx, 2, 2)
      hop = Enum.find(Checks.lines(batch), &(&1.kind == "dry_hop"))
      assert Decimal.eq?(hop.amount, 3)

      {:ok, %{key: key}} =
        Added.add(
          batch,
          %{
            "day" => 7,
            "section" => "hop_dry",
            "ingredient_id" => ctx.h.citra.id,
            "form" => "T90 Pellet",
            "amount_text" => "1"
          },
          ctx.user
        )

      assert key == hop.key
      line = Enum.find(Checks.lines(batch), &(&1.key == key))

      assert Decimal.eq?(line.amount, 4) and length(line.per_turn) == 2 and
               Decimal.eq?(line.added.amount, 1)

      need = RockcutApi.Planning.need(today: Tasks.today())

      total =
        for(
          x <- need.entries,
          x.batch_id == batch.id,
          x[:ferm_kind] == "dry_hop",
          x.counted,
          do: x.amount
        )
        |> Enum.reduce(&Decimal.add/2)

      assert Decimal.eq?(total, 4)

      {:ok, _} = Checks.remove(batch, key, ctx.user)
      line = Enum.find(Checks.lines(batch), &(&1.key == key))
      assert Decimal.eq?(line.amount, 3) and line.added == nil
    end

    test "a moved step's day takes the recipe line's day; a checked line refuses with the fix",
         ctx do
      batch = brewed!(ctx)
      fdh = named(batch, "FDH")
      Repo.update!(Ecto.Changeset.change(fdh, due_on: Date.add(Tasks.today(), 9)))
      hop = Enum.find(Checks.lines(batch), &(&1.kind == "dry_hop"))

      body = %{
        "section" => "hop_dry",
        "ingredient_id" => ctx.h.citra.id,
        "form" => "T90 Pellet",
        "amount_text" => "1"
      }

      # Day 9 is FDH's (moved from day 7): one line, the recipe's.
      {:ok, %{key: key}} = Added.add(batch, Map.put(body, "day", 9), ctx.user)
      assert key == hop.key

      # Checked (FDH checks itself off today and moves to day 0): refused, with the fix.
      hop = Enum.find(Checks.lines(batch), &(&1.key == key))
      {:ok, _} = Checks.check(batch, %{"lines" => [%{"key" => hop.key}]}, ctx.user)
      msg = sentence!(Added.add(batch, Map.put(body, "day", 0), ctx.user))

      assert msg ==
               "#{hop.name} is already checked on day 0. To record more, use its ⋮ → Correct amount, lot, or time added…"
    end

    test "refused before Brew day, once packaged, and on a parent with parts", ctx do
      batch = brewed!(ctx)

      body = %{
        "day" => 3,
        "section" => "sugar",
        "product_id" => ctx.dextrose.id,
        "amount_text" => "5"
      }

      assert sentence!(Added.add(batch, Map.put(body, "amount_text", ""), ctx.user)) ==
               "Enter the amount."

      assert sentence!(Added.add(batch, Map.put(body, "section", "grist"), ctx.user)) =~
               "what kind"

      Repo.insert!(%RockcutApi.Brewing.Batch{
        brand_id: ctx.brand.id,
        status: "planned",
        split_parent_id: batch.id,
        part_number: 1,
        volume_bbl: Decimal.new(3)
      })

      assert sentence!(Added.add(batch, body, ctx.user)) =~ ~r/^Add it on a part \(#.+\.1\)\.$/

      other = brewed!(ctx)
      reload(other) |> Ecto.Changeset.change(status: "completed") |> Repo.update!()
      assert sentence!(Added.add(other, body, ctx.user)) =~ "packaged"
    end
  end

  describe "the Log (lead decisions 2_1 #2)" do
    test "Gantt check-offs after brew day are merged, newest first, in TurnSentences' words; Brew day isn't",
         ctx do
      batch = brewed!(ctx)
      step = add_step!(batch, "Set temp", 0, %{"temperature" => "58"})
      Repo.update!(Ecto.Changeset.change(step, temperature: 58))
      {:ok, _} = Steps.complete(step.id, %{"answer" => "move_only"}, ctx.user)
      {:ok, _} = Readings.add(batch, %{"temp_f" => "68"}, ctx.user)

      log = Screen.build(reload(batch)).log
      texts = Enum.map(log, & &1.text)
      assert Enum.any?(texts, &(&1 =~ ~r/^Checked off Set temp/))
      refute Enum.any?(texts, &(&1 =~ "Brew day"))
      assert Enum.find(log, &(&1.kind == "step_checked")).by.name == ctx.user.name
      ats = Enum.map(log, &DateTime.to_unix(&1.at))
      assert ats == Enum.sort(ats, :desc)

      # A Gravity check's reading says it once (the reading's event).
      gc = add_step!(batch, "Gravity check", 0)
      {:ok, _} = Steps.complete(gc.id, %{"reading" => %{"temp_f" => "67"}}, ctx.user)
      log = Screen.build(reload(batch)).log
      assert Enum.count(log, &(&1.text =~ "Gravity check")) == 1
    end
  end

  defp denver(dt) do
    dt
    |> DateTime.shift_zone!(RockcutApi.Scheduling.Recurrence.zone())
    |> Calendar.strftime("%Y-%m-%d %H:%M")
  end
end
