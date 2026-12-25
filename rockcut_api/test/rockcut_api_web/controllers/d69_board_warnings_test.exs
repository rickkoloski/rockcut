defmodule RockcutApiWeb.D69BoardWarningsTest do
  @moduledoc """
  D69 Stop 7 (spec §10, §11, L18): the board read's `warnings`. A Brewery
  member and the brewhouse device (no staff code to read) get the Brewery
  board's cards; the Taproom board, as a person or its tablet, has none.
  A planned `[TEST]` batch brewing tomorrow, 100 lb short of grain.
  """
  use RockcutApiWeb.ConnCase, async: false

  import RockcutApi.PersonaFixtures
  import RockcutApi.ProductionFixtures
  import Phoenix.ConnTest

  alias RockcutApi.{AccountsFixtures, IngredientFixtures, RecipeFixtures, Recipes, Tasks}

  setup do
    p = personas(~w(owner brewer1 bartender1))
    c = IngredientFixtures.grain_catalog!()
    IngredientFixtures.stocked_lot!(c.product, ~D[2026-01-05], "500", "G-1")

    brand = brand!("[TEST] Board warn")
    v = RecipeFixtures.version!(RecipeFixtures.recipe!(brand))

    RecipeFixtures.line!(v, %{
      section: "grist",
      product_id: c.product.id,
      amount: 300,
      unit: "lb",
      use: "mash"
    })

    {:ok, v} = Recipes.publish(v.id, "minor", p["owner"])
    today = Tasks.today()

    b =
      plan!(brand, ale_template!(), Date.add(today, 1), %{
        "recipe_version_id" => v.id,
        "turns" => "2",
        "volume_bbl" => "14"
      })

    brewhouse = AccountsFixtures.device_fixture(%{home: "brewery", name: "Brewhouse tablet"})
    taproom = AccountsFixtures.device_fixture(%{home: "bar", name: "Taproom tablet"})

    %{
      p: p,
      batch: b,
      c: c,
      today: today,
      brewhouse: AccountsFixtures.device_token_fixture(brewhouse, "Brewhouse Tab"),
      taproom: AccountsFixtures.device_token_fixture(taproom, "Taproom Tab")
    }
  end

  defp range(today), do: %{from: Date.to_iso8601(today), to: Date.to_iso8601(Date.add(today, 6))}

  defp mine(body, b), do: Enum.filter(body["data"]["warnings"], &(&1["batch_id"] == b.id))

  test "a Brewery member: the card on today (the day before brew day), its words and fix", ctx do
    body =
      call(ctx.p["brewer1"], :get, "/api/boards/brewery/tasks", range(ctx.today))
      |> json_response(200)

    today = Date.to_iso8601(ctx.today)

    assert [w] = mine(body, ctx.batch)

    assert %{
             "kind" => "ingredient_short",
             "day" => ^today,
             "since" => nil,
             "use" => "brew_day",
             "text" => "Rahr 2-Row short 100 lb",
             "planned" => true,
             "fix" => %{"type" => "short", "product_id" => pid}
           } = w

    assert pid == ctx.c.product.id
    assert w["note"] =~ "short 100 lb"
  end

  test "the brewhouse device reads them without a code (L18)", ctx do
    body =
      call_device(ctx.brewhouse, :get, "/api/boards/brewery/tasks", range(ctx.today))
      |> json_response(200)

    assert [%{"kind" => "ingredient_short"}] = mine(body, ctx.batch)
  end

  test "the Taproom board has none, for its tablet and its people", ctx do
    for conn <- [
          call_device(ctx.taproom, :get, "/api/boards/bar/tasks", range(ctx.today)),
          call(ctx.p["bartender1"], :get, "/api/boards/bar/tasks", range(ctx.today))
        ] do
      assert json_response(conn, 200)["data"]["warnings"] == []
    end
  end

  test "the Taproom tablet can't read the Brewery board", ctx do
    assert call_device(ctx.taproom, :get, "/api/boards/brewery/tasks", range(ctx.today)).status ==
             403
  end
end
