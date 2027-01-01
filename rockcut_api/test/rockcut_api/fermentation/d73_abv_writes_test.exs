defmodule RockcutApi.Fermentation.D73AbvWritesTest do
  @moduledoc """
  D73 §5 (L6–L8, L10): recording the actual ABV and changing the listed one
  through the API: who may, every status, a split's parent and parts, stale
  and repeated saves, events and histories; what packaging saves (full,
  partial, and Split), un-checking it, and Undo of each; the payloads; and
  that FG, attenuation, and the readings don't change. Made-up `[TEST]` data.
  """
  use RockcutApiWeb.ConnCase, async: false

  import RockcutApi.PersonaFixtures, except: [reload: 1]
  import RockcutApi.ProductionFixtures
  import Ecto.Query, only: [from: 2]

  alias RockcutApi.{
    AccountsFixtures,
    BrewerySettings,
    IngredientFixtures,
    RecipeFixtures,
    Recipes,
    Repo,
    StaffCodes,
    Tasks
  }

  alias RockcutApi.Brewing.{Batch, Brand}
  alias RockcutApi.Fermentation.{Fg, ListValues, Readings, Screen}
  alias RockcutApi.Production.{BatchEvent, BrewDay, Splits, Steps, Undo}

  @columns ~w(recorded_abv recorded_abv_note recorded_abv_at recorded_abv_by_id recorded_abv_device_id
              listed_abv listed_abv_source listed_abv_actual listed_abv_note listed_abv_at listed_abv_by_id
              listed_abv_device_id)a

  setup do
    p = personas(~w(owner breweryMgr brewer1 brewer2 bartender1))
    c = IngredientFixtures.grain_catalog!()
    IngredientFixtures.stocked_lot!(c.product, ~D[2026-01-05], "2000", "G-1")

    brand =
      "[TEST] D73 ABV"
      |> brand!()
      |> Ecto.Changeset.change(target_abv: Decimal.new("5.0"))
      |> Repo.update!()

    draft = RecipeFixtures.version!(RecipeFixtures.recipe!(brand, %{name: "[TEST] D73 ABV"}))

    RecipeFixtures.line!(draft, %{
      section: "grist",
      product_id: c.product.id,
      amount: 300,
      unit: "lb",
      use: "mash"
    })

    {:ok, v} = Recipes.publish(draft.id, "minor", p["owner"])
    %{p: p, user: p["brewer1"], brand: brand, v: v}
  end

  ## Helpers

  defp plan(ctx) do
    plan!(ctx.brand, ale_template!("Ale #{System.unique_integer([:positive])}"), Tasks.today(), %{
      "recipe_version_id" => ctx.v.id,
      "turns" => "1",
      "volume_bbl" => "7"
    })
  end

  defp brewed!(ctx) do
    batch = plan(ctx)
    {:ok, _} = BrewDay.start_turn(reload(batch), 1, %{}, ctx.user)
    og = %{"key" => "og", "value" => "1.059", "unit" => "sg"}
    {:ok, _} = BrewDay.set_reading(reload(batch), 1, og, ctx.user)
    {:ok, _} = BrewDay.finish_turn(reload(batch), 1, %{}, ctx.user)
    {:ok, _} = Steps.complete(hd(BrewDay.brew_steps(batch.id)).id, %{}, ctx.user)
    reload(batch)
  end

  # Set FG's ABV as `abv`, whatever the eOG gives.
  defp calculated!(batch, abv) do
    Repo.update_all(from(b in Batch, where: b.id == ^batch.id),
      set: [fg_plato: Decimal.new("2.5"), fg_abv: Decimal.new(abv)]
    )

    reload(batch)
  end

  defp status!(batch, status) do
    Repo.update_all(from(b in Batch, where: b.id == ^batch.id), set: [status: status])
    reload(batch)
  end

  defp put(user, batch, what, params) do
    conn = call(user, :put, "/api/production/batches/#{batch.id}/fermentation/#{what}", params)
    {conn.status, Jason.decode!(conn.resp_body)}
  end

  defp put!(user, batch, what, params) do
    assert {200, %{"data" => %{"abv" => abv}}} = put(user, batch, what, params)
    abv
  end

  defp refused(user, batch, what, params) do
    assert {422, %{"errors" => %{"base" => [sentence]}}} = put(user, batch, what, params)
    sentence
  end

  defp abv_events(batch),
    do:
      Repo.all(
        from(e in BatchEvent,
          where: e.batch_id == ^batch.id and like(e.kind, "abv_%"),
          order_by: e.id
        )
      )

  defp kinds(batch), do: Enum.map(abv_events(batch), & &1.kind)
  defp columns(batch), do: batch |> reload() |> Map.take(@columns)
  defp num(d), do: d && Decimal.to_float(d)

  defp listed(batch) do
    v = ListValues.for_batches([reload(batch)])[batch.id]
    {v.listed_abv, v.listed_abv_text, v.listed_abv_flag}
  end

  defp tracked!(ctx, batch, fun) do
    {:ok, {_, token}} = Undo.track(ctx.user, %{batches: [batch.id]}, fun)
    token
  end

  defp package!(ctx, batch, user \\ nil) do
    step = named(batch, "Package")

    tracked!(ctx, batch, fn ->
      Steps.complete(step.id, %{"answer" => "move_only"}, user || ctx.user)
    end)
  end

  defp unpackage!(ctx, batch) do
    step = named(batch, "Package")
    tracked!(ctx, batch, fn -> Steps.uncomplete(step.id, ctx.user) end)
  end

  defp split!(batch) do
    fv = tank!("[TEST] FV #{System.unique_integer([:positive])}")

    {:ok, %{part_ids: ids}} =
      Splits.split(reload(batch), %{
        "due_on" => Date.to_iso8601(Date.add(Tasks.today(), 5)),
        "parts" => [
          %{"stays" => true, "volume_bbl" => "3.5"},
          %{"tank_id" => fv.id, "volume_bbl" => "3.5"}
        ]
      })

    Enum.map(ids, &Repo.get!(Batch, &1))
  end

  ## Writes

  describe "Record actual ABV" do
    test "records, changes, and clears it, with who, when, a note, and events", ctx do
      batch = ctx |> brewed!() |> calculated!("7.4")

      abv = put!(ctx.user, batch, "recorded_abv", %{abv: "4.2", note: " Blended "})

      assert %{"value" => 4.2, "source" => "recorded", "calculated" => 7.4} = abv["actual"]
      today = Date.to_iso8601(Tasks.today())

      assert %{"note" => "Blended", "date" => ^today, "device" => nil, "by" => %{"id" => id}} =
               abv["actual"]["recorded"]

      assert id == ctx.user.id
      assert abv["can"] == %{"record" => true, "list" => true}
      # 0.8 under the target of 5.0.
      assert %{"value" => 4.5, "flag" => "Actual is 0.8 under target. Listed at 4.5%."} =
               abv["listed"]

      abv = put!(ctx.p["brewer2"], batch, "recorded_abv", %{abv: 4.3, note: "Lab"})
      assert abv["actual"]["recorded"]["by"]["id"] == ctx.p["brewer2"].id
      put!(ctx.user, batch, "recorded_abv", %{abv: "4.3"})
      abv = put!(ctx.user, batch, "recorded_abv", %{use_calculated: true})

      assert %{"value" => 7.4, "source" => "calculated", "recorded" => nil} = abv["actual"]
      assert columns(batch) |> Map.values() |> Enum.all?(&is_nil/1)

      assert Enum.map(abv["actual"]["history"], & &1["text"]) == [
               "Cleared actual ABV 4.3 %: calculated 7.4 %",
               "Changed the note on actual ABV 4.3 % (calculated 7.4 %)",
               "Changed actual ABV 4.2 % → 4.3 % (calculated 7.4 %) · Lab",
               "Recorded actual ABV 4.2 % (calculated 7.4 %) · Blended"
             ]

      assert abv["listed"]["history"] == []
    end

    test "with no FG, and with nothing calculated to go back to", ctx do
      batch = brewed!(ctx)
      assert %{"actual" => %{"value" => 5.1}} = put!(ctx.user, batch, "recorded_abv", %{abv: 5.1})
      abv = put!(ctx.user, batch, "recorded_abv", %{use_calculated: true})
      assert %{"value" => nil, "source" => nil} = abv["actual"]
      assert abv["listed"]["text"] == "Not set until the ABV is known"
    end

    test "FG, attenuation, the readings, and their ABV don't change", ctx do
      batch = brewed!(ctx)

      for g <- ["8.0", "3.0"],
          do:
            {:ok, _} =
              Readings.add(batch, %{"gravity" => g, "gravity_unit" => "plato"}, ctx.user)

      {:ok, _} = Fg.set(batch, %{"gravity" => "3.0", "gravity_unit" => "plato"}, ctx.user)

      see = fn ->
        s = Screen.build(reload(batch))
        page = call(ctx.user, :get, "/api/production/batches/#{batch.id}/page")
        sum = json_response(page, 200)["data"]["summary"]

        {s.readings, Map.delete(s.fg, :history), s.targets.batch.fg, s.og_ledger,
         Map.take(sum, ~w(fg attenuation fg_latest og eog))}
      end

      before = see.()
      put!(ctx.user, batch, "recorded_abv", %{abv: "4.2"})
      assert see.() == before
    end
  end

  describe "Change listed ABV" do
    test "sets it, keeps it when the actual changes, and goes back to the suggestion", ctx do
      batch = ctx |> brewed!() |> calculated!("5.5")
      assert listed(batch) == {5.2, nil, "Actual is 0.5 over target. Listed at 5.2%."}

      # Outside the tolerance: saved, and accepted rather than flagged.
      abv = put!(ctx.user, batch, "listed_abv", %{abv: "5.0", note: "Label"})

      assert %{
               "value" => 5.0,
               "source" => "brewer",
               "accepted" => true,
               "flag" => nil,
               "suggested" => 5.2,
               "saved" => %{"note" => "Label", "by" => %{"name" => name}}
             } = abv["listed"]

      assert name == ctx.user.name
      said = "Listed is 0.5 from the actual. #{name} chose this."
      assert abv["listed"]["accepted_text"] == said
      page = ctx.user |> call(:get, "/api/production/batches/#{batch.id}/page")
      assert json_response(page, 200)["data"]["summary"]["listed_abv_accepted_text"] == said

      # A different actual opens the flag; the same number again accepts it.
      abv = put!(ctx.user, batch, "recorded_abv", %{abv: "5.6"})
      assert %{"accepted" => false, "flag" => "Listed is 0.6 from the actual."} = abv["listed"]
      assert abv["listed"]["accepted_text"] == nil
      abv = put!(ctx.user, batch, "listed_abv", %{abv: "5.0", note: "Label"})
      assert %{"accepted" => true, "flag" => nil} = abv["listed"]

      abv = put!(ctx.user, batch, "listed_abv", %{use_suggested: true})
      assert %{"value" => 5.3, "source" => "suggested", "saved" => nil} = abv["listed"]

      assert Enum.map(abv["listed"]["history"], & &1["text"]) == [
               "Cleared listed ABV 5.0 %: suggested 5.3 %",
               "Kept listed ABV 5.0 % (actual 5.6 %) · Label",
               "Changed listed ABV 5.2 % → 5.0 % (actual 5.5 %) · Label"
             ]
    end

    test "saved before the actual is known; the first actual outside the tolerance flags it",
         ctx do
      batch = brewed!(ctx)
      abv = put!(ctx.user, batch, "listed_abv", %{abv: "5"})
      assert %{"value" => 5.0, "flag" => nil, "accepted" => false} = abv["listed"]
      calculated!(batch, "5.6")
      assert listed(batch) == {5.0, nil, "Listed is 0.6 from the actual."}
    end
  end

  describe "refusals" do
    test "what is sent: 0 to 100, one decimal, and a note of 2,000 characters", ctx do
      batch = brewed!(ctx)

      for {what, name} <- [{"recorded_abv", "actual ABV"}, {"listed_abv", "listed ABV"}] do
        for {value, sentence} <- [
              {nil, "Enter the #{name}."},
              {" ", "Enter the #{name}."},
              {"4.25", "Enter the #{name} with one decimal at most, like 4.2."},
              {4.25, "Enter the #{name} with one decimal at most, like 4.2."},
              {"-0.1", "The #{name} must be between 0 and 100 %."},
              {"100.1", "The #{name} must be between 0 and 100 %."},
              {"1e1", "Enter the #{name} as a number."},
              {"NaN", "Enter the #{name} as a number."},
              {"four", "Enter the ABV as a number."},
              {%{"a" => 1}, "Enter the ABV as a number."}
            ],
            do:
              assert({value, refused(ctx.user, batch, what, %{abv: value})} == {value, sentence})

        assert refused(ctx.user, batch, what, %{abv: "5", note: String.duplicate("é", 2001)}) ==
                 "Keep the note to 2,000 characters."

        assert refused(ctx.user, batch, what, %{abv: "5", note: ["x"]}) ==
                 "Write the note as text."

        assert abv_events(batch) == []

        for value <- ["0", "100", "4.20", ".5"],
            do: put!(ctx.user, batch, what, %{abv: value, note: String.duplicate("é", 2000)})

        Repo.delete_all(from(e in BatchEvent, where: e.batch_id == ^batch.id))
      end
    end

    test "by status: not planned, brewing, or dumped", ctx do
      batch = brewed!(ctx)

      for {status, refusal} <- [
            {"planned", "after Brew day is checked off."},
            {"brewing", "after Brew day is checked off."},
            {"dumped", "This batch was dumped, so its ABV can't change."},
            {"fermenting", nil},
            {"conditioning", nil},
            {"completed", nil}
          ],
          {what, back} <- [{"recorded_abv", :use_calculated}, {"listed_abv", :use_suggested}] do
        batch = status!(batch, status)

        if refusal do
          assert refused(ctx.user, batch, what, %{abv: "5"}) =~ refusal
          assert refused(ctx.user, batch, what, %{back => true}) =~ refusal
          can = RockcutApi.Fermentation.Abv.json(batch, ctx.user).can
          assert can == %{record: false, list: false}
        else
          put!(ctx.user, batch, what, %{abv: "5"})
        end
      end
    end

    test "a split's parent is refused; each part has its own", ctx do
      batch = ctx |> brewed!() |> calculated!("5.5")
      put!(ctx.user, batch, "listed_abv", %{abv: "5.0"})
      [one, two] = split!(batch)
      assert listed(batch) == {nil, nil, nil}

      for what <- ["recorded_abv", "listed_abv"],
          params <- [%{abv: "5"}, %{use_calculated: true, use_suggested: true}],
          do:
            assert(
              refused(ctx.user, batch, what, params) ==
                "This batch was split. Set it on each part."
            )

      put!(ctx.user, one, "recorded_abv", %{abv: "4.4"})
      put!(ctx.user, two, "listed_abv", %{abv: "4.9"})
      assert listed(one) == {4.7, nil, "Actual is 0.6 under target. Listed at 4.7%."}
      assert {4.9, nil, nil} = listed(two)
    end

    test "only Brewery people, and the brewhouse device with a code", ctx do
      batch = brewed!(ctx)
      {:ok, _} = StaffCodes.set(ctx.p["brewer2"], "2222", ctx.p["breweryMgr"])
      device = AccountsFixtures.device_fixture(%{home: "brewery", name: "Brewhouse"})
      token = AccountsFixtures.device_token_fixture(device, "Brewhouse Tab")
      base = "/api/production/batches/#{batch.id}/fermentation"

      for {what, part, column} <- [
            {"recorded_abv", ["actual", "recorded"], :recorded_abv_device_id},
            {"listed_abv", ["listed", "saved"], :listed_abv_device_id}
          ] do
        assert {403, _} = put(ctx.p["bartender1"], batch, what, %{abv: "5"})
        conn = call_device(token, :put, "#{base}/#{what}", %{abv: "5"})
        assert %{"error" => "staff_code_required"} = json_response(conn, 422)

        conn = call_device(token, :put, "#{base}/#{what}", %{abv: "5", staff_code: "2222"})
        body = json_response(conn, 200)
        assert body["recorded_as"] == ctx.p["brewer2"].name
        saved = get_in(body, ["data", "abv" | part])
        assert saved["by"]["id"] == ctx.p["brewer2"].id
        assert saved["device"] == "Brewhouse"
        assert Map.fetch!(columns(batch), column) == device.id
      end

      assert Enum.all?(abv_events(batch), &(&1.device_id == device.id))
    end

    test "Edit Batch's typed ABV points to Record actual", ctx do
      batch = brewed!(ctx)
      conn = call(ctx.user, :put, "/api/batches/#{batch.id}", %{actual_abv: "4.2"})

      assert json_response(conn, 422)["errors"]["base"] == [
               "Actual ABV comes from Set FG or Record actual on the Fermentation screen now, so it can't be typed here."
             ]

      # Nor are the new columns taken there.
      conn =
        call(ctx.user, :put, "/api/batches/#{batch.id}", %{recorded_abv: "4", listed_abv: "4"})

      assert json_response(conn, 200)
      assert columns(batch) |> Map.values() |> Enum.all?(&is_nil/1)
    end
  end

  describe "lock_version" do
    test "a stale change is 409; a repeat writes nothing, even with the old version", ctx do
      batch = ctx |> brewed!() |> calculated!("5.5")
      v = batch.lock_version

      for {what, back} <- [{"recorded_abv", :use_calculated}, {"listed_abv", :use_suggested}] do
        v = if what == "recorded_abv", do: v, else: reload(batch).lock_version
        save = %{abv: "5.0", note: "One", lock_version: v}
        assert %{"lock_version" => now} = put!(ctx.user, batch, what, save)
        assert now == v + 1
        saved = columns(batch)
        count = length(abv_events(batch))

        # The answer was lost: sent again as it was, by the same person or another.
        for user <- [ctx.user, ctx.p["brewer2"]],
            do: assert(%{"lock_version" => ^now} = put!(user, batch, what, save))

        assert {columns(batch), length(abv_events(batch))} == {saved, count}

        for change <- [%{abv: "5.1"}, %{abv: "5.0", note: "Two"}, %{back => true}] do
          assert {409, body} = put(ctx.user, batch, what, Map.put(change, :lock_version, v))
          assert inspect(body) =~ "Someone changed this batch since you opened it."
        end

        assert columns(batch) == saved

        clear = %{back => true, lock_version: now}
        assert %{"lock_version" => cleared} = put!(ctx.user, batch, what, clear)
        assert cleared == now + 1
        assert %{"lock_version" => ^cleared} = put!(ctx.user, batch, what, clear)
        assert length(abv_events(batch)) == count + 1
      end
    end
  end

  # Set FG changes the actual but not `lock_version`: the listed write says which actual it was typed against.
  describe "the actual the person saw" do
    test "changed by Set FG: 409, whatever the version says, and nothing is saved", ctx do
      batch = ctx |> brewed!() |> calculated!("5.5")
      v = batch.lock_version
      calculated!(batch, "5.6")
      saved = columns(batch)

      for change <- [
            %{abv: "5.0"},
            %{abv: "5.0", lock_version: v},
            %{abv: "5.0", lock_version: v - 1}
          ],
          seen <- [5.5, "5.5", nil, ""] do
        assert {409, body} = put(ctx.user, batch, "listed_abv", Map.put(change, :actual, seen))
        assert inspect(body) =~ "The actual ABV is 5.6% now. Check the listed ABV again."
      end

      assert {columns(batch), abv_events(batch)} == {saved, []}

      # The same, and left out: saved.
      abv = put!(ctx.user, batch, "listed_abv", %{abv: "5.0", actual: 5.6, lock_version: v})
      assert %{"value" => 5.0, "accepted" => true} = abv["listed"]
      put!(ctx.user, batch, "listed_abv", %{abv: "5.1"})
    end

    test "no actual: null passes; none now is refused", ctx do
      batch = brewed!(ctx)
      put!(ctx.user, batch, "listed_abv", %{abv: "5.0", actual: nil})

      assert {409, body} = put(ctx.user, batch, "listed_abv", %{abv: "5.1", actual: 5.5})
      assert inspect(body) =~ "The actual ABV isn't known now. Check the listed ABV again."
    end

    test "a repeat that changes nothing still passes; going back to the suggestion is checked",
         ctx do
      batch = ctx |> brewed!() |> calculated!("5.5")
      save = %{abv: "5.0", actual: 5.5, lock_version: batch.lock_version}
      put!(ctx.user, batch, "listed_abv", save)
      put!(ctx.user, batch, "listed_abv", save)
      assert kinds(batch) == ["abv_listed"]

      # The actual moved: the same number is a real change now (it would accept the new actual).
      calculated!(batch, "5.6")
      assert {409, _} = put(ctx.user, batch, "listed_abv", save)
      back = %{use_suggested: true, actual: 5.5}
      assert {409, _} = put(ctx.user, batch, "listed_abv", back)
      put!(ctx.user, batch, "listed_abv", %{back | actual: 5.6})
      # Already back: nothing to change, whatever it saw.
      put!(ctx.user, batch, "listed_abv", back)
      assert kinds(batch) == ["abv_listed", "abv_listed_cleared"]
    end

    test "not a number: refused with a sentence", ctx do
      batch = ctx |> brewed!() |> calculated!("5.5")

      for bad <- ["five", [5], %{"a" => 1}],
          do:
            assert(
              refused(ctx.user, batch, "listed_abv", %{abv: "5.0", actual: bad}) ==
                "Enter the actual ABV as a number."
            )
    end
  end

  ## A split (Matt, 2026-12-31: each part starts with the recorded ABV)

  describe "a split" do
    @recorded ~w(recorded_abv recorded_abv_note recorded_abv_at recorded_abv_by_id recorded_abv_device_id)a

    defp api_split!(ctx, batch) do
      fv = tank!("[TEST] FV #{System.unique_integer([:positive])}")

      body =
        ctx.p["brewer2"]
        |> call(:post, "/api/production/batches/#{batch.id}/split", %{
          due_on: Date.to_iso8601(Date.add(Tasks.today(), 5)),
          parts: [%{stays: true, volume_bbl: "3.5"}, %{tank_id: fv.id, volume_bbl: "3.5"}]
        })
        |> json_response(201)

      parts =
        Repo.all(from(b in Batch, where: b.split_parent_id == ^batch.id, order_by: b.part_number))

      {parts, body["undo_token"]}
    end

    defp record_from_device!(ctx, batch) do
      {:ok, _} = StaffCodes.set(ctx.p["brewer1"], "1111", ctx.p["breweryMgr"])
      device = AccountsFixtures.device_fixture(%{home: "brewery", name: "Brewhouse"})
      token = AccountsFixtures.device_token_fixture(device, "Brewhouse Tab")
      path = "/api/production/batches/#{batch.id}/fermentation/recorded_abv"
      save = %{abv: "4.2", note: "Blended", staff_code: "1111"}
      assert call_device(token, :put, path, save).status == 200

      # Recorded yesterday, so a copy is told from a new record.
      Repo.update_all(from(b in Batch, where: b.id == ^batch.id),
        set: [recorded_abv_at: DateTime.add(DateTime.utc_now(:second), -86_400)]
      )

      device
    end

    test "copies the recorded ABV to each part, not the override; each copy is its own", ctx do
      batch = ctx |> brewed!() |> calculated!("7.4")
      device = record_from_device!(ctx, batch)
      put!(ctx.user, batch, "listed_abv", %{abv: "5.0"})
      parent = columns(batch)
      {[one, two], _} = api_split!(ctx, batch)

      assert parent.recorded_abv_device_id == device.id
      assert columns(batch) == parent

      for part <- [one, two] do
        got = columns(part)
        assert Map.take(got, @recorded) == Map.take(parent, @recorded)
        assert got |> Map.drop(@recorded) |> Map.values() |> Enum.all?(&is_nil/1)
        assert listed(part) == {4.5, nil, "Actual is 0.8 under target. Listed at 4.5%."}

        # Its History and its Log both say where it came from; the person is who split it.
        said = "Actual ABV 4.2 % carried over from the batch at the split · Blended"
        assert [h] = RockcutApi.Fermentation.Abv.json(reload(part)).actual.history
        assert {h.text, h.by.id} == {said, ctx.p["brewer2"].id}
        assert said in Enum.map(Screen.batch_log(reload(part)), & &1.text)
      end

      copy = columns(two)
      put!(ctx.user, one, "recorded_abv", %{abv: "4.4"})
      assert {columns(two), columns(batch)} == {copy, parent}

      changed = columns(one)
      abv = put!(ctx.user, two, "recorded_abv", %{use_calculated: true})
      assert %{"value" => nil, "source" => nil} = abv["actual"]
      assert {columns(one), columns(batch)} == {changed, parent}
    end

    test "with only a calculated ABV, copies nothing and writes no event", ctx do
      batch = ctx |> brewed!() |> calculated!("5.5")
      {parts, _} = api_split!(ctx, batch)

      for part <- parts do
        assert columns(part) |> Map.values() |> Enum.all?(&is_nil/1)
        assert abv_events(part) == []
      end
    end

    test "Undo split: the parent's numbers count again, with no carried-over event; Undo of that",
         ctx do
      batch = ctx |> brewed!() |> calculated!("7.4")
      record_from_device!(ctx, batch)
      put!(ctx.user, batch, "listed_abv", %{abv: "5.0"})
      parent = columns(batch)
      {[one, two], _} = api_split!(ctx, batch)
      put!(ctx.user, one, "recorded_abv", %{abv: "4.4"})
      parts = {columns(one), columns(two)}

      token = tracked!(ctx, batch, fn -> Splits.undo_split(reload(batch)) end)
      assert Repo.get(Batch, one.id) == nil
      assert columns(batch) == parent
      assert listed(batch) |> elem(0) == 5.0
      # The change made by hand on a part still joins the parent's Log.
      assert kinds(batch) == ~w(abv_recorded abv_listed abv_recorded)

      {:ok, _} = Undo.undo(ctx.user, token)

      assert {columns(one), columns(two), columns(batch)} ==
               {elem(parts, 0), elem(parts, 1), parent}

      assert kinds(one) == ~w(abv_carried_over abv_recorded)
      assert kinds(two) == ~w(abv_carried_over)
      assert kinds(batch) == ~w(abv_recorded abv_listed)
    end

    test "the schedule's Undo of the split; refused once a part's ABV changed", ctx do
      batch = ctx |> brewed!() |> calculated!("7.4")
      record_from_device!(ctx, batch)
      parent = columns(batch)

      {[one, two], token} = api_split!(ctx, batch)
      {:ok, _} = Undo.undo(ctx.p["brewer2"], token)
      assert {Repo.get(Batch, one.id), Repo.get(Batch, two.id)} == {nil, nil}
      assert {columns(batch), kinds(batch)} == {parent, ["abv_recorded"]}
      assert Repo.all(from(e in BatchEvent, where: e.kind == "abv_carried_over")) == []

      {[one, _], token} = api_split!(ctx, batch)
      put!(ctx.user, one, "recorded_abv", %{abv: "4.4"})
      assert {:error, :undo_stale} = Undo.undo(ctx.p["brewer2"], token)
      assert columns(one).recorded_abv |> num() == 4.4
    end
  end

  ## Packaging

  describe "packaging" do
    test "a full Package saves the suggestion; un-checking clears it; Undo of each", ctx do
      batch = ctx |> brewed!() |> calculated!("5.5")
      open = columns(batch)
      token = package!(ctx, batch)

      assert reload(batch).status == "completed"
      saved = columns(batch)

      assert {num(saved.listed_abv), saved.listed_abv_source, num(saved.listed_abv_actual)} ==
               {5.2, "packaged", 5.5}

      assert saved.listed_abv_by_id == ctx.user.id
      assert [e] = abv_events(batch)

      assert RockcutApi.Production.TurnSentences.text(e) ==
               "Saved listed ABV 5.2 % at packaging (actual 5.5 %)"

      # Undo of the check-off.
      {:ok, _} = Undo.undo(ctx.user, token)
      assert {reload(batch).status, columns(batch), kinds(batch)} == {"fermenting", open, []}

      # Un-check, and Undo of that.
      package!(ctx, batch)
      saved = columns(batch)
      token = unpackage!(ctx, batch)
      assert {reload(batch).status, columns(batch)} == {"fermenting", open}
      assert kinds(batch) == ~w(abv_listed_packaged abv_listed_cleared)
      {:ok, _} = Undo.undo(ctx.user, token)
      assert {reload(batch).status, columns(batch)} == {"completed", saved}
      assert kinds(batch) == ~w(abv_listed_packaged)
    end

    test "the saved number stays; the actual, the target, and the tolerance only flag it", ctx do
      batch = ctx |> brewed!() |> calculated!("5.2")
      package!(ctx, batch)
      assert listed(batch) == {5.0, nil, nil}

      put!(ctx.user, batch, "recorded_abv", %{abv: "5.6"})
      assert listed(batch) == {5.0, nil, "Listed is 0.6 from the actual."}

      Repo.update_all(from(b in Brand, where: b.id == ^ctx.brand.id),
        set: [target_abv: Decimal.new("6.0")]
      )

      assert listed(batch) |> elem(0) == 5.0

      # Another brewer changes it, then goes back to what is suggested now.
      abv = put!(ctx.p["brewer2"], batch, "listed_abv", %{abv: "5.3"})
      assert %{"source" => "brewer", "flag" => nil} = abv["listed"]
      abv = put!(ctx.user, batch, "listed_abv", %{use_suggested: true})
      assert %{"value" => 5.9, "source" => "packaged", "saved" => by} = abv["listed"]
      assert by["by"]["id"] == ctx.user.id

      assert hd(abv["listed"]["history"])["text"] ==
               "Changed listed ABV 5.3 % → 5.9 %, as suggested (actual 5.6 %)"

      # Again: nothing to change.
      n = length(abv_events(batch))
      put!(ctx.user, batch, "listed_abv", %{use_suggested: true, lock_version: 1})
      assert length(abv_events(batch)) == n
    end

    test "a brewer's number stays through packaging and un-checking", ctx do
      batch = ctx |> brewed!() |> calculated!("5.5")
      put!(ctx.user, batch, "listed_abv", %{abv: "5.0"})
      set = columns(batch)
      token = package!(ctx, batch, ctx.p["brewer2"])
      assert {columns(batch), kinds(batch)} == {set, ["abv_listed"]}
      {:ok, _} = Undo.undo(ctx.user, token)
      assert columns(batch) == set
      package!(ctx, batch)
      unpackage!(ctx, batch)
      assert {columns(batch), kinds(batch)} == {set, ["abv_listed"]}
    end

    test "with no ABV known nothing is saved, and a later one only suggests", ctx do
      batch = brewed!(ctx)
      package!(ctx, batch)
      assert {listed(batch), kinds(batch)} == {{nil, "Not set", nil}, []}

      assert refused(ctx.user, batch, "listed_abv", %{use_suggested: true}) ==
               "There is no suggested ABV until the actual ABV is known."

      abv = put!(ctx.user, batch, "recorded_abv", %{abv: "5.5"})
      assert %{"value" => nil, "text" => "Not set", "suggested" => 5.2} = abv["listed"]
      abv = put!(ctx.user, batch, "listed_abv", %{use_suggested: true})
      assert %{"value" => 5.2, "source" => "packaged"} = abv["listed"]

      assert hd(abv["listed"]["history"])["text"] ==
               "Set listed ABV 5.2 %, as suggested (actual 5.5 %)"
    end

    test "packaged with nothing listed (before D73): a typed number is saved", ctx do
      batch = brewed!(ctx)
      package!(ctx, batch)
      assert {nil, "Not set", nil} = listed(batch)

      abv = put!(ctx.user, batch, "listed_abv", %{abv: "4.8"})
      assert %{"value" => 4.8, "source" => "brewer"} = abv["listed"]
      assert hd(abv["listed"]["history"])["text"] =~ "4.8 %"
    end

    test "Package - Partial and the Split save nothing; a part's own Package does", ctx do
      batch = ctx |> brewed!() |> calculated!("5.5")
      package = named(batch, "Package")
      {:ok, _} = Steps.update(package, %{"package_partial" => true})
      {:ok, _} = Steps.complete(package.id, %{"answer" => "move_only"}, ctx.user)
      assert {reload(batch).status, kinds(batch)} == {"fermenting", []}
      {:ok, _} = Steps.uncomplete(package.id, ctx.user)
      {:ok, _} = Steps.update(named(batch, "Package - Partial"), %{"package_partial" => false})

      [one, two] = split!(batch)
      split = batch |> steps_of() |> Enum.find(&(Steps.behavior(&1) == "split"))
      {:ok, _} = Steps.complete(split.id, %{"answer" => "move_only"}, ctx.user)
      assert {reload(batch).status, kinds(batch)} == {"completed", []}
      assert listed(batch) == {nil, nil, nil}

      put!(ctx.user, one, "recorded_abv", %{abv: "4.4"})
      package!(ctx, one)
      assert listed(one) |> elem(0) == 4.7
      assert columns(one).listed_abv_source == "packaged"
      assert listed(two) == {nil, "Not set until the ABV is known", nil}
      assert {listed(batch), kinds(batch)} == {{nil, nil, nil}, []}
    end

    test "an ABV change after packaging: Undo is refused, un-checking still works", ctx do
      batch = ctx |> brewed!() |> calculated!("5.5")

      for {what, params} <- [
            {"recorded_abv", %{abv: "5.6"}},
            {"listed_abv", %{abv: "5.4"}}
          ] do
        token = package!(ctx, batch)
        put!(ctx.user, batch, what, params)
        kept = columns(batch)
        assert {:error, :undo_stale} = Undo.undo(ctx.user, token)
        assert {reload(batch).status, columns(batch)} == {"completed", kept}

        unpackage!(ctx, batch)
        assert reload(batch).status == "fermenting"
      end

      # The recorded ABV and the brewer's number both stayed.
      assert %{recorded_abv: r, listed_abv: l, listed_abv_source: "brewer"} = columns(batch)
      assert {num(r), num(l)} == {5.6, 5.4}
    end
  end

  ## The setting and the payloads

  test "the tolerance: members read it, managers change it; it moves suggestions, not saved numbers",
       ctx do
    batch = ctx |> brewed!() |> calculated!("5.5")
    packaged = ctx |> brewed!() |> calculated!("5.5")
    package!(ctx, packaged)

    path = "/api/brewery_settings"
    body = ctx.user |> call(:get, path) |> json_response(200)
    assert {body["data"]["listed_abv_tolerance"], body["can_manage"]} == {"0.3", false}
    save = %{listed_abv_tolerance: "0.2", lock_version: body["data"]["lock_version"]}
    assert call(ctx.user, :put, path, save).status == 403

    conn = call(ctx.p["breweryMgr"], :put, path, %{save | listed_abv_tolerance: "0.25"})
    assert conn.status == 422
    assert call(ctx.p["breweryMgr"], :put, path, save).status == 200
    assert Decimal.equal?(BrewerySettings.get().listed_abv_tolerance, "0.2")

    assert listed(batch) == {5.3, nil, "Actual is 0.5 over target. Listed at 5.3%."}
    assert listed(packaged) == {5.2, nil, "Listed is 0.3 from the actual."}
  end

  test "the list, the Targets, and the Summary show the actual, and say where it came from",
       ctx do
    batch = brewed!(ctx)

    see = fn ->
      s = ctx.user |> call(:get, "/api/production/batches/#{batch.id}/fermentation")
      %{"targets" => %{"batch" => t}} = s = json_response(s, 200)["data"]
      page = ctx.user |> call(:get, "/api/production/batches/#{batch.id}/page")
      sum = json_response(page, 200)["data"]["summary"]

      row =
        ctx.user
        |> call(:get, "/api/batches")
        |> json_response(200)
        |> Map.fetch!("data")
        |> Enum.find(&(&1["id"] == batch.id))
        |> Map.fetch!("list_values")

      assert {t["abv"], t["abv_source"]} == {sum["abv"], sum["abv_source"]}

      assert {row["abv"], row["abv_source"]} ==
               {s["abv"]["actual"]["value"], s["abv"]["actual"]["source"]}

      assert row["listed_abv"] == s["abv"]["listed"]["value"]
      assert row["listed_abv"] == sum["listed_abv"]
      assert row["listed_abv_flag"] == sum["listed_abv_flag"]
      assert row["listed_abv_text"] == sum["listed_abv_text"]
      assert s["abv"]["can"] == %{"record" => true, "list" => true}
      assert {s["abv"]["target"], s["abv"]["tolerance"]} == {5.0, 0.3}
      {t["abv"], t["abv_source"], t["fg_latest"], row["abv"], s["fg"]}
    end

    assert see.() == {nil, nil, false, nil, nil}

    {:ok, %{reading: r}} =
      Readings.add(batch, %{"gravity" => "4.0", "gravity_unit" => "plato"}, ctx.user)

    assert {latest, "latest", true, nil, nil} = see.()
    assert is_float(latest)

    # Recorded with no FG: the ABV is the recorded one; the FG is still the latest reading's.
    put!(ctx.user, batch, "recorded_abv", %{abv: "4.2"})
    assert see.() == {4.2, "recorded", true, 4.2, nil}

    {:ok, _} = Fg.set(reload(batch), %{"reading_id" => to_string(r.id)}, ctx.user)
    assert {4.2, "recorded", false, 4.2, %{"abv" => fg_abv}} = see.()
    assert Decimal.equal?(Decimal.new(fg_abv), Decimal.from_float(latest))

    put!(ctx.user, batch, "recorded_abv", %{use_calculated: true})
    assert {^latest, "calculated", false, ^latest, _} = see.()
  end

  test "the list's ABV with neither new number is what it was before D73", ctx do
    for {fg, typed} <- [{"6.9", nil}, {"6.9", "5.1"}, {nil, "6.3"}, {nil, "5.27"}, {nil, nil}] do
      b =
        Repo.insert!(%Batch{
          brand_id: ctx.brand.id,
          status: "completed",
          fg_abv: fg && Decimal.new(fg),
          actual_abv: typed && Decimal.new(typed)
        })

      # As `ListValues` had it: Float.round(fg_abv || actual_abv, 1).
      was = if v = fg || typed, do: v |> Decimal.new() |> Decimal.to_float() |> Float.round(1)
      assert ListValues.for_batches([b])[b.id].abv == was
    end
  end
end
