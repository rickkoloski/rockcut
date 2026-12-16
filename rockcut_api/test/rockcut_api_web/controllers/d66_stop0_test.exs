defmodule RockcutApiWeb.D66Stop0Test do
  @moduledoc "D66 Stop 0 carry-ins on the API."
  use RockcutApiWeb.ConnCase, async: false

  import RockcutApi.PersonaFixtures
  import RockcutApi.IngredientFixtures, except: [product!: 2]

  setup do
    p = personas(~w(owner brewer1 breweryMgr))
    c = Map.merge(grain_catalog!(), yeast_catalog!())
    Map.merge(c, %{brewer: p["brewer1"], mgr: p["breweryMgr"]})
  end

  defp req(user, verb, path, params) do
    conn = call(user, verb, path, params)
    {conn.status, if(conn.resp_body == "", do: nil, else: Jason.decode!(conn.resp_body))}
  end

  describe "6303: a yeast product naming an ingredient that doesn't exist" do
    setup c do
      {201, %{"data" => p}} =
        req(c.brewer, :post, "/api/ingredient_products", %{
          "ingredient_id" => c.chico.id,
          "manufacturer_party_id" => c.fermentis.id,
          "name" => "US-05",
          "form" => "Dry",
          "unit" => "each"
        })

      %{product: p}
    end

    test "Add: the 422 says the ingredient doesn't exist", c do
      assert {422, %{"errors" => %{"ingredient_id" => ["does not exist"]} = errors}} =
               req(c.brewer, :post, "/api/ingredient_products", %{
                 "ingredient_id" => 99_999_999,
                 "manufacturer_party_id" => c.fermentis.id,
                 "name" => "X",
                 "form" => "Dry",
                 "unit" => "each"
               })

      refute Map.has_key?(errors, "form")
    end

    test "Edit: the same, and the product is unchanged", c do
      assert {422, %{"errors" => %{"ingredient_id" => ["does not exist"]}}} =
               req(c.mgr, :put, "/api/ingredient_products/#{c.product["id"]}", %{
                 "ingredient_id" => "99999999",
                 "lock_version" => c.product["lock_version"]
               })

      assert RockcutApi.Repo.get!(RockcutApi.Ingredients.Product, c.product["id"]).ingredient_id ==
               c.chico.id
    end

    test "an ingredient that exists still saves", c do
      assert {200, %{"data" => %{"name" => "US-05"}}} =
               req(c.mgr, :put, "/api/ingredient_products/#{c.product["id"]}", %{
                 "ingredient_id" => c.chico.id,
                 "lock_version" => c.product["lock_version"]
               })
    end
  end
end
