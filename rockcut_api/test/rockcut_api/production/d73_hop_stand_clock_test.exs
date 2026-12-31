defmodule RockcutApi.Production.D73HopStandClockTest do
  @moduledoc """
  D73 Stop 1 (spec §4.3): on a hop stand recipe the timers' minutes
  (`TurnCalc.clock/3`) are the Brew Log's: the hop stand's own whirl and rest.
  Before D73 they were the whirlpool's. IBU doesn't move: the numbers pinned
  here are the same on the code before D73 (`c204490d`).

  Made-up `[TEST]` recipes and stock only.
  """
  use RockcutApi.DataCase, async: false

  import RockcutApi.ProductionFixtures

  alias RockcutApi.{AccountsFixtures, IngredientFixtures, RecipeFixtures, Recipes, Repo, Tasks}
  alias RockcutApi.BrewerySettings
  alias RockcutApi.Brewing.BrewTurn
  alias RockcutApi.Production.{BrewDay, TurnBrewLog, TurnCalc}

  setup do
    owner = AccountsFixtures.user_fixture(%{is_owner: true})
    c = IngredientFixtures.grain_catalog!()
    h = IngredientFixtures.hop_catalog!(c)
    IngredientFixtures.stocked_lot!(c.product, ~D[2026-01-05], "2000", "G-1")
    IngredientFixtures.hop_lot!(h.hop_product, ~D[2026-01-05], "50", "12.0", "HA1")

    # Every one of the four minutes different, so a wrong one shows.
    BrewerySettings.get()
    |> Ecto.Changeset.change(
      whirlpool_whirl_min: Decimal.new(15),
      whirlpool_rest_min: Decimal.new(20),
      hop_stand_whirl_min: Decimal.new(25),
      hop_stand_rest_min: Decimal.new(35),
      hop_stand_cooling_min: Decimal.new(10)
    )
    |> Repo.update!()

    %{owner: owner, c: c, h: h, template: ale_template!()}
  end

  defp turn!(ctx, uses) do
    brand = brand!("[TEST] D73 hop stand #{Enum.join(uses)}")
    draft = RecipeFixtures.version!(RecipeFixtures.recipe!(brand, %{name: brand.name}))

    RecipeFixtures.line!(draft, %{
      section: "grist",
      product_id: ctx.c.product.id,
      amount: 390,
      amount_text: "390",
      unit: "lb",
      use: "mash"
    })

    for use <- uses do
      RecipeFixtures.line!(draft, %{
        section: "hop_brew_day",
        ingredient_id: ctx.h.citra.id,
        form: "T90 Pellet",
        amount: 2,
        amount_text: "2",
        unit: "lb",
        use: use,
        minutes: 30
      })
    end

    {:ok, v} = Recipes.publish(draft.id, "minor", ctx.owner)

    batch =
      plan!(brand, ctx.template, Tasks.today(), %{
        "recipe_version_id" => v.id,
        "turns" => "1",
        "volume_bbl" => "7"
      })

    {:ok, _} = BrewDay.start_turn(batch, 1, %{}, ctx.owner)
    batch = reload(batch)
    turn = Repo.get_by!(BrewTurn, batch_id: batch.id, turn_number: 1)
    {_read, lines, _} = BrewDay.turn_lines(batch, turn)
    calc = TurnCalc.build(batch, turn, lines, %{})
    steps = TurnBrewLog.build(batch, turn).sheet.steps
    target = fn key -> Enum.find(steps, &(&1[:keys] == [key])).target end
    use_of = Map.new(lines, &{&1.id, &1.use})

    %{
      clock: Map.take(calc.clock.minutes, [:whirlpool, :whirl_rest]),
      sheet: {target.("whirlpool"), target.("whirl_rest")},
      ibu: Map.new(calc.hops, fn {id, h} -> {use_of[id], Float.round(h.ibu, 4)} end)
    }
  end

  test "a hop stand: the timers' minutes are the sheet's", ctx do
    t = turn!(ctx, ~w(boil whirlpool hop_stand))
    assert t.sheet == {"25 min", "35 min"}
    assert t.clock == %{whirlpool: 25.0, whirl_rest: 35.0}
  end

  test "no hop stand: the whirlpool's, on both, as before", ctx do
    t = turn!(ctx, ~w(boil whirlpool))
    assert t.sheet == {"15 min", "20 min"}
    assert t.clock == %{whirlpool: 15.0, whirl_rest: 20.0}
  end

  test "IBU on both is what it was before the change", ctx do
    assert turn!(ctx, ~w(boil whirlpool hop_stand)).ibu == %{
             "boil" => 18.2447,
             "whirlpool" => 7.8683,
             "hop_stand" => 5.3143
           }

    assert turn!(ctx, ~w(boil whirlpool)).ibu == %{"boil" => 20.9964, "whirlpool" => 17.0043}
  end
end
