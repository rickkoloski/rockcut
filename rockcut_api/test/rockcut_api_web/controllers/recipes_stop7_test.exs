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
    # Gap 27: the sandbox hands out the same ids again; no removal carries over.
    :ets.delete_all_objects(RockcutApi.Recipes.RemovedLines)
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

  # Gaps 24, 27: a hop line and a grain line of `id` whose products went inactive.
  defp inactive_lines(id) do
    grain = line(id, "grist")
    hop = line(id, "hop_brew_day")
    Repo.update_all(from(p in Product, where: p.id == ^grain.product_id), set: [active: false])

    Repo.update_all(
      from(p in Product, where: p.ingredient_id == ^hop.ingredient_id and p.form == ^hop.form),
      set: [active: false]
    )

    {grain, hop}
  end

  defp grain_body(grain),
    do: %{"section" => "grist", "product_id" => grain.product_id, "amount_text" => "12"}

  defp hop_body(hop),
    do: %{
      "section" => "hop_brew_day",
      "ingredient_id" => hop.ingredient_id,
      "form" => hop.form,
      "amount_text" => "0.5",
      "use" => hop.use,
      "minutes" => "60"
    }

  defp add(user, id, body), do: write(user, :post, "/api/recipe_versions/#{id}/lines", id, body)

  defp remove(user, id, line_id),
    do: write(user, :delete, "/api/recipe_versions/#{id}/lines/#{line_id}", id)

  @no_hop "No active hop product has that variety and form"
  @no_product "That product isn't active"

  describe "gap 24 (Stop 7b): Undo restores a removed line whose product is inactive" do
    test "restore_of the line just removed puts back a grain or hop line whose product went inactive; a plain add is still refused",
         c do
      user = c.p["brewer1"]
      id = c.a.draft.id
      {grain, hop} = inactive_lines(id)
      {200, _} = remove(user, id, grain.id)
      {200, _} = remove(user, id, hop.id)

      {422, body} = add(user, id, grain_body(grain))
      assert first_error(body) == @no_product
      {422, body} = add(user, id, hop_body(hop))
      assert first_error(body) == @no_hop

      for {body, removed} <- [{grain_body(grain), grain}, {hop_body(hop), hop}] do
        {200, %{"data" => v}} = add(user, id, Map.put(body, "restore_of", removed.id))
        back = Enum.find(v["lines"], &(&1["section"] == body["section"] and &1["inactive"]))
        assert back, body["section"]
      end
    end
  end

  describe "gap 27 (Stop 7c): restore only puts back the line just removed" do
    setup c do
      {grain, hop} = inactive_lines(c.a.draft.id)
      %{user: c.p["brewer1"], id: c.a.draft.id, grain: grain, hop: hop}
    end

    test "restore: true, or restore_of a line never removed, is a plain add (refused)", c do
      {422, body} = add(c.user, c.id, Map.put(hop_body(c.hop), "restore", true))
      assert first_error(body) == @no_hop
      {422, body} = add(c.user, c.id, Map.put(hop_body(c.hop), "restore_of", c.hop.id))
      assert first_error(body) == @no_hop
    end

    test "not into another section (Boil → Dry hop), and only once", c do
      {200, _} = remove(c.user, c.id, c.hop.id)

      dry =
        hop_body(c.hop)
        |> Map.merge(%{"section" => "hop_dry", "day" => "3", "restore_of" => c.hop.id})

      {422, body} = add(c.user, c.id, Map.drop(dry, ["use", "minutes"]))
      assert first_error(body) == @no_hop

      # Once: the right restore is saved, and a second one is refused.
      body = Map.put(hop_body(c.hop), "restore_of", c.hop.id)
      assert {200, _} = add(c.user, c.id, body)
      {422, body} = add(c.user, c.id, body)
      assert first_error(body) == @no_hop
    end
  end

  describe "gap 29 (Stop 7d): a refused restore leaves the record" do
    setup c do
      {grain, hop} = inactive_lines(c.a.draft.id)
      %{user: c.p["brewer1"], id: c.a.draft.id, grain: grain, hop: hop}
    end

    test "after a wrong section, another draft, another product or a bad amount, the right restore still works",
         c do
      {200, _} = remove(c.user, c.id, c.hop.id)
      right = Map.put(hop_body(c.hop), "restore_of", c.hop.id)
      {:ok, d} = Recipes.new_draft(c.a.published.id, %{"name" => "Elsewhere"}, c.user)

      for {where, wrong} <- [
            {c.id,
             right
             |> Map.merge(%{"section" => "hop_dry", "day" => "3"})
             |> Map.drop(["use", "minutes"])},
            {d.id, right},
            {c.id, right |> Map.put("ingredient_id", c.grain.ingredient_id || 0)},
            {c.id, Map.put(right, "amount_text", "abc")}
          ] do
        assert {422, _} = add(c.user, where, wrong)
      end

      assert {200, %{"data" => v}} = add(c.user, c.id, right)
      assert Enum.any?(v["lines"], &(&1["section"] == "hop_brew_day" and &1["inactive"]))
      {422, _} = add(c.user, c.id, right)
    end

    test "not on another draft, and not as another product", c do
      {200, _} = remove(c.user, c.id, c.hop.id)
      {:ok, d} = Recipes.new_draft(c.a.published.id, %{"name" => "Other"}, c.user)
      {422, body} = add(c.user, d.id, Map.put(hop_body(c.hop), "restore_of", c.hop.id))
      assert first_error(body) == @no_hop

      # A second inactive grain, sent as the Undo of the first one's removal.
      other =
        Repo.one!(
          from(l in Line,
            where:
              l.version_id == ^c.id and l.section == "grist" and
                l.product_id != ^c.grain.product_id,
            limit: 1
          )
        )

      Repo.update_all(from(p in Product, where: p.id == ^other.product_id), set: [active: false])
      {200, _} = remove(c.user, c.id, c.grain.id)
      {422, body} = add(c.user, c.id, Map.put(grain_body(other), "restore_of", c.grain.id))
      assert first_error(body) == @no_product
    end

    test "not after the window", c do
      {200, _} = remove(c.user, c.id, c.hop.id)
      Application.put_env(:rockcut_api, RockcutApi.Recipes.RemovedLines, window_ms: -1)
      on_exit(fn -> Application.delete_env(:rockcut_api, RockcutApi.Recipes.RemovedLines) end)
      {422, body} = add(c.user, c.id, Map.put(hop_body(c.hop), "restore_of", c.hop.id))
      assert first_error(body) == @no_hop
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

  describe "gap 28 (Stop 7c): a copied recipe's base names the recipe it came from" do
    test "the copy's first draft: based_on and the Brew Log name A; its own 1.0 is latest_published",
         c do
      user = c.p["brewer1"]

      {201, %{"data" => r}} =
        req(user, :post, "/api/recipes", %{
          brand_id: c.a.brand.id,
          name: "[TEST] Copy",
          from_version_id: c.a.published.id
        })

      [d1] = r["drafts"]
      a = %{"id" => c.a.recipe.id, "name" => c.a.recipe.name}

      assert d1["based_on"] ==
               %{
                 "id" => c.a.published.id,
                 "label" => "1.0",
                 "display_label" => "1.0",
                 "recipe" => a
               }

      # A second draft of the copy, published as the copy's own 1.0.
      {:ok, d2} = Recipes.new_draft(d1["id"], %{"name" => "Second"}, user)
      {:ok, _} = Recipes.publish(d2.id, "minor", user)

      {200, %{"data" => v}} = req(user, :get, "/api/recipe_versions/#{d1["id"]}")
      assert v["based_on"]["recipe"] == a
      assert v["based_on_published"]["recipe"] == a

      assert v["latest_published"] == %{
               "id" => d2.id,
               "label" => "1.0",
               "display_label" => "1.0 · Second"
             }

      # A base in the same recipe (A's draft on A's 1.0) names no recipe.
      {200, %{"data" => av}} = req(user, :get, "/api/recipe_versions/#{c.a.draft.id}")

      assert av["based_on"] == %{
               "id" => c.a.published.id,
               "label" => "1.0",
               "display_label" => "1.0"
             }

      {200, %{"data" => %{"header" => h}}} =
        req(user, :get, "/api/recipe_versions/#{d1["id"]}/brew_log")

      assert {h["based_on"], h["based_on_recipe"], h["based_on_draft"]} ==
               {"1.0", c.a.recipe.name, false}

      {200, %{"data" => %{"header" => h}}} =
        req(user, :get, "/api/recipe_versions/#{c.a.draft.id}/brew_log")

      assert h["based_on_recipe"] == nil
    end
  end

  describe "gap 34 (Stop 9): Undo of a removed bittering hop after the mark moved" do
    test "the restore comes back without the mark when another line has it; with it when none does",
         c do
      user = c.p["brewer1"]
      {:ok, d} = Recipes.new_draft(c.b.published.id, %{"name" => "Bitter undo"}, user)
      id = d.id
      magnum = Repo.get_by!(Line, version_id: id, section: "hop_brew_day", bittering: true)

      back = fn l ->
        %{
          "restore_of" => l.id,
          "section" => l.section,
          "ingredient_id" => l.ingredient_id,
          "form" => l.form,
          "amount_text" => l.amount_text || Decimal.to_string(l.amount),
          "use" => l.use,
          "minutes" => l.minutes && to_string(l.minutes),
          "bittering" => true
        }
      end

      # None has it now: the line comes back marked.
      {200, _} = remove(user, id, magnum.id)
      {200, %{"data" => v}} = add(user, id, back.(magnum))
      [again] = for l <- v["lines"], l["bittering"], do: l
      assert again["amount"] == Decimal.to_string(magnum.amount)

      # Another Boil hop takes the mark, then the first one is put back.
      magnum = Repo.get!(Line, again["id"])
      {200, _} = remove(user, id, magnum.id)

      {200, %{"data" => v}} =
        add(user, id, %{
          "section" => "hop_brew_day",
          "ingredient_id" => magnum.ingredient_id,
          "form" => magnum.form,
          "amount_text" => "1",
          "use" => "boil",
          "minutes" => "30",
          "bittering" => true
        })

      [other] = for l <- v["lines"], l["bittering"], do: l["id"]

      assert {200, %{"data" => v}} = add(user, id, back.(magnum))
      assert for(l <- v["lines"], l["bittering"], do: l["id"]) == [other]

      restored =
        Enum.find(v["lines"], &(&1["section"] == "hop_brew_day" and &1["id"] > other))

      assert restored["amount"] == Decimal.to_string(magnum.amount)
      refute restored["bittering"]

      # A plain add still keeps the rule.
      {422, body} = add(user, id, Map.delete(back.(magnum), "restore_of"))
      assert first_error(body) == "Only one hop can be the bittering hop"

      assert Repo.aggregate(from(l in Line, where: l.version_id == ^id and l.bittering), :count) ==
               1
    end
  end
end
