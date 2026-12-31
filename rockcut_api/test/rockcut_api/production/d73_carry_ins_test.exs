defmodule RockcutApi.Production.D73CarryInsTest do
  @moduledoc """
  D73 Stop 0 (spec §3), on the API:

    * **7110 (a):** the Brew Log's actual IBU against its calc with every hop
      checked as planned (the plan's lot, amount, and minutes): equal. Then one
      thing at a time (minutes, lot alpha, amount) and only that one moves
      them apart;
    * **7110 (b):** a turn's "IBU with every hop in" (`ibu_projected`) takes
      the drawn lot's alpha for a checked hop and the expected lot's for an
      unchecked one;
    * **7111:** a planned batch, not started, lists its recipe's mash and
      kettle salts on the batch page, planned summed over the turns, nothing
      used.

  Made-up `[TEST]` recipes and stock only.
  """
  use RockcutApiWeb.ConnCase, async: false

  import Ecto.Query
  import RockcutApi.PersonaFixtures, except: [reload: 1]
  import RockcutApi.ProductionFixtures

  alias RockcutApi.{IngredientFixtures, RecipeFixtures, Recipes, Repo, Tasks}
  alias RockcutApi.Brewing.BrewTurn
  alias RockcutApi.Production.{BatchPage, BrewDay, TurnBrewLog, TurnCalc}

  setup do
    p = personas(~w(owner brewer1))
    c = IngredientFixtures.grain_catalog!()
    h = IngredientFixtures.hop_catalog!(c)
    d = IngredientFixtures.d65_catalog!()
    g1 = IngredientFixtures.stocked_lot!(c.product, ~D[2026-01-05], "2000", "G-1")
    h1 = IngredientFixtures.hop_lot!(h.hop_product, ~D[2026-01-05], "20", "12.0", "HA1")
    h2 = IngredientFixtures.hop_lot!(h.hop_product, ~D[2026-02-05], "20", "15.0", "HA2")
    gypsum = IngredientFixtures.none_product!(d.gypsum, "Powder", "lb", "[TEST] D73 Gypsum")
    IngredientFixtures.stocked_lot!(gypsum, ~D[2026-01-05], "10", "GY-1")

    brand = brand!("[TEST] D73 IBU brand")
    recipe = RecipeFixtures.recipe!(brand, %{name: "[TEST] D73 IBU"})
    draft = RecipeFixtures.version!(recipe)

    RecipeFixtures.line!(draft, %{
      section: "grist",
      product_id: c.product.id,
      amount: 390,
      amount_text: "390",
      unit: "lb",
      use: "mash",
      preferred_lot_id: g1.id
    })

    for {lb, minutes} <- [{"1.5", 60}, {"2.0", 20}] do
      RecipeFixtures.line!(draft, %{
        section: "hop_brew_day",
        ingredient_id: h.citra.id,
        form: "T90 Pellet",
        amount: Decimal.new(lb),
        amount_text: lb,
        unit: "lb",
        use: "boil",
        minutes: minutes,
        preferred_lot_id: h1.id
      })
    end

    RecipeFixtures.salt!(draft, %{
      ingredient_id: d.gypsum.id,
      mash_oz: Decimal.new("2"),
      lauter_oz: Decimal.new(0),
      kettle_oz: Decimal.new("1.35")
    })

    {:ok, v} = Recipes.publish(draft.id, "minor", p["owner"])

    %{user: p["brewer1"], brand: brand, v: v, g1: g1, h1: h1, h2: h2, template: ale_template!()}
  end

  defp plan(ctx) do
    plan!(ctx.brand, ctx.template, Tasks.today(), %{
      "recipe_version_id" => ctx.v.id,
      "turns" => "2",
      "volume_bbl" => "14"
    })
  end

  defp turn(batch, n), do: Repo.get_by!(BrewTurn, batch_id: batch.id, turn_number: n)

  defp ago(minutes), do: DateTime.add(DateTime.utc_now(:second), -minutes * 60, :second)

  # Started 3 hours ago, so the boil and the hops come after it.
  defp start!(batch, n, user) do
    {:ok, _} = BrewDay.start_turn(reload(batch), n, %{}, user)

    Repo.update_all(from(t in BrewTurn, where: t.id == ^turn(batch, n).id),
      set: [started_at: ago(180), brew_date: Tasks.today_at(ago(180))]
    )
  end

  defp lines(batch, n) do
    {_read, lines, _salts} = BrewDay.turn_lines(reload(batch), turn(batch, n))
    lines
  end

  defp line(batch, n, section, minutes \\ nil) do
    Enum.find(
      lines(batch, n),
      &(&1.section == section and (minutes == nil or Decimal.eq?(&1.minutes, minutes)))
    )
  end

  defp check!(batch, n, line, lots, user, extra \\ %{}) do
    amount = lots |> Enum.map(&Decimal.new(elem(&1, 1))) |> Enum.reduce(&Decimal.add/2)

    attrs = %{
      line_id: line.batch_line_id,
      amount: Decimal.to_string(amount),
      lots: for({lot, a} <- lots, do: %{lot_id: lot.id, amount: a})
    }

    {:ok, _} = BrewDay.check(reload(batch), n, Map.merge(attrs, extra), user)
  end

  defp calc(batch, n) do
    b = reload(batch)
    t = turn(batch, n)
    {_read, lines, _} = BrewDay.turn_lines(b, t)
    TurnCalc.build(b, t, lines, TurnCalc.readings(t.id), summary: true)
  end

  defp sheet(batch, n), do: TurnBrewLog.build(reload(batch), turn(batch, n)).sheet

  defp f(text), do: String.to_float(text)

  # The grist and every hop checked as the plan has them, but for `opts`: the
  # 60-minute hop's lots, and the hops' Added at (`opts[:boil]`: the boil
  # started then and ended 60 minutes later; the 60-minute hop
  # `opts[:late]` minutes in, the 20-minute one at 40).
  defp brew!(batch, ctx, opts \\ []) do
    start!(batch, 1, ctx.user)
    u = ctx.user
    boil = opts[:boil]

    at = fn minutes ->
      if boil, do: %{added_at: iso(DateTime.add(boil, minutes * 60))}, else: %{}
    end

    if boil, do: reading!(batch, "boil", boil, u)
    check!(batch, 1, line(batch, 1, "grist"), [{ctx.g1, "390"}], u)
    lots60 = opts[:lots60] || [{ctx.h1, "1.5"}]
    check!(batch, 1, line(batch, 1, "hop_brew_day", 60), lots60, u, at.(opts[:late] || 0))
    check!(batch, 1, line(batch, 1, "hop_brew_day", 20), [{ctx.h1, "2.0"}], u, at.(40))
    if boil, do: reading!(batch, "flame_out", DateTime.add(boil, 60 * 60), u)
  end

  defp iso(dt), do: DateTime.to_iso8601(dt)

  defp reading!(batch, key, at, user),
    do: {:ok, _} = BrewDay.set_reading(reload(batch), 1, %{key: key, at: iso(at)}, user)

  # `{header calc, header actual, [{line calc, line act}]}` as the sheet prints them.
  defp ibus(batch) do
    s = sheet(batch, 1)
    {s.header.ibu, s.header.ibu_actual, Enum.map(s.hops, &{&1.calc_ibu, &1.recorded.ibu})}
  end

  describe "7110 (a): the Brew Log's actual IBU against its calc" do
    test "every hop in as planned: actual equals calc, header and each line", ctx do
      batch = plan(ctx)
      brew!(batch, ctx)

      # Modified Tinseth counts the time after flame out too, so the 2 lb at 20
      # minutes reads above the 1.5 lb at 60.
      assert {"37.4", "37.4", [{"16.8", "16.8"}, {"20.6", "20.6"}]} = ibus(batch)
    end

    test "minutes: on time they agree; the 60-minute hop 10 minutes late, only it moves",
         ctx do
      on_time = plan(ctx)
      brew!(on_time, ctx, boil: ago(120))
      assert {"37.4", "37.4", [{"16.8", "16.8"}, {"20.6", "20.6"}]} = ibus(on_time)

      late = plan(ctx)
      brew!(late, ctx, boil: ago(120), late: 10)
      # It boiled 50 minutes; the 20-minute hop its own 20.
      assert {"37.4", "37.2", [{"16.8", "16.6"}, {"20.6", "20.6"}]} = ibus(late)
    end

    test "lot alpha: a hop drawn from HA2 (15 %) moves calc and actual together", ctx do
      batch = plan(ctx)
      brew!(batch, ctx, lots60: [{ctx.h2, "1.5"}])
      {calc, actual, [{c60, a60}, {c20, a20}]} = ibus(batch)
      assert calc == actual and c60 == a60 and c20 == a20
      # 15 / 12 of the HA1 figure.
      assert_in_delta f(c60), 16.8 * 15 / 12, 0.1

      # A spill across both lots (QA's turn 1): the weighted alpha, both sides.
      other = plan(ctx)
      brew!(other, ctx, lots60: [{ctx.h1, "0.5"}, {ctx.h2, "1.0"}])
      {calc, actual, [{c60, a60}, _]} = ibus(other)
      assert calc == actual and c60 == a60
      assert_in_delta f(c60), 16.8 * 14 / 12, 0.1
    end

    test "amount: 1.65 lb of the 60-minute hop, only its actual moves", ctx do
      batch = plan(ctx)
      brew!(batch, ctx, lots60: [{ctx.h1, "1.65"}])
      # Calc is the plan's 1.5 lb; Act the 1.65 lb used (× 1.1).
      assert {"37.4", "39.1", [{"16.8", "18.5"}, {"20.6", "20.6"}]} = ibus(batch)
    end
  end

  describe "7110 (b): a turn's IBU with every hop in" do
    test "a checked hop at the lot drawn, an unchecked one at the expected lot", ctx do
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      start!(batch, 2, ctx.user)

      base = calc(batch, 2)
      id60 = line(batch, 2, "hop_brew_day", 60).id
      id20 = line(batch, 2, "hop_brew_day", 20).id
      assert base.hops[id60].alpha == 12.0 and base.hops[id20].alpha == 12.0

      check!(batch, 2, line(batch, 2, "hop_brew_day", 60), [{ctx.h2, "1.5"}], ctx.user)
      c = calc(batch, 2)

      assert c.hops[id60].checked and c.hops[id60].alpha == 15.0
      refute c.hops[id20].checked
      assert c.hops[id20].alpha == 12.0
      assert_in_delta c.hops[id60].ibu, base.hops[id60].ibu * 15 / 12, 1.0e-6
      assert_in_delta c.hops[id20].ibu, base.hops[id20].ibu, 1.0e-6
      assert_in_delta c.targets.ibu_projected, c.hops[id60].ibu + c.hops[id20].ibu, 1.0e-9
      assert_in_delta c.targets.ibu_turn, c.hops[id60].ibu, 1.0e-9
    end
  end

  describe "7111: salts on an unbrewed batch's page" do
    test "a planned batch, not started, lists its mash and kettle salts", ctx do
      batch = plan(ctx)
      page = BatchPage.build(reload(batch))
      salts = page.recipe |> Enum.filter(&(&1.section == "salt")) |> Map.new(&{&1.key, &1})

      assert [mash, kettle] =
               for(
                 part <- ~w(mash kettle),
                 do: Enum.find(Map.values(salts), &String.ends_with?(&1.key, ":" <> part))
               )

      # 2 oz and 1.35 oz a turn, over two turns; no lauter salt (0 oz).
      assert mash.unit == "oz" and Decimal.eq?(mash.planned, 4)
      assert Decimal.eq?(kettle.planned, "2.70")
      refute Enum.any?(Map.keys(salts), &String.ends_with?(&1, ":lauter"))

      for row <- [mash, kettle] do
        assert row.used == nil and row.brew_day
        assert [%{number: 1, checked: false}, %{number: 2, checked: false}] = row.turns
      end
    end
  end
end
