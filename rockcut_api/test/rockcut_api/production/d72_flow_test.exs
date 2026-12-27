defmodule RockcutApi.Production.D72FlowTest do
  @moduledoc """
  D72 Stop 4 (spec §10, decisions 31–32, L15):

    * **Check off now** from the turn screen is the Gantt's check-off
      (`POST /api/production/steps/:id/complete`): the Brew day step checked
      as today, the batch Fermenting; a late brew asks its move question
      first; Undo takes it back. The brewhouse device does it with a staff
      code (422 `staff_code_required` without one).
    * The turn payload's `brew_day_step` (`checked`, `day_finished`) and the
      batch page's `brew_day_unchecked` follow L15: only after the day's last
      turn is finished and while the step isn't checked.
    * **No brew record** cleared at Start: the marks go in Start's
      transaction; History and the batch Log keep the approval. Undo start
      puts them back (Stop 5, lead decision 3); with Brew day un-checked
      since, the batch is Planned and deletable.

  Made-up `[TEST]` recipes only.
  """
  use RockcutApiWeb.ConnCase, async: false

  import RockcutApi.PersonaFixtures, except: [reload: 1]
  import RockcutApi.ProductionFixtures

  alias RockcutApi.{AccountsFixtures, IngredientFixtures, RecipeFixtures, Recipes, Repo}
  alias RockcutApi.{StaffCodes, Tasks}
  alias RockcutApi.Brewing.Batch
  alias RockcutApi.Production.{BrewDay, Step, Steps}

  setup do
    p = personas(~w(owner breweryMgr brewer1 brewer2))
    c = IngredientFixtures.grain_catalog!()
    IngredientFixtures.stocked_lot!(c.product, ~D[2026-01-05], "2000", "G-1")
    brand = brand!("[TEST] Flow brand")
    recipe = RecipeFixtures.recipe!(brand, %{name: "[TEST] Flow"})
    draft = RecipeFixtures.version!(recipe)

    RecipeFixtures.line!(draft, %{
      section: "grist",
      product_id: c.product.id,
      amount: 100,
      amount_text: "100",
      unit: "lb",
      use: "mash"
    })

    {:ok, v} = Recipes.publish(draft.id, "minor", p["owner"])
    {:ok, _} = StaffCodes.set(p["brewer1"], "1111", p["breweryMgr"])

    %{p: p, user: p["brewer1"], brand: brand, v: v, template: ale_template!()}
  end

  defp plan(ctx, brew_on, turns \\ "1") do
    plan!(ctx.brand, ctx.template, brew_on, %{
      "recipe_version_id" => ctx.v.id,
      "turns" => turns,
      "volume_bbl" => "14"
    })
  end

  defp base(batch, n \\ 1), do: "/api/production/batches/#{batch.id}/turns/#{n}"

  defp brewed!(ctx, batch, n \\ 1) do
    call(ctx.user, :post, base(batch, n) <> "/start", %{}) |> json_response(200)
    call(ctx.user, :post, base(batch, n) <> "/finish", %{}) |> json_response(200)
  end

  defp page(ctx, batch),
    do:
      call(ctx.user, :get, "/api/production/batches/#{batch.id}/page")
      |> json_response(200)
      |> Map.fetch!("data")

  describe "the L15 line" do
    test "only after the day's last turn is finished, and until the step is checked", ctx do
      batch = plan(ctx, Tasks.today(), "2")
      call(ctx.user, :post, base(batch, 1) <> "/start", %{}) |> json_response(200)

      s = call(ctx.user, :get, base(batch, 1)) |> json_response(200)
      assert %{"checked" => false, "day_finished" => false} = s["data"]["brew_day_step"]
      assert page(ctx, batch)["batch"]["brew_day_unchecked"] == []

      call(ctx.user, :post, base(batch, 1) <> "/finish", %{}) |> json_response(200)
      s = call(ctx.user, :get, base(batch, 1)) |> json_response(200)
      # Turn 2 is still to brew.
      assert s["data"]["brew_day_step"]["day_finished"] == false
      assert page(ctx, batch)["batch"]["brew_day_unchecked"] == []

      brewed!(ctx, batch, 2)
      s = call(ctx.user, :get, base(batch, 2)) |> json_response(200)
      step = s["data"]["brew_day_step"]
      assert %{"checked" => false, "day_finished" => true, "name" => "Brew day"} = step

      assert [%{"step_id" => id, "name" => "Brew day"}] =
               page(ctx, batch)["batch"]["brew_day_unchecked"]

      assert id == step["id"]

      call(ctx.user, :post, "/api/production/steps/#{id}/complete", %{}) |> json_response(200)
      s = call(ctx.user, :get, base(batch, 2)) |> json_response(200)
      assert s["data"]["brew_day_step"]["checked"] == true
      assert page(ctx, batch)["batch"]["brew_day_unchecked"] == []
    end
  end

  describe "Check off now (the Gantt's check-off from the turn screen)" do
    test "today: checked as today, the batch Fermenting; Undo takes it back", ctx do
      batch = plan(ctx, Tasks.today())
      brewed!(ctx, batch)

      step_id =
        (call(ctx.user, :get, base(batch)) |> json_response(200))["data"]["brew_day_step"]["id"]

      preview =
        call(ctx.user, :post, "/api/production/steps/#{step_id}/complete", %{
          done_on: Date.to_iso8601(Tasks.today()),
          preview: true
        })
        |> json_response(200)

      # On its day: no question.
      assert preview["data"]["preview"]["move"] == nil
      assert preview["data"]["preview"]["needs_no_record"] == false

      body =
        call(ctx.user, :post, "/api/production/steps/#{step_id}/complete", %{
          done_on: Date.to_iso8601(Tasks.today())
        })
        |> json_response(200)

      assert Repo.get!(Step, step_id).done_on == Tasks.today()
      assert Repo.get!(Batch, batch.id).status == "fermenting"

      call(ctx.user, :post, "/api/production/undo/#{body["undo_token"]}", %{})
      |> json_response(200)

      assert Repo.get!(Step, step_id).done_on == nil
      assert Repo.get!(Batch, batch.id).status == "brewing"
    end

    test "a late brew asks its question first", ctx do
      batch = plan(ctx, Date.add(Tasks.today(), -2))
      brewed!(ctx, batch)

      step_id =
        (call(ctx.user, :get, base(batch)) |> json_response(200))["data"]["brew_day_step"]["id"]

      path = "/api/production/steps/#{step_id}/complete"
      today = Date.to_iso8601(Tasks.today())

      preview =
        call(ctx.user, :post, path, %{done_on: today, preview: true}) |> json_response(200)

      assert preview["data"]["preview"]["move"]["days"] == 2

      assert %{"error" => "answer_required"} =
               call(ctx.user, :post, path, %{done_on: today}) |> json_response(422)

      call(ctx.user, :post, path, %{done_on: today, answer: "move_all"}) |> json_response(200)
      assert Repo.get!(Step, step_id).done_on == Tasks.today()
    end

    test "the brewhouse device: with a staff code, yes; without, 422 staff_code_required",
         ctx do
      device = AccountsFixtures.device_fixture(%{home: "brewery", name: "Brewhouse"})
      token = AccountsFixtures.device_token_fixture(device, "Brewhouse Tab")
      batch = plan(ctx, Tasks.today())
      brewed!(ctx, batch)

      step_id =
        (call(ctx.user, :get, base(batch)) |> json_response(200))["data"]["brew_day_step"]["id"]

      path = "/api/production/steps/#{step_id}/complete"

      assert %{"error" => "staff_code_required"} =
               call_device(token, :post, path, %{}) |> json_response(422)

      body = call_device(token, :post, path, %{staff_code: "1111"}) |> json_response(200)
      assert body["recorded_as"] == ctx.user.name
      step = Repo.get!(Step, step_id)
      assert step.done_on == Tasks.today() and step.done_on_device_id == device.id
    end
  end

  describe "No brew record cleared at Start (decision 32)" do
    test "Start turn 1 clears the marks; History and the Log keep the approval", ctx do
      batch = plan(ctx, Tasks.today())
      brew = named(batch, "Brew day")

      {:ok, _} =
        Steps.complete(
          brew.id,
          %{"no_brew_record" => true, "batch_number" => "4801"},
          ctx.p["breweryMgr"]
        )

      assert BrewDay.no_record?(batch.id)
      assert page(ctx, batch)["batch"]["no_brew_record"] == true

      s = call(ctx.user, :post, base(batch) <> "/start", %{}) |> json_response(200)
      refute BrewDay.no_record?(batch.id)
      assert s["data"]["batch"]["no_brew_record"] == false

      today = Tasks.today()

      sentence =
        "No brew record approved by #{ctx.p["breweryMgr"].name} on " <>
          "#{today.month}/#{today.day}/#{today.year}, later brewed turn 1"

      assert sentence in Enum.map(s["data"]["history"], & &1["text"])

      p = page(ctx, batch)
      assert p["batch"]["no_brew_record"] == false
      assert sentence in Enum.map(p["log"], & &1["text"])

      history =
        call(ctx.user, :get, "/api/production/batches/#{batch.id}/history")
        |> json_response(200)
        |> Map.fetch!("data")
        |> Enum.map(& &1["text"])

      assert sentence in history

      # Stop 5 (lead decision 3): Undo start puts the marks back.
      t = Repo.get_by!(RockcutApi.Brewing.BrewTurn, batch_id: batch.id, turn_number: 1)

      u =
        call(ctx.user, :post, base(batch) <> "/undo_start", %{lock_version: t.lock_version})
        |> json_response(200)

      assert BrewDay.no_record?(batch.id)
      step = Repo.get!(Step, brew.id)
      assert step.no_brew_record_by_id == ctx.p["breweryMgr"].id
      assert Repo.get!(Batch, batch.id).status == "fermenting"
      assert Repo.get!(Batch, batch.id).batch_number == "4801"

      assert "Undid the start; No brew record marks restored" in Enum.map(
               u["data"]["history"],
               & &1["text"]
             )

      assert "Turn 1: start undone; No brew record marks restored" in batch_history(ctx, batch)

      # A second Start clears them again.
      t = Repo.get_by!(RockcutApi.Brewing.BrewTurn, batch_id: batch.id, turn_number: 1)

      call(ctx.user, :post, base(batch) <> "/start", %{lock_version: t.lock_version})
      |> json_response(200)

      refute BrewDay.no_record?(batch.id)

      # And Undo start again, then the batch cleans up: un-check Brew day, delete.
      t = Repo.get_by!(RockcutApi.Brewing.BrewTurn, batch_id: batch.id, turn_number: 1)

      call(ctx.user, :post, base(batch) <> "/undo_start", %{lock_version: t.lock_version})
      |> json_response(200)

      assert BrewDay.no_record?(batch.id)

      call(ctx.p["breweryMgr"], :post, "/api/production/steps/#{brew.id}/uncomplete", %{})
      |> json_response(200)

      assert Repo.get!(Batch, batch.id).status == "planned"
      call(ctx.user, :delete, "/api/production/batches/#{batch.id}") |> json_response(200)
    end

    test "the stuck path: start, un-check Brew day, Undo start → Planned and deletable", ctx do
      batch = plan(ctx, Tasks.today())
      brew = named(batch, "Brew day")

      {:ok, _} =
        Steps.complete(
          brew.id,
          %{"no_brew_record" => true, "batch_number" => "4802"},
          ctx.p["breweryMgr"]
        )

      call(ctx.user, :post, base(batch) <> "/start", %{}) |> json_response(200)

      call(ctx.p["breweryMgr"], :post, "/api/production/steps/#{brew.id}/uncomplete", %{})
      |> json_response(200)

      assert Repo.get!(Batch, batch.id).status == "brewing"
      t = Repo.get_by!(RockcutApi.Brewing.BrewTurn, batch_id: batch.id, turn_number: 1)

      u =
        call(ctx.user, :post, base(batch) <> "/undo_start", %{lock_version: t.lock_version})
        |> json_response(200)

      # Brew day isn't checked, so there is no approval to put back.
      refute BrewDay.no_record?(batch.id)
      assert "Undid the start" in Enum.map(u["data"]["history"], & &1["text"])
      b = Repo.get!(Batch, batch.id)
      assert b.status == "planned" and is_nil(b.batch_number)
      call(ctx.user, :delete, "/api/production/batches/#{batch.id}") |> json_response(200)
    end
  end

  describe "Stop 6f gap 37: no Undo start once Brew day is checked off" do
    defp check_off!(ctx, batch) do
      step_id =
        (call(ctx.user, :get, base(batch)) |> json_response(200))["data"]["brew_day_step"]["id"]

      call(ctx.user, :post, "/api/production/steps/#{step_id}/complete", %{
        done_on: Date.to_iso8601(Tasks.today())
      })
      |> json_response(200)

      step_id
    end

    defp undo(user, batch, n) do
      t = Repo.get_by!(RockcutApi.Brewing.BrewTurn, batch_id: batch.id, turn_number: n)
      call(user, :post, base(batch, n) <> "/undo_start", %{lock_version: t.lock_version})
    end

    defp refused(n),
      do:
        "Brew day is checked off, so turn #{n}'s start can't be undone. " <>
          "Mark Brew day not done on Brewery → Production first."

    test "1 turn: refused with a sentence, the menu says so; after Mark not done, allowed",
         ctx do
      batch = plan(ctx, Tasks.today())
      brewed!(ctx, batch)
      step_id = check_off!(ctx, batch)

      s = call(ctx.p["breweryMgr"], :get, base(batch)) |> json_response(200)
      assert s["data"]["undo_start_refused"] == refused(1)

      body = undo(ctx.p["breweryMgr"], batch, 1) |> json_response(422)
      assert body["errors"]["base"] == [refused(1)]
      assert Repo.get!(Batch, batch.id).status == "fermenting"

      # Marked not done: the batch is brewing again and the start can be undone.
      call(ctx.p["breweryMgr"], :post, "/api/production/steps/#{step_id}/uncomplete", %{})
      |> json_response(200)

      s = call(ctx.p["breweryMgr"], :get, base(batch)) |> json_response(200)
      assert s["data"]["undo_start_refused"] == nil
      undo(ctx.p["breweryMgr"], batch, 1) |> json_response(200)
      assert Repo.get!(Batch, batch.id).status == "planned"
    end

    test "2 turns: the day's last turn refused after the check-off, allowed before", ctx do
      batch = plan(ctx, Tasks.today(), "2")
      brewed!(ctx, batch, 1)
      brewed!(ctx, batch, 2)

      # Finished, Brew day not checked off yet: as before.
      s = call(ctx.p["breweryMgr"], :get, base(batch, 2)) |> json_response(200)
      assert s["data"]["undo_start_refused"] == nil

      check_off!(ctx, batch)

      for n <- [1, 2] do
        body = undo(ctx.p["breweryMgr"], batch, n) |> json_response(422)
        assert body["errors"]["base"] == [refused(n)]
      end

      assert Repo.get!(Batch, batch.id).status == "fermenting"

      assert Enum.all?(
               RockcutApi.Production.BrewTurns.list(batch.id),
               &(&1.status == "finished")
             )
    end

    test "the brewhouse device: refused with a Brewery manager's code, on screen too", ctx do
      {:ok, _} = StaffCodes.set(ctx.p["breweryMgr"], "3333", ctx.p["breweryMgr"])
      device = AccountsFixtures.device_fixture(%{home: "brewery", name: "Brewhouse"})
      token = AccountsFixtures.device_token_fixture(device, "Brewhouse Tab")
      batch = plan(ctx, Tasks.today())
      brewed!(ctx, batch)
      check_off!(ctx, batch)

      s = call_device(token, :get, base(batch)) |> json_response(200)
      assert s["data"]["undo_start_refused"] == refused(1)

      t = Repo.get_by!(RockcutApi.Brewing.BrewTurn, batch_id: batch.id, turn_number: 1)

      body =
        call_device(token, :post, base(batch) <> "/undo_start", %{
          staff_code: "3333",
          lock_version: t.lock_version
        })
        |> json_response(422)

      assert body["errors"]["base"] == [refused(1)]
      assert Repo.get!(Batch, batch.id).status == "fermenting"
    end
  end

  describe "Stop 6g gap 39: the Brewery task list follows Start and Undo start's numbers" do
    # Every linked task whose stored title isn't what `TaskLink` would make now.
    defp stale_tasks do
      import Ecto.Query, only: [from: 2]

      for t <- Repo.all(from(t in RockcutApi.Tasks.Task, where: not is_nil(t.production_step_id))),
          want = RockcutApi.Production.TaskLink.want(Repo.get!(Step, t.production_step_id)),
          want == nil or t.title != want.title,
          do: {t.title, want && want.title}
    end

    defp brew_day_title(batch) do
      import Ecto.Query, only: [from: 2]

      Repo.one!(
        from(t in RockcutApi.Tasks.Task,
          join: s in Step,
          on: s.id == t.production_step_id,
          join: st in assoc(s, :step_type),
          where: s.batch_id == ^batch.id and st.behavior == "brew",
          select: t.title
        )
      )
    end

    test "Start numbers the batch and Undo start frees it: every batch's task at once", ctx do
      a = plan(ctx, Tasks.today())
      b = plan(ctx, Date.add(Tasks.today(), 1))
      RockcutApi.Production.TaskLink.sync!()
      assert brew_day_title(a) =~ "[TEST] Flow brand P1 · "
      assert brew_day_title(b) =~ "[TEST] Flow brand P2 · "

      call(ctx.user, :post, base(a) <> "/start", %{}) |> json_response(200)
      n = Repo.get!(Batch, a.id).batch_number
      assert brew_day_title(a) =~ "[TEST] Flow brand ##{n} · "
      # B is renumbered P2 → P1 by A's start.
      assert brew_day_title(b) =~ "[TEST] Flow brand P1 · "
      assert stale_tasks() == []

      undo(ctx.user, a, 1) |> json_response(200)
      assert Repo.get!(Batch, a.id).batch_number == nil
      assert brew_day_title(a) =~ "[TEST] Flow brand P1 · "
      assert brew_day_title(b) =~ "[TEST] Flow brand P2 · "
      assert stale_tasks() == []
    end
  end

  defp batch_history(ctx, batch) do
    call(ctx.user, :get, "/api/production/batches/#{batch.id}/history")
    |> json_response(200)
    |> Map.fetch!("data")
    |> Enum.map(& &1["text"])
  end
end
