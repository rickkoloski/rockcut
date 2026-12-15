defmodule RockcutApi.AuthzParity.RecipesTest do
  @moduledoc """
  D31 parity for D68 §9 (Stop 2): `Authz` `:recipes`. Any Brewery member, of
  any role, or an owner reads recipes, versions and the Brew Log and writes
  them (a new recipe, a draft write, publish; D67: rename, delete a
  version); everyone else is 403. Brand
  categories read like the Brewery settings; only Brewery managers and
  owners change their knockout. Devices: `device_route_matrix_test`.
  """
  use RockcutApiWeb.ConnCase

  import RockcutApi.PersonaFixtures

  alias RockcutApi.{Authz, Repo}
  alias RockcutApi.Recipes.Version

  setup do
    v = RockcutApi.RecipeFixtures.version!()
    %{p: personas(), v: v}
  end

  @members ~w(owner owner2 breweryMgr brewer1 floater splitRole)
  @others ~w(barMgr dualMgr bartender1 office1 sales1 noDept)

  for {who, code} <- Enum.map(@members, &{&1, 200}) ++ Enum.map(@others, &{&1, 403}) do
    test "#{who} reads recipes, a version, its Brew Log and the categories → #{code}", %{
      p: p,
      v: v
    } do
      for path <- [
            "/api/recipes",
            "/api/recipes/#{v.recipe_id}",
            "/api/recipe_versions/#{v.id}",
            "/api/recipe_versions/#{v.id}/brew_log",
            "/api/brand_categories"
          ] do
        assert status(p[unquote(who)], :get, path) == unquote(code), path
      end

      assert Authz.can?(p[unquote(who)], :read, :recipes) == (unquote(code) == 200)
    end
  end

  for {who, code} <- Enum.map(@members, &{&1, 200}) ++ Enum.map(@others, &{&1, 403}) do
    test "#{who} writes a draft and makes a recipe → #{code}", %{p: p, v: v} do
      lock = Repo.get!(Version, v.id).lock_version

      assert status(p[unquote(who)], :patch, "/api/recipe_versions/#{v.id}", %{
               notes: "parity",
               lock_version: lock
             }) == unquote(code)

      brand = Repo.preload(v, :recipe).recipe.brand_id

      assert status(p[unquote(who)], :post, "/api/recipes", %{
               brand_id: brand,
               name: "Parity #{unquote(who)}"
             }) == if(unquote(code) == 200, do: 201, else: 403)

      assert Authz.can?(p[unquote(who)], :write, :recipes) == (unquote(code) == 200)
    end
  end

  # D67 §11: rename a version and delete an unused published one, as any
  # Brewery member or an owner; everyone else 403.
  for {who, code} <- Enum.map(@members, &{&1, 200}) ++ Enum.map(@others, &{&1, 403}) do
    test "#{who} renames a version and deletes an unused published one → #{code}", %{
      p: p,
      v: v
    } do
      user = p[unquote(who)]
      recipe = Repo.preload(v, :recipe).recipe
      published = RockcutApi.RecipeFixtures.version!(recipe, %{name: "Parity spare"})

      published
      |> Ecto.Changeset.change(status: "published", major: 1, minor: 0, name: nil)
      |> Repo.update!()

      assert status(user, :put, "/api/recipe_versions/#{v.id}/name", %{name: "Parity"}) ==
               unquote(code)

      assert status(user, :delete, "/api/recipe_versions/#{published.id}/published") ==
               if(unquote(code) == 200, do: 204, else: 403)
    end
  end

  for {who, code} <-
        [{"owner", 200}, {"owner2", 200}, {"breweryMgr", 200}] ++
          Enum.map(~w(brewer1 floater barMgr bartender1 noDept), &{&1, 403}) do
    test "#{who} changes a category's knockout → #{code}", %{p: p} do
      ale = Repo.get_by!(RockcutApi.Brewing.BrandCategory, name: "Ale")

      assert status(p[unquote(who)], :patch, "/api/brand_categories/#{ale.id}", %{
               knockout_temp_f: 67
             }) == unquote(code)
    end
  end
end
