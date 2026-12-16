defmodule RockcutApiWeb.D66BatchRecipeApiTest do
  @moduledoc """
  D66 Stop 1 at the API: `/api/production/batches/:id/recipe` and the
  people-only writes under `/api/batches/:id/recipe` and
  `/api/batches/:id/turns/:n/recipe`: the body (the version the editor
  reads, the batch's labels, turns and pick options), each write answering
  the body, a stale write 409 with the current body, the batch dialog's
  replace question (422 `replace_own_recipe`, then `replace_copy: true`),
  missing parents 422. Made-up `[TEST]` data.
  """
  use RockcutApiWeb.ConnCase, async: false

  import RockcutApi.PersonaFixtures
  import RockcutApi.ProductionFixtures

  alias RockcutApi.{IngredientFixtures, RecipeFixtures, Recipes, Repo}
  alias RockcutApi.Brewing.Batch
  alias RockcutApi.Recipes.Line

  setup do
    p = personas(~w(owner brewer1))
    c = IngredientFixtures.grain_catalog!()
    h = IngredientFixtures.hop_catalog!(c)
    brand = brand!("[TEST] API copy")
    recipe = RecipeFixtures.recipe!(brand, %{name: "[TEST] API A"})
    v = RecipeFixtures.version!(recipe)

    RecipeFixtures.line!(v, %{
      section: "grist",
      product_id: c.product.id,
      amount: 55,
      amount_text: "55",
      unit: "lb",
      use: "mash"
    })

    RecipeFixtures.line!(v, %{
      section: "hop_brew_day",
      ingredient_id: h.citra.id,
      form: "T90 Pellet",
      amount: 2,
      amount_text: "2",
      unit: "lb",
      use: "boil",
      minutes: 60
    })

    {:ok, v} = Recipes.publish(v.id, "minor", p["owner"])
    b_recipe = RecipeFixtures.recipe!(brand, %{name: "[TEST] API B"})
    bv = RecipeFixtures.version!(b_recipe)

    RecipeFixtures.line!(bv, %{
      section: "grist",
      product_id: c.product.id,
      amount: 60,
      unit: "lb",
      use: "mash"
    })

    {:ok, bv} = Recipes.publish(bv.id, "minor", p["owner"])
    template = ale_template!()

    batch =
      plan!(brand, template, Date.add(RockcutApi.Tasks.today(), 3), %{
        "recipe_version_id" => v.id,
        "turns" => "2",
        "volume_bbl" => "14"
      })

    %{p: p, c: c, h: h, v: v, bv: bv, batch: batch}
  end

  defp json(conn), do: {conn.status, Jason.decode!(conn.resp_body)}
  defp lock(batch), do: Repo.get!(Batch, batch.id).lock_version

  defp line_id(v, section),
    do: Repo.get_by!(Line, version_id: v.id, section: section).id

  test "the body before a copy: the version's lines, no own recipe, the turns and options", ctx do
    {200, body} =
      json(call(ctx.p["brewer1"], :get, "/api/production/batches/#{ctx.batch.id}/recipe"))

    assert body["copied"] == false
    assert body["batch"]["own_recipe"] == false
    assert body["batch"]["recipe_label"] == "[TEST] API A 1.0"
    assert body["batch"]["lock_version"] == lock(ctx.batch)
    assert length(body["data"]["lines"]) == 2
    assert Enum.all?(body["data"]["lines"], &is_nil(&1["batch_line_id"]))
    assert Enum.map(body["turns"], & &1["number"]) == [1, 2]
    assert Enum.all?(body["turns"], &(&1["status"] == "not_started" and &1["own_pick"] == false))
    [first | _] = body["turn_options"]
    assert first["own_brand"]

    assert Enum.map(body["turn_options"], & &1["name"]) |> Enum.sort() == [
             "[TEST] API A",
             "[TEST] API B"
           ]

    {200, summary} =
      json(
        call(
          ctx.p["brewer1"],
          :get,
          "/api/production/batches/#{ctx.batch.id}/recipe?view=summary"
        )
      )

    assert summary["data"] == nil
  end

  test "a line change copies, answers the copy; a stale write is 409 with the current body",
       ctx do
    hop = line_id(ctx.v, "hop_brew_day")
    stale = lock(ctx.batch)

    {200, body} =
      json(
        call(ctx.p["brewer1"], :patch, "/api/batches/#{ctx.batch.id}/recipe/lines/#{hop}", %{
          of: "version",
          amount_text: "2.5",
          lock_version: stale
        })
      )

    assert body["copied"] == true
    assert body["batch"]["own_recipe_label"] == "Own recipe · from [TEST] API A 1.0"
    assert body["data"]["lock_version"] == lock(ctx.batch)
    h = Enum.find(body["data"]["lines"], &(&1["section"] == "hop_brew_day"))
    assert h["amount"] == "2.5"
    assert h["planned_amount"] == "2"
    assert h["source_line_id"] == hop
    assert h["batch_line_id"] == h["id"]

    {409, conflict} =
      json(
        call(ctx.p["brewer1"], :patch, "/api/batches/#{ctx.batch.id}/recipe/lines/#{h["id"]}", %{
          amount_text: "3",
          lock_version: stale
        })
      )

    assert conflict["errors"]["base"] == [RockcutApi.Production.Batches.stale_message()]
    assert Enum.find(conflict["data"]["lines"], &(&1["id"] == h["id"]))["amount"] == "2.5"

    # Skip, then the ✕ on a line from the recipe skips (kept); a split; the salts; the order.
    {200, skipped} =
      json(
        call(ctx.p["brewer1"], :delete, "/api/batches/#{ctx.batch.id}/recipe/lines/#{h["id"]}", %{
          lock_version: lock(ctx.batch)
        })
      )

    sk = Enum.find(skipped["data"]["lines"], &(&1["id"] == h["id"]))
    assert sk["skipped"] == true
    assert sk["amount"] == "2.5"

    grain = Enum.find(skipped["data"]["lines"], &(&1["section"] == "grist"))

    {200, split} =
      json(
        call(
          ctx.p["brewer1"],
          :post,
          "/api/batches/#{ctx.batch.id}/recipe/lines/#{grain["id"]}/split",
          %{
            amount_text: "5",
            lock_version: lock(ctx.batch)
          }
        )
      )

    grist = Enum.filter(split["data"]["lines"], &(&1["section"] == "grist"))
    assert Enum.map(grist, & &1["amount"]) == ["50", "5"]

    {200, ordered} =
      json(
        call(ctx.p["brewer1"], :put, "/api/batches/#{ctx.batch.id}/recipe/lines/order", %{
          section: "grist",
          ids: grist |> Enum.map(& &1["id"]) |> Enum.reverse(),
          lock_version: lock(ctx.batch)
        })
      )

    assert ordered["data"]["lines"]
           |> Enum.filter(&(&1["section"] == "grist"))
           |> Enum.map(& &1["amount"]) ==
             ["5", "50"]
  end

  test "a missing product is 422 on that field; an unknown line 404", ctx do
    grain = line_id(ctx.v, "grist")

    {422, body} =
      json(
        call(ctx.p["brewer1"], :patch, "/api/batches/#{ctx.batch.id}/recipe/lines/#{grain}", %{
          of: "version",
          product_id: 12_345,
          lock_version: lock(ctx.batch)
        })
      )

    assert body["errors"]["product_id"] == ["does not exist"]

    assert call(ctx.p["brewer1"], :patch, "/api/batches/#{ctx.batch.id}/recipe/lines/12345", %{
             amount_text: "3",
             lock_version: lock(ctx.batch)
           }).status == 404
  end

  test "the batch dialog asks before replacing the batch's own recipe", ctx do
    grain = line_id(ctx.v, "grist")

    {200, _} =
      json(
        call(ctx.p["brewer1"], :patch, "/api/batches/#{ctx.batch.id}/recipe/lines/#{grain}", %{
          of: "version",
          amount_text: "50",
          lock_version: lock(ctx.batch)
        })
      )

    {422, refused} =
      json(
        call(ctx.p["brewer1"], :patch, "/api/production/batches/#{ctx.batch.id}", %{
          recipe_version_id: ctx.bv.id,
          lock_version: lock(ctx.batch)
        })
      )

    assert refused["code"] == "replace_own_recipe"
    assert refused["message"] == "Replace this batch's own recipe? Its changes are lost."

    assert call(ctx.p["brewer1"], :patch, "/api/production/batches/#{ctx.batch.id}", %{
             recipe_version_id: ctx.bv.id,
             replace_copy: true,
             lock_version: lock(ctx.batch)
           }).status == 200

    assert Repo.get!(Batch, ctx.batch.id).recipe_version_id == ctx.bv.id
  end

  test "the old Edit Batch (PATCH /api/batches/:id) asks the same question", ctx do
    grain = line_id(ctx.v, "grist")

    assert call(ctx.p["brewer1"], :patch, "/api/batches/#{ctx.batch.id}/recipe/lines/#{grain}", %{
             of: "version",
             amount_text: "50",
             lock_version: lock(ctx.batch)
           }).status == 200

    {422, refused} =
      json(
        call(ctx.p["brewer1"], :patch, "/api/batches/#{ctx.batch.id}", %{
          recipe_version_id: ctx.bv.id,
          notes: "[TEST] kept only with the recipe",
          lock_version: lock(ctx.batch)
        })
      )

    assert refused["code"] == "replace_own_recipe"
    # One transaction: the notes didn't save either.
    assert Repo.get!(Batch, ctx.batch.id).notes != "[TEST] kept only with the recipe"

    assert call(ctx.p["brewer1"], :patch, "/api/batches/#{ctx.batch.id}", %{
             recipe_version_id: ctx.bv.id,
             notes: "[TEST] kept only with the recipe",
             replace_copy: true,
             lock_version: lock(ctx.batch)
           }).status == 200

    b = Repo.get!(Batch, ctx.batch.id)
    assert {b.recipe_version_id, b.notes} == {ctx.bv.id, "[TEST] kept only with the recipe"}
    refute RockcutApi.Production.BatchCopy.copied?(ctx.batch.id, ctx.v.id)
  end

  test "a turn's recipe pick answers the turns; Mixed recipes", ctx do
    {200, body} =
      json(
        call(ctx.p["brewer1"], :put, "/api/batches/#{ctx.batch.id}/turns/2/recipe", %{
          recipe_version_id: ctx.bv.id,
          lock_version: lock(ctx.batch)
        })
      )

    assert body["batch"]["mixed"] == true
    assert Enum.map(body["turns"], & &1["label"]) == ["[TEST] API A 1.0", "[TEST] API B 1.0"]

    for n <- ~w(9 x 1.5 0 -1 99999999999999999999) do
      assert call(ctx.p["brewer1"], :put, "/api/batches/#{ctx.batch.id}/turns/#{n}/recipe", %{
               recipe_version_id: ctx.bv.id
             }).status == 404
    end
  end

  test "Make a draft answers the new draft as a version", ctx do
    {201, body} =
      json(call(ctx.p["brewer1"], :post, "/api/batches/#{ctx.batch.id}/recipe/draft", %{turn: 2}))

    assert body["data"]["status"] == "draft"
    assert body["data"]["recipe"]["name"] == "[TEST] API A"
    assert length(body["data"]["lines"]) == 2
  end
end
