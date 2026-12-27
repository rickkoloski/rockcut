defmodule RockcutApiWeb.D69QaFix2ControllerTest do
  @moduledoc """
  D69 QA fix 2 (local QA recheck 1, `stepwise_results/d69_local_qa_recheck1_report.md`),
  through the routes (QA fix 1's GAP 1 test called `Checks.check/3` and never
  built the JSON, which is where the replay broke):

    * GAP 1 and 17: a Check sent again with its `client_id` (a single line,
      a 3-line group, on the device) answers 200 with the stored checks, as
      the first save did; nothing is written twice. A correction sent again
      answers 200 too.
    * The fermentation routes answer JSON on an unexpected error, never an
      HTML page.
    * GAP 20: two tabs correcting one line: the 409 names the latest
      correction and carries the stored check.

  Made-up `[TEST]` recipes and stock.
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
    Repo,
    StaffCodes,
    Tasks
  }

  alias RockcutApi.Fermentation.Check
  alias RockcutApi.Ingredients.Movement
  alias RockcutApi.Production.{BatchEvent, BrewDay, Steps}

  setup do
    p = personas(~w(owner breweryMgr brewer1 brewer2))
    c = IngredientFixtures.grain_catalog!()
    h = IngredientFixtures.hop_catalog!(c)
    d = IngredientFixtures.d65_catalog!()
    IngredientFixtures.stocked_lot!(c.product, ~D[2026-01-05], "2000", "G-1")
    h1 = IngredientFixtures.hop_lot!(h.hop_product, ~D[2026-01-05], "20", "12.0", "CT-24-01")
    dextrose = IngredientFixtures.none_product!(d.dextrose, "Powder", "lb")
    amylo = IngredientFixtures.none_product!(d.whirlfloc, "Liquid", "mL")
    dx1 = IngredientFixtures.stocked_lot!(dextrose, ~D[2026-01-05], "50", "DX-1")
    am1 = IngredientFixtures.stocked_lot!(amylo, ~D[2026-01-05], "500", "AM-1")

    brand = brand!("[TEST] QA fix 2 brand")
    draft = RecipeFixtures.version!(RecipeFixtures.recipe!(brand, %{name: "[TEST] QA fix 2"}))

    RecipeFixtures.line!(draft, %{
      section: "grist",
      product_id: c.product.id,
      amount: 300,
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

    RecipeFixtures.line!(draft, %{
      section: "sugar",
      product_id: dextrose.id,
      amount: 5,
      unit: "lb",
      use: "fermenter",
      day: 7
    })

    RecipeFixtures.line!(draft, %{
      section: "process_aid",
      product_id: amylo.id,
      amount: 10,
      unit: "mL",
      use: "fermenter",
      day: 7
    })

    {:ok, v} = Recipes.publish(draft.id, "minor", p["owner"])
    {:ok, _} = StaffCodes.set(p["brewer1"], "1111", p["breweryMgr"])

    batch =
      plan!(brand, ale_template!("Ale #{System.unique_integer([:positive])}"), Tasks.today(), %{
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
      h1: h1,
      dx1: dx1,
      am1: am1,
      base: "/api/production/batches/#{batch.id}/fermentation",
      token: AccountsFixtures.device_token_fixture(brewhouse, "Brewhouse Tab")
    }
  end

  defp lines(ctx), do: call(ctx.p["brewer1"], :get, ctx.base <> "/lines") |> json_response(200)

  defp on_hand(lot),
    do: Repo.one(from(m in Movement, where: m.lot_id == ^lot.id, select: sum(m.quantity)))

  defp checks(batch), do: Repo.aggregate(from(c in Check, where: c.batch_id == ^batch.id), :count)

  defp events(batch, kind),
    do:
      Repo.aggregate(
        from(e in BatchEvent, where: e.batch_id == ^batch.id and e.kind == ^kind),
        :count
      )

  defp d(x), do: Decimal.new(to_string(x))

  describe "GAP 1 and 17: a Check sent again" do
    test "a single line: 200 with the stored check, nothing written twice", ctx do
      me = ctx.p["brewer1"]
      dex = Enum.find(lines(ctx)["data"], &(&1["kind"] != "dry_hop" and &1["unit"] == "lb"))
      body = %{lines: [%{key: dex["key"]}], client_id: "one-line"}

      first = call(me, :post, ctx.base <> "/checks", body) |> json_response(200)
      [check] = first["checks"]
      refute first["repeat"]
      assert Decimal.eq?(on_hand(ctx.dx1), d(45))

      again = call(me, :post, ctx.base <> "/checks", body)
      assert again.status == 200
      assert ["application/json" <> _] = Plug.Conn.get_resp_header(again, "content-type")
      again = json_response(again, 200)

      assert again["repeat"]

      assert [%{"id" => id, "by" => %{"name" => name}, "lots" => [%{"lot_number" => "DX-1"}]}] =
               again["checks"]

      assert id == check["id"] and name == me.name
      assert Enum.find(again["data"], &(&1["key"] == dex["key"]))["check"]["id"] == id
      assert Decimal.eq?(on_hand(ctx.dx1), d(45))
      assert checks(ctx.batch) == 1 and events(ctx.batch, "ferm_checked") == 1
    end

    test "a 3-line group: 200 with all three, every lot drawn once", ctx do
      me = ctx.p["brewer1"]
      body = %{lines: Enum.map(lines(ctx)["data"], &%{key: &1["key"]}), client_id: "group-3"}
      assert length(body.lines) == 3

      first = call(me, :post, ctx.base <> "/checks", body) |> json_response(200)
      ids = first["checks"] |> Enum.map(& &1["id"]) |> Enum.sort()
      assert [_step] = first["stepped"]

      again = call(me, :post, ctx.base <> "/checks", body) |> json_response(200)
      assert again["repeat"]
      assert again["checks"] |> Enum.map(& &1["id"]) |> Enum.sort() == ids
      assert Enum.all?(again["checks"], &(&1["by"]["name"] == me.name and &1["lots"] != []))
      assert Enum.all?(again["data"], &(&1["check"] != nil))

      assert Decimal.eq?(on_hand(ctx.h1), d(18)) and Decimal.eq?(on_hand(ctx.dx1), d(45))
      assert Decimal.eq?(on_hand(ctx.am1), d(490))
      assert checks(ctx.batch) == 3 and events(ctx.batch, "ferm_checked") == 1
    end

    test "a group on the device with a staff code: the retry answers 200 too", ctx do
      body = %{
        lines: Enum.map(lines(ctx)["data"], &%{key: &1["key"]}),
        client_id: "device-group",
        staff_code: "1111"
      }

      first = call_device(ctx.token, :post, ctx.base <> "/checks", body) |> json_response(200)
      again = call_device(ctx.token, :post, ctx.base <> "/checks", body) |> json_response(200)

      assert again["repeat"] and again["recorded_as"] == ctx.p["brewer1"].name
      assert Enum.all?(again["checks"], &(&1["device"] == "Brewhouse"))

      assert Enum.sort(Enum.map(again["checks"], & &1["id"])) ==
               Enum.sort(Enum.map(first["checks"], & &1["id"]))

      assert checks(ctx.batch) == 3
    end

    test "a correction sent again (same client_id, the old lock_version): 200, drawn once",
         ctx do
      me = ctx.p["brewer1"]
      dex = Enum.find(lines(ctx)["data"], &(&1["kind"] != "dry_hop" and &1["unit"] == "lb"))

      [check] =
        call(me, :post, ctx.base <> "/checks", %{lines: [%{key: dex["key"]}], client_id: "c1"})
        |> json_response(200)
        |> Map.fetch!("checks")

      path = "/api/production/fermentation_checks/#{check["id"]}"
      body = %{amount: "7", lock_version: check["lock_version"], client_id: "fix-1"}

      first = call(me, :patch, path, body) |> json_response(200)
      assert first["check"]["amount"] == "7"
      assert Decimal.eq?(on_hand(ctx.dx1), d(43))

      again = call(me, :patch, path, body) |> json_response(200)
      assert again["repeat"]
      assert again["check"]["amount"] == "7"
      assert again["check"]["lock_version"] == first["check"]["lock_version"]
      assert Decimal.eq?(on_hand(ctx.dx1), d(43))
      assert events(ctx.batch, "ferm_corrected") == 1

      # Without a client_id, a retry of what is already stored answers 200 as well.
      plain = call(me, :patch, path, Map.delete(body, :client_id)) |> json_response(200)
      assert plain["repeat"] and Decimal.eq?(on_hand(ctx.dx1), d(43))
    end
  end

  describe "no HTML 500 on the fermentation routes" do
    test "an unexpected error answers a JSON 500 with a sentence", ctx do
      # No route here is known to raise now; drive the controller's action
      # with an id the router never passes (a map) to reach the fallback.
      conn =
        Phoenix.ConnTest.build_conn(:post, "/api/production/batches/1/fermentation/checks")
        |> Plug.Conn.put_private(:phoenix_action, :check)
        |> Plug.Conn.assign(:current_user, ctx.p["brewer1"])
        |> Map.put(:params, %{"id" => %{"not" => "an id"}})

      conn =
        ExUnit.CaptureLog.with_log(fn ->
          RockcutApiWeb.FermentationController.action(conn, [])
        end)
        |> elem(0)

      assert conn.status == 500
      assert ["application/json" <> _] = Plug.Conn.get_resp_header(conn, "content-type")

      assert %{"error" => "server_error", "message" => "Something went wrong" <> _} =
               Jason.decode!(conn.resp_body)
    end
  end

  describe "GAP 20: two tabs correcting one line" do
    test "the 409 names the latest correction and carries the stored check", ctx do
      me = ctx.p["brewer1"]
      [hop | _] = Enum.filter(lines(ctx)["data"], &(&1["kind"] == "dry_hop"))

      [check] =
        call(me, :post, ctx.base <> "/checks", %{lines: [%{key: hop["key"]}], client_id: "h"})
        |> json_response(200)
        |> Map.fetch!("checks")

      path = "/api/production/fermentation_checks/#{check["id"]}"

      # Tab 1 saves 2.5, then tab 2 (opened before) saves 3.5.
      tab1 =
        call(ctx.p["brewer2"], :patch, path, %{
          amount: "2.5",
          lock_version: check["lock_version"],
          client_id: "tab-1"
        })
        |> json_response(200)

      stale =
        call(me, :patch, path, %{
          amount: "3.5",
          lock_version: check["lock_version"],
          client_id: "tab-2"
        })
        |> json_response(409)

      assert stale["error"] == "stale_ferm_check"

      assert stale["message"] =~
               ~r/^#{ctx.p["brewer2"].name} changed this line to 2\.5 lb at \d\d:\d\d\. It shows what it is now\.$/

      assert stale["check"]["amount"] == "2.5"
      assert stale["check"]["lock_version"] == tab1["check"]["lock_version"]
      assert Decimal.eq?(on_hand(ctx.h1), d("17.5"))
    end

    test "never corrected: the sentence names who checked it", ctx do
      me = ctx.p["brewer1"]
      [hop | _] = Enum.filter(lines(ctx)["data"], &(&1["kind"] == "dry_hop"))

      [check] =
        call(me, :post, ctx.base <> "/checks", %{lines: [%{key: hop["key"]}], client_id: "h2"})
        |> json_response(200)
        |> Map.fetch!("checks")

      stale =
        call(me, :delete, "/api/production/fermentation_checks/#{check["id"]}", %{
          lock_version: check["lock_version"] + 5
        })
        |> json_response(409)

      assert stale["message"] =~ ~r/^#{me.name} checked this line at \d\d:\d\d\./
    end
  end
end
