defmodule RockcutApiWeb.D67FixesApiTest do
  @moduledoc """
  D67 Stop 5 at the API: the fix buttons' routes and §11's rights.

    * `POST/DELETE /api/production/batches/:id/substitutions`: a Brewery
      member, and the brewhouse device with a staff code (L13); without one
      422; Undo takes it back.
    * `GET /api/ingredient_reorder/target`: any Brewery member; never the
      device (403); the single open order or none (L8).
    * `PUT /api/ingredient_products/:id/substitutes`: owners and Brewery
      managers; a brewer 403; the device 403. The product page shows the
      list (the device too) and `can_edit_substitutes`.
    * `GET /api/production/batches/:id/cover_day`: people and the device.
    * The schedule read carries the flags with `fix` (the device sees them).
  """
  use RockcutApiWeb.ConnCase, async: false

  import RockcutApi.PersonaFixtures
  import RockcutApi.ProductionFixtures

  alias RockcutApi.{
    AccountsFixtures,
    IngredientFixtures,
    RecipeFixtures,
    Recipes,
    Repo,
    StaffCodes,
    Tasks
  }

  alias RockcutApi.Ingredients.{Orders, Substitutes}
  alias RockcutApi.Production.BatchSubstitution

  setup do
    p = personas(~w(owner breweryMgr brewer1 bartender1))
    {:ok, _} = StaffCodes.set(p["brewer1"], "1111", p["breweryMgr"])

    device = AccountsFixtures.device_fixture(%{home: "brewery", name: "Brewhouse"})
    token = AccountsFixtures.device_token_fixture(device, "Brewhouse Tab")

    c = IngredientFixtures.grain_catalog!()
    IngredientFixtures.stocked_lot!(c.product, ~D[2026-01-05], "500", "G-1")
    pils = Repo.insert!(%RockcutApi.Brewing.Ingredient{name: "Pilsner", category_id: c.base.id})
    barke = IngredientFixtures.product!(pils, c.rahr, [extract_fgdb: "81"], "Barke")
    IngredientFixtures.stocked_lot!(barke, ~D[2026-01-05], "1000", "B-1")

    brand = brand!("[TEST] Fix brand")
    recipe = RecipeFixtures.recipe!(brand)
    v = RecipeFixtures.version!(recipe)

    RecipeFixtures.line!(v, %{
      section: "grist",
      product_id: c.product.id,
      amount: 300,
      unit: "lb",
      use: "mash"
    })

    {:ok, v} = Recipes.publish(v.id, "minor", p["owner"])
    grist = Repo.get_by!(RockcutApi.Recipes.Line, version_id: v.id, section: "grist")

    batch =
      plan!(brand, ale_template!(), Date.add(Tasks.today(), 20), %{
        "recipe_version_id" => v.id,
        "turns" => "2",
        "volume_bbl" => "14"
      })

    %{p: p, token: token, c: c, barke: barke, grist: grist, batch: batch}
  end

  defp grain_flag(body, batch_id) do
    Enum.find(
      body["data"]["flags"],
      &(&1["kind"] == "ingredient_short" and batch_id in &1["batch_ids"])
    )
  end

  test "the schedule's flags carry `fix`; the device sees them", ctx do
    for read <- [
          fn -> call(ctx.p["brewer1"], :get, "/api/production/schedule") end,
          fn -> call_device(ctx.token, :get, "/api/production/schedule") end
        ] do
      f = read.() |> json_response(200) |> grain_flag(ctx.batch.id)
      assert f["message"] =~ "Rahr 2-Row short 100 lb on"
      assert %{"type" => "short", "short" => "100", "product_id" => pid} = f["fix"]
      assert pid == ctx.c.product.id
    end
  end

  describe "substitutions" do
    setup ctx do
      {:ok, _} =
        Substitutes.put(RockcutApi.Ingredients.Products.get!(ctx.c.product.id), [ctx.barke.id])

      :ok
    end

    test "a brewer uses one, Undo takes it back; Remove", ctx do
      path = "/api/production/batches/#{ctx.batch.id}/substitutions"
      body = %{line_id: ctx.grist.id, product_id: ctx.barke.id}

      %{"undo_token" => token} = call(ctx.p["brewer1"], :post, path, body) |> json_response(201)
      assert [_] = Repo.all(BatchSubstitution)

      assert call(ctx.p["brewer1"], :get, "/api/production/schedule")
             |> json_response(200)
             |> grain_flag(ctx.batch.id) == nil

      need =
        call(ctx.p["brewer1"], :get, "/api/production/batches/#{ctx.batch.id}/need")
        |> json_response(200)

      assert [%{"substitute_for" => "Rahr 2-Row", "name" => name}] = need["data"]["entries"]
      assert name =~ "Barke"

      call(ctx.p["brewer1"], :post, "/api/production/undo/#{token}") |> json_response(200)
      assert Repo.all(BatchSubstitution) == []

      call(ctx.p["brewer1"], :post, path, body) |> json_response(201)
      call(ctx.p["brewer1"], :delete, "#{path}/#{ctx.grist.id}") |> json_response(200)
      assert Repo.all(BatchSubstitution) == []

      assert %{"errors" => %{"base" => [_]}} =
               call(ctx.p["brewer1"], :delete, "#{path}/#{ctx.grist.id}") |> json_response(422)
    end

    test "the device with a staff code (L13); without one 422; a bartender 403", ctx do
      path = "/api/production/batches/#{ctx.batch.id}/substitutions"
      body = %{line_id: ctx.grist.id, product_id: ctx.barke.id}

      assert %{"error" => "staff_code_required"} =
               call_device(ctx.token, :post, path, body) |> json_response(422)

      assert %{"recorded_as" => _} =
               call_device(ctx.token, :post, path, Map.put(body, :staff_code, "1111"))
               |> json_response(201)

      assert [%{batch_id: id}] = Repo.all(BatchSubstitution)
      assert id == ctx.batch.id

      assert call(ctx.p["bartender1"], :post, path, body) |> response(403)
    end
  end

  describe "Add to an order (L8)" do
    defp target(conn_fun, ctx, qty \\ "100"),
      do:
        conn_fun.(
          :get,
          "/api/ingredient_reorder/target?product_id=#{ctx.c.product.id}&quantity=#{qty}"
        )

    test "whole packs; the single open order, else none; never the device", ctx do
      brewer = &call(ctx.p["brewer1"], &1, &2)

      assert %{
               "data" => %{
                 "packs" => 2,
                 "order_id" => nil,
                 "offer_id" => offer_id,
                 "open_orders" => 0
               }
             } =
               target(brewer, ctx) |> json_response(200)

      assert offer_id == ctx.c.offer.id

      IngredientFixtures.price!(ctx.c.offer, "42.5")
      assert %{"data" => %{"price" => "42.5"}} = target(brewer, ctx) |> json_response(200)

      order = fn ->
        {:ok, id} =
          Orders.create(
            %{
              "supplier_party_id" => ctx.c.bsg.id,
              "ordered_on" => "2026-12-01",
              "lines" => [
                %{"offer_id" => ctx.c.offer.id, "packs_ordered" => 1, "price_per_pack" => "40"}
              ]
            },
            ctx.p["owner"]
          )

        id
      end

      first = order.()
      first_id = if is_map(first), do: first.id, else: first
      assert %{"data" => %{"order_id" => ^first_id}} = target(brewer, ctx) |> json_response(200)

      order.()

      assert %{"data" => %{"order_id" => nil, "open_orders" => 2}} =
               target(brewer, ctx) |> json_response(200)

      assert target(&call_device(ctx.token, &1, &2), ctx) |> response(403)
      assert target(brewer, ctx, "0") |> response(422)
    end
  end

  describe "a product's substitutes (§6.3)" do
    test "managers and owners change it; brewers and the device see it", ctx do
      path = "/api/ingredient_products/#{ctx.c.product.id}/substitutes"

      assert call(ctx.p["brewer1"], :put, path, %{ids: [ctx.barke.id]}) |> response(403)
      assert call_device(ctx.token, :put, path, %{ids: [ctx.barke.id]}) |> response(403)

      assert %{"data" => %{"substitutes" => [%{"id" => id}], "can_edit_substitutes" => true}} =
               call(ctx.p["breweryMgr"], :put, path, %{ids: [ctx.barke.id]}) |> json_response(200)

      assert id == ctx.barke.id

      show = "/api/ingredient_products/#{ctx.c.product.id}"

      assert %{"data" => %{"substitutes" => [_], "can_edit_substitutes" => false}} =
               call(ctx.p["brewer1"], :get, show) |> json_response(200)

      assert %{"data" => %{"substitutes" => [_], "can_edit_substitutes" => false}} =
               call_device(ctx.token, :get, show) |> json_response(200)

      assert %{"errors" => %{"base" => [_]}} =
               call(ctx.p["owner"], :put, path, %{ids: [ctx.c.product.id]}) |> json_response(422)
    end
  end

  test "cover_day: people and the device", ctx do
    path = "/api/production/batches/#{ctx.batch.id}/cover_day?item=p#{ctx.c.product.id}"
    assert %{"data" => %{"day" => nil}} = call(ctx.p["brewer1"], :get, path) |> json_response(200)
    assert %{"data" => %{"day" => nil}} = call_device(ctx.token, :get, path) |> json_response(200)
  end
end
