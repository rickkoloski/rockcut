defmodule RockcutApiWeb.D67BatchRecipeTest do
  @moduledoc """
  D67 Stop 2 (spec §4, §11, L13) at the API: the recipe on a batch through
  Plan and the Gantt's batch PATCH (JSON, Undo, History), the brewhouse
  device with and without a staff code (other devices 403), the old Edit
  Batch, and Publish → Move batches (the list Publish answers, the move,
  its refusals in one transaction). Made-up `[TEST]` recipes (target yield
  7 bbl).
  """
  use RockcutApiWeb.ConnCase, async: false

  import RockcutApi.PersonaFixtures
  import RockcutApi.ProductionFixtures
  import Ecto.Query, only: [from: 2]

  alias RockcutApi.{AccountsFixtures, RecipeFixtures, Recipes, Repo, StaffCodes, Tasks}
  alias RockcutApi.Brewing.Batch
  alias RockcutApi.Production.{BatchHistory, Batches}
  alias RockcutApi.Recipes.Version

  setup do
    p = personas(~w(owner breweryMgr brewer1 bartender1))
    {:ok, _} = StaffCodes.set(p["brewer1"], "1111", p["breweryMgr"])
    {:ok, _} = StaffCodes.set(p["bartender1"], "3333", p["owner"])

    brewhouse = AccountsFixtures.device_fixture(%{home: "brewery", name: "Brewhouse"})
    brew_token = AccountsFixtures.device_token_fixture(brewhouse, "Brewhouse Tab")
    {_taproom, tap_token} = taproom_device()

    brand = brand!("[TEST] Brand A")
    recipe = RecipeFixtures.recipe!(brand, %{name: "[TEST] Recipe A"})
    v10 = published!(recipe, p["breweryMgr"])

    %{
      p: p,
      brewhouse: brewhouse,
      brew_token: brew_token,
      tap_token: tap_token,
      template: ale_template!(),
      fv: tank!("FV9"),
      brand: brand,
      recipe: recipe,
      v10: v10
    }
  end

  defp published!(recipe, user, attrs \\ %{}) do
    v = RecipeFixtures.version!(recipe, attrs)
    {:ok, v} = Recipes.publish(v.id, "minor", user)
    v
  end

  defp iso(offset), do: Date.to_iso8601(Date.add(Tasks.today(), offset))

  defp req(conn) do
    {conn.status, if(conn.resp_body in ["", nil], do: nil, else: Jason.decode!(conn.resp_body))}
  end

  defp plan(ctx, extra \\ %{}) do
    {201, %{"data" => %{"batches" => [b]}}} =
      call(
        ctx.p["brewer1"],
        :post,
        "/api/production/batches",
        Map.merge(
          %{
            brand_id: ctx.brand.id,
            template_id: ctx.template.id,
            brew_on: iso(5),
            volume_bbl: "14",
            tank_ids: [ctx.fv.id]
          },
          extra
        )
      )
      |> req()

    b
  end

  defp patch_batch(user, id, body),
    do: req(call(user, :patch, "/api/production/batches/#{id}", body))

  defp row(id), do: Repo.get!(Batch, id)

  defp brewed!(id, number),
    do:
      Repo.update_all(from(x in Batch, where: x.id == ^id),
        set: [status: "fermenting", batch_number: number]
      )

  describe "Plan and the batch dialog" do
    test "Plan takes the brand's default; the JSON shows recipe, turns and target yield", ctx do
      b = plan(ctx)

      assert %{
               "recipe_version_id" => id,
               "recipe_label" => "[TEST] Recipe A 1.0",
               "recipe_version_label" => "1.0",
               "turns" => 2,
               "day_one_turns" => nil,
               "turns_by_day" => [2, 0],
               "target_yield_bbl" => 7.0,
               "recipe_editable" => true,
               "recipe_from_parent" => false
             } = b

      assert id == ctx.v10.id

      # Reload: same.
      {200, %{"data" => sched}} =
        req(call(ctx.p["brewer1"], :get, "/api/production/schedule"))

      assert %{"recipe_label" => "[TEST] Recipe A 1.0", "turns" => 2} =
               Enum.find(sched["batches"], &(&1["id"] == b["id"]))
    end

    test "a two-day brew shows its split", ctx do
      b = plan(ctx, %{volume_bbl: "21", brew_two_days: true})
      assert %{"turns" => 3, "turns_by_day" => [2, 1]} = b

      {200, %{"data" => %{"batches" => [b]}}} =
        patch_batch(ctx.p["brewer1"], b["id"], %{day_one_turns: 1})

      assert %{"day_one_turns" => 1, "turns_by_day" => [1, 2]} = b
    end

    test "a change is undone with its History line", ctx do
      b = plan(ctx)

      {200, %{"undo_token" => token}} = patch_batch(ctx.p["brewer1"], b["id"], %{turns: 3})
      assert row(b["id"]).turns == 3

      {200, %{"data" => lines}} =
        req(call(ctx.p["brewer1"], :get, "/api/production/batches/#{b["id"]}/history"))

      assert [%{"text" => "Turns 2 → 3", "by" => by, "on_device" => nil}] = lines
      assert by == ctx.p["brewer1"].name

      {200, _} = req(call(ctx.p["brewer1"], :post, "/api/production/undo/#{token}"))
      assert row(b["id"]).turns == 2
      assert BatchHistory.list(b["id"]) == []
    end

    test "a brand change through the dialog takes the new brand's default", ctx do
      b = plan(ctx)
      other = brand!("[TEST] Brand B")
      bv = published!(RecipeFixtures.recipe!(other, %{name: "[TEST] Recipe B"}), ctx.p["owner"])

      {200, %{"data" => %{"batches" => [b]}}} =
        patch_batch(ctx.p["brewer1"], b["id"], %{brand_id: other.id})

      assert b["recipe_version_id"] == bv.id
      assert b["recipe_label"] == "[TEST] Recipe B 1.0"
    end

    test "QA gap 1: a brand change's History has the recipe and the turns reset; its Undo restores brand, recipe, turns and day split",
         ctx do
      b = plan(ctx, %{turns: 3, brew_two_days: true, day_one_turns: 1})
      before = row(b["id"])
      assert {before.turns, before.day_one_turns} == {3, 1}
      none = brand!("[TEST] Brand no recipe")

      {200, %{"undo_token" => token}} =
        patch_batch(ctx.p["brewer1"], b["id"], %{brand_id: none.id})

      assert is_binary(token)
      after_ = row(b["id"])
      assert {after_.brand_id, after_.recipe_version_id, after_.turns} == {none.id, nil, nil}

      texts = Enum.map(BatchHistory.list(b["id"]), & &1.text)
      assert "Turns 3 → none" in texts
      assert Enum.any?(texts, &(&1 =~ "→ none" and &1 =~ "Recipe:"))

      {200, _} = req(call(ctx.p["brewer1"], :post, "/api/production/undo/#{token}"))
      back = row(b["id"])

      assert {back.brand_id, back.recipe_version_id, back.turns, back.day_one_turns,
              back.brew_two_days} ==
               {before.brand_id, before.recipe_version_id, 3, 1, before.brew_two_days}

      assert BatchHistory.list(b["id"]) == []

      # Back to a brand with a recipe: its default and default turns (14 / 7 = 2), both lines.
      {200, _} = patch_batch(ctx.p["brewer1"], b["id"], %{brand_id: none.id})
      {200, _} = patch_batch(ctx.p["brewer1"], b["id"], %{brand_id: ctx.brand.id})
      texts = Enum.map(BatchHistory.list(b["id"]), & &1.text)
      assert "Turns none → 2" in texts
      assert Enum.any?(texts, &(&1 =~ "Recipe: none →"))
    end

    test "QA gap 10: the recipe names its planned batches (Retire asks first); a retired recipe's batch keeps it",
         ctx do
      a = plan(ctx)
      b = plan(ctx, %{brew_on: iso(9)})
      x = plan(ctx, %{brew_on: iso(12), pencilled: true})
      read = fn -> req(call(ctx.p["brewer1"], :get, "/api/recipes/#{ctx.recipe.id}")) end

      {200, %{"data" => %{"planned_batches" => labels}}} = read.()
      assert [pa, pb, px] = labels
      assert pa =~ ~r/^P\d+$/ and pb =~ ~r/^P\d+$/ and px =~ ~r/^X\d+$/

      # Brewed batches aren't planned: not named.
      brewed!(b["id"], "4310")
      {200, %{"data" => %{"planned_batches" => [^pa, ^px]}}} = read.()

      {200, _} =
        req(call(ctx.p["owner"], :patch, "/api/recipes/#{ctx.recipe.id}", %{status: "retired"}))

      # The batch keeps the retired version, and its JSON still names it.
      {200, %{"data" => %{"batches" => [again]}}} =
        patch_batch(ctx.p["brewer1"], a["id"], %{turns: 3})

      assert again["recipe_version_id"] == ctx.v10.id
      assert again["recipe_label"] =~ "1.0"
      assert again["recipe_retired"] == true
      assert x["id"] != a["id"]
    end

    test "QA gap 8: two people on one batch: the stale save is a 409 with a sentence and loses nothing",
         ctx do
      b = plan(ctx)
      v11 = published!(ctx.recipe, ctx.p["owner"])
      opened = b["lock_version"]
      assert is_integer(opened)

      # brewer1 saves 1.1; breweryMgr's dialog still shows 1.0 and saves Turns 3.
      {200, %{"data" => %{"batches" => [after1]}}} =
        patch_batch(ctx.p["brewer1"], b["id"], %{recipe_version_id: v11.id, lock_version: opened})

      assert after1["lock_version"] > opened

      assert {409, %{"errors" => %{"base" => [sentence]}}} =
               patch_batch(ctx.p["breweryMgr"], b["id"], %{
                 recipe_version_id: ctx.v10.id,
                 turns: 3,
                 lock_version: opened
               })

      assert sentence == Batches.stale_message()
      assert {row(b["id"]).recipe_version_id, row(b["id"]).turns} == {v11.id, 2}
      assert Enum.count(BatchHistory.list(b["id"])) == 1

      # With the current version it saves.
      {200, _} =
        patch_batch(ctx.p["breweryMgr"], b["id"], %{
          turns: 3,
          lock_version: after1["lock_version"]
        })

      assert row(b["id"]).turns == 3

      # The old Edit Batch the same way.
      now = row(b["id"]).lock_version

      assert {409, %{"errors" => %{"base" => [_]}}} =
               req(
                 call(ctx.p["brewer1"], :put, "/api/batches/#{b["id"]}", %{
                   notes: "x",
                   lock_version: now - 1
                 })
               )

      assert {200, %{"data" => %{"lock_version" => later}}} =
               req(
                 call(ctx.p["brewer1"], :put, "/api/batches/#{b["id"]}", %{
                   notes: "x",
                   lock_version: now
                 })
               )

      assert later > now
    end

    test "QA gap 8: writes without a version (a volume, an Undo) still bump it; a bump alone never stales an Undo",
         ctx do
      b = plan(ctx)
      v0 = row(b["id"]).lock_version

      # A write without a version (the volume, as Set volume without one) bumps it.
      {200, _} = patch_batch(ctx.p["brewer1"], b["id"], %{volume_bbl: "15"})
      v1 = row(b["id"]).lock_version
      assert v1 > v0

      {200, %{"undo_token" => token}} = patch_batch(ctx.p["brewer1"], b["id"], %{turns: 3})
      assert row(b["id"]).lock_version > v1

      # A bump alone (another write's) doesn't make the Undo stale; the Undo bumps again.
      {:ok, _} = Repo.transaction(fn -> Batches.bump_versions!([b["id"]]) end)
      v2 = row(b["id"]).lock_version
      {200, _} = req(call(ctx.p["brewer1"], :post, "/api/production/undo/#{token}"))
      assert row(b["id"]).turns == 2
      assert row(b["id"]).lock_version > v2

      # Nothing changed: no bump.
      v3 = row(b["id"]).lock_version
      {200, _} = patch_batch(ctx.p["brewer1"], b["id"], %{turns: 2})
      assert row(b["id"]).lock_version == v3

      # A bad version is a 422.
      assert {422, _} = patch_batch(ctx.p["brewer1"], b["id"], %{turns: 3, lock_version: "x"})
    end

    test "a refusal is a 422 sentence and changes nothing", ctx do
      b = plan(ctx)
      draft = RecipeFixtures.version!(ctx.recipe)

      assert {422, %{"errors" => %{"base" => [s]}}} =
               patch_batch(ctx.p["brewer1"], b["id"], %{
                 recipe_version_id: draft.id,
                 volume_bbl: "15"
               })

      assert s =~ "is a draft"
      assert row(b["id"]).recipe_version_id == ctx.v10.id
      assert Decimal.equal?(row(b["id"]).volume_bbl, 14)
    end

    test "someone outside the Brewery can't set it", ctx do
      b = plan(ctx)
      assert {403, _} = patch_batch(ctx.p["bartender1"], b["id"], %{turns: 3})

      assert {403, _} =
               req(call(ctx.p["bartender1"], :get, "/api/production/batches/#{b["id"]}/history"))
    end
  end

  describe "the brewhouse device (L13)" do
    test "sets turns with a staff code, recorded as the person on the device", ctx do
      b = plan(ctx)

      assert {422, %{"error" => "staff_code_required"}} =
               req(
                 call_device(ctx.brew_token, :patch, "/api/production/batches/#{b["id"]}", %{
                   turns: 3
                 })
               )

      assert row(b["id"]).turns == 2

      assert {200, %{"recorded_as" => name}} =
               req(
                 call_device(ctx.brew_token, :patch, "/api/production/batches/#{b["id"]}", %{
                   turns: 3,
                   staff_code: "1111"
                 })
               )

      assert name == ctx.p["brewer1"].name
      assert row(b["id"]).turns == 3

      assert [%{user_id: uid, device_id: did}] = BatchHistory.list(b["id"])
      assert {uid, did} == {ctx.p["brewer1"].id, ctx.brewhouse.id}

      # The device reads the History too.
      assert {200, %{"data" => [%{"on_device" => "Brewhouse"}]}} =
               req(
                 call_device(ctx.brew_token, :get, "/api/production/batches/#{b["id"]}/history")
               )
    end

    test "a Taproom person's code can't; another device is 403", ctx do
      b = plan(ctx)

      assert {422, %{"error" => "staff_code_not_allowed"}} =
               req(
                 call_device(ctx.brew_token, :patch, "/api/production/batches/#{b["id"]}", %{
                   turns: 3,
                   staff_code: "3333"
                 })
               )

      assert {403, _} =
               req(
                 call_device(ctx.tap_token, :patch, "/api/production/batches/#{b["id"]}", %{
                   turns: 3,
                   staff_code: "1111"
                 })
               )

      assert row(b["id"]).turns == 2
    end
  end

  describe "the old Edit Batch" do
    test "sets turns and the recipe with History; a brand change takes its default", ctx do
      b = plan(ctx)
      v11 = published!(ctx.recipe, ctx.p["owner"])

      {200, %{"data" => d}} =
        req(
          call(ctx.p["breweryMgr"], :put, "/api/batches/#{b["id"]}", %{
            brand_id: ctx.brand.id,
            status: "planned",
            recipe_version_id: v11.id,
            turns: 1
          })
        )

      assert %{"recipe_label" => "[TEST] Recipe A 1.1", "turns" => 1, "volume_bbl" => 14.0} = d

      assert Enum.map(BatchHistory.list(b["id"]), & &1.text) == [
               "Turns 2 → 1",
               "[TEST] Recipe A 1.0 → 1.1"
             ]

      none = brand!("[TEST] Brand none")

      {200, %{"data" => d}} =
        req(
          call(ctx.p["breweryMgr"], :put, "/api/batches/#{b["id"]}", %{
            brand_id: none.id,
            status: "planned"
          })
        )

      assert %{"recipe_version_id" => nil, "turns" => nil} = d
    end

    test "a brewed batch's recipe is read-only there too", ctx do
      b = plan(ctx)

      brewed!(b["id"], "7101")

      assert {422, %{"errors" => %{"base" => [s]}}} =
               req(
                 call(ctx.p["breweryMgr"], :put, "/api/batches/#{b["id"]}", %{
                   brand_id: ctx.brand.id,
                   status: "fermenting",
                   turns: 3
                 })
               )

      assert s =~ "has been brewed"
      assert row(b["id"]).turns == 2
    end
  end

  describe "Publish → Move batches (§4.3)" do
    setup ctx do
      p1 = plan(ctx)
      p2 = plan(ctx, %{brew_on: iso(9)})
      x1 = plan(ctx, %{brew_on: iso(7), pencilled: true})
      brewed = plan(ctx, %{brew_on: iso(2)})

      brewed!(brewed["id"], "7201")

      # On another recipe of the same brand: never listed.
      other = RecipeFixtures.recipe!(ctx.brand, %{name: "[TEST] Recipe A2", position: 5})
      ov = published!(other, ctx.p["owner"])
      elsewhere = plan(ctx, %{brew_on: iso(11), recipe_version_id: ov.id})

      draft = RecipeFixtures.version!(ctx.recipe, %{name: "Citra short"})

      Map.merge(ctx, %{
        p1: p1["id"],
        p2: p2["id"],
        x1: x1["id"],
        brewed: brewed["id"],
        elsewhere: elsewhere["id"],
        draft: draft
      })
    end

    defp publish(ctx) do
      {200, body} =
        req(
          call(ctx.p["brewer1"], :post, "/api/recipe_versions/#{ctx.draft.id}/publish", %{
            kind: "minor",
            lock_version: Repo.get!(Version, ctx.draft.id).lock_version
          })
        )

      body
    end

    defp move(user, ctx, ids),
      do:
        req(
          call(user, :post, "/api/recipe_versions/#{ctx.draft.id}/move_batches", %{batch_ids: ids})
        )

    test "Publish lists the unbrewed batches on earlier versions: planned, then pencilled", ctx do
      %{"data" => %{"label" => "1.1"}, "move_batches" => list} = publish(ctx)
      pn = Batches.p_numbers()

      assert Enum.map(list, &{&1["batch_id"], &1["label"], &1["pencilled"]}) == [
               {ctx.p1, pn[ctx.p1], false},
               {ctx.p2, pn[ctx.p2], false},
               {ctx.x1, pn[ctx.x1], true}
             ]

      assert %{"brand" => "[TEST] Brand A", "version_label" => "1.0", "brew_on" => _} = hd(list)
    end

    test "Move moves the ticked ones with History; the others stay", ctx do
      publish(ctx)
      assert {200, %{"data" => %{"moved" => [id]}}} = move(ctx.p["brewer1"], ctx, [ctx.p1])
      assert id == ctx.p1
      assert row(ctx.p1).recipe_version_id == ctx.draft.id
      assert row(ctx.p2).recipe_version_id == ctx.v10.id
      assert row(ctx.x1).recipe_version_id == ctx.v10.id
      assert row(ctx.p1).turns == 2
      # QA gap 8: a dialog open on the moved batch is stale now.
      assert row(ctx.p1).lock_version > row(ctx.p2).lock_version

      assert Enum.map(BatchHistory.list(ctx.p1), & &1.text) == [
               "[TEST] Recipe A 1.0 → 1.1 · Citra short"
             ]

      # Publishing again lists only what's still on an earlier version.
      assert {422, %{"errors" => %{"base" => [s]}}} = move(ctx.p["brewer1"], ctx, [ctx.p1])
      assert s =~ "is already on 1.1"
    end

    test "refusals name the batches and move none (one transaction)", ctx do
      publish(ctx)
      pn = Batches.p_numbers()

      assert {422, %{"errors" => %{"base" => [s]}}} =
               move(ctx.p["brewer1"], ctx, [ctx.p1, ctx.brewed])

      assert s == "#7201 is already brewed. Untick it and try again."

      assert {422, %{"errors" => %{"base" => [s]}}} =
               move(ctx.p["brewer1"], ctx, [ctx.p2, ctx.elsewhere])

      assert s == "#{pn[ctx.elsewhere]} is not on [TEST] Recipe A. Untick it and try again."
      assert row(ctx.p1).recipe_version_id == ctx.v10.id
      assert row(ctx.p2).recipe_version_id == ctx.v10.id

      assert {422, _} = move(ctx.p["brewer1"], ctx, [])
      assert {404, _} = move(ctx.p["brewer1"], ctx, [999_999])
    end

    test "a draft can't take batches; publishing with none asks nothing", ctx do
      assert {422, %{"errors" => %{"base" => [s]}}} = move(ctx.p["brewer1"], ctx, [ctx.p1])
      assert s == "Citra short is a draft. Publish it first."

      lone = RecipeFixtures.recipe!(brand!("[TEST] Brand C"), %{name: "[TEST] Recipe C"})
      d = RecipeFixtures.version!(lone)

      {200, %{"move_batches" => []}} =
        req(
          call(ctx.p["brewer1"], :post, "/api/recipe_versions/#{d.id}/publish", %{
            kind: "minor",
            lock_version: d.lock_version
          })
        )
    end

    test "who may move: the brewhouse device with a code; not the Taproom", ctx do
      publish(ctx)

      assert {422, %{"error" => "staff_code_required"}} =
               req(
                 call_device(
                   ctx.brew_token,
                   :post,
                   "/api/recipe_versions/#{ctx.draft.id}/move_batches",
                   %{
                     batch_ids: [ctx.p1]
                   }
                 )
               )

      assert {200, %{"recorded_as" => _}} =
               req(
                 call_device(
                   ctx.brew_token,
                   :post,
                   "/api/recipe_versions/#{ctx.draft.id}/move_batches",
                   %{
                     batch_ids: [ctx.p1],
                     staff_code: "1111"
                   }
                 )
               )

      assert [%{device_id: did}] = BatchHistory.list(ctx.p1)
      assert did == ctx.brewhouse.id

      assert {403, _} = move(ctx.p["bartender1"], ctx, [ctx.p2])

      assert {403, _} =
               req(
                 call_device(
                   ctx.tap_token,
                   :post,
                   "/api/recipe_versions/#{ctx.draft.id}/move_batches",
                   %{
                     batch_ids: [ctx.p2],
                     staff_code: "1111"
                   }
                 )
               )

      assert row(ctx.p2).recipe_version_id == ctx.v10.id
    end
  end
end
