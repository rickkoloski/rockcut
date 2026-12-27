defmodule RockcutApi.Fermentation.WarningsTest do
  @moduledoc """
  D69 Stop 7 (spec §10, L17): the Brewery board's warning cards from D67's
  `ingredient_short` and `not_ready_to_use` flags. The day before the use
  day; on it (and after, while still flagged) on today with "since"; never
  twice; a signed-off flag and a pencilled batch have none; other boards
  none; a fixed number of queries.

  The recipe (as `NeedFlagsTest`'s): 300 lb 2-Row per turn (mash), 2 lb
  Citra T90 Pellet per turn (boil), 1 lb Citra per turn dry hop on day 7.
  A 2-turn batch needs 600 lb grain (500 on hand: 100 short on brew day)
  and 6 lb Citra (5 on hand: the dry hop 1 lb short on day 7). The hops are
  in the Warehouse, not ready to use for hops (lead time 1 day). Made-up
  `[TEST]` data.
  """
  use RockcutApi.DataCase, async: false

  import RockcutApi.ProductionFixtures

  alias RockcutApi.{AccountsFixtures, IngredientFixtures, RecipeFixtures, Recipes, Tasks}
  alias RockcutApi.Fermentation.Warnings
  alias RockcutApi.Production.Signoffs

  @brew ~D[2027-03-10]
  @dry ~D[2027-03-17]

  setup do
    user = AccountsFixtures.owner_fixture()
    c = IngredientFixtures.grain_catalog!()
    h = IngredientFixtures.hop_catalog!(c)
    IngredientFixtures.stocked_lot!(c.product, ~D[2026-01-05], "500", "G-1")
    IngredientFixtures.hop_lot!(h.hop_product, ~D[2026-01-05], "5", "12.0", "H-1")

    brand = brand!("[TEST] Warn brand")
    recipe = RecipeFixtures.recipe!(brand)
    v = RecipeFixtures.version!(recipe)

    RecipeFixtures.line!(v, %{
      section: "grist",
      product_id: c.product.id,
      amount: 300,
      unit: "lb",
      use: "mash"
    })

    RecipeFixtures.line!(v, %{
      section: "hop_brew_day",
      ingredient_id: h.citra.id,
      form: "T90 Pellet",
      amount: 2,
      unit: "lb",
      use: "boil",
      minutes: 60
    })

    RecipeFixtures.line!(v, %{
      section: "hop_dry",
      ingredient_id: h.citra.id,
      form: "T90 Pellet",
      amount: 1,
      unit: "lb",
      day: 7
    })

    {:ok, v} = Recipes.publish(v.id, "minor", user)

    %{
      user: user,
      c: c,
      brand: brand,
      version: v,
      template: ale_template!(),
      brewery: AccountsFixtures.department_fixture("brewery"),
      bar: AccountsFixtures.department_fixture("bar", "Taproom")
    }
  end

  defp plan(ctx, brew_on \\ @brew, extra \\ %{}) do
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

  # The Brewery board's cards for a week around `today` (or `from..to`).
  defp cards(ctx, today, from \\ nil, to \\ nil) do
    from = from || Date.add(today, -3)
    to = to || Date.add(today, 20)
    {:ok, board} = Tasks.board(ctx.brewery, from, to, today)
    board.warnings
  end

  defp mine(cards, batch), do: Enum.filter(cards, &(&1.batch_id == batch.id))
  defp of(cards, kind), do: Enum.filter(cards, &(&1.kind == kind))

  describe "day/2" do
    test "the day before; on and after the use day, today since the day before" do
      assert Warnings.day(@brew, ~D[2027-03-01]) == {~D[2027-03-09], nil}
      assert Warnings.day(@brew, ~D[2027-03-09]) == {~D[2027-03-09], nil}
      assert Warnings.day(@brew, @brew) == {@brew, ~D[2027-03-09]}
      assert Warnings.day(@brew, ~D[2027-03-12]) == {~D[2027-03-12], ~D[2027-03-09]}
    end
  end

  describe "the cards" do
    test "ahead of time: each shortage the day before its use day, with its words", ctx do
      b = plan(ctx)
      today = ~D[2027-03-01]
      shorts = cards(ctx, today) |> mine(b) |> of("ingredient_short")

      assert [grain, hop] = shorts
      assert %{day: ~D[2027-03-09], use_day: @brew, since: nil, use: "brew_day"} = grain
      assert grain.text == "Rahr 2-Row short 100 lb"
      assert grain.note =~ "Rahr 2-Row short 100 lb on Mar 10"
      assert grain.key == "ingredient_short:#{b.id}:p#{ctx.c.product.id}"
      assert grain.fix.type == "short"
      assert grain.planned
      assert grain.number =~ ~r/^P\d+$/
      assert grain.brand == "[TEST] Warn brand"

      assert %{day: ~D[2027-03-16], use_day: @dry, since: nil, use: "dry_hop"} = hop
      assert hop.text == "Citra T90 Pellet short 1 lb"

      # Not ready to use only inside the lead time (the Gantt's rule); no volume card.
      assert cards(ctx, today) |> mine(b) |> of("not_ready_to_use") == []
      assert Enum.all?(cards(ctx, today), &(&1.kind in ~w(ingredient_short not_ready_to_use)))
    end

    test "the day before: not ready to use, with the place it should be", ctx do
      b = plan(ctx)

      assert [nr] = cards(ctx, ~D[2027-03-09]) |> mine(b) |> of("not_ready_to_use")
      assert %{day: ~D[2027-03-09], use_day: @brew, since: nil, use: "brew_day"} = nr
      assert nr.text == "Citra T90 Pellet not On-site"
      assert nr.note =~ "brew day Mar 10 — 4 lb Citra T90 Pellet in the Warehouse"
      assert [%{lot_id: _}] = nr.fix.moves
    end

    test "on the use day it moves to today, since the day before, and isn't on the day before",
         ctx do
      b = plan(ctx)
      list = cards(ctx, @brew, ~D[2027-03-08], ~D[2027-03-12]) |> mine(b)

      assert [nr] = of(list, "not_ready_to_use")
      assert %{day: @brew, since: ~D[2027-03-09]} = nr
      assert [grain] = of(list, "ingredient_short")
      assert %{day: @brew, since: ~D[2027-03-09], use: "brew_day"} = grain
      refute Enum.any?(list, &(&1.day == ~D[2027-03-09]))
      # Never twice.
      assert list |> Enum.map(& &1.key) |> Enum.uniq() |> length() == length(list)
    end

    test "a past use day still flagged stays on today (L17); a past board day shows none", ctx do
      b = plan(ctx)
      today = ~D[2027-03-12]
      list = cards(ctx, today, ~D[2027-03-08], ~D[2027-03-14]) |> mine(b)

      assert [grain] = list |> of("ingredient_short") |> Enum.filter(&(&1.use_day == @brew))
      assert %{day: ^today, since: ~D[2027-03-09]} = grain
      # Not ready to use ends on its use day (the Gantt's window).
      assert list |> of("not_ready_to_use") == []
      assert Enum.all?(list, &(Date.compare(&1.day, today) != :lt))
    end

    test "only the board's range", ctx do
      b = plan(ctx)
      today = ~D[2027-03-01]
      assert cards(ctx, today, today, ~D[2027-03-07]) |> mine(b) == []

      assert [%{use: "brew_day"}] =
               cards(ctx, today, ~D[2027-03-09], ~D[2027-03-09]) |> mine(b)
    end

    test "a signed-off flag has no card; the others stay", ctx do
      b = plan(ctx)
      today = ~D[2027-03-01]
      [grain, hop] = cards(ctx, today) |> mine(b)
      {:ok, s} = RockcutApi.Production.Schedule.load(today, Date.add(today, 20), today)
      flag = Enum.find(s.flags, &(&1.key == grain.key))
      {:ok, _} = Signoffs.sign_off(%{key: flag.key, signature: flag.signature}, ctx.user)

      assert [^hop] = cards(ctx, today) |> mine(b)
    end

    test "a pencilled batch has none", ctx do
      b = plan(ctx, @brew, %{"pencilled" => true})
      assert cards(ctx, ~D[2027-03-09]) |> mine(b) == []
    end

    test "other boards have none; the Gantt's Task list read has none", ctx do
      plan(ctx)
      today = ~D[2027-03-09]
      {:ok, bar} = Tasks.board(ctx.bar, today, Date.add(today, 6), today)
      assert bar.warnings == []

      {:ok, linked} =
        Tasks.board(ctx.brewery, today, Date.add(today, 6), today, linked: true)

      assert linked.warnings == []
      assert cards(ctx, today) != []
    end
  end

  describe "a product with no manufacturer (lead decisions 7_1 #3)" do
    test "the card, the Gantt flag's sentence and the fix name it without \"· None\"", ctx do
      d = IngredientFixtures.d65_catalog!()
      whirlfloc = IngredientFixtures.none_product!(d.whirlfloc, "Tablet", "each")

      assert RockcutApi.Ingredients.Products.display_name(
               Repo.preload(whirlfloc, [:ingredient, :manufacturer])
             ) =~ " · None"

      v =
        RecipeFixtures.version!(
          RecipeFixtures.recipe!(ctx.brand, %{name: "[TEST] None", position: 5})
        )

      RecipeFixtures.line!(v, %{
        section: "process_aid",
        product_id: whirlfloc.id,
        amount: 2,
        unit: "each",
        use: "kettle"
      })

      {:ok, v} = Recipes.publish(v.id, "minor", ctx.user)
      b = plan(ctx, @brew, %{"recipe_version_id" => v.id})

      assert [card] =
               cards(ctx, ~D[2027-03-01])
               |> mine(b)
               |> of("ingredient_short")
               |> Enum.filter(&(&1.fix.product_id == whirlfloc.id))

      assert card.text =~ ~r/^Whirlfloc Tablet short 4 each$/
      assert card.note =~ "Whirlfloc Tablet short 4 each"
      assert card.fix.name == "Whirlfloc Tablet"
      refute card.text =~ "None"
      refute card.note =~ "None"
    end

    test "line_name/1 drops only a trailing \" · None\"" do
      alias RockcutApi.Ingredients.Products
      assert Products.line_name("Dextrose Dry · None") == "Dextrose Dry"
      assert Products.line_name("Rahr 2-Row") == "Rahr 2-Row"
      assert Products.line_name("None · Odd") == "None · Odd"
      assert Products.line_name(nil) == nil
    end
  end

  describe "load cost" do
    test "the query count doesn't grow with the batches (2 vs 12), and stays small", ctx do
      today = ~D[2027-03-01]
      for i <- 0..1, do: plan(ctx, Date.add(@brew, i))
      read = fn -> Warnings.for_board(ctx.brewery, today, Date.add(today, 30), today) end
      two = count_queries(read)

      for i <- 2..11, do: plan(ctx, Date.add(@brew, i))
      twelve = count_queries(read)

      assert two == twelve
      # Planned need's (NeedInput's, see NeedInputTest), on order's and the
      # sign-offs': 20 here.
      assert twelve <= 22
      assert length(read.()) >= 12
    end
  end

  defp count_queries(fun) do
    me = self()
    ref = make_ref()

    :telemetry.attach(
      "warning-queries-#{inspect(ref)}",
      [:rockcut_api, :repo, :query],
      fn _, _, _, _ -> send(me, {ref, :query}) end,
      nil
    )

    try do
      fun.()
    after
      :telemetry.detach("warning-queries-#{inspect(ref)}")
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
end
