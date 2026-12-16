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

  describe "4989: the batch form's numbers say their range, never \"is invalid\"" do
    test "not a number, or out of range: the range", c do
      {:ok, brand} = RockcutApi.Brewing.create_brand(%{"name" => "[TEST-TEMP] D66 4989"})

      {201, %{"data" => b}} =
        req(c.brewer, :post, "/api/batches", %{"brand_id" => brand.id, "status" => "planned"})

      for {field, value, message} <- [
            {"actual_og", "abc", "must be a specific gravity between 0.950 and 1.200"},
            {"actual_og", 1.5, "must be a specific gravity between 0.950 and 1.200"},
            {"actual_abv", "x", "must be between 0 and 100"},
            {"actual_volume", "x", "must be between 0 and 10,000"},
            {"ferm_temp", "warm", "must be between 25 and 110"},
            {"rating", 2.5, "must be a whole number from 1 to 5"},
            {"rating", 0, "must be a whole number from 1 to 5"}
          ] do
        assert {422, %{"errors" => %{^field => [^message]}}} =
                 req(c.brewer, :put, "/api/batches/#{b["id"]}", %{field => value}),
               "#{field} #{inspect(value)}"
      end

      assert {200, %{"data" => %{"rating" => 4}}} =
               req(c.brewer, :put, "/api/batches/#{b["id"]}", %{"rating" => 4})
    end
  end
end
