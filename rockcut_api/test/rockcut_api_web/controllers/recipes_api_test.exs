defmodule RockcutApiWeb.RecipesApiTest do
  @moduledoc """
  D68 Stop 2: the recipe API (spec §4, §6, §7, §9, §13 Versions and
  Refusals; lead decisions 1–5). Recipes A and B are built by
  `Recipes.Samples.build!/3` (the `[SEED]` code path) under "[TEST]".
  Each rule has a refusal and an allowed case.
  """
  use RockcutApiWeb.ConnCase, async: false

  import RockcutApi.PersonaFixtures
  import RockcutApi.IngredientFixtures

  alias RockcutApi.{AccountsFixtures, Repo}
  alias RockcutApi.Recipes
  alias RockcutApi.Recipes.{Line, Samples, Step, Version}

  @stale "Someone else changed this draft. Here is the current one."
  @bad "Use numbers with + − x / ( ), such as 55 x 1.5"

  setup do
    p = personas(~w(owner breweryMgr brewer1 brewer2 bartender1))
    c = grain_catalog!()
    h = hop_catalog!(c)
    d65 = d65_catalog!()
    yeast_catalog!()
    maker = party!("[TEST] Maker", ~w(manufacturer))
    a = Samples.build!(:a, p["breweryMgr"], tag: "[TEST]", maker: maker)
    b = Samples.build!(:b, p["breweryMgr"], tag: "[TEST]", maker: maker)

    brewhouse = AccountsFixtures.device_fixture(%{home: "brewery", name: "Brewhouse"})
    brew_token = AccountsFixtures.device_token_fixture(brewhouse, "Brewhouse Tab")
    taproom = AccountsFixtures.device_fixture(%{home: "bar", name: "Taproom"})
    tap_token = AccountsFixtures.device_token_fixture(taproom, "Taproom Tab")

    %{
      p: p,
      c: c,
      h: h,
      d65: d65,
      a: a,
      b: b,
      brew_token: brew_token,
      tap_token: tap_token
    }
  end

  defp req(user, verb, path, body \\ %{}) do
    conn = call(user, verb, path, body)
    {conn.status, if(conn.resp_body in ["", nil], do: nil, else: Jason.decode!(conn.resp_body))}
  end

  defp dev(token, verb, path, body \\ %{}) do
    conn = call_device(token, verb, path, body)
    {conn.status, Jason.decode!(conn.resp_body)}
  end

  defp version(user, id) do
    {200, %{"data" => v}} = req(user, :get, "/api/recipe_versions/#{id}")
    v
  end

  defp lock(id), do: Repo.get!(Version, id).lock_version

  # A draft write as `user` with the current lock_version.
  defp write(user, verb, path, id, body \\ %{}),
    do: req(user, verb, path, Map.put(body, "lock_version", lock(id)))

  defp a_draft(c), do: c.a.draft.id

  describe "permissions (§9)" do
    test "reads: Brewery members, owners, the brewhouse device; not Taproom people or devices",
         c do
      reads = [
        "/api/recipes",
        "/api/recipes/#{c.a.recipe.id}",
        "/api/recipe_versions/#{c.a.published.id}",
        "/api/brew_log?version_id=#{c.a.published.id}",
        "/api/brand_categories"
      ]

      for path <- reads do
        for who <- ~w(owner breweryMgr brewer1),
            do: assert({200, _} = req(c.p[who], :get, path), "#{who} #{path}")

        assert {403, _} = req(c.p["bartender1"], :get, path)
        assert {200, _} = dev(c.brew_token, :get, path)
        assert {403, _} = dev(c.tap_token, :get, path)
      end
    end

    test "writes: Brewery members and owners; never a device, never bartender1", c do
      id = a_draft(c)
      path = "/api/recipe_versions/#{id}"

      for who <- ~w(brewer1 owner) do
        assert {200, _} = write(c.p[who], :patch, path, id, %{"notes" => "by #{who}"})
      end

      assert {403, _} = write(c.p["bartender1"], :patch, path, id, %{"notes" => "x"})

      for token <- [c.brew_token, c.tap_token] do
        assert {403, %{"error" => "Not available on a shared device"}} =
                 dev(token, :patch, path, %{"notes" => "x", "lock_version" => lock(id)})
      end

      assert Repo.get!(Version, id).notes == "by owner"
    end
  end

  describe "recipes" do
    test "the list: name, brand, status, version in use, drafts, last changed", c do
      {200, %{"data" => rows}} = req(c.p["brewer1"], :get, "/api/recipes")
      a = Enum.find(rows, &(&1["id"] == c.a.recipe.id))

      assert %{
               "name" => "[TEST] Sample Trail Pale",
               "status" => "in_use",
               "in_use" => %{"label" => "1.0"},
               "drafts" => 1,
               "brand" => %{"name" => "[TEST] Sample Trail Pale"}
             } = a

      assert a["last_changed_at"]

      {200, %{"data" => only}} =
        req(c.p["brewer1"], :get, "/api/recipes", %{brand_id: c.b.brand.id})

      assert Enum.map(only, & &1["id"]) == [c.b.recipe.id]
    end

    test "show: drafts first (name, based on, last changed by), then published newest first", c do
      {200, %{"data" => r}} = req(c.p["brewer1"], :get, "/api/recipes/#{c.a.recipe.id}")

      assert [%{"name" => "Draft 1", "based_on" => %{"label" => "1.0"}, "updated_by" => by}] =
               r["drafts"]

      assert by["name"] == c.p["breweryMgr"].name
      assert [%{"label" => "1.0", "published_by" => %{}}] = r["published"]
      assert r["in_use"]["label"] == "1.0"
      assert {404, _} = req(c.p["brewer1"], :get, "/api/recipes/999999")
    end

    test "new blank: the brand's first is named after it; a second needs a name; names unique ignoring case",
         c do
      {201, %{"data" => brand}} =
        req(c.p["brewer1"], :post, "/api/brands", %{name: "[TEST] Kolsch-ish"})

      {201, %{"data" => r}} = req(c.p["brewer1"], :post, "/api/recipes", %{brand_id: brand["id"]})
      assert r["name"] == "[TEST] Kolsch-ish"
      assert [%{"name" => "Draft 1"}] = r["drafts"]
      assert r["published"] == []

      v = version(c.p["brewer1"], hd(r["drafts"])["id"])
      assert Enum.map(v["steps"], & &1["type"]) == ~w(infusion_rest vorlauf lauter boil whirlpool)
      assert Enum.map(v["steps"], & &1["minutes"]) == ["45", "15", "90", "60", "40"]

      assert {422, %{"errors" => %{"name" => [msg]}}} =
               req(c.p["brewer1"], :post, "/api/recipes", %{brand_id: brand["id"]})

      assert msg == "[TEST] Kolsch-ish has a recipe already. Give this one a name."

      assert {422, %{"errors" => %{"name" => ["This brand already has a recipe with that name"]}}} =
               req(c.p["brewer1"], :post, "/api/recipes", %{
                 brand_id: brand["id"],
                 name: "[test] KOLSCH-ISH"
               })

      assert {201, _} =
               req(c.p["brewer1"], :post, "/api/recipes", %{
                 brand_id: brand["id"],
                 name: "Test batch"
               })

      assert {422, %{"errors" => %{"brand_id" => ["does not exist"]}}} =
               req(c.p["brewer1"], :post, "/api/recipes", %{brand_id: 999_999})
    end

    test "new from a version: named '<recipe> 1.0', its draft based on it with its lines", c do
      {201, %{"data" => r}} =
        req(c.p["brewer1"], :post, "/api/recipes", %{
          brand_id: c.b.brand.id,
          from_version_id: c.b.published.id
        })

      assert r["name"] == "[TEST] Sample Bramble IPA 1.0"
      [draft] = r["drafts"]
      assert draft["based_on"]["id"] == c.b.published.id
      new = version(c.p["brewer1"], draft["id"])
      old = version(c.p["brewer1"], c.b.published.id)
      strip = fn v -> Enum.map(v["lines"], &Map.drop(&1, ["id"])) end
      assert strip.(new) == strip.(old)
      assert_in_delta new["calc"]["gravity"]["og"], old["calc"]["gravity"]["og"], 1.0e-9

      assert {422, %{"errors" => %{"from_version_id" => ["does not exist"]}}} =
               req(c.p["brewer1"], :post, "/api/recipes", %{
                 brand_id: c.b.brand.id,
                 from_version_id: 999_999
               })
    end

    test "rename and retire; a bad status and a taken name are refused", c do
      path = "/api/recipes/#{c.a.recipe.id}"

      assert {200, %{"data" => %{"status" => "retired", "name" => "Old pale"}}} =
               req(c.p["brewer1"], :patch, path, %{status: "retired", name: "Old pale"})

      assert {422, %{"errors" => %{"status" => _}}} =
               req(c.p["brewer1"], :patch, path, %{status: "gone"})

      {201, _} =
        req(c.p["brewer1"], :post, "/api/recipes", %{brand_id: c.a.brand.id, name: "Second"})

      # Stop 7b (gap 25): a retired recipe is renamed only as it's put back in use.
      assert {422, %{"errors" => %{"name" => ["This brand already has a recipe with that name"]}}} =
               req(c.p["brewer1"], :patch, path, %{name: "SECOND", status: "in_use"})
    end
  end

  describe "a version" do
    test "each line's key stats (§2.12): grain maker, extract, °L; hop lots and alpha; fruit Brix; yeast",
         c do
      v = version(c.p["brewer1"], c.b.published.id)
      by = fn section -> Enum.filter(v["lines"], &(&1["section"] == section)) end
      [pils, _] = by.("grist")

      assert %{"maker" => "[TEST] Maker", "extract_pct" => 81.0, "lovibond" => 1.6} =
               pils["stats"]

      assert pils["stats"]["lots"] == ["[TEST] Sample Pilsner"]
      magnum = hd(by.("hop_brew_day"))

      assert %{
               "alpha_pct" => 13.0,
               "short" => false,
               "lots" => ["SMP-MAG-2401"]
             } = magnum["stats"]

      [fruit] = by.("sugar")
      assert %{"brix" => 10.0, "brix_typical" => true, "kind" => "fruit"} = fruit["stats"]
      [yeast] = by.("yeast")
      assert yeast["stats"]["ferm_temp_f"] == nil
    end

    test "lines by section and position, steps, salts and calc", c do
      v = version(c.p["brewer1"], c.a.published.id)
      assert v["label"] == "1.0" and v["status"] == "published"
      assert Enum.map(v["lines"], & &1["section"]) |> Enum.uniq() |> length() >= 4
      assert [%{"ingredient" => %{"name" => "[TEST] Sample Gypsum"}}, _] = v["salts"]
      assert_in_delta v["calc"]["gravity"]["og"], 11.878581, 1.0e-5
      assert v["calc"]["ibu"]["equation"] == "modified_tinseth"

      assert Enum.map(v["steps"], &{&1["type"], &1["kept"]}) == [
               {"infusion_rest", false},
               {"vorlauf", false},
               {"lauter", false},
               {"boil", true},
               {"whirlpool", true}
             ]

      assert {404, _} = req(c.p["brewer1"], :get, "/api/recipe_versions/999999")
    end

    test "a published version refuses every write with the sentence", c do
      id = c.a.published.id
      sentence = "Version 1.0 is published. Make a new draft to change it."
      line = Repo.get_by!(Line, version_id: id, section: "grist", position: 0)
      step = Repo.get_by!(Step, version_id: id, type: "vorlauf")

      for {verb, path, body} <- [
            {:patch, "/api/recipe_versions/#{id}", %{"notes" => "x"}},
            {:delete, "/api/recipe_versions/#{id}", %{}},
            {:post, "/api/recipe_versions/#{id}/lines", %{"section" => "grist"}},
            {:patch, "/api/recipe_versions/#{id}/lines/#{line.id}", %{"amount_text" => "1"}},
            {:delete, "/api/recipe_versions/#{id}/lines/#{line.id}", %{}},
            {:put, "/api/recipe_versions/#{id}/lines/order",
             %{"section" => "grist", "ids" => []}},
            {:post, "/api/recipe_versions/#{id}/steps", %{"type" => "mash_step"}},
            {:patch, "/api/recipe_versions/#{id}/steps/#{step.id}", %{"minutes" => "10"}},
            {:delete, "/api/recipe_versions/#{id}/steps/#{step.id}", %{}},
            {:put, "/api/recipe_versions/#{id}/steps/order", %{"ids" => []}},
            {:put, "/api/recipe_versions/#{id}/salts", %{"salts" => []}},
            {:post, "/api/recipe_versions/#{id}/publish", %{"kind" => "minor"}}
          ] do
        assert {422, %{"errors" => %{"base" => [^sentence]}}} =
                 write(c.p["brewer1"], verb, path, id, body),
               "#{verb} #{path}"
      end

      assert Repo.get!(Version, id).lock_version == c.a.published.lock_version
    end

    test "values: saved with calc in the answer; lock_version is required", c do
      id = a_draft(c)

      assert {200, %{"data" => v}} =
               write(c.p["brewer1"], :patch, "/api/recipe_versions/#{id}", id, %{
                 "target_yield_bbl" => "3.5",
                 "name" => "Half batch"
               })

      assert v["name"] == "Half batch" and v["target_yield_bbl"] == "3.5"
      assert v["lock_version"] == lock(id)
      assert_in_delta v["calc"]["volumes"]["wort_to_fermenter"], 4.0, 1.0e-9
      assert v["updated_by"]["name"] == c.p["brewer1"].name

      assert {422, %{"errors" => %{"lock_version" => ["can't be blank"]}}} =
               req(c.p["brewer1"], :patch, "/api/recipe_versions/#{id}", %{"notes" => "x"})

      assert {422, %{"errors" => %{"target_yield_bbl" => _}}} =
               write(c.p["brewer1"], :patch, "/api/recipe_versions/#{id}", id, %{
                 "target_yield_bbl" => "0"
               })
    end

    test "two people on one draft: the second, stale save is 409 with the sentence and the current draft",
         c do
      id = a_draft(c)
      opened = lock(id)
      path = "/api/recipe_versions/#{id}"

      assert {200, _} =
               req(c.p["brewer1"], :patch, path, %{"notes" => "first", "lock_version" => opened})

      assert {409, %{"errors" => %{"base" => [@stale]}, "data" => current}} =
               req(c.p["brewer2"], :patch, path, %{"notes" => "second", "lock_version" => opened})

      assert current["notes"] == "first"
      assert current["lock_version"] == opened + 1
      assert current["calc"]["gravity"]["og"]
      assert Repo.get!(Version, id).notes == "first"

      # Every draft write checks it.
      line = Repo.get_by!(Line, version_id: id, section: "grist", position: 0)

      for {verb, p2, body} <- [
            {:post, "#{path}/lines", %{"section" => "grist"}},
            {:patch, "#{path}/lines/#{line.id}", %{"amount_text" => "1"}},
            {:put, "#{path}/salts", %{"salts" => []}},
            {:post, "#{path}/steps", %{"type" => "mash_step"}},
            {:post, "#{path}/publish", %{"kind" => "minor"}},
            {:delete, path, %{}}
          ] do
        assert {409, %{"errors" => %{"base" => [@stale]}}} =
                 req(c.p["brewer2"], verb, p2, Map.put(body, "lock_version", opened)),
               "#{verb} #{p2}"
      end
    end
  end

  describe "lines" do
    test "amounts: math and units, kept as typed; refusals with the sentences", c do
      id = a_draft(c)
      path = "/api/recipe_versions/#{id}/lines"
      grain = Repo.get_by!(Line, version_id: id, section: "grist", position: 0)

      assert {200, %{"data" => v}} =
               write(c.p["brewer1"], :patch, "#{path}/#{grain.id}", id, %{
                 "amount_text" => "55 x 1.5"
               })

      line = Enum.find(v["lines"], &(&1["id"] == grain.id))
      assert {line["amount"], line["amount_text"], line["unit"]} == {"82.5", "55 x 1.5", "lb"}

      assert {200, %{"data" => v}} =
               write(c.p["brewer1"], :patch, "#{path}/#{grain.id}", id, %{
                 "amount_text" => "1600 oz"
               })

      assert Enum.find(v["lines"], &(&1["id"] == grain.id))["amount"] == "100"

      for {text, sentence} <- [
            {"5 x", @bad},
            {"1,5", @bad},
            {"8 mL", @bad},
            {"-5", "Amounts can't be negative."}
          ] do
        assert {422, %{"errors" => %{"amount_text" => [^sentence]}}} =
                 write(c.p["brewer1"], :patch, "#{path}/#{grain.id}", id, %{"amount_text" => text}),
               text
      end

      # A client's amount is never trusted.
      assert {200, %{"data" => v}} =
               write(c.p["brewer1"], :patch, "#{path}/#{grain.id}", id, %{"amount" => "999"})

      assert Enum.find(v["lines"], &(&1["id"] == grain.id))["amount"] == "100"
    end

    test "a new line goes at its section's end; reorder by ids; delete; another version's line is 404",
         c do
      id = a_draft(c)
      path = "/api/recipe_versions/#{id}/lines"
      product = Repo.get_by!(Line, version_id: id, section: "grist", position: 0).product_id

      {200, %{"data" => v}} =
        write(c.p["brewer1"], :post, path, id, %{
          "section" => "grist",
          "product_id" => product,
          "use" => "mash",
          "amount_text" => "10"
        })

      grist = Enum.filter(v["lines"], &(&1["section"] == "grist"))
      assert Enum.map(grist, & &1["position"]) == [0, 1, 2]
      ids = Enum.map(grist, & &1["id"])

      {200, %{"data" => v}} =
        write(c.p["brewer1"], :put, "#{path}/order", id, %{
          "section" => "grist",
          "ids" => Enum.reverse(ids)
        })

      assert v["lines"] |> Enum.filter(&(&1["section"] == "grist")) |> Enum.map(& &1["id"]) ==
               Enum.reverse(ids)

      assert {422, %{"errors" => %{"ids" => _}}} =
               write(c.p["brewer1"], :put, "#{path}/order", id, %{
                 "section" => "grist",
                 "ids" => tl(ids)
               })

      {200, %{"data" => v}} = write(c.p["brewer1"], :delete, "#{path}/#{hd(ids)}", id)
      refute Enum.any?(v["lines"], &(&1["id"] == hd(ids)))

      other = Repo.get_by!(Line, version_id: c.b.published.id, section: "grist", position: 0)
      assert {404, _} = write(c.p["brewer1"], :patch, "#{path}/#{other.id}", id, %{"note" => "x"})
    end

    test "a product must fit the section; a hop must be an active variety + form", c do
      id = a_draft(c)
      path = "/api/recipe_versions/#{id}/lines"
      sugar = Repo.get_by!(Line, version_id: id, section: "sugar").product_id

      assert {422, %{"errors" => %{"product_id" => ["That product doesn't go in this section"]}}} =
               write(c.p["brewer1"], :post, path, id, %{
                 "section" => "grist",
                 "product_id" => sugar
               })

      assert {422,
              %{"errors" => %{"form" => ["No active hop product has that variety and form"]}}} =
               write(c.p["brewer1"], :post, path, id, %{
                 "section" => "hop_brew_day",
                 "ingredient_id" => c.h.citra.id,
                 "form" => "Cryo",
                 "use" => "boil"
               })

      assert {200, _} =
               write(c.p["brewer1"], :post, path, id, %{
                 "section" => "hop_brew_day",
                 "ingredient_id" => c.h.citra.id,
                 "form" => "T90 Pellet",
                 "use" => "boil",
                 "minutes" => "60",
                 "amount_text" => "1"
               })
    end

    test "a lot preference must be the line's product's or hop's lot", c do
      id = a_draft(c)
      path = "/api/recipe_versions/#{id}/lines"
      rahr_lot = stocked_lot!(c.c.product, ~D[2026-01-05], "550")
      citra_lot = hop_lot!(c.h.hop_product, ~D[2026-01-05], "22", "12.0")

      {200, %{"data" => v}} =
        write(c.p["brewer1"], :post, path, id, %{
          "section" => "grist",
          "product_id" => c.c.product.id,
          "amount_text" => "10",
          "preferred_lot_id" => rahr_lot.id
        })

      line = List.last(Enum.filter(v["lines"], &(&1["section"] == "grist")))
      assert line["preferred_lot_id"] == rahr_lot.id

      expected =
        Enum.find(v["calc"]["lines"], &(&1["id"] == line["id"]))["expected"]

      assert expected["preference"] == "used"

      assert {422, %{"errors" => %{"preferred_lot_id" => ["That lot isn't one of this line's"]}}} =
               write(c.p["brewer1"], :patch, "#{path}/#{line["id"]}", id, %{
                 "preferred_lot_id" => citra_lot.id
               })

      assert {200, _} =
               write(c.p["brewer1"], :post, path, id, %{
                 "section" => "hop_dry",
                 "ingredient_id" => c.h.citra.id,
                 "form" => "T90 Pellet",
                 "amount_text" => "2",
                 "preferred_lot_id" => citra_lot.id
               })
    end

    test "bittering: only on a Boil hop, only one per version; sentences, not 500s", c do
      id = c.b.published.id
      {201, %{"data" => draft}} = req(c.p["brewer1"], :post, "/api/recipe_versions/#{id}/drafts")
      id = draft["id"]
      path = "/api/recipe_versions/#{id}/lines"
      whirl = Repo.get_by!(Line, version_id: id, section: "hop_brew_day", use: "whirlpool")
      magnum = Repo.get_by!(Line, version_id: id, section: "hop_brew_day", use: "boil")

      assert {422,
              %{
                "errors" => %{
                  "bittering" => ["Only a Boil or First Wort hop can be the bittering hop"]
                }
              }} =
               write(c.p["brewer1"], :patch, "#{path}/#{whirl.id}", id, %{"bittering" => true})

      assert {422, %{"errors" => %{"bittering" => ["Only one hop can be the bittering hop"]}}} =
               write(c.p["brewer1"], :post, path, id, %{
                 "section" => "hop_brew_day",
                 "ingredient_id" => magnum.ingredient_id,
                 "form" => magnum.form,
                 "use" => "boil",
                 "minutes" => "30",
                 "bittering" => true
               })

      assert {200, %{"data" => v}} =
               write(c.p["brewer1"], :patch, "#{path}/#{magnum.id}", id, %{"bittering" => false})

      assert v["calc"]["bittering"] == nil
    end

    test "Stop 8 (DEV gap 1): move_bittering moves the mark in one write; without it a second is refused",
         c do
      id = c.b.published.id
      {201, %{"data" => draft}} = req(c.p["brewer1"], :post, "/api/recipe_versions/#{id}/drafts")
      id = draft["id"]
      path = "/api/recipe_versions/#{id}/lines"
      whirl = Repo.get_by!(Line, version_id: id, section: "hop_brew_day", use: "whirlpool")
      magnum = Repo.get_by!(Line, version_id: id, section: "hop_brew_day", use: "boil")
      assert magnum.bittering

      {200, %{"data" => v}} =
        write(c.p["brewer1"], :post, path, id, %{
          "section" => "hop_brew_day",
          "ingredient_id" => magnum.ingredient_id,
          "form" => magnum.form,
          "use" => "boil",
          "minutes" => "30"
        })

      second =
        Enum.max_by(Enum.filter(v["lines"], &(&1["section"] == "hop_brew_day")), & &1["id"])

      # A direct write keeps the rule.
      assert {422, %{"errors" => %{"bittering" => ["Only one hop can be the bittering hop"]}}} =
               write(c.p["brewer1"], :patch, "#{path}/#{second["id"]}", id, %{"bittering" => true})

      # Not a Boil hop: refused, and the old mark stays (the clear rolls back).
      assert {422,
              %{
                "errors" => %{
                  "bittering" => ["Only a Boil or First Wort hop can be the bittering hop"]
                }
              }} =
               write(c.p["brewer1"], :patch, "#{path}/#{whirl.id}", id, %{
                 "bittering" => true,
                 "move_bittering" => true
               })

      assert Repo.get!(Line, magnum.id).bittering

      assert {200, %{"data" => v}} =
               write(c.p["brewer1"], :patch, "#{path}/#{second["id"]}", id, %{
                 "bittering" => true,
                 "move_bittering" => true
               })

      bitter = for l <- v["lines"], l["bittering"], do: l["id"]
      assert bitter == [second["id"]]
      assert v["calc"]["bittering"]["line_id"] == second["id"]
    end

    test "D66 Stop 0 (6507): the bittering hop's Use to Whirlpool clears the mark in the same write",
         c do
      id = c.b.published.id
      {201, %{"data" => draft}} = req(c.p["brewer1"], :post, "/api/recipe_versions/#{id}/drafts")
      id = draft["id"]
      path = "/api/recipe_versions/#{id}/lines"
      magnum = Repo.get_by!(Line, version_id: id, section: "hop_brew_day", use: "boil")
      assert magnum.bittering

      # The Use change alone: accepted, the new Use stored, the mark gone.
      assert {200, %{"data" => v}} =
               write(c.p["brewer1"], :patch, "#{path}/#{magnum.id}", id, %{"use" => "whirlpool"})

      line = Enum.find(v["lines"], &(&1["id"] == magnum.id))
      assert line["use"] == "whirlpool"
      refute line["bittering"]
      assert v["calc"]["bittering"] == nil
      stored = Repo.get!(Line, magnum.id)
      assert {stored.use, stored.bittering} == {"whirlpool", false}

      # Back to Boil keeps it unmarked (nothing ticks it by itself) ...
      assert {200, _} =
               write(c.p["brewer1"], :patch, "#{path}/#{magnum.id}", id, %{"use" => "boil"})

      refute Repo.get!(Line, magnum.id).bittering

      # ... and a Hop stand Use with the mark asked for is still refused.
      write(c.p["brewer1"], :patch, "#{path}/#{magnum.id}", id, %{"bittering" => true})

      assert {422, %{"errors" => %{"bittering" => [_]}}} =
               write(c.p["brewer1"], :patch, "#{path}/#{magnum.id}", id, %{
                 "use" => "hop_stand",
                 "bittering" => true
               })

      assert {"boil", true} == then(Repo.get!(Line, magnum.id), &{&1.use, &1.bittering})
    end

    test "defaults: whirlpool and hop stand minutes from the version, brand, settings; auto process aids",
         c do
      id = a_draft(c)
      path = "/api/recipe_versions/#{id}/lines"
      hop = Repo.get_by!(Line, version_id: id, section: "hop_brew_day", position: 0)

      new_hop = %{
        "section" => "hop_brew_day",
        "ingredient_id" => hop.ingredient_id,
        "form" => hop.form
      }

      {200, %{"data" => v}} =
        write(c.p["brewer1"], :post, path, id, Map.put(new_hop, "use", "whirlpool"))

      assert List.last(Enum.filter(v["lines"], &(&1["section"] == "hop_brew_day")))["minutes"] ==
               "20"

      {200, _} = req(c.p["brewer1"], :patch, "/api/brands/#{c.a.brand.id}", %{hop_stand_min: 30})

      {200, %{"data" => v}} =
        write(c.p["brewer1"], :post, path, id, Map.put(new_hop, "use", "hop_stand"))

      assert List.last(Enum.filter(v["lines"], &(&1["section"] == "hop_brew_day")))["minutes"] ==
               "30"

      # A hop stand line adds the kept hop stand step; the whirlpool runs at its temperature.
      assert Enum.map(
               Enum.filter(v["steps"], & &1["kept"]),
               &{&1["type"], &1["minutes"], &1["temp_f"]}
             ) ==
               [{"boil", "60", "202"}, {"hop_stand", "15", "170"}, {"whirlpool", "50", "170"}]

      {200, _} =
        write(c.p["brewer1"], :patch, "/api/recipe_versions/#{id}", id, %{"hop_stand_min" => 25})

      {200, %{"data" => v}} =
        write(c.p["brewer1"], :post, path, id, Map.put(new_hop, "use", "hop_stand"))

      assert List.last(Enum.filter(v["lines"], &(&1["section"] == "hop_brew_day")))["minutes"] ==
               "25"

      # Whirlfloc: auto, its amount calculated; typed: not auto; cleared: auto again.
      wf = none_product!(c.d65.whirlfloc, "Tablet", "each")

      {200, %{"data" => v}} =
        write(c.p["brewer1"], :post, path, id, %{
          "section" => "process_aid",
          "product_id" => wf.id,
          "use" => "kettle"
        })

      aid = List.last(Enum.filter(v["lines"], &(&1["section"] == "process_aid")))
      assert {aid["auto"], aid["amount"], aid["unit"]} == {true, nil, "each"}
      assert Enum.find(v["calc"]["lines"], &(&1["id"] == aid["id"]))["auto_amount"] == 16.0

      {200, %{"data" => v}} =
        write(c.p["brewer1"], :patch, "#{path}/#{aid["id"]}", id, %{"amount_text" => "12 tablets"})

      assert %{"auto" => false, "amount" => "12"} =
               Enum.find(v["lines"], &(&1["id"] == aid["id"]))

      {200, %{"data" => v}} =
        write(c.p["brewer1"], :patch, "#{path}/#{aid["id"]}", id, %{"amount_text" => ""})

      assert %{"auto" => true, "amount" => nil} = Enum.find(v["lines"], &(&1["id"] == aid["id"]))
    end
  end

  describe "steps and salts" do
    test "mash steps: defaults by type, order, delete; kept ones can't be typed or changed", c do
      id = a_draft(c)
      path = "/api/recipe_versions/#{id}/steps"

      {200, %{"data" => v}} =
        write(c.p["brewer1"], :post, path, id, %{"type" => "infusion_rest", "temp_f" => "148"})

      mash = Enum.reject(v["steps"], & &1["kept"])
      assert %{"type" => "infusion_rest", "minutes" => "45", "temp_f" => "148"} = List.last(mash)

      {200, %{"data" => v}} = write(c.p["brewer1"], :post, path, id, %{"type" => "mash_step"})
      assert List.last(Enum.reject(v["steps"], & &1["kept"]))["minutes"] == nil

      ids = v["steps"] |> Enum.reject(& &1["kept"]) |> Enum.map(& &1["id"])

      {200, %{"data" => v}} =
        write(c.p["brewer1"], :put, "#{path}/order", id, %{"ids" => Enum.reverse(ids)})

      assert v["steps"] |> Enum.reject(& &1["kept"]) |> Enum.map(& &1["id"]) == Enum.reverse(ids)
      # The kept steps stay after the mash.
      assert v["steps"] |> Enum.drop(length(ids)) |> Enum.all?(& &1["kept"])

      assert {422,
              %{
                "errors" => %{
                  "type" => ["Boil, whirlpool and hop stand follow the recipe's values"]
                }
              }} =
               write(c.p["brewer1"], :post, path, id, %{"type" => "boil"})

      boil = Enum.find(v["steps"], &(&1["type"] == "boil"))

      assert {422, %{"errors" => %{"type" => _}}} =
               write(c.p["brewer1"], :patch, "#{path}/#{boil["id"]}", id, %{"minutes" => "30"})

      {200, %{"data" => v}} = write(c.p["brewer1"], :delete, "#{path}/#{hd(ids)}", id)
      refute Enum.any?(v["steps"], &(&1["id"] == hd(ids)))

      # Boil minutes change: the kept boil step follows.
      {200, %{"data" => v}} =
        write(c.p["brewer1"], :patch, "/api/recipe_versions/#{id}", id, %{"boil_min" => 75})

      assert Enum.find(v["steps"], &(&1["type"] == "boil"))["minutes"] == "75"
    end

    test "salts: water salts only, each once; empty rows aren't kept", c do
      id = a_draft(c)
      path = "/api/recipe_versions/#{id}/salts"
      gypsum = c.d65.gypsum.id

      {200, %{"data" => v}} =
        write(c.p["brewer1"], :put, path, id, %{
          "salts" => [
            %{"ingredient_id" => gypsum, "mash_oz" => "3.5", "kettle_oz" => "0.25"},
            %{
              "ingredient_id" =>
                c.a.recipe.id * 0 +
                  Repo.get_by!(RockcutApi.Brewing.Ingredient,
                    name: "[TEST] Sample Calcium Chloride"
                  ).id
            }
          ]
        })

      assert [%{"mash_oz" => "3.5", "kettle_oz" => "0.25", "lauter_oz" => "0"}] = v["salts"]

      assert {422, %{"errors" => %{"ingredient_id" => ["must be a water salt"]}}} =
               write(c.p["brewer1"], :put, path, id, %{
                 "salts" => [%{"ingredient_id" => c.c.two_row.id, "mash_oz" => "1"}]
               })

      assert {422, %{"errors" => %{"salts" => ["Each salt can be listed once"]}}} =
               write(c.p["brewer1"], :put, path, id, %{
                 "salts" => [
                   %{"ingredient_id" => gypsum, "mash_oz" => "1"},
                   %{"ingredient_id" => gypsum, "mash_oz" => "2"}
                 ]
               })

      assert {422, %{"errors" => %{"mash_oz" => _}}} =
               write(c.p["brewer1"], :put, path, id, %{
                 "salts" => [%{"ingredient_id" => gypsum, "mash_oz" => "-1"}]
               })
    end
  end

  describe "versions (§13)" do
    test "Citra short and Try 152 °F from 1.0: publish minor → 1.1; the other says based on 1.0, 1.1 published; major → 2.0",
         c do
      from = c.b.published.id

      {201, %{"data" => citra}} =
        req(c.p["brewer1"], :post, "/api/recipe_versions/#{from}/drafts", %{name: "Citra short"})

      {201, %{"data" => try}} =
        req(c.p["brewer1"], :post, "/api/recipe_versions/#{from}/drafts", %{name: "Try 152 °F"})

      assert {422,
              %{"errors" => %{"name" => ["This recipe already has a version with that name"]}}} =
               req(c.p["brewer1"], :post, "/api/recipe_versions/#{from}/drafts", %{
                 name: "citra SHORT"
               })

      {200, %{"data" => one_one}} =
        write(
          c.p["brewer1"],
          :post,
          "/api/recipe_versions/#{citra["id"]}/publish",
          citra["id"],
          %{
            "kind" => "minor"
          }
        )

      # D67 §9.2: a published version keeps its name.
      assert one_one["label"] == "1.1" and one_one["name"] == "Citra short"

      try = version(c.p["brewer1"], try["id"])
      assert try["based_on"]["label"] == "1.0"
      assert try["latest_published"]["label"] == "1.1"

      {200, %{"data" => two}} =
        write(c.p["brewer1"], :post, "/api/recipe_versions/#{try["id"]}/publish", try["id"], %{
          "kind" => "major"
        })

      assert two["label"] == "2.0"

      assert {422, %{"errors" => %{"kind" => ["must be minor or major"]}}} =
               write(
                 c.p["brewer1"],
                 :post,
                 "/api/recipe_versions/#{a_draft(c)}/publish",
                 a_draft(c),
                 %{
                   "kind" => "patch"
                 }
               )

      {200, %{"data" => list}} = req(c.p["brewer1"], :get, "/api/recipes/#{c.b.recipe.id}")
      assert list["in_use"]["label"] == "2.0"
      assert Enum.map(list["published"], & &1["label"]) == ["2.0", "1.1", "1.0"]
    end

    test "a draft from a draft has its lines; the default name is the next free Draft n", c do
      draft = a_draft(c)

      {200, _} =
        write(c.p["brewer1"], :post, "/api/recipe_versions/#{draft}/lines", draft, %{
          "section" => "grist",
          "product_id" =>
            Repo.get_by!(Line, version_id: draft, section: "grist", position: 0).product_id,
          "amount_text" => "7"
        })

      {201, %{"data" => copy}} =
        req(c.p["brewer1"], :post, "/api/recipe_versions/#{draft}/drafts")

      assert copy["name"] == "Draft 2"
      assert copy["based_on"]["label"] == "Draft 1"
      strip = fn v -> Enum.map(v["lines"], &Map.drop(&1, ["id"])) end
      assert strip.(copy) == strip.(version(c.p["brewer1"], draft))
      assert length(copy["salts"]) == 2
      assert length(copy["steps"]) == length(version(c.p["brewer1"], draft)["steps"])
    end

    test "two publishes at once through the API take different numbers", c do
      parent = self()

      drafts =
        for n <- 1..2 do
          {201, %{"data" => d}} =
            req(c.p["brewer1"], :post, "/api/recipe_versions/#{c.b.published.id}/drafts", %{
              name: "Race #{n}"
            })

          d
        end

      results =
        drafts
        |> Enum.map(fn d ->
          Task.async(fn ->
            Ecto.Adapters.SQL.Sandbox.allow(Repo, parent, self())

            req(c.p["brewer1"], :post, "/api/recipe_versions/#{d["id"]}/publish", %{
              "kind" => "minor",
              "lock_version" => d["lock_version"]
            })
          end)
        end)
        |> Task.await_many()

      labels = for {200, %{"data" => v}} <- results, do: v["label"]
      assert Enum.sort(labels) == ["1.1", "1.2"]
    end

    test "discard: a draft goes (the published version is unchanged); the only, never-published version can't",
         c do
      id = a_draft(c)
      before = version(c.p["brewer1"], c.a.published.id)
      assert {204, nil} = write(c.p["brewer1"], :delete, "/api/recipe_versions/#{id}", id)
      refute Repo.get(Version, id)
      assert version(c.p["brewer1"], c.a.published.id)["lines"] == before["lines"]

      {201, %{"data" => r}} =
        req(c.p["brewer1"], :post, "/api/recipes", %{brand_id: c.a.brand.id, name: "Never brewed"})

      only = hd(r["drafts"])["id"]

      assert {422,
              %{
                "errors" => %{
                  "base" => [
                    "This recipe has no published version yet. Retire the recipe instead."
                  ]
                }
              }} = write(c.p["brewer1"], :delete, "/api/recipe_versions/#{only}", only)

      {201, %{"data" => second}} =
        req(c.p["brewer1"], :post, "/api/recipe_versions/#{only}/drafts")

      assert {204, nil} = write(c.p["brewer1"], :delete, "/api/recipe_versions/#{only}", only)
      assert Repo.get(Version, second["id"])
    end
  end

  describe "brew log (§7)" do
    test "B: header, three-step mash, hop stand then whirlpool, targets in order", c do
      {200, %{"data" => log}} =
        req(c.p["brewer1"], :get, "/api/brew_log?version_id=#{c.b.published.id}", %{turn: 2})

      h = log["header"]
      assert h["recipe"] == "[TEST] Sample Bramble IPA"
      assert {h["version"], h["draft"], h["turn"]} == {"1.0", false, 2}
      assert h["yield"] == "7.00 bbl" and h["efficiency"] == "72.5%"
      # D72 Stop 6e §2: the label says °P; no Effective OG target on this brand.
      assert h["og"] == "10.5" and h["eog"] == "10.5" and h["eog_target"] == nil
      assert h["ibu_equation"] == "Modified Tinseth"
      assert h["ibu"] == "29.4" and h["ibu_target"] == "55.0"
      assert h["srm"] == "3.5" and h["srm_target"] == nil

      labels = Enum.map(log["steps"], &{&1["kind"], &1["label"], &1["target"]})

      assert labels == [
               {"time", "Mash-in", nil},
               {"reading", "Strike temp / pH", nil},
               # D72 Stop 6e §6 (Matt): one Temp / pH row per rest, the first rest's too.
               {"time", "Rest", "20 min"},
               {"reading", "Temp / pH", "122 °F"},
               {"time", "Mash step", "40 min"},
               {"reading", "Temp / pH", "148 °F"},
               {"time", "Mash step", "20 min"},
               {"reading", "Temp / pH", "162 °F"},
               {"time", "Vorlauf", "15 min"},
               {"time", "Lauter start", nil},
               {"reading", "Mash temp", "162 °F"},
               {"reading", "First gravity / pH", nil},
               {"time", "Lauter end", "90 min"},
               {"reading", "Max temp", nil},
               {"reading", "Last gravity / pH", nil},
               {"reading", "Kettle temp", nil},
               {"time", "Boil", "90 min"},
               {"reading", "Kettle vol", "8.14 bbl"},
               {"reading", "Preboil gravity / pH", "10.0 °P"},
               # D72 Stop 6e §6: no addition rows in the steps.
               {"time", "Flame out", nil},
               {"reading", "Kettle vol", "7.79 bbl"},
               {"time", "Hop stand", "15 min"},
               {"reading", "Hop stand temp", "170 °F"},
               {"time", "Whirlpool", "20 min"},
               {"time", "Whirl rest", "20 min"},
               {"time", "Knockout start", nil},
               {"reading", "OG / Knockout pH", "10.5 °P"},
               {"time", "Knockout end", nil},
               {"time", "Pitch [TEST] Sample IPA Yeast", "Selection needed"},
               {"reading", "HeatX temp", nil},
               {"reading", "Ferm temp", "64 °F"},
               {"reading", "Set temp", "64 °F"}
             ]

      assert Enum.find(log["steps"], &(&1["label"] == "First gravity / pH"))["split"]
      rest_1 = Enum.find(log["steps"], &(&1["keys"] == ["rest_1_temp", "rest_1_ph"]))
      assert rest_1["split"] and rest_1["target"] == "122 °F"

      assert [
               %{"hop" => "[TEST] Sample Magnum T90", "when" => "60 min", "lb" => "1.0"}
               | _
             ] =
               log["hops"]

      assert Enum.map(log["hops"], & &1["when"]) == [
               "60 min",
               "Whirlpool",
               "Hop stand",
               "DH day 3"
             ]

      # D72 Stop 6e §4: each hop's Calc IBU (dry hops none), adding up to the header's
      # calc; the Totals row's weight, dry hops included.
      calcs = Enum.map(log["hops"], & &1["calc_ibu"])
      assert List.last(calcs) == nil
      assert_in_delta Enum.sum(Enum.map(Enum.drop(calcs, -1), &String.to_float/1)), 29.4, 0.15
      lbs = Enum.map(log["hops"], &String.to_float(&1["lb"]))
      assert log["hop_total_lb"] == :erlang.float_to_binary(Enum.sum(lbs), decimals: 1)

      # Stop 2 fixes (3): each grain and hop has a stocked lot.
      magnum = Enum.at(log["hops"], 0)["lot"]
      # D72 Stop 6e lead decisions 1: the samples' hop lots have short numbers shaped like
      # real ones (SMP-<variety>-24<form>: 01 T90, 02 Cryo, 03 Leaf), so the Lot / AA cell fits.
      assert magnum == "SMP-MAG-2401 · 13.0%"

      assert Enum.map(log["hops"], & &1["lot"]) == [
               "SMP-MAG-2401 · 13.0%",
               "SMP-CIT-2402 · 24.0%",
               "SMP-MOS-2403 · 12.0%",
               "SMP-CIT-2401 · 12.0%"
             ]

      assert Enum.map(log["grist"], & &1["lot"]) == [
               "[TEST] Sample Pilsner",
               "[TEST] Sample Munich"
             ]

      assert log["kettle_fill"] == Enum.to_list(3..9)
      assert log["total_grist"] == "390.0"

      assert [%{"malt" => "[TEST] Maker" <> _, "extract" => "81.0%", "lb" => "360.0"}, _] =
               log["grist"]

      assert Enum.map(log["additions"], &{&1["item"], &1["amount"], &1["when"]}) == [
               # D72 Stop 6e §5 (Matt): where and when together.
               {"[TEST] Sample Raspberry Purée", "50.0", "Ferm • day 5"},
               {"[TEST] Sample Whirlfloc", "16", "Kettle"},
               {"[TEST] Sample Clarity Ferm", "102.36", "Ferm"}
             ]

      assert log["salts"] == []
      assert length(log["water"]) == 7
    end

    test "Max temp is the lauter step's temperature, Mash temp the last rest's (Stop 2 fixes 1)",
         c do
      {201, %{"data" => d}} =
        req(c.p["brewer1"], :post, "/api/recipe_versions/#{c.b.published.id}/drafts")

      id = d["id"]
      lauter = Enum.find(d["steps"], &(&1["type"] == "lauter"))

      {200, _} =
        write(c.p["brewer1"], :patch, "/api/recipe_versions/#{id}/steps/#{lauter["id"]}", id, %{
          "temp_f" => "168"
        })

      {200, %{"data" => log}} = req(c.p["brewer1"], :get, "/api/brew_log?version_id=#{id}")
      target = fn label -> Enum.find(log["steps"], &(&1["label"] == label))["target"] end
      assert target.("Max temp") == "168 °F"
      assert target.("Mash temp") == "162 °F"
      assert target.("Strike temp / pH") == nil

      # Without a temperature on the lauter step, Max temp is blank (B as published).
      {200, %{"data" => log}} =
        req(c.p["brewer1"], :get, "/api/brew_log?version_id=#{c.b.published.id}")

      assert Enum.find(log["steps"], &(&1["label"] == "Max temp"))["target"] == nil
    end

    test "Whirlpool is the whirl minutes and Whirl rest the rest in effect, never their sum (Stop 4 fix 1)",
         c do
      target = fn log, label -> Enum.find(log["steps"], &(&1["label"] == label))["target"] end
      settings = RockcutApi.BrewerySettings.get()

      {:ok, _} =
        RockcutApi.BrewerySettings.update(
          %{
            "whirlpool_whirl_min" => "10",
            "hop_stand_whirl_min" => "5",
            "hop_stand_cooling_min" => "12",
            "lock_version" => settings.lock_version
          },
          c.p["breweryMgr"]
        )

      # A (no hop stand): the whirlpool's whirl, then the version's rest (30).
      id = a_draft(c)

      {200, _} =
        write(c.p["brewer1"], :patch, "/api/recipe_versions/#{id}", id, %{"whirlpool_min" => "30"})

      {200, %{"data" => log}} = req(c.p["brewer1"], :get, "/api/brew_log?version_id=#{id}")
      assert {target.(log, "Whirlpool"), target.(log, "Whirl rest")} == {"10 min", "30 min"}

      # B (a hop stand): the cooling minutes, the hop stand's whirl, then its rest (25).
      {201, %{"data" => b}} =
        req(c.p["brewer1"], :post, "/api/recipe_versions/#{c.b.published.id}/drafts")

      {200, _} =
        write(c.p["brewer1"], :patch, "/api/recipe_versions/#{b["id"]}", b["id"], %{
          "hop_stand_min" => "25"
        })

      {200, %{"data" => log}} =
        req(c.p["brewer1"], :get, "/api/brew_log?version_id=#{b["id"]}")

      assert {target.(log, "Hop stand"), target.(log, "Whirlpool"), target.(log, "Whirl rest")} ==
               {"12 min", "5 min", "25 min"}
    end

    test "a hop with no minutes has a blank When; a real 0 prints 0 min (Stop 4 fix 2)", c do
      id = a_draft(c)
      path = "/api/recipe_versions/#{id}/lines"

      for minutes <- [nil, "0"] do
        {200, _} =
          write(c.p["brewer1"], :post, path, id, %{
            "section" => "hop_brew_day",
            "ingredient_id" => c.h.citra.id,
            "form" => "T90 Pellet",
            "use" => "boil",
            "minutes" => minutes,
            "amount_text" => "1"
          })
      end

      {200, %{"data" => log}} = req(c.p["brewer1"], :get, "/api/brew_log?version_id=#{id}")
      whens = for h <- log["hops"], h["hop"] =~ "Citra", do: h["when"]
      assert whens == [nil, "0 min"]
    end

    test "a hop line with no amount yet has a blank target, not a bare unit (Stop 4)", c do
      id = a_draft(c)

      {200, _} =
        write(c.p["brewer1"], :post, "/api/recipe_versions/#{id}/lines", id, %{
          "section" => "hop_brew_day",
          "ingredient_id" => c.h.citra.id,
          "form" => "T90 Pellet",
          "use" => "boil",
          "minutes" => "5"
        })

      {200, %{"data" => log}} = req(c.p["brewer1"], :get, "/api/brew_log?version_id=#{id}")
      citra = Enum.find(log["steps"], &(&1["label"] =~ "Citra"))
      assert citra["target"] == nil
      refute Enum.any?(log["steps"], &(&1["target"] in ["lb", " lb"]))
    end

    test "the version's notes print in the Notes box (Stop 4)", c do
      {200, _} =
        write(c.p["brewer1"], :patch, "/api/recipe_versions/#{a_draft(c)}", a_draft(c), %{
          "notes" => "Watch the lauter."
        })

      {200, %{"data" => log}} =
        req(c.p["brewer1"], :get, "/api/brew_log?version_id=#{a_draft(c)}")

      assert log["header"]["notes"] == "Watch the lauter."
    end

    test "a draft prints its name and base; turn outside 1–3 is 422", c do
      {200, %{"data" => log}} =
        req(c.p["brewer1"], :get, "/api/brew_log?version_id=#{a_draft(c)}")

      assert %{"version" => "Draft 1", "draft" => true, "based_on" => "1.0", "turn" => 1} =
               log["header"]

      assert [%{"name" => "[TEST] Sample Gypsum", "mash" => "4.0"}, _] = log["salts"]
      refute Enum.any?(log["steps"], &(&1["label"] == "Hop stand"))

      for t <- ["0", "4", "x"] do
        assert {422, %{"errors" => %{"turn" => ["must be 1, 2 or 3"]}}} =
                 req(c.p["brewer1"], :get, "/api/brew_log?version_id=#{a_draft(c)}", %{
                   turn: t
                 })
      end

      assert {404, _} = req(c.p["brewer1"], :get, "/api/brew_log?version_id=999999")
    end
  end

  describe "brands and categories" do
    test "brand recipe fields: category, attenuation, overrides, an active template", c do
      template = RockcutApi.ProductionFixtures.ale_template!()
      lager = Repo.get_by!(RockcutApi.Brewing.BrandCategory, name: "Lager")
      path = "/api/brands/#{c.a.brand.id}"

      assert {200, %{"data" => b}} =
               req(c.p["brewer1"], :patch, path, %{
                 category_id: lager.id,
                 attenuation_typical_pct: "80",
                 knockout_temp_f: "66",
                 process_template_id: template.id
               })

      assert {b["category_id"], b["attenuation_typical_pct"], b["process_template_id"]} ==
               {lager.id, "80", template.id}

      # Recipe A's FG follows the brand (§13 Brands and settings).
      fg = version(c.p["brewer1"], c.a.published.id)["calc"]["gravity"]["fg"]
      assert_in_delta fg, 11.878581 * 0.2, 1.0e-5
      assert version(c.p["brewer1"], c.a.published.id)["calc"]["knockout_temp_f"] == 66.0

      retired = RockcutApi.ProductionFixtures.ale_template!("[TEST] Old ale")
      Repo.update!(Ecto.Changeset.change(retired, retired_at: DateTime.utc_now(:second)))

      assert {422,
              %{"errors" => %{"process_template_id" => ["must be an active process template"]}}} =
               req(c.p["brewer1"], :patch, path, %{process_template_id: retired.id})

      assert {422, %{"errors" => %{"category_id" => ["does not exist"]}}} =
               req(c.p["brewer1"], :patch, path, %{category_id: 999_999})

      assert {403, _} = req(c.p["bartender1"], :patch, path, %{attenuation_typical_pct: "70"})
    end

    test "categories: everyone in the Brewery reads them; a manager changes the knockout (32–100)",
         c do
      {200, %{"data" => cats}} = req(c.p["brewer1"], :get, "/api/brand_categories")

      assert Enum.map(cats, &{&1["name"], &1["knockout_temp_f"]}) == [
               {"Ale", "68"},
               {"Lager", "53"}
             ]

      ale = hd(cats)["id"]

      assert {403, _} =
               req(c.p["brewer1"], :patch, "/api/brand_categories/#{ale}", %{knockout_temp_f: 66})

      assert {200, %{"data" => %{"knockout_temp_f" => "66"}}} =
               req(c.p["breweryMgr"], :patch, "/api/brand_categories/#{ale}", %{
                 knockout_temp_f: 66
               })

      assert {422, %{"errors" => %{"knockout_temp_f" => _}}} =
               req(c.p["breweryMgr"], :patch, "/api/brand_categories/#{ale}", %{
                 knockout_temp_f: 101
               })

      assert {404, _} =
               req(c.p["breweryMgr"], :patch, "/api/brand_categories/999999", %{
                 knockout_temp_f: 60
               })

      assert {403, _} =
               dev(c.brew_token, :patch, "/api/brand_categories/#{ale}", %{knockout_temp_f: 60})

      # B's knockout is its own 64; A's follows Ale's 66 now.
      assert version(c.p["brewer1"], c.a.published.id)["calc"]["knockout_temp_f"] == 66.0
      assert version(c.p["brewer1"], c.b.published.id)["calc"]["knockout_temp_f"] == 64.0
    end
  end

  test "est_og on a [TEST] version answers Calc's OG", c do
    {:ok, %{value: og}} =
      RockcutApi.Formulas.FormulaRuntime.execute(
        "est_og",
        %{"recipe_version_id" => c.a.published.id},
        %{repo: Repo}
      )

    assert og == Float.round(Recipes.calc(c.a.published).gravity.og, 2)
  end
end
