defmodule RockcutApi.AuthzParity.BatchPageTest do
  @moduledoc """
  D31 parity for D66 §11 (Stop 5): `Authz` `:batch_page`. Any Brewery
  member, of any role, or an owner reads a batch page in one read, a batch
  turn's Brew Log, and adds a note to the batch's log; everyone else is 403.
  The brewhouse device does each, the note with a staff code; another
  device gets the `:brewery` plug's 403 (`device_route_matrix_test`).
  """
  use RockcutApiWeb.ConnCase, async: false

  import RockcutApi.PersonaFixtures
  import RockcutApi.ProductionFixtures

  alias RockcutApi.{AccountsFixtures, Authz, IngredientFixtures, RecipeFixtures, Recipes}

  setup do
    p = personas()
    c = IngredientFixtures.grain_catalog!()
    brand = brand!("[TEST] Parity page")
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
      plan!(brand, ale_template!(), RockcutApi.Tasks.today(), %{
        "recipe_version_id" => v.id,
        "turns" => "2",
        "volume_bbl" => "14"
      })

    %{p: p, batch: batch}
  end

  @members ~w(owner owner2 breweryMgr brewer1 floater splitRole)
  @others ~w(barMgr dualMgr bartender1 office1 sales1 noDept)

  for {who, code} <- Enum.map(@members, &{&1, 200}) ++ Enum.map(@others, &{&1, 403}) do
    test "#{who} reads a batch page and a turn's Brew Log, adds a log note → #{code}",
         %{p: p, batch: batch} do
      user = p[unquote(who)]
      assert status(user, :get, "/api/production/batches/#{batch.id}/page") == unquote(code)
      assert status(user, :get, "/api/brew_log?batch_id=#{batch.id}&turn=1") == unquote(code)

      assert status(user, :post, "/api/production/batches/#{batch.id}/log_entries", %{
               notes: "[TEST-TEMP] parity"
             }) == if(unquote(code) == 200, do: 201, else: 403)

      for action <- [:read, :add_note],
          do: assert(Authz.can?(user, action, :batch_page) == (unquote(code) == 200))
    end
  end

  test "the brewhouse device reads it and adds a note with a code; a Taproom tablet doesn't",
       %{batch: batch} do
    brewhouse = AccountsFixtures.device_fixture(%{home: "brewery", name: "Brewhouse"})
    token = AccountsFixtures.device_token_fixture(brewhouse, "Brewhouse Tab")
    {taproom, tap_token} = taproom_device()

    assert call_device(token, :get, "/api/production/batches/#{batch.id}/page").status == 200
    assert call_device(token, :get, "/api/brew_log?batch_id=#{batch.id}&turn=1").status == 200
    assert call_device(tap_token, :get, "/api/production/batches/#{batch.id}/page").status == 403

    assert Authz.can?(brewhouse, :read, :batch_page)
    assert Authz.can?(brewhouse, :add_note, :batch_page)
    refute Authz.can?(taproom, :read, :batch_page)
    refute Authz.can?(taproom, :add_note, :batch_page)
  end
end
