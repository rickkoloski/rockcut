defmodule RockcutApi.AuthzParity.LocationsTest do
  @moduledoc """
  D31 parity for D67 §11 (Stop 3): the Locations list and Ready to use. Any
  Brewery member or owner reads both (`Authz` `:ingredients` `:read` and
  `:brewery_settings` `:read`); owners and Brewery managers change them
  (`:brewery_settings` `:manage`); Move is any Brewery member's
  (`:ingredients` `:write`); everyone else is 403. Devices:
  `device_route_matrix_test`.
  """
  use RockcutApiWeb.ConnCase

  import RockcutApi.PersonaFixtures
  import RockcutApi.IngredientFixtures

  alias RockcutApi.Authz
  alias RockcutApi.Ingredients.Locations

  setup do
    %{p: personas()}
  end

  @members ~w(owner owner2 breweryMgr brewer1 floater splitRole)
  @others ~w(barMgr dualMgr bartender1 office1 sales1 noDept)
  @managers ~w(owner owner2 breweryMgr)

  for {who, code} <- Enum.map(@members, &{&1, 200}) ++ Enum.map(@others, &{&1, 403}) do
    test "#{who} reads the Locations list and Ready to use → #{code}", %{p: p} do
      user = p[unquote(who)]
      assert status(user, :get, "/api/stock_locations") == unquote(code)
      assert status(user, :get, "/api/location_readiness") == unquote(code)
      assert Authz.can?(user, :read, :ingredients) == (unquote(code) == 200)
      assert Authz.can?(user, :read, :brewery_settings) == (unquote(code) == 200)
    end
  end

  for who <- @members ++ @others do
    test "#{who} adds, renames, reorders and changes Ready to use only as an owner or Brewery manager",
         %{p: p} do
      user = p[unquote(who)]
      manager? = unquote(who) in @managers
      assert Authz.can?(user, :manage, :brewery_settings) == manager?

      created = call(user, :post, "/api/stock_locations", %{name: "Parity #{unquote(who)}"})
      assert created.status == if(manager?, do: 201, else: 403)

      id =
        if manager?,
          do: Jason.decode!(created.resp_body)["data"]["id"],
          else: hd(Locations.list()).id

      assert status(user, :patch, "/api/stock_locations/#{id}", %{
               name: "Parity #{unquote(who)} 2"
             }) ==
               if(manager?, do: 200, else: 403)

      assert status(user, :put, "/api/stock_locations/order", %{
               ids: Enum.map(Locations.list(), & &1.id)
             }) == if(manager?, do: 200, else: 403)

      assert status(user, :put, "/api/location_readiness", %{
               types: [%{key: "hops", lead_days: 2, available: []}]
             }) == if(manager?, do: 200, else: 403)
    end
  end

  for {who, code} <- Enum.map(@members, &{&1, 201}) ++ Enum.map(@others, &{&1, 403}) do
    test "#{who} moves stock between locations → #{code}", %{p: p} do
      c = grain_catalog!()
      lot = stocked_lot!(c.product, ~D[2026-01-05], "110")
      [from, to] = Enum.map(Locations.active(), & &1.id)

      assert status(p[unquote(who)], :post, "/api/ingredient_lots/#{lot.id}/move", %{
               from_location_id: from,
               to_location_id: to,
               quantity: "10",
               occurred_on: Date.to_iso8601(RockcutApi.Tasks.today())
             }) == unquote(code)
    end
  end
end
