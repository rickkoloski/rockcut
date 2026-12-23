defmodule RockcutApi.Production.D66BatchPageTest do
  @moduledoc """
  D66 Stop 5 (spec §9, §10, §11, §16, decision 25, 26; tasks 4986, 6712,
  Stop 1 lead answer 4): the batch page in one read (its query count flat
  with turns), the log timeline (order, Denver times, Add note on the
  device with a code), the Brew Log from a version and from a turn (recorded
  values in place, blanks blank), Scale in one write, the batch copy's mash
  steps, the drift guard (the Brew Log, Need and the turn screen list the
  same lines for a turn), and the old routes gone.

  Made-up `[TEST]` recipes and stock.
  """
  use RockcutApiWeb.ConnCase, async: false

  import Ecto.Query
  import RockcutApi.PersonaFixtures, except: [reload: 1]
  import RockcutApi.ProductionFixtures

  alias RockcutApi.{AccountsFixtures, IngredientFixtures, Planning, RecipeFixtures, Recipes, Repo}
  alias RockcutApi.{StaffCodes, Tasks}
  alias RockcutApi.Brewing.{BatchLogEntry, BrewTurn}
  alias RockcutApi.Production.{BatchLog, BatchPage, BrewDay, TurnBrewLog}
  alias RockcutApi.Recipes.{Line, Salt, Step}
  alias RockcutApi.Scheduling.Recurrence

  setup do
    p = personas(~w(owner breweryMgr brewer1 brewer2 bartender1))
    c = IngredientFixtures.grain_catalog!()
    h = IngredientFixtures.hop_catalog!(c)
    g1 = IngredientFixtures.stocked_lot!(c.product, ~D[2026-01-05], "2000", "G-1")
    h1 = IngredientFixtures.hop_lot!(h.hop_product, ~D[2026-01-05], "40", "12.0", "H-12")

    brand =
      brand!("[TEST] Page brand")
      |> Ecto.Changeset.change(
        target_ibu: Decimal.new(30),
        attenuation_typical_pct: Decimal.new(75)
      )
      |> Repo.update!()

    recipe = RecipeFixtures.recipe!(brand, %{name: "[TEST] Page A"})
    draft = RecipeFixtures.version!(recipe)

    RecipeFixtures.line!(draft, %{
      section: "grist",
      product_id: c.product.id,
      amount: 315,
      amount_text: "315",
      unit: "lb",
      use: "mash"
    })

    RecipeFixtures.line!(draft, %{
      section: "hop_brew_day",
      ingredient_id: h.citra.id,
      form: "T90 Pellet",
      amount: 2,
      amount_text: "2",
      unit: "lb",
      use: "boil",
      minutes: 60,
      bittering: true
    })

    {:ok, v} = Recipes.publish(draft.id, "minor", p["owner"])
    mgr = p["breweryMgr"]
    {:ok, _} = StaffCodes.set(p["brewer1"], "1111", mgr)
    {:ok, _} = StaffCodes.set(p["brewer2"], "2222", mgr)

    %{
      p: p,
      user: p["brewer1"],
      c: c,
      h: h,
      g1: g1,
      h1: h1,
      brand: brand,
      v: v,
      recipe: recipe,
      template: ale_template!()
    }
  end

  defp plan(ctx, turns \\ 2) do
    plan!(ctx.brand, ctx.template, Tasks.today(), %{
      "recipe_version_id" => ctx.v.id,
      "turns" => to_string(turns),
      "volume_bbl" => to_string(7 * turns)
    })
  end

  defp start!(batch, n, user) do
    {:ok, {turn, _}} = BrewDay.start_turn(reload(batch), n, %{}, user)
    turn
  end

  defp turn(batch, n), do: Repo.get_by!(BrewTurn, batch_id: batch.id, turn_number: n)

  defp lines(batch, n) do
    {_read, lines, _salts} = BrewDay.turn_lines(reload(batch), turn(batch, n))
    lines
  end

  defp check_all!(batch, n, user) do
    for l <- lines(batch, n), BrewDay.brew_day?(l) do
      {:ok, _} =
        BrewDay.check(
          reload(batch),
          n,
          %{line_id: l.id, amount: Decimal.to_string(l.planned)},
          user
        )
    end
  end

  defp reading!(batch, n, attrs, user) do
    {:ok, r} = BrewDay.set_reading(reload(batch), n, attrs, user)
    r
  end

  defp finish!(batch, n, user) do
    t = turn(batch, n)
    {:ok, _} = BrewDay.finish_turn(reload(batch), n, %{"lock_version" => t.lock_version}, user)
  end

  # A turn brewed: started, every brew-day line checked, OG and knockout volume in.
  defp brew!(batch, n, user, og \\ "1.060", volume \\ "7") do
    start!(batch, n, user)
    check_all!(batch, n, user)
    reading!(batch, n, %{"key" => "og", "value" => og}, user)
    reading!(batch, n, %{"key" => "knockout_volume", "value" => volume}, user)
    finish!(batch, n, user)
  end

  defp num(%Decimal{} = d), do: Decimal.to_float(d)
  defp num(n), do: n * 1.0

  defp page(user, batch),
    do: call(user, :get, "/api/production/batches/#{batch.id}/page") |> json_response(200)

  defp count_queries(fun) do
    me = self()
    ref = make_ref()
    id = "page-queries-#{inspect(ref)}"

    :telemetry.attach(
      id,
      [:rockcut_api, :repo, :query],
      fn _, _, _, _ -> send(me, {ref, :q}) end,
      nil
    )

    try do
      fun.()
    after
      :telemetry.detach(id)
    end

    count(ref, 0)
  end

  defp count(ref, n) do
    receive do
      {^ref, :q} -> count(ref, n + 1)
    after
      0 -> n
    end
  end

  describe "the batch page in one read (§9, decision 25)" do
    test "summary, recipe planned against used, turns, yeast, log and need", ctx do
      batch = plan(ctx)
      brew!(batch, 1, ctx.user)
      start!(batch, 2, ctx.user)

      d = page(ctx.user, batch)["data"]
      assert d["batch"]["id"] == batch.id
      assert d["batch"]["status"] == "brewing"
      refute d["batch"]["source_needed"]

      # Turns: turn 1 finished with its measured OG and volume; turn 2 started.
      [t1, t2] = d["turns"]
      assert t1["status"] == "finished" and t1["og_measured"] and t1["volume_measured"]
      assert_in_delta t1["og_sg"], 1.060, 0.0005
      assert t1["volume"] == 7.0
      assert t1["ibu"] > 0
      assert t1["brewer"]["id"] == ctx.user.id
      assert t1["lines_checked"] == t1["lines_total"]
      assert t2["status"] == "in_progress" and t2["ibu"] == nil

      # Summary: the blend of the finished turn (L13), its IBU, the brew date.
      s = d["summary"]
      assert_in_delta s["og_sg"], 1.060, 0.0005
      assert s["volume"] == 7.0 and s["blended_turns"] == 1
      assert s["ibu"] > 0
      assert s["brew_dates"] == [Date.to_iso8601(Tasks.today())]

      # Recipe: the grain planned 630 lb (2 turns) against 315 used (turn 1).
      grain = Enum.find(d["recipe"]["lines"], &(&1["section"] == "grist"))
      assert Decimal.eq?(Decimal.new(grain["planned"]), 630)
      assert Decimal.eq?(Decimal.new(grain["used"]), 315)

      assert [
               %{"number" => 1, "checked" => true, "lots" => [%{"lot_number" => "G-1"}]},
               %{"number" => 2, "checked" => false}
             ] = grain["turns"]

      assert d["recipe"]["batch"]["recipe_version_id"] == ctx.v.id
      assert is_list(d["recipe"]["turn_options"])
      assert is_map(d["yeast"])
      assert is_list(d["log"]) and Enum.any?(d["log"], &(&1["kind"] == "started"))
      assert is_list(d["need"]["entries"])
      assert d["can"]["edit"] and d["can"]["add_note"] and d["can"]["make_draft"]
    end

    test "the query count doesn't grow with the turns", ctx do
      two = plan(ctx, 2)
      three = plan(ctx, 3)
      for n <- 1..2, do: brew!(two, n, ctx.user)
      for n <- 1..3, do: brew!(three, n, ctx.user)

      # A warm-up (settings rows, caches made on first use).
      page(ctx.user, two)
      a = count_queries(fn -> page(ctx.user, two) end)
      b = count_queries(fn -> page(ctx.user, three) end)
      assert a == b, "2 turns: #{a} queries, 3 turns: #{b}"

      # Before Stop 5 the page made four reads (the batch, its recipe and
      # turns, its yeast, its need; the log grid's fifth is gone).
      old =
        count_queries(fn ->
          for path <- [
                "/api/batches/#{three.id}",
                "/api/production/batches/#{three.id}/recipe",
                "/api/yeast/batches/#{three.id}",
                "/api/production/batches/#{three.id}/need"
              ],
              do: 200 = call(ctx.user, :get, path).status
        end)

      IO.puts(
        "\n[perf] D66 batch page: one read #{a} queries (2 turns), #{b} (3 turns); the four old reads #{old}"
      )
    end

    test "Source needed shows when a check couldn't be covered", ctx do
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      hop = Enum.find(lines(batch, 1), &(&1.section == "hop_brew_day"))
      {:ok, _} = BrewDay.check(reload(batch), 1, %{line_id: hop.id, amount: "100"}, ctx.user)
      d = page(ctx.user, batch)["data"]
      assert d["batch"]["source_needed"]
      assert hd(d["turns"])["source_needed"]
    end

    test "Brewery members, owners and the brewhouse device; not a taproom person or device",
         ctx do
      batch = plan(ctx)
      assert status(ctx.p["owner"], :get, "/api/production/batches/#{batch.id}/page") == 200
      assert status(ctx.p["bartender1"], :get, "/api/production/batches/#{batch.id}/page") == 403

      device = AccountsFixtures.device_fixture(%{home: "brewery", name: "Brewhouse"})
      token = AccountsFixtures.device_token_fixture(device, "Brewhouse Tab")

      d =
        call_device(token, :get, "/api/production/batches/#{batch.id}/page") |> json_response(200)

      assert d["data"]["can"]["device"] and d["data"]["can"]["add_note"]
      refute d["data"]["can"]["edit"] or d["data"]["can"]["edit_recipe"]

      {_d, tap} = taproom_device()
      assert call_device(tap, :get, "/api/production/batches/#{batch.id}/page").status == 403
      assert status(ctx.user, :get, "/api/production/batches/999999/page") == 404
    end
  end

  describe "the log timeline (decision 26, 4986)" do
    test "notes and the turns' events in time order, in Denver time", ctx do
      batch = plan(ctx)
      start!(batch, 1, ctx.user)

      # A Denver wall-clock time is stored as UTC (4986): 14:30 MST is 21:30Z.
      {:ok, e} =
        BatchLog.add_note(batch, %{"notes" => "Early note", "at" => "2026-01-10T14:30"}, ctx.user)

      assert e.timestamp == ~U[2026-01-10 21:30:00Z]
      # Summer (MDT): 14:30 is 20:30Z.
      {:ok, e2} =
        BatchLog.add_note(batch, %{"notes" => "Summer", "at" => "2026-07-10 14:30"}, ctx.user)

      assert e2.timestamp == ~U[2026-07-10 20:30:00Z]
      {:ok, _} = BatchLog.add_note(batch, %{"notes" => "Now"}, ctx.user)

      log = BatchLog.timeline(batch.id)
      kinds = Enum.map(log, &{&1.source, &1.text || &1.kind})
      assert Enum.take(kinds, 2) == [{"note", "Early note"}, {"note", "Summer"}]
      # D72: a turn event carries its sentence (TurnSentences).
      assert {"turn", "Started turn on [TEST] Page A 1.0"} in kinds
      assert List.last(kinds) == {"note", "Now"} or Enum.member?(kinds, {"note", "Now"})

      assert Enum.sort_by(log, &DateTime.to_unix(&1.at)) |> Enum.map(& &1.id) ==
               Enum.map(log, & &1.id)

      early = hd(log)
      assert early.time == "14:30" and early.date == ~D[2026-01-10]
      assert early.by.id == ctx.user.id

      # The page lists it the same way.
      d = page(ctx.user, batch)["data"]
      assert %{"time" => "14:30", "date" => "2026-01-10", "text" => "Early note"} = hd(d["log"])
    end

    test "Add note refuses a blank note, a bad time and the future", ctx do
      batch = plan(ctx)

      assert {:error, {:invalid, %{notes: _}}} =
               BatchLog.add_note(batch, %{"notes" => "  "}, ctx.user)

      assert {:error, {:invalid, %{at: _}}} =
               BatchLog.add_note(batch, %{"notes" => "x", "at" => "yesterday"}, ctx.user)

      future =
        DateTime.utc_now()
        |> DateTime.add(2 * 86_400)
        |> DateTime.shift_zone!(Recurrence.zone())
        |> Calendar.strftime("%Y-%m-%dT%H:%M")

      assert {:error, {:invalid, %{at: ["The time can't be in the future."]}}} =
               BatchLog.add_note(batch, %{"notes" => "x", "at" => future}, ctx.user)

      # "HH:MM" is today in Denver.
      {:ok, e} = BatchLog.add_note(batch, %{"notes" => "x", "at" => "00:01"}, ctx.user)
      local = DateTime.shift_zone!(e.timestamp, Recurrence.zone())
      assert DateTime.to_date(local) == Tasks.today() and local.hour == 0 and local.minute == 1
    end

    test "Add note on the brewhouse device takes a staff code; people as themselves", ctx do
      batch = plan(ctx)
      path = "/api/production/batches/#{batch.id}/log_entries"
      device = AccountsFixtures.device_fixture(%{home: "brewery", name: "Brewhouse"})
      token = AccountsFixtures.device_token_fixture(device, "Brewhouse Tab")

      assert %{"error" => "staff_code_required"} =
               call_device(token, :post, path, %{notes: "Hot side clean"}) |> json_response(422)

      assert call_device(token, :post, path, %{notes: "x", staff_code: "9999"}).status == 422

      r =
        call_device(token, :post, path, %{notes: "Hot side clean", staff_code: "2222"})
        |> json_response(201)

      assert r["data"]["by"]["id"] == ctx.p["brewer2"].id
      assert r["data"]["device"] == "Brewhouse"
      assert r["recorded_as"] == ctx.p["brewer2"].name

      e = Repo.get!(BatchLogEntry, r["data"]["id"])
      assert e.entered_by_id == ctx.p["brewer2"].id and e.device_id == device.id

      # Yesterday (Denver) at 08:15: never in the future, whenever the suite runs
      # ("08:15" alone is today's, refused between midnight and 08:15).
      yesterday = RockcutApi.Tasks.today() |> Date.add(-1) |> Date.to_iso8601()

      r =
        call(ctx.user, :post, path, %{notes: "From the desk", at: "#{yesterday}T08:15"})
        |> json_response(201)

      assert r["data"]["time"] == "08:15" and r["data"]["device"] == nil

      {_d, tap} = taproom_device()
      assert call_device(tap, :post, path, %{notes: "x", staff_code: "1111"}).status == 403
      assert status(ctx.p["bartender1"], :post, path, %{notes: "x"}) == 403
    end
  end

  describe "the Brew Log in one read (§10, 6712.1)" do
    test "a version's blank sheet with its recipe and the turn", ctx do
      r =
        call(ctx.user, :get, "/api/brew_log", %{version_id: ctx.v.id, turn: 2})
        |> json_response(200)

      assert r["data"]["header"]["turn"] == 2
      assert r["recipe"]["id"] == ctx.recipe.id
      assert r["version"]["id"] == ctx.v.id
      assert r["turn"]["number"] == 2 and r["batch"] == nil
      assert r["settings"]["ibu_equation"]
      assert Enum.all?(r["data"]["grist"], &(&1["line_id"] != nil))

      assert call(ctx.user, :get, "/api/brew_log", %{version_id: ctx.v.id, turn: 4}).status == 422
      assert call(ctx.user, :get, "/api/brew_log", %{}).status == 422
    end

    test "a turn before brewing is the blank sheet; after, the record fills it in", ctx do
      batch = plan(ctx)

      blank =
        call(ctx.user, :get, "/api/brew_log", %{batch_id: batch.id, turn: 1})
        |> json_response(200)

      refute blank["turn"]["recorded"]
      assert Enum.all?(blank["data"]["grist"], &(&1["recorded"] == nil))
      assert blank["data"]["header"]["batch_number"] == nil
      # D66's rows are on the blank sheet too, with nothing in them.
      labels = Enum.map(blank["data"]["steps"], & &1["label"])
      assert "End-of-boil gravity / pH" in labels and "Knockout vol" in labels

      start!(batch, 1, ctx.user)
      check_all!(batch, 1, ctx.user)
      reading!(batch, 1, %{"key" => "og", "value" => "1.059"}, ctx.user)
      reading!(batch, 1, %{"key" => "knockout_volume", "value" => "7.1"}, ctx.user)
      reading!(batch, 1, %{"key" => "flame_out_gravity", "value" => "1.055"}, ctx.user)
      reading!(batch, 1, %{"key" => "post_boil_ph", "value" => "5.3"}, ctx.user)
      reading!(batch, 1, %{"key" => "mash_in", "at" => "06:30"}, ctx.user)
      reading!(batch, 1, %{"key" => "fill_3_kettle_gravity", "value" => "1.040"}, ctx.user)

      r =
        call(ctx.user, :get, "/api/brew_log", %{batch_id: batch.id, turn: 1})
        |> json_response(200)

      s = r["data"]
      assert r["turn"]["recorded"] and r["batch"]["id"] == batch.id
      assert s["header"]["brewer"] == ctx.user.name
      assert s["header"]["batch_number"] =~ "#"
      assert s["header"]["ibu_actual"]

      [grain] = s["grist"]
      assert grain["recorded"]["lot"] == "G-1" and grain["recorded"]["lb"] == "315.0"
      [hop] = s["hops"]
      assert hop["recorded"]["lot"] == "H-12 · 12.0% AA" and hop["recorded"]["lb"] == "2.0"
      assert String.to_float(hop["recorded"]["ibu"]) > 0

      step = fn label -> Enum.find(s["steps"], &(&1["label"] == label)) end
      assert step.("Mash-in")["values"] == ["06:30"]
      assert step.("OG / Knockout pH")["values"] == ["14.5 °P", nil]
      assert step.("End-of-boil gravity / pH")["values"] == ["13.6 °P", "5.30"]
      assert step.("Knockout vol")["values"] == ["7.10 bbl"]
      # Unrecorded blanks stay blank.
      assert step.("Lauter start")["values"] == [nil]
      # D72 Stop 6e §6: grant gravity, grant pH, kettle gravity, kettle pH.
      assert s["kettle_fill_values"]["3"] == [nil, nil, "10.0", nil]
    end

    # Matt (LEAD 3): a recipe-less turn prints the same sheet, its added lines,
    # readings and times filled in, the recipe's targets blank, no message.
    test "a recipe-less turn: the same sheet, targets blank, its record filled in", ctx do
      batch =
        plan!(brand!("[TEST] No recipe log brand"), ctx.template, Tasks.today(), %{
          "volume_bbl" => "7"
        })

      get = fn ->
        call(ctx.user, :get, "/api/brew_log", %{batch_id: batch.id, turn: 1})
        |> json_response(200)
      end

      blank = get.()
      assert blank["turn"]["recipe_less"] and blank["version"] == nil
      s = blank["data"]
      assert s["header"]["recipe"] == nil and s["header"]["og"] == nil
      assert s["grist"] == [] and s["hops"] == [] and s["kettle_fill"] == [3, 4, 5, 6, 7, 8, 9]
      labels = Enum.map(s["steps"], & &1["label"])
      assert "Mash-in" in labels and "OG / Knockout pH" in labels and "Knockout vol" in labels
      assert Enum.all?(s["steps"], &(&1["target"] == nil))
      refute blank["turn"]["recorded"]

      {:ok, _} = BrewDay.start_turn(reload(batch), 1, %{}, ctx.user)

      {:ok, _} =
        BrewDay.add_line(
          reload(batch),
          1,
          %{section: "grist", product_id: ctx.c.product.id, amount_text: "300", use: "mash"},
          ctx.user
        )

      reading!(batch, 1, %{"key" => "og", "value" => "1.052"}, ctx.user)
      reading!(batch, 1, %{"key" => "mash_in", "at" => "07:15"}, ctx.user)

      r = get.()
      s = r["data"]
      assert r["turn"]["recipe_less"] and r["turn"]["recorded"]
      assert s["header"]["brewer"] == ctx.user.name and s["header"]["og"] == nil
      [grain] = s["grist"]

      # The product's name as the turn screen says it.
      assert grain["malt"] =~ "2-Row" and grain["lb"] == "300.0"

      step = fn label -> Enum.find(s["steps"], &(&1["label"] == label)) end
      assert step.("Mash-in")["values"] == ["07:15"]
      assert step.("OG / Knockout pH")["values"] == ["12.9 °P", nil]
      assert step.("OG / Knockout pH")["target"] == nil
      assert step.("Lauter start")["values"] == [nil]
    end

    test "Brewery members and the brewhouse device; a taproom device can't", ctx do
      batch = plan(ctx)
      device = AccountsFixtures.device_fixture(%{home: "brewery", name: "Brewhouse"})
      token = AccountsFixtures.device_token_fixture(device, "Brewhouse Tab")

      assert call_device(token, :get, "/api/brew_log", %{batch_id: batch.id, turn: 1}).status ==
               200

      assert call_device(token, :get, "/api/brew_log", %{version_id: ctx.v.id}).status == 200
      {_d, tap} = taproom_device()
      assert call_device(tap, :get, "/api/brew_log", %{batch_id: batch.id, turn: 1}).status == 403
      assert status(ctx.p["bartender1"], :get, "/api/brew_log", %{version_id: ctx.v.id}) == 403
      assert status(ctx.user, :get, "/api/brew_log", %{batch_id: batch.id, turn: 9}) == 404
    end
  end

  describe "the drift guard: the Brew Log, Need and the turn screen list the same lines" do
    test "for a started turn and one not started", ctx do
      batch = plan(ctx)
      start!(batch, 1, ctx.user)
      # Turn 2 on its own amount for the hop (a turn's own value).
      hop = Enum.find(lines(batch, 1), &(&1.section == "hop_brew_day"))

      {:ok, _} =
        RockcutApi.Production.BatchCopy.change_line(
          reload(batch),
          hop.id,
          %{"amount_text" => "3"},
          scope: :turn,
          turn: 2,
          actor: ctx.user
        )

      need = Planning.need() |> Planning.for_batch(batch.id)

      for n <- [1, 2] do
        # Each brew-day grain and hop line's planned lb, by section.
        screen =
          for l <- lines(batch, n), l.section in ~w(grist hop_brew_day), reduce: %{} do
            acc -> Map.update(acc, l.section, [num(l.planned)], &[num(l.planned) | &1])
          end
          |> Map.new(fn {k, v} -> {k, Enum.sort(v)} end)

        %{sheet: sheet} = TurnBrewLog.build(reload(batch), turn(batch, n))

        log = %{
          "grist" => sheet.grist |> Enum.map(&String.to_float(&1.lb)) |> Enum.sort(),
          "hop_brew_day" =>
            sheet.hops
            |> Enum.reject(&(&1.when && String.starts_with?(&1.when, "DH")))
            |> Enum.map(&String.to_float(&1.lb))
            |> Enum.sort()
        }

        plan =
          for e <- need, n in e.turn_numbers, e.section in ~w(grist hop_brew_day), reduce: %{} do
            acc ->
              each = num(e.amount) / length(e.turn_numbers)
              Map.update(acc, e.section, [each], &[each | &1])
          end
          |> Map.new(fn {k, v} -> {k, Enum.sort(v)} end)

        assert screen == log, "turn #{n}: screen #{inspect(screen)} Brew Log #{inspect(log)}"
        assert screen == plan, "turn #{n}: screen #{inspect(screen)} need #{inspect(plan)}"
      end

      # Turn 2's hop shows its own 3 lb on the screen and on its sheet.
      hop2 = Enum.find(lines(batch, 2), &(&1.section == "hop_brew_day"))
      assert Decimal.eq?(hop2.planned, 3)
      %{sheet: sheet2} = TurnBrewLog.build(reload(batch), turn(batch, 2))
      assert hd(sheet2.hops).lb == "3.0"
    end
  end

  describe "auto process aids (local QA gap 1)" do
    test "the batch page plans what the Brew Log and Need use, before and after the copy", ctx do
      d = IngredientFixtures.d65_catalog!()
      whirlfloc = IngredientFixtures.none_product!(d.whirlfloc, "Tablet", "each", "[TEST] Tabs")
      draft = RecipeFixtures.version!(ctx.recipe)

      RecipeFixtures.line!(draft, %{
        section: "grist",
        product_id: ctx.c.product.id,
        amount: 315,
        amount_text: "315",
        unit: "lb",
        use: "mash"
      })

      RecipeFixtures.line!(draft, %{
        section: "process_aid",
        product_id: whirlfloc.id,
        unit: "each",
        use: "kettle",
        auto: true
      })

      {:ok, v} = Recipes.publish(draft.id, "minor", ctx.p["owner"])

      batch =
        plan!(ctx.brand, ctx.template, Tasks.today(), %{
          "recipe_version_id" => v.id,
          "turns" => "2",
          "volume_bbl" => "14"
        })

      aid_row = fn ->
        %{"data" => %{"recipe" => %{"lines" => rows}}} = page(ctx.user, batch)
        Enum.find(rows, &(&1["section"] == "process_aid"))
      end

      log_amount = fn n ->
        %{sheet: sheet} = TurnBrewLog.build(reload(batch), turn_or_new(batch, n))
        [row] = Enum.filter(sheet.additions, &(&1.unit in ["tablets", "each"]))
        row.amount |> Decimal.new() |> Decimal.to_float()
      end

      need = fn ->
        Planning.need()
        |> Planning.for_batch(batch.id)
        |> Enum.filter(&(&1.section == "process_aid"))
        |> Enum.map(&num(&1.amount))
        |> Enum.sum()
      end

      # Planned, nothing copied yet; then turn 1 started (the batch's own copy).
      for step <- [:planned, :copied] do
        if step == :copied, do: start!(batch, 1, ctx.user)
        row = aid_row.()
        planned = num(Decimal.new(to_string(row["planned"])))
        per_turn = log_amount.(1)
        assert per_turn > 0, "#{step}: the Brew Log's tablets"
        assert planned == per_turn * 2, "#{step}: page #{planned}, Brew Log #{per_turn} a turn"
        assert planned == need.(), "#{step}: page #{planned}, need #{need.()}"
        [t1 | _] = row["turns"]
        assert num(Decimal.new(to_string(t1["planned"]))) == per_turn
      end
    end
  end

  defp turn_or_new(batch, n) do
    Repo.get_by(BrewTurn, batch_id: batch.id, turn_number: n) ||
      %BrewTurn{batch_id: batch.id, turn_number: n}
  end

  describe "Scale in one write (6712.2)" do
    test "every line with an amount and every salt, one lock_version step", ctx do
      draft = RecipeFixtures.version!(ctx.recipe)
      salt_ing = IngredientFixtures.d65_catalog!().gypsum

      Repo.insert!(%Salt{
        version_id: draft.id,
        ingredient_id: salt_ing.id,
        mash_oz: Decimal.new("1.5"),
        lauter_oz: Decimal.new(0),
        kettle_oz: Decimal.new("0.25")
      })

      RecipeFixtures.line!(draft, %{
        section: "grist",
        product_id: ctx.c.product.id,
        amount: 100,
        amount_text: "100",
        unit: "lb",
        use: "mash"
      })

      draft = Repo.reload!(draft)

      r =
        call(ctx.user, :post, "/api/recipe_versions/#{draft.id}/scale", %{
          ratio: 0.5,
          lock_version: draft.lock_version
        })
        |> json_response(200)

      assert r["data"]["lock_version"] == draft.lock_version + 1
      [grain] = Repo.all(from(l in Line, where: l.version_id == ^draft.id))
      assert Decimal.eq?(grain.amount, 50) and grain.amount_text == "50"
      [salt] = Repo.all(from(s in Salt, where: s.version_id == ^draft.id))
      assert Decimal.eq?(salt.mash_oz, "0.75") and Decimal.eq?(salt.kettle_oz, "0.125")

      # Stale, bad ratio, published: refused.
      assert call(ctx.user, :post, "/api/recipe_versions/#{draft.id}/scale", %{
               ratio: 2,
               lock_version: draft.lock_version
             }).status == 409

      assert call(ctx.user, :post, "/api/recipe_versions/#{draft.id}/scale", %{
               ratio: 0,
               lock_version: draft.lock_version + 1
             }).status == 422

      assert call(ctx.user, :post, "/api/recipe_versions/#{ctx.v.id}/scale", %{
               ratio: 2,
               lock_version: ctx.v.lock_version
             }).status == 422

      assert status(ctx.p["bartender1"], :post, "/api/recipe_versions/#{draft.id}/scale", %{
               ratio: 2,
               lock_version: 1
             }) == 403
    end
  end

  describe "the batch copy's mash steps (Stop 1 lead answer 4)" do
    test "add, change, reorder and remove; the first makes the copy; the recipe stays", ctx do
      Repo.insert!(%Step{
        version_id: ctx.v.id,
        type: "infusion_rest",
        temp_f: Decimal.new(152),
        minutes: Decimal.new(60),
        position: 0
      })

      batch = plan(ctx)
      base = "/api/batches/#{batch.id}/recipe/steps"

      [vstep] =
        Repo.all(from(s in Step, where: s.version_id == ^ctx.v.id and s.type == "infusion_rest"))

      r =
        call(ctx.user, :patch, "#{base}/#{vstep.id}", %{
          temp_f: "154",
          of: "version",
          lock_version: reload(batch).lock_version
        })
        |> json_response(200)

      assert r["copied"]
      rest = Enum.find(r["data"]["steps"], &(&1["type"] == "infusion_rest"))
      assert rest["batch_step_id"] == rest["id"] and Decimal.eq?(Decimal.new(rest["temp_f"]), 154)
      assert Decimal.eq?(Repo.reload!(vstep).temp_f, 152)

      r =
        call(ctx.user, :post, base, %{type: "vorlauf", lock_version: reload(batch).lock_version})
        |> json_response(200)

      vorlauf = Enum.find(r["data"]["steps"], &(&1["type"] == "vorlauf"))

      r =
        call(ctx.user, :put, "#{base}/order", %{
          ids: [vorlauf["id"], rest["id"]],
          lock_version: reload(batch).lock_version
        })
        |> json_response(200)

      assert r["data"]["steps"]
             |> Enum.filter(&(&1["type"] in ~w(infusion_rest vorlauf)))
             |> Enum.map(& &1["type"]) == ~w(vorlauf infusion_rest)

      assert call(ctx.user, :patch, "#{base}/#{rest["id"]}", %{
               temp_f: "300",
               lock_version: reload(batch).lock_version
             }).status == 422

      assert call(ctx.user, :patch, "#{base}/#{rest["id"]}", %{
               type: "boil",
               lock_version: reload(batch).lock_version
             }).status == 422

      r =
        call(ctx.user, :delete, "#{base}/#{vorlauf["id"]}", %{
          lock_version: reload(batch).lock_version
        })
        |> json_response(200)

      refute Enum.any?(r["data"]["steps"], &(&1["type"] == "vorlauf"))

      # Stale, and people only.
      assert call(ctx.user, :post, base, %{type: "lauter", lock_version: 1}).status == 409
      device = AccountsFixtures.device_fixture(%{home: "brewery", name: "Brewhouse"})
      token = AccountsFixtures.device_token_fixture(device, "Brewhouse Tab")
      assert call_device(token, :post, base, %{type: "lauter", staff_code: "1111"}).status == 403
    end
  end

  describe "the old routes are gone (§16)" do
    test "brew turns, log entries and the version's Brew Log route", ctx do
      batch = plan(ctx)

      for {m, path} <- [
            {:get, "/api/brew_turns?batch_id=#{batch.id}"},
            {:post, "/api/brew_turns"},
            {:get, "/api/batch_log_entries?batch_id=#{batch.id}"},
            {:post, "/api/batch_log_entries"},
            {:get, "/api/recipe_versions/#{ctx.v.id}/brew_log"}
          ],
          do: assert(status(ctx.user, m, path) == 404, path)

      # The batch JSON no longer carries the old turns.
      refute Map.has_key?(
               call(ctx.user, :get, "/api/batches/#{batch.id}")
               |> json_response(200)
               |> get_in(["data"]),
               "brew_turns"
             )
    end
  end

  describe "BatchPage.build/1 alone" do
    test "a recipe-less batch, before and after turn 1 starts", ctx do
      batch =
        plan!(brand!("[TEST] No recipe brand"), ctx.template, Tasks.today(), %{
          "volume_bbl" => "7"
        })

      assert %{turns: [], recipe: []} = BatchPage.build(reload(batch))
      {:ok, _} = BrewDay.start_turn(reload(batch), 1, %{}, ctx.user)
      reading!(batch, 1, %{"key" => "og", "value" => "1.050"}, ctx.user)
      %{turns: [t]} = BatchPage.build(reload(batch))
      assert t.status == "in_progress" and t.og_measured and t.ibu == nil
    end
  end
end
