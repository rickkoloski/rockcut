defmodule RockcutApi.Production.D72Stop6dTest do
  @moduledoc """
  D72 Stop 6d (QA recheck 3), on the API:

    * gap 26: a Change on an auto line (Whirlfloc) is planned, logged and
      drawn, for This turn, All remaining turns and the batch's recipe;
      the same for every other line kind the Change dialog is offered on;

  Made-up `[TEST]` recipes and stock only.
  """
  use RockcutApiWeb.ConnCase, async: false

  import RockcutApi.PersonaFixtures, except: [reload: 1]
  import RockcutApi.ProductionFixtures

  alias RockcutApi.{IngredientFixtures, Planning, RecipeFixtures, Recipes, Repo, Tasks}
  alias RockcutApi.Brewing.BrewTurn
  alias RockcutApi.Production.{BatchCopy, BrewDay, TurnBrewLog, TurnCalc, TurnEvent}

  import Ecto.Query

  setup do
    p = personas(~w(owner brewer1))
    c = IngredientFixtures.grain_catalog!()
    h = IngredientFixtures.hop_catalog!(c)
    d = IngredientFixtures.d65_catalog!()
    IngredientFixtures.stocked_lot!(c.product, ~D[2026-01-05], "2000", "G-1")
    h1 = IngredientFixtures.hop_lot!(h.hop_product, ~D[2026-01-05], "10", "12.0", "H-12")
    h2 = IngredientFixtures.hop_lot!(h.hop_product, ~D[2026-02-05], "20", "15.0", "H-15")
    whirlfloc = IngredientFixtures.none_product!(d.whirlfloc, "Tablet", "each", "[TEST] Tabs")
    wf = IngredientFixtures.stocked_lot!(whirlfloc, ~D[2026-01-05], "500", "WF-1")

    brand =
      brand!("[TEST] Stop 6d brand")
      |> Ecto.Changeset.change(
        target_ibu: Decimal.new(40),
        attenuation_typical_pct: Decimal.new(75)
      )
      |> Repo.update!()

    recipe = RecipeFixtures.recipe!(brand, %{name: "[TEST] Stop 6d"})
    draft = RecipeFixtures.version!(recipe)

    RecipeFixtures.line!(draft, %{
      section: "grist",
      product_id: c.product.id,
      amount: 390,
      amount_text: "390",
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

    RecipeFixtures.line!(draft, %{
      section: "process_aid",
      product_id: whirlfloc.id,
      unit: "each",
      use: "kettle",
      auto: true
    })

    {:ok, v} = Recipes.publish(draft.id, "minor", p["owner"])

    %{
      p: p,
      user: p["brewer1"],
      c: c,
      h1: h1,
      h2: h2,
      wf: wf,
      d: d,
      brand: brand,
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

  defp turn(batch, n),
    do:
      Repo.get_by(BrewTurn, batch_id: batch.id, turn_number: n) ||
        %BrewTurn{batch_id: batch.id, turn_number: n}

  defp lines(batch, n) do
    {_read, lines, _salts} = BrewDay.turn_lines(reload(batch), turn(batch, n))
    lines
  end

  defp aid(batch, n), do: Enum.find(lines(batch, n), &(&1.section == "process_aid"))

  defp planned(line), do: line.planned |> Decimal.normalize() |> Decimal.to_string(:normal)

  defp change!(ctx, batch, line, scope, amount) do
    call(
      ctx.user,
      :patch,
      "/api/production/batches/#{batch.id}/turns/1/lines/#{line.batch_line_id}",
      %{scope: scope, amount_text: amount}
    )
    |> json_response(200)
  end

  defp changed_events(batch, n) do
    Repo.all(
      from(e in TurnEvent,
        where: e.brew_turn_id == ^turn(batch, n).id and e.kind == "changed",
        order_by: e.id,
        select: e.payload
      )
    )
  end

  defp log_aid(batch, n) do
    %{sheet: sheet} = TurnBrewLog.build(reload(batch), turn(batch, n))
    [row] = Enum.filter(sheet.additions, &(&1.unit in ["tablets", "each"]))
    row.amount |> Decimal.new() |> Decimal.normalize() |> Decimal.to_string(:normal)
  end

  defp need_aid(batch) do
    Planning.need()
    |> Planning.for_batch(batch.id)
    |> Enum.filter(&(&1.section == "process_aid"))
    |> Enum.map(&Decimal.new(to_string(&1.amount)))
    |> Enum.reduce(Decimal.new(0), &Decimal.add/2)
    |> Decimal.normalize()
    |> Decimal.to_string(:normal)
  end

  describe "gap 26: a Change on an auto line takes" do
    test "This turn: planned 18, logged 16 → 18 each, the Brew Log and Need say 18, Check draws 18",
         ctx do
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      auto = planned(aid(batch, 1))
      assert Decimal.gt?(Decimal.new(auto), 0)
      refute auto == "18"

      change!(ctx, batch, aid(batch, 1), "turn", "18")

      assert planned(aid(batch, 1)) == "18"
      # Turn 2 is still the calculated amount.
      assert planned(aid(batch, 2)) == auto
      assert log_aid(batch, 1) == "18"
      assert need_aid(batch) == Decimal.to_string(Decimal.add(Decimal.new(auto), 18), :normal)

      [event] = changed_events(batch, 1)
      assert event["before"]["amount"] == auto
      assert event["after"]["amount"] == "18"

      line = aid(batch, 1)

      {:ok, _} =
        BrewDay.check(
          reload(batch),
          1,
          %{line_id: line.batch_line_id, amount: Decimal.to_string(line.planned)},
          ctx.user
        )

      [check] = BrewDay.checks(turn(batch, 1).id)
      [m] = check.movements
      assert Decimal.eq?(m.quantity, -18)
      assert m.lot_id == ctx.wf.id
    end

    test "All remaining turns and the batch's recipe: every turn planned at the amount typed",
         ctx do
      batch = plan(ctx)
      start!(batch, 1, ctx.user)

      change!(ctx, batch, aid(batch, 1), "remaining", "20")
      assert planned(aid(batch, 1)) == "20"
      assert planned(aid(batch, 2)) == "20"

      other = plan(ctx)
      start!(other, 1, ctx.user)
      line = aid(other, 1)

      {:ok, _} =
        BatchCopy.change_line(reload(other), line.batch_line_id, %{"amount_text" => "21"},
          scope: :batch,
          actor: ctx.user
        )

      assert planned(aid(other, 1)) == "21"
      assert planned(aid(other, 2)) == "21"
    end

    test "every line kind on the turn: a Change This turn plans the amount typed", ctx do
      batch = plan(ctx)
      start!(batch, 1, ctx.user)

      for l <- lines(batch, 1) do
        change!(ctx, batch, l, "turn", "3")
        now = Enum.find(lines(batch, 1), &(&1.batch_line_id == l.batch_line_id))
        assert planned(now) == "3", "#{l.section} #{l.use}: planned #{planned(now)}"
      end
    end
  end
end
