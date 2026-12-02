defmodule RockcutApiWeb.FormulaControllerTest do
  use RockcutApiWeb.ConnCase

  # ── Auth helpers ───────────────────────────────────────────────────

  defp auth_conn(conn) do
    # Owner bypasses the Brewery module gate that now guards the formula routes.
    user = RockcutApi.AccountsFixtures.owner_fixture()
    token = RockcutApi.AccountsFixtures.session_token_fixture(user)
    put_req_header(conn, "authorization", "Bearer #{token}")
  end

  # ── Test data helpers ──────────────────────────────────────────────

  # D68: a recipe version with stock behind it (`RecipeFixtures.stocked_version!/0`).
  defp create_test_data(_context) do
    %{version: version, hops: hops} = RockcutApi.RecipeFixtures.stocked_version!()
    %{ingredient: hops.citra, version: version}
  end

  # ── GET /api/formulas/catalog ──────────────────────────────────────

  describe "GET /api/formulas/catalog" do
    test "returns 401 without auth token", %{conn: conn} do
      conn = get(conn, ~p"/api/formulas/catalog")
      assert json_response(conn, 401)
    end

    test "returns 200 with list of functions", %{conn: conn} do
      conn =
        conn
        |> auth_conn()
        |> get(~p"/api/formulas/catalog")

      assert %{"functions" => functions} = json_response(conn, 200)
      assert is_list(functions)
      assert length(functions) == 3
    end

    test "each function has name, description, params, and returns", %{conn: conn} do
      conn =
        conn
        |> auth_conn()
        |> get(~p"/api/formulas/catalog")

      %{"functions" => functions} = json_response(conn, 200)

      for func <- functions do
        assert Map.has_key?(func, "name")
        assert Map.has_key?(func, "description")
        assert Map.has_key?(func, "params")
        assert Map.has_key?(func, "returns")
        assert is_binary(func["name"])
        assert is_binary(func["description"])
        assert is_list(func["params"])
        assert is_binary(func["returns"])
      end
    end

    test "includes inventory_on_hand, est_ibu, and est_og", %{conn: conn} do
      conn =
        conn
        |> auth_conn()
        |> get(~p"/api/formulas/catalog")

      %{"functions" => functions} = json_response(conn, 200)
      names = Enum.map(functions, & &1["name"])

      assert "inventory_on_hand" in names
      assert "est_ibu" in names
      assert "est_og" in names
    end

    test "does not expose handler or limits in the response", %{conn: conn} do
      conn =
        conn
        |> auth_conn()
        |> get(~p"/api/formulas/catalog")

      %{"functions" => functions} = json_response(conn, 200)

      for func <- functions do
        refute Map.has_key?(func, "handler")
        refute Map.has_key?(func, "limits")
      end
    end
  end

  # ── POST /api/formulas/execute ─────────────────────────────────────

  describe "POST /api/formulas/execute" do
    setup :create_test_data

    test "returns 401 without auth token", %{conn: conn, ingredient: ingredient} do
      conn =
        post(conn, ~p"/api/formulas/execute", %{
          "calls" => [
            %{"function" => "inventory_on_hand", "args" => %{"ingredient_id" => ingredient.id}}
          ]
        })

      assert json_response(conn, 401)
    end

    test "executes a single valid call and returns result", %{conn: conn, ingredient: ingredient} do
      conn =
        conn
        |> auth_conn()
        |> post(~p"/api/formulas/execute", %{
          "calls" => [
            %{"function" => "inventory_on_hand", "args" => %{"ingredient_id" => ingredient.id}}
          ]
        })

      assert %{"results" => [result]} = json_response(conn, 200)
      assert result["status"] == "ok"
      assert Map.has_key?(result, "value")
      assert Map.has_key?(result, "duration_ms")
      assert is_integer(result["duration_ms"])
    end

    test "executes batch of valid calls", %{conn: conn, ingredient: ingredient, version: version} do
      conn =
        conn
        |> auth_conn()
        |> post(~p"/api/formulas/execute", %{
          "calls" => [
            %{"function" => "inventory_on_hand", "args" => %{"ingredient_id" => ingredient.id}},
            %{"function" => "est_ibu", "args" => %{"recipe_version_id" => version.id}},
            %{"function" => "est_og", "args" => %{"recipe_version_id" => version.id}}
          ]
        })

      assert %{"results" => results} = json_response(conn, 200)
      assert length(results) == 3

      for result <- results do
        assert result["status"] == "ok"
        assert Map.has_key?(result, "value")
        assert Map.has_key?(result, "duration_ms")
      end
    end

    test "handles unknown function without failing the batch", %{conn: conn, version: version} do
      conn =
        conn
        |> auth_conn()
        |> post(~p"/api/formulas/execute", %{
          "calls" => [
            %{"function" => "nonexistent_func", "args" => %{}},
            %{"function" => "est_ibu", "args" => %{"recipe_version_id" => version.id}}
          ]
        })

      assert %{"results" => [error_result, ok_result]} = json_response(conn, 200)

      # First call should be an error
      assert error_result["status"] == "error"
      assert error_result["error"] == "not_found"
      assert is_binary(error_result["message"])

      # Second call should succeed despite the first failing
      assert ok_result["status"] == "ok"
      assert Map.has_key?(ok_result, "value")
    end

    test "results are positionally matched to calls", %{
      conn: conn,
      ingredient: ingredient,
      version: version
    } do
      conn =
        conn
        |> auth_conn()
        |> post(~p"/api/formulas/execute", %{
          "calls" => [
            %{"function" => "est_og", "args" => %{"recipe_version_id" => version.id}},
            %{"function" => "inventory_on_hand", "args" => %{"ingredient_id" => ingredient.id}}
          ]
        })

      assert %{"results" => [og_result, inv_result]} = json_response(conn, 200)

      # D68: OG in °P
      assert og_result["status"] == "ok"
      og_value = og_result["value"]
      assert og_value == Float.round(RockcutApi.Recipes.calc(version).gravity.og, 2)

      # Inventory should be a number
      assert inv_result["status"] == "ok"
    end

    # D68 Stop 0: a deleted (or never-made) recipe was a raised Ecto error
    # (`Ecto.NoResultsError` and its stack trace) in the call's message.
    # Stop 1: by recipe version, "Recipe version not found".
    test "a deleted or missing recipe version is that call's not_found with a sentence; the batch is still 200",
         %{conn: conn, ingredient: ingredient, version: version} do
      gone = RockcutApi.RecipeFixtures.version!(nil, %{})
      RockcutApi.Repo.delete!(gone)

      conn =
        conn
        |> auth_conn()
        |> post(~p"/api/formulas/execute", %{
          "calls" => [
            %{"function" => "est_og", "args" => %{"recipe_version_id" => gone.id}},
            %{"function" => "est_ibu", "args" => %{"recipe_version_id" => gone.id}},
            %{"function" => "est_og", "args" => %{"recipe_version_id" => 999_999_999}},
            %{"function" => "est_ibu", "args" => %{"recipe_version_id" => version.id}},
            %{"function" => "inventory_on_hand", "args" => %{"ingredient_id" => ingredient.id}}
          ]
        })

      assert %{"results" => [og, ibu, missing, ok, inv]} = json_response(conn, 200)

      for r <- [og, ibu, missing] do
        assert r == %{
                 "status" => "error",
                 "error" => "not_found",
                 "message" => "Recipe version not found"
               }
      end

      assert ok["value"] == Float.round(RockcutApi.Recipes.calc(version).ibu.default, 1)
      assert inv["status"] == "ok"
    end

    test "returns empty results for empty calls array", %{conn: conn} do
      conn =
        conn
        |> auth_conn()
        |> post(~p"/api/formulas/execute", %{"calls" => []})

      assert %{"results" => []} = json_response(conn, 200)
    end
  end
end
