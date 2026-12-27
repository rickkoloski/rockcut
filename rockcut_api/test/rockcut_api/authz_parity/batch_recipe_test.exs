defmodule RockcutApi.AuthzParity.BatchRecipeTest do
  @moduledoc """
  D31 parity for D66 §11 (Stop 1): `Authz` `:batch_recipe`. Any Brewery
  member, of any role, or an owner reads a batch's own recipe, changes its
  lines, picks a turn's recipe and makes a draft from it; everyone else is
  403. The brewhouse device reads it and changes nothing (the writes are
  people-only routes); another device gets the `:brewery` plug's 403
  (`device_route_matrix_test`).
  """
  use RockcutApiWeb.ConnCase, async: false

  import RockcutApi.PersonaFixtures
  import RockcutApi.ProductionFixtures

  alias RockcutApi.{AccountsFixtures, Authz, IngredientFixtures, RecipeFixtures, Recipes, Repo}
  alias RockcutApi.Recipes.Line

  setup do
    p = personas()
    c = IngredientFixtures.grain_catalog!()
    brand = brand!("[TEST] Parity copy")
    recipe = RecipeFixtures.recipe!(brand)
    v = RecipeFixtures.version!(recipe)

    RecipeFixtures.line!(v, %{
      section: "grist",
      product_id: c.product.id,
      amount: 55,
      unit: "lb",
      use: "mash"
    })

    {:ok, v} = Recipes.publish(v.id, "minor", p["owner"])

    batch =
      plan!(brand, ale_template!(), Date.add(RockcutApi.Tasks.today(), 3), %{
        "recipe_version_id" => v.id,
        "turns" => "2",
        "volume_bbl" => "14"
      })

    line = Repo.get_by!(Line, version_id: v.id)
    %{p: p, batch: batch, v: v, vline: line}
  end

  @members ~w(owner owner2 breweryMgr brewer1 floater splitRole)
  @others ~w(barMgr dualMgr bartender1 office1 sales1 noDept)

  defp lock(batch), do: Repo.get!(RockcutApi.Brewing.Batch, batch.id).lock_version

  for {who, code} <- Enum.map(@members, &{&1, 200}) ++ Enum.map(@others, &{&1, 403}) do
    test "#{who} reads a batch's recipe, changes a line, picks a turn's recipe, makes a draft → #{code}",
         %{p: p, batch: batch, v: v, vline: line} do
      user = p[unquote(who)]
      assert status(user, :get, "/api/production/batches/#{batch.id}/recipe") == unquote(code)

      assert status(user, :patch, "/api/batches/#{batch.id}/recipe/lines/#{line.id}", %{
               of: "version",
               amount_text: "50",
               lock_version: lock(batch)
             }) == unquote(code)

      assert status(user, :put, "/api/batches/#{batch.id}/turns/2/recipe", %{
               recipe_version_id: v.id,
               lock_version: lock(batch)
             }) == unquote(code)

      assert status(user, :post, "/api/batches/#{batch.id}/recipe/draft", %{turn: 1}) ==
               if(unquote(code) == 200, do: 201, else: 403)

      for action <- [:read, :write, :pick_turn_recipe, :make_draft],
          do: assert(Authz.can?(user, action, :batch_recipe) == (unquote(code) == 200))
    end
  end

  test "the brewhouse device reads it; a Taproom tablet doesn't", %{batch: batch} do
    brewhouse = AccountsFixtures.device_fixture(%{home: "brewery", name: "Brewhouse"})
    token = AccountsFixtures.device_token_fixture(brewhouse, "Brewhouse Tab")
    {taproom, tap_token} = taproom_device()

    assert call_device(token, :get, "/api/production/batches/#{batch.id}/recipe").status == 200

    assert call_device(tap_token, :get, "/api/production/batches/#{batch.id}/recipe").status ==
             403

    assert Authz.can?(brewhouse, :read, :batch_recipe)
    refute Authz.can?(taproom, :read, :batch_recipe)

    for action <- [:write, :pick_turn_recipe, :make_draft],
        do: refute(Authz.can?(brewhouse, action, :batch_recipe))
  end
end
