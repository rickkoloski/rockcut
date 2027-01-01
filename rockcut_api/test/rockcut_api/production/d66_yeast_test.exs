defmodule RockcutApi.Production.D66YeastTest do
  @moduledoc """
  D66 Stop 4 (spec §7, §15 "Yeast"; decisions 15, 22–24; L3, L10, L19): the
  pitch on a turn from a brink, a lot or no record (Yeast source needed),
  the pitch size, remove and correct through D64's rules, Link a source,
  Add yeast by hand with backdating and the draw-down question, Undo start,
  the turn's notes, the device with a staff code, and the schedule's flag.

  Made-up `[TEST]` strains, brinks, lots and recipes only.
  """
  use RockcutApiWeb.ConnCase, async: false

  import Ecto.Query
  import RockcutApi.PersonaFixtures, except: [reload: 1]
  import RockcutApi.ProductionFixtures

  alias RockcutApi.{AccountsFixtures, IngredientFixtures, RecipeFixtures, Recipes, Repo}
  alias RockcutApi.{BrewerySettings, StaffCodes, Tasks}
  alias RockcutApi.Brewing.BrewTurn
  alias RockcutApi.Ingredients.{Inventory, Movement}
  alias RockcutApi.Production.{BrewDay, BrewTurnPitch, Schedule, TurnEvent, TurnPitches}
  alias RockcutApi.Recipes.{BrewLog, Ledger}
  alias RockcutApi.Yeast.{Counts, Entry, Harvest, Harvests}

  setup do
    p = personas(~w(owner breweryMgr brewer1 brewer2 bartender1))
    c = IngredientFixtures.grain_catalog!()
    y = IngredientFixtures.yeast_catalog!()
    us05 = IngredientFixtures.yeast_product!(y.chico, y.fermentis, "[TEST] US-05")

    other =
      IngredientFixtures.yeast_product!(y.california, y.white_labs, "[TEST] WLP001", "Liquid")

    IngredientFixtures.stocked_lot!(c.product, ~D[2026-01-05], "2000", "G-1")

    brand = brand!("[TEST] Yeast brand")

    a = version!(brand, "[TEST] Yeast A", c, us05, 315, p["owner"])
    b = version!(brand, "[TEST] Yeast B", c, us05, 400, p["owner"])

    mgr = p["breweryMgr"]
    {:ok, _} = StaffCodes.set(p["brewer1"], "1111", mgr)
    {:ok, _} = StaffCodes.set(p["brewer2"], "2222", mgr)
    {:ok, _} = StaffCodes.set(p["bartender1"], "3333", p["owner"])

    %{
      p: p,
      user: p["brewer1"],
      c: c,
      y: y,
      us05: us05,
      other: other,
      brand: brand,
      a: a,
      b: b,
      template: ale_template!(),
      today: Tasks.today()
    }
  end

  defp version!(brand, name, c, yeast, lb, owner) do
    recipe = RecipeFixtures.recipe!(brand, %{name: name})
    draft = RecipeFixtures.version!(recipe)

    RecipeFixtures.line!(draft, %{
      section: "grist",
      product_id: c.product.id,
      amount: lb,
      amount_text: "#{lb}",
      unit: "lb",
      use: "mash"
    })

    RecipeFixtures.line!(draft, %{
      section: "yeast",
      product_id: yeast.id,
      use: "pitch",
      pitch_rate: Decimal.new("1.5")
    })

    {:ok, v} = Recipes.publish(draft.id, "minor", owner)
    v
  end

  defp plan(ctx, extra \\ %{}) do
    plan!(
      ctx.brand,
      ctx.template,
      Tasks.today(),
      Map.merge(%{"recipe_version_id" => ctx.a.id, "turns" => "2", "volume_bbl" => "14"}, extra)
    )
  end

  defp start!(batch, n, user, attrs \\ %{}) do
    {:ok, {turn, _}} = BrewDay.start_turn(reload(batch), n, attrs, user)
    turn
  end

  defp turn(batch, n), do: Repo.get_by!(BrewTurn, batch_id: batch.id, turn_number: n)

  # A brink with `lb` of US-05 harvested `days_ago`, counted `count_days_ago` at `millions`.
  defp filled_brink!(ctx, name, lb, days_ago, count \\ nil) do
    brink = IngredientFixtures.brink!(name)
    source = IngredientFixtures.batch!("T#{System.unique_integer([:positive])}", "completed")

    {:ok, _} =
      Harvests.harvest(
        %{
          "brink_id" => brink.id,
          "lb" => "#{lb}",
          "occurred_on" => Date.to_iso8601(Date.add(ctx.today, -days_ago)),
          "batch_id" => source.id,
          "product_ids" => [ctx.us05.id],
          "generation" => 2
        },
        ctx.user
      )

    case count do
      {count_days_ago, millions} ->
        {:ok, _} =
          Counts.create(
            %{
              "brink_id" => brink.id,
              "counted_on" => Date.to_iso8601(Date.add(ctx.today, -count_days_ago)),
              "viable_millions_per_ml" => "#{millions}",
              "viability_pct" => "95"
            },
            ctx.user
          )

      nil ->
        :ok
    end

    brink
  end

  defp on_hand(brink), do: Harvests.open_record(brink.id) |> Harvests.on_hand()

  # A Liquid lot of `product` with `qty` pitchables at `pitch_bbl` each.
  defp pitchable_lot!(product, qty, pitch_bbl, number) do
    lot = IngredientFixtures.stocked_lot!(product, ~D[2026-01-05], "#{qty}", number)

    Repo.insert!(%RockcutApi.Ingredients.LotFeatureValue{
      lot_id: lot.id,
      feature_type_id: IngredientFixtures.feature_type!("pitch_bbl").id,
      value: Decimal.new(pitch_bbl)
    })

    lot
  end

  defp lot_on_hand(lot), do: Inventory.on_hand_by_lot([lot.id])[lot.id]

  defp pitch!(batch, n, attrs, user) do
    {:ok, %{pitch: p}} = BrewDay.pitch(reload(batch), n, attrs, user)
    p
  end

  defp events(batch, n, kind),
    do:
      Repo.all(
        from(e in TurnEvent,
          where: e.brew_turn_id == ^turn(batch, n).id and e.kind == ^kind
        )
      )

  describe "pitch (§7.1, decisions 22, 23)" do
    test "from a brink: D64's pitch with the batch, the entry named, on hand drops", ctx do
      brink = filled_brink!(ctx, "[TEST] YB-A", 40, 5, {2, 1410})
      batch = plan(ctx)
      start!(batch, 1, ctx.user)

      p =
        pitch!(
          batch,
          1,
          %{source: "brink", brink_id: brink.id, product_id: ctx.us05.id, lb: "30"},
          ctx.user
        )

      assert p.source == "brink" and Decimal.equal?(p.lb, 30)
      assert Decimal.equal?(on_hand(brink), 10)
      entry = Repo.get!(Entry, p.yeast_entry_id)
      assert entry.kind == "pitched" and entry.batch_id == batch.id
      assert entry.occurred_on == ctx.today
      # The cells it gave: 30 lb ÷ 8.8 lb/gal at the count on the day.
      expected = Ledger.slurry_cells(30, 1410, BrewerySettings.get().slurry_density_lb_per_gal)
      assert_in_delta Decimal.to_float(p.cells_billions), expected, 0.01

      assert [%{payload: %{"source" => "brink", "brink" => "[TEST] YB-A"}}] =
               events(batch, 1, "pitched")
    end

    test "from a brink: D64's refusals stand (more than on hand)", ctx do
      brink = filled_brink!(ctx, "[TEST] YB-B", 10, 5)
      batch = plan(ctx)
      start!(batch, 1, ctx.user)

      assert {:error, {:invalid, %{base: ["[TEST] YB-B has 10 lb"]}}} =
               BrewDay.pitch(
                 reload(batch),
                 1,
                 %{source: "brink", brink_id: brink.id, lb: "12"},
                 ctx.user
               )

      assert Repo.aggregate(BrewTurnPitch, :count) == 0
    end

    test "from a lot: whole pitchables through Inventory.pitch, the movements name the pitch",
         ctx do
      lot = pitchable_lot!(ctx.other, 6, "10", "Y-3")
      batch = plan(ctx)
      start!(batch, 1, ctx.user)

      p = pitch!(batch, 1, %{source: "lot", lot_id: lot.id, quantity: "2"}, ctx.user)
      assert p.source == "lot" and p.product_id == ctx.other.id
      assert Decimal.equal?(lot_on_hand(lot), 4)

      [m] = Repo.all(from(m in Movement, where: m.brew_turn_pitch_id == ^p.id))
      assert m.kind == "used" and m.batch_id == batch.id and Decimal.equal?(m.quantity, -2)

      assert {:error, {:invalid, %{base: ["Enter a whole number."]}}} =
               BrewDay.pitch(
                 reload(batch),
                 1,
                 %{source: "lot", lot_id: lot.id, quantity: "1.5"},
                 ctx.user
               )
    end

    test "no record: saved with the strain and amount, Yeast source needed, nothing drawn", ctx do
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      before = Repo.aggregate(Movement, :count)

      p = pitch!(batch, 1, %{source: "none", product_id: ctx.us05.id, lb: "25"}, ctx.user)
      assert p.source == "none" and p.product_id == ctx.us05.id
      assert Repo.aggregate(Movement, :count) == before
      assert Repo.aggregate(Entry, :count, :id) == 0
      assert TurnPitches.source_needed_ids([batch.id]) == MapSet.new([batch.id])
      assert TurnPitches.pitch_json(p).source_needed

      assert {:error, {:invalid, %{base: ["Pick the strain."]}}} =
               BrewDay.pitch(reload(batch), 1, %{source: "none", lb: "25"}, ctx.user)
    end

    test "a repeated client id answers the first pitch (one entry)", ctx do
      brink = filled_brink!(ctx, "[TEST] YB-C", 40, 5)
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      attrs = %{source: "brink", brink_id: brink.id, lb: "5", client_id: Ecto.UUID.generate()}

      {:ok, %{pitch: a, repeat: false}} = BrewDay.pitch(reload(batch), 1, attrs, ctx.user)
      {:ok, %{pitch: b, repeat: true}} = BrewDay.pitch(reload(batch), 1, attrs, ctx.user)
      assert a.id == b.id
      assert Decimal.equal?(on_hand(brink), 35)
      assert Repo.aggregate(from(e in Entry, where: e.kind == "pitched"), :count) == 1
    end

    test "a turn not started, or a future day, is refused", ctx do
      batch = plan(ctx)

      assert {:error, {:invalid, %{base: ["Start turn 1 first."]}}} =
               BrewDay.pitch(
                 reload(batch),
                 1,
                 %{source: "none", product_id: ctx.us05.id, lb: "1"},
                 ctx.user
               )

      start!(batch, 1, ctx.user)
      tomorrow = Date.to_iso8601(Date.add(ctx.today, 1))

      assert {:error, {:invalid, %{base: ["The pitch day can't be in the future."]}}} =
               BrewDay.pitch(
                 reload(batch),
                 1,
                 %{source: "none", product_id: ctx.us05.id, lb: "1", pitched_on: tomorrow},
                 ctx.user
               )
    end
  end

  describe "pitch size (decision 22, L10)" do
    test "pure: both turns, mixed recipes, already pitched, no count" do
      turns = [
        %{og: 14.0, volume_bbl: 7.0, pitch_rate: 1.5},
        %{og: 16.0, volume_bbl: 7.0, pitch_rate: 1.5}
      ]

      cells = fn og, bbl -> 1.5e6 * og * bbl * 31 * 3.785411784 * 1000 / 1.0e9 end

      need =
        Ledger.pitch_needed(%{turns: turns, pitched_billions: 0}, %{count: 1410, density: 8.8})

      assert_in_delta need.needed, cells.(14.0, 7.0) + cells.(16.0, 7.0), 1.0e-6
      lb = need.left * 1.0e9 / 1.41e9 / 1000 / 3.785411784 * 8.8
      assert need.lb == Float.round(lb * 2) / 2
      assert need.lb * 2 == trunc(need.lb * 2)

      half =
        Ledger.pitch_needed(%{turns: turns, pitched_billions: need.needed / 2}, %{
          count: 1410,
          density: 8.8
        })

      assert_in_delta half.left, need.needed / 2, 1.0e-6
      assert_in_delta half.lb, need.lb / 2, 0.5

      assert Ledger.pitch_needed(%{turns: turns, pitched_billions: 0}, %{count: nil, density: 8.8}).lb ==
               nil

      done =
        Ledger.pitch_needed(%{turns: turns, pitched_billions: need.needed + 1}, %{
          count: 1410,
          density: 8.8
        })

      assert done.left == 0.0 and done.lb == nil
    end

    test "the batch's need: every turn at its own recipe; a recorded knockout volume counts",
         ctx do
      batch = plan(ctx)
      same = TurnPitches.need(reload(batch))
      start!(batch, 1, ctx.user)
      # Turn 2 on recipe B (more grain, a higher OG): more cells than two A turns.
      {:ok, _} = RockcutApi.Production.BrewTurns.set_recipe(reload(batch), 2, ctx.b.id, ctx.user)
      mixed = TurnPitches.need(reload(batch))
      assert mixed.needed > same.needed

      {:ok, _} =
        BrewDay.set_reading(reload(batch), 1, %{key: "knockout_volume", value: "1"}, ctx.user)

      smaller = TurnPitches.need(reload(batch))
      assert smaller.needed < mixed.needed
    end

    test "the screen: a brink's weight from its count on or before the day; none by then is blank",
         ctx do
      counted = filled_brink!(ctx, "[TEST] YB-D", 80, 6, {3, 1410})
      uncounted = filled_brink!(ctx, "[TEST] YB-E", 80, 6)
      batch = plan(ctx)
      turn = start!(batch, 1, ctx.user)
      {read, _, _} = BrewDay.turn_lines(reload(batch), turn)
      lines = read.lines
      s = TurnPitches.screen(reload(batch), turn, lines)

      assert s.strain_id == ctx.us05.id
      d = Enum.find(s.brinks, &(&1.id == counted.id))
      e = Enum.find(s.brinks, &(&1.id == uncounted.id))
      assert d.lb == Ledger.slurry_lb(s.need.left, 1410, s.density)
      assert d.count.viable_millions_per_ml |> Decimal.equal?(1410)
      assert e.count == nil and e.lb == nil

      # A later pitch offers what is still needed.
      pitch!(batch, 1, %{source: "brink", brink_id: counted.id, lb: "#{d.lb / 2}"}, ctx.user)
      s2 = TurnPitches.screen(reload(batch), turn, lines)
      assert_in_delta Enum.find(s2.brinks, &(&1.id == counted.id)).lb, d.lb / 2, 0.5
    end
  end

  describe "remove and correct (decision 15, D64's rules)" do
    test "a brink pitch comes back; a count since refuses with a sentence", ctx do
      brink = filled_brink!(ctx, "[TEST] YB-F", 40, 5)
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      p = pitch!(batch, 1, %{source: "brink", brink_id: brink.id, lb: "10"}, ctx.user)

      # The D64 History can't take it: it belongs to the turn.
      assert {:error, {:conflict, "This pitch was recorded on the turn screen. Remove it there."}} =
               Harvests.remove_entry(p.yeast_entry_id, ctx.p["breweryMgr"])

      {:ok, _} =
        Counts.create(
          %{
            "brink_id" => brink.id,
            "counted_on" => Date.to_iso8601(ctx.today),
            "viable_millions_per_ml" => "1200",
            "viability_pct" => "90"
          },
          ctx.user
        )

      assert {:error,
              {:conflict, "[TEST] YB-F has been counted since, so this can't be removed."}} =
               TurnPitches.remove(p.id, %{}, ctx.p["brewer2"])

      assert Repo.get(BrewTurnPitch, p.id)
    end

    test "any Brewery member removes a pitch (L6); on hand back; History keeps it", ctx do
      brink = filled_brink!(ctx, "[TEST] YB-G", 40, 5)
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      p = pitch!(batch, 1, %{source: "brink", brink_id: brink.id, lb: "10"}, ctx.user)

      {:ok, _} = TurnPitches.remove(p.id, %{lock_version: p.lock_version}, ctx.p["brewer2"])
      assert Decimal.equal?(on_hand(brink), 40)
      refute Repo.get(BrewTurnPitch, p.id)
      assert [_] = events(batch, 1, "pitch_removed")
    end

    test "a lot pitch: refused after a count of the product, else stock back", ctx do
      lot = pitchable_lot!(ctx.other, 6, "10", "Y-4")
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      p = pitch!(batch, 1, %{source: "lot", lot_id: lot.id, quantity: "1"}, ctx.user)
      {:ok, _} = TurnPitches.remove(p.id, %{}, ctx.user)
      assert Decimal.equal?(lot_on_hand(lot), 6)

      p = pitch!(batch, 1, %{source: "lot", lot_id: lot.id, quantity: "1"}, ctx.user)

      {:ok, _} =
        Inventory.count(
          ctx.other,
          %{"mode" => "total", "counted" => "5", "counted_on" => Date.to_iso8601(ctx.today)},
          ctx.user
        )

      assert {:error, {:conflict, sentence}} = TurnPitches.remove(p.id, %{}, ctx.user)
      assert sentence =~ "has been counted since"
    end

    test "a none pitch is just deleted; a stale lock_version is refused", ctx do
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      p = pitch!(batch, 1, %{source: "none", product_id: ctx.us05.id, lb: "3"}, ctx.user)
      assert {:error, {:stale_pitch, _}} = TurnPitches.remove(p.id, %{lock_version: 99}, ctx.user)
      {:ok, _} = TurnPitches.remove(p.id, %{}, ctx.user)
      assert TurnPitches.source_needed_ids([batch.id]) == MapSet.new()
    end

    test "correct a brink pitch: 30 → 25 lb in one write", ctx do
      brink = filled_brink!(ctx, "[TEST] YB-H", 40, 5)
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      p = pitch!(batch, 1, %{source: "brink", brink_id: brink.id, lb: "30"}, ctx.user)

      {:ok, %{pitch: new}} =
        TurnPitches.correct(p.id, %{lb: "25", lock_version: p.lock_version}, ctx.p["breweryMgr"])

      assert Decimal.equal?(new.lb, 25) and new.source == "brink"
      assert new.id == p.id and new.lock_version == p.lock_version + 1
      assert Decimal.equal?(on_hand(brink), 15)

      assert [%{payload: %{"old" => %{"lb" => "30"}, "new" => %{"lb" => "25"}}}] =
               events(batch, 1, "pitch_corrected")
    end
  end

  describe "Link a source (§7.1)" do
    test "a brink: the draw dated the pitch day, the flag clears", ctx do
      brink = filled_brink!(ctx, "[TEST] YB-I", 40, 10)
      batch = plan(ctx)
      start!(batch, 1, ctx.user, %{brew_date: Date.to_iso8601(Date.add(ctx.today, -3))})
      p = pitch!(batch, 1, %{source: "none", product_id: ctx.us05.id, lb: "12"}, ctx.user)
      assert p.pitched_on == Date.add(ctx.today, -3)

      {:ok, %{pitch: linked}} =
        TurnPitches.link(p.id, %{source: "brink", brink_id: brink.id}, ctx.p["brewer2"])

      assert linked.source == "brink" and Decimal.equal?(linked.lb, 12)
      assert Repo.get!(Entry, linked.yeast_entry_id).occurred_on == Date.add(ctx.today, -3)
      assert Decimal.equal?(on_hand(brink), 28)
      assert TurnPitches.source_needed_ids([batch.id]) == MapSet.new()
      assert [_] = events(batch, 1, "source_linked")
    end

    test "refused by D64's backdating check: the pitch day before the record's first harvest",
         ctx do
      brink = filled_brink!(ctx, "[TEST] YB-J", 40, 1)
      batch = plan(ctx)
      start!(batch, 1, ctx.user, %{brew_date: Date.to_iso8601(Date.add(ctx.today, -3))})
      p = pitch!(batch, 1, %{source: "none", product_id: ctx.us05.id, lb: "12"}, ctx.user)
      harvested = Date.add(ctx.today, -1)

      assert {:error, {:invalid, %{base: [sentence]}}} =
               TurnPitches.link(p.id, %{source: "brink", brink_id: brink.id}, ctx.user)

      assert sentence ==
               "[TEST] YB-J's yeast was harvested #{harvested.month}/#{harvested.day}. Pick that day or later."

      assert Repo.get!(BrewTurnPitch, p.id).source == "none"
    end

    test "a lot: drawn then, the flag clears", ctx do
      lot = pitchable_lot!(ctx.other, 6, "10", "Y-5")
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      p = pitch!(batch, 1, %{source: "none", product_id: ctx.other.id, quantity: "2"}, ctx.user)
      # D72 7096 (L13): the amount in the lot's unit is asked, never assumed.
      {:ok, %{pitch: linked}} =
        TurnPitches.link(p.id, %{source: "lot", lot_id: lot.id, quantity: "2"}, ctx.user)

      assert linked.source == "lot" and Decimal.equal?(lot_on_hand(lot), 4)
    end
  end

  describe "Add yeast by hand (decision 24)" do
    test "from a batch: strains and generation default from its pitches (24a)", ctx do
      brink = filled_brink!(ctx, "[TEST] YB-K", 40, 10)
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      pitch!(batch, 1, %{source: "brink", brink_id: brink.id, lb: "20"}, ctx.user)
      empty = IngredientFixtures.brink!("[TEST] YB-L")

      {:ok, record} =
        Harvests.add(
          %{
            brink_id: empty.id,
            occurred_on: Date.to_iso8601(ctx.today),
            lb: "18",
            source_kind: "batch",
            source_batch_id: batch.id
          },
          ctx.user
        )

      # YB-K held US-05 gen 2; a harvest from the batch it went into is gen 3.
      assert record.generation == 3
      assert Harvests.product_ids(record.id) == [ctx.us05.id]
      assert record.source_kind == "batch" and record.source_batch_id == batch.id
      assert record.status == "in_brink"
    end

    # D66 local QA gap 13: the dialog sends a blank Strain as `product_ids: []`,
    # which was refused ("Pick the strain"); blank means the batch's strains.
    test "from a batch with Strain blank ([] or [\"\"]): the batch's strains", ctx do
      brink = filled_brink!(ctx, "[TEST] YB-K2", 40, 10)
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      pitch!(batch, 1, %{source: "brink", brink_id: brink.id, lb: "20"}, ctx.user)

      for {blank, name} <- [{[], "[TEST] YB-L2"}, {[""], "[TEST] YB-L3"}, {"", "[TEST] YB-L4"}] do
        empty = IngredientFixtures.brink!(name)

        {:ok, record} =
          Harvests.add(
            %{
              brink_id: empty.id,
              occurred_on: Date.to_iso8601(ctx.today),
              lb: "18",
              source_kind: "batch",
              source_batch_id: batch.id,
              product_ids: blank
            },
            ctx.user
          )

        assert Harvests.product_ids(record.id) == [ctx.us05.id], inspect(blank)
      end

      # A batch with nothing recorded as pitched: the sentence says so.
      bare = plan(ctx)
      empty = IngredientFixtures.brink!("[TEST] YB-L5")

      assert {:error, {:invalid, %{base: [msg]}}} =
               Harvests.add(
                 %{
                   brink_id: empty.id,
                   occurred_on: Date.to_iso8601(ctx.today),
                   lb: "18",
                   source_kind: "batch",
                   source_batch_id: bare.id,
                   product_ids: []
                 },
                 ctx.user
               )

      assert msg =~ "No yeast is recorded as pitched into that batch"
    end

    test "lab yeast: generation 0 (the Mother); draw down yes, no, and no lot (24c, L19)", ctx do
      lot = pitchable_lot!(ctx.other, 6, "10", "Y-6")

      base = %{
        occurred_on: Date.to_iso8601(ctx.today),
        lb: "10",
        source_kind: "lab",
        product_ids: [ctx.other.id]
      }

      b1 = IngredientFixtures.brink!("[TEST] YB-M")

      {:ok, r} =
        Harvests.add(
          Map.merge(base, %{
            brink_id: b1.id,
            source_lot_id: lot.id,
            draw_down: true,
            draw_quantity: "2"
          }),
          ctx.user
        )

      assert r.generation == 0 and r.source_lot_id == lot.id
      assert Decimal.equal?(lot_on_hand(lot), 4)

      b2 = IngredientFixtures.brink!("[TEST] YB-N")

      {:ok, _} =
        Harvests.add(
          Map.merge(base, %{brink_id: b2.id, source_lot_id: lot.id, draw_down: false}),
          ctx.user
        )

      assert Decimal.equal?(lot_on_hand(lot), 4)

      b3 = IngredientFixtures.brink!("[TEST] YB-O")
      before = Repo.aggregate(Movement, :count)
      {:ok, _} = Harvests.add(Map.merge(base, %{brink_id: b3.id}), ctx.user)
      assert Repo.aggregate(Movement, :count) == before

      assert {:error, {:invalid, %{draw_down: ["Pick the lot to draw down"]}}} =
               Harvests.add(
                 Map.merge(base, %{brink_id: b3.id, draw_down: true, draw_quantity: "1"}),
                 ctx.user
               )
    end

    test "a planned batch named as the source can't be deleted", ctx do
      source = plan(ctx)
      brink = IngredientFixtures.brink!("[TEST] YB-W")

      {:ok, _} =
        Harvests.add(
          %{
            brink_id: brink.id,
            occurred_on: Date.to_iso8601(ctx.today),
            lb: "5",
            source_kind: "batch",
            source_batch_id: source.id,
            product_ids: [ctx.us05.id]
          },
          ctx.user
        )

      assert {:error, {:batch_yeast_source, _, "[TEST] YB-W", _}} =
               RockcutApi.Production.Batches.delete_planned(reload(source))
    end

    test "another brewery needs its name; a starter needs nothing more", ctx do
      brink = IngredientFixtures.brink!("[TEST] YB-P")

      base = %{
        brink_id: brink.id,
        occurred_on: Date.to_iso8601(ctx.today),
        lb: "5",
        product_ids: [ctx.us05.id]
      }

      assert {:error, {:invalid, %{source_name: _}}} =
               Harvests.add(Map.put(base, :source_kind, "brewery"), ctx.user)

      {:ok, r} =
        Harvests.add(
          Map.merge(base, %{source_kind: "brewery", source_name: "[TEST] Down the road"}),
          ctx.user
        )

      assert r.source_name == "[TEST] Down the road"
    end

    test "dated before an existing record: closed the day before it, replaced by, no question",
         ctx do
      brink = filled_brink!(ctx, "[TEST] YB-Q", 40, 5)
      open = Harvests.open_record(brink.id)

      {:ok, old} =
        Harvests.add(
          %{
            brink_id: brink.id,
            occurred_on: Date.to_iso8601(Date.add(ctx.today, -20)),
            lb: "8",
            source_kind: "starter",
            product_ids: [ctx.us05.id]
          },
          ctx.user
        )

      assert old.status == "emptied" and old.replaced_by_id == open.id
      assert old.emptied_on == Date.add(ctx.today, -6)
      assert Decimal.equal?(Harvests.on_hand(old), 0)
      # The open record is unchanged.
      assert Harvests.open_record(brink.id).id == open.id
      assert Decimal.equal?(on_hand(brink), 40)

      # Its close is history: Remove refuses it.
      close = Repo.one!(from(e in Entry, where: e.harvest_id == ^old.id and e.kind == "adjusted"))

      assert {:error,
              {:conflict,
               "That entry closed yeast added before a later record, so it can't be removed."}} =
               Harvests.remove_entry(close.id, ctx.p["breweryMgr"])
    end

    test "inside the open record, nothing after: asks dumped and replaced; the answer dumps it",
         ctx do
      brink = filled_brink!(ctx, "[TEST] YB-R", 40, 10)
      open = Harvests.open_record(brink.id)

      attrs = %{
        brink_id: brink.id,
        occurred_on: Date.to_iso8601(Date.add(ctx.today, -2)),
        lb: "15",
        source_kind: "lab",
        product_ids: [ctx.other.id]
      }

      assert {:error, {:add_yeast_question, :replace, _, %Harvest{id: id, lock_version: v}}} =
               Harvests.add(attrs, ctx.user)

      assert id == open.id

      {:ok, new} =
        Harvests.add(
          Map.merge(attrs, %{replace_answer: "dumped", record_id: id, record_lock_version: v}),
          ctx.user
        )

      old = Repo.get!(Harvest, open.id)
      assert old.status == "emptied" and old.emptied_on == Date.add(ctx.today, -2)
      assert new.status == "in_brink" and Harvests.open_record(brink.id).id == new.id
      assert Decimal.equal?(on_hand(brink), 15)
      refute Repo.get!(RockcutApi.Yeast.Brink, brink.id).dirty
    end

    test "inside a record with a later count: refused naming the count", ctx do
      brink = filled_brink!(ctx, "[TEST] YB-S", 40, 10, {2, 1300})
      counted = Date.add(ctx.today, -2)

      assert {:error, {:conflict, sentence}} =
               Harvests.add(
                 %{
                   brink_id: brink.id,
                   occurred_on: Date.to_iso8601(Date.add(ctx.today, -5)),
                   lb: "15",
                   source_kind: "lab",
                   product_ids: [ctx.us05.id]
                 },
                 ctx.user
               )

      assert sentence ==
               "[TEST] YB-S has a count on #{counted.month}/#{counted.day} after this date."
    end

    test "a dirty brink asks first", ctx do
      brink = IngredientFixtures.brink!("[TEST] YB-T", dirty: true)

      attrs = %{
        brink_id: brink.id,
        occurred_on: Date.to_iso8601(ctx.today),
        lb: "5",
        source_kind: "starter",
        product_ids: [ctx.us05.id]
      }

      assert {:error, {:add_yeast_question, :dirty, _, nil}} = Harvests.add(attrs, ctx.user)
      {:ok, _} = Harvests.add(Map.put(attrs, :dirty_ok, true), ctx.user)
      refute Repo.get!(RockcutApi.Yeast.Brink, brink.id).dirty
    end
  end

  describe "D64's later-entry and later-record checks go by date (LEAD 3)" do
    test "a record added with an earlier date doesn't block Remove of the dump on a later one",
         ctx do
      brink = filled_brink!(ctx, "[TEST] YB-D1", 30, 5)
      r1 = Harvests.open_record(brink.id)

      {:ok, _} =
        Harvests.dump(
          brink.id,
          %{"occurred_on" => Date.to_iso8601(Date.add(ctx.today, -2))},
          ctx.user
        )

      # Added with an earlier date: history before r1, a larger id.
      {:ok, old} =
        Harvests.add(
          %{
            brink_id: brink.id,
            occurred_on: Date.to_iso8601(Date.add(ctx.today, -20)),
            lb: "8",
            source_kind: "starter",
            product_ids: [ctx.us05.id]
          },
          ctx.user
        )

      assert old.id > r1.id and old.replaced_by_id == r1.id
      dump = Repo.one!(from(e in Entry, where: e.harvest_id == ^r1.id and e.kind == "dumped"))
      assert {:ok, reopened} = Harvests.remove_entry(dump.id, ctx.p["breweryMgr"])
      assert reopened.id == r1.id and reopened.status == "in_brink"
    end

    test "a later-dated record still blocks it", ctx do
      brink = filled_brink!(ctx, "[TEST] YB-D2", 30, 10)
      r1 = Harvests.open_record(brink.id)

      {:ok, _} =
        Harvests.dump(
          brink.id,
          %{"occurred_on" => Date.to_iso8601(Date.add(ctx.today, -6))},
          ctx.user
        )

      {:ok, _} =
        Harvests.add(
          %{
            brink_id: brink.id,
            occurred_on: Date.to_iso8601(Date.add(ctx.today, -3)),
            lb: "8",
            source_kind: "starter",
            dirty_ok: true,
            product_ids: [ctx.us05.id]
          },
          ctx.user
        )

      dump = Repo.one!(from(e in Entry, where: e.harvest_id == ^r1.id and e.kind == "dumped"))

      assert {:error,
              {:conflict, "[TEST] YB-D2 has been filled again since, so this can't be removed."}} =
               Harvests.remove_entry(dump.id, ctx.p["breweryMgr"])
    end

    test "entries: an earlier-dated pitch written later doesn't block the later-dated one; it is blocked",
         ctx do
      brink = filled_brink!(ctx, "[TEST] YB-D3", 40, 10)
      batch = plan(ctx)
      start!(batch, 1, ctx.user, %{brew_date: Date.to_iso8601(Date.add(ctx.today, -4))})
      other = IngredientFixtures.batch!("T#{System.unique_integer([:positive])}", "fermenting")

      {:ok, _} =
        Harvests.pitch(
          brink.id,
          %{"lb" => "5", "batch_id" => other.id, "occurred_on" => Date.to_iso8601(ctx.today)},
          ctx.user
        )

      today_pitch =
        Repo.one!(from(e in Entry, where: e.kind == "pitched" and e.batch_id == ^other.id))

      # Link a source draws on the pitch day, 4 days back: a larger id, an earlier date.
      p = pitch!(batch, 1, %{source: "none", product_id: ctx.us05.id, lb: "6"}, ctx.user)

      {:ok, %{pitch: linked}} =
        TurnPitches.link(p.id, %{source: "brink", brink_id: brink.id}, ctx.user)

      assert linked.yeast_entry_id > today_pitch.id

      # The earlier-dated draw: the today pitch is later by date, so it is blocked.
      assert {:error, {:conflict, "Only the latest entry on [TEST] YB-D3 can be removed."}} =
               TurnPitches.remove(linked.id, %{}, ctx.user)

      # The today pitch is the latest by date (by id it wasn't).
      assert {:ok, _} = Harvests.remove_entry(today_pitch.id, ctx.p["breweryMgr"])
      assert {:ok, _} = TurnPitches.remove(linked.id, %{}, ctx.user)
    end
  end

  describe "removing Add yeast's record (LEAD 2)" do
    test "an open record goes whole: on hand empty, its Count task gone, the dirty mark back",
         ctx do
      brink = IngredientFixtures.brink!("[TEST] YB-R1", dirty: true)

      {:ok, record} =
        Harvests.add(
          %{
            brink_id: brink.id,
            occurred_on: Date.to_iso8601(ctx.today),
            lb: "9",
            source_kind: "starter",
            product_ids: [ctx.us05.id],
            dirty_ok: true
          },
          ctx.user
        )

      entry = Repo.one!(from(e in Entry, where: e.harvest_id == ^record.id))
      assert {:ok, _} = Harvests.remove_entry(entry.id, ctx.user)
      refute Repo.get(Harvest, record.id)
      assert Harvests.open_record(brink.id) == nil
      assert Repo.get!(RockcutApi.Yeast.Brink, brink.id).dirty
      refute RockcutApi.Yeast.BoardTasks.open_task(brink.id, "recount")
    end

    test "a count or a pitch on it refuses; a history record goes with its close", ctx do
      brink = filled_brink!(ctx, "[TEST] YB-R2", 30, 5, {1, 1200})
      open = Harvests.open_record(brink.id)

      harvest =
        Repo.one!(from(e in Entry, where: e.harvest_id == ^open.id and e.kind == "harvested"))

      # A harvest step's record still goes by un-checking the step.
      assert {:error, {:conflict, "A harvest is removed by un-checking its Yeast harvest step."}} =
               Harvests.remove_entry(harvest.id, ctx.p["breweryMgr"])

      {:ok, old} =
        Harvests.add(
          %{
            brink_id: brink.id,
            occurred_on: Date.to_iso8601(Date.add(ctx.today, -20)),
            lb: "8",
            source_kind: "starter",
            product_ids: [ctx.us05.id]
          },
          ctx.user
        )

      added =
        Repo.one!(from(e in Entry, where: e.harvest_id == ^old.id and e.kind == "harvested"))

      assert {:ok, _} = Harvests.remove_entry(added.id, ctx.user)
      refute Repo.get(Harvest, old.id)
      assert Repo.aggregate(from(e in Entry, where: e.harvest_id == ^old.id), :count) == 0

      # Counted: refused.
      empty = IngredientFixtures.brink!("[TEST] YB-R3")

      {:ok, r} =
        Harvests.add(
          %{
            brink_id: empty.id,
            occurred_on: Date.to_iso8601(Date.add(ctx.today, -2)),
            lb: "5",
            source_kind: "starter",
            product_ids: [ctx.us05.id]
          },
          ctx.user
        )

      {:ok, _} =
        Counts.create(
          %{
            "brink_id" => empty.id,
            "counted_on" => Date.to_iso8601(ctx.today),
            "viable_millions_per_ml" => "900",
            "viability_pct" => "90"
          },
          ctx.user
        )

      e = Repo.one!(from(x in Entry, where: x.harvest_id == ^r.id))

      assert {:error,
              {:conflict, "[TEST] YB-R3 has been counted since, so this can't be removed."}} =
               Harvests.remove_entry(e.id, ctx.user)
    end

    test "a batch named as the source: refused naming the brink record; removed, the batch goes",
         ctx do
      source = plan(ctx)
      brink = IngredientFixtures.brink!("[TEST] YB-R4")

      {:ok, record} =
        Harvests.add(
          %{
            brink_id: brink.id,
            occurred_on: Date.to_iso8601(ctx.today),
            lb: "5",
            source_kind: "batch",
            source_batch_id: source.id,
            product_ids: [ctx.us05.id]
          },
          ctx.user
        )

      body = call(ctx.user, :delete, "/api/production/batches/#{source.id}") |> json_response(422)
      assert body["error"] == "batch_has_yeast"

      assert body["message"] =~
               "is where the yeast added to [TEST] YB-R4 on #{ctx.today.month}/#{ctx.today.day} came from."

      assert body["message"] =~ "Remove that record from [TEST] YB-R4's History first."

      entry = Repo.one!(from(e in Entry, where: e.harvest_id == ^record.id))
      assert {:ok, _} = Harvests.remove_entry(entry.id, ctx.user)
      assert {:ok, _} = RockcutApi.Production.Batches.delete_planned(reload(source))
    end
  end

  describe "Undo start, notes, the Brew Log rows" do
    test "Undo start counts a Yeast source needed pitch as recorded", ctx do
      batch = plan(ctx)
      t = start!(batch, 1, ctx.user)
      p = pitch!(batch, 1, %{source: "none", product_id: ctx.us05.id, lb: "3"}, ctx.user)

      assert {:error,
              {:invalid,
               %{
                 base: [
                   "Turn 1 has a yeast pitch, so its start can't be undone. Remove the pitch first."
                 ]
               }}} =
               BrewDay.undo_start(reload(batch), 1, %{lock_version: t.lock_version}, ctx.user)

      {:ok, _} = TurnPitches.remove(p.id, %{}, ctx.user)
      assert {:ok, _} = BrewDay.undo_start(reload(batch), 1, %{}, ctx.user)
    end

    test "turn 2's start undoes with a pitch on turn 1; a pitch outside the turns still blocks",
         ctx do
      brink = filled_brink!(ctx, "[TEST] YB-U2", 40, 5)
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      start!(batch, 2, ctx.user)
      pitch!(batch, 1, %{source: "brink", brink_id: brink.id, lb: "5"}, ctx.user)
      assert {:ok, _} = BrewDay.undo_start(reload(batch), 2, %{}, ctx.user)

      start!(batch, 2, ctx.user)

      {:ok, _} =
        Harvests.pitch(
          brink.id,
          %{"lb" => "2", "batch_id" => batch.id, "occurred_on" => Date.to_iso8601(ctx.today)},
          ctx.user
        )

      assert {:error, {:invalid, %{base: [sentence]}}} =
               BrewDay.undo_start(reload(batch), 2, %{}, ctx.user)

      assert sentence =~ "Yeast was pitched into this batch"
    end

    # D73 Stop 7c: the turn screen hides Undo start on the API's own yeast rule.
    test "the screen says why, as Undo start does: this turn's pitch, or one outside the turns; gone once it's removed",
         ctx do
      screen = fn batch, n ->
        call(ctx.user, :get, "/api/production/batches/#{batch.id}/turns/#{n}")
        |> json_response(200)
        |> get_in(["data", "undo_start_refused"])
      end

      refused = fn batch, n ->
        t = turn(batch, n)

        {:error, {:invalid, %{base: [sentence]}}} =
          BrewDay.undo_start(reload(batch), n, %{lock_version: t.lock_version}, ctx.user)

        sentence
      end

      brink = filled_brink!(ctx, "[TEST] YB-U3", 40, 5)
      batch = plan(ctx)
      assert screen.(batch, 1) == nil
      start!(batch, 1, ctx.user)
      start!(batch, 2, ctx.user)
      assert screen.(batch, 1) == nil

      for attrs <- [
            %{source: "none", product_id: ctx.us05.id, lb: "3"},
            %{source: "brink", brink_id: brink.id, lb: "5"}
          ] do
        p = pitch!(batch, 1, attrs, ctx.user)
        assert screen.(batch, 1) =~ "Turn 1 has a yeast pitch"
        assert screen.(batch, 1) == refused.(batch, 1)
        # The other turn's pitch doesn't count.
        assert screen.(batch, 2) == nil
        {:ok, _} = TurnPitches.remove(p.id, %{}, ctx.user)
        assert screen.(batch, 1) == nil
      end

      {:ok, _} =
        Harvests.pitch(
          brink.id,
          %{"lb" => "2", "batch_id" => batch.id, "occurred_on" => Date.to_iso8601(ctx.today)},
          ctx.user
        )

      for n <- [1, 2] do
        assert screen.(batch, n) =~ "Yeast was pitched into this batch, so turn #{n}'s"
        assert screen.(batch, n) == refused.(batch, n)
      end

      entry = Repo.one!(from(e in Entry, where: e.batch_id == ^batch.id and e.kind == "pitched"))
      {:ok, _} = Harvests.remove_entry(entry.id, ctx.user)
      assert screen.(batch, 1) == nil
      assert {:ok, _} = BrewDay.undo_start(reload(batch), 2, %{}, ctx.user)
    end

    test "notes: saved, the same text again is no change, a stale save refused, History kept",
         ctx do
      batch = plan(ctx)
      start!(batch, 1, ctx.user)

      {:ok, t} =
        BrewDay.set_notes(reload(batch), 1, %{notes: "Slow lauter", previous: ""}, ctx.user)

      assert t.notes == "Slow lauter"

      {:ok, _} =
        BrewDay.set_notes(reload(batch), 1, %{notes: "Slow lauter", previous: ""}, ctx.user)

      assert [%{payload: %{"old" => nil, "new" => "Slow lauter"}}] = events(batch, 1, "notes")

      assert {:error, {:stale_notes, _}} =
               BrewDay.set_notes(
                 reload(batch),
                 1,
                 %{notes: "Mine", previous: ""},
                 ctx.p["brewer2"]
               )

      {:ok, t} =
        BrewDay.set_notes(
          reload(batch),
          1,
          %{notes: "", previous: "Slow lauter"},
          ctx.p["brewer2"]
        )

      assert t.notes == nil
    end

    test "the Pitch section's rows: pitch time, HeatX, ferm and set temps", ctx do
      batch = plan(ctx)
      turn = start!(batch, 1, ctx.user)
      {_, lines, _} = BrewDay.turn_lines(reload(batch), turn)
      calc = RockcutApi.Production.TurnCalc.build(reload(batch), turn, lines, %{})
      keys = for r <- calc.rows, r.section == "pitch", do: r.key
      assert keys == ~w(pitch heatx_temp ferm_temp set_temp)
      refute Enum.any?(calc.rows, &(&1.section == "knockout" and &1.key == "heatx_temp"))
      assert BrewLog.reading_spec("heatx_temp") |> elem(0) == :ok
    end
  end

  describe "query counts with batches flagged Yeast source needed" do
    defp count_queries(fun) do
      me = self()
      ref = make_ref()
      id = "d66-yeast-#{inspect(ref)}"

      :telemetry.attach(
        id,
        [:rockcut_api, :repo, :query],
        fn _, _, _, _ -> send(me, {ref, :q}) end,
        nil
      )

      try do
        fun.()
      after
        :telemetry.detach(id)
      end

      count(ref, 0)
    end

    defp count(ref, n) do
      receive do
        {^ref, :q} -> count(ref, n + 1)
      after
        0 -> n
      end
    end

    test "the schedule's batches and planned need stay flat (2 vs 6 flagged)", ctx do
      flag = fn _i ->
        b = plan(ctx, %{"turns" => "1"})
        start!(b, 1, ctx.user)
        pitch!(b, 1, %{source: "none", product_id: ctx.us05.id, lb: "2"}, ctx.user)
        b.id
      end

      ids2 = for i <- 0..1, do: flag.(i)
      need2 = count_queries(fn -> RockcutApi.Planning.need(today: ctx.today) end)
      sched2 = count_queries(fn -> Schedule.batches(ids2) end)

      ids6 = ids2 ++ for(i <- 2..5, do: flag.(i))
      need6 = count_queries(fn -> RockcutApi.Planning.need(today: ctx.today) end)
      sched6 = count_queries(fn -> Schedule.batches(ids6) end)

      assert need2 == need6 and sched2 == sched6
      assert Enum.all?(Schedule.batches(ids6), & &1.yeast_source_needed)
    end
  end

  describe "the routes: the device with a code, the flag on the schedule" do
    test "the brewhouse device pitches and adds yeast only with a staff code", ctx do
      device = AccountsFixtures.device_fixture(%{home: "brewery", name: "Brewhouse"})
      token = AccountsFixtures.device_token_fixture(device, "Brewhouse Tab")
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      base = "/api/production/batches/#{batch.id}/turns/1"
      body = %{source: "none", product_id: ctx.us05.id, lb: "4"}

      assert %{"error" => "staff_code_required"} =
               call_device(token, :post, base <> "/pitches", body) |> json_response(422)

      # A real code from someone outside the Brewery: can't do this here.
      assert %{"error" => "staff_code_not_allowed"} =
               call_device(token, :post, base <> "/pitches", Map.put(body, :staff_code, "3333"))
               |> json_response(422)

      reply =
        call_device(token, :post, base <> "/pitches", Map.put(body, :staff_code, "2222"))
        |> json_response(200)

      assert reply["data"]["pitch"]["by"]["name"] == ctx.p["brewer2"].name
      assert reply["data"]["pitch"]["device"] == "Brewhouse"
      assert reply["data"]["yeast"]["pitches"] |> length() == 1
      p = Repo.one!(BrewTurnPitch)
      assert p.pitched_by_id == ctx.p["brewer2"].id and p.device_id == device.id

      brink = IngredientFixtures.brink!("[TEST] YB-U")

      add = %{
        brink_id: brink.id,
        occurred_on: Date.to_iso8601(ctx.today),
        lb: "6",
        source_kind: "starter",
        product_ids: [ctx.us05.id]
      }

      assert %{"error" => "staff_code_required"} =
               call_device(token, :post, "/api/production/yeast/add", add) |> json_response(422)

      added =
        call_device(token, :post, "/api/production/yeast/add", Map.put(add, :staff_code, "1111"))
        |> json_response(200)

      assert added["recorded_as"] == ctx.p["brewer1"].name
      assert Repo.get!(Harvest, added["record_id"]).brink_id == brink.id
    end

    test "a taproom device can't; a person outside the Brewery can't", ctx do
      {_device, token} = taproom_device()
      batch = plan(ctx)
      start!(batch, 1, ctx.user)

      assert call_device(token, :post, "/api/production/batches/#{batch.id}/turns/1/pitches", %{
               source: "none",
               staff_code: "1111"
             }).status == 403

      assert status(ctx.p["bartender1"], :post, "/api/production/yeast/add", %{}) == 403
    end

    test "the answer of a question is 409 with the record to answer about", ctx do
      brink = filled_brink!(ctx, "[TEST] YB-V", 40, 10)

      body =
        call(ctx.user, :post, "/api/production/yeast/add", %{
          brink_id: brink.id,
          occurred_on: Date.to_iso8601(Date.add(ctx.today, -1)),
          lb: "5",
          source_kind: "starter",
          product_ids: [ctx.us05.id]
        })
        |> json_response(409)

      assert body["question"] == "replace"
      assert body["record_id"] == Harvests.open_record(brink.id).id
    end

    test "Yeast source needed reaches the schedule's batch and the batch page (one query)", ctx do
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      pitch!(batch, 1, %{source: "none", product_id: ctx.us05.id, lb: "3"}, ctx.user)

      [entry] = Schedule.batches([batch.id])
      assert entry.yeast_source_needed

      page = call(ctx.user, :get, "/api/yeast/batches/#{batch.id}") |> json_response(200)
      assert page["data"]["yeast_source_needed"]
      assert [%{"turn" => 1, "source_needed" => true}] = page["data"]["turn_pitches"]

      show = call(ctx.user, :get, "/api/batches/#{batch.id}") |> json_response(200)
      assert show["data"]["yeast_source_needed"]
    end
  end
end
