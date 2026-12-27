defmodule RockcutApiWeb.D67RecipeAdditionsTest do
  @moduledoc """
  D67 Stop 1 (spec §9, §11, §17 L1 and L14) at the API: First Wort lines
  and the bittering mark, the First Wort factor setting, version names kept
  on publish and unique across drafts and published versions, Rename on any
  version, and Delete version (a published one no batch uses). Recipes A
  and B are `Recipes.Samples` under "[TEST]"; batches and brew turns are
  made up here. Each rule has a refusal and an allowed case.
  """
  use RockcutApiWeb.ConnCase, async: false

  import Ecto.Query, only: [from: 2]
  import RockcutApi.PersonaFixtures
  import RockcutApi.IngredientFixtures

  alias RockcutApi.{AccountsFixtures, ProductionFixtures, Recipes, Repo}
  alias RockcutApi.Brewing.{Batch, BrewTurn}
  alias RockcutApi.Recipes.{Line, Note, Samples, Version}

  @taken "This recipe already has a version with that name"
  @shared "Not available on a shared device"

  setup do
    p = personas(~w(owner breweryMgr brewer1 bartender1))
    c = grain_catalog!()
    h = hop_catalog!(c)
    d65_catalog!()
    yeast_catalog!()
    maker = party!("[TEST] Maker", ~w(manufacturer))
    a = Samples.build!(:a, p["breweryMgr"], tag: "[TEST]", maker: maker)
    b = Samples.build!(:b, p["breweryMgr"], tag: "[TEST]", maker: maker)

    brewhouse = AccountsFixtures.device_fixture(%{home: "brewery", name: "Brewhouse"})
    brew_token = AccountsFixtures.device_token_fixture(brewhouse, "Brewhouse Tab")
    taproom = AccountsFixtures.device_fixture(%{home: "bar", name: "Taproom"})
    tap_token = AccountsFixtures.device_token_fixture(taproom, "Taproom Tab")

    %{p: p, h: h, a: a, b: b, brew_token: brew_token, tap_token: tap_token}
  end

  defp req(user, verb, path, body \\ %{}) do
    conn = call(user, verb, path, body)
    {conn.status, if(conn.resp_body in ["", nil], do: nil, else: Jason.decode!(conn.resp_body))}
  end

  defp dev(token, verb, path, body \\ %{}) do
    conn = call_device(token, verb, path, body)
    {conn.status, if(conn.resp_body in ["", nil], do: nil, else: Jason.decode!(conn.resp_body))}
  end

  defp lock(id), do: Repo.get!(Version, id).lock_version

  defp write(user, verb, path, id, body \\ %{}),
    do: req(user, verb, path, Map.put(body, "lock_version", lock(id)))

  defp new_draft(user, from_id, name) do
    {201, %{"data" => d}} =
      req(user, :post, "/api/recipe_versions/#{from_id}/drafts", %{"name" => name})

    d
  end

  defp publish(user, id, kind \\ "minor") do
    {200, %{"data" => v}} =
      write(user, :post, "/api/recipe_versions/#{id}/publish", id, %{"kind" => kind})

    v
  end

  defp recipe(user, id) do
    {200, %{"data" => r}} = req(user, :get, "/api/recipes/#{id}")
    r
  end

  defp labels(user, recipe_id),
    do: recipe(user, recipe_id)["published"] |> Enum.map(& &1["label"])

  defp rename(user, id, name),
    do: req(user, :put, "/api/recipe_versions/#{id}/name", %{"name" => name})

  defp delete_version(user, id), do: req(user, :delete, "/api/recipe_versions/#{id}/published")

  defp today do
    d = RockcutApi.Tasks.today()
    "#{Calendar.strftime(d, "%b")} #{d.day}, #{d.year}"
  end

  # A brewed batch #`number` (an old brew turn on `version_id`).
  defp brewed_on!(version_id, number) do
    brand = ProductionFixtures.brand!("[TEST] Brewed #{number}")

    batch =
      Repo.insert!(%Batch{brand_id: brand.id, batch_number: number, status: "fermenting"})

    Repo.insert!(%BrewTurn{batch_id: batch.id, recipe_version_id: version_id, turn_number: 1})
    batch
  end

  describe "First Wort (§9.1)" do
    test "a First Wort hop line; it can be the bittering hop; a whirlpool still can't", c do
      id = c.a.draft.id
      path = "/api/recipe_versions/#{id}/lines"

      hop = %{
        "section" => "hop_brew_day",
        "ingredient_id" => c.h.citra.id,
        "form" => "T90 Pellet"
      }

      {200, %{"data" => v}} =
        write(
          c.p["brewer1"],
          :post,
          path,
          id,
          Map.merge(hop, %{"use" => "first_wort", "amount_text" => "2"})
        )

      fw = Enum.find(v["lines"], &(&1["use"] == "first_wort"))
      assert fw["minutes"] == nil
      assert fw["stats"]
      [_ | _] = v["calc"]["lines"]
      ibu = Enum.find(v["calc"]["lines"], &(&1["id"] == fw["id"]))["ibu"]
      assert ibu["modified_tinseth"] > 0 and ibu["tinseth"] > 0 and ibu["rc_2026"] > 0

      # The Boil bittering line of recipe A loses its mark to the First Wort one.
      {200, %{"data" => v}} =
        write(c.p["brewer1"], :patch, "#{path}/#{fw["id"]}", id, %{
          "bittering" => true,
          "move_bittering" => true
        })

      assert v["calc"]["bittering"]["line_id"] == fw["id"]
      assert v["calc"]["bittering"]["status"] in ~w(suggest within still_over)

      assert [%Line{id: only}] =
               Repo.all(from(l in Line, where: l.version_id == ^id and l.bittering))

      assert only == fw["id"]

      {200, %{"data" => v}} =
        write(
          c.p["brewer1"],
          :post,
          path,
          id,
          Map.merge(hop, %{"use" => "whirlpool", "amount_text" => "1"})
        )

      whirl = Enum.find(v["lines"], &(&1["use"] == "whirlpool"))

      assert {422,
              %{
                "errors" => %{
                  "bittering" => ["Only a Boil or First Wort hop can be the bittering hop"]
                }
              }} =
               write(c.p["brewer1"], :patch, "#{path}/#{whirl["id"]}", id, %{
                 "bittering" => true,
                 "move_bittering" => true
               })

      # The refusal rolled the move back: the First Wort line keeps the mark.
      assert Repo.get!(Line, fw["id"]).bittering
    end

    test "a First Wort line on the Brew Log: first among the hops, labelled", c do
      id = c.a.draft.id
      path = "/api/recipe_versions/#{id}/lines"

      write(c.p["brewer1"], :post, path, id, %{
        "section" => "hop_brew_day",
        "ingredient_id" => c.h.citra.id,
        "form" => "T90 Pellet",
        "use" => "first_wort",
        "amount_text" => "2"
      })

      {200, %{"data" => log}} = req(c.p["brewer1"], :get, "/api/brew_log?version_id=#{id}")
      [first | rest] = log["hops"]
      assert first["when"] == "First Wort (in the kettle during lauter)"
      refute Enum.any?(rest, &(&1["when"] =~ "First Wort"))
      assert rest != []

      # D72 Stop 6e §6 (Matt): no addition rows in the steps; the hop is on the left only.
      labels = Enum.map(log["steps"], & &1["label"])
      lauter = Enum.find_index(labels, &(&1 == "Lauter start"))
      assert Enum.at(labels, lauter + 1) == "Mash temp"
      refute Enum.any?(labels, &(&1 =~ "T90 Pellet"))
    end
  end

  describe "the First Wort factor (§9.1, §11)" do
    test "starts at 1.10; 1.00–1.50, 2 places; managers and owners save it; the IBU follows",
         c do
      {200, %{"data" => s}} = req(c.p["brewer1"], :get, "/api/brewery_settings")
      assert s["first_wort_factor"] == "1.1"

      save = fn user, value ->
        {200, %{"data" => now}} = req(user, :get, "/api/brewery_settings")

        req(user, :put, "/api/brewery_settings", %{
          "first_wort_factor" => value,
          "lock_version" => now["lock_version"]
        })
      end

      for bad <- ["0.99", "1.51"] do
        assert {422,
                %{
                  "errors" => %{
                    "first_wort_factor" => ["First Wort factor must be between 1 and 1.5"]
                  }
                }} =
                 save.(c.p["breweryMgr"], bad)
      end

      assert {422, %{"errors" => %{"first_wort_factor" => [places]}}} =
               save.(c.p["owner"], "1.123")

      assert places =~ "First Wort factor must be between 1 and 1.5."

      assert {403, _} = save.(c.p["brewer1"], "1.2")

      assert {403, _} =
               dev(c.brew_token, :put, "/api/brewery_settings", %{"first_wort_factor" => "1.2"})

      assert {200, %{"data" => %{"first_wort_factor" => "1.1"}}} =
               dev(c.brew_token, :get, "/api/brewery_settings")

      # A First Wort line's IBU moves with the factor.
      id = c.a.draft.id

      {200, %{"data" => v}} =
        write(c.p["brewer1"], :post, "/api/recipe_versions/#{id}/lines", id, %{
          "section" => "hop_brew_day",
          "ingredient_id" => c.h.citra.id,
          "form" => "T90 Pellet",
          "use" => "first_wort",
          "amount_text" => "2"
        })

      fw = Enum.find(v["lines"], &(&1["use"] == "first_wort"))["id"]
      ibu = fn -> Enum.find(Recipes.calc(id).lines, &(&1.id == fw)).ibu end
      at_1_1 = ibu.()

      assert {200, %{"data" => %{"first_wort_factor" => "1"}}} =
               save.(c.p["breweryMgr"], "1.00")

      at_1_0 = ibu.()

      assert {200, %{"data" => %{"first_wort_factor" => "1.5"}}} = save.(c.p["owner"], "1.5")

      for eq <- [:rc_2026, :tinseth, :modified_tinseth] do
        assert_in_delta at_1_1[eq], at_1_0[eq] * 1.1, 1.0e-9
        assert_in_delta ibu.()[eq], at_1_0[eq] * 1.5, 1.0e-9
      end
    end
  end

  describe "version names (§9.2)" do
    test "a published version keeps its name: \"1.1 · Citra short\"; a default \"Draft n\" isn't kept",
         c do
      citra = new_draft(c.p["brewer1"], c.a.published.id, "Citra short")
      v = publish(c.p["brewer1"], citra["id"])

      assert %{"label" => "1.1", "name" => "Citra short", "display_label" => "1.1 · Citra short"} =
               v

      r = recipe(c.p["brewer1"], c.a.recipe.id)

      assert %{"label" => "1.1", "name" => "Citra short", "display_label" => "1.1 · Citra short"} =
               hd(r["published"])

      assert %{"label" => "1.0", "display_label" => "1.0", "name" => nil} =
               List.last(r["published"])

      {200, %{"data" => log}} =
        req(c.p["brewer1"], :get, "/api/brew_log?version_id=#{v["id"]}")

      assert log["header"]["version"] == "1.1 · Citra short"

      # Recipe A's own "Draft 1" publishes without a name.
      v = publish(c.p["brewer1"], c.a.draft.id)
      assert %{"label" => "1.2", "name" => nil, "display_label" => "1.2"} = v
    end

    test "names are unique per recipe across drafts and published versions, ignoring case", c do
      citra = new_draft(c.p["brewer1"], c.a.published.id, "Citra short")
      publish(c.p["brewer1"], citra["id"])

      assert {422, %{"errors" => %{"name" => [@taken]}}} =
               req(c.p["brewer1"], :post, "/api/recipe_versions/#{c.a.published.id}/drafts", %{
                 "name" => "citra SHORT"
               })

      # A draft renamed to it, either way.
      d = c.a.draft.id

      assert {422, %{"errors" => %{"name" => [@taken]}}} =
               write(c.p["brewer1"], :patch, "/api/recipe_versions/#{d}", d, %{
                 "name" => "CITRA short"
               })

      assert {422, %{"errors" => %{"name" => [@taken]}}} =
               rename(c.p["brewer1"], d, "Citra Short")

      # Another recipe may use it.
      other = new_draft(c.p["brewer1"], c.b.published.id, "Citra short")
      assert other["name"] == "Citra short"

      # The next default name skips a published "Draft 2".
      two = new_draft(c.p["brewer1"], c.a.published.id, "Keep me")
      assert {200, _} = rename(c.p["brewer1"], two["id"], "Draft 2")
      publish(c.p["brewer1"], two["id"])
      assert Recipes.next_draft_name(c.a.recipe.id) == "Draft 2"
      assert Repo.get!(Version, two["id"]).name == nil
    end

    test "rename any version, even a used one; a published name may be cleared, a draft's not",
         c do
      one = c.a.published.id
      brewed_on!(one, "41")

      assert {200, %{"data" => v}} = rename(c.p["brewer1"], one, "  Original  ")
      assert %{"label" => "1.0", "name" => "Original", "display_label" => "1.0 · Original"} = v

      assert {200, %{"data" => %{"name" => nil, "display_label" => "1.0"}}} =
               rename(c.p["breweryMgr"], one, " ")

      # Lock version untouched: an open editor keeps its place.
      d = c.a.draft.id
      before = lock(d)
      assert {200, %{"data" => %{"name" => "Try 152"}}} = rename(c.p["owner"], d, "Try 152")
      assert lock(d) == before

      assert {422, %{"errors" => %{"name" => ["can't be blank"]}}} = rename(c.p["brewer1"], d, "")

      assert {422, %{"errors" => %{"name" => [_]}}} =
               rename(c.p["brewer1"], d, String.duplicate("x", 61))

      assert {404, _} = rename(c.p["brewer1"], 999_999, "x")
    end

    test "a retired recipe's versions can't be renamed", c do
      {200, _} =
        req(c.p["brewer1"], :patch, "/api/recipes/#{c.a.recipe.id}", %{"status" => "retired"})

      assert {422, %{"errors" => %{"base" => [sentence]}}} =
               rename(c.p["brewer1"], c.a.published.id, "Original")

      assert sentence == Recipes.retired_message()
      assert Repo.get!(Version, c.a.published.id).name == nil
    end
  end

  describe "delete a version (§9.3, L14)" do
    test "the latest: gone with its lines, a note, and its number is taken again", c do
      d = new_draft(c.p["brewer1"], c.a.published.id, "Citra short")
      v = publish(c.p["brewer1"], d["id"])
      assert v["label"] == "1.1"
      assert Repo.aggregate(from(l in Line, where: l.version_id == ^v["id"]), :count) > 0

      assert {204, nil} = delete_version(c.p["brewer1"], v["id"])
      refute Repo.get(Version, v["id"])
      assert Repo.aggregate(from(l in Line, where: l.version_id == ^v["id"]), :count) == 0

      r = recipe(c.p["brewer1"], c.a.recipe.id)
      assert Enum.map(r["published"], & &1["label"]) == ["1.0"]
      name = c.p["brewer1"].name
      assert [%{"text" => text}] = r["notes"]
      assert text == "1.1 deleted by #{name}, #{today()}"

      # The name is free again, and the next minor publish is 1.1.
      d2 = new_draft(c.p["brewer1"], c.a.published.id, "Citra short")
      assert publish(c.p["brewer1"], d2["id"])["label"] == "1.1"
    end

    test "an older one leaves a gap; drafts based on it keep its base", c do
      one_one = publish(c.p["brewer1"], new_draft(c.p["brewer1"], c.a.published.id, "A")["id"])
      one_two = publish(c.p["brewer1"], new_draft(c.p["brewer1"], one_one["id"], "B")["id"])
      one_three = publish(c.p["brewer1"], new_draft(c.p["brewer1"], one_two["id"], "C")["id"])
      assert one_three["label"] == "1.3"

      from_two = new_draft(c.p["brewer1"], one_two["id"], "From 1.2")

      assert {204, nil} = delete_version(c.p["breweryMgr"], one_two["id"])
      assert labels(c.p["brewer1"], c.a.recipe.id) == ["1.3", "1.1", "1.0"]

      # D68 gap 10: the draft's base is now 1.2's base (1.1).
      assert Repo.get!(Version, from_two["id"]).based_on_version_id == one_one["id"]
      assert Repo.get!(Version, one_three["id"]).based_on_version_id == one_one["id"]

      assert publish(c.p["brewer1"], from_two["id"])["label"] == "1.4"
      notes = recipe(c.p["brewer1"], c.a.recipe.id)["notes"]
      assert [%{"text" => "1.2 deleted by " <> _}] = notes
    end

    test "a used version is refused, naming the batches (#41, P-numbers); no note", c do
      one = c.a.published.id
      # Another version, so 1.0 isn't the only one even without the draft.
      publish(c.p["brewer1"], new_draft(c.p["brewer1"], one, "Spare")["id"])

      brewed_on!(one, "44")
      brewed_on!(one, "41")

      template = ProductionFixtures.ale_template!("[TEST] D67 ale")
      brand = ProductionFixtures.brand!("[TEST] D67 planned")
      planned = ProductionFixtures.plan!(brand, template, Date.add(RockcutApi.Tasks.today(), 30))
      Repo.insert!(%BrewTurn{batch_id: planned.id, recipe_version_id: one, turn_number: 1})
      pnum = RockcutApi.Production.Batches.p_numbers()[planned.id]
      assert pnum =~ ~r/^P\d+$/

      assert {422, %{"errors" => %{"base" => [sentence]}}} = delete_version(c.p["brewer1"], one)
      assert sentence == "Used by #41, #44, #{pnum}: change their recipe to delete it"
      assert Repo.get(Version, one)
      assert Recipes.used_by(one) == ["#41", "#44", pnum]
      assert Repo.aggregate(Note, :count) == 0
    end

    test "the recipe's only version is refused: retire it instead", c do
      assert {422, %{"errors" => %{"base" => [sentence]}}} =
               delete_version(c.p["brewer1"], c.b.published.id)

      assert sentence == "This is the recipe's only version. Retire the recipe instead."
      assert Repo.get(Version, c.b.published.id)
    end

    test "a draft goes through Discard; Discard never removes a published version", c do
      assert {422, %{"errors" => %{"base" => [sentence]}}} =
               delete_version(c.p["brewer1"], c.a.draft.id)

      assert sentence == "Draft 1 is a draft. Use Discard draft to remove it."

      one = c.a.published.id

      assert {422,
              %{
                "errors" => %{
                  "base" => ["Version 1.0 is published. Make a new draft to change it."]
                }
              }} =
               write(c.p["brewer1"], :delete, "/api/recipe_versions/#{one}", one)

      assert {404, _} = delete_version(c.p["brewer1"], 999_999)
    end

    test "a retired recipe's versions can't be deleted", c do
      v = publish(c.p["brewer1"], c.a.draft.id)

      {200, _} =
        req(c.p["owner"], :patch, "/api/recipes/#{c.a.recipe.id}", %{"status" => "retired"})

      assert {422, %{"errors" => %{"base" => [sentence]}}} = delete_version(c.p["owner"], v["id"])
      assert sentence == Recipes.retired_message()
    end
  end

  describe "permissions (§11)" do
    test "rename and delete: Brewery members, managers and owners; no one else, no device", c do
      for {who, name} <- [
            {"brewer1", "By brewer"},
            {"breweryMgr", "By manager"},
            {"owner", "By owner"}
          ],
          do: assert({200, _} = rename(c.p[who], c.a.published.id, name), who)

      assert {403, _} = rename(c.p["bartender1"], c.a.published.id, "x")
      assert {403, _} = delete_version(c.p["bartender1"], c.a.published.id)

      for token <- [c.brew_token, c.tap_token] do
        assert {403, %{"error" => @shared}} =
                 dev(token, :put, "/api/recipe_versions/#{c.a.published.id}/name", %{
                   "name" => "x"
                 })

        assert {403, %{"error" => @shared}} =
                 dev(token, :delete, "/api/recipe_versions/#{c.a.published.id}/published")
      end

      # Each of the three may delete.
      for who <- ~w(brewer1 breweryMgr owner) do
        v = publish(c.p[who], new_draft(c.p[who], c.a.published.id, "Gone #{who}")["id"])
        assert {204, nil} = delete_version(c.p[who], v["id"]), who
      end

      assert Repo.get!(Version, c.a.published.id).name == "By owner"
    end
  end
end
