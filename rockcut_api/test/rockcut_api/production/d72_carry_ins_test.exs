defmodule RockcutApi.Production.D72CarryInsTest do
  @moduledoc """
  D72 Stop 0, the D66 DEV QA carry-ins on the API:

    * 7094 (GAP 1; decisions 25–26): the bittering default's question
      answered once: Yes twice (at once) makes one draft, No is kept after a
      reload, both write a turn event; people only;
    * 7095 (GAP 5): Make a draft copies the turn's used amounts unscaled
      (QA's numbers: 380 lb stays 380, Whirlfloc 15 stays 15);
    * 7096 (GAP 8; L13): Link a source keeps the recorded cells; a lot needs
      the amount in its unit.

  Made-up `[TEST]` recipes, stock and yeast only.
  """
  use RockcutApiWeb.ConnCase, async: false

  import Ecto.Query
  import RockcutApi.PersonaFixtures, except: [reload: 1]
  import RockcutApi.ProductionFixtures

  alias RockcutApi.{AccountsFixtures, IngredientFixtures, RecipeFixtures, Recipes, Repo, Tasks}
  alias RockcutApi.Brewing.BrewTurn
  alias RockcutApi.Ingredients.Inventory

  alias RockcutApi.Production.{
    BatchCopy,
    BitteringAnswers,
    BrewDay,
    BrewTurnBitteringAnswer,
    TurnCalc,
    TurnEvent,
    TurnPitches
  }

  alias RockcutApi.Recipes.{Line, Version}

  setup do
    p = personas(~w(owner brewer1 brewer2))
    c = IngredientFixtures.grain_catalog!()
    h = IngredientFixtures.hop_catalog!(c)
    IngredientFixtures.stocked_lot!(c.product, ~D[2026-01-05], "2000", "G-1")
    h1 = IngredientFixtures.hop_lot!(h.hop_product, ~D[2026-01-05], "10", "12.0", "H-12")
    h2 = IngredientFixtures.hop_lot!(h.hop_product, ~D[2026-02-05], "20", "14.0", "H-14")

    brand =
      brand!("[TEST] Carry-ins brand")
      |> Ecto.Changeset.change(
        target_ibu: Decimal.new(30),
        attenuation_typical_pct: Decimal.new(75)
      )
      |> Repo.update!()

    recipe = RecipeFixtures.recipe!(brand, %{name: "[TEST] Carry-ins A"})
    draft = RecipeFixtures.version!(recipe)

    RecipeFixtures.line!(draft, %{
      section: "grist",
      product_id: c.product.id,
      amount: 380,
      amount_text: "380",
      unit: "lb",
      use: "mash"
    })

    RecipeFixtures.line!(draft, %{
      section: "hop_brew_day",
      ingredient_id: h.citra.id,
      form: "T90 Pellet",
      amount: Decimal.new("1.5"),
      amount_text: "1.5",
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
      amount: 1,
      amount_text: "1",
      unit: "lb",
      use: "whirlpool",
      minutes: 20,
      preferred_lot_id: h1.id
    })

    {:ok, v} = Recipes.publish(draft.id, "minor", p["owner"])

    %{
      p: p,
      user: p["brewer1"],
      c: c,
      h: h,
      h1: h1,
      h2: h2,
      brand: brand,
      v: v,
      template: ale_template!()
    }
  end

  defp plan(ctx, version \\ nil) do
    plan!(ctx.brand, ctx.template, Tasks.today(), %{
      "recipe_version_id" => (version || ctx.v).id,
      "turns" => "2",
      "volume_bbl" => "14"
    })
  end

  defp start!(batch, n, user) do
    {:ok, {turn, _}} = BrewDay.start_turn(reload(batch), n, %{}, user)
    turn
  end

  defp turn(batch, n), do: Repo.get_by!(BrewTurn, batch_id: batch.id, turn_number: n)

  defp lines(batch, n) do
    {_read, lines, _salts} = BrewDay.turn_lines(reload(batch), turn(batch, n))
    lines
  end

  defp offer(batch, n) do
    b = reload(batch)
    t = turn(batch, n)
    {_read, lines, _} = BrewDay.turn_lines(b, t)
    TurnCalc.build(b, t, lines, TurnCalc.readings(t.id)).bittering_default
  end

  defp events(batch, n, kind),
    do:
      Repo.all(
        from(e in TurnEvent,
          where: e.brew_turn_id == ^turn(batch, n).id and e.kind == ^kind,
          order_by: e.id
        )
      )

  # The whirlpool hop drawn from H-14 (14 %) instead of the recipe's H-12: the question comes.
  defp asked!(ctx) do
    batch = plan(ctx)
    start!(batch, 1, ctx.user)
    whirl = Enum.find(lines(batch, 1), &(&1.use == "whirlpool"))

    {:ok, _} =
      BrewDay.check(
        reload(batch),
        1,
        %{line_id: whirl.batch_line_id, amount: "1", lots: [%{lot_id: ctx.h2.id, amount: "1"}]},
        ctx.user
      )

    offer = offer(batch, 1)
    assert offer, "no bittering-default question"
    {batch, offer}
  end

  defp drafts_of(recipe_id),
    do:
      Repo.aggregate(
        from(v in Version, where: v.recipe_id == ^recipe_id and v.status == "draft"),
        :count
      )

  describe "7094: the bittering default answered once" do
    test "Yes twice at once makes one draft; the question is gone; one event", ctx do
      {batch, offer} = asked!(ctx)
      before = drafts_of(ctx.v.recipe_id)
      parent = self()

      results =
        [ctx.user, ctx.p["brewer2"]]
        |> Enum.map(fn who ->
          Task.async(fn ->
            Ecto.Adapters.SQL.Sandbox.allow(Repo, parent, self())

            call(who, :post, "/api/batches/#{batch.id}/turns/1/bittering_draft", %{
              lb: offer.suggested_lb
            })
            |> json_response(200)
          end)
        end)
        |> Task.await_many()

      [a, b] = Enum.map(results, & &1["data"])
      assert a["version_id"] == b["version_id"] and a["answer"] == "yes"
      assert Enum.sort([a["repeat"], b["repeat"]]) == [false, true]
      assert drafts_of(ctx.v.recipe_id) == before + 1
      assert Repo.aggregate(BrewTurnBitteringAnswer, :count) == 1

      # A third Yes (another tap later) still answers the same draft.
      third =
        call(ctx.user, :post, "/api/batches/#{batch.id}/turns/1/bittering_draft", %{
          lb: offer.suggested_lb
        })
        |> json_response(200)

      assert third["data"]["version_id"] == a["version_id"]
      assert drafts_of(ctx.v.recipe_id) == before + 1

      assert offer(batch, 1) == nil

      screen =
        call(ctx.user, :get, "/api/production/batches/#{batch.id}/turns/1")
        |> json_response(200)

      assert [%{"version_id" => vid, "label" => label, "status" => "draft"}] =
               screen["data"]["bittering_drafts"]

      assert vid == a["version_id"] and label == a["label"]
      # D69 Stop 0 (D72 gap 13): the draft's own label already says Draft.
      assert label =~ ~r/^Draft \d+$/

      [e] = events(batch, 1, "bittering")
      draft = Repo.get!(Version, vid)

      assert %{"answer" => "yes", "draft" => ^label, "was" => "1.5", "lb" => lb} = e.payload
      assert e.payload["line"] =~ "Citra T90 Pellet"
      bitter = Repo.one!(from(l in Line, where: l.version_id == ^draft.id and l.bittering))
      assert lb == Decimal.to_string(Decimal.normalize(bitter.amount), :normal)
    end

    test "No is kept: not asked again after a reload; the event says kept", ctx do
      {batch, _offer} = asked!(ctx)
      before = drafts_of(ctx.v.recipe_id)

      body =
        call(ctx.user, :post, "/api/batches/#{batch.id}/turns/1/bittering_draft", %{answer: "no"})
        |> json_response(200)

      assert body["data"]["answer"] == "no" and body["data"]["version_id"] == nil
      assert drafts_of(ctx.v.recipe_id) == before
      # A reload works the offer out again: it stays away.
      assert offer(batch, 1) == nil

      screen =
        call(ctx.user, :get, "/api/production/batches/#{batch.id}/turns/1")
        |> json_response(200)

      assert screen["data"]["bittering_default"] == nil
      assert screen["data"]["bittering_drafts"] == []

      assert [%{payload: %{"answer" => "no", "was" => "1.5"}}] = events(batch, 1, "bittering")

      # Turn 2 is its own turn: answered nowhere yet.
      refute BitteringAnswers.answered?(turn(batch, 2).id, offer_line(batch))
    end

    test "people only: the brewhouse device gets 403, nothing stored", ctx do
      {batch, offer} = asked!(ctx)
      device = AccountsFixtures.device_fixture(%{home: "brewery", name: "Brewhouse"})
      token = AccountsFixtures.device_token_fixture(device, "Brewhouse Tab")

      call_device(token, :post, "/api/batches/#{batch.id}/turns/1/bittering_draft", %{
        lb: offer.suggested_lb,
        staff_code: "1111"
      })
      |> json_response(403)

      assert Repo.aggregate(BrewTurnBitteringAnswer, :count) == 0
      assert offer(batch, 1)
    end
  end

  defp offer_line(batch) do
    vid = reload(batch).recipe_version_id
    Repo.one!(from(l in Line, where: l.version_id == ^vid and l.bittering, select: l.id))
  end

  describe "D72 Stop 6a gap 10: the bittering default comes from the recipe's lines" do
    # QA's repro: the whirlpool hop swapped to Hop A for this turn only and
    # checked, then the bittering hop drawn from H-20 (20 %) instead of
    # H-12. The suggestion is a change to the recipe, so the swap (and its
    # alpha) can't move it: the same weight as a turn with no swap.
    defp check!(batch, line, lot, amount, user) do
      {:ok, _} =
        BrewDay.check(
          reload(batch),
          1,
          %{
            line_id: line.batch_line_id,
            amount: amount,
            lots: [%{lot_id: lot.id, amount: amount}]
          },
          user
        )
    end

    test "a this-turn-only hop swap doesn't change the suggested weight", ctx do
      hop_a =
        Repo.insert!(%RockcutApi.Brewing.Ingredient{
          name: "[TEST] Hop A",
          category_id: ctx.c.hops.id
        })

      hop_a_product =
        Repo.insert!(%RockcutApi.Ingredients.Product{
          ingredient_id: hop_a.id,
          manufacturer_party_id: ctx.h.ych.id,
          form: "T90 Pellet",
          origin: "USA"
        })

      ha = IngredientFixtures.hop_lot!(hop_a_product, ~D[2026-01-05], "20", "18.0", "HA-18")
      h20 = IngredientFixtures.hop_lot!(ctx.h.hop_product, ~D[2026-03-05], "20", "20.0", "H-20")

      # Batch 1 as written: whirlpool from H-12, bittering from H-20.
      plain = plan(ctx)
      start!(plain, 1, ctx.user)
      bitter = Enum.find(lines(plain, 1), &(&1.use == "boil"))
      whirl = Enum.find(lines(plain, 1), &(&1.use == "whirlpool"))
      check!(plain, whirl, ctx.h1, "1", ctx.user)
      check!(plain, bitter, h20, "1.5", ctx.user)
      want = offer(plain, 1)
      assert want, "no bittering-default question"

      # Batch 2: the whirlpool hop swapped to Hop A (18 %) for this turn only.
      swapped = plan(ctx)
      start!(swapped, 1, ctx.user)
      bitter2 = Enum.find(lines(swapped, 1), &(&1.use == "boil"))
      whirl2 = Enum.find(lines(swapped, 1), &(&1.use == "whirlpool"))

      call(
        ctx.user,
        :patch,
        "/api/production/batches/#{swapped.id}/turns/1/lines/#{whirl2.batch_line_id}",
        %{
          scope: "turn",
          ingredient_id: hop_a.id,
          preferred_lot_id: nil,
          form: "T90 Pellet",
          use: "whirlpool",
          minutes: "20",
          amount_text: "2"
        }
      )
      |> json_response(200)

      whirl2 = Enum.find(lines(swapped, 1), &(&1.batch_line_id == whirl2.batch_line_id))
      check!(swapped, whirl2, ha, "2", ctx.user)
      check!(swapped, bitter2, h20, "1.5", ctx.user)

      got = offer(swapped, 1)
      assert got, "no bittering-default question"
      assert got.suggested_lb == want.suggested_lb
      assert got.line_id == want.line_id
    end

    # D72 Stop 6b gap 18: the draft a Yes makes keeps the lot its weight was
    # sized for (H-20), so its own calc reads on target and suggests nothing.
    test "the Yes draft prefers the lot the weight was sized for; its calc has no new suggestion",
         ctx do
      h20 = IngredientFixtures.hop_lot!(ctx.h.hop_product, ~D[2026-03-05], "20", "20.0", "H-20")
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      bitter = Enum.find(lines(batch, 1), &(&1.use == "boil"))
      check!(batch, bitter, h20, "1.5", ctx.user)
      offer = offer(batch, 1)
      assert offer, "no bittering-default question"

      vid =
        call(ctx.user, :post, "/api/batches/#{batch.id}/turns/1/bittering_draft", %{
          lb: offer.suggested_lb
        })
        |> json_response(200)
        |> get_in(["data", "version_id"])

      draft = Recipes.get_version(vid)
      line = Repo.one!(from(l in Line, where: l.version_id == ^vid and l.bittering == true))
      assert line.preferred_lot_id == h20.id

      assert Decimal.equal?(
               line.amount,
               Decimal.from_float(offer.suggested_lb) |> Decimal.round(2)
             )

      c = draft |> RockcutApi.Recipes.CalcInput.build() |> RockcutApi.Recipes.Calc.calculate()

      refute c.bittering[:status] in ["suggest", "still_over"] and
               abs(c.bittering.suggested_lb - c.bittering.current_lb) >= 0.05,
             "the draft suggests #{inspect(c.bittering)}"

      # The source version is unchanged.
      src =
        Repo.one!(
          from(l in Line, where: l.version_id == ^offer.version_id and l.bittering == true)
        )

      assert src.preferred_lot_id != h20.id
    end

    # D72 Stop 6c gap 24: after a split the weight is sized at the alpha of the
    # lot the draft carries (the one drawn most), not the blend: the prompt's N
    # is the draft's weight, and the draft reads on target with no suggestion.
    test "gap 24: after a split (0.49/0.51, 0.3/0.7) or one lot, the Yes draft's weight is sized for its lot",
         ctx do
      h20 = IngredientFixtures.hop_lot!(ctx.h.hop_product, ~D[2026-03-05], "20", "20.0", "H-20")

      for {split, main} <- [
            {[{ctx.h1, "0.735"}, {h20, "0.765"}], h20},
            {[{ctx.h1, "0.45"}, {h20, "1.05"}], h20},
            {[{ctx.h1, "1.05"}, {h20, "0.45"}], ctx.h1},
            {[{h20, "1.5"}], h20}
          ] do
        batch = plan(ctx)
        start!(batch, 1, ctx.user)
        bitter = Enum.find(lines(batch, 1), &(&1.use == "boil"))

        {:ok, _} =
          BrewDay.check(
            reload(batch),
            1,
            %{
              line_id: bitter.batch_line_id,
              amount: "1.5",
              lots: for({lot, a} <- split, do: %{lot_id: lot.id, amount: a})
            },
            ctx.user
          )

        got = offer(batch, 1)

        if main == ctx.h1 do
          # Drawn most from the recipe's own lot (12 %): its weight already fits; no question.
          assert got == nil, "asked #{inspect(got)} for #{inspect(split)}"
        else
          assert got, "no bittering-default question for #{inspect(split)}"

          vid =
            call(ctx.user, :post, "/api/batches/#{batch.id}/turns/1/bittering_draft", %{
              lb: got.suggested_lb
            })
            |> json_response(200)
            |> get_in(["data", "version_id"])

          line = Repo.one!(from(l in Line, where: l.version_id == ^vid and l.bittering == true))
          assert line.preferred_lot_id == main.id

          assert Decimal.equal?(
                   line.amount,
                   Decimal.from_float(got.suggested_lb) |> Decimal.round(2)
                 )

          c =
            vid
            |> Recipes.get_version()
            |> RockcutApi.Recipes.CalcInput.build()
            |> RockcutApi.Recipes.Calc.calculate()

          refute c.bittering[:status] in ["suggest", "still_over"] and
                   abs(c.bittering.suggested_lb - c.bittering.current_lb) >= 0.05,
                 "#{inspect(split)}: the draft suggests #{inspect(c.bittering)}"
        end
      end
    end

    test "the swap alone (no lot change on a recipe hop) doesn't ask", ctx do
      hop_a =
        Repo.insert!(%RockcutApi.Brewing.Ingredient{
          name: "[TEST] Hop A",
          category_id: ctx.c.hops.id
        })

      hop_a_product =
        Repo.insert!(%RockcutApi.Ingredients.Product{
          ingredient_id: hop_a.id,
          manufacturer_party_id: ctx.h.ych.id,
          form: "T90 Pellet",
          origin: "USA"
        })

      ha = IngredientFixtures.hop_lot!(hop_a_product, ~D[2026-01-05], "20", "18.0", "HA-18")
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      whirl = Enum.find(lines(batch, 1), &(&1.use == "whirlpool"))

      call(
        ctx.user,
        :patch,
        "/api/production/batches/#{batch.id}/turns/1/lines/#{whirl.batch_line_id}",
        %{
          scope: "turn",
          ingredient_id: hop_a.id,
          preferred_lot_id: nil,
          form: "T90 Pellet",
          use: "whirlpool",
          minutes: "20",
          amount_text: "1"
        }
      )
      |> json_response(200)

      whirl = Enum.find(lines(batch, 1), &(&1.batch_line_id == whirl.batch_line_id))
      check!(batch, whirl, ha, "1", ctx.user)
      assert offer(batch, 1) == nil
    end
  end

  # D72 Stop 6b gap 14 (Matt): "Recipe expected" stays at the recipe. A Change… for this turn (or the remaining
  # turns) is the turn's own change, an override on the batch's copy: it doesn't move Recipe expected or the Brew
  # Log's header figures. An edit to the batch's own recipe (scope :batch, the batch recipe editor) does.
  describe "D72 Stop 6b gap 14: Recipe expected stays at the recipe" do
    defp targets(batch) do
      b = reload(batch)
      t = turn(batch, 1)
      {_read, lines, _} = BrewDay.turn_lines(b, t)
      TurnCalc.build(b, t, lines, TurnCalc.readings(t.id)).targets
    end

    defp log_ibu(batch),
      do: RockcutApi.Production.TurnBrewLog.build(reload(batch), turn(batch, 1)).sheet.header.ibu

    test "a this-turn Change moves the turn, not Recipe expected; a batch recipe edit moves both",
         ctx do
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      before = targets(batch)
      ibu_log = log_ibu(batch)
      whirl = Enum.find(lines(batch, 1), &(&1.use == "whirlpool"))

      call(
        ctx.user,
        :patch,
        "/api/production/batches/#{batch.id}/turns/1/lines/#{whirl.batch_line_id}",
        %{scope: "turn", amount_text: "0.25"}
      )
      |> json_response(200)

      turned = targets(batch)
      assert turned.ibu_projected < before.ibu_projected
      assert turned.ibu_recipe == before.ibu_recipe
      assert turned.og == before.og and turned.recipe == before.recipe
      assert turned.volume_target == before.volume_target
      # D72 Stop 6e §1 (Matt, 2026-12-23): the Brew Log's calc is the turn as planned, so a
      # this-turn Change moves it (Stop 6b held it at the recipe): the turn screen's projection.
      refute log_ibu(batch) == ibu_log
      assert log_ibu(batch) == :erlang.float_to_binary(turned.ibu_projected, decimals: 1)

      # The batch's own recipe: the bittering hop edited for the batch moves Recipe expected (and the log's calc).
      bitter = Enum.find(lines(batch, 1), &(&1.use == "boil"))

      {:ok, _} =
        BatchCopy.change_line(reload(batch), bitter.batch_line_id, %{"amount_text" => "3"},
          scope: :batch,
          actor: ctx.user
        )

      edited = targets(batch)
      assert edited.ibu_recipe > before.ibu_recipe
      refute log_ibu(batch) == ibu_log
    end
  end

  describe "7095: Make a draft copies the used amounts, unscaled" do
    test "380 lb stays 380 and Whirlfloc 15 stays 15 (knockout 7.5 against a 7.0 yield)", ctx do
      d65 = IngredientFixtures.d65_catalog!()
      whirlfloc = IngredientFixtures.none_product!(d65.whirlfloc, nil, "each", "[TEST] Whirlfloc")
      IngredientFixtures.stocked_lot!(whirlfloc, ~D[2026-01-05], "100", "WF-1")

      recipe = RecipeFixtures.recipe!(ctx.brand, %{name: "[TEST] Carry-ins draft"})
      draft = RecipeFixtures.version!(recipe, %{target_yield_bbl: Decimal.new("7.0")})

      RecipeFixtures.line!(draft, %{
        section: "grist",
        product_id: ctx.c.product.id,
        amount: 380,
        amount_text: "380",
        unit: "lb",
        use: "mash"
      })

      RecipeFixtures.line!(draft, %{
        section: "process_aid",
        product_id: whirlfloc.id,
        amount: 15,
        amount_text: "15",
        unit: "each",
        use: "kettle"
      })

      {:ok, v} = Recipes.publish(draft.id, "minor", ctx.p["owner"])
      batch = plan(ctx, v)
      start!(batch, 1, ctx.user)

      for l <- lines(batch, 1) do
        {:ok, _} =
          BrewDay.check(
            reload(batch),
            1,
            %{line_id: l.batch_line_id, amount: Decimal.to_string(l.planned)},
            ctx.user
          )
      end

      {:ok, _} =
        BrewDay.set_reading(reload(batch), 1, %{key: "knockout_volume", value: "7.5"}, ctx.user)

      {:ok, _} = BrewDay.set_reading(reload(batch), 1, %{key: "og", value: "1.050"}, ctx.user)
      t = turn(batch, 1)

      {:ok, _} =
        BrewDay.finish_turn(reload(batch), 1, %{"lock_version" => t.lock_version}, ctx.user)

      {:ok, made} = BatchCopy.make_draft(reload(batch), 1, ctx.user)
      rows = Repo.all(from(l in Line, where: l.version_id == ^made.id))
      grist = Enum.find(rows, &(&1.section == "grist"))
      aid = Enum.find(rows, &(&1.section == "process_aid"))

      assert Decimal.eq?(grist.amount, 380) and grist.amount_text in ["380", "380.0000"]
      assert Decimal.eq?(aid.amount, 15)
      assert Decimal.eq?(Decimal.round(aid.amount, 0), aid.amount)
    end
  end

  describe "7096: Link a source keeps the recorded pitch" do
    setup ctx do
      y = IngredientFixtures.yeast_catalog!()
      us05 = IngredientFixtures.yeast_product!(y.chico, y.fermentis, "[TEST] US-05")
      lot = IngredientFixtures.stocked_lot!(us05, ~D[2026-01-05], "10", "DQ-Y1")
      Map.merge(ctx, %{us05: us05, lot: lot})
    end

    defp no_record!(ctx) do
      batch = plan(ctx)
      start!(batch, 1, ctx.user)

      {:ok, %{pitch: p}} =
        BrewDay.pitch(
          reload(batch),
          1,
          %{source: "none", product_id: ctx.us05.id, lb: "20"},
          ctx.user
        )

      assert p.cells_billions && Decimal.gt?(p.cells_billions, 0)
      {batch, p}
    end

    test "a lot: the amount is required in its unit; the recorded cells stay", ctx do
      {_batch, p} = no_record!(ctx)

      assert {:error, {:invalid, %{base: [sentence]}}} =
               TurnPitches.link(p.id, %{source: "lot", lot_id: ctx.lot.id}, ctx.user)

      assert sentence =~ "Enter how many" and sentence =~ "were pitched"
      assert Decimal.eq?(Inventory.on_hand_by_lot([ctx.lot.id])[ctx.lot.id], 10)

      {:ok, %{pitch: linked}} =
        TurnPitches.link(p.id, %{source: "lot", lot_id: ctx.lot.id, quantity: "1"}, ctx.user)

      assert linked.source == "lot" and Decimal.eq?(linked.quantity, 1)
      assert Decimal.eq?(linked.cells_billions, p.cells_billions)
      assert Decimal.eq?(Inventory.on_hand_by_lot([ctx.lot.id])[ctx.lot.id], 9)
    end

    test "a brink: the recorded lb and cells stay; cells: source counts them from the brink",
         ctx do
      brink = IngredientFixtures.brink!("[TEST] YB-L")
      source = IngredientFixtures.batch!("T#{System.unique_integer([:positive])}", "completed")

      {:ok, _} =
        RockcutApi.Yeast.Harvests.harvest(
          %{
            "brink_id" => brink.id,
            "lb" => "80",
            "occurred_on" => Date.to_iso8601(Date.add(Tasks.today(), -5)),
            "batch_id" => source.id,
            "product_ids" => [ctx.us05.id],
            "generation" => 2
          },
          ctx.user
        )

      {:ok, _} =
        RockcutApi.Yeast.Counts.create(
          %{
            "brink_id" => brink.id,
            "counted_on" => Date.to_iso8601(Date.add(Tasks.today(), -2)),
            "viable_millions_per_ml" => "3000",
            "viability_pct" => "95"
          },
          ctx.user
        )

      {_batch, p} = no_record!(ctx)

      {:ok, %{pitch: kept}} =
        TurnPitches.link(p.id, %{source: "brink", brink_id: brink.id}, ctx.user)

      assert Decimal.eq?(kept.lb, 20) and Decimal.eq?(kept.cells_billions, p.cells_billions)

      # Another no-record pitch, linked with the brink's count for the cells.
      {_batch2, p2} = no_record!(ctx)

      {:ok, %{pitch: counted}} =
        TurnPitches.link(p2.id, %{source: "brink", brink_id: brink.id, cells: "source"}, ctx.user)

      refute Decimal.eq?(counted.cells_billions, p2.cells_billions)
    end
  end

  describe "D72 Stop 4 (decision 36, 7113): Link a source keeps the pitcher" do
    setup ctx do
      y = IngredientFixtures.yeast_catalog!()
      us05 = IngredientFixtures.yeast_product!(y.chico, y.fermentis, "[TEST] US-05")
      brink = IngredientFixtures.brink!("[TEST] YB-K")
      source = IngredientFixtures.batch!("T#{System.unique_integer([:positive])}", "completed")

      {:ok, _} =
        RockcutApi.Yeast.Harvests.harvest(
          %{
            "brink_id" => brink.id,
            "lb" => "80",
            "occurred_on" => Date.to_iso8601(Date.add(Tasks.today(), -5)),
            "batch_id" => source.id,
            "product_ids" => [us05.id],
            "generation" => 2
          },
          ctx.user
        )

      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      Map.merge(ctx, %{us05: us05, brink: brink, batch: batch})
    end

    defp none_pitch!(ctx, by) do
      {:ok, %{pitch: p}} =
        BrewDay.pitch(
          reload(ctx.batch),
          1,
          %{source: "none", product_id: ctx.us05.id, lb: "20"},
          by
        )

      p
    end

    defp history_texts(ctx),
      do:
        BrewDay.events(turn(ctx.batch, 1).id)
        |> Enum.map(&RockcutApi.Production.TurnSentences.text/1)

    test "another person links: the row keeps the pitcher and adds linked by; History names the linker",
         ctx do
      p = none_pitch!(ctx, ctx.p["brewer1"])

      {:ok, %{pitch: linked}} =
        TurnPitches.link(p.id, %{source: "brink", brink_id: ctx.brink.id}, ctx.p["brewer2"])

      json = TurnPitches.pitch_json(linked)
      assert json.by.name == ctx.p["brewer1"].name
      assert json.linked_by.name == ctx.p["brewer2"].name
      assert %DateTime{} = json.linked_at

      assert "#{ctx.p["brewer2"].name} linked the source: [TEST] YB-K (20 lb)" in history_texts(
               ctx
             )

      # The batch page's Log reads the same sentence (decision 30).
      log = RockcutApi.Production.BatchLog.timeline(ctx.batch.id) |> Enum.map(& &1.text)
      assert "#{ctx.p["brewer2"].name} linked the source: [TEST] YB-K (20 lb)" in log
    end

    # D72 Stop 7b gap 7 (Matt): who linked it is recorded either way; the Turn log line stays plain.
    test "the same person links: recorded, the Turn log line unchanged", ctx do
      p = none_pitch!(ctx, ctx.p["brewer1"])

      {:ok, %{pitch: linked}} =
        TurnPitches.link(p.id, %{source: "brink", brink_id: ctx.brink.id}, ctx.p["brewer1"])

      json = TurnPitches.pitch_json(linked)
      assert json.linked_by.id == ctx.p["brewer1"].id and json.linked_at
      linked_texts = Enum.filter(history_texts(ctx), &(&1 =~ "inked"))
      assert [only] = linked_texts
      assert String.starts_with?(only, "Linked a source: ")
    end

    test "the brewhouse device with Staff 2's code: the person and on <device>", ctx do
      device = AccountsFixtures.device_fixture(%{home: "brewery", name: "Brewhouse"})
      token = AccountsFixtures.device_token_fixture(device, "Brewhouse Tab")
      {:ok, _} = RockcutApi.StaffCodes.set(ctx.p["brewer2"], "2222", ctx.p["owner"])
      p = none_pitch!(ctx, ctx.p["brewer1"])
      record = RockcutApi.Yeast.Harvests.open_record(ctx.brink.id)

      body =
        call_device(token, :post, "/api/production/turn_pitches/#{p.id}/link", %{
          source: "brink",
          brink_id: ctx.brink.id,
          record_lock_version: record && record.lock_version,
          lock_version: p.lock_version,
          staff_code: "2222"
        })
        |> json_response(200)

      pitch = body["data"]["pitch"]
      assert pitch["by"]["name"] == ctx.p["brewer1"].name
      assert pitch["linked_by"]["name"] == ctx.p["brewer2"].name
      assert pitch["linked_device"] == "Brewhouse"

      [event | _] = body["data"]["history"]
      assert event["text"] == "#{ctx.p["brewer2"].name} linked the source: [TEST] YB-K (20 lb)"
      assert event["by"]["name"] == ctx.p["brewer2"].name
      assert event["device"] == "Brewhouse"
    end
  end

  # D72 Stop 6c gap 23: the Brew Log's Total grist follows the rows: what went
  # in where a line is checked, the plan where it isn't.
  describe "D72 Stop 6c gap 23: Total grist" do
    test "a Change to 1,250 this turn, 390 checked: the row reads 390.0 (plan 1,250.0), the total 390.0",
         ctx do
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      grain = Enum.find(lines(batch, 1), &(&1.section == "grist"))
      path = "/api/production/batches/#{batch.id}/turns/1/lines/#{grain.batch_line_id}"

      # Not checked: the plan, both before and after the Change.
      sheet = fn ->
        RockcutApi.Production.TurnBrewLog.build(reload(batch), turn(batch, 1)).sheet
      end

      assert sheet.().total_grist == "380.0"
      call(ctx.user, :patch, path, %{scope: "turn", amount_text: "1250"}) |> json_response(200)
      assert sheet.().total_grist == "1,250.0"

      grain = Enum.find(lines(batch, 1), &(&1.section == "grist"))

      {:ok, _} =
        BrewDay.check(reload(batch), 1, %{line_id: grain.batch_line_id, amount: "390"}, ctx.user)

      s = sheet.()
      [row] = s.grist
      assert row.lb == "1,250.0"
      assert row.recorded.lb == "390.0"
      assert s.total_grist == "390.0"
    end
  end
end
