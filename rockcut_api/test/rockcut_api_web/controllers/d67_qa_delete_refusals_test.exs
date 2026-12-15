defmodule RockcutApiWeb.D67QaDeleteRefusalsTest do
  @moduledoc """
  D67 QA fix (lead, 2026-12-11): every delete that a recipe line, a recipe
  salt, a brew turn or a batch substitution can stand in the way of answers
  a 422 sentence, never the foreign key's ConstraintError (a 500). Products
  and ingredients name the recipes ("Used in recipe Enos Pils 1.0: remove it
  from the recipe first"); lots, versions and drafts keep their sentences.
  Stock locations have no delete (deactivate only).
  """
  use RockcutApiWeb.ConnCase, async: false

  import RockcutApi.PersonaFixtures

  alias RockcutApi.{IngredientFixtures, RecipeFixtures, Recipes, Repo}
  alias RockcutApi.Brewing.{BrewTurn, Ingredient}
  alias RockcutApi.Recipes.{Line, Salt}

  setup do
    p = personas(~w(owner))
    c = IngredientFixtures.grain_catalog!()
    %{owner: p["owner"], c: c}
  end

  defp req(user, verb, path, params \\ %{}) do
    conn = call(user, verb, path, params)
    {conn.status, if(conn.resp_body in ["", nil], do: nil, else: Jason.decode!(conn.resp_body))}
  end

  defp base({422, %{"errors" => %{"base" => [s]}}}), do: s
  defp base(other), do: flunk("expected a 422 sentence, got #{inspect(other)}")

  defp recipe_with(name, line_attrs, user) do
    r =
      RecipeFixtures.recipe!(RecipeFixtures.brand!(%{name: "[TEST] #{name} brand"}), %{name: name})

    v = RecipeFixtures.version!(r)
    if line_attrs, do: RecipeFixtures.line!(v, line_attrs)
    {:ok, v} = Recipes.publish(v.id, "minor", user)
    {r, v}
  end

  test "a product on recipe lines: a 422 naming the recipes; once off them, it goes", ctx do
    product =
      IngredientFixtures.product!(ctx.c.two_row, ctx.c.rahr, [extract_fgdb: "81"], "Delete me")

    line = %{section: "grist", product_id: product.id, amount: 10, unit: "lb", use: "mash"}
    {_r, v} = recipe_with("[TEST] Enos Pils", line, ctx.owner)

    assert base(req(ctx.owner, :delete, "/api/ingredient_products/#{product.id}")) ==
             "Used in recipe [TEST] Enos Pils 1.0: remove it from the recipe first"

    # A retired recipe and a draft count too; several: plural, Oxford comma.
    {r2, _} = recipe_with("[TEST] Altruism", line, ctx.owner)
    {:ok, _} = Recipes.update_recipe(r2, %{"status" => "retired"})
    draft = RecipeFixtures.version!(RecipeFixtures.recipe!(nil, %{name: "[TEST] Crusher"}))
    RecipeFixtures.line!(draft, line)

    assert base(req(ctx.owner, :delete, "/api/ingredient_products/#{product.id}")) ==
             "Used in recipes [TEST] Altruism 1.0, [TEST] Crusher Draft 1, and [TEST] Enos Pils 1.0: remove it from the recipes first"

    Repo.delete_all(Line)
    assert {204, _} = req(ctx.owner, :delete, "/api/ingredient_products/#{product.id}")
    assert v.id > 0
  end

  test "a hop variety on a recipe line and a salt on a recipe: a 422 naming the recipe, and delete_blocked says it",
       ctx do
    h = IngredientFixtures.hop_catalog!(ctx.c)
    hop = Repo.insert!(%Ingredient{name: "[TEST] Lonely hop", category_id: h.citra.category_id})

    recipe_with(
      "[TEST] Hop Pale",
      %{
        section: "hop_brew_day",
        ingredient_id: hop.id,
        form: "T90 Pellet",
        amount: 1,
        unit: "lb",
        use: "boil",
        minutes: 60
      },
      ctx.owner
    )

    sentence = "Used in recipe [TEST] Hop Pale 1.0: remove it from the recipe first"
    assert base(req(ctx.owner, :delete, "/api/ingredients/#{hop.id}")) == sentence

    assert {200, %{"data" => %{"delete_blocked" => ^sentence}}} =
             req(ctx.owner, :get, "/api/ingredients/#{hop.id}")

    d = IngredientFixtures.d65_catalog!()
    salt = Repo.insert!(%Ingredient{name: "[TEST] Lonely salt", category_id: d.salts.id})
    {_r, v} = recipe_with("[TEST] Salty", nil, ctx.owner)
    Repo.insert!(%Salt{version_id: v.id, ingredient_id: salt.id, mash_oz: Decimal.new(1)})

    assert base(req(ctx.owner, :delete, "/api/ingredients/#{salt.id}")) ==
             "Used in recipe [TEST] Salty 1.0: remove it from the recipe first"
  end

  test "a lot a recipe line prefers keeps its sentence (no 500)", ctx do
    lot = IngredientFixtures.stocked_lot!(ctx.c.product, ~D[2026-01-05], "55", "DEL-1")

    recipe_with(
      "[TEST] Lot pref",
      %{
        section: "grist",
        product_id: ctx.c.product.id,
        preferred_lot_id: lot.id,
        amount: 1,
        unit: "lb",
        use: "mash"
      },
      ctx.owner
    )

    assert base(req(ctx.owner, :delete, "/api/ingredient_lots/#{lot.id}")) ==
             "A recipe prefers this lot, so it can't be deleted"
  end

  test "a draft an old brew turn names: Discard is a 422, not a 500", ctx do
    r = RecipeFixtures.recipe!(nil, %{name: "[TEST] Turned"})
    {:ok, _} = Recipes.publish(RecipeFixtures.version!(r).id, "minor", ctx.owner)
    draft = RecipeFixtures.version!(r)

    batch =
      Repo.insert!(%RockcutApi.Brewing.Batch{
        brand_id: r.brand_id,
        batch_number: "4401",
        status: "fermenting"
      })

    Repo.insert!(%BrewTurn{batch_id: batch.id, turn_number: 1, recipe_version_id: draft.id})

    assert base(
             req(ctx.owner, :delete, "/api/recipe_versions/#{draft.id}", %{
               lock_version: Repo.reload!(draft).lock_version
             })
           ) == "Used by #4401: change their recipe to discard it"
  end
end
