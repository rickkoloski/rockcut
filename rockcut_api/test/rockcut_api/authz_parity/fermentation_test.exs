defmodule RockcutApi.AuthzParity.FermentationTest do
  @moduledoc """
  D31 parity for D69 §11 (Stops 1 and 2): `Authz` `:fermentation`. Any
  Brewery member, of any role, or an owner reads a batch's fermentation
  lines and its Fermentation screen, and checks, corrects, un-checks and
  removes them; everyone else is 403. The brewhouse
  device does each, the writes with a staff code (422 without one); a
  Taproom tablet is 403 (`device_route_matrix_test`).
  """
  use RockcutApiWeb.ConnCase, async: false

  import RockcutApi.PersonaFixtures
  import RockcutApi.ProductionFixtures

  alias RockcutApi.{AccountsFixtures, Authz, IngredientFixtures, RecipeFixtures, Recipes}

  @actions [:read, :check, :correct, :uncheck, :remove]

  setup do
    p = personas()
    c = IngredientFixtures.grain_catalog!()
    brand = brand!("[TEST] Parity ferm")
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
        "turns" => "1",
        "volume_bbl" => "7"
      })

    %{p: p, batch: batch}
  end

  @members ~w(owner owner2 breweryMgr brewer1 floater splitRole)
  @others ~w(barMgr dualMgr bartender1 office1 sales1 noDept)

  for {who, ok} <- Enum.map(@members, &{&1, true}) ++ Enum.map(@others, &{&1, false}) do
    test "#{who} reads and writes a batch's fermentation lines → #{if ok, do: "yes", else: 403}",
         %{p: p, batch: batch} do
      user = p[unquote(who)]
      base = "/api/production/batches/#{batch.id}/fermentation"
      assert status(user, :get, base <> "/lines") == if(unquote(ok), do: 200, else: 403)
      # D69 Stop 2: the screen, and Remove from this batch (not brewed yet: 422).
      assert status(user, :get, base) == if(unquote(ok), do: 200, else: 403)

      assert status(user, :delete, base <> "/lines/dry_hop:7:x", %{}) ==
               if(unquote(ok), do: 422, else: 403)

      # A member reaches the batch's own rule (not brewed yet: 422).
      assert status(user, :post, base <> "/checks", %{lines: [%{key: "x"}]}) ==
               if(unquote(ok), do: 422, else: 403)

      assert status(user, :patch, "/api/production/fermentation_checks/999999", %{}) ==
               if(unquote(ok), do: 404, else: 403)

      assert status(user, :delete, "/api/production/fermentation_checks/999999", %{}) ==
               if(unquote(ok), do: 404, else: 403)

      for action <- @actions,
          do: assert(Authz.can?(user, action, :fermentation) == unquote(ok))
    end
  end

  test "the brewhouse device reads, and writes with a code; a Taproom tablet doesn't",
       %{batch: batch} do
    brewhouse = AccountsFixtures.device_fixture(%{home: "brewery", name: "Brewhouse"})
    token = AccountsFixtures.device_token_fixture(brewhouse, "Brewhouse Tab")
    {taproom, tap_token} = taproom_device()
    base = "/api/production/batches/#{batch.id}/fermentation"

    assert call_device(token, :get, base <> "/lines").status == 200
    assert call_device(tap_token, :get, base <> "/lines").status == 403
    assert call_device(token, :get, base).status == 200
    assert call_device(tap_token, :get, base).status == 403

    conn = call_device(token, :delete, base <> "/lines/dry_hop:7:x", %{})
    assert conn.status == 422 and conn.resp_body =~ "staff_code_required"

    conn = call_device(token, :post, base <> "/checks", %{lines: [%{key: "x"}]})
    assert conn.status == 422 and conn.resp_body =~ "staff_code_required"

    for action <- @actions do
      assert Authz.can?(brewhouse, action, :fermentation)
      refute Authz.can?(taproom, action, :fermentation)
    end
  end
end
