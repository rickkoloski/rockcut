defmodule RockcutApi.AuthzParity.FermentationTest do
  @moduledoc """
  D31 parity for D69 §11 (Stops 1 and 2): `Authz` `:fermentation`. Any
  Brewery member, of any role, or an owner reads a batch's fermentation
  lines and its Fermentation screen, and checks, corrects, un-checks and
  removes them; Stop 3: adds, changes and removes readings, sets FG and
  adds an addition; Stop 4: Add to pitch (its form, add, change, remove,
  link) and + Plug dump; D73: records the actual ABV and changes the
  listed one; everyone else is 403. The brewhouse
  device does each, the writes with a staff code (422 without one); a
  Taproom tablet is 403 (`device_route_matrix_test`).
  """
  use RockcutApiWeb.ConnCase, async: false

  import RockcutApi.PersonaFixtures
  import RockcutApi.ProductionFixtures

  alias RockcutApi.{AccountsFixtures, Authz, IngredientFixtures, RecipeFixtures, Recipes}

  @actions [
    :read,
    :check,
    :correct,
    :uncheck,
    :remove,
    :reading,
    :set_fg,
    :record_abv,
    :list_abv,
    :add_line,
    :pitch,
    :yeast_step
  ]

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

      # D73 Stop 5: its Undo (the same).
      assert status(user, :post, base <> "/lines/dry_hop:7:x/put_back", %{}) ==
               if(unquote(ok), do: 422, else: 403)

      # A member reaches the batch's own rule (not brewed yet: 422).
      assert status(user, :post, base <> "/checks", %{lines: [%{key: "x"}]}) ==
               if(unquote(ok), do: 422, else: 403)

      assert status(user, :patch, "/api/production/fermentation_checks/999999", %{}) ==
               if(unquote(ok), do: 404, else: 403)

      assert status(user, :delete, "/api/production/fermentation_checks/999999", %{}) ==
               if(unquote(ok), do: 404, else: 403)

      # D69 Stop 3: readings, Set FG and + Add addition (not brewed yet: 422).
      assert status(user, :get, base <> "/readings") == if(unquote(ok), do: 200, else: 403)

      assert status(user, :post, base <> "/readings", %{temp_f: "68"}) ==
               if(unquote(ok), do: 422, else: 403)

      assert status(user, :patch, "/api/production/fermentation_readings/999999", %{}) ==
               if(unquote(ok), do: 404, else: 403)

      assert status(user, :delete, "/api/production/fermentation_readings/999999", %{}) ==
               if(unquote(ok), do: 404, else: 403)

      assert status(user, :post, base <> "/fg", %{gravity: "2.5", gravity_unit: "plato"}) ==
               if(unquote(ok), do: 422, else: 403)

      assert status(user, :post, base <> "/added_lines", %{day: 3}) ==
               if(unquote(ok), do: 422, else: 403)

      # D73: the actual and listed ABV (not brewed yet: 422).
      for path <- ["/recorded_abv", "/listed_abv"],
          do:
            assert(
              status(user, :put, base <> path, %{abv: "4.2"}) ==
                if(unquote(ok), do: 422, else: 403)
            )

      # D69 Stop 4: the Yeast stage (not brewed yet: 422; no such pitch: 404).
      assert status(user, :get, base <> "/pitch_form") == if(unquote(ok), do: 200, else: 403)

      assert status(user, :post, base <> "/pitches", %{source: "none", lb: "4"}) ==
               if(unquote(ok), do: 422, else: 403)

      assert status(user, :post, base <> "/plug_dumps", %{}) ==
               if(unquote(ok), do: 422, else: 403)

      for {verb, path} <- [
            {:patch, "/api/production/fermentation_pitches/999999"},
            {:delete, "/api/production/fermentation_pitches/999999"},
            {:post, "/api/production/fermentation_pitches/999999/link"}
          ],
          do: assert(status(user, verb, path, %{}) == if(unquote(ok), do: 404, else: 403))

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

    assert call_device(token, :get, base <> "/readings").status == 200
    assert call_device(tap_token, :get, base <> "/readings").status == 403
    assert call_device(token, :get, base <> "/pitch_form").status == 200
    assert call_device(tap_token, :get, base <> "/pitch_form").status == 403

    for {verb, path, body} <- [
          {:post, base <> "/readings", %{temp_f: "68"}},
          {:post, base <> "/fg", %{gravity: "2.5", gravity_unit: "plato"}},
          {:put, base <> "/recorded_abv", %{abv: "4.2"}},
          {:put, base <> "/listed_abv", %{abv: "5"}},
          {:post, base <> "/added_lines", %{day: 3}},
          {:post, base <> "/lines/dry_hop:7:x/put_back", %{}},
          {:post, base <> "/pitches", %{source: "none"}},
          {:post, base <> "/plug_dumps", %{}},
          {:patch, "/api/production/fermentation_pitches/1", %{}},
          {:delete, "/api/production/fermentation_pitches/1", %{}},
          {:post, "/api/production/fermentation_pitches/1/link", %{}},
          {:patch, "/api/production/fermentation_readings/1", %{}},
          {:delete, "/api/production/fermentation_readings/1", %{}}
        ] do
      conn = call_device(token, verb, path, body)
      assert conn.status == 422 and conn.resp_body =~ "staff_code_required"
      assert call_device(tap_token, verb, path, body).status == 403
    end

    for action <- @actions do
      assert Authz.can?(brewhouse, action, :fermentation)
      refute Authz.can?(taproom, action, :fermentation)
    end
  end
end
