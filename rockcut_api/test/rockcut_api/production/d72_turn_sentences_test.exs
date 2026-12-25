defmodule RockcutApi.Production.D72TurnSentencesTest do
  @moduledoc """
  D72 Stop 0 (tasks 7097, 7098, 7101; spec decisions 27–30):
  `Production.TurnSentences`, the one writer of a turn event's sentence.

    * the sentences D66's vitest checked in `eventText` (moved here);
    * 7097: a correction names only what changed (lot only, amount only,
      both); one that changes nothing writes no event; a turn screen
      Change… keeps each field's before and after, and a no-op writes none;
    * 7098: °P as typed (14.22, 14.2) in History, the batch Log and the Brew
      Log;
    * 7101: the stale 409 names the line's newest event and its time, after
      a change and after a check.

  Made-up `[TEST]` recipes and stock only.
  """
  use RockcutApiWeb.ConnCase, async: false

  import Ecto.Query
  import RockcutApi.PersonaFixtures, except: [reload: 1]
  import RockcutApi.ProductionFixtures

  alias RockcutApi.{IngredientFixtures, RecipeFixtures, Recipes, Repo, Tasks}
  alias RockcutApi.Brewing.BrewTurn
  alias RockcutApi.Production.{BatchLog, BrewDay, BrewTurnReading, TurnBrewLog, TurnEvent}
  alias RockcutApi.Production.TurnSentences, as: S

  describe "the sentences (pure)" do
    test "D66's History words, moved from the UI" do
      assert S.text("handed_over", %{from: "Ana", to: "Ben"}) == "Handed over from Ana to Ben"
      assert S.text("started", %{recipe: "Recipe A 1.0"}) == "Started turn on Recipe A 1.0"
      assert S.text("reading", %{key: "strike_ph", old: nil, new: "5.4"}) == "Strike pH: 5.4"
      assert S.text("reading", %{key: "preboil_ph", new: "5.2"}) == "Pre-boil pH: 5.2"
      assert S.text("reading", %{key: "rest_1", new: "09:15"}) == "Rest 1: 09:15"

      assert S.text("reading", %{key: "rest_2_temp", new: "152", unit: "f"}) ==
               "Rest 2 temp: 152 °F"

      assert S.text("reading_cleared", %{key: "fill_6_grant_ph", old: "5.3"}) ==
               "Cleared 6 bbl · Grant pH (was 5.3)"

      assert S.text("reading", %{key: "fill_6_grant_gravity", new: "1.058", unit: "sg"}) =~
               ~r/^6 bbl · Grant gravity: /

      assert S.text("changed", %{
               line_id: 3,
               scope: "turn",
               line: "Cascade T90",
               text: "2 → 3 lb, Whirlpool"
             }) == "Changed Cascade T90: 2 → 3 lb, Whirlpool (this turn)"

      assert S.text("changed", %{line_id: 3, scope: "remaining"}) ==
               "Changed a line (all remaining turns)"

      p = %{source: "brink", strain: "US-05", lb: "30", brink: "YB2"}
      assert S.text("pitched", p) == "Pitched 30 lb US-05 from YB2"

      assert S.text("pitch_removed", %{p | source: "none"}) ==
               "Removed the pitch: 30 lb US-05 (Yeast source needed)"

      assert S.text("pitch_corrected", %{old: p, new: %{p | lb: "25"}}) ==
               "Changed the pitch: 30 lb US-05 from YB2 → 25 lb US-05 from YB2"

      assert S.text("source_linked", %{
               source: "lot",
               strain: "WLP001",
               quantity: "2",
               unit: "pouches",
               lot: "Y-3"
             }) == "Linked a source: 2 pouches WLP001 from Y-3"

      assert S.text("notes", %{old: nil, new: "Slow lauter"}) == "Notes: Slow lauter"
      assert S.text("notes", %{old: "x", new: nil}) == "Cleared the notes"

      assert S.text("checked", %{
               line: "Hop A T90 Pellet",
               amount: "2",
               unit: "lb",
               lots: [%{lot_number: "HA3", amount: "2"}],
               source_needed: "0"
             }) == "Checked Hop A T90 Pellet: 2 lb (2 from HA3)"
    end

    test "7097: a correction names the lot, the amount, or both" do
      ha1 = %{lot_number: "HA1", amount: "1"}
      ha2 = %{lot_number: "HA2", amount: "0.5"}
      ha2_all = %{lot_number: "HA2", amount: "1.5"}
      ha2_2 = %{lot_number: "HA2", amount: "2"}
      old = %{amount: "1.5", unit: "lb", lots: [ha1, ha2]}

      assert S.text("corrected", %{line: "Hop A", old: old, new: %{old | lots: [ha2_all]}}) ==
               "Changed Hop A lot: HA1 1 + HA2 0.5 → HA2 (1.5 lb)"

      one = %{amount: "1.5", unit: "lb", lots: [ha2_all]}

      assert S.text("corrected", %{
               line: "Hop A",
               old: one,
               new: %{one | amount: "2", lots: [ha2_2]}
             }) ==
               "Changed Hop A: 1.5 → 2 lb (HA2)"

      assert S.text("corrected", %{
               line: "Hop A",
               old: old,
               new: %{amount: "2", unit: "lb", lots: [ha2_2]}
             }) ==
               "Changed Hop A: 1.5 lb HA1 + HA2 → 2 lb HA2"

      refute S.changed?(one, one)
      assert S.changed?(old, %{old | lots: [ha2_all]})
      # D66's old wording for an old event that changed nothing.
      assert S.text("corrected", %{
               line: "Pilsner",
               old: %{amount: "345"},
               new: %{amount: "330", unit: "lb"}
             }) ==
               "Changed Pilsner: 345 → 330 lb"
    end

    test "7097: a turn screen Change… names each field's before and after; nothing changed is nil" do
      before = %{
        name: "Hop B T90 Pellet",
        planned: Decimal.new("1.5"),
        unit: "lb",
        lot_number: "HB1",
        use: "boil",
        minutes: Decimal.new(60)
      }

      after_ = %{
        before
        | name: "Hop A T90 Pellet",
          use: "whirlpool",
          minutes: Decimal.new(20),
          lot_number: nil
      }

      {b, a} = S.change_fields(before, after_)
      refute Map.has_key?(a, "amount")

      assert S.text("changed", %{line: "Hop B T90 Pellet", scope: "turn", before: b, after: a}) ==
               "Changed Hop B T90 Pellet: now Hop A T90 Pellet, lot HB1 → none, Boil → Whirlpool, 60 → 20 min (this turn)"

      {b, a} = S.change_fields(before, %{before | planned: Decimal.new(2)})

      assert S.text("changed", %{line: "Hop B T90 Pellet", scope: "turn", before: b, after: a}) ==
               "Changed Hop B T90 Pellet: 1.5 → 2 lb (this turn)"

      assert S.change_fields(before, before) == nil
    end

    test "D72 Stop 6c gap 21: an event stored grouped (Stop 6b) still reads whole" do
      assert S.text("changed", %{
               line: "Malt",
               scope: "turn",
               before: %{amount: "390", unit: "lb"},
               after: %{amount: "1,250", unit: "lb"}
             }) == "Changed Malt: 390 → 1,250 lb (this turn)"

      assert S.text("changed", %{
               line: "Gypsum",
               scope: "turn",
               before: %{amount: "1250", unit: "g"},
               after: %{amount: "12500", unit: "g"}
             }) == "Changed Gypsum: 1,250 → 12,500 g (this turn)"
    end

    test "7098: °P with the decimals typed; without them, one" do
      sg = fn p -> p |> RockcutApi.Recipes.Calc.sg() |> Float.round(6) |> Float.to_string() end

      assert S.text("reading", %{key: "og", new: sg.(14.22), unit: "sg", decimals: 2}) =~
               ~r/^OG: 14\.22 °P \(1\.05\d\)$/

      assert S.text("reading", %{key: "og", new: sg.(14.2), unit: "sg", decimals: 1}) =~
               ~r/^OG: 14\.2 °P/

      assert S.text("reading", %{key: "og", new: sg.(14.22), unit: "sg"}) =~ ~r/^OG: 14\.2 °P/

      assert S.text("reading", %{key: "knockout_ph", new: "5.3", decimals: 2}) ==
               "Knockout pH: 5.30"

      assert S.decimals("14.22") == 2 and S.decimals("14") == 0 and S.decimals("14.2") == 1
    end

    test "7094: the bittering answers" do
      assert S.text("bittering", %{
               answer: "yes",
               draft: "Draft 2",
               line: "Hop A T90 Pellet",
               lb: "2",
               was: "1.5"
             }) ==
               "Bittering default: made Draft 2 (Hop A T90 Pellet 2 lb, was 1.5 lb)"

      assert S.text("bittering", %{answer: "no", was: "1.5"}) == "Bittering default: kept 1.5 lb"
    end
  end

  describe "on a turn" do
    setup do
      p = personas(~w(owner brewer1 brewer2))
      c = IngredientFixtures.grain_catalog!()
      h = IngredientFixtures.hop_catalog!(c)
      IngredientFixtures.stocked_lot!(c.product, ~D[2026-01-05], "2000", "G-1")
      ha1 = IngredientFixtures.hop_lot!(h.hop_product, ~D[2026-01-05], "1", "12.0", "HA1")
      ha2 = IngredientFixtures.hop_lot!(h.hop_product, ~D[2026-02-05], "20", "12.0", "HA2")
      brand = brand!("[TEST] Sentences brand")
      recipe = RecipeFixtures.recipe!(brand, %{name: "[TEST] Sentences"})
      draft = RecipeFixtures.version!(recipe)

      RecipeFixtures.line!(draft, %{
        section: "hop_brew_day",
        ingredient_id: h.citra.id,
        form: "T90 Pellet",
        amount: Decimal.new("1.5"),
        amount_text: "1.5",
        unit: "lb",
        use: "boil",
        minutes: 60
      })

      {:ok, v} = Recipes.publish(draft.id, "minor", p["owner"])

      batch =
        plan!(brand, ale_template!(), Tasks.today(), %{
          "recipe_version_id" => v.id,
          "turns" => "2",
          "volume_bbl" => "14"
        })

      {:ok, {_t, _}} = BrewDay.start_turn(batch, 1, %{}, p["brewer1"])
      %{p: p, user: p["brewer1"], batch: batch, ha1: ha1, ha2: ha2}
    end

    defp turn(batch, n), do: Repo.get_by!(BrewTurn, batch_id: batch.id, turn_number: n)

    defp hop(batch) do
      {_r, [l], _} = BrewDay.turn_lines(reload(batch), turn(batch, 1))
      l
    end

    defp events(batch, kind),
      do:
        Repo.all(
          from(e in TurnEvent,
            where: e.brew_turn_id == ^turn(batch, 1).id and e.kind == ^kind,
            order_by: e.id
          )
        )

    defp base(batch), do: "/api/production/batches/#{batch.id}/turns/1"

    test "a lot-only correction says the lots; the same values again write no line", ctx do
      {:ok, %{check: c}} =
        BrewDay.check(
          reload(ctx.batch),
          1,
          %{line_id: hop(ctx.batch).batch_line_id, amount: "1.5"},
          ctx.user
        )

      # HA1 had 1 lb: it spilled into HA2.
      assert length(c.movements) == 2

      {:ok, %{check: c2}} =
        BrewDay.correct(
          c.id,
          %{
            "amount" => "1.5",
            "lots" => [%{"lot_id" => ctx.ha2.id, "amount" => "1.5"}],
            "lock_version" => c.lock_version
          },
          ctx.user
        )

      [e] = events(ctx.batch, "corrected")
      assert S.text(e) == "Changed Citra T90 Pellet lot: HA1 1 + HA2 0.5 → HA2 (1.5 lb)"
      assert e.payload["line_id"] == hop(ctx.batch).batch_line_id

      {:ok, _} =
        BrewDay.correct(
          c2.id,
          %{
            "amount" => "1.5",
            "lots" => [%{"lot_id" => ctx.ha2.id, "amount" => "1.5"}],
            "lock_version" => c2.lock_version
          },
          ctx.user
        )

      assert length(events(ctx.batch, "corrected")) == 1

      # The History and the batch Log say the same sentence.
      history =
        call(ctx.user, :get, base(ctx.batch)) |> json_response(200) |> get_in(["data", "history"])

      assert Enum.find(history, &(&1["kind"] == "corrected"))["text"] == S.text(e)
      log = BatchLog.timeline(ctx.batch.id)
      assert Enum.find(log, &(&1.kind == "corrected")).text == S.text(e)
    end

    test "D72 Stop 6c gap 25: an amount-only correction of a split check keeps the split, scaled; a lot short of its share is refused",
         ctx do
      {:ok, %{check: c}} =
        BrewDay.check(
          reload(ctx.batch),
          1,
          %{line_id: hop(ctx.batch).batch_line_id, amount: "1.5"},
          ctx.user
        )

      # HA1 had 1 lb: 1 from HA1, 0.5 from HA2.
      by_lot = fn check ->
        check.movements
        |> Enum.map(
          &{&1.lot.lot_number, Decimal.negate(&1.quantity) |> Decimal.to_string(:normal)}
        )
        |> Enum.sort()
      end

      on_hand = fn lot ->
        RockcutApi.Ingredients.Locations.on_hand([lot.id])[lot.id]
        |> Map.values()
        |> Enum.reduce(&Decimal.add/2)
      end

      ha2_before = on_hand.(ctx.ha2)

      # 1.5 → 1.1 lb: HA2 0.5 × 1.1/1.5 = 0.3667 → 0.37 (the line's 2 places); HA1, drawn most, the rest.
      {:ok, %{check: c2}} =
        BrewDay.correct(c.id, %{"amount" => "1.1", "lock_version" => c.lock_version}, ctx.user)

      assert by_lot.(c2) == [{"HA1", "0.73"}, {"HA2", "0.37"}]
      assert Decimal.eq?(c2.source_needed, 0)
      assert Decimal.eq?(on_hand.(ctx.ha2), Decimal.add(ha2_before, Decimal.new("0.13")))
      [e] = events(ctx.batch, "corrected")
      assert S.text(e) == "Changed Citra T90 Pellet: 1.5 lb HA1 + HA2 → 1.1 lb HA1 + HA2"

      # 1.1 → 3 lb: HA1's share (3 − HA2's 1.01 = 1.99) is more than its 1 lb. Refused; nothing moves.
      assert {:error, {:invalid, %{base: [msg]}}} =
               BrewDay.correct(
                 c2.id,
                 %{"amount" => "3", "lock_version" => c2.lock_version},
                 ctx.user
               )

      assert msg =~
               "Lot HA1 has 1 lb on hand, less than its share of the new amount (1.99 lb). Pick the lot to draw from."

      again =
        Repo.get!(RockcutApi.Production.BrewTurnCheck, c2.id) |> Repo.preload(movements: :lot)

      assert by_lot.(again) == [{"HA1", "0.73"}, {"HA2", "0.37"}]

      # Picking a lot takes it all from that lot, as before.
      {:ok, %{check: c3}} =
        BrewDay.correct(
          c2.id,
          %{
            "amount" => "3",
            "lots" => [%{"lot_id" => ctx.ha2.id, "amount" => "3"}],
            "lock_version" => c2.lock_version
          },
          ctx.user
        )

      assert by_lot.(c3) == [{"HA2", "3"}]
    end

    test "D72 Stop 6c gap 25: the scaled shares, pure" do
      mk = fn amount, unit, parts ->
        %RockcutApi.Production.BrewTurnCheck{
          amount: Decimal.new(amount),
          unit: unit,
          movements:
            for(
              {lot, q, id} <- parts,
              do: %{lot_id: lot, id: id, quantity: Decimal.negate(Decimal.new(q))}
            )
        }
      end

      shares = fn check, amount ->
        for s <- BrewDay.scaled_split(check, Decimal.new(amount)), do: {s["lot_id"], s["amount"]}
      end

      # QA's 0.3 HA1 + 0.7 HA2 → 1.1: 0.33 + 0.77; 0.49 + 0.51 → 1.2: 0.59 + 0.61 (the rest on HA2).
      assert shares.(mk.("1", "lb", [{1, "0.3", 10}, {2, "0.7", 11}]), "1.1") == [
               {1, "0.33"},
               {2, "0.77"}
             ]

      assert shares.(mk.("1", "lb", [{1, "0.49", 10}, {2, "0.51", 11}]), "1.2") == [
               {1, "0.59"},
               {2, "0.61"}
             ]

      # A third of 1 lb each, to 2 lb: 0.67 + 0.67, the rest (0.66) on the first drawn most.
      assert shares.(
               mk.("1", "lb", [{1, "0.3334", 10}, {2, "0.3333", 11}, {3, "0.3333", 12}]),
               "2"
             ) ==
               [{1, "0.66"}, {2, "0.67"}, {3, "0.67"}]

      # Two movements from one lot (two locations) count as one share; counted units are whole.
      assert shares.(mk.("6", "pitchables", [{1, "2", 10}, {1, "1", 11}, {2, "3", 12}]), "4") == [
               {1, "2"},
               {2, "2"}
             ]

      # Source needed scales too: 1 lb with 0.5 drawn → 2 lb draws 1.
      assert shares.(mk.("1", "lb", [{1, "0.2", 10}, {2, "0.3", 11}]), "2") == [
               {1, "0.4"},
               {2, "0.6"}
             ]

      # One lot: as before (nil).
      assert BrewDay.scaled_split(mk.("1", "lb", [{1, "1", 10}]), Decimal.new(2)) == nil
    end

    test "Change… that changes nothing writes no line; a real change keeps before and after",
         ctx do
      l = hop(ctx.batch)
      path = base(ctx.batch) <> "/lines/#{l.batch_line_id}"

      call(ctx.user, :patch, path, %{scope: "turn", amount_text: "1.5"}) |> json_response(200)
      assert events(ctx.batch, "changed") == []

      call(ctx.user, :patch, path, %{scope: "turn", amount_text: "2"}) |> json_response(200)
      [e] = events(ctx.batch, "changed")
      assert e.payload["before"] == %{"amount" => "1.5", "unit" => "lb"}
      assert e.payload["after"] == %{"amount" => "2", "unit" => "lb"}
      assert S.text(e) == "Changed Citra T90 Pellet: 1.5 → 2 lb (this turn)"
    end

    test "D72 Stop 6c gap 21: Change… to 1,250 and 9,500 (12,500 lb is over a line's 10,000) stores plain numbers and logs them grouped",
         ctx do
      l = hop(ctx.batch)
      path = base(ctx.batch) <> "/lines/#{l.batch_line_id}"

      call(ctx.user, :patch, path, %{scope: "turn", amount_text: "1250"}) |> json_response(200)
      call(ctx.user, :patch, path, %{scope: "turn", amount_text: "9500"}) |> json_response(200)
      [e1, e2] = events(ctx.batch, "changed")

      assert e1.payload["after"] == %{"amount" => "1250", "unit" => "lb"}
      assert e2.payload["before"] == %{"amount" => "1250", "unit" => "lb"}
      assert e2.payload["after"] == %{"amount" => "9500", "unit" => "lb"}
      assert S.text(e1) == "Changed Citra T90 Pellet: 1.5 → 1,250 lb (this turn)"
      assert S.text(e2) == "Changed Citra T90 Pellet: 1,250 → 9,500 lb (this turn)"

      # The History (the Turn log reads it) and the batch Log say the same.
      history =
        call(ctx.user, :get, base(ctx.batch)) |> json_response(200) |> get_in(["data", "history"])

      texts = for h <- history, h["kind"] == "changed", do: h["text"]
      assert S.text(e1) in texts and S.text(e2) in texts
      log = for x <- BatchLog.timeline(ctx.batch.id), x.kind == "changed", do: x.text
      assert S.text(e1) in log and S.text(e2) in log
    end

    test "°P typed 14.22 and 14.2: History, the batch Log and the Brew Log show them as typed",
         ctx do
      {:ok, _} =
        BrewDay.set_reading(
          reload(ctx.batch),
          1,
          %{key: "og", value: "14.22", unit: "plato"},
          ctx.user
        )

      r = Repo.get_by!(BrewTurnReading, brew_turn_id: turn(ctx.batch, 1).id, key: "og")
      assert r.decimals == 2

      [e] = events(ctx.batch, "reading")
      assert S.text(e) =~ ~r/^OG: 14\.22 °P/

      assert Enum.find(BatchLog.timeline(ctx.batch.id), &(&1.kind == "reading")).text =~
               "14.22 °P"

      %{sheet: sheet} = TurnBrewLog.build(reload(ctx.batch), turn(ctx.batch, 1))

      assert Enum.find(sheet.steps, &(&1[:keys] == ["og", "knockout_ph"]))[:values] |> hd() ==
               "14.22 °P"

      {:ok, _} =
        BrewDay.set_reading(
          reload(ctx.batch),
          1,
          %{key: "og", value: "14.2", unit: "plato", lock_version: r.lock_version},
          ctx.user
        )

      [_, e2] = events(ctx.batch, "reading")
      assert S.text(e2) =~ ~r/^OG: 14\.22 °P \(1\.\d+\) → 14\.2 °P/
      %{sheet: sheet} = TurnBrewLog.build(reload(ctx.batch), turn(ctx.batch, 1))

      assert Enum.find(sheet.steps, &(&1[:keys] == ["og", "knockout_ph"]))[:values] |> hd() ==
               "14.2 °P"
    end

    # D72 Stop 6b gap 12: SG typed is SG shown, as typed, everywhere it is written down.
    test "SG typed 1.0577: History, the batch Log and the Brew Log show 1.0577; °P then SG; no unit as before",
         ctx do
      {:ok, _} =
        BrewDay.set_reading(
          reload(ctx.batch),
          1,
          %{key: "og", value: "14.22", unit: "plato"},
          ctx.user
        )

      r = Repo.get_by!(BrewTurnReading, brew_turn_id: turn(ctx.batch, 1).id, key: "og")
      assert r.typed_unit == "plato"

      {:ok, _} =
        BrewDay.set_reading(
          reload(ctx.batch),
          1,
          %{key: "og", value: "1.0577", unit: "sg", lock_version: r.lock_version},
          ctx.user
        )

      r = Repo.get_by!(BrewTurnReading, brew_turn_id: turn(ctx.batch, 1).id, key: "og")
      assert {r.typed_unit, r.decimals} == {"sg", 4}

      [_, e] = events(ctx.batch, "reading")
      assert S.text(e) == "OG: 14.22 °P (1.058) → 1.0577 (14.2 °P)"

      assert Enum.find(BatchLog.timeline(ctx.batch.id), &(&1.text =~ "→ 1.0577")).text =~
               "1.0577 (14.2 °P)"

      %{sheet: sheet} = TurnBrewLog.build(reload(ctx.batch), turn(ctx.batch, 1))

      assert Enum.find(sheet.steps, &(&1[:keys] == ["og", "knockout_ph"]))[:values] |> hd() ==
               "1.0577 SG"

      # Cleared: "was" in SG as typed.
      {:ok, _} =
        BrewDay.set_reading(
          reload(ctx.batch),
          1,
          %{key: "og", value: "", lock_version: r.lock_version},
          ctx.user
        )

      [c] = events(ctx.batch, "reading_cleared")
      assert S.text(c) == "Cleared OG (was 1.0577 (14.2 °P))"

      # No unit sent (an API caller's 6 places): °P, as before.
      {:ok, _} =
        BrewDay.set_reading(reload(ctx.batch), 1, %{key: "og", value: "1.057700"}, ctx.user)

      r = Repo.get_by!(BrewTurnReading, brew_turn_id: turn(ctx.batch, 1).id, key: "og")
      assert {r.typed_unit, r.decimals} == {nil, nil}
      assert S.text(List.last(events(ctx.batch, "reading"))) == "OG: 14.2 °P (1.058)"
    end

    test "the stale sentence names the line's newest event: after a check, after a correction",
         ctx do
      l = hop(ctx.batch)

      shown =
        Map.take(
          screen_line(ctx, l.batch_line_id),
          ~w(amount_text preferred_lot_id minutes product_id ingredient_id form use)
        )

      # brewer1 changes the line; brewer2's Change… from the old screen is stale.
      call(ctx.user, :patch, base(ctx.batch) <> "/lines/#{l.batch_line_id}", %{
        scope: "turn",
        amount_text: "2",
        previous: shown
      })
      |> json_response(200)

      Repo.update_all(from(e in TurnEvent, where: e.kind == "changed"),
        set: [at: ~U[2026-12-22 05:00:00Z]]
      )

      assert %{"message" => msg} =
               call(ctx.p["brewer2"], :patch, base(ctx.batch) <> "/lines/#{l.batch_line_id}", %{
                 scope: "turn",
                 amount_text: "3",
                 previous: shown
               })
               |> json_response(409)

      assert msg == "#{ctx.user.name} changed this line at 22:00. It shows what it is now."

      # A check, then brewer1 corrects it at 22:10; brewer2's correction with the old lock is stale.
      {:ok, %{check: c}} =
        BrewDay.check(reload(ctx.batch), 1, %{line_id: l.batch_line_id, amount: "2"}, ctx.user)

      Repo.update_all(from(e in TurnEvent, where: e.kind == "checked"),
        set: [at: ~U[2026-12-22 05:05:00Z]]
      )

      assert %{"message" => checked_msg} =
               call(ctx.p["brewer2"], :post, base(ctx.batch) <> "/checks", %{
                 line_id: l.batch_line_id,
                 amount: "2"
               })
               |> json_response(409)

      assert checked_msg ==
               "#{ctx.user.name} checked this line at 22:05. It shows what it is now."

      {:ok, _} =
        BrewDay.correct(c.id, %{"amount" => "1.8", "lock_version" => c.lock_version}, ctx.user)

      Repo.update_all(from(e in TurnEvent, where: e.kind == "corrected"),
        set: [at: ~U[2026-12-22 05:10:00Z]]
      )

      assert %{"message" => msg2} =
               call(ctx.p["brewer2"], :patch, "/api/production/turn_checks/#{c.id}", %{
                 amount: "1.9",
                 lock_version: c.lock_version
               })
               |> json_response(409)

      assert msg2 == "#{ctx.user.name} changed this line at 22:10. It shows what it is now."
    end

    defp screen_line(ctx, id) do
      call(ctx.user, :get, base(ctx.batch))
      |> json_response(200)
      |> get_in(["data", "lines"])
      |> Enum.find(&(&1["id"] == id))
    end
  end
end
