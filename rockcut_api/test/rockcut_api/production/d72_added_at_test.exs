defmodule RockcutApi.Production.D72AddedAtTest do
  @moduledoc """
  D72 Stop 2 (spec §5, decisions 10, 12, 27; L4, L5):

    * **Added at** on a check (default now) and through Correct; the bounds
      with sentences (not in the future past 2 minutes' grace; D73: on the
      brew date or the day after, before Start too); a change of Added at
      alone writes "Changed … added at: 09:50 → 09:55" and a no-op nothing;
    * **IBU by the actual minutes** (`TurnCalc.hop_ibus/4`): the §15 scenario
      (boil started, a hop 2 minutes in, Correct later, flame out recorded),
      First Wort over the boil's length, whirlpool on the recipe's minutes,
      and D66's IBUs unchanged where no boil clock is recorded;
    * **changes before Start** (decision 12): Change…, Add line and Remove,
      for a person and for the brewhouse device with a staff code;
    * **"Brewing: Ana on Brewhouse"**: the payload names the holder's device;
    * permissions: the device with a code, without one, and a non-Brewery
      person;
    * **a finished turn's corrections** (Stop 5, §4.5 Edit): a person, the
      device with a code, and the device without one (422
      `staff_code_required`); the Turn log, History and the batch Log.

  Made-up `[TEST]` recipes and stock only.
  """
  use RockcutApiWeb.ConnCase, async: false

  import Ecto.Query
  import RockcutApi.PersonaFixtures, except: [reload: 1]
  import RockcutApi.ProductionFixtures

  alias RockcutApi.{AccountsFixtures, IngredientFixtures, RecipeFixtures, Recipes, Repo}
  alias RockcutApi.{StaffCodes, Tasks}
  alias RockcutApi.Brewing.BrewTurn
  alias RockcutApi.Production.{BrewDay, BrewTurnCheck, TurnCalc, TurnEvent}
  alias RockcutApi.Production.TurnSentences, as: S

  setup do
    p = personas(~w(owner breweryMgr brewer1 brewer2 bartender1))
    c = IngredientFixtures.grain_catalog!()
    h = IngredientFixtures.hop_catalog!(c)
    IngredientFixtures.stocked_lot!(c.product, ~D[2026-01-05], "2000", "G-1")
    IngredientFixtures.hop_lot!(h.hop_product, ~D[2026-01-05], "50", "12.0", "HA1")

    brand = brand!("[TEST] Added at brand")
    recipe = RecipeFixtures.recipe!(brand, %{name: "[TEST] Added at"})
    draft = RecipeFixtures.version!(recipe)

    hop = fn use, minutes, lb ->
      RecipeFixtures.line!(draft, %{
        section: "hop_brew_day",
        ingredient_id: h.citra.id,
        form: "T90 Pellet",
        amount: Decimal.new(lb),
        amount_text: lb,
        unit: "lb",
        use: use,
        minutes: minutes
      })
    end

    hop.("boil", 60, "1.5")
    hop.("first_wort", nil, "1")
    hop.("whirlpool", 20, "2")

    {:ok, v} = Recipes.publish(draft.id, "minor", p["owner"])

    mgr = p["breweryMgr"]
    {:ok, _} = StaffCodes.set(p["brewer1"], "1111", mgr)
    {:ok, _} = StaffCodes.set(p["bartender1"], "3333", p["owner"])

    batch =
      plan!(brand, ale_template!(), Tasks.today(), %{
        "recipe_version_id" => v.id,
        "turns" => "2",
        "volume_bbl" => "14"
      })

    %{p: p, user: p["brewer1"], batch: batch}
  end

  defp turn(batch, n \\ 1), do: Repo.get_by!(BrewTurn, batch_id: batch.id, turn_number: n)
  defp base(batch, n \\ 1), do: "/api/production/batches/#{batch.id}/turns/#{n}"

  defp lines(batch, n \\ 1) do
    {_r, lines, _} = BrewDay.turn_lines(reload(batch), turn(batch, n))
    lines
  end

  defp line(batch, use), do: Enum.find(lines(batch), &(&1.use == use))

  defp hops(batch) do
    t = turn(batch)
    TurnCalc.build(reload(batch), t, lines(batch), TurnCalc.readings(t.id)).hops
  end

  defp ago(minutes), do: DateTime.add(DateTime.utc_now(:second), -minutes * 60, :second)
  defp iso(dt), do: DateTime.to_iso8601(dt)

  # Today's 00:00 in Denver, in UTC.
  defp denver_midnight do
    zone = RockcutApi.Scheduling.Recurrence.zone()
    today = DateTime.now!(zone) |> DateTime.to_date()
    today |> DateTime.new!(~T[00:00:00], zone) |> DateTime.shift_zone!("Etc/UTC")
  end

  defp clock(dt),
    do:
      dt
      |> DateTime.shift_zone!(RockcutApi.Scheduling.Recurrence.zone())
      |> Calendar.strftime("%H:%M")

  # Started 3 hours ago (the boil and the hops come after it).
  defp start!(batch, user) do
    {:ok, _} = BrewDay.start_turn(batch, 1, %{}, user)

    # D73: its brew date too, so a run just after midnight keeps its times on the turn's two days.
    Repo.update_all(from(t in BrewTurn, where: t.id == ^turn(batch).id),
      set: [started_at: ago(180), brew_date: Tasks.today_at(ago(180))]
    )

    turn(batch)
  end

  defp at!(batch, key, dt, user) do
    {:ok, _} = BrewDay.set_reading(reload(batch), 1, %{key: key, at: iso(dt)}, user)
  end

  defp check!(batch, use, user, attrs \\ %{}) do
    {:ok, %{check: c}} =
      BrewDay.check(
        reload(batch),
        1,
        Map.merge(%{line_id: line(batch, use).batch_line_id, amount: amount(use)}, attrs),
        user
      )

    c
  end

  defp amount("boil"), do: "1.5"
  defp amount("first_wort"), do: "1"
  defp amount("whirlpool"), do: "2"

  defp events(batch, kind),
    do:
      Repo.all(
        from(e in TurnEvent,
          where: e.brew_turn_id == ^turn(batch).id and e.kind == ^kind,
          order_by: e.id
        )
      )

  describe "Added at (§5.1, L4)" do
    test "a check without it is added now; the screen sends it back", ctx do
      start!(ctx.batch, ctx.user)
      c = check!(ctx.batch, "boil", ctx.user)
      assert c.added_at == c.checked_at

      body = call(ctx.user, :get, base(ctx.batch)) |> json_response(200)
      line = Enum.find(body["data"]["lines"], &(&1["use"] == "boil"))
      assert line["check"]["added_time"] == clock(c.checked_at)
    end

    test "HH:MM is the turn's day in Denver; ISO is as given", ctx do
      start!(ctx.batch, ctx.user)
      # D69 Stop 8: pinned off midnight. HH:MM is read as today in Denver, so
      # 10 minutes ago is yesterday's clock 00:00–00:10; then today's 00:00.
      at = Enum.max([ago(10), denver_midnight()], DateTime)
      c = check!(ctx.batch, "boil", ctx.user, %{added_at: clock(at)})
      assert clock(c.added_at) == clock(at)

      at2 = ago(5)
      c2 = check!(ctx.batch, "whirlpool", ctx.user, %{added_at: iso(at2)})
      assert c2.added_at == at2
    end

    test "30 minutes in the future is refused; before the start isn't (D73); a day that isn't the turn's is",
         ctx do
      t = start!(ctx.batch, ctx.user)
      id = line(ctx.batch, "boil").batch_line_id
      batch = reload(ctx.batch)

      assert {:error, {:invalid, %{base: [future]}}} =
               BrewDay.check(
                 batch,
                 1,
                 %{line_id: id, amount: "1.5", added_at: iso(ago(-30))},
                 ctx.user
               )

      assert future =~ "Added at can't be in the future. It's "

      # 1 minute ahead is within the 2 minutes' grace.
      assert {:ok, %{check: c}} =
               BrewDay.check(
                 batch,
                 1,
                 %{line_id: id, amount: "1.5", added_at: iso(ago(-1))},
                 ctx.user
               )

      # D73 §4.1: a line can go in before Start was pressed.
      before = DateTime.add(t.started_at, -60)

      Repo.update_all(from(x in BrewTurn, where: x.id == ^t.id),
        set: [brew_date: Tasks.today_at(before)]
      )

      assert {:ok, %{check: %{added_at: ^before}}} =
               BrewDay.correct(c.id, %{"added_at" => iso(before), "lock_version" => 1}, ctx.user)

      # Brewed three days ago: today isn't one of its two days.
      brewed = Date.add(Tasks.today(), -3)
      Repo.update_all(from(x in BrewTurn, where: x.id == ^t.id), set: [brew_date: brewed])

      assert {:error, {:invalid, %{base: [other]}}} =
               BrewDay.correct(c.id, %{"added_at" => iso(ago(5)), "lock_version" => 2}, ctx.user)

      assert other =~ "Added at can't be on "
      assert other =~ "This turn's times are on #{Calendar.strftime(brewed, "%a %-m/%-d")} or "
      assert Repo.get!(BrewTurnCheck, c.id).added_at == before
    end

    test "Correct of Added at alone: one sentence, movements kept; a no-op writes nothing",
         ctx do
      start!(ctx.batch, ctx.user)
      at = ago(40)
      c = check!(ctx.batch, "boil", ctx.user, %{added_at: iso(at)})
      movements = Repo.preload(c, :movements).movements |> Enum.map(& &1.id)

      later = DateTime.add(at, 5 * 60)

      {:ok, %{check: c2}} =
        BrewDay.correct(c.id, %{"added_at" => iso(later), "lock_version" => 1}, ctx.user)

      assert c2.added_at == later
      assert Enum.map(c2.movements, & &1.id) == movements

      [e] = events(ctx.batch, "corrected")

      assert S.text(e) ==
               "Changed Citra T90 Pellet added at: #{clock(at)} → #{clock(later)}"

      # The same time again: no line.
      {:ok, _} =
        BrewDay.correct(c.id, %{"added_at" => iso(later), "lock_version" => 2}, ctx.user)

      assert length(events(ctx.batch, "corrected")) == 1

      # With the amount too, the time follows the amount's sentence.
      {:ok, _} =
        BrewDay.correct(
          c.id,
          %{"amount" => "1.6", "added_at" => iso(at), "lock_version" => 3},
          ctx.user
        )

      [_, e2] = events(ctx.batch, "corrected")
      assert S.text(e2) =~ ~r/^Changed Citra T90 Pellet: 1\.5 → 1\.6 lb.*; added at /
    end
  end

  describe "the timers' clock (Stop 3, §6.1)" do
    # The UI's twin: `timers.test.ts` "boil end: start + the boil's minutes, or
    # flame out" (the same two rules, so the screen's boil end is the IBU's).
    test "boil end = boil start + the version's 60 minutes; flame out wins", ctx do
      start!(ctx.batch, ctx.user)
      boil = ago(50)
      at!(ctx.batch, "boil", boil, ctx.user)

      clock =
        call(ctx.user, :get, base(ctx.batch)) |> json_response(200) |> get_in(["data", "clock"])

      assert clock["minutes"]["boil"] == 60.0
      assert clock["boil_start"] == iso(boil)
      assert clock["boil_end"] == iso(DateTime.add(boil, 3600))

      # Brewery settings' defaults where the recipe has none.
      s = RockcutApi.BrewerySettings.get()
      assert clock["minutes"]["vorlauf"] == Decimal.to_float(s.vorlauf_min)
      assert clock["minutes"]["lauter"] == Decimal.to_float(s.lauter_min)
      assert clock["minutes"]["whirlpool"] == Decimal.to_float(s.whirlpool_whirl_min)

      flame = ago(5)
      at!(ctx.batch, "flame_out", flame, ctx.user)

      clock =
        call(ctx.user, :get, base(ctx.batch)) |> json_response(200) |> get_in(["data", "clock"])

      assert clock["boil_end"] == iso(flame)
    end
  end

  describe "IBU by the actual minutes (§5.2, L5)" do
    test "the §15 scenario: boil, a hop 2 minutes in, Correct 5 minutes later, flame out",
         ctx do
      start!(ctx.batch, ctx.user)
      boil = ago(65)
      at!(ctx.batch, "boil", boil, ctx.user)
      id = line(ctx.batch, "boil").batch_line_id

      planned = hops(ctx.batch)[id]
      assert planned.minutes_actual == nil

      c = check!(ctx.batch, "boil", ctx.user, %{added_at: iso(DateTime.add(boil, 120))})
      h58 = hops(ctx.batch)[id]
      assert h58.minutes_actual == 58.0
      assert h58.ibu < planned.planned_ibu
      assert_in_delta h58.planned_ibu, planned.planned_ibu, 1.0e-9

      {:ok, _} =
        BrewDay.correct(
          c.id,
          %{"added_at" => iso(DateTime.add(boil, 7 * 60)), "lock_version" => 1},
          ctx.user
        )

      h53 = hops(ctx.batch)[id]
      assert h53.minutes_actual == 53.0
      assert h53.ibu < h58.ibu

      [e] = events(ctx.batch, "corrected")
      assert S.text(e) =~ ~r/added at: \d\d:\d\d → \d\d:\d\d$/

      # Flame out at 62 minutes: the hop was in 55.
      at!(ctx.batch, "flame_out", DateTime.add(boil, 62 * 60), ctx.user)
      h55 = hops(ctx.batch)[id]
      assert h55.minutes_actual == 55.0
      assert h55.ibu > h53.ibu
      assert h55.flame_out

      # The screen, the targets and the batch's average read the same numbers.
      body = call(ctx.user, :get, base(ctx.batch)) |> json_response(200)
      assert body["data"]["hops"][to_string(id)]["minutes_actual"] == 55.0
      assert_in_delta body["data"]["hops"][to_string(id)]["ibu"], h55.ibu, 1.0e-6
      assert_in_delta body["data"]["targets"]["ibu_turn"], h55.ibu, 1.0e-6
    end

    test "First Wort over the boil's length; whirlpool keeps the recipe's minutes", ctx do
      start!(ctx.batch, ctx.user)
      boil = ago(70)
      at!(ctx.batch, "boil", boil, ctx.user)
      fw = line(ctx.batch, "first_wort").batch_line_id
      wp = line(ctx.batch, "whirlpool").batch_line_id
      check!(ctx.batch, "first_wort", ctx.user, %{added_at: iso(DateTime.add(boil, -600))})
      check!(ctx.batch, "whirlpool", ctx.user)

      # No flame out yet: the planned 60 minutes, as the plan.
      h = hops(ctx.batch)
      assert h[fw].minutes_actual == 60.0
      assert_in_delta h[fw].ibu, h[fw].planned_ibu, 1.0e-6
      assert h[wp].minutes_actual == nil
      assert_in_delta h[wp].ibu, h[wp].planned_ibu, 1.0e-6

      # Flame out at 50 minutes: First Wort drops, whirlpool doesn't move.
      at!(ctx.batch, "flame_out", DateTime.add(boil, 50 * 60), ctx.user)
      h2 = hops(ctx.batch)
      assert h2[fw].minutes_actual == 50.0
      assert h2[fw].ibu < h[fw].ibu
      assert_in_delta h2[wp].ibu, h[wp].ibu, 1.0e-9
    end

    test "D66's IBUs are the same: no boil clock, or Added at filled from checked at", ctx do
      start!(ctx.batch, ctx.user)
      id = line(ctx.batch, "boil").batch_line_id
      c = check!(ctx.batch, "boil", ctx.user)
      before = hops(ctx.batch)[id]
      # A D66 check: no boil start recorded, so the recipe's 60 minutes.
      assert before.minutes_actual == nil
      assert_in_delta before.ibu, before.planned_ibu, 1.0e-6

      # The migration's fill-in on a check written before it.
      Repo.update_all(from(x in BrewTurnCheck, where: x.id == ^c.id), set: [added_at: nil])

      Repo.query!(
        "UPDATE brew_turn_checks SET added_at = checked_at WHERE added_at IS NULL",
        []
      )

      assert Repo.get!(BrewTurnCheck, c.id).added_at == c.checked_at
      assert_in_delta hops(ctx.batch)[id].ibu, before.ibu, 1.0e-12
    end

    test "unchecked boil hops keep the recipe's minutes with the boil running", ctx do
      start!(ctx.batch, ctx.user)
      at!(ctx.batch, "boil", ago(30), ctx.user)
      id = line(ctx.batch, "boil").batch_line_id
      h = hops(ctx.batch)[id]
      assert h.minutes_actual == nil and h.checked == false
      assert_in_delta h.ibu, h.planned_ibu, 1.0e-6
    end
  end

  describe "changes before Start (decision 12)" do
    setup ctx do
      device = AccountsFixtures.device_fixture(%{home: "brewery", name: "Brewhouse"})
      token = AccountsFixtures.device_token_fixture(device, "Brewhouse Tab")
      Map.merge(ctx, %{device: device, token: token})
    end

    defp screen_line(body, use), do: Enum.find(body["data"]["lines"], &(&1["use"] == use))

    defp change_path(batch, l) do
      if l["id"],
        do: {base(batch) <> "/lines/#{l["id"]}", %{}},
        else: {base(batch) <> "/lines/#{l["version_line_id"]}", %{of: "version"}}
    end

    test "a person changes amount and time, adds a line and removes it, before Start", ctx do
      body = call(ctx.user, :get, base(ctx.batch)) |> json_response(200)
      assert body["data"]["turn"]["status"] == "not_started"
      l = screen_line(body, "boil")
      {path, of} = change_path(ctx.batch, l)

      body =
        call(
          ctx.user,
          :patch,
          path,
          Map.merge(of, %{scope: "turn", amount_text: "1.8", minutes: "55"})
        )
        |> json_response(200)

      l2 = screen_line(body, "boil")
      assert l2["planned"] in ["1.8", "1.80"] or Decimal.eq?(Decimal.new(l2["planned"]), "1.8")
      assert Decimal.eq?(Decimal.new(l2["minutes"]), 55)
      assert turn(ctx.batch).status == "not_started"
      [e] = events(ctx.batch, "changed")
      assert S.text(e) =~ "1.5 → 1.8 lb"

      added =
        call(ctx.user, :post, base(ctx.batch) <> "/lines", %{
          section: "hop_brew_day",
          ingredient_id: l["ingredient_id"],
          form: "T90 Pellet",
          amount_text: "0.5",
          use: "boil",
          minutes: "10"
        })
        |> json_response(200)

      new_id = added["data"]["added_line_id"]
      assert Enum.find(added["data"]["lines"], &(&1["id"] == new_id))["added_on_brew_day"]

      call(ctx.user, :delete, base(ctx.batch) <> "/lines/#{new_id}", %{}) |> json_response(200)
      refute Enum.any?(lines(ctx.batch), &(&1.batch_line_id == new_id))

      # Check still waits for Start.
      assert {:error, {:invalid, %{base: ["Start turn 1 first."]}}} =
               BrewDay.check(
                 reload(ctx.batch),
                 1,
                 %{line_id: line(ctx.batch, "boil").batch_line_id, amount: "1"},
                 ctx.user
               )
    end

    test "the device changes before Start with a staff code, as that person; without one it's asked",
         ctx do
      body = call_device(ctx.token, :get, base(ctx.batch)) |> json_response(200)
      l = screen_line(body, "whirlpool")
      {path, of} = change_path(ctx.batch, l)

      assert %{"error" => "staff_code_required"} =
               call_device(
                 ctx.token,
                 :patch,
                 path,
                 Map.merge(of, %{scope: "turn", amount_text: "2.5"})
               )
               |> json_response(422)

      call_device(
        ctx.token,
        :patch,
        path,
        Map.merge(of, %{scope: "turn", amount_text: "2.5", staff_code: "1111"})
      )
      |> json_response(200)

      [e] = events(ctx.batch, "changed")
      assert e.by_id == ctx.p["brewer1"].id and e.device_id == ctx.device.id

      added =
        call_device(ctx.token, :post, base(ctx.batch) <> "/lines", %{
          section: "hop_brew_day",
          ingredient_id: l["ingredient_id"],
          form: "T90 Pellet",
          amount_text: "0.5",
          use: "whirlpool",
          staff_code: "1111"
        })
        |> json_response(200)

      assert added["data"]["added_line_id"]
    end
  end

  describe "who's brewing, on which device (decision 6)" do
    setup ctx do
      device = AccountsFixtures.device_fixture(%{home: "brewery", name: "Brewhouse"})
      token = AccountsFixtures.device_token_fixture(device, "Brewhouse Tab")
      Map.merge(ctx, %{device: device, token: token})
    end

    test "held on the device: its id and name; a person as themselves: none", ctx do
      body =
        call_device(ctx.token, :post, base(ctx.batch) <> "/start", %{staff_code: "1111"})
        |> json_response(200)

      assert body["data"]["turn"]["holder"]["id"] == ctx.user.id

      assert body["data"]["turn"]["holder_device"] == %{
               "id" => ctx.device.id,
               "name" => "Brewhouse"
             }

      # brewer2 takes it over on a phone: no device.
      t = turn(ctx.batch)

      body =
        call(ctx.p["brewer2"], :post, base(ctx.batch) <> "/hand_over", %{
          lock_version: t.lock_version
        })
        |> json_response(200)

      assert body["data"]["turn"]["holder"]["id"] == ctx.p["brewer2"].id
      assert body["data"]["turn"]["holder_device"] == nil

      # Not started (turn 2): no holder, no device.
      body = call(ctx.user, :get, base(ctx.batch, 2)) |> json_response(200)
      assert body["data"]["turn"]["holder"] == nil
      assert body["data"]["turn"]["holder_device"] == nil
    end

    test "Join on the device writes an event: holder_device and the Turn log (Stop 3)", ctx do
      # brewer1 starts on a phone, then joins on the Brewhouse device with their code.
      {:ok, _} = BrewDay.start_turn(ctx.batch, 1, %{}, ctx.user)
      t = turn(ctx.batch)

      body =
        call_device(ctx.token, :post, base(ctx.batch) <> "/hand_over", %{
          lock_version: t.lock_version,
          join: true,
          staff_code: "1111"
        })
        |> json_response(200)

      assert body["data"]["turn"]["holder"]["id"] == ctx.user.id

      assert body["data"]["turn"]["holder_device"] == %{
               "id" => ctx.device.id,
               "name" => "Brewhouse"
             }

      [e] = events(ctx.batch, "joined")
      assert e.device_id == ctx.device.id
      assert S.text(e) == "Joined on Brewhouse"

      # Joining again on the same device as the same holder writes nothing more.
      t = turn(ctx.batch)

      call_device(ctx.token, :post, base(ctx.batch) <> "/hand_over", %{
        lock_version: t.lock_version,
        join: true,
        staff_code: "1111"
      })
      |> json_response(200)

      assert length(events(ctx.batch, "joined")) == 1

      # brewer2 takes over on the device with Join: "Took over from …".
      {:ok, _} = StaffCodes.set(ctx.p["brewer2"], "2222", ctx.p["breweryMgr"])
      t = turn(ctx.batch)

      body =
        call_device(ctx.token, :post, base(ctx.batch) <> "/hand_over", %{
          lock_version: t.lock_version,
          join: true,
          staff_code: "2222"
        })
        |> json_response(200)

      assert body["data"]["turn"]["holder"]["id"] == ctx.p["brewer2"].id
      assert body["data"]["turn"]["holder_device"]["id"] == ctx.device.id
      [_, e2] = events(ctx.batch, "joined")
      assert S.text(e2) == "Took over from #{ctx.user.name} on Brewhouse"

      log = call(ctx.user, :get, base(ctx.batch)) |> json_response(200)
      texts = Enum.map(log["data"]["history"], & &1["text"])
      assert "Joined on Brewhouse" in texts
    end

    test "a device that can't see the turn still can't (the Taproom's)", ctx do
      {_tap, tap_token} = taproom_device()
      assert call_device(tap_token, :get, base(ctx.batch)).status == 403
    end
  end

  describe "permissions for Added at" do
    setup ctx do
      device = AccountsFixtures.device_fixture(%{home: "brewery", name: "Brewhouse"})
      token = AccountsFixtures.device_token_fixture(device, "Brewhouse Tab")
      start!(ctx.batch, ctx.user)
      c = check!(ctx.batch, "boil", ctx.user, %{added_at: iso(ago(20))})
      Map.merge(ctx, %{device: device, token: token, c: c})
    end

    test "the device with a code corrects Added at as that person", ctx do
      body =
        call_device(ctx.token, :patch, "/api/production/turn_checks/#{ctx.c.id}", %{
          added_at: iso(ago(15)),
          lock_version: 1,
          staff_code: "1111"
        })
        |> json_response(200)

      assert body["data"]["check"]["added_time"] == clock(ago(15))
      [e] = events(ctx.batch, "corrected")
      assert e.by_id == ctx.user.id and e.device_id == ctx.device.id
    end

    test "the device without a code is asked for one; nothing changes", ctx do
      assert %{"error" => "staff_code_required"} =
               call_device(ctx.token, :patch, "/api/production/turn_checks/#{ctx.c.id}", %{
                 added_at: iso(ago(15)),
                 lock_version: 1
               })
               |> json_response(422)

      assert Repo.get!(BrewTurnCheck, ctx.c.id).added_at == ctx.c.added_at
    end

    test "a Taproom person (not Brewery) gets 403; a Taproom device too", ctx do
      call(ctx.p["bartender1"], :patch, "/api/production/turn_checks/#{ctx.c.id}", %{
        added_at: iso(ago(15)),
        lock_version: 1
      })
      |> json_response(403)

      {_tap, tap_token} = taproom_device()

      assert call_device(tap_token, :patch, "/api/production/turn_checks/#{ctx.c.id}", %{
               added_at: iso(ago(15)),
               lock_version: 1,
               staff_code: "1111"
             }).status == 403

      assert Repo.get!(BrewTurnCheck, ctx.c.id).added_at == ctx.c.added_at
    end
  end

  describe "a finished turn's corrections (Stop 5, §4.5 Edit)" do
    setup ctx do
      device = AccountsFixtures.device_fixture(%{home: "brewery", name: "Brewhouse"})
      token = AccountsFixtures.device_token_fixture(device, "Brewhouse Tab")
      start!(ctx.batch, ctx.user)
      c = check!(ctx.batch, "boil", ctx.user, %{added_at: iso(ago(20))})

      {:ok, _} =
        BrewDay.finish_turn(
          reload(ctx.batch),
          1,
          %{lock_version: turn(ctx.batch).lock_version},
          ctx.user
        )

      assert turn(ctx.batch).status == "finished"
      Map.merge(ctx, %{device: device, token: token, c: c})
    end

    defp log_texts(ctx) do
      call(ctx.user, :get, "/api/production/batches/#{ctx.batch.id}/page")
      |> json_response(200)
      |> get_in(["data", "log"])
      |> Enum.map(& &1["text"])
    end

    test "a person corrects the amount: the Turn log, History and the batch Log say so; still finished",
         ctx do
      body =
        call(ctx.p["brewer2"], :patch, "/api/production/turn_checks/#{ctx.c.id}", %{
          amount: "1.75",
          lock_version: 1
        })
        |> json_response(200)

      assert body["data"]["turn"]["status"] == "finished"
      [e] = events(ctx.batch, "corrected")
      assert e.by_id == ctx.p["brewer2"].id and is_nil(e.device_id)
      text = S.text(e)
      assert text =~ "1.5 → 1.75 lb"
      assert text in Enum.map(body["data"]["history"], & &1["text"])
      assert text in log_texts(ctx)
    end

    test "the brewhouse device corrects with a staff code, as that person", ctx do
      body =
        call_device(ctx.token, :patch, "/api/production/turn_checks/#{ctx.c.id}", %{
          amount: "1.75",
          lock_version: 1,
          staff_code: "1111"
        })
        |> json_response(200)

      assert body["recorded_as"] == ctx.user.name
      [e] = events(ctx.batch, "corrected")
      assert e.by_id == ctx.user.id and e.device_id == ctx.device.id
    end

    test "the brewhouse device without a code: 422 staff_code_required; nothing changes", ctx do
      assert %{"error" => "staff_code_required"} =
               call_device(ctx.token, :patch, "/api/production/turn_checks/#{ctx.c.id}", %{
                 amount: "1.75",
                 lock_version: 1
               })
               |> json_response(422)

      assert Repo.get!(BrewTurnCheck, ctx.c.id).amount == ctx.c.amount
      assert events(ctx.batch, "corrected") == []
    end
  end
end
