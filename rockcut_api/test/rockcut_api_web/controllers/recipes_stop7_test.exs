defmodule RockcutApiWeb.RecipesStop7Test do
  @moduledoc """
  D68 Stop 7: the API side of the local QA's gaps
  (`docs/current_work/stepwise_results/d68_local_qa_report.md`): 3 (an
  empty amount), 10 (discard keeps the base of drafts copied from it), 15
  (the Brew Log names a draft base and its published base), 17 (a retired
  recipe is read only), 18 (a line whose product went inactive), 19 (upper
  limits) and 20 (no silent rounding to 0). Recipes A and B are built by
  `Recipes.Samples.build!/3` under "[TEST]", as in `RecipesApiTest`.
  """
  use RockcutApiWeb.ConnCase, async: false

  import Ecto.Query
  import RockcutApi.PersonaFixtures
  import RockcutApi.IngredientFixtures

  alias RockcutApi.Repo
  alias RockcutApi.Ingredients.Product
  alias RockcutApi.Recipes
  alias RockcutApi.Recipes.{Amount, Line, Salt, Samples, Version}

  setup do
    p = personas(~w(owner breweryMgr brewer1))
    c = grain_catalog!()
    hop_catalog!(c)
    d65_catalog!()
    yeast_catalog!()
    maker = party!("[TEST] Maker", ~w(manufacturer))
    a = Samples.build!(:a, p["breweryMgr"], tag: "[TEST]", maker: maker)
    b = Samples.build!(:b, p["breweryMgr"], tag: "[TEST]", maker: maker)
    %{p: p, a: a, b: b}
  end

  defp req(user, verb, path, body \\ %{}) do
    conn = call(user, verb, path, body)
    {conn.status, if(conn.resp_body in ["", nil], do: nil, else: Jason.decode!(conn.resp_body))}
  end

  defp lock(id), do: Repo.get!(Version, id).lock_version

  defp write(user, verb, path, id, body \\ %{}),
    do: req(user, verb, path, Map.put(body, "lock_version", lock(id)))

  defp line(version_id, section),
    do:
      Repo.one!(
        from(l in Line,
          where: l.version_id == ^version_id and l.section == ^section,
          order_by: l.position,
          limit: 1
        )
      )

  defp first_error(%{"errors" => errors}),
    do: errors |> Map.values() |> List.flatten() |> List.first()

  describe "gap 3: an empty amount" do
    test "clearing a grain's amount is refused with a sentence; nothing changes", c do
      id = c.a.draft.id
      grain = line(id, "grist")

      {422, body} =
        write(c.p["brewer1"], :patch, "/api/recipe_versions/#{id}/lines/#{grain.id}", id, %{
          "amount_text" => ""
        })

      assert first_error(body) == "Enter an amount. To remove the line, use ✕."
      assert Decimal.eq?(Repo.get!(Line, grain.id).amount, grain.amount)
    end

    test "an auto process aid's cleared amount goes back to auto", c do
      {:ok, d} = Recipes.new_draft(c.b.published.id, %{"name" => "Aid check"}, c.p["brewer1"])
      aid = line(d.id, "process_aid")
      path = "/api/recipe_versions/#{d.id}/lines/#{aid.id}"
      {200, _} = write(c.p["brewer1"], :patch, path, d.id, %{"amount_text" => "2"})
      refute Repo.get!(Line, aid.id).auto
      {200, _} = write(c.p["brewer1"], :patch, path, d.id, %{"amount_text" => ""})
      assert Repo.get!(Line, aid.id).auto
    end

    test "a new line may start with no amount", c do
      id = c.a.draft.id
      grain = line(id, "grist")

      assert {200, _} =
               write(c.p["brewer1"], :post, "/api/recipe_versions/#{id}/lines", id, %{
                 "section" => "grist",
                 "product_id" => grain.product_id
               })
    end
  end

  describe "gaps 19, 20: limits and rounding" do
    test "the parser: 10,000 lb a line (or its unit's same), and nothing non-zero stored as 0" do
      assert Amount.parse("10000", "lb") == {:ok, Decimal.new("10000")}
      assert Amount.parse("10000.01", "lb") == {:error, "Use at most 10,000 lb on one line."}
      assert Amount.parse("100 x 101", "lb") == {:error, "Use at most 10,000 lb on one line."}
      assert Amount.parse("160001", "oz") == {:error, "Use at most 160,000 oz on one line."}
      assert Amount.parse("4537 kg", "lb") == {:error, "Use at most 10,000 lb on one line."}
      assert Amount.parse("10001", "each") == {:error, "Use at most 10,000 each on one line."}
      assert Amount.parse("0.00001", "lb") == {:error, "The smallest amount is 0.0001 lb."}
      assert Amount.parse("0", "lb") == {:ok, Decimal.new("0")}
      # A conversion or expression may round to 4 decimals.
      assert Amount.parse("100 g", "lb") == {:ok, Decimal.new("0.2205")}
      assert Amount.parse("0.00005", "lb") == {:ok, Decimal.new("0.0001")}
    end

    test "through the API: over the limit and below the smallest are refused; nothing saved", c do
      id = c.a.draft.id
      grain = line(id, "grist")
      path = "/api/recipe_versions/#{id}/lines/#{grain.id}"

      for {text, sentence} <- [
            {"999999999", "Use at most 10,000 lb on one line."},
            {"100000 x 100000", "Use at most 10,000 lb on one line."},
            {"0.00001", "The smallest amount is 0.0001 lb."}
          ] do
        {422, body} = write(c.p["brewer1"], :patch, path, id, %{"amount_text" => text})
        assert first_error(body) == sentence, text
      end

      assert Decimal.eq?(Repo.get!(Line, grain.id).amount, grain.amount)
    end

    test "salts: at most 160 oz (10 lb) in one place, with a sentence", c do
      id = c.a.draft.id
      [salt | _] = Repo.all(from(s in Salt, where: s.version_id == ^id))

      {422, body} =
        write(c.p["brewer1"], :put, "/api/recipe_versions/#{id}/salts", id, %{
          "salts" => [%{"ingredient_id" => salt.ingredient_id, "mash_oz" => "160.001"}]
        })

      assert first_error(body) == "Use at most 160 oz (10 lb) of a salt in one place."

      assert {200, _} =
               write(c.p["brewer1"], :put, "/api/recipe_versions/#{id}/salts", id, %{
                 "salts" => [%{"ingredient_id" => salt.ingredient_id, "mash_oz" => "160"}]
               })
    end
  end

  describe "gap 10: discard keeps the base of drafts copied from it" do
    test "a child's based_on moves to the discarded draft's base; based_on_published stays", c do
      user = c.p["brewer1"]
      {:ok, da} = Recipes.new_draft(c.a.published.id, %{"name" => "D-a"}, user)
      {:ok, db} = Recipes.new_draft(da.id, %{"name" => "D-b"}, user)
      {:ok, dc} = Recipes.new_draft(db.id, %{"name" => "D-c"}, user)

      {204, nil} = write(user, :delete, "/api/recipe_versions/#{da.id}", da.id)

      assert Repo.get!(Version, db.id).based_on_version_id == c.a.published.id
      {200, %{"data" => v}} = req(user, :get, "/api/recipe_versions/#{db.id}")
      assert v["based_on"]["label"] == "1.0"
      assert v["based_on_published"]["label"] == "1.0"

      # Discarding a middle draft: its child moves up to the middle's base.
      {204, nil} = write(user, :delete, "/api/recipe_versions/#{db.id}", db.id)
      {200, %{"data" => v}} = req(user, :get, "/api/recipe_versions/#{dc.id}")
      assert v["based_on"]["label"] == "1.0"
      assert v["based_on_published"]["label"] == "1.0"
    end
  end

  describe "gap 15: the Brew Log names a draft base and its published base" do
    test "a draft copied from a draft: based_on_draft, based_on_published", c do
      user = c.p["brewer1"]
      {:ok, child} = Recipes.new_draft(c.a.draft.id, %{"name" => "Child"}, user)

      {200, %{"data" => %{"header" => h}}} =
        req(user, :get, "/api/recipe_versions/#{child.id}/brew_log")

      assert {h["based_on"], h["based_on_draft"], h["based_on_published"]} ==
               {"Draft 1", true, "1.0"}

      {200, %{"data" => %{"header" => h}}} =
        req(user, :get, "/api/recipe_versions/#{c.a.draft.id}/brew_log")

      assert {h["based_on"], h["based_on_draft"], h["based_on_published"]} == {"1.0", false, nil}
    end
  end

  describe "gap 17: a retired recipe is read only" do
    test "draft writes, New draft and Publish are refused with a sentence; reads and the Brew Log work; put back, it works again",
         c do
      user = c.p["brewer1"]
      id = c.a.draft.id
      grain = line(id, "grist")
      recipe = c.a.recipe
      {200, _} = req(user, :patch, "/api/recipes/#{recipe.id}", %{"status" => "retired"})
      sentence = "This recipe is retired. Put it back in use to change it."

      for {verb, path, body} <- [
            {:patch, "/api/recipe_versions/#{id}", %{"notes" => "x"}},
            {:patch, "/api/recipe_versions/#{id}/lines/#{grain.id}", %{"amount_text" => "1"}},
            {:put, "/api/recipe_versions/#{id}/salts", %{"salts" => []}},
            {:post, "/api/recipe_versions/#{id}/publish", %{"kind" => "minor"}},
            {:delete, "/api/recipe_versions/#{id}", %{}}
          ] do
        assert {422, body} = write(user, verb, path, id, body), "#{verb} #{path}"
        assert first_error(body) == sentence
      end

      {422, body} = req(user, :post, "/api/recipe_versions/#{c.a.published.id}/drafts", %{})
      assert first_error(body) == sentence

      assert {200, _} = req(user, :get, "/api/recipe_versions/#{id}")
      assert {200, _} = req(user, :get, "/api/recipe_versions/#{c.a.published.id}/brew_log")

      {200, _} = req(user, :patch, "/api/recipes/#{recipe.id}", %{"status" => "in_use"})
      assert {200, _} = write(user, :patch, "/api/recipe_versions/#{id}", id, %{"notes" => "x"})
    end
  end

  describe "gap 18: a line whose product went inactive" do
    test "its amount can be edited and it can be removed; it's marked inactive; choosing an inactive one is refused",
         c do
      user = c.p["brewer1"]
      id = c.a.draft.id
      grain = line(id, "grist")
      hop = line(id, "hop_brew_day")
      Repo.update_all(from(p in Product, where: p.id == ^grain.product_id), set: [active: false])

      Repo.update_all(
        from(p in Product, where: p.ingredient_id == ^hop.ingredient_id and p.form == ^hop.form),
        set: [active: false]
      )

      {200, %{"data" => v}} = req(user, :get, "/api/recipe_versions/#{id}")
      by_id = Map.new(v["lines"], &{&1["id"], &1})
      assert by_id[grain.id]["inactive"]
      assert by_id[hop.id]["inactive"]

      assert {200, _} =
               write(user, :patch, "/api/recipe_versions/#{id}/lines/#{grain.id}", id, %{
                 "amount_text" => "45"
               })

      assert {200, _} =
               write(user, :patch, "/api/recipe_versions/#{id}/lines/#{hop.id}", id, %{
                 "amount_text" => "0.5",
                 "minutes" => "30"
               })

      # Chosen or changed to: refused.
      {422, body} =
        write(user, :post, "/api/recipe_versions/#{id}/lines", id, %{
          "section" => "grist",
          "product_id" => grain.product_id
        })

      assert first_error(body) == "That product isn't active"

      other = line(id, "grist") |> then(&Repo.get!(Line, &1.id))
      assert other.id == grain.id

      assert {200, _} =
               write(user, :delete, "/api/recipe_versions/#{id}/lines/#{hop.id}", id)
    end
  end

  describe "gap 24 (Stop 7b): Undo restores a removed line whose product is inactive" do
    test "restore: true puts back a grain or hop line whose product went inactive; a plain add is still refused",
         c do
      user = c.p["brewer1"]
      id = c.a.draft.id
      grain = line(id, "grist")
      hop = line(id, "hop_brew_day")
      Repo.update_all(from(p in Product, where: p.id == ^grain.product_id), set: [active: false])

      Repo.update_all(
        from(p in Product, where: p.ingredient_id == ^hop.ingredient_id and p.form == ^hop.form),
        set: [active: false]
      )

      grain_body = %{
        "section" => "grist",
        "product_id" => grain.product_id,
        "amount_text" => "12"
      }

      hop_body = %{
        "section" => "hop_brew_day",
        "ingredient_id" => hop.ingredient_id,
        "form" => hop.form,
        "amount_text" => "0.5",
        "use" => hop.use,
        "minutes" => "60"
      }

      {200, _} = write(user, :delete, "/api/recipe_versions/#{id}/lines/#{grain.id}", id)
      {200, _} = write(user, :delete, "/api/recipe_versions/#{id}/lines/#{hop.id}", id)

      {422, body} = write(user, :post, "/api/recipe_versions/#{id}/lines", id, grain_body)
      assert first_error(body) == "That product isn't active"
      {422, body} = write(user, :post, "/api/recipe_versions/#{id}/lines", id, hop_body)
      assert first_error(body) == "No active hop product has that variety and form"

      for body <- [grain_body, hop_body] do
        {200, %{"data" => v}} =
          write(
            user,
            :post,
            "/api/recipe_versions/#{id}/lines",
            id,
            Map.put(body, "restore", true)
          )

        back = Enum.find(v["lines"], &(&1["section"] == body["section"] and &1["inactive"]))
        assert back, body["section"]
      end

      # A restore still has to be a product of the section, or a hop + form
      # some product has.
      {422, _} =
        write(user, :post, "/api/recipe_versions/#{id}/lines", id, %{
          "section" => "hop_brew_day",
          "ingredient_id" => hop.ingredient_id,
          "form" => "no such form",
          "restore" => true
        })
    end
  end

  describe "gap 25 (Stop 7b): a retired recipe can't be renamed" do
    test "the rename is refused with the retired sentence; put back and renamed at once works",
         c do
      user = c.p["brewer1"]
      recipe = c.a.recipe
      path = "/api/recipes/#{recipe.id}"
      {200, _} = req(user, :patch, path, %{"status" => "retired"})

      {422, body} = req(user, :patch, path, %{"name" => "[TEST] Renamed"})
      assert first_error(body) == "This recipe is retired. Put it back in use to change it."
      assert Repo.get!(RockcutApi.Recipes.Recipe, recipe.id).name == recipe.name

      assert {200, %{"data" => %{"name" => "[TEST] Renamed", "status" => "in_use"}}} =
               req(user, :patch, path, %{"name" => "[TEST] Renamed", "status" => "in_use"})
    end
  end
end
