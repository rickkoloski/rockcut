defmodule RockcutApiWeb.D69QaFix3ControllerTest do
  @moduledoc """
  D69 QA fix 3 (local QA recheck 2, `stepwise_results/d69_local_qa_recheck2_report.md`),
  through the routes:

    * GAP 23: `PATCH /api/production/fermentation_checks/:id` with a
      non-number amount answered a 500 (the replay test for a correction one
      version behind, `Checks.holds?`, read `nil and …`). Every number field
      on the fermentation write routes, sent as a word, a list or a map,
      answers a 4xx JSON sentence and changes nothing.

  Made-up `[TEST]` recipes and stock.
  """
  use RockcutApiWeb.ConnCase, async: false

  import Ecto.Query, only: [from: 2]
  import RockcutApi.PersonaFixtures, except: [reload: 1]
  import RockcutApi.ProductionFixtures

  alias RockcutApi.{IngredientFixtures, RecipeFixtures, Recipes, Repo, Tasks}
  alias RockcutApi.Fermentation.Check
  alias RockcutApi.Ingredients.Movement
  alias RockcutApi.Production.{BatchEvent, BrewDay, BrewTurnPitch, Steps}
  alias RockcutApi.Yeast.Harvests

  setup do
    p = personas(~w(owner brewer1))
    c = IngredientFixtures.grain_catalog!()
    d = IngredientFixtures.d65_catalog!()
    IngredientFixtures.stocked_lot!(c.product, ~D[2026-01-05], "2000", "G-1")
    dextrose = IngredientFixtures.none_product!(d.dextrose, "Powder", "lb")
    dx1 = IngredientFixtures.stocked_lot!(dextrose, ~D[2026-01-05], "50", "DX-1")

    brand = brand!("[TEST] QA fix 3 brand")
    draft = RecipeFixtures.version!(RecipeFixtures.recipe!(brand, %{name: "[TEST] QA fix 3"}))

    RecipeFixtures.line!(draft, %{
      section: "grist",
      product_id: c.product.id,
      amount: 300,
      unit: "lb",
      use: "mash"
    })

    RecipeFixtures.line!(draft, %{
      section: "sugar",
      product_id: dextrose.id,
      amount: 5,
      unit: "lb",
      use: "fermenter",
      day: 3
    })

    {:ok, v} = Recipes.publish(draft.id, "minor", p["owner"])

    batch =
      plan!(brand, ale_template!("Ale #{System.unique_integer([:positive])}"), Tasks.today(), %{
        "recipe_version_id" => v.id,
        "turns" => "1",
        "volume_bbl" => "7"
      })

    {:ok, _} = BrewDay.start_turn(reload(batch), 1, %{}, p["brewer1"])
    {:ok, _} = BrewDay.finish_turn(reload(batch), 1, %{}, p["brewer1"])
    {:ok, _} = Steps.complete(hd(BrewDay.brew_steps(batch.id)).id, %{}, p["brewer1"])

    me = p["brewer1"]
    base = "/api/production/batches/#{batch.id}/fermentation"
    [dex] = call(me, :get, base <> "/lines") |> json_response(200) |> Map.fetch!("data")

    %{me: me, batch: batch, dx1: dx1, dextrose: dextrose, base: base, dex: dex}
  end

  defp on_hand(lot),
    do: Repo.one(from(m in Movement, where: m.lot_id == ^lot.id, select: sum(m.quantity)))

  defp state(ctx) do
    {Repo.aggregate(from(c in Check, where: c.batch_id == ^ctx.batch.id), :count),
     Repo.all(
       from(c in Check, where: c.batch_id == ^ctx.batch.id, select: {c.amount, c.lock_version})
     ), Repo.aggregate(from(e in BatchEvent, where: e.batch_id == ^ctx.batch.id), :count),
     on_hand(ctx.dx1),
     Repo.all(
       from(t in BrewTurnPitch,
         where: t.batch_id == ^ctx.batch.id,
         select: {t.id, t.lb, t.quantity, t.lock_version}
       )
     )}
  end

  @bad ["lots", "2..5", "", [1], %{"a" => 1}, true]

  # Each bad value answers a 4xx JSON sentence (never a 500) and changes nothing.
  defp refused!(ctx, method, path, body_fun, bad) do
    before = state(ctx)

    for v <- bad do
      conn = call(ctx.me, method, path, body_fun.(v))
      what = "#{method} #{path} #{inspect(body_fun.(v))}"

      assert conn.status in 400..499 or (v == "" and conn.status in 200..299),
             "#{what} answered #{conn.status}: #{conn.resp_body}"

      assert ["application/json" <> _] = Plug.Conn.get_resp_header(conn, "content-type")

      if conn.status >= 400 do
        body = Jason.decode!(conn.resp_body)
        assert is_binary(body["message"]) or is_map(body["errors"]), "#{what}: #{conn.resp_body}"
        assert state(ctx) == before, "#{what} changed something"
      end
    end
  end

  # A checked line, corrected once (lock_version 1 → 2), so a PATCH with 1 is the replay case.
  defp checked_and_corrected(ctx) do
    [c] =
      call(ctx.me, :post, ctx.base <> "/checks", %{lines: [%{key: ctx.dex["key"]}]})
      |> json_response(200)
      |> Map.fetch!("checks")

    call(ctx.me, :patch, "/api/production/fermentation_checks/#{c["id"]}", %{
      amount: "4",
      lock_version: c["lock_version"]
    })
    |> json_response(200)

    Repo.get!(Check, c["id"])
  end

  describe "GAP 23: a non-number in a number field" do
    test "QA's request: a correction one version behind with amount \"lots\" → 422, not 500",
         ctx do
      check = checked_and_corrected(ctx)
      assert check.lock_version == 2
      before = state(ctx)

      conn =
        call(ctx.me, :patch, "/api/production/fermentation_checks/#{check.id}", %{
          "amount" => "lots",
          "lock_version" => 1
        })

      assert %{"errors" => %{"base" => ["Enter the amount as a number."]}} =
               json_response(conn, 422)

      assert state(ctx) == before
    end

    test "Correct: amount, lots[].amount, lots[].lot_id, lock_version, current and one behind",
         ctx do
      check = checked_and_corrected(ctx)
      path = "/api/production/fermentation_checks/#{check.id}"

      for lock <- [2, 1] do
        refused!(ctx, :patch, path, &%{"amount" => &1, "lock_version" => lock}, @bad -- [""])

        refused!(
          ctx,
          :patch,
          path,
          &%{
            "amount" => "4",
            "lots" => [%{"lot_id" => ctx.dx1.id, "amount" => &1}],
            "lock_version" => lock
          },
          @bad -- [""]
        )

        refused!(
          ctx,
          :patch,
          path,
          &%{
            "amount" => "4",
            "lots" => [%{"lot_id" => &1, "amount" => "4"}],
            "lock_version" => lock
          },
          @bad -- [""]
        )
      end

      refused!(ctx, :patch, path, &%{"amount" => "4", "lock_version" => &1}, @bad -- [""])
      refused!(ctx, :delete, path, &%{"lock_version" => &1}, @bad -- [""])
    end

    test "Check: lines[].amount, lines[].lots[].amount and lot_id", ctx do
      path = ctx.base <> "/checks"
      key = ctx.dex["key"]
      refused!(ctx, :post, path, &%{"lines" => [%{"key" => key, "amount" => &1}]}, @bad -- [""])

      refused!(
        ctx,
        :post,
        path,
        &%{
          "lines" => [
            %{
              "key" => key,
              "amount" => "5",
              "lots" => [%{"lot_id" => ctx.dx1.id, "amount" => &1}]
            }
          ]
        },
        @bad -- [""]
      )

      refused!(
        ctx,
        :post,
        path,
        &%{
          "lines" => [
            %{"key" => key, "amount" => "5", "lots" => [%{"lot_id" => &1, "amount" => "5"}]}
          ]
        },
        @bad -- [""]
      )
    end

    test "readings: gravity, temp_f, ph (add and change); Set FG: gravity", ctx do
      path = ctx.base <> "/readings"
      ok = %{"gravity" => "12.0", "gravity_unit" => "plato"}

      refused!(ctx, :post, path, &%{ok | "gravity" => &1}, @bad -- [""])

      for f <- ~w(temp_f ph) do
        refused!(ctx, :post, path, &Map.put(ok, f, &1), @bad -- [""])
      end

      %{"reading_id" => id} =
        call(ctx.me, :post, path, Map.put(ok, "client_id", "r1")) |> json_response(200)

      rpath = "/api/production/fermentation_readings/#{id}"
      # The path reaches the reading: the same body with good numbers saves.
      call(ctx.me, :patch, rpath, Map.put(ok, "temp_f", "66")) |> json_response(200)

      for f <- ~w(gravity temp_f ph lock_version) do
        refused!(ctx, :patch, rpath, &Map.put(ok, f, &1), @bad -- [""])
      end

      refused!(
        ctx,
        :post,
        ctx.base <> "/fg",
        &%{"gravity" => &1, "gravity_unit" => "plato"},
        @bad -- [""]
      )

      refused!(ctx, :post, ctx.base <> "/fg", &%{"reading_id" => &1}, @bad -- [""])
    end

    test "+ Add addition: amount_text, day, product_id, preferred_lot_id", ctx do
      path = ctx.base <> "/added_lines"

      ok = %{
        "day" => 3,
        "section" => "sugar",
        "product_id" => ctx.dextrose.id,
        "amount_text" => "2"
      }

      for f <- ~w(amount_text day product_id preferred_lot_id) do
        refused!(ctx, :post, path, &Map.put(ok, f, &1), @bad -- [""])
      end
    end

    test "Add to pitch and its correction: lb, quantity, lock_version, brink_id, lot_id, product_id",
         ctx do
      y = IngredientFixtures.yeast_catalog!()
      us05 = IngredientFixtures.yeast_product!(y.chico, y.fermentis, "[TEST] QA3 US-05")
      brink = IngredientFixtures.brink!("[TEST] QA3 YB")
      source = IngredientFixtures.batch!("T#{System.unique_integer([:positive])}", "completed")

      {:ok, _} =
        Harvests.harvest(
          %{
            "brink_id" => brink.id,
            "lb" => "40",
            "occurred_on" => Date.to_iso8601(Date.add(Tasks.today(), -3)),
            "batch_id" => source.id,
            "product_ids" => [us05.id],
            "generation" => 1
          },
          ctx.me
        )

      path = ctx.base <> "/pitches"
      ok = %{"source" => "brink", "brink_id" => brink.id, "lb" => "4"}

      for f <- ~w(lb brink_id lock_version quantity lot_id product_id) do
        refused!(ctx, :post, path, &Map.put(ok, f, &1), @bad -- [""])
      end

      refused!(
        ctx,
        :post,
        path,
        &%{"source" => "lot", "lot_id" => ctx.dx1.id, "quantity" => &1},
        @bad -- [""]
      )

      %{"data" => %{"pitch" => %{"id" => pid}}} =
        call(ctx.me, :post, path, Map.put(ok, "client_id", "p1")) |> json_response(200)

      ppath = "/api/production/fermentation_pitches/#{pid}"

      for f <- ~w(lb quantity lock_version) do
        refused!(ctx, :patch, ppath, &%{f => &1}, @bad -- [""])
      end

      refused!(ctx, :delete, ppath, &%{"lock_version" => &1}, @bad -- [""])
    end
  end
end
