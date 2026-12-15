defmodule RockcutApiWeb.D67PlannedNeedTest do
  @moduledoc """
  D67 Stop 4 (spec §5.3, §7, §11, L7, L9) at the API: the four callers of
  planned need agree (the schedule read, the product page, Use order, To
  order); the batch Need endpoint (draws with locations, Short, on order
  beside it, pencilled "not counted", a part's share); To order with and
  without a minimum; the hop split across products by the use list;
  permissions (the brewhouse device reads; other people and devices 403).
  Made-up `[TEST]` recipes and stock.
  """
  use RockcutApiWeb.ConnCase, async: false

  import RockcutApi.PersonaFixtures
  import RockcutApi.ProductionFixtures

  alias RockcutApi.{AccountsFixtures, IngredientFixtures, RecipeFixtures, Recipes, Repo, Tasks}
  alias RockcutApi.Ingredients.{Product, PurchaseOrder, PurchaseOrderLine}
  alias RockcutApi.Production.Schedule

  setup do
    p = personas(~w(owner breweryMgr brewer1 bartender1))
    brewhouse = AccountsFixtures.device_fixture(%{home: "brewery", name: "Brewhouse"})
    brew_token = AccountsFixtures.device_token_fixture(brewhouse, "Brewhouse Tab")
    {_taproom, tap_token} = taproom_device()

    c = IngredientFixtures.grain_catalog!()
    h = IngredientFixtures.hop_catalog!(c)

    # Grain: 3 sacks (165 lb) on hand, a minimum of 4 sacks.
    grain_lot = IngredientFixtures.stocked_lot!(c.product, ~D[2026-01-05], "165", "G-1")
    c.product |> Ecto.Changeset.change(min_on_hand_packs: 4) |> Repo.update!()

    # Citra: two makers' products, lots in use order: 5 lb of A, then 3 lb of B.
    other_maker = IngredientFixtures.party!("[TEST] Other hops", ~w(manufacturer supplier))

    citra_b =
      Repo.insert!(%Product{
        ingredient_id: h.citra.id,
        manufacturer_party_id: other_maker.id,
        form: "T90 Pellet",
        origin: "USA"
      })

    offer_b =
      Repo.insert!(%RockcutApi.Ingredients.SupplierOffer{
        product_id: citra_b.id,
        supplier_party_id: other_maker.id,
        pack_name: "box",
        pack_size: Decimal.new(11)
      })

    hop_a = IngredientFixtures.hop_lot!(h.hop_product, ~D[2026-01-05], "5", "12.0", "H-A")
    hop_b = IngredientFixtures.hop_lot!(citra_b, ~D[2026-02-05], "3", "12.0", "H-B")

    brand = brand!("[TEST] Need brand")
    recipe = RecipeFixtures.recipe!(brand)
    v = RecipeFixtures.version!(recipe)

    RecipeFixtures.line!(v, %{
      section: "grist",
      product_id: c.product.id,
      amount: 55,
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

    {:ok, v} = Recipes.publish(v.id, "minor", p["owner"])

    %{
      p: p,
      brew_token: brew_token,
      tap_token: tap_token,
      c: c,
      h: h,
      citra_b: citra_b,
      offer_b: offer_b,
      hop_a: hop_a,
      hop_b: hop_b,
      grain_lot: grain_lot,
      brand: brand,
      version: v,
      template: ale_template!()
    }
  end

  defp plan(ctx, offset, extra \\ %{}) do
    plan!(
      ctx.brand,
      ctx.template,
      Date.add(Tasks.today(), offset),
      Map.merge(
        %{"recipe_version_id" => ctx.version.id, "turns" => "1", "volume_bbl" => "7"},
        extra
      )
    )
  end

  defp req(conn) do
    {conn.status, if(conn.resp_body in ["", nil], do: nil, else: Jason.decode!(conn.resp_body))}
  end

  defp read(user, path), do: req(call(user, :get, path))

  defp to_order_row(ctx, product_id) do
    {200, %{"data" => rows}} = read(ctx.p["brewer1"], "/api/ingredient_reorder")
    Enum.find(rows, &(&1["product_id"] == product_id))
  end

  defp need_of(ctx, batch_id) do
    {200, %{"data" => need}} = read(ctx.p["brewer1"], "/api/production/batches/#{batch_id}/need")
    need
  end

  defp open_order!(offer, packs) do
    order =
      Repo.insert!(%PurchaseOrder{
        supplier_party_id: offer.supplier_party_id,
        ordered_on: Tasks.today(),
        status: "open"
      })

    Repo.insert!(%PurchaseOrderLine{
      order_id: order.id,
      offer_id: offer.id,
      packs_ordered: packs,
      price_per_pack: Decimal.new(1)
    })
  end

  describe "one answer everywhere" do
    test "the schedule read, the product page, Use order and To order give the same totals",
         ctx do
      # Two batches: 2 × 55 lb of grain, 2 × 2 lb of Citra.
      plan(ctx, 3)
      plan(ctx, 5)
      today = Tasks.today()

      {:ok, sched} = Schedule.load(Date.add(today, -7), Date.add(today, 35), today)
      grain_sched = sched.need.by_product[ctx.c.product.id].total
      hop_sched = sched.need.items[{:hop, ctx.h.citra.id, "T90 Pellet"}].total

      {200, %{"data" => product}} =
        read(ctx.p["brewer1"], "/api/ingredient_products/#{ctx.c.product.id}")

      {200, %{"data" => [list]}} =
        read(ctx.p["brewer1"], "/api/hop_use_lists?ingredient_id=#{ctx.h.citra.id}")

      row = to_order_row(ctx, ctx.c.product.id)

      assert Decimal.eq?(grain_sched, 110)
      assert product["planned_need"]["total"] == "110"
      assert product["planned_need"]["batch_count"] == 2
      assert row["planned_need"]["total"] == "110"

      # Totals (Inventory) shows today's planned need per row and per unit.
      {200, %{"data" => totals}} = read(ctx.p["brewer1"], "/api/ingredient_totals/inventory")
      grain_row = Enum.find(totals["rows"], &(&1["product_id"] == ctx.c.product.id))
      assert Decimal.eq?(Decimal.new(grain_row["planned_need"]), 110)

      assert Enum.any?(
               totals["total"]["planned_need_by_unit"],
               &(&1["unit"] == "lb" and Decimal.eq?(Decimal.new(&1["quantity"]), 114))
             )

      assert Decimal.eq?(hop_sched, 4)
      assert list["planned_need"]["total"] == "4"

      # The hop products' To order rows add up to the variety + form's need.
      a = to_order_row(ctx, ctx.h.hop_product.id)["planned_need"]["total"]
      b = to_order_row(ctx, ctx.citra_b.id)
      assert {a, b} == {"4", nil}

      {200, %{"data" => hop_product}} =
        read(ctx.p["brewer1"], "/api/ingredient_products/#{ctx.h.hop_product.id}")

      assert hop_product["planned_need"]["total"] == "4"

      # The Gantt's summary on each shown batch.
      [b1 | _] = production_batches(ctx)

      assert b1["need"] == %{
               "has_recipe" => true,
               "counted" => true,
               "lines" => 2,
               "lines_short" => 0
             }
    end
  end

  defp production_batches(ctx) do
    {200, %{"data" => %{"batches" => batches}}} =
      read(ctx.p["brewer1"], "/api/production/schedule")

    batches
  end

  describe "To order (§7)" do
    test "minimum 4, 3 on hand, 0 on order, 2 sacks of planned need: To order 3; the batch list",
         ctx do
      first = plan(ctx, 3)
      second = plan(ctx, 5)
      row = to_order_row(ctx, ctx.c.product.id)

      assert row["on_hand_packs"] == "3.00"
      assert row["planned_need_packs"] == 2
      assert row["to_order"] == 3
      assert row["below_minimum"] == true

      assert [%{"batch_id" => b1, "amount" => "55"}, %{"batch_id" => b2, "amount" => "55"}] =
               row["planned_need"]["batches"]

      assert {b1, b2} == {first.id, second.id}
    end

    test "no minimum: listed with planned need above stock; To order 0 below it", ctx do
      Repo.get!(Product, ctx.c.product.id)
      |> Ecto.Changeset.change(min_on_hand_packs: nil)
      |> Repo.update!()

      # 1 batch: 55 lb of 165: To order 0, still listed (planned need shows).
      plan(ctx, 3)
      row = to_order_row(ctx, ctx.c.product.id)
      assert row["to_order"] == 0
      assert row["below_minimum"] == false

      # 4 batches: 220 lb, 55 over: 1 sack.
      for o <- 4..6, do: plan(ctx, o)
      assert to_order_row(ctx, ctx.c.product.id)["to_order"] == 1

      # No need, no minimum: not listed.
      Repo.delete_all(RockcutApi.Brewing.Batch)
      assert to_order_row(ctx, ctx.c.product.id) == nil
    end

    test "on order lowers To order but never covers a shortage (L7)", ctx do
      Repo.get!(Product, ctx.c.product.id)
      |> Ecto.Changeset.change(min_on_hand_packs: nil)
      |> Repo.update!()

      batches = for o <- 3..6, do: plan(ctx, o)
      assert to_order_row(ctx, ctx.c.product.id)["to_order"] == 1

      open_order!(ctx.c.offer, 2)
      assert to_order_row(ctx, ctx.c.product.id)["to_order"] == 0

      # The last batch is still short 55 lb, with 110 lb on order beside it.
      need = need_of(ctx, List.last(batches).id)
      grist = Enum.find(need["entries"], &(&1["section"] == "grist"))
      assert grist["short"] == "55"
      assert grist["on_order"] == "110"
    end

    test "L9: a hop's need split across its products by the lots it draws; the rest to the most recently ordered",
         ctx do
      # 5 batches × 2 lb = 10 lb: 5 from A's lot, 3 from B's, 2 short.
      for o <- 3..7, do: plan(ctx, o)
      a = to_order_row(ctx, ctx.h.hop_product.id)
      b = to_order_row(ctx, ctx.citra_b.id)
      # No orders: the shortfall goes to the lowest id (A).
      assert {a["planned_need"]["total"], b["planned_need"]["total"]} == {"7", "3"}

      open_order!(ctx.offer_b, 1)
      a = to_order_row(ctx, ctx.h.hop_product.id)
      b = to_order_row(ctx, ctx.citra_b.id)
      assert {a["planned_need"]["total"], b["planned_need"]["total"]} == {"5", "5"}
    end
  end

  describe "the Need tab" do
    test "lines, days, draws in use order with locations, Short", ctx do
      first = plan(ctx, 3)
      # 3 more: hops 8 lb in stock; the 4th batch's boil hop has none.
      for o <- 4..5, do: plan(ctx, o)
      last = plan(ctx, 6)

      need = need_of(ctx, first.id)
      assert need["has_recipe"] and need["counted"]
      assert need["lines_short"] == 0
      hop = Enum.find(need["entries"], &(&1["section"] == "hop_brew_day"))
      assert hop["name"] == "Citra T90 Pellet"
      assert hop["amount"] == "2"
      assert hop["use_day"] == Date.to_iso8601(Date.add(Tasks.today(), 3))
      assert [%{"lot_number" => "H-A", "amount" => "2", "location" => "Warehouse"}] = hop["draws"]

      need = need_of(ctx, last.id)
      hop = Enum.find(need["entries"], &(&1["section"] == "hop_brew_day"))
      # 8 lb: 2, 2, 2 (1 from A + 1 from B), then 2 from B: covered.
      assert hop["short"] == "0"
      grist = Enum.find(need["entries"], &(&1["section"] == "grist"))
      # Grain: 165 lb, 55 a batch: the 4th is short 55.
      assert grist["short"] == "55"
      assert need["lines_short"] == 1
    end

    test "a pencilled batch: worked out, \"not counted\"; no recipe: none", ctx do
      x = plan(ctx, 3, %{"pencilled" => true})
      need = need_of(ctx, x.id)
      assert need["counted"] == false
      assert need["reason"] == "pencilled"
      assert Enum.all?(need["entries"], &(&1["reason"] == "pencilled"))
      assert to_order_row(ctx, ctx.c.product.id)["planned_need"] == nil

      none =
        plan!(ctx.brand, ctx.template, Date.add(Tasks.today(), 4), %{"recipe_version_id" => ""})

      assert %{"has_recipe" => false, "entries" => []} = need_of(ctx, none.id)
    end

    test "permissions: the brewhouse device reads; a Taproom person and device don't", ctx do
      b = plan(ctx, 3)
      path = "/api/production/batches/#{b.id}/need"

      assert {200, %{"data" => %{"batch_id" => id}}} =
               req(call_device(ctx.brew_token, :get, path))

      assert id == b.id
      assert {403, _} = req(call_device(ctx.tap_token, :get, path))
      assert {403, _} = read(ctx.p["bartender1"], path)
      assert {404, _} = read(ctx.p["brewer1"], "/api/production/batches/999999/need")
      # Read-only: no write route.
      assert {404, _} = req(call(ctx.p["brewer1"], :post, path))
    end
  end
end
