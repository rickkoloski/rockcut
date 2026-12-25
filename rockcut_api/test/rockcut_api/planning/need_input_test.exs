defmodule RockcutApi.Planning.NeedInputTest do
  @moduledoc """
  D67 Stop 4: `Planning.NeedInput` and `Planning.need/1` on the database:
  the query count doesn't grow with the batches, auto amounts are Calc's,
  yeast is left out and salts counted, pencilled batches never count, a
  split's parts their share, and units convert to the product's. Made-up
  `[TEST]` recipes and stock.
  """
  use RockcutApi.DataCase, async: false

  import RockcutApi.ProductionFixtures
  import Ecto.Query, only: [from: 2]

  alias RockcutApi.{AccountsFixtures, IngredientFixtures, Planning, RecipeFixtures, Recipes, Repo}
  alias RockcutApi.Brewing.Batch
  alias RockcutApi.Production.Splits
  alias RockcutApi.Recipes.{Calc, CalcInput}

  @brew ~D[2027-03-02]
  @today ~D[2027-03-01]

  setup do
    user = AccountsFixtures.owner_fixture()
    c = IngredientFixtures.grain_catalog!()
    h = IngredientFixtures.hop_catalog!(c)
    d = IngredientFixtures.d65_catalog!()
    y = IngredientFixtures.yeast_catalog!()

    grain_lot = IngredientFixtures.stocked_lot!(c.product, ~D[2026-01-05], "1000")
    hop_lot = IngredientFixtures.hop_lot!(h.hop_product, ~D[2026-01-05], "22", "12.0")
    whirlfloc = IngredientFixtures.none_product!(d.whirlfloc, "Tablet", "each")
    gypsum = IngredientFixtures.none_product!(d.gypsum, "Powder", "lb")
    gypsum_lot = IngredientFixtures.stocked_lot!(gypsum, ~D[2026-01-05], "5")
    yeast = IngredientFixtures.yeast_product!(y.chico, y.fermentis, "US-05")

    brand = brand!("[TEST] Need brand")
    recipe = RecipeFixtures.recipe!(brand)
    v = RecipeFixtures.version!(recipe)

    grist =
      RecipeFixtures.line!(v, %{
        section: "grist",
        product_id: c.product.id,
        amount: 300,
        unit: "lb",
        use: "mash"
      })

    boil =
      RecipeFixtures.line!(v, %{
        section: "hop_brew_day",
        ingredient_id: h.citra.id,
        form: "T90 Pellet",
        amount: 32,
        unit: "oz",
        use: "boil",
        minutes: 60
      })

    dry =
      RecipeFixtures.line!(v, %{
        section: "hop_dry",
        ingredient_id: h.citra.id,
        form: "T90 Pellet",
        amount: 1,
        unit: "lb",
        day: 7
      })

    auto =
      RecipeFixtures.line!(v, %{
        section: "process_aid",
        product_id: whirlfloc.id,
        unit: "each",
        use: "kettle",
        auto: true
      })

    RecipeFixtures.line!(v, %{
      section: "yeast",
      product_id: yeast.id,
      use: "pitch",
      amount: 1,
      unit: "each"
    })

    RecipeFixtures.salt!(v, %{ingredient_id: d.gypsum.id, mash_oz: 8, lauter_oz: 4, kettle_oz: 4})

    {:ok, v} = Recipes.publish(v.id, "minor", user)

    %{
      user: user,
      c: c,
      h: h,
      brand: brand,
      version: v,
      template: ale_template!(),
      grist: grist,
      boil: boil,
      dry: dry,
      auto: auto,
      whirlfloc: whirlfloc,
      gypsum: gypsum,
      gypsum_lot: gypsum_lot,
      grain_lot: grain_lot,
      hop_lot: hop_lot
    }
  end

  defp plan(ctx, brew_on, extra \\ %{}) do
    plan!(
      ctx.brand,
      ctx.template,
      brew_on,
      Map.merge(
        %{"recipe_version_id" => ctx.version.id, "turns" => "2", "volume_bbl" => "14"},
        extra
      )
    )
  end

  defp need, do: Planning.need(today: @today)
  defp d(x), do: Decimal.new(to_string(x))

  defp count_queries(fun) do
    me = self()
    ref = make_ref()

    :telemetry.attach(
      "need-queries-#{inspect(ref)}",
      [:rockcut_api, :repo, :query],
      fn _, _, _, _ -> send(me, {ref, :query}) end,
      nil
    )

    try do
      fun.()
    after
      :telemetry.detach("need-queries-#{inspect(ref)}")
    end

    count(ref, 0)
  end

  defp count(ref, n) do
    receive do
      {^ref, :query} -> count(ref, n + 1)
    after
      0 -> n
    end
  end

  test "the query count doesn't grow with the batches (2 vs 12)", ctx do
    for i <- 0..1, do: plan(ctx, Date.add(@brew, i))
    two = count_queries(fn -> need() end)

    for i <- 2..11, do: plan(ctx, Date.add(@brew, i))
    twelve = count_queries(fn -> need() end)

    assert two == twelve
    # A fixed handful, whatever the batches (18 here, auto amounts, Stop 5's
    # substitutions, the draw order's Ready to use and D66's turn picks and
    # copy lines included; D69's links and fermentation checks, 2 more): see
    # NeedInput's moduledoc.
    # D69 Stop 3: + the added lines (`fermentation_added_lines`), one query.
    assert twelve <= 21
    assert map_size(need().batches) >= 12
  end

  # D66 Stop 1: batches with their own copies (and a turn's own values) add
  # one query (the copies' salts), never one per batch.
  test "with batches' own copies, the query count still doesn't grow (2 vs 12)", ctx do
    copy = fn b ->
      line =
        Repo.one!(
          from(l in RockcutApi.Recipes.Line,
            where: l.version_id == ^b.recipe_version_id and l.section == "grist",
            limit: 1
          )
        )

      {:ok, _} =
        RockcutApi.Production.BatchCopy.change_line(b, line.id, %{"amount_text" => "40"},
          of: "version",
          scope: :turn,
          turn: 1
        )
    end

    for i <- 0..1, do: copy.(plan(ctx, Date.add(@brew, i)))
    two = count_queries(fn -> need() end)

    for i <- 2..11, do: copy.(plan(ctx, Date.add(@brew, i)))
    twelve = count_queries(fn -> need() end)

    assert two == twelve
    # D69: + links and fermentation checks; Stop 3: + the added lines.
    assert twelve <= 22
  end

  # D66 Stop 2: brewing batches with check-offs add one query (the turns and
  # their checks, `NeedInput.turns_done/2`), never one per batch.
  test "with brewing batches and check-offs, the query count still doesn't grow (2 vs 12)",
       ctx do
    brew = fn b ->
      {:ok, _} = RockcutApi.Production.BrewDay.start_turn(b, 1, %{}, ctx.user)

      line =
        Repo.one!(
          from(l in RockcutApi.Production.BatchRecipeLine,
            where: l.batch_id == ^b.id and l.section == "grist",
            limit: 1
          )
        )

      {:ok, _} =
        RockcutApi.Production.BrewDay.check(b, 1, %{line_id: line.id, amount: "10"}, ctx.user)
    end

    for i <- 0..1, do: brew.(plan(ctx, Date.add(@brew, i)))
    two = count_queries(fn -> need() end)

    for i <- 2..11, do: brew.(plan(ctx, Date.add(@brew, i)))
    twelve = count_queries(fn -> need() end)

    assert two == twelve
    # D69: + links and fermentation checks.
    # D69 Stop 3: + the added lines.
    assert twelve <= 23
  end

  test "amounts per turn × turns in the product's unit; yeast out, salts in; auto amounts are Calc's",
       ctx do
    batch = plan(ctx, @brew)
    need = need()
    entries = Planning.for_batch(need, batch.id)

    by_line = Map.new(entries, &{&1.line_id, &1})

    # 300 lb × 2 turns.
    assert Decimal.eq?(by_line[ctx.grist.id].amount, d(600))
    # 32 oz = 2 lb, × 2.
    assert Decimal.eq?(by_line[ctx.boil.id].amount, d(4))
    assert by_line[ctx.boil.id].item == {:hop, ctx.h.citra.id, "T90 Pellet"}
    # Dry hop on brew day + 7, all turns.
    assert by_line[ctx.dry.id].use_day == Date.add(@brew, 7)
    assert Decimal.eq?(by_line[ctx.dry.id].amount, d(2))

    # Whirlfloc: Calc's tablets per turn, × 2.
    calc = Calc.calculate(CalcInput.build(ctx.version.id))
    tablets = Enum.find(calc.lines, &(&1.id == ctx.auto.id)).auto_amount
    assert tablets > 0
    assert Decimal.eq?(by_line[ctx.auto.id].amount, Decimal.mult(Decimal.from_float(tablets), 2))
    assert by_line[ctx.auto.id].type_key == "process_aids"

    # No yeast line.
    refute Enum.any?(entries, &(&1.section == "yeast"))

    # Gypsum: 16 oz a turn = 1 lb, × 2, from its lot.
    [salt] = Enum.filter(entries, &(&1.section == "salt"))
    assert Decimal.eq?(salt.amount, d(2))
    assert salt.type_key == "water_salts"
    assert [%{lot_id: lot_id}] = salt.draws
    assert lot_id == ctx.gypsum_lot.id
    assert Decimal.eq?(Planning.for_product(need, ctx.gypsum.id).total, d(2))

    # Grain draws from its lot, with the lot's location.
    [draw] = by_line[ctx.grist.id].draws
    assert draw.lot_id == ctx.grain_lot.id

    assert draw.location_id ==
             RockcutApi.Ingredients.Locations.default_id_for_lot(ctx.grain_lot.id)

    assert by_line[ctx.grist.id].type_key == "grains"

    assert need.batches[batch.id].has_recipe
    assert need.batches[batch.id].turns == 2
  end

  test "hops: two batches, stock covers the first only; the later is short by the difference",
       ctx do
    first = plan(ctx, @brew)
    second = plan(ctx, Date.add(@brew, 2))
    need = need()

    # 22 lb: first boil 4 (Mar 2), second boil 4 (Mar 4), first dry hop 2 (Mar 9), second 2 (Mar 11).
    assert Decimal.eq?(Planning.for_hop(need, ctx.h.citra.id, "T90 Pellet").total, d(12))
    hops = fn b -> Enum.filter(Planning.for_batch(need, b.id), &match?({:hop, _, _}, &1.item)) end
    assert length(hops.(second)) == 2
    assert Enum.all?(hops.(first) ++ hops.(second), &Decimal.eq?(&1.short, 0))

    # Grain: 1000 lb; 600 each: the second is short 200.
    grist = &Enum.find(Planning.for_batch(need, &1.id), fn e -> e.line_id == ctx.grist.id end)
    assert Decimal.eq?(grist.(first).short, 0)
    assert Decimal.eq?(grist.(second).short, d(200))
    # Grain and the Whirlfloc (no stock at all).
    assert need.batches[second.id].lines_short == 2
  end

  test "a pencilled batch is never counted; its own need shows", ctx do
    batch = plan(ctx, @brew, %{"pencilled" => true})
    assert Repo.get!(Batch, batch.id).pencilled
    need = need()

    entries = Planning.for_batch(need, batch.id)
    assert entries != []
    assert Enum.all?(entries, &(&1.counted == false and &1.reason == "pencilled"))
    assert need.items == %{}
    assert need.by_product == %{}
  end

  test "a batch with no recipe: nothing counted", ctx do
    batch =
      plan!(ctx.brand, ctx.template, @brew, %{"recipe_version_id" => "", "volume_bbl" => "14"})

    need = need()
    assert need.batches[batch.id].has_recipe == false
    assert Planning.for_batch(need, batch.id) == []
  end

  test "a split 7 / 7: the parent brews it all, each part counts half the dry hop", ctx do
    parent = plan(ctx, @brew)
    fv = tank!("[TEST] FV need")

    {:ok, %{part_ids: [p1, p2]}} =
      Splits.split(Repo.get!(Batch, parent.id), %{
        "due_on" => Date.to_iso8601(Date.add(@brew, 5)),
        "parts" => [
          %{"stays" => true, "volume_bbl" => "7"},
          %{"tank_id" => fv.id, "volume_bbl" => "7"}
        ]
      })

    need = need()
    parent_lines = Planning.for_batch(need, parent.id)

    assert Enum.map(parent_lines, & &1.section) |> Enum.sort() ==
             ~w(grist hop_brew_day process_aid salt)

    for part <- [p1, p2] do
      entries = Planning.for_batch(need, part)
      dry = Enum.find(entries, &(&1.line_id == ctx.dry.id))
      assert dry.counted
      assert Decimal.eq?(dry.amount, d(1))
      grist = Enum.find(entries, &(&1.line_id == ctx.grist.id))
      assert {grist.on_parent, grist.counted} == {true, false}
      assert Decimal.eq?(grist.amount, d(300))
    end

    # Counted once: 4 boil + 2 dry hop.
    assert Decimal.eq?(Planning.for_hop(need, ctx.h.citra.id, "T90 Pellet").total, d(6))
    assert Decimal.eq?(Planning.for_product(need, ctx.c.product.id).total, d(600))
  end

  test "two days 2 + 1, then 1 + 2", ctx do
    batch = plan(ctx, @brew, %{"brew_two_days" => true, "turns" => "3", "volume_bbl" => "21"})

    grist = fn ->
      Enum.filter(Planning.for_batch(need(), batch.id), &(&1.line_id == ctx.grist.id))
    end

    [d1, d2] = grist.()
    assert {d1.turn_day, Decimal.to_integer(Decimal.round(d1.amount, 0))} == {1, 600}
    assert {d2.turn_day, Decimal.to_integer(Decimal.round(d2.amount, 0))} == {2, 300}
    assert Date.diff(d2.use_day, d1.use_day) == 1

    Repo.get!(Batch, batch.id) |> Ecto.Changeset.change(day_one_turns: 1) |> Repo.update!()
    [d1, d2] = grist.()

    assert {Decimal.to_integer(Decimal.round(d1.amount, 0)),
            Decimal.to_integer(Decimal.round(d2.amount, 0))} == {300, 600}
  end

  test "a line whose unit doesn't convert to its product's has no amount", ctx do
    v =
      RecipeFixtures.version!(
        RecipeFixtures.recipe!(ctx.brand, %{name: "[TEST] mL", position: 5})
      )

    line =
      RecipeFixtures.line!(v, %{
        section: "process_aid",
        product_id: ctx.gypsum.id,
        amount: 10,
        unit: "mL",
        use: "kettle"
      })

    {:ok, v} = Recipes.publish(v.id, "minor", ctx.user)
    batch = plan(ctx, @brew, %{"recipe_version_id" => v.id})
    [e] = Enum.filter(Planning.for_batch(need(), batch.id), &(&1.line_id == line.id))
    assert e.unit_mismatch
    assert e.no_amount
  end

  test "units convert as Decimals" do
    alias RockcutApi.Planning.NeedInput
    assert Decimal.eq?(NeedInput.convert(d(32), "oz", "lb"), d(2))
    assert Decimal.eq?(Decimal.round(NeedInput.convert(d("453.59237"), "g", "lb"), 6), d(1))
    assert Decimal.eq?(NeedInput.convert(d(2), "L", "mL"), d(2000))
    assert NeedInput.convert(d(1), "mL", "lb") == nil
    assert NeedInput.convert(d(1), "each", "each") == d(1)
  end
end
