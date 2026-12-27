defmodule RockcutApiWeb.FermentationControllerTest do
  @moduledoc """
  D69 Stop 1 (§11): the fermentation routes end to end. The brewhouse
  device checks a brewed batch's dry hop with a staff code ("· on
  Brewhouse"), the answer carries the lines and the step it checked off; a
  person corrects and un-checks; a stale lock_version is 409 with a
  sentence. Made-up `[TEST]` data.
  """
  use RockcutApiWeb.ConnCase, async: false

  import Ecto.Query, only: [from: 2]

  import RockcutApi.PersonaFixtures, except: [reload: 1]
  import RockcutApi.ProductionFixtures

  alias RockcutApi.{
    AccountsFixtures,
    IngredientFixtures,
    RecipeFixtures,
    Recipes,
    StaffCodes,
    Tasks
  }

  alias RockcutApi.Production.{BrewDay, Steps}

  setup do
    p = personas(~w(owner breweryMgr brewer1))
    c = IngredientFixtures.grain_catalog!()
    h = IngredientFixtures.hop_catalog!(c)
    IngredientFixtures.hop_lot!(h.hop_product, ~D[2026-01-05], "20", "12.0", "CT-24-02")
    brand = brand!("[TEST] Ferm routes")
    draft = RecipeFixtures.version!(RecipeFixtures.recipe!(brand))

    RecipeFixtures.line!(draft, %{
      section: "grist",
      product_id: c.product.id,
      amount: 55,
      unit: "lb",
      use: "mash"
    })

    RecipeFixtures.line!(draft, %{
      section: "hop_dry",
      ingredient_id: h.citra.id,
      form: "T90 Pellet",
      amount: 2,
      unit: "lb",
      day: 7
    })

    {:ok, v} = Recipes.publish(draft.id, "minor", p["owner"])
    {:ok, _} = StaffCodes.set(p["brewer1"], "1111", p["breweryMgr"])

    batch =
      plan!(brand, ale_template!(), Tasks.today(), %{
        "recipe_version_id" => v.id,
        "turns" => "1",
        "volume_bbl" => "7"
      })

    {:ok, _} = BrewDay.start_turn(reload(batch), 1, %{}, p["brewer1"])
    {:ok, _} = BrewDay.finish_turn(reload(batch), 1, %{}, p["brewer1"])
    {:ok, _} = Steps.complete(hd(BrewDay.brew_steps(batch.id)).id, %{}, p["brewer1"])

    brewhouse = AccountsFixtures.device_fixture(%{home: "brewery", name: "Brewhouse"})

    %{
      p: p,
      batch: batch,
      token: AccountsFixtures.device_token_fixture(brewhouse, "Brewhouse Tab")
    }
  end

  test "check from the device with a code, correct, stale, un-check", %{
    p: p,
    batch: batch,
    token: token
  } do
    base = "/api/production/batches/#{batch.id}/fermentation"

    [line] =
      call_device(token, :get, base <> "/lines") |> json_response(200) |> Map.fetch!("data")

    assert %{"kind" => "dry_hop", "day" => 7, "amount" => "2", "check" => nil} = line

    body =
      call_device(token, :post, base <> "/checks", %{
        lines: [%{key: line["key"]}],
        staff_code: "1111"
      })
      |> json_response(200)

    [check] = body["checks"]
    assert check["device"] == "Brewhouse" and check["by"]["name"] == p["brewer1"].name
    assert [%{"lot_number" => "CT-24-02", "amount" => "2"}] = check["lots"]
    assert [_step_id] = body["stepped"]

    path = "/api/production/fermentation_checks/#{check["id"]}"
    me = p["brewer1"]

    fixed =
      call(me, :patch, path, %{amount: "2.5", lock_version: check["lock_version"]})
      |> json_response(200)

    assert fixed["check"]["amount"] == "2.5"

    stale = call(me, :delete, path, %{lock_version: check["lock_version"]})
    assert stale.status == 409 and json_response(stale, 409)["error"] == "stale_ferm_check"

    done =
      call(me, :delete, path, %{lock_version: fixed["check"]["lock_version"]})
      |> json_response(200)

    assert [%{"check" => nil}] = done["data"]
    assert is_integer(done["reopened"])
  end

  # Lead decision 1.1 #2: the Gantt check-off undone, lines checked on their own stay.
  test "Undo of a step check-off says the checked lines stay", %{p: p, batch: batch, token: token} do
    base = "/api/production/batches/#{batch.id}/fermentation"

    [line] =
      call_device(token, :get, base <> "/lines") |> json_response(200) |> Map.fetch!("data")

    me = p["brewer1"]

    %{"stepped" => [step_id], "held" => []} =
      call(me, :post, base <> "/checks", %{lines: [%{key: line["key"]}]}) |> json_response(200)

    open = call(me, :post, "/api/production/steps/#{step_id}/uncomplete") |> json_response(200)
    assert open["data"]["message"] =~ "stays checked"

    done =
      call(me, :post, "/api/production/steps/#{step_id}/complete", %{
        done_on: Date.to_iso8601(Tasks.today()),
        answer: "move_only"
      })
      |> json_response(200)

    undone = call(me, :post, "/api/production/undo/#{done["undo_token"]}") |> json_response(200)

    assert undone["data"]["message"] ==
             "FDH's checked line stays checked; un-check it on the Fermentation screen."
  end

  # Lead decision 1.1 #3: the reply carries the refusal's sentence.
  test "a held step's sentence is in the reply", %{p: p, batch: batch} do
    brew = hd(BrewDay.brew_steps(batch.id))

    RockcutApi.Repo.update_all(
      from(s in RockcutApi.Production.Step, where: s.id == ^brew.id),
      set: [done_on: nil]
    )

    base = "/api/production/batches/#{batch.id}/fermentation"

    [line] =
      call(p["brewer1"], :get, base <> "/lines") |> json_response(200) |> Map.fetch!("data")

    body =
      call(p["brewer1"], :post, base <> "/checks", %{lines: [%{key: line["key"]}]})
      |> json_response(200)

    assert body["stepped"] == []

    assert [%{"name" => "FDH", "message" => "Brew day comes first. FDH can't be done before it."}] =
             body["held"]

    assert [%{"check" => %{}}] = body["data"]
  end
end
