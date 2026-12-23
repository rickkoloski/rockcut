defmodule RockcutApi.Production.D66BrewDayTest do
  @moduledoc """
  D66 Stop 2 (spec §5.1–5.3, §5.8, §6, §15 "Brewing a turn", "No brew
  record"; plan Risks): `Production.BrewDay` and its routes.

    * start: the number and Brewing at turn 1, the copy (L5), the brew date,
      a second start refused; numbering not again at the step (L15);
    * check: sacks + loose, the draw order and spill ("Switched to lot"),
      Source needed, continuing the lot on a later turn, the idempotent
      check (one movement), the forced rollback that leaves no movement;
    * un-check and correct (and refused by a later count, with its date);
    * finish (missing lines and readings; the brew-day step offered after the
      day's last turn), hand over, the turn's recipe fixed by a check;
    * `needs_no_record_approval`, No brew record, planned need after a check
      and after No brew record, Make a draft with used amounts;
    * the device: allowed only with a code and only at home in the Brewery;
    * the drift guard: the turn screen's lines are `lines_for_turn/2`'s.

  Made-up `[TEST]` recipes and stock.
  """
  use RockcutApiWeb.ConnCase, async: false

  import Ecto.Query
  import RockcutApi.PersonaFixtures, except: [reload: 1]
  import RockcutApi.ProductionFixtures

  alias RockcutApi.{AccountsFixtures, IngredientFixtures, RecipeFixtures, Recipes, Repo}
  alias RockcutApi.{StaffCodes, Tasks}
  alias RockcutApi.Brewing.{BrewTurn, IngredientLot}
  alias RockcutApi.Ingredients.{Locations, Movement}
  alias RockcutApi.Planning.{Need, NeedInput}

  alias RockcutApi.Production.{
    BatchCopy,
    BrewDay,
    BrewTurnCheck,
    BrewTurns,
    Steps,
    TurnEvent
  }

  alias RockcutApi.Recipes.Line

  setup do
    p = personas(~w(owner breweryMgr brewer1 brewer2 bartender1))
    user = p["brewer1"]
    c = IngredientFixtures.grain_catalog!()
    h = IngredientFixtures.hop_catalog!(c)
    g1 = IngredientFixtures.stocked_lot!(c.product, ~D[2026-01-05], "400", "G-1")
    g2 = IngredientFixtures.stocked_lot!(c.product, ~D[2026-02-05], "1000", "G-2")
    h1 = IngredientFixtures.hop_lot!(h.hop_product, ~D[2026-01-05], "1.4", "12.0", "H-12")
    h2 = IngredientFixtures.hop_lot!(h.hop_product, ~D[2026-02-05], "20", "14.0", "H-14")

    brand = brand!("[TEST] Brew day brand")
    recipe = RecipeFixtures.recipe!(brand, %{name: "[TEST] Brew A"})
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
      minutes: 60
    })

    RecipeFixtures.line!(draft, %{
      section: "hop_dry",
      ingredient_id: h.citra.id,
      form: "T90 Pellet",
      amount: 5,
      amount_text: "5",
      unit: "lb",
      day: 5
    })

    {:ok, v} = Recipes.publish(draft.id, "minor", p["owner"])

    mgr = p["breweryMgr"]
    {:ok, _} = StaffCodes.set(p["brewer1"], "1111", mgr)
    {:ok, _} = StaffCodes.set(p["brewer2"], "2222", mgr)
    {:ok, _} = StaffCodes.set(p["bartender1"], "3333", p["owner"])

    %{
      p: p,
      user: user,
      c: c,
      h: h,
      g1: g1,
      g2: g2,
      h1: h1,
      h2: h2,
      brand: brand,
      v: v,
      template: ale_template!()
    }
  end

  defp plan(ctx, extra \\ %{}) do
    plan!(
      ctx.brand,
      ctx.template,
      Tasks.today(),
      Map.merge(%{"recipe_version_id" => ctx.v.id, "turns" => "2", "volume_bbl" => "14"}, extra)
    )
  end

  defp start!(batch, n, user, attrs \\ %{}) do
    {:ok, {turn, _}} = BrewDay.start_turn(batch, n, attrs, user)
    turn
  end

  defp line_id(batch, n, section) do
    {_read, lines, _salts} = BrewDay.turn_lines(reload(batch), turn(batch, n))
    Enum.find(lines, &(&1.section == section)).batch_line_id
  end

  defp turn(batch, n), do: Repo.get_by!(BrewTurn, batch_id: batch.id, turn_number: n)

  defp lines_of(batch, n) do
    t =
      Repo.get_by(BrewTurn, batch_id: batch.id, turn_number: n) ||
        %BrewTurn{batch_id: batch.id, turn_number: n}

    {_read, lines, _salts} = BrewDay.turn_lines(reload(batch), t)
    lines
  end

  defp on_hand(lot) do
    Repo.one(from(m in Movement, where: m.lot_id == ^lot.id, select: sum(m.quantity)))
    |> Decimal.normalize()
  end

  defp d(v), do: Decimal.new(v)
  defp eq(a, b), do: Decimal.eq?(a, d(b))

  defp brew_step(batch), do: hd(BrewDay.brew_steps(batch.id))

  describe "start (decision 14, L5, L15)" do
    test "turn 1 numbers the batch, sets Brewing, makes the copy; again is refused", ctx do
      batch = plan(ctx)
      next = RockcutApi.Production.Batches.next_batch_number()

      {:ok, preview} = BrewDay.start_turn(batch, 1, %{preview: true}, ctx.user)
      assert preview.numbering
      assert preview.next_batch_number == next
      assert preview.recipe_version_id == ctx.v.id

      turn = start!(batch, 1, ctx.user, %{brew_date: Date.to_iso8601(Tasks.today())})
      assert turn.status == "in_progress"
      assert turn.holder_id == ctx.user.id
      assert turn.brew_date == Tasks.today()
      batch = reload(batch)
      assert batch.status == "brewing"
      assert batch.batch_number == next
      assert BatchCopy.copied?(batch.id, ctx.v.id)

      assert Repo.exists?(
               from(e in TurnEvent, where: e.brew_turn_id == ^turn.id and e.kind == "started")
             )

      assert {:error, {:invalid, %{base: [msg]}}} = BrewDay.start_turn(batch, 1, %{}, ctx.user)
      assert msg =~ "started already"

      # Turn 2 doesn't renumber.
      start!(batch, 2, ctx.user)
      assert reload(batch).batch_number == next
    end

    test "turn 2 offers turn 1's own pick; a future brew date is refused", ctx do
      batch = plan(ctx)

      assert {:error, {:invalid, %{base: [msg]}}} =
               BrewDay.start_turn(
                 batch,
                 1,
                 %{brew_date: Date.to_iso8601(Date.add(Tasks.today(), 2))},
                 ctx.user
               )

      assert msg =~ "future"
      {:ok, _} = BrewTurns.set_recipe(reload(batch), 1, ctx.v.id, ctx.user)
      start!(batch, 1, ctx.user)
      {:ok, preview} = BrewDay.start_turn(reload(batch), 2, %{preview: true}, ctx.user)
      assert preview.recipe_version_id == ctx.v.id
      refute preview.numbering
    end

    test "a batch with no recipe starts turn 1 (L8): readings and no lines", ctx do
      batch = plan!(brand!("[TEST] No recipe brand"), ctx.template, Tasks.today())
      assert reload(batch).turns == nil
      start!(batch, 1, ctx.user)
      batch = reload(batch)
      assert batch.turns == nil
      assert batch.status == "brewing"
      {read, lines, salts} = BrewDay.turn_lines(batch, turn(batch, 1))
      assert read.source == :none
      assert lines == [] and salts == []
    end
  end

  describe "check (decisions 6, 7, 9, 11)" do
    test "grain by sacks + loose: 6 sacks + 15 lb, oldest lot, then the next", ctx do
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      grain = line_id(batch, 1, "grist")

      {:ok, r} =
        BrewDay.check(
          batch,
          1,
          %{line_id: grain, sacks: "6", loose: "15", client_id: "a"},
          ctx.user
        )

      assert eq(r.check.amount, 345)
      # G-1 had 400: all from it.
      assert eq(on_hand(ctx.g1), 55)
      assert eq(on_hand(ctx.g2), 1000)
      [m] = r.check.movements
      assert m.kind == "used" and m.batch_id == batch.id and m.entered_by_id == ctx.user.id
      assert m.brew_turn_check_id == r.check.id
      assert m.location_id != nil
      assert r.switched == []
    end

    test "a hop spills into the next lot in use order, and says so", ctx do
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      hop = line_id(batch, 1, "hop_brew_day")
      {:ok, r} = BrewDay.check(batch, 1, %{line_id: hop, amount: "2.0"}, ctx.user)
      assert eq(on_hand(ctx.h1), 0)
      assert eq(on_hand(ctx.h2), "19.4")
      assert [%{lot_number: "H-14", amount: a}] = r.switched
      assert eq(a, "0.6")
      assert eq(r.check.source_needed, 0)
      assert Repo.get!(IngredientLot, ctx.h1.id).status == "depleted"
    end

    test "not enough in all lots: checked, Source needed, what there is drawn", ctx do
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      hop = line_id(batch, 1, "hop_brew_day")
      {:ok, r} = BrewDay.check(batch, 1, %{line_id: hop, amount: "30"}, ctx.user)
      assert eq(r.check.source_needed, "8.6")
      assert eq(on_hand(ctx.h1), 0) and eq(on_hand(ctx.h2), 0)
    end

    test "the brewer's own lots; a lot without enough is refused, nothing written", ctx do
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      grain = line_id(batch, 1, "grist")

      assert {:error, {:invalid, %{base: [msg]}}} =
               BrewDay.check(
                 batch,
                 1,
                 %{
                   line_id: grain,
                   amount: "500",
                   lots: [
                     %{lot_id: ctx.g2.id, amount: "100"},
                     %{lot_id: ctx.g1.id, amount: "401"}
                   ]
                 },
                 ctx.user
               )

      assert msg =~ "G-1 has 400"
      refute Repo.exists?(BrewTurnCheck)
      assert eq(on_hand(ctx.g2), 1000)

      {:ok, r} =
        BrewDay.check(
          batch,
          1,
          %{line_id: grain, amount: "300", lots: [%{lot_id: ctx.g2.id, amount: "300"}]},
          ctx.user
        )

      assert eq(on_hand(ctx.g2), 700) and eq(on_hand(ctx.g1), 400)
      assert eq(r.check.source_needed, 0)
    end

    test "later turns continue the lot the previous turn ended on", ctx do
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      start!(batch, 2, ctx.user)
      hop1 = line_id(batch, 1, "hop_brew_day")
      {:ok, _} = BrewDay.check(batch, 1, %{line_id: hop1, amount: "1.0"}, ctx.user)
      # Turn 1 drew from H-12 only (0.4 left there); turn 2 continues H-12.
      hop2 = line_id(batch, 2, "hop_brew_day")
      {:ok, r} = BrewDay.check(batch, 2, %{line_id: hop2, amount: "0.2"}, ctx.user)
      assert [%{lot_id: lot}] = Enum.map(r.check.movements, &%{lot_id: &1.lot_id})
      assert lot == ctx.h1.id

      # A third lot, older than H-14 and with stock, doesn't take over: the
      # turn continues where the last turn ended (H-14 after the spill).
      {:ok, r2} =
        BrewDay.check(batch, 2, %{line_id: line_id(batch, 2, "grist"), amount: "10"}, ctx.user)

      assert hd(r2.check.movements).lot_id == ctx.g1.id
    end

    test "the same client id twice writes one check and one set of movements", ctx do
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      grain = line_id(batch, 1, "grist")
      attrs = %{line_id: grain, amount: "100", client_id: "tap-1"}
      {:ok, first} = BrewDay.check(batch, 1, attrs, ctx.user)
      {:ok, again} = BrewDay.check(batch, 1, attrs, ctx.user)
      assert again.repeat and again.check.id == first.check.id
      assert Repo.aggregate(from(m in Movement, where: m.kind == "used"), :count) == 1
      assert eq(on_hand(ctx.g1), 300)
    end

    test "a line someone checked already is a stale check naming them", ctx do
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      grain = line_id(batch, 1, "grist")
      {:ok, _} = BrewDay.check(batch, 1, %{line_id: grain, amount: "100"}, ctx.p["brewer2"])

      assert {:error, {:stale_check, check}} =
               BrewDay.check(batch, 1, %{line_id: grain, amount: "50"}, ctx.user)

      assert check.checked_by_id == ctx.p["brewer2"].id
    end

    test "a forced rollback after the movements are written leaves none", ctx do
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      grain = line_id(batch, 1, "grist")

      assert {:error, :forced} =
               Repo.transaction(fn ->
                 {:ok, _} = BrewDay.check(batch, 1, %{line_id: grain, amount: "100"}, ctx.user)
                 assert Repo.exists?(from(m in Movement, where: m.kind == "used"))
                 Repo.rollback(:forced)
               end)

      refute Repo.exists?(from(m in Movement, where: m.kind == "used"))
      refute Repo.exists?(BrewTurnCheck)
      assert eq(on_hand(ctx.g1), 400)
    end

    test "dry hop lines aren't checked on brew day (L1); a turn not started refuses", ctx do
      batch = plan(ctx)

      assert {:error, {:invalid, %{base: [msg]}}} =
               BrewDay.check(batch, 1, %{line_id: 1, amount: "1"}, ctx.user)

      assert msg =~ "Start turn 1"
      start!(batch, 1, ctx.user)
      dry = line_id(batch, 1, "hop_dry")

      assert {:error, {:invalid, %{base: [msg]}}} =
               BrewDay.check(batch, 1, %{line_id: dry, amount: "1"}, ctx.user)

      assert msg =~ "after brew day"
    end

    test "the first check fixes the turn's recipe", ctx do
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      refute BrewTurns.fixed?(turn(batch, 1))

      {:ok, _} =
        BrewDay.check(batch, 1, %{line_id: line_id(batch, 1, "grist"), amount: "1"}, ctx.user)

      assert BrewTurns.fixed?(turn(batch, 1))

      assert {:error, {:invalid, %{base: [msg]}}} =
               BrewTurns.set_recipe(reload(batch), 1, ctx.v.id, ctx.user)

      assert msg =~ "can't change"
    end
  end

  describe "un-check and correct (decision 15, L18)" do
    test "un-check puts the stock back; after a count it's refused with the count's date", ctx do
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      grain = line_id(batch, 1, "grist")
      {:ok, r} = BrewDay.check(batch, 1, %{line_id: grain, amount: "100"}, ctx.user)
      {:ok, _} = BrewDay.uncheck(r.check.id, %{lock_version: 1}, ctx.p["brewer2"])
      assert eq(on_hand(ctx.g1), 400)
      refute Repo.exists?(BrewTurnCheck)

      {:ok, r} = BrewDay.check(batch, 1, %{line_id: grain, amount: "100"}, ctx.user)

      Repo.insert!(%Movement{
        lot_id: ctx.g1.id,
        location_id: Locations.default_id_for_lot(ctx.g1.id),
        kind: "count",
        quantity: d(0),
        occurred_on: ~D[2026-12-14]
      })

      assert {:error, {:invalid, %{base: [msg]}}} = BrewDay.uncheck(r.check.id, %{}, ctx.user)
      assert msg =~ "counted on 12/14/2026"
      assert eq(on_hand(ctx.g1), 300)

      assert {:error, {:invalid, %{base: [msg]}}} =
               BrewDay.correct(r.check.id, %{amount: "90"}, ctx.user)

      assert msg =~ "can't be changed"
    end

    # D66 local QA gap 19: a delete refused for checked lines said yeast.
    test "a batch with a checked line: the delete says so, not yeast; un-checked, it goes", ctx do
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      grain = line_id(batch, 1, "grist")
      {:ok, r} = BrewDay.check(batch, 1, %{line_id: grain, amount: "100"}, ctx.user)

      assert {:batch_has_checks, label} = RockcutApi.Production.Batches.yeast_blocked([batch.id])

      assert {:error, {:invalid, %{base: [msg]}}} =
               RockcutApi.Brewing.delete_batch(reload(batch))

      assert msg ==
               "#{label} has ingredients checked off on brew day. Un-check them on its turns first."

      refute msg =~ "yeast"

      {:ok, _} = BrewDay.uncheck(r.check.id, %{}, ctx.user)
      assert RockcutApi.Production.Batches.yeast_blocked([batch.id]) == nil
      assert {:ok, _} = RockcutApi.Brewing.delete_batch(reload(batch))
    end

    test "correct 345 → 330 lb: the lot goes up 15, History keeps old and new", ctx do
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      grain = line_id(batch, 1, "grist")
      {:ok, r} = BrewDay.check(batch, 1, %{line_id: grain, amount: "345"}, ctx.user)
      assert eq(on_hand(ctx.g1), 55)

      assert {:error, {:stale_check, _}} =
               BrewDay.correct(r.check.id, %{amount: "330", lock_version: 9}, ctx.p["breweryMgr"])

      {:ok, c} =
        BrewDay.correct(r.check.id, %{amount: "330", lock_version: 1}, ctx.p["breweryMgr"])

      assert eq(c.check.amount, 330)
      assert c.check.lock_version == 2
      assert eq(on_hand(ctx.g1), 70)

      event = Repo.one!(from(e in TurnEvent, where: e.kind == "corrected"))
      assert event.payload["old"]["amount"] == "345"
      assert event.payload["new"]["amount"] == "330"
      assert event.by_id == ctx.p["breweryMgr"].id
    end

    test "a packaged batch's turns can't change", ctx do
      batch = plan(ctx)
      start!(batch, 1, ctx.user)

      {:ok, r} =
        BrewDay.check(batch, 1, %{line_id: line_id(batch, 1, "grist"), amount: "1"}, ctx.user)

      reload(batch) |> Ecto.Changeset.change(status: "completed") |> Repo.update!()
      assert {:error, {:invalid, %{base: [msg]}}} = BrewDay.uncheck(r.check.id, %{}, ctx.user)
      assert msg =~ "packaged"
    end
  end

  describe "finish, hand over, the brew-day step (§5.8, §6.2, L4, L15)" do
    test "finish lists what's missing; the step is offered after the day's last turn", ctx do
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      start!(batch, 2, ctx.user)

      {:ok, preview} = BrewDay.finish_turn(batch, 1, %{preview: true}, ctx.user)
      assert "OG" in preview.missing and "Knockout volume" in preview.missing
      assert length(preview.missing_lines) == 2

      {:ok, %{turn: t1, check_off: nil}} =
        BrewDay.finish_turn(batch, 1, %{lock_version: turn(batch, 1).lock_version}, ctx.user)

      assert t1.status == "finished" and t1.holder_id == nil

      assert {:error, {:stale_turn, _}} =
               BrewDay.finish_turn(batch, 2, %{lock_version: 99}, ctx.user)

      {:ok, %{check_off: %{step_id: step_id, name: name}}} = BrewDay.finish_turn(batch, 2, %{}, ctx.user)
      assert step_id == brew_step(batch).id
      # D72 Stop 6b gap 19: the step's name as the header's Check off gives it (the type's when the step has none).
      assert is_binary(name) and name == BrewDay.brew_day_step(reload(batch), turn(batch, 2)).name

      # L15: the step doesn't number the batch again; it becomes fermenting.
      number = reload(batch).batch_number
      {:ok, pre} = Steps.complete(step_id, %{"preview" => true}, ctx.user, preview: true)
      assert {:preview, %{needs_batch_number: false, needs_no_record: false}} = pre
      {:ok, _} = Steps.complete(step_id, %{}, ctx.user)
      batch = reload(batch)
      assert batch.status == "fermenting" and batch.batch_number == number

      # Un-checking it: brewing again, the number kept.
      {:ok, %{message: msg}} = Steps.uncomplete(step_id, ctx.user)
      assert msg =~ "brewing again"
      assert reload(batch).status == "brewing" and reload(batch).batch_number == number
    end

    test "hand over: the holder changes and History shows both", ctx do
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      {:ok, t} = BrewDay.hand_over(batch, 1, %{}, ctx.p["brewer2"])
      assert t.holder_id == ctx.p["brewer2"].id
      e = Repo.one!(from(e in TurnEvent, where: e.kind == "handed_over"))
      assert e.payload["from"] == ctx.user.name and e.payload["to"] == ctx.p["brewer2"].name
    end

    test "no turn started: needs_no_record_approval; approved, Need stops counting brew-day lines",
         ctx do
      batch = plan(ctx)
      step = brew_step(batch)
      {:ok, {:preview, pre}} = Steps.complete(step.id, %{}, ctx.user, preview: true)
      assert pre.needs_no_record

      assert {:error, :needs_no_record_approval} =
               Steps.complete(step.id, %{"batch_number" => "901"}, ctx.user)

      {:ok, _} =
        Steps.complete(step.id, %{"batch_number" => "901", "no_brew_record" => true}, ctx.user)

      s = Repo.get!(RockcutApi.Production.Step, step.id)
      assert s.no_brew_record and s.no_brew_record_by_id == ctx.user.id and s.no_brew_record_at
      assert BrewDay.no_record?(batch.id)

      need = Need.compute(NeedInput.build(today: Tasks.today()))
      entries = Map.get(need.by_batch, batch.id, [])
      brew = Enum.filter(entries, &(&1.kind == :brew_day))
      assert brew != [] and Enum.all?(brew, &(not &1.counted and &1.reason == "no_record"))

      # A record can still be added (L4): turn 1 starts; its checks draw stock.
      start!(batch, 1, ctx.user)

      {:ok, _} =
        BrewDay.check(batch, 1, %{line_id: line_id(batch, 1, "grist"), amount: "10"}, ctx.user)

      assert eq(on_hand(ctx.g1), 390)
      assert reload(batch).batch_number == "901"
    end

    test "Need: a turn's checked line stops counting; the other turn's still counts", ctx do
      batch = plan(ctx)
      start!(batch, 1, ctx.user)

      {:ok, _} =
        BrewDay.check(batch, 1, %{line_id: line_id(batch, 1, "grist"), amount: "315"}, ctx.user)

      need = Need.compute(NeedInput.build(today: Tasks.today()))
      grist = need.by_batch |> Map.get(batch.id, []) |> Enum.filter(&(&1.section == "grist"))
      counted = Enum.filter(grist, & &1.counted)
      checked = Enum.filter(grist, &(&1.reason == "checked"))
      assert [%{turn_numbers: [2]} = c] = counted
      assert eq(c.amount, 315)
      assert [%{turn_numbers: [1]}] = checked

      hop = need.by_batch |> Map.get(batch.id) |> Enum.filter(&(&1.section == "hop_brew_day"))
      assert [%{turn_numbers: [1, 2], counted: true}] = hop
    end

    test "Make a draft takes the used amounts of the last finished turn", ctx do
      batch = plan(ctx)
      start!(batch, 1, ctx.user)

      {:ok, _} =
        BrewDay.check(batch, 1, %{line_id: line_id(batch, 1, "grist"), amount: "300"}, ctx.user)

      {:ok, _} = BrewDay.finish_turn(batch, 1, %{}, ctx.user)
      {:ok, draft} = BatchCopy.make_draft(reload(batch), nil, ctx.user)

      grist =
        Repo.one!(from(l in Line, where: l.version_id == ^draft.id and l.section == "grist"))

      assert eq(grist.amount, 300)
      assert grist.preferred_lot_id == ctx.g1.id
    end
  end

  describe "the routes, the device and the drift guard" do
    setup ctx do
      device = AccountsFixtures.device_fixture(%{home: "brewery", name: "Brewhouse"})
      token = AccountsFixtures.device_token_fixture(device, "Brewhouse Tab")
      {_tap, tap_token} = taproom_device()
      Map.merge(ctx, %{device: device, token: token, tap_token: tap_token})
    end

    test "the screen's lines are lines_for_turn/2's (drift guard)", ctx do
      batch = plan(ctx)
      start!(batch, 1, ctx.user)

      body =
        call(ctx.user, :get, "/api/production/batches/#{batch.id}/turns/1") |> json_response(200)

      read = BatchCopy.lines_for_turn(reload(batch), 1)
      want = for l <- read.lines, l.section != "yeast", do: l.batch_line_id
      assert Enum.map(body["data"]["lines"], & &1["id"]) == want
      groups = Map.new(body["data"]["lines"], &{&1["section"], &1["group"]})
      assert groups == %{"grist" => "mash", "hop_brew_day" => "boil", "hop_dry" => "later"}
      assert body["data"]["turn"]["holder"]["name"] == ctx.user.name
    end

    # Stop 2 Playwright: the turn screen sends a UUID `client_id`; `ParamIds`
    # took it for a row's id ("client id: is invalid") until it was exempted.
    test "a check through the route with the screen's UUID client id; a repeat is one check",
         ctx do
      batch = plan(ctx)
      base = "/api/production/batches/#{batch.id}/turns/1"
      call(ctx.user, :post, base <> "/start", %{}) |> json_response(200)
      grain = line_id(batch, 1, "grist")
      params = %{line_id: grain, sacks: "2", loose: "10", client_id: Ecto.UUID.generate()}

      first = call(ctx.user, :post, base <> "/checks", params) |> json_response(200)
      again = call(ctx.user, :post, base <> "/checks", params) |> json_response(200)
      assert again["data"]["repeat"] == true
      assert again["data"]["check"]["id"] == first["data"]["check"]["id"]
      assert Repo.aggregate(BrewTurnCheck, :count) == 1
    end

    test "the device starts and checks only with a code, as that person", ctx do
      batch = plan(ctx)
      base = "/api/production/batches/#{batch.id}/turns/1"

      assert call_device(ctx.token, :get, base).status == 200

      assert %{"error" => "staff_code_required"} =
               call_device(ctx.token, :post, base <> "/start", %{}) |> json_response(422)

      body =
        call_device(ctx.token, :post, base <> "/start", %{staff_code: "2222"})
        |> json_response(200)

      assert body["recorded_as"] == ctx.p["brewer2"].name
      assert body["data"]["turn"]["holder"]["id"] == ctx.p["brewer2"].id

      grain = line_id(batch, 1, "grist")

      body =
        call_device(ctx.token, :post, base <> "/checks", %{
          line_id: grain,
          amount: "10",
          staff_code: "1111"
        })
        |> json_response(200)

      assert body["data"]["check"]["by"]["id"] == ctx.p["brewer1"].id
      assert body["data"]["check"]["device"] == "Brewhouse"
      m = Repo.one!(from(m in Movement, where: m.kind == "used"))
      assert m.entered_by_id == ctx.p["brewer1"].id and m.entered_on_device_id == ctx.device.id

      # A Taproom person's real code can't do this here (not counted).
      assert %{"error" => "staff_code_not_allowed"} =
               call_device(ctx.token, :post, base <> "/hand_over", %{staff_code: "3333"})
               |> json_response(422)

      # Any other device: the Brewery plug's 403.
      assert call_device(ctx.tap_token, :get, base).status == 403

      assert call_device(ctx.tap_token, :post, base <> "/start", %{staff_code: "1111"}).status ==
               403
    end

    test "people outside the Brewery get 403; a stale check is 409 with the sentence", ctx do
      batch = plan(ctx)
      base = "/api/production/batches/#{batch.id}/turns/1"
      assert status(ctx.p["bartender1"], :get, base) == 403
      call(ctx.user, :post, base <> "/start", %{}) |> json_response(200)
      grain = line_id(batch, 1, "grist")

      call(ctx.p["brewer2"], :post, base <> "/checks", %{line_id: grain, amount: "5"})
      |> json_response(200)

      body =
        call(ctx.user, :post, base <> "/checks", %{line_id: grain, amount: "6"})
        |> json_response(409)

      assert body["error"] == "stale_check"
      assert body["message"] =~ "#{ctx.p["brewer2"].name} checked this line at"

      check = Repo.one!(BrewTurnCheck)

      call(ctx.user, :patch, "/api/production/turn_checks/#{check.id}", %{
        amount: "4",
        lock_version: 1
      })
      |> json_response(200)

      assert call(ctx.user, :delete, "/api/production/turn_checks/#{check.id}", %{lock_version: 1}).status ==
               409

      call(ctx.user, :delete, "/api/production/turn_checks/#{check.id}", %{lock_version: 2})
      |> json_response(200)
    end

    test "Change on the turn screen: this turn only, refused on a checked line", ctx do
      batch = plan(ctx)
      base = "/api/production/batches/#{batch.id}/turns/1"
      call(ctx.user, :post, base <> "/start", %{}) |> json_response(200)
      hop = line_id(batch, 1, "hop_brew_day")

      body =
        call(ctx.user, :patch, base <> "/lines/#{hop}", %{scope: "turn", amount_text: "2.5"})
        |> json_response(200)

      line = Enum.find(body["data"]["lines"], &(&1["id"] == hop))
      assert line["planned"] in ["2.5", "2.5000"]

      assert :amount in hd(
               BatchCopy.lines_for_turn(reload(batch), 1).lines
               |> Enum.filter(&(&1.batch_line_id == hop))
             ).overridden

      call(ctx.user, :post, base <> "/checks", %{line_id: hop, amount: "2.5"})
      |> json_response(200)

      assert %{"errors" => %{"base" => [msg]}} =
               call(ctx.user, :patch, base <> "/lines/#{hop}", %{scope: "turn", amount_text: "3"})
               |> json_response(422)

      assert msg =~ "checked off"
    end

    # D66 local QA gap 10: History showed the UTC date beside the Denver
    # time ("2026-12-17 · 22:04" for Dec 16 at 22:04).
    test "History: the Denver date beside the Denver time", ctx do
      batch = plan(ctx)
      base = "/api/production/batches/#{batch.id}/turns/1"
      call(ctx.user, :post, base <> "/start", %{}) |> json_response(200)
      t = Repo.get_by!(BrewTurn, batch_id: batch.id, turn_number: 1)

      Repo.update_all(from(e in TurnEvent, where: e.brew_turn_id == ^t.id),
        set: [at: ~U[2026-12-17 05:04:00Z]]
      )

      [e | _] = call(ctx.user, :get, base) |> json_response(200) |> get_in(["data", "history"])
      assert {e["date"], e["time"]} == {"2026-12-16", "22:04"}
    end

    # D66 local QA gap 6 (6896): brewer1 changes the hop 2 → 1.5; brewer2,
    # whose screen still shows 2, sends 1.0: refused with brewer1's name, 1.5 stays.
    test "a stale Change… gets the stale sentence; the first change stays", ctx do
      batch = plan(ctx)
      base = "/api/production/batches/#{batch.id}/turns/1"
      call(ctx.user, :post, base <> "/start", %{}) |> json_response(200)

      shown =
        call(ctx.p["brewer2"], :get, base)
        |> json_response(200)
        |> get_in(["data", "lines"])
        |> Enum.find(&(&1["section"] == "hop_brew_day"))

      previous =
        Map.take(
          shown,
          ~w(amount_text preferred_lot_id minutes product_id ingredient_id form use)
        )

      hop = shown["id"]

      call(ctx.user, :patch, base <> "/lines/#{hop}", %{
        scope: "turn",
        amount_text: "1.5",
        previous: previous
      })
      |> json_response(200)

      assert %{"error" => "stale_line", "message" => msg} =
               call(ctx.p["brewer2"], :patch, base <> "/lines/#{hop}", %{
                 scope: "turn",
                 amount_text: "1.0",
                 previous: previous
               })
               |> json_response(409)

      assert msg =~ ctx.user.name and msg =~ "changed this line at"
      line = Enum.find(lines_of(batch, 1), &(&1.id == hop))
      assert Decimal.eq?(line.planned, "1.5")

      # From the screen as it is now, brewer2's change goes through.
      now =
        call(ctx.p["brewer2"], :get, base)
        |> json_response(200)
        |> get_in(["data", "lines"])
        |> Enum.find(&(&1["id"] == hop))
        |> Map.take(~w(amount_text preferred_lot_id minutes product_id ingredient_id form use))

      call(ctx.p["brewer2"], :patch, base <> "/lines/#{hop}", %{
        scope: "turn",
        amount_text: "1.0",
        previous: now
      })
      |> json_response(200)

      assert Decimal.eq?(Enum.find(lines_of(batch, 1), &(&1.id == hop)).planned, "1.0")
    end

    # D66 local QA gap 3 (spec §4.2): Change… swaps the Use (and the product).
    test "Change… changes a hop's Use and a grain line's product for this turn", ctx do
      batch = plan(ctx)
      base = "/api/production/batches/#{batch.id}/turns/1"
      call(ctx.user, :post, base <> "/start", %{}) |> json_response(200)
      hop = line_id(batch, 1, "hop_brew_day")
      grain = line_id(batch, 1, "grist")
      other = IngredientFixtures.product!(ctx.c.two_row, ctx.c.rahr, [], "[TEST] Other 2-Row")

      call(ctx.user, :patch, base <> "/lines/#{hop}", %{
        scope: "turn",
        use: "whirlpool",
        minutes: "20"
      })
      |> json_response(200)

      call(ctx.user, :patch, base <> "/lines/#{grain}", %{scope: "turn", product_id: other.id})
      |> json_response(200)

      lines = lines_of(batch, 1)
      assert Enum.find(lines, &(&1.id == hop)).use == "whirlpool"
      assert Enum.find(lines, &(&1.id == grain)).product_id == other.id
      # Turn 2 keeps the recipe's.
      lines2 = lines_of(batch, 2)
      assert Enum.find(lines2, &(&1.id == hop)).use == "boil"
      assert Enum.find(lines2, &(&1.id == grain)).product_id == ctx.c.product.id

      # D66 local QA gap 14: the History names the line and says what changed.
      t = turn(batch, 1)

      [hop_event, grain_event] =
        Repo.all(
          from(e in TurnEvent,
            where: e.brew_turn_id == ^t.id and e.kind == "changed",
            order_by: e.id
          )
        )

      assert %{"line" => hop_name, "text" => "Whirlpool, 60 → 20 min"} = hop_event.payload
      assert is_binary(hop_name) and hop_name != "A line"
      assert %{"line" => grain_name, "text" => "now " <> other_name} = grain_event.payload
      assert grain_name =~ "2-Row" and other_name =~ "Other 2-Row"
    end
  end

  describe "the turn screen's other asks (Stop 2 UI)" do
    test "a recipe-less batch's turn 1 preview: today and the next number, no row yet", ctx do
      batch = plan!(brand!("[TEST] Preview brand"), ctx.template, Tasks.today())

      {:ok, pre} = BrewDay.start_turn(batch, 1, %{preview: true}, ctx.user)
      assert pre.turn == 1 and pre.numbering and pre.recipe_version_id == nil
      assert pre.brew_date == Date.to_iso8601(Tasks.today())
      assert Repo.all(from(t in BrewTurn, where: t.batch_id == ^batch.id)) == []
    end

    test "the brewer picks the lot to start from; the rest spills on", ctx do
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      grain = line_id(batch, 1, "grist")

      {:ok, r} =
        BrewDay.check(batch, 1, %{line_id: grain, amount: "1100", lot_id: ctx.g2.id}, ctx.user)

      # G-2 (1000) first, then 100 from G-1.
      assert eq(on_hand(ctx.g2), 0)
      assert eq(on_hand(ctx.g1), 300)
      assert [%{lot_number: "G-1"}] = r.switched

      hop = line_id(batch, 1, "hop_brew_day")

      assert {:error, {:invalid, %{base: ["That lot isn't one of this line's lots."]}}} =
               BrewDay.check(batch, 1, %{line_id: hop, amount: "1", lot_id: ctx.g1.id}, ctx.user)
    end

    test "step_turns: a Brew day's turns by day; any other step has none", ctx do
      batch = plan(ctx, %{"turns" => "3"}) |> reload()
      step = Repo.preload(brew_step(batch), :step_type)
      assert BrewDay.step_turns(step, batch) == [1, 2, 3]

      fdh = Repo.preload(named(batch, "FDH"), :step_type)
      assert BrewDay.step_turns(fdh, batch) == []

      two = plan(ctx, %{"turns" => "3", "brew_two_days" => "true"}) |> reload()
      [d1, d2] = BrewDay.brew_steps(two.id) |> Repo.preload(:step_type)
      assert BrewDay.step_turns(d1, two) == [1, 2]
      assert BrewDay.step_turns(d2, two) == [3]
    end
  end

  describe "Undo start (Matt, LEAD 4)" do
    setup ctx do
      device = AccountsFixtures.device_fixture(%{home: "brewery", name: "Brewhouse"})
      token = AccountsFixtures.device_token_fixture(device, "Brewhouse Tab")
      Map.merge(ctx, %{token: token})
    end

    defp undo(batch, n, user, attrs \\ %{}), do: BrewDay.undo_start(batch, n, attrs, user)

    test "the last started turn: Planned again, the number freed, the copy gone; then the batch deletes",
         ctx do
      batch = plan(ctx)
      assert reload(batch).batch_number == nil
      start!(batch, 1, ctx.user)
      started = reload(batch)
      assert started.status == "brewing" and started.batch_number != nil

      assert Repo.exists?(
               from(l in RockcutApi.Production.BatchRecipeLine, where: l.batch_id == ^batch.id)
             )

      assert {:ok, {turn, _renumbered}} = undo(batch, 1, ctx.user)
      assert turn.status == "not_started" and turn.holder_id == nil and turn.brew_date == nil

      batch = reload(batch)
      assert batch.status == "planned" and batch.batch_number == nil

      refute Repo.exists?(
               from(l in RockcutApi.Production.BatchRecipeLine, where: l.batch_id == ^batch.id)
             )

      assert Enum.any?(BrewDay.events(turn.id), &(&1.kind == "start_undone"))

      assert {:ok, _} = RockcutApi.Production.Batches.delete_planned(batch)
    end

    test "another turn still started: the batch stays Brewing with its number", ctx do
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      start!(batch, 2, ctx.user)
      number = reload(batch).batch_number
      assert {:ok, _} = undo(batch, 2, ctx.user)
      batch = reload(batch)
      assert batch.status == "brewing" and batch.batch_number == number
      assert turn(batch, 2).status == "not_started"
    end

    test "refused once a line is checked, or a reading is in, with a plain sentence", ctx do
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      grain = line_id(batch, 1, "grist")
      {:ok, r} = BrewDay.check(batch, 1, %{line_id: grain, amount: "10"}, ctx.user)

      assert {:error, {:invalid, %{base: [msg]}}} = undo(batch, 1, ctx.user)

      assert msg ==
               "Turn 1 has lines checked off, so its start can't be undone. Un-check them first."

      {:ok, _} = BrewDay.uncheck(r.check.id, %{}, ctx.user)
      assert {:ok, _} = undo(batch, 1, ctx.user)
      start!(reload(batch), 1, ctx.user)
      {:ok, _} = BrewDay.set_reading(reload(batch), 1, %{key: "og", value: "1.050"}, ctx.user)

      assert {:error,
              {:invalid,
               %{base: ["Turn 1 has readings, so its start can't be undone. Clear them first."]}}} =
               undo(batch, 1, ctx.user)
    end

    test "its holder or a Brewery manager; another brewer is forbidden", ctx do
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      assert {:error, {:undo_start_not_yours, _}} = undo(batch, 1, ctx.p["brewer2"])
      assert {:ok, _} = undo(batch, 1, ctx.p["breweryMgr"])

      start!(batch, 1, ctx.p["brewer2"])
      assert {:ok, _} = undo(batch, 1, ctx.p["brewer2"])
    end

    test "a recipe-less batch: its turn row goes, Planned again", ctx do
      batch = plan!(brand!("[TEST] Undo no recipe"), ctx.template, Tasks.today())
      start!(batch, 1, ctx.user)
      assert {:ok, _} = undo(batch, 1, ctx.user)
      assert reload(batch).status == "planned"
      assert Repo.all(from(t in BrewTurn, where: t.batch_id == ^batch.id)) == []
    end

    test "the route: the device needs a code, and the code's person must hold the turn or manage",
         ctx do
      batch = plan(ctx)
      base = "/api/production/batches/#{batch.id}/turns/1"
      call_device(ctx.token, :post, base <> "/start", %{staff_code: "1111"}) |> json_response(200)

      assert %{"error" => "staff_code_required"} =
               call_device(ctx.token, :post, base <> "/undo_start", %{}) |> json_response(422)

      assert call_device(ctx.token, :post, base <> "/undo_start", %{staff_code: "2222"}).status ==
               403

      body =
        call_device(ctx.token, :post, base <> "/undo_start", %{staff_code: "1111"})
        |> json_response(200)

      assert body["data"]["turn"]["status"] == "not_started"
      assert body["data"]["batch"]["status"] == "planned"
      assert body["recorded_as"] == ctx.user.name
    end
  end
end
