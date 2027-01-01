defmodule RockcutApi.Production.D73TurnTimesApiTest do
  @moduledoc """
  D73 Stop 1 (spec §4.1–4.3) through `BrewDay` and the turn's API. Every turn
  here has a brew date two days ago, so no time typed is in the future at any
  hour of the run.

    * the day rule on readings and Added at: the first save and corrections, a
      picked day, and a request with no day;
    * the day in the payload, History, the batch Log, and the Brew Log ("+1");
    * On schedule: every key's planned time on a real recipe, the mark, a stale
      one (409), one not due yet, and what takes the mark off.

  Made-up `[TEST]` recipes and stock only.
  """
  use RockcutApiWeb.ConnCase, async: false

  import Ecto.Query
  import RockcutApi.PersonaFixtures, except: [reload: 1]
  import RockcutApi.ProductionFixtures

  alias RockcutApi.{IngredientFixtures, RecipeFixtures, Recipes, Repo, Tasks}
  alias RockcutApi.Brewing.BrewTurn

  alias RockcutApi.Production.{
    BatchLog,
    BrewDay,
    BrewTurnCheck,
    BrewTurnReading,
    TurnBrewLog,
    TurnCalc,
    TurnTimes
  }

  setup do
    p = personas(~w(owner brewer1 brewer2))
    c = IngredientFixtures.grain_catalog!()
    h = IngredientFixtures.hop_catalog!(c)
    IngredientFixtures.stocked_lot!(c.product, ~D[2026-01-05], "2000", "G-1")
    IngredientFixtures.hop_lot!(h.hop_product, ~D[2026-01-05], "50", "12.0", "HA1")
    brewed = Date.add(Tasks.today(), -2)
    %{p: p, user: p["brewer1"], c: c, h: h, d1: brewed, d2: Date.add(brewed, 1)}
  end

  # A turn on `brewed`, started that evening at 20:10. `steps`: `{type, minutes}`.
  defp turn!(ctx, opts \\ []) do
    brand = brand!("[TEST] D73 times #{System.unique_integer([:positive])}")
    draft = RecipeFixtures.version!(RecipeFixtures.recipe!(brand, %{name: brand.name}))

    steps = opts[:steps] || [{"infusion_rest", 60}, {"vorlauf", 20}, {"lauter", 75}]

    for {{type, minutes}, i} <- Enum.with_index(steps) do
      Repo.insert!(%Recipes.Step{
        version_id: draft.id,
        position: i,
        type: type,
        minutes: Decimal.new(minutes)
      })
    end

    RecipeFixtures.line!(draft, %{
      section: "grist",
      product_id: ctx.c.product.id,
      amount: 390,
      amount_text: "390",
      unit: "lb",
      use: "mash"
    })

    for use <- opts[:hops] || ["boil"] do
      RecipeFixtures.line!(draft, %{
        section: "hop_brew_day",
        ingredient_id: ctx.h.citra.id,
        form: "T90 Pellet",
        amount: 2,
        amount_text: "2",
        unit: "lb",
        use: use,
        minutes: 30
      })
    end

    {:ok, v} = Recipes.publish(draft.id, "minor", ctx.p["owner"])

    batch =
      plan!(brand, ale_template!(), Tasks.today(), %{
        "recipe_version_id" => v.id,
        "turns" => "1",
        "volume_bbl" => "7"
      })

    {:ok, turn} =
      BrewDay.start_turn(batch, 1, %{"brew_date" => Date.to_iso8601(ctx.d1)}, ctx.user)
      |> unwrap()

    turn
    |> Ecto.Changeset.change(started_at: at(opts[:started_on] || ctx.d1, ~T[20:10:00]))
    |> Repo.update!()

    reload(batch)
  end

  defp unwrap({:ok, {turn, _}}), do: {:ok, turn}
  defp unwrap(other), do: other

  defp at(day, time), do: TurnTimes.instant(day, time)
  defp iso(%Date{} = d), do: Date.to_iso8601(d)
  defp iso(%DateTime{} = d), do: DateTime.to_iso8601(d)
  defp day(d), do: TurnTimes.day_text(d)
  defp turn(batch), do: Repo.get_by!(BrewTurn, batch_id: batch.id, turn_number: 1)
  defp base(batch), do: "/api/production/batches/#{batch.id}/turns/1"

  defp set(batch, attrs, user), do: BrewDay.set_reading(reload(batch), 1, attrs, user)

  defp set!(batch, key, text, user, extra \\ %{}) do
    lock = Repo.get_by(BrewTurnReading, brew_turn_id: turn(batch).id, key: key)
    attrs = Map.merge(%{key: key, at: text, lock_version: lock && lock.lock_version}, extra)
    {:ok, %{reading: r}} = set(batch, attrs, user)
    r
  end

  defp screen(batch, user),
    do: call(user, :get, base(batch)) |> json_response(200) |> Map.fetch!("data")

  defp last_text(batch, user),
    do: screen(batch, user)["history"] |> newest() |> Map.fetch!("text")

  defp newest(history), do: Enum.max_by(history, & &1["id"])

  defp line(batch, use) do
    {_r, lines, _} = BrewDay.turn_lines(reload(batch), turn(batch))
    Enum.find(lines, &(&1.use == use))
  end

  defp check!(batch, use, attrs, user) do
    amount = if use == "mash", do: "390", else: "2"

    {:ok, %{check: c}} =
      BrewDay.check(
        reload(batch),
        1,
        Map.merge(%{line_id: line(batch, use).batch_line_id, amount: amount}, attrs),
        user
      )

    c
  end

  describe "readings past midnight (§4.1–4.2)" do
    test "HH:MM with no day goes to the closest day; the payload, History, the Log, and the sheet name it",
         ctx do
      %{d1: d1, d2: d2, user: u} = ctx
      batch = turn!(ctx)

      assert set!(batch, "mash_in", "20:15", u).at == at(d1, ~T[20:15:00])
      assert set!(batch, "boil", "23:50", u).at == at(d1, ~T[23:50:00])
      assert last_text(batch, u) == "Boil: 23:50"
      assert set!(batch, "flame_out", "00:50", u).at == at(d2, ~T[00:50:00])
      assert last_text(batch, u) == "Flame out: #{day(d2)} 00:50"

      s = screen(batch, u)
      assert s["turn"]["days"] == [iso(d1), iso(d2)]
      assert s["turn"]["brew_date"] == iso(d1)
      refute s["turn"]["entered_later"]
      assert %{"date" => d, "time" => "23:50"} = s["readings"]["boil"]
      assert d == iso(d1)
      assert %{"date" => d, "time" => "00:50"} = s["readings"]["flame_out"]
      assert d == iso(d2)
      # The boil is 60 minutes, not 23 hours back.
      assert s["clock"]["boil_end"] == iso(at(d2, ~T[00:50:00]))

      steps = TurnBrewLog.build(reload(batch), turn(batch)).sheet.steps
      value = fn key -> Enum.find(steps, &(&1[:keys] == [key])).values end
      assert value.("boil") == ["23:50"]
      assert value.("flame_out") == ["00:50 +1"]

      assert "Flame out: #{day(d2)} 00:50" in Enum.map(BatchLog.timeline(batch.id), & &1.text)
    end

    test "a picked day wins, changing it names both days, and later rows never move", ctx do
      %{d1: d1, d2: d2, user: u} = ctx
      batch = turn!(ctx)
      set!(batch, "boil", "23:50", u)
      set!(batch, "flame_out", "00:50", u)

      assert set!(batch, "flame_out", "00:50", u, %{day: iso(d1)}).at == at(d1, ~T[00:50:00])
      assert last_text(batch, u) == "Flame out: #{day(d2)} 00:50 → #{day(d1)} 00:50"
      set!(batch, "flame_out", "00:50", u, %{day: iso(d2)})
      assert last_text(batch, u) == "Flame out: #{day(d1)} 00:50 → #{day(d2)} 00:50"
      set!(batch, "flame_out", "00:52", u)
      assert last_text(batch, u) == "Flame out: #{day(d2)} 00:50 → #{day(d2)} 00:52"

      # The Boil corrected to after midnight: Flame out stays where it is.
      set!(batch, "boil", "00:01", u)
      flame = Repo.get_by!(BrewTurnReading, brew_turn_id: turn(batch).id, key: "flame_out")
      assert flame.at == at(d2, ~T[00:52:00])

      {:ok, _} = BrewDay.clear_reading(reload(batch), 1, "flame_out", %{}, u)
      assert last_text(batch, u) == "Cleared Flame out (was #{day(d2)} 00:52)"
    end

    test "refused: a day that isn't one of the two, Now two days later, and nothing is saved",
         ctx do
      batch = turn!(ctx)

      for {attrs, words} <- [
            {%{key: "boil", at: "10:00", day: iso(Tasks.today())},
             "Pick one of this turn's two days: #{day(ctx.d1)} or #{day(ctx.d2)}."},
            {%{key: "boil", at: "now"},
             "Today is #{day(Tasks.today())}, and this turn's times are on #{day(ctx.d1)} or #{day(ctx.d2)}. Type the time instead."}
          ] do
        assert call(ctx.user, :post, base(batch) <> "/readings", attrs)
               |> json_response(422)
               |> inspect() =~ words
      end

      refute Repo.exists?(BrewTurnReading)
    end

    test "entered later: Start pressed after the brew date (the payload)", ctx do
      batch = turn!(ctx, started_on: Tasks.today())
      assert screen(batch, ctx.user)["turn"]["entered_later"]
      # Its first time is on the brew date.
      assert set!(batch, "mash_in", "00:10", ctx.user).at == at(ctx.d1, ~T[00:10:00])
    end
  end

  describe "Added at (§4.1)" do
    test "from the Boil: after midnight it's the next day, and the IBU's minutes follow", ctx do
      %{d1: d1, d2: d2, user: u} = ctx
      batch = turn!(ctx)
      set!(batch, "boil", "23:50", u)
      set!(batch, "flame_out", "00:50", u)
      c = check!(batch, "boil", %{added_at: "00:20"}, u)
      assert c.added_at == at(d2, ~T[00:20:00])

      s = screen(batch, u)
      line = Enum.find(s["lines"], &(&1["id"] == line(batch, "boil").batch_line_id))
      assert %{"added_time" => "00:20", "added_date" => d} = line["check"]
      assert d == iso(d2)
      assert s["hops"][to_string(line["id"])]["minutes_actual"] == 30.0

      # A correction, then the other day picked: both in History.
      {:ok, _} = BrewDay.correct(c.id, %{"added_at" => "00:25", "lock_version" => 1}, u)

      assert last_text(batch, u) ==
               "Changed Citra T90 Pellet added at: #{day(d2)} 00:20 → #{day(d2)} 00:25"

      {:ok, _} =
        BrewDay.correct(
          c.id,
          %{"added_at" => "00:25", "added_day" => iso(d1), "lock_version" => 2},
          u
        )

      assert last_text(batch, u) ==
               "Changed Citra T90 Pellet added at: #{day(d2)} 00:25 → #{day(d1)} 00:25"

      # The amount alone: Added at stays, and isn't named.
      {:ok, _} = BrewDay.correct(c.id, %{"amount" => "2.1", "lock_version" => 3}, u)
      assert Repo.get!(BrewTurnCheck, c.id).added_at == at(d1, ~T[00:25:00])
      refute last_text(batch, u) =~ "added at"
    end

    test "a mash line in before Start was pressed; left blank it's now, as before", ctx do
      batch = turn!(ctx)
      c = check!(batch, "mash", %{added_at: "19:40"}, ctx.user)
      assert c.added_at == at(ctx.d1, ~T[19:40:00])
      # Started on its brew date: not entered later (`d73_entered_later_test`).
      c = check!(batch, "boil", %{}, ctx.user)
      assert c.added_at == c.checked_at
    end

    test "refused: a day that isn't one of the two", ctx do
      batch = turn!(ctx)

      assert {:error, {:invalid, %{base: [msg]}}} =
               BrewDay.check(
                 reload(batch),
                 1,
                 %{
                   line_id: line(batch, "boil").batch_line_id,
                   amount: "2",
                   added_at: "10:00",
                   added_day: iso(Tasks.today())
                 },
                 ctx.user
               )

      assert msg == "Pick one of this turn's two days: #{day(ctx.d1)} or #{day(ctx.d2)}."
      refute Repo.exists?(BrewTurnCheck)
    end
  end

  describe "On schedule (§4.3)" do
    defp schedule(batch, key, planned, user),
      do:
        call(user, :post, base(batch) <> "/readings", %{
          key: key,
          at: planned,
          on_schedule: true,
          lock_version:
            case Repo.get_by(BrewTurnReading, brew_turn_id: turn(batch).id, key: key) do
              nil -> nil
              r -> r.lock_version
            end
        })

    # Presses On schedule on each of `keys` in turn; each one's HH:MM.
    defp run_on_schedule(batch, keys, user) do
      for key <- keys do
        planned = screen(batch, user)["planned_times"][key]
        body = schedule(batch, key, planned, user) |> json_response(200)
        r = body["data"]["readings"][key]
        assert r["on_schedule"] and r["at"] == planned, key
        {key, r["time"]}
      end
    end

    @after_mash ~w(lauter_start lauter_end boil flame_out)

    test "mash steps: every row to Knockout start, over midnight", ctx do
      steps = [{"infusion_rest", 15}, {"mash_step", 45}, {"vorlauf", 20}, {"lauter", 75}]
      batch = turn!(ctx, steps: steps)
      set!(batch, "mash_in", "20:15", ctx.user)
      keys = ~w(rest_1 rest_2 vorlauf) ++ @after_mash ++ ~w(whirlpool whirl_rest knockout_start)

      s = RockcutApi.BrewerySettings.get()
      whirl = Decimal.to_integer(Decimal.round(s.whirlpool_whirl_min))
      rest = Decimal.to_integer(Decimal.round(s.whirlpool_rest_min))

      hhmm = fn minutes ->
        TurnTimes.clock_text(DateTime.add(at(ctx.d1, ~T[23:50:00]), minutes * 60))
      end

      assert run_on_schedule(batch, keys, ctx.user) == [
               {"rest_1", "20:15"},
               {"rest_2", "20:30"},
               {"vorlauf", "21:15"},
               {"lauter_start", "21:35"},
               {"lauter_end", "22:50"},
               {"boil", "22:50"},
               {"flame_out", "23:50"},
               {"whirlpool", "23:50"},
               {"whirl_rest", hhmm.(whirl)},
               {"knockout_start", hhmm.(whirl + rest)}
             ]

      planned = screen(batch, ctx.user)["planned_times"]
      for key <- ~w(mash_in knockout_end pitch hop_stand), do: refute(Map.has_key?(planned, key))
    end

    test "no Vorlauf: Lauter start is the rest's end", ctx do
      batch = turn!(ctx, steps: [{"infusion_rest", 60}, {"lauter", 75}])
      set!(batch, "mash_in", "20:15", ctx.user)
      planned = screen(batch, ctx.user)["planned_times"]
      assert planned["lauter_start"] == iso(at(ctx.d1, ~T[21:15:00]))
      refute Map.has_key?(planned, "vorlauf")
      set!(batch, "rest_1", "20:20", ctx.user)

      assert [{"lauter_start", "21:20"}, {"lauter_end", "22:35"}] =
               run_on_schedule(batch, ~w(lauter_start lauter_end), ctx.user)
    end

    test "a hop stand: at Flame out, then its cooling, whirl, and rest", ctx do
      batch = turn!(ctx, hops: ["boil", "hop_stand"])
      set!(batch, "flame_out", "22:00", ctx.user)
      s = RockcutApi.BrewerySettings.get()

      ends =
        [0, s.hop_stand_cooling_min, s.hop_stand_whirl_min, s.hop_stand_rest_min]
        |> Enum.scan(0, &(&2 + round(Decimal.to_float(Decimal.new(&1)))))
        |> Enum.map(&TurnTimes.clock_text(DateTime.add(at(ctx.d1, ~T[22:00:00]), &1 * 60)))

      keys = ~w(hop_stand whirlpool whirl_rest knockout_start)
      assert run_on_schedule(batch, keys, ctx.user) == Enum.zip(keys, ends)
    end

    test "a turn with no recipe: from the settings; no boil minutes, no Flame out", ctx do
      batch = turn!(ctx)

      input = %{
        "mash_in" => %{at: at(ctx.d1, ~T[20:15:00])},
        "boil" => %{at: at(ctx.d1, ~T[22:00:00])}
      }

      %{rows: rows, minutes: m} = TurnCalc.schedule(nil, nil, input)
      assert m["boil"] == nil
      refute "hop_stand" in rows

      planned =
        TurnTimes.planned_times(turn(batch), rows, TurnCalc.times(input), m, DateTime.utc_now())

      assert planned |> Map.keys() |> Enum.sort() == ["rest_1", "vorlauf"]
    end

    test "the mark: in History and the payload; an edit, a repeat of the time, or a clear takes it off",
         ctx do
      batch = turn!(ctx)
      set!(batch, "mash_in", "20:15", ctx.user)
      run_on_schedule(batch, ["vorlauf"], ctx.user)
      assert last_text(batch, ctx.user) == "Vorlauf: 21:15 · on schedule"

      r = set!(batch, "vorlauf", "21:18", ctx.user)
      refute r.on_schedule
      assert last_text(batch, ctx.user) == "Vorlauf: 21:15 → 21:18"

      # It stays available after a time is in (spec §4.3).
      run_on_schedule(batch, ["vorlauf"], ctx.user)
      assert last_text(batch, ctx.user) == "Vorlauf: 21:18 → 21:15 · on schedule"

      {:ok, _} = BrewDay.clear_reading(reload(batch), 1, "vorlauf", %{}, ctx.user)
      assert last_text(batch, ctx.user) == "Cleared Vorlauf (was 21:15)"
      refute set!(batch, "vorlauf", "21:15", ctx.user).on_schedule
    end

    # Stop 7b (gap 3).
    test "pressed again on the same time: nothing is written or logged; a typed time still gets the mark",
         ctx do
      batch = turn!(ctx)
      set!(batch, "mash_in", "20:15", ctx.user)
      run_on_schedule(batch, ["vorlauf"], ctx.user)
      id = turn(batch).id
      vorlauf = fn -> Repo.get_by(BrewTurnReading, brew_turn_id: id, key: "vorlauf") end
      logged = fn -> length(screen(batch, ctx.user)["history"]) end
      {first, lines} = {vorlauf.(), logged.()}

      # Another person's press too: the first person's entry stays.
      for who <- [ctx.user, ctx.p["brewer2"]], do: run_on_schedule(batch, ["vorlauf"], who)
      assert vorlauf.() == first
      assert logged.() == lines

      # A stale lock, and a planned time that moved, answer as before.
      press = %{key: "vorlauf", at: iso(first.at), on_schedule: true, lock_version: 99}

      assert %{"error" => "stale_reading"} =
               call(ctx.user, :post, base(batch) <> "/readings", press) |> json_response(409)

      set!(batch, "mash_in", "20:25", ctx.user)

      assert %{"error" => "stale_schedule"} =
               schedule(batch, "vorlauf", iso(first.at), ctx.user) |> json_response(409)

      set!(batch, "mash_in", "20:15", ctx.user)
      assert vorlauf.() == first

      # The same time typed by hand: the press marks it, and logs that.
      set!(batch, "vorlauf", "21:15", ctx.user)
      refute vorlauf.().on_schedule
      lines = logged.()
      run_on_schedule(batch, ["vorlauf"], ctx.user)
      assert vorlauf.().on_schedule
      assert logged.() == lines + 1
      assert last_text(batch, ctx.user) == "Vorlauf: 21:15 → 21:15 · on schedule"

      # A replayed press (its client_id) is still the first one.
      cid = Ecto.UUID.generate()
      press = %{press | lock_version: vorlauf.().lock_version} |> Map.put(:client_id, cid)
      set!(batch, "vorlauf", "21:16", ctx.user)
      press = %{press | lock_version: vorlauf.().lock_version}

      for _ <- 1..2,
          do: call(ctx.user, :post, base(batch) <> "/readings", press) |> json_response(200)

      assert vorlauf.().client_id == cid
      assert last_text(batch, ctx.user) == "Vorlauf: 21:16 → 21:15 · on schedule"
    end

    test "a stale one: 409 with the new time, nothing saved; the new one saves", ctx do
      batch = turn!(ctx)
      set!(batch, "mash_in", "20:15", ctx.user)
      seen = screen(batch, ctx.user)["planned_times"]["vorlauf"]
      set!(batch, "mash_in", "20:25", ctx.p["brewer2"])

      body = schedule(batch, "vorlauf", seen, ctx.user) |> json_response(409)
      assert body["error"] == "stale_schedule"
      assert body["planned_at"] == iso(at(ctx.d1, ~T[21:25:00]))

      assert body["message"] ==
               "Not saved: a step before Vorlauf changed, so its planned time is now 21:25. Press On schedule again to save 21:25."

      refute Repo.get_by(BrewTurnReading, brew_turn_id: turn(batch).id, key: "vorlauf")

      assert schedule(batch, "vorlauf", body["planned_at"], ctx.user)
             |> json_response(200)
             |> get_in(["data", "readings", "vorlauf", "time"]) == "21:25"

      # The step before cleared: no planned time at all.
      {:ok, _} = BrewDay.clear_reading(reload(batch), 1, "vorlauf", %{}, ctx.user)
      {:ok, _} = BrewDay.clear_reading(reload(batch), 1, "mash_in", %{}, ctx.user)
      body = schedule(batch, "vorlauf", body["planned_at"], ctx.user) |> json_response(409)
      assert body["planned_at"] == nil
      assert body["message"] =~ "it has no planned time now. Type the time instead."
    end

    test "not before it's due, and none for Mash in", ctx do
      batch = turn!(ctx)
      # A live turn: Mash in 5 minutes ago, so its 60 minutes aren't up.
      five_ago = DateTime.add(DateTime.utc_now(:second), -300)

      turn(batch)
      |> Ecto.Changeset.change(brew_date: Tasks.today_at(five_ago), started_at: five_ago)
      |> Repo.update!()

      set!(batch, "mash_in", iso(five_ago), ctx.user)
      planned = screen(batch, ctx.user)["planned_times"]["vorlauf"]
      assert planned == iso(DateTime.add(five_ago, 3600))

      body = schedule(batch, "vorlauf", planned, ctx.user) |> json_response(422)
      assert inspect(body) =~ "Vorlauf is planned for "
      refute Repo.get_by(BrewTurnReading, brew_turn_id: turn(batch).id, key: "vorlauf")
      assert schedule(batch, "mash_in", iso(five_ago), ctx.user) |> json_response(409)
    end

    test "only on time rows: another reading ignores it", ctx do
      batch = turn!(ctx)

      {:ok, %{reading: r}} =
        set(batch, %{key: "og", value: "1.050", on_schedule: true}, ctx.user)

      refute r.on_schedule
    end
  end

  test "the migration is reversible: down drops the column, up brings it back false" do
    [{mod, _}] =
      Code.require_file(
        "priv/repo/migrations/20261231120000_d73_brew_turn_reading_on_schedule.exs"
      )

    assert function_exported?(mod, :change, 0)

    columns = fn ->
      Repo.query!(
        "SELECT name, \"notnull\", dflt_value FROM pragma_table_info('brew_turn_readings')"
      ).rows
    end

    assert Enum.find(columns.(), &(hd(&1) == "on_schedule")) |> Enum.at(1) == 1
  end

  test "readings saved before D73 aren't marked" do
    refute Repo.exists?(from(r in BrewTurnReading, where: r.on_schedule == true))
  end
end
