defmodule RockcutApi.Fermentation.D69BatchPageTest do
  @moduledoc """
  D69 Stop 6 (§9, §4.3, decisions 33, 34, 36, 42; L16, L19; lead decisions
  5_2 #1): the batch page's fermentation parts (`Fermentation.BatchSection`
  through `GET …/page`): the Summary from the OG ledger (an OG of "—" with
  its reason), Phase, eOG, Attenuation, Next, FG and ABV from Set FG else
  the latest reading's; the Fermentation section before Brew day, while
  fermenting and once packaged; Edit Batch's seven typed fields refused
  when changed (an unchanged echo and null over null pass), shown
  read-only "typed before D69", and nothing in the app writing them; Add
  note from the brewhouse device with a code on both Logs; and one
  sentence per fermentation kind on the Log stage, the batch page's Log and
  the FG History. Made-up `[TEST]` data.
  """
  use RockcutApiWeb.ConnCase, async: false

  import Ecto.Query, only: [from: 2]
  import RockcutApi.PersonaFixtures, except: [reload: 1]
  import RockcutApi.ProductionFixtures

  alias RockcutApi.{AccountsFixtures, IngredientFixtures, RecipeFixtures, Recipes, Repo}
  alias RockcutApi.{StaffCodes, Tasks}
  alias RockcutApi.Brewing.Batch

  alias RockcutApi.Fermentation.{
    Added,
    BatchSection,
    Check,
    Checks,
    Fg,
    Og,
    Reading,
    Readings,
    Screen
  }

  alias RockcutApi.Ingredients.ProductFeatureValue
  alias RockcutApi.Production.{BatchPage, BrewDay, BrewTurnReading, Steps}
  alias RockcutApi.Recipes.Calc

  setup do
    p = personas(~w(owner breweryMgr brewer1 brewer2 bartender1))
    c = IngredientFixtures.grain_catalog!()
    d = IngredientFixtures.d65_catalog!()
    IngredientFixtures.stocked_lot!(c.product, ~D[2026-01-05], "2000", "G-1")
    dextrose = IngredientFixtures.none_product!(d.dextrose, "Powder", "lb")

    Repo.insert!(%ProductFeatureValue{
      product_id: dextrose.id,
      feature_type_id: IngredientFixtures.feature_type!("extract_fgdb").id,
      value: Decimal.new("91.3")
    })

    brand = brand!("[TEST] D69 page brand")
    recipe = RecipeFixtures.recipe!(brand, %{name: "[TEST] D69 page A"})
    draft = RecipeFixtures.version!(recipe)

    RecipeFixtures.line!(draft, %{
      section: "grist",
      product_id: c.product.id,
      amount: 300,
      unit: "lb",
      use: "mash"
    })

    {:ok, v} = Recipes.publish(draft.id, "minor", p["owner"])
    {:ok, _} = StaffCodes.set(p["brewer2"], "2222", p["breweryMgr"])
    %{p: p, user: p["brewer1"], dextrose: dextrose, brand: brand, v: v}
  end

  defp on(days), do: Date.add(Tasks.today(), days)
  defp ago(s), do: DateTime.add(DateTime.utc_now(:second), -s)

  defp plan(ctx, turns) do
    plan!(ctx.brand, ale_template!("Ale #{System.unique_integer([:positive])}"), Tasks.today(), %{
      "recipe_version_id" => ctx.v.id,
      "turns" => to_string(turns),
      "volume_bbl" => to_string(7 * turns)
    })
  end

  # Brewed today; each turn's knockout typed in SG (none when `og` is nil); Brew day checked off.
  defp brewed!(ctx, turns, og) do
    batch = plan(ctx, turns)

    for n <- 1..turns do
      {:ok, _} = BrewDay.start_turn(reload(batch), n, %{}, ctx.user)

      if og do
        for {key, value, unit} <- [{"og", og, "sg"}, {"knockout_volume", "7", nil}] do
          attrs = %{"key" => key, "value" => value}
          attrs = if unit, do: Map.put(attrs, "unit", unit), else: attrs
          {:ok, _} = BrewDay.set_reading(reload(batch), n, attrs, ctx.user)
        end
      end

      {:ok, _} = BrewDay.finish_turn(reload(batch), n, %{}, ctx.user)
    end

    {:ok, _} = Steps.complete(hd(BrewDay.brew_steps(batch.id)).id, %{}, ctx.user)
    reload(batch)
  end

  # Knockouts 4 h ago; 8.0 °P 3 h ago; 40 lb dextrose 2 h ago; 6.0 °P 1 h ago.
  defp fermenting!(ctx, turns \\ 2) do
    batch = brewed!(ctx, turns, "1.059")

    Repo.update_all(
      from(r in BrewTurnReading,
        join: t in assoc(r, :brew_turn),
        where: t.batch_id == ^batch.id and r.key == "og"
      ),
      set: [entered_at: ago(4 * 3600)]
    )

    {:ok, %{reading: early}} =
      Readings.add(batch, %{"gravity" => "8.0", "gravity_unit" => "plato"}, ctx.user)

    Repo.update_all(from(r in Reading, where: r.id == ^early.id), set: [at: ago(3 * 3600)])

    {:ok, %{key: key}} =
      Added.add(
        batch,
        %{
          "day" => 0,
          "section" => "sugar",
          "product_id" => ctx.dextrose.id,
          "amount_text" => "40"
        },
        ctx.user
      )

    {:ok, _} = Checks.check(batch, %{"lines" => [%{"key" => key}]}, ctx.user)

    Repo.update_all(from(c in Check, where: c.batch_id == ^batch.id),
      set: [added_at: ago(2 * 3600)]
    )

    {:ok, %{reading: late}} =
      Readings.add(
        batch,
        %{"gravity" => "6.0", "gravity_unit" => "plato", "temp_f" => "68"},
        ctx.user
      )

    Repo.update_all(from(r in Reading, where: r.id == ^late.id), set: [at: ago(3600)])
    %{batch: reload(batch), early: early, late: late}
  end

  defp page(user, batch),
    do: call(user, :get, "/api/production/batches/#{batch.id}/page") |> json_response(200)

  defp section(batch, today), do: BatchSection.build(batch, BatchPage.build(batch), today)

  describe "the Summary and the Fermentation section (§9, decisions 33, 36)" do
    test "fermenting: the ledger's OG and eOG, Phase, Next, FG and ABV on the latest, the section",
         ctx do
      %{batch: batch} = fermenting!(ctx)
      s = section(batch, on(7))
      sum = s.summary
      og = Calc.plato(1.059)
      ledger = Og.ledger(batch)

      assert_in_delta sum.og, og, 1.0e-6
      assert {sum.og_reason, sum.blended_turns, sum.og_turns} == {nil, 2, [1, 2]}
      assert_in_delta sum.eog, ledger.eog, 1.0e-9
      assert sum.eog > sum.og
      assert [%{name: "Dextrose (Corn Sugar)", day: 0}] = sum.eog_additions
      assert_in_delta sum.volume, ledger.volume, 1.0e-9
      assert sum.day == 7

      # FG not set: the latest reading's, marked latest.
      assert {sum.fg, sum.fg_latest} == {6.0, true}
      assert sum.abv == Og.abv(ledger.eog, 6.0)
      assert sum.attenuation == Og.attenuation(ledger.eog, 6.0)

      # Next: FDH due today (day 7), then the Set temp.
      assert [%{name: "FDH", today: true}, %{name: "Set temp - 58°", today: false} = n] = sum.next
      assert n.due_on == on(10)

      f = s.fermentation
      assert {f.state, f.day, f.of_days} == {"fermenting", 7, 20}
      assert [%{name: "FDH", state: "due"}] = f.due_steps
      assert f.latest_reading.gravity_plato == "6" and f.latest_reading.temp_f == "68"
      assert f.fg == nil

      assert f.counts == %{
               addition_days: 1,
               addition_days_done: 1,
               readings: 2,
               pitches: 0,
               plug_dumps: 0,
               plug_dumps_done: 0,
               harvests: 0,
               harvests_done: 0
             }

      # Set FG: FG and ABV from it; the attenuation on the eOG its ABV used.
      {:ok, _} = Fg.set(reload(batch), %{"gravity" => "5.0", "gravity_unit" => "plato"}, ctx.user)
      sum = section(reload(batch), on(7)).summary
      assert {sum.fg, sum.fg_latest, sum.abv} == {5.0, false, Og.abv(ledger.eog, 5.0)}
      assert sum.attenuation == Og.attenuation(ledger.eog, 5.0)
      assert section(reload(batch), on(7)).fermentation.fg.plato == "5"

      # The page carries it all; the summary keeps D66's tanks, dates and IBU.
      body = page(ctx.user, batch)["data"]
      assert body["summary"]["fg"] == 5.0 and Map.has_key?(body["summary"], "tanks")
      assert body["fermentation"]["state"] == "fermenting"
      assert Enum.map(body["og_ledger"]["rows"], & &1["kind"]) == ~w(turn turn addition)
      assert body["typed"] == %{}
    end

    test "before Brew day: nothing fermenting yet, Next is Brew day; no knockout gravity: OG — with the reason",
         ctx do
      planned = plan(ctx, 1)
      s = section(planned, Tasks.today())
      assert s.fermentation == %{state: "not_yet"}
      assert [%{name: "Brew day", today: true} | _] = s.summary.next
      assert {s.summary.og, s.summary.og_reason} == {nil, nil}

      batch = brewed!(ctx, 2, nil)
      sum = section(batch, Tasks.today()).summary
      assert {sum.og, sum.eog} == {nil, nil}
      assert sum.og_reason == "Turns 1 and 2 have no knockout gravity"
      assert sum.volume != nil

      # The Fermentation screen's Targets say the same (lead decisions 5_2 #1).
      assert Screen.build(batch).targets.batch.og_reason == sum.og_reason
    end

    test "once packaged: a read-only summary, nothing due", ctx do
      %{batch: batch} = fermenting!(ctx, 1)
      Repo.update_all(from(b in Batch, where: b.id == ^batch.id), set: [status: "completed"])
      f = section(reload(batch), on(7)).fermentation
      assert f.state == "packaged"
      assert {f.due_steps, f.due_lines} == {[], []}
      assert f.latest_reading.gravity_plato == "6"
    end
  end

  describe "Edit Batch's seven typed fields (decision 34, L16)" do
    test "a changed value is refused with a sentence; an unchanged echo and null over null pass",
         ctx do
      batch = plan(ctx, 1)
      path = "/api/batches/#{batch.id}"

      for {field, value, sentence} <- [
            {"actual_og", "1.061", "Actual OG comes from the turns' knockout readings now"},
            {"actual_fg", "1.012", "Actual FG comes from Set FG on the Fermentation screen now"},
            {"actual_abv", 6.5, "Actual ABV comes from Set FG"},
            {"actual_volume", "14", "Actual Volume comes from the turns"},
            {"ferm_start_date", "2026-12-01", "Ferm Start Date comes from the Gantt now"},
            {"ferm_end_date", "2026-12-20", "Ferm End Date comes from the Gantt"},
            {"ferm_temp", "66", "Ferm Temp comes from the Gantt"},
            {"ferm_temp", "warm", "Ferm Temp comes from the Gantt"}
          ] do
        assert %{"errors" => %{"base" => [msg]}} =
                 call(ctx.user, :put, path, %{field => value, "notes" => "x"})
                 |> json_response(422),
               field

        assert msg =~ sentence, "#{field}: #{msg}"
        assert msg =~ "so it can't be typed here."
      end

      # Nothing was saved by the refused requests.
      assert reload(batch).notes == nil

      # An old cached dialog sends all seven back as null over null: it saves.
      nulls = Map.new(Batch.typed_fields(), &{to_string(&1), nil})

      assert call(ctx.user, :put, path, Map.put(nulls, "notes", "kept"))
             |> json_response(200)

      assert reload(batch).notes == "kept"

      # A batch typed before D69 echoes its stored values (another spelling of the same
      # number, a blank for a null): it saves; a change to one is refused.
      Repo.update_all(from(b in Batch, where: b.id == ^batch.id),
        set: [
          actual_fg: Decimal.new("1.012"),
          ferm_temp: Decimal.new("66"),
          ferm_start_date: ~D[2026-11-02]
        ]
      )

      echo = %{
        "actual_fg" => "1.0120",
        "ferm_temp" => 66,
        "ferm_start_date" => "2026-11-02",
        "actual_og" => "",
        "notes" => "echo"
      }

      assert call(ctx.user, :put, path, echo) |> json_response(200)
      assert reload(batch).notes == "echo"

      assert %{"errors" => %{"base" => [msg]}} =
               call(ctx.user, :put, path, %{"actual_fg" => "1.010"}) |> json_response(422)

      assert msg =~ "Actual FG"
      assert Decimal.eq?(reload(batch).actual_fg, Decimal.new("1.012"))

      # A new batch can't carry one either.
      assert %{"errors" => %{"base" => [_]}} =
               call(ctx.user, :post, "/api/batches", %{
                 "brand_id" => ctx.brand.id,
                 "status" => "planned",
                 "actual_og" => "1.050"
               })
               |> json_response(422)

      # L16: the stored values show read-only on the batch page.
      typed = page(ctx.user, batch)["data"]["typed"]
      assert Map.keys(typed) |> Enum.sort() == ~w(actual_fg ferm_start_date ferm_temp)
      assert typed["ferm_start_date"] == "2026-11-02"
    end

    test "nothing in the app, its seeds or its imports writes them", _ctx do
      root = Path.expand("../../..", __DIR__)

      files =
        (Path.wildcard(Path.join(root, "lib/**/*.{ex,exs}")) ++
           Path.wildcard(Path.join(root, "priv/repo/**/*.{ex,exs}")))
        |> Enum.reject(&String.contains?(&1, "priv/repo/migrations"))

      keys = ~w(actual_og actual_fg actual_abv actual_volume ferm_start_date ferm_end_date)

      writers =
        for f <- files,
            text = File.read!(f),
            Enum.any?(keys, &String.contains?(text, &1)) or text =~ ~r/[^_"]ferm_temp:/,
            do: Path.relative_to(f, root)

      # The schema (its refusal), the batch JSON and the list's fallback (6_1 #1; read only) name them; nothing else.
      assert Enum.sort(writers) == [
               "lib/rockcut_api/brewing/batch.ex",
               "lib/rockcut_api/brewing/brew_turn.ex",
               # D73: the calculated ABV reads `actual_abv`.
               "lib/rockcut_api/fermentation/abv.ex",
               "lib/rockcut_api/fermentation/batch_section.ex",
               "lib/rockcut_api/fermentation/list_values.ex",
               "lib/rockcut_api_web/controllers/json_helpers.ex"
             ]

      # brew_turn.ex names them in a comment only (the turn's own old columns).
      refute File.read!(Path.join(root, "lib/rockcut_api/brewing/brew_turn.ex")) =~
               ~r/field :actual_og/
    end
  end

  describe "+ Add note and one Log (decision 42, L19)" do
    test "Add note from the brewhouse device with a code: on the Log stage and the batch page's Log; no reading",
         ctx do
      %{batch: batch} = fermenting!(ctx, 1)
      device = AccountsFixtures.device_fixture(%{home: "brewery", name: "Brewhouse"})
      token = AccountsFixtures.device_token_fixture(device, "Brewhouse Tab")
      path = "/api/production/batches/#{batch.id}/log_entries"
      readings = length(Readings.list(batch.id))

      assert %{"error" => "staff_code_required"} =
               call_device(token, :post, path, %{notes: "Krausen fell"}) |> json_response(422)

      r =
        call_device(token, :post, path, %{
          notes: "Krausen fell, smells clean",
          at: "now",
          staff_code: "2222"
        })
        |> json_response(201)

      assert r["data"]["by"]["id"] == ctx.p["brewer2"].id and r["data"]["device"] == "Brewhouse"

      stage = Screen.build(reload(batch)).log

      assert [%{source: "note", text: "Krausen fell, smells clean", device: "Brewhouse"}] =
               Enum.filter(stage, &(&1.source == "note"))

      log = page(ctx.user, batch)["data"]["log"]

      assert [%{"text" => "Krausen fell, smells clean", "device" => "Brewhouse"}] =
               Enum.filter(log, &(&1["source"] == "note"))

      assert length(Readings.list(batch.id)) == readings
    end

    test "every fermentation kind says the same on the Log stage, the batch page's Log and the FG History",
         ctx do
      %{batch: batch, late: late} = fermenting!(ctx)
      {:ok, _} = Fg.set(reload(batch), %{"reading_id" => to_string(late.id)}, ctx.user)

      {:ok, _} =
        Fg.set(
          reload(batch),
          %{"gravity" => "5.5", "gravity_unit" => "plato", "note" => "Settled"},
          ctx.user
        )

      fdh = Enum.find(Screen.build(reload(batch), on(7)).steps, &(&1.name == "FDH"))
      {:ok, _} = Steps.complete(fdh.id, %{"answer" => "move_only"}, ctx.user)

      {:ok, _} =
        RockcutApi.Production.BatchLog.add_note(
          reload(batch),
          %{"notes" => "Smells clean"},
          ctx.user
        )

      s = Screen.build(reload(batch), on(7))
      stage = s.log
      kinds = stage |> Enum.map(& &1.kind) |> MapSet.new()

      for k <-
            ~w(ferm_reading_added ferm_added ferm_checked eog_changed turn_joined fg_set fg_changed step_checked note) do
        assert k in kinds, "the Log stage has no #{k}: #{inspect(MapSet.to_list(kinds))}"
      end

      page_log = page(ctx.user, batch)["data"]["log"]
      by_key = Map.new(page_log, &{{&1["source"], &1["id"], &1["kind"]}, &1})

      for e <- stage do
        p = by_key[{e.source, e.id, e.kind}]
        assert p, "the batch page's Log lacks #{e.source} #{e.kind}"
        assert p["text"] == e.text, "#{e.kind}: #{p["text"]} vs #{e.text}"
        assert p["text_sg"] == Map.get(e, :text_sg), e.kind
      end

      # The FG History (the Readings stage) is the same entries.
      for h <- s.fg.history do
        assert Enum.find(stage, &(&1.source == "batch" and &1.id == h.id)).text == h.text
      end

      eog = Enum.find(stage, &(&1.kind == "eog_changed"))
      ledger = Og.ledger(reload(batch))

      assert eog.text ==
               "eOG #{:erlang.float_to_binary(ledger.og, decimals: 1)} → #{:erlang.float_to_binary(ledger.eog, decimals: 1)} °P · Dextrose (Corn Sugar) day 0"

      assert eog.text_sg =~ ~r/^eOG 1\.\d{3} → 1\.\d{3} SG/

      joined = Enum.find(stage, &(&1.kind == "turn_joined"))
      # (The fixture's batch has no tank, so no "into FV3".)
      assert joined.text =~
               ~r/^Turn 2( into .+)? · OG \d+\.\d → \d+\.\d °P \(turns 1–2\) · 7\.0 → 14\.0 bbl$/

      # Newest first on the stage, oldest first on the page (the page lists it newest first).
      assert stage == Enum.sort_by(stage, &DateTime.to_unix(&1.at), :desc)
    end
  end

  # Lead decisions 6_1 #3: no "· None" (the library's no-manufacturer label) in a sentence.
  test "a product with no manufacturer: the sentence names it without \"· None\"" do
    alias RockcutApi.Production.TurnSentences

    line = %{"line" => "Dextrose Dry · None", "amount" => "40", "unit" => "lb", "lots" => []}

    assert TurnSentences.text("ferm_checked", %{"lines" => [line]}) =~
             ~r/^Checked Dextrose Dry: 40 lb/

    assert TurnSentences.text("ferm_checked", %{"group" => "Day 0", "lines" => [line, line]}) =~
             ~r/^Checked Day 0: Dextrose Dry 40 lb.*, Dextrose Dry 40 lb/

    assert TurnSentences.text("ferm_added", Map.merge(line, %{"day" => 0})) ==
             "Added Dextrose Dry 40 lb to this batch (day 0)"

    assert TurnSentences.text("checked", line) =~ ~r/^Checked Dextrose Dry: 40 lb/
    # A maker's name stays.
    assert TurnSentences.text("ferm_unchecked", %{line | "line" => "Briess 2-Row"}) =~
             "Briess 2-Row"
  end
end
