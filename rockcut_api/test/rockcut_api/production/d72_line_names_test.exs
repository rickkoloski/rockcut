defmodule RockcutApi.Production.D72LineNamesTest do
  @moduledoc """
  D72 Stop 0, task 7092 (D66 DEV QA GAP 2): a hop swapped with Change…
  on the turn screen names the new hop everywhere: the line, its check,
  History, the batch page's planned/used, the Brew Log, and other
  batches' Need and shortage flags. Plus `Release.repair_line_names/1` for
  History lines written under the old name.

  QA's repro: an unchecked Hop B line → Change… → Hop A, Whirlpool 20 min
  (this turn) → Check. Made-up `[TEST]` recipes and stock.
  """
  use RockcutApiWeb.ConnCase, async: false

  import Ecto.Query
  import RockcutApi.PersonaFixtures, except: [reload: 1]
  import RockcutApi.ProductionFixtures

  alias RockcutApi.{IngredientFixtures, RecipeFixtures, Recipes, Repo, Tasks}
  alias RockcutApi.Brewing.{BrewTurn, Ingredient}
  alias RockcutApi.Ingredients.{Movement, Product}
  alias RockcutApi.Planning.{Need, NeedInput}

  alias RockcutApi.Production.{
    BatchPage,
    BrewDay,
    RepairLineNames,
    Schedule,
    TurnBrewLog,
    TurnEvent
  }

  setup do
    p = personas(~w(owner brewer1))
    c = IngredientFixtures.grain_catalog!()
    h = IngredientFixtures.hop_catalog!(c)
    hop_b = h.citra |> Ecto.Changeset.change(name: "[TEST] Hop B") |> Repo.update!()
    hb1 = IngredientFixtures.hop_lot!(h.hop_product, ~D[2026-01-05], "20", "12.0", "HB1")

    hop_a = Repo.insert!(%Ingredient{name: "[TEST] Hop A", category_id: c.hops.id})

    hop_a_product =
      Repo.insert!(%Product{
        ingredient_id: hop_a.id,
        manufacturer_party_id: h.ych.id,
        form: "T90 Pellet",
        origin: "USA"
      })

    # Only 2.5 lb of Hop A: batch 2 (needs 1 lb) is short once batch 1 draws 2 lb.
    ha3 = IngredientFixtures.hop_lot!(hop_a_product, ~D[2026-01-05], "2.5", "10.0", "HA3")
    brand = brand!("[TEST] Names brand")

    v1 = recipe!(brand, "[TEST] Names B", hop_b, "boil", 60, "1.5", p["owner"])
    v2 = recipe!(brand, "[TEST] Names A", hop_a, "whirlpool", 20, "1", p["owner"])

    %{
      p: p,
      user: p["brewer1"],
      hop_a: hop_a,
      hop_b: hop_b,
      hb1: hb1,
      ha3: ha3,
      brand: brand,
      v1: v1,
      v2: v2,
      template: ale_template!()
    }
  end

  defp recipe!(brand, name, hop, use, minutes, lb, owner) do
    recipe = RecipeFixtures.recipe!(brand, %{name: name})
    draft = RecipeFixtures.version!(recipe)

    RecipeFixtures.line!(draft, %{
      section: "hop_brew_day",
      ingredient_id: hop.id,
      form: "T90 Pellet",
      amount: Decimal.new(lb),
      amount_text: lb,
      unit: "lb",
      use: use,
      minutes: minutes
    })

    {:ok, v} = Recipes.publish(draft.id, "minor", owner)
    v
  end

  defp on_hand(lot),
    do: Repo.one(from(m in Movement, where: m.lot_id == ^lot.id, select: sum(m.quantity)))

  defp turn(batch, n), do: Repo.get_by!(BrewTurn, batch_id: batch.id, turn_number: n)

  defp lines(batch, n) do
    {_read, lines, _salts} = BrewDay.turn_lines(reload(batch), turn(batch, n))
    lines
  end

  # QA's repro on batch 1, turn 1, through the turn screen's routes.
  defp swap_and_check!(ctx) do
    batch =
      plan!(ctx.brand, ctx.template, Tasks.today(), %{
        "recipe_version_id" => ctx.v1.id,
        "turns" => "2",
        "volume_bbl" => "14"
      })

    other =
      plan!(ctx.brand, ctx.template, Date.add(Tasks.today(), 3), %{
        "recipe_version_id" => ctx.v2.id,
        "turns" => "1",
        "volume_bbl" => "7"
      })

    base = "/api/production/batches/#{batch.id}/turns/1"
    call(ctx.user, :post, base <> "/start", %{}) |> json_response(200)
    [hop] = lines(batch, 1)

    body =
      call(ctx.user, :patch, base <> "/lines/#{hop.batch_line_id}", %{
        scope: "turn",
        ingredient_id: ctx.hop_a.id,
        form: "T90 Pellet",
        use: "whirlpool",
        minutes: "20",
        amount_text: "2"
      })
      |> json_response(200)

    shown = Enum.find(body["data"]["lines"], &(&1["id"] == hop.batch_line_id))
    assert shown["name"] == "[TEST] Hop A T90 Pellet"
    assert shown["item"] == "hop:#{ctx.hop_a.id}:T90 Pellet"

    call(ctx.user, :post, base <> "/checks", %{line_id: hop.batch_line_id, amount: "2"})
    |> json_response(200)

    {batch, other, hop.batch_line_id}
  end

  test "QA's repro: Hop A on the line, History, the batch page, the Brew Log, Need and flags",
       ctx do
    {batch, other, line_id} = swap_and_check!(ctx)

    # The check drew Hop A (2.5 → 0.5); Hop B's lot untouched.
    assert Decimal.eq?(on_hand(ctx.ha3), "0.5")
    assert Decimal.eq?(on_hand(ctx.hb1), "20")

    # The line and its check.
    [line] = lines(batch, 1)
    assert BrewDay.line_name(line) == "[TEST] Hop A T90 Pellet"
    assert line.check

    # History (the checked event), turn 2 still Hop B.
    t1 = turn(batch, 1)

    checked =
      Repo.one!(from(e in TurnEvent, where: e.brew_turn_id == ^t1.id and e.kind == "checked"))

    assert checked.payload["line"] == "[TEST] Hop A T90 Pellet"
    assert BrewDay.line_name(hd(lines_of_unstarted(batch, 2))) == "[TEST] Hop B T90 Pellet"

    # The batch page: Hop A used 2 on turn 1; Hop B planned on turn 2 only, nothing used.
    page = BatchPage.build(reload(batch))
    a = Enum.find(page.recipe, &(&1.name == "[TEST] Hop A T90 Pellet"))
    b = Enum.find(page.recipe, &(&1.name == "[TEST] Hop B T90 Pellet"))
    assert Decimal.eq?(a.used, 2) and Enum.map(a.turns, & &1.number) == [1]
    assert b.used == nil and Enum.map(b.turns, & &1.number) == [2]
    assert Decimal.eq?(b.planned, "1.5")

    refute Enum.any?(
             page.recipe,
             &(&1.key =~ "line:#{line_id}" and &1.name =~ "Hop B" and &1.used)
           )

    # The Brew Log.
    %{sheet: sheet} = TurnBrewLog.build(reload(batch), t1)
    assert Enum.map(sheet.hops, & &1.hop) == ["[TEST] Hop A T90 Pellet"]

    # Need: every Hop A entry, this batch's and the other's, says Hop A.
    need = Need.compute(NeedInput.build(today: Tasks.today()))
    hop_a_item = {:hop, ctx.hop_a.id, "T90 Pellet"}

    for e <- need.entries,
        e.item == hop_a_item,
        do: assert(e.name == "[TEST] Hop A T90 Pellet", inspect(e))

    assert need.item_info[hop_a_item].name == "[TEST] Hop A T90 Pellet"
    assert Enum.any?(need.by_batch[other.id], &(&1.item == hop_a_item))

    # The Gantt's shortage flag on the other batch names Hop A.
    {:ok, s} =
      Schedule.load(Date.add(Tasks.today(), -7), Date.add(Tasks.today(), 30), Tasks.today())

    short =
      Enum.filter(s.flags, &(&1.kind == "ingredient_short" and other.id in &1.batch_ids))

    assert [flag] = short
    assert flag.message =~ "[TEST] Hop A T90 Pellet" and not (flag.message =~ "Hop B")
  end

  describe "Release.repair_line_names/1 (RepairLineNames)" do
    test "a dry run lists the seeded mismatch; the run fixes it; a second run changes nothing",
         ctx do
      {batch, _other, _line_id} = swap_and_check!(ctx)
      t1 = turn(batch, 1)

      checked =
        Repo.one!(from(e in TurnEvent, where: e.brew_turn_id == ^t1.id and e.kind == "checked"))

      # As written before D72: the old hop's name with Hop A's lot.
      stale =
        checked
        |> Ecto.Changeset.change(
          payload: Map.put(checked.payload, "line", "[TEST] Hop B T90 Pellet")
        )
        |> Repo.update!()

      # A Hop B check that names Hop B is right and stays.
      [b_line] = lines_of_unstarted(batch, 2)
      base = "/api/production/batches/#{batch.id}/turns/2"
      call(ctx.user, :post, base <> "/start", %{}) |> json_response(200)

      call(ctx.user, :post, base <> "/checks", %{line_id: b_line.batch_line_id, amount: "1.5"})
      |> json_response(200)

      untouched =
        Repo.all(
          from(e in TurnEvent, where: e.kind in ~w(checked started), select: {e.id, e.payload})
        )

      assert {:ok, %{dry_run: true, rows: [row]}} = RepairLineNames.run()

      assert row == %{
               event_id: stale.id,
               batch_id: batch.id,
               turn: 1,
               kind: "checked",
               from: "[TEST] Hop B T90 Pellet",
               to: "[TEST] Hop A T90 Pellet"
             }

      # The dry run wrote nothing.
      assert Repo.get!(TurnEvent, stale.id).payload["line"] == "[TEST] Hop B T90 Pellet"

      assert {:ok, %{dry_run: false, rows: [^row]}} = RepairLineNames.run(dry_run: false)
      fixed = Repo.get!(TurnEvent, stale.id)
      assert fixed.payload == Map.put(stale.payload, "line", "[TEST] Hop A T90 Pellet")

      for {id, payload} <- untouched,
          id != stale.id,
          do: assert(Repo.get!(TurnEvent, id).payload == payload)

      assert {:ok, %{rows: []}} = RepairLineNames.run(dry_run: false)
      assert RepairLineNames.format({:ok, %{dry_run: true, rows: []}}) =~ "would change 0"
    end
  end

  defp lines_of_unstarted(batch, n) do
    t =
      Repo.get_by(BrewTurn, batch_id: batch.id, turn_number: n) ||
        %BrewTurn{batch_id: batch.id, turn_number: n}

    {_read, lines, _salts} = BrewDay.turn_lines(reload(batch), t)
    lines
  end
end
