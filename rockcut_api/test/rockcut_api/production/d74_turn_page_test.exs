defmodule RockcutApi.Production.D74TurnPageTest do
  @moduledoc """
  D74 Stop 4 (spec §3.3; brief steps 6 and 10): the turn page.

    * Used-up lots (Matt, 2026-12-29): a line's lot list leaves out a
      `depleted` lot unless the batch uses or points to it (drawn by a check
      on any of its turns, a line's preferred lot); the check and its
      correction still draw from it (`Draw` unchanged).
    * Query budgets: a 1-turn and a 3-turn page and a check-off stay under a
      ceiling, counted over the whole request (auth included) with the
      repo's telemetry. Each ceiling is about 25% over the count measured
      when it was set (in the comment beside it).

  Made-up `[TEST]` recipes and stock.
  """
  use RockcutApiWeb.ConnCase, async: false

  import Ecto.Query
  import RockcutApi.PersonaFixtures, except: [reload: 1]
  import RockcutApi.ProductionFixtures

  alias RockcutApi.{IngredientFixtures, RecipeFixtures, Recipes, Repo}
  alias RockcutApi.Brewing.IngredientLot
  alias RockcutApi.Ingredients.{Locations, Movement}
  alias RockcutApi.Production.{BatchRecipeLine, BrewDay}
  alias RockcutApi.Tasks

  setup do
    p = personas(~w(owner brewer1))
    c = IngredientFixtures.grain_catalog!()
    h = IngredientFixtures.hop_catalog!(c)
    used_up = IngredientFixtures.stocked_lot!(c.product, ~D[2025-12-05], "100", "G-USED")
    use_up!(used_up, "100")
    g1 = IngredientFixtures.stocked_lot!(c.product, ~D[2026-01-05], "315", "G-1")
    g2 = IngredientFixtures.stocked_lot!(c.product, ~D[2026-02-05], "1000", "G-2")
    IngredientFixtures.hop_lot!(h.hop_product, ~D[2026-01-05], "20", "12.0", "H-12")

    brand = brand!("[TEST] D74 brand")
    recipe = RecipeFixtures.recipe!(brand, %{name: "[TEST] D74"})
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

    {:ok, v} = Recipes.publish(draft.id, "minor", p["owner"])

    %{
      user: p["brewer1"],
      c: c,
      used_up: used_up,
      g1: g1,
      g2: g2,
      brand: brand,
      v: v,
      template: ale_template!()
    }
  end

  defp use_up!(lot, qty) do
    Repo.insert!(%Movement{
      lot_id: lot.id,
      location_id: Locations.default_id_for_lot(lot.id),
      kind: "used",
      quantity: Decimal.negate(Decimal.new(qty)),
      occurred_on: ~D[2026-01-01]
    })

    RockcutApi.Ingredients.Inventory.sync_status!([lot.id])
  end

  defp plan(ctx, turns) do
    plan!(ctx.brand, ctx.template, Tasks.today(), %{
      "recipe_version_id" => ctx.v.id,
      "turns" => "#{turns}",
      "volume_bbl" => "#{7 * turns}"
    })
  end

  defp page(ctx, batch, n),
    do:
      call(ctx.user, :get, "/api/production/batches/#{batch.id}/turns/#{n}")
      |> json_response(200)
      |> Map.fetch!("data")

  defp start!(ctx, batch, n) do
    call(ctx.user, :post, "/api/production/batches/#{batch.id}/turns/#{n}/start", %{})
    |> json_response(200)
  end

  defp grist(data), do: Enum.find(data["lines"], &(&1["section"] == "grist"))

  defp listed(data, ctx),
    do: data["lots"]["product:#{ctx.c.product.id}"] |> Enum.map(& &1["lot_number"])

  defp status(lot), do: Repo.get!(IngredientLot, lot.id).status

  describe "used-up lots (step 6)" do
    test "a used-up lot the batch doesn't use is left out; one it drew from stays", ctx do
      assert status(ctx.used_up) == "depleted"
      batch = plan(ctx, 2)
      start!(ctx, batch, 1)
      data = page(ctx, batch, 1)
      assert listed(data, ctx) == ["G-1", "G-2"]

      # All of G-1 on turn 1: it's used up, and still listed on both turns.
      line = grist(data)

      check =
        call(ctx.user, :post, "/api/production/batches/#{batch.id}/turns/1/checks", %{
          line_id: line["id"],
          amount: "315",
          lot_id: ctx.g1.id
        })
        |> json_response(200)

      assert status(ctx.g1) == "depleted"
      assert listed(check["data"], ctx) == ["G-1", "G-2"]
      start!(ctx, batch, 2)
      assert listed(page(ctx, batch, 2), ctx) == ["G-1", "G-2"]

      # Another batch neither drew from G-1 nor points to it.
      other = plan(ctx, 1)
      start!(ctx, other, 1)
      assert listed(page(ctx, other, 1), ctx) == ["G-2"]

      # The correction still draws from the used-up lot (Draw unchanged).
      c = check["data"]["check"]

      corrected =
        call(ctx.user, :patch, "/api/production/turn_checks/#{c["id"]}", %{
          amount: "310",
          lots: [%{lot_id: ctx.g1.id, amount: "310"}],
          lock_version: c["lock_version"]
        })
        |> json_response(200)

      assert [%{"lot_number" => "G-1", "amount" => amount}] = corrected["data"]["check"]["lots"]
      assert Decimal.eq?(Decimal.new(amount), 310)
      assert listed(corrected["data"], ctx) == ["G-1", "G-2"]
    end

    test "a line's preferred lot stays listed though used up", ctx do
      batch = plan(ctx, 1)
      start!(ctx, batch, 1)

      Repo.update_all(
        from(l in BatchRecipeLine, where: l.batch_id == ^batch.id and l.section == "grist"),
        set: [preferred_lot_id: ctx.used_up.id]
      )

      assert listed(page(ctx, batch, 1), ctx) == ["G-USED", "G-1", "G-2"]
    end
  end

  ## Query budgets (brief step 10)

  defp queries(fun) do
    me = self()
    id = "d74-budget-#{System.unique_integer()}"

    :telemetry.attach(
      id,
      [:rockcut_api, :repo, :query],
      fn _, _, _, _ -> if self() == me, do: Process.put(:d74_q, Process.get(:d74_q, 0) + 1) end,
      nil
    )

    Process.put(:d74_q, 0)

    try do
      fun.()
      Process.get(:d74_q)
    after
      :telemetry.detach(id)
    end
  end

  # Ceilings: the count measured on 2026-12-29 (D74 Stop 4) plus about 25%.
  # Before Stop 4 the same tests made 343, 1,337 and 416.
  # measured 99
  @one_turn_page 124
  # measured 117
  @three_turn_page 146
  # measured 140
  @check_off 175

  describe "query budgets (step 10)" do
    test "a 1-turn page", ctx do
      batch = plan(ctx, 1)
      start!(ctx, batch, 1)
      n = queries(fn -> page(ctx, batch, 1) end)
      assert n <= @one_turn_page, "a 1-turn page made #{n} queries (ceiling #{@one_turn_page})"
    end

    test "a 3-turn page (turn 3, two finished before it)", ctx do
      batch = plan(ctx, 3)

      for t <- 1..2 do
        start!(ctx, batch, t)
        line = grist(page(ctx, batch, t))

        call(ctx.user, :post, "/api/production/batches/#{batch.id}/turns/#{t}/checks", %{
          line_id: line["id"],
          amount: "100"
        })
        |> json_response(200)

        turn = BrewDay.get_turn(reload(batch), t)

        {:ok, _} =
          BrewDay.finish_turn(reload(batch), t, %{lock_version: turn.lock_version}, ctx.user)
      end

      start!(ctx, batch, 3)
      n = queries(fn -> page(ctx, batch, 3) end)

      assert n <= @three_turn_page,
             "a 3-turn page made #{n} queries (ceiling #{@three_turn_page})"
    end

    test "a check-off", ctx do
      batch = plan(ctx, 1)
      start!(ctx, batch, 1)
      line = grist(page(ctx, batch, 1))

      n =
        queries(fn ->
          call(ctx.user, :post, "/api/production/batches/#{batch.id}/turns/1/checks", %{
            line_id: line["id"],
            amount: "100"
          })
          |> json_response(200)
        end)

      assert n <= @check_off, "a check-off made #{n} queries (ceiling #{@check_off})"
    end
  end
end
