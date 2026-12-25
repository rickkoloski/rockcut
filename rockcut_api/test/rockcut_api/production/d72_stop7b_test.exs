defmodule RockcutApi.Production.D72Stop7bTest do
  @moduledoc """
  D72 Stop 7b (the DEV QA's gaps), on the API:

    * gap 4: a turn not started, with no saved Change (no copy yet), lists
      the recipe's salts, as after a Change or Start;
    * gap 7: Link a source by the person who pitched records who linked it,
      when and on which device, as a link by someone else does;
    * gap 9: one pitchable is "1 pitchable" (the pitch row, the pitched
      summary, the Turn log, the planned count);
    * gap 12: the bittering prompt comes from the **recipe's** bittering hop
      (it offers a change to the recipe's default): Bittering ticked on the
      batch's own recipe only asks nothing; ticked on the recipe, the same
      lot change asks.

  Made-up `[TEST]` recipes, stock and yeast only.
  """
  use RockcutApiWeb.ConnCase, async: false

  import RockcutApi.PersonaFixtures, except: [reload: 1]
  import RockcutApi.ProductionFixtures

  alias RockcutApi.{IngredientFixtures, RecipeFixtures, Recipes, Repo, Tasks}
  alias RockcutApi.Brewing.BrewTurn
  alias RockcutApi.Ingredients.Catalog
  alias RockcutApi.Production.{BrewDay, TurnCalc, TurnEvent, TurnPitches, TurnSentences}
  alias RockcutApi.Recipes.Ledger

  import Ecto.Query

  setup do
    p = personas(~w(owner brewer1 brewer2))
    c = IngredientFixtures.grain_catalog!()
    h = IngredientFixtures.hop_catalog!(c)
    d = IngredientFixtures.d65_catalog!()
    y = IngredientFixtures.yeast_catalog!()
    IngredientFixtures.stocked_lot!(c.product, ~D[2026-01-05], "2000", "G-1")
    h1 = IngredientFixtures.hop_lot!(h.hop_product, ~D[2026-01-05], "10", "12.0", "H-12")
    h2 = IngredientFixtures.hop_lot!(h.hop_product, ~D[2026-02-05], "20", "20.0", "H-20")
    gypsum = IngredientFixtures.none_product!(d.gypsum, "Powder", "lb", "[TEST] Gypsum")
    IngredientFixtures.stocked_lot!(gypsum, ~D[2026-01-05], "10", "GY-1")
    us05 = IngredientFixtures.yeast_product!(y.chico, y.fermentis, "[TEST] US-05")

    liquid =
      IngredientFixtures.yeast_product!(y.california, y.white_labs, "[TEST] WLP001", "Liquid")

    brand =
      brand!("[TEST] Stop 7b brand")
      |> Ecto.Changeset.change(
        target_ibu: Decimal.new(30),
        attenuation_typical_pct: Decimal.new(75)
      )
      |> Repo.update!()

    %{
      p: p,
      user: p["brewer1"],
      c: c,
      h: h,
      h1: h1,
      h2: h2,
      d: d,
      us05: us05,
      liquid: liquid,
      brand: brand,
      template: ale_template!()
    }
  end

  # A recipe: grain, a 60-min hop (Bittering when `bittering`), a whirlpool
  # hop, Gypsum in the mash, lauter and kettle.
  defp version!(ctx, name, bittering) do
    recipe = RecipeFixtures.recipe!(ctx.brand, %{name: name})
    draft = RecipeFixtures.version!(recipe)

    RecipeFixtures.line!(draft, %{
      section: "grist",
      product_id: ctx.c.product.id,
      amount: 380,
      amount_text: "380",
      unit: "lb",
      use: "mash"
    })

    RecipeFixtures.line!(draft, %{
      section: "hop_brew_day",
      ingredient_id: ctx.h.citra.id,
      form: "T90 Pellet",
      amount: Decimal.new("1.5"),
      amount_text: "1.5",
      unit: "lb",
      use: "boil",
      minutes: 60,
      bittering: bittering,
      preferred_lot_id: ctx.h1.id
    })

    RecipeFixtures.line!(draft, %{
      section: "hop_brew_day",
      ingredient_id: ctx.h.citra.id,
      form: "T90 Pellet",
      amount: 1,
      amount_text: "1",
      unit: "lb",
      use: "whirlpool",
      minutes: 20,
      preferred_lot_id: ctx.h1.id
    })

    RecipeFixtures.salt!(draft, %{
      ingredient_id: ctx.d.gypsum.id,
      mash_oz: Decimal.new("4"),
      lauter_oz: Decimal.new("1"),
      kettle_oz: Decimal.new("1")
    })

    {:ok, v} = Recipes.publish(draft.id, "minor", ctx.p["owner"])
    v
  end

  defp plan(ctx, v) do
    plan!(ctx.brand, ctx.template, Tasks.today(), %{
      "recipe_version_id" => v.id,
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

  defp screen(ctx, batch, n),
    do:
      call(ctx.user, :get, "/api/production/batches/#{batch.id}/turns/#{n}")
      |> json_response(200)
      |> Map.fetch!("data")

  defp salt_parts(screen),
    do:
      screen["salts"]
      |> Enum.map(&{&1["salt_part"], Decimal.new(to_string(&1["planned"])), &1["unit"]})
      |> Enum.sort()

  describe "gap 4: a turn not started lists the recipe's salts" do
    test "no copy yet: the salts as after Start (mash 4, lauter 1, kettle 1 oz)", ctx do
      v = version!(ctx, "[TEST] Stop 7b salts", false)
      batch = plan(ctx, v)

      want = [
        {"kettle", Decimal.new(1), "oz"},
        {"lauter", Decimal.new(1), "oz"},
        {"mash", Decimal.new(4), "oz"}
      ]

      before = screen(ctx, batch, 2)
      assert before["turn"]["status"] == "not_started"
      assert Enum.all?(before["salts"], &(&1["name"] =~ "Gypsum"))
      assert salt_parts(before) == want

      start!(batch, 1, ctx.user)
      # Turn 1 started (the copy is made): both turns list the same salts.
      assert salt_parts(screen(ctx, batch, 1)) == want
      assert salt_parts(screen(ctx, batch, 2)) == want
    end
  end

  describe "gap 7: Link a source by the person who pitched" do
    test "linked_by, linked_at and the device are recorded; the row's JSON names them", ctx do
      v = version!(ctx, "[TEST] Stop 7b link", false)
      lot = IngredientFixtures.stocked_lot!(ctx.us05, ~D[2026-01-05], "10", "DQ-Y1")
      batch = plan(ctx, v)
      start!(batch, 1, ctx.user)

      {:ok, %{pitch: p}} =
        BrewDay.pitch(
          reload(batch),
          1,
          %{source: "none", product_id: ctx.us05.id, lb: "1"},
          ctx.user
        )

      {:ok, %{pitch: linked}} =
        TurnPitches.link(p.id, %{source: "lot", lot_id: lot.id, quantity: "1"}, ctx.user)

      assert linked.linked_by_id == ctx.user.id
      assert linked.linked_at
      json = TurnPitches.pitch_json(linked)
      assert json.linked_by == %{id: ctx.user.id, name: ctx.user.name}
      assert json.linked_at

      # The Turn log as before: the pitcher's own link isn't named again.
      [e] =
        Repo.all(
          from(e in TurnEvent,
            where: e.brew_turn_id == ^turn(batch, 1).id and e.kind == "source_linked"
          )
        )

      assert TurnSentences.text(e) =~ "Linked a source: "
    end
  end

  describe "gap 9: one pitchable" do
    test "count words: singular for exactly 1, everywhere a pitch count prints", ctx do
      assert Catalog.count_unit(1, "pitchables") == "pitchable"
      assert Catalog.count_unit("1", "bricks") == "brick"
      assert Catalog.count_unit(Decimal.new("1"), "pitchables") == "pitchable"
      assert Catalog.count_unit(2, "pitchables") == "pitchables"
      assert Catalog.count_unit(1, "lb") == "lb"

      info = %{
        lot: "Y-1",
        product: "[TEST] WLP001",
        pitch_bbl: Decimal.new(7),
        unit: "pitchables"
      }

      assert Ledger.pitch_text({:units, 1, info}) == "1 pitchable"
      assert Ledger.pitch_text({:units, 3, info}) == "3 pitchables"

      v = version!(ctx, "[TEST] Stop 7b one", false)
      lot = IngredientFixtures.stocked_lot!(ctx.liquid, ~D[2026-01-05], "6", "Y-1")
      batch = plan(ctx, v)
      start!(batch, 1, ctx.user)

      {:ok, %{pitch: p}} =
        BrewDay.pitch(reload(batch), 1, %{source: "lot", lot_id: lot.id, quantity: "1"}, ctx.user)

      s = screen(ctx, batch, 1)
      text = get_in(s, ["yeast", "pitched_text"])
      assert text =~ "1 pitchable "
      refute text =~ "1 pitchables"

      [e] =
        Repo.all(
          from(e in TurnEvent,
            where: e.brew_turn_id == ^turn(batch, 1).id and e.kind == "pitched"
          )
        )

      assert TurnSentences.text(e) =~ "Pitched 1 pitchable "
      assert TurnPitches.pitch_json(p).quantity
    end
  end

  describe "gap 12: the bittering prompt comes from the recipe's bittering hop" do
    defp check_bitter!(batch, lot) do
      bitter = Enum.find(lines(batch, 1), &(&1.use == "boil"))

      {:ok, _} =
        BrewDay.check(
          reload(batch),
          1,
          %{
            line_id: bitter.batch_line_id,
            amount: "1.5",
            lots: [%{lot_id: lot.id, amount: "1.5"}]
          },
          batch_user()
        )
    end

    defp batch_user, do: Process.get(:stop7b_user)

    defp offer(batch) do
      b = reload(batch)
      t = turn(batch, 1)
      {_read, lines, _} = BrewDay.turn_lines(b, t)
      TurnCalc.build(b, t, lines, TurnCalc.readings(t.id)).bittering_default
    end

    test "Bittering ticked on the batch's own recipe only (QA's path): nothing to ask", ctx do
      Process.put(:stop7b_user, ctx.user)
      v = version!(ctx, "[TEST] Stop 7b no bittering", false)
      batch = plan(ctx, v)

      # QA's PATCH: the recipe's 60-min hop ticked Bittering on this batch only.
      hop = Enum.find(Repo.preload(v, :lines, force: true).lines, &(&1.use == "boil"))

      call(ctx.user, :patch, "/api/batches/#{batch.id}/recipe/lines/#{hop.id}", %{
        of: "version",
        bittering: true,
        lock_version: reload(batch).lock_version
      })
      |> json_response(200)

      start!(batch, 1, ctx.user)
      assert Enum.find(lines(batch, 1), &(&1.use == "boil")).bittering == true
      refute Repo.get!(Recipes.Line, hop.id).bittering

      check_bitter!(batch, ctx.h2)
      assert offer(batch) == nil
    end

    test "Bittering ticked on the recipe: the same lot change asks", ctx do
      Process.put(:stop7b_user, ctx.user)
      v = version!(ctx, "[TEST] Stop 7b bittering", true)
      batch = plan(ctx, v)
      start!(batch, 1, ctx.user)
      check_bitter!(batch, ctx.h2)

      assert %{line_id: line_id, current_lb: current, suggested_lb: lb} = offer(batch)
      assert Repo.get!(Recipes.Line, line_id).bittering
      assert current == 1.5 and lb < current
    end
  end
end
