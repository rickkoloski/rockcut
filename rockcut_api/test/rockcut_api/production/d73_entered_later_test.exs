defmodule RockcutApi.Production.D73EnteredLaterTest do
  @moduledoc """
  D73 Stop 2 (spec §4.4, L3, L4): a turn entered later (Start pressed on a day
  after its brew date).

    * a check with no Added at saves none, and every reader says so: the
      payload, the IBU (the recipe's minutes), History, a correction;
    * a turn that isn't entered later still saves the present, with the same IBU;
    * `planned_added_at` in the payload, and the IBU at that time equal to the plan;
    * a day with no time is refused, on any turn;
    * stock dated on the brew date; the pitch's day; the brewhouse device.

  `TurnTimes.planned_added_at/5` and `added_at/2` run on made-up times (any
  hour); the API tests brew two days ago, so no typed time is in the future.
  Made-up `[TEST]` recipes and stock only.
  """
  use RockcutApiWeb.ConnCase, async: false

  import Ecto.Query
  import RockcutApi.PersonaFixtures, except: [reload: 1]
  import RockcutApi.ProductionFixtures

  alias RockcutApi.{AccountsFixtures, IngredientFixtures, RecipeFixtures, Recipes, Repo}
  alias RockcutApi.{StaffCodes, Tasks}
  alias RockcutApi.Brewing.BrewTurn
  alias RockcutApi.Ingredients.Movement
  alias RockcutApi.Production.{BatchLog, BatchPage, BrewDay, BrewTurnCheck, TurnBrewLog}
  alias RockcutApi.Production.{TurnPitches, TurnSentences, TurnTimes}

  setup do
    p = personas(~w(owner breweryMgr brewer1 brewer2))
    c = IngredientFixtures.grain_catalog!()
    h = IngredientFixtures.hop_catalog!(c)
    IngredientFixtures.stocked_lot!(c.product, ~D[2026-01-05], "2000", "G-1")
    IngredientFixtures.hop_lot!(h.hop_product, ~D[2026-01-05], "50", "12.0", "HA1")
    # A flame out line: sugar (a hop can't be one).
    sugar =
      IngredientFixtures.none_product!(IngredientFixtures.d65_catalog!().dextrose, "Dry", "lb")

    IngredientFixtures.stocked_lot!(sugar, ~D[2026-01-05], "50", "S-1")
    brewed = Date.add(Tasks.today(), -2)

    %{
      sugar: sugar,
      template: ale_template!(),
      p: p,
      user: p["brewer1"],
      c: c,
      h: h,
      d1: brewed,
      d2: Date.add(brewed, 1)
    }
  end

  # A batch with a First Wort, a 30 min boil, and a whirlpool hop and a flame
  # out sugar (2 lb each), and its turn 1, started now with `brewed` as its brew date.
  defp turn!(ctx, brewed) do
    brand = brand!("[TEST] D73 later #{System.unique_integer([:positive])}")
    draft = RecipeFixtures.version!(RecipeFixtures.recipe!(brand, %{name: brand.name}))

    RecipeFixtures.line!(draft, %{
      section: "grist",
      product_id: ctx.c.product.id,
      amount: 390,
      amount_text: "390",
      unit: "lb",
      use: "mash"
    })

    for {use, minutes} <- [
          {"first_wort", nil},
          {"boil", 30},
          {"whirlpool", 20}
        ] do
      RecipeFixtures.line!(draft, %{
        section: "hop_brew_day",
        ingredient_id: ctx.h.citra.id,
        form: "T90 Pellet",
        amount: 2,
        amount_text: "2",
        unit: "lb",
        use: use,
        minutes: minutes
      })
    end

    RecipeFixtures.line!(draft, %{
      section: "sugar",
      product_id: ctx.sugar.id,
      amount: 2,
      amount_text: "2",
      unit: "lb",
      use: "flame_out"
    })

    {:ok, v} = Recipes.publish(draft.id, "minor", ctx.p["owner"])

    batch =
      plan!(brand, ctx.template, Tasks.today(), %{
        "recipe_version_id" => v.id,
        "turns" => "1",
        "volume_bbl" => "7"
      })

    {:ok, _} = BrewDay.start_turn(batch, 1, %{"brew_date" => Date.to_iso8601(brewed)}, ctx.user)
    reload(batch)
  end

  # Moves a started turn's Start back to its own brew date: the same turn, not entered later.
  defp live!(batch) do
    t = turn(batch)
    at = TurnTimes.instant(t.brew_date, ~T[07:00:00])
    t |> Ecto.Changeset.change(started_at: at) |> Repo.update!()
  end

  defp at(day, time), do: TurnTimes.instant(day, time)
  defp iso(%Date{} = d), do: Date.to_iso8601(d)
  defp iso(%DateTime{} = d), do: DateTime.to_iso8601(d)
  defp day(d), do: TurnTimes.day_text(d)
  defp turn(batch), do: Repo.get_by!(BrewTurn, batch_id: batch.id, turn_number: 1)
  defp base(batch), do: "/api/production/batches/#{batch.id}/turns/1"

  defp set!(batch, key, text, user) do
    {:ok, _} = BrewDay.set_reading(reload(batch), 1, %{key: key, at: text}, user)
  end

  defp screen(batch, user),
    do: call(user, :get, base(batch)) |> json_response(200) |> Map.fetch!("data")

  defp json_line(batch, use, user),
    do: Enum.find(screen(batch, user)["lines"], &(&1["use"] == use))

  defp hop(batch, use, user) do
    s = screen(batch, user)
    s["hops"][to_string(Enum.find(s["lines"], &(&1["use"] == use))["id"])]
  end

  defp last_text(batch, user),
    do: screen(batch, user)["history"] |> Enum.max_by(& &1["id"]) |> Map.fetch!("text")

  defp line_id(batch, use) do
    {_r, lines, _} = BrewDay.turn_lines(reload(batch), turn(batch))
    Enum.find(lines, &(&1.use == use)).batch_line_id
  end

  defp check(batch, use, attrs, user) do
    amount = if use == "mash", do: "390", else: "2"

    BrewDay.check(
      reload(batch),
      1,
      Map.merge(%{line_id: line_id(batch, use), amount: amount}, attrs),
      user
    )
  end

  defp check!(batch, use, attrs, user) do
    {:ok, %{check: c}} = check(batch, use, attrs, user)
    c
  end

  describe "a check with no Added at" do
    test "saves none, and nobody reads it as today's; the time it was checked is kept", ctx do
      batch = turn!(ctx, ctx.d1)

      for use <- ~w(mash first_wort boil flame_out whirlpool) do
        c = check!(batch, use, %{}, ctx.user)
        assert c.added_at == nil, use
        assert %DateTime{} = c.checked_at

        json = json_line(batch, use, ctx.user)["check"]

        assert Map.take(json, ~w(added_at added_time added_date)) |> Map.values() |> Enum.uniq() ==
                 [nil]

        assert json["time"] == TurnTimes.clock_text(c.checked_at)
      end

      assert last_text(batch, ctx.user) == "Checked Citra T90 Pellet: 2 lb (2 from HA1)"
      # The other readers: the batch's Log, the batch page's IBU, and the Brew Log.
      assert BatchLog.timeline(batch.id) != []
      assert %{sheet: _} = TurnBrewLog.build(reload(batch), turn(batch))
      assert %{recipe: _} = BatchPage.build(reload(batch))
    end

    test "the check's own answer says the same", ctx do
      batch = turn!(ctx, ctx.d1)

      body =
        call(ctx.user, :post, base(batch) <> "/checks", %{
          line_id: line_id(batch, "boil"),
          amount: "2"
        })
        |> json_response(200)

      assert %{"added_at" => nil, "added_time" => nil, "added_date" => nil} =
               body["data"]["check"]
    end

    test "a typed time is saved, on the day guessed or picked", ctx do
      batch = turn!(ctx, ctx.d1)
      set!(batch, "boil", "23:50", ctx.user)

      assert check!(batch, "boil", %{added_at: "00:20"}, ctx.user).added_at ==
               at(ctx.d2, ~T[00:20:00])

      assert check!(batch, "mash", %{added_at: "08:10", added_day: iso(ctx.d2)}, ctx.user).added_at ==
               at(ctx.d2, ~T[08:10:00])
    end

    test "on a turn that isn't entered later it's the present, as before", ctx do
      batch = turn!(ctx, Tasks.today())
      refute TurnTimes.entered_later?(turn(batch))
      c = check!(batch, "boil", %{}, ctx.user)
      assert c.added_at == c.checked_at
      json = json_line(batch, "boil", ctx.user)["check"]
      assert json["added_time"] == TurnTimes.clock_text(c.checked_at)

      # A row from before Added at (nil) on such a turn still reads as when it was checked.
      Repo.update_all(from(x in BrewTurnCheck, where: x.id == ^c.id), set: [added_at: nil])
      json = json_line(batch, "boil", ctx.user)["check"]
      assert json["added_time"] == TurnTimes.clock_text(c.checked_at)
    end

    test "L3: started at 00:20 with yesterday's brew date counts as entered later", ctx do
      batch = turn!(ctx, ctx.d1)

      t =
        turn(batch)
        |> Ecto.Changeset.change(started_at: at(ctx.d2, ~T[00:20:00]))
        |> Repo.update!()

      assert TurnTimes.entered_later?(t)
      assert screen(batch, ctx.user)["turn"]["entered_later"]
      assert check!(batch, "boil", %{}, ctx.user).added_at == nil

      # At 23:50 on the brew date it isn't, however late it runs.
      refute TurnTimes.entered_later?(%{t | started_at: at(ctx.d1, ~T[23:50:00])})
    end

    test "stock leaves on the brew date, two days before Start", ctx do
      batch = turn!(ctx, ctx.d1)
      c = check!(batch, "boil", %{}, ctx.user)
      c2 = check!(batch, "flame_out", %{added_at: "00:10", added_day: iso(ctx.d2)}, ctx.user)

      for id <- [c.id, c2.id] do
        assert [%{occurred_on: on}] =
                 Repo.all(from(m in Movement, where: m.brew_turn_check_id == ^id))

        assert on == ctx.d1
      end
    end
  end

  describe "IBU (L4)" do
    test "no time: the recipe's minutes; First Wort still the boil's length", ctx do
      batch = turn!(ctx, ctx.d1)
      set!(batch, "boil", "10:00", ctx.user)
      set!(batch, "flame_out", "11:10", ctx.user)
      for use <- ~w(boil first_wort), do: check!(batch, use, %{}, ctx.user)

      boil = hop(batch, "boil", ctx.user)
      assert boil["minutes_actual"] == nil
      assert_in_delta boil["ibu"], boil["planned_ibu"], 1.0e-9
      # 70 minutes from Boil to Flame out.
      assert hop(batch, "first_wort", ctx.user)["minutes_actual"] == 70.0
    end

    test "at the filled-in time: equal to the plan", ctx do
      batch = turn!(ctx, ctx.d1)
      set!(batch, "boil", "23:50", ctx.user)
      planned = json_line(batch, "boil", ctx.user)["planned_added_at"]
      assert planned == iso(at(ctx.d2, ~T[00:20:00]))

      check!(batch, "boil", %{added_at: "00:20", added_day: iso(ctx.d2)}, ctx.user)
      boil = hop(batch, "boil", ctx.user)
      assert boil["minutes_actual"] == 30.0
      assert_in_delta boil["ibu"], boil["planned_ibu"], 1.0e-9
    end

    test "a turn that wasn't entered later: a missing Added at still counts from when it was checked",
         ctx do
      batch = turn!(ctx, ctx.d1)
      live!(batch)
      set!(batch, "boil", "10:00", ctx.user)
      set!(batch, "flame_out", "11:00", ctx.user)
      c = check!(batch, "boil", %{added_at: "10:15"}, ctx.user)
      with_time = hop(batch, "boil", ctx.user)
      assert with_time["minutes_actual"] == 45.0

      Repo.update_all(from(x in BrewTurnCheck, where: x.id == ^c.id),
        set: [added_at: nil, checked_at: at(ctx.d1, ~T[10:15:00])]
      )

      assert hop(batch, "boil", ctx.user) == with_time
    end
  end

  describe "a correction" do
    test "of the amount or the lot alone keeps no time; a typed time sets it, and History says so",
         ctx do
      batch = turn!(ctx, ctx.d1)
      c = check!(batch, "boil", %{}, ctx.user)
      lot = hd(Repo.preload(c, :movements).movements).lot_id

      {:ok, %{check: c1}} =
        BrewDay.correct(c.id, %{"amount" => "2.1", "lock_version" => 1}, ctx.user)

      assert c1.added_at == nil
      assert last_text(batch, ctx.user) == "Changed Citra T90 Pellet: 2 → 2.1 lb (HA1)"

      {:ok, %{check: c2}} =
        BrewDay.correct(
          c.id,
          %{
            "amount" => "2.1",
            "lots" => [%{"lot_id" => lot, "amount" => "2.1"}],
            "lock_version" => 2
          },
          ctx.user
        )

      assert c2.added_at == nil

      {:ok, %{check: c3}} =
        BrewDay.correct(c.id, %{"added_at" => "10:20", "lock_version" => 3}, ctx.user)

      assert c3.added_at == at(ctx.d1, ~T[10:20:00])

      assert last_text(batch, ctx.user) ==
               "Changed Citra T90 Pellet added at: no time → 10:20"

      # Blank again leaves it: clearing isn't offered.
      {:ok, %{check: c4}} =
        BrewDay.correct(c.id, %{"added_at" => "", "amount" => "2", "lock_version" => 4}, ctx.user)

      assert c4.added_at == at(ctx.d1, ~T[10:20:00])
    end

    test "with the amount, and on the day after: one sentence", ctx do
      batch = turn!(ctx, ctx.d1)
      c = check!(batch, "boil", %{}, ctx.user)

      {:ok, _} =
        BrewDay.correct(
          c.id,
          %{
            "amount" => "2.2",
            "added_at" => "00:20",
            "added_day" => iso(ctx.d2),
            "lock_version" => 1
          },
          ctx.user
        )

      assert last_text(batch, ctx.user) ==
               "Changed Citra T90 Pellet: 2 → 2.2 lb (HA1); added at no time → #{day(ctx.d2)} 00:20"
    end

    test "an event written before Added at (no key) names no time, as before" do
      new = %{"amount" => "2", "added_at" => "10:20", "brew_date" => "2027-01-07"}
      refute TurnSentences.changed?(%{"amount" => "2"}, new)
      assert TurnSentences.changed?(%{"amount" => "2", "added_at" => nil}, new)
      # Not a turn's (no brew date): the Fermentation screen's events are as they were.
      refute TurnSentences.changed?(
               %{"amount" => "2", "added_at" => nil},
               Map.delete(new, "brew_date")
             )

      # And clearing a time isn't a change anyone can make.
      refute TurnSentences.changed?(new, %{new | "added_at" => nil})
    end
  end

  describe "a day with no time" do
    test "is refused on a check and a correction, entered later or not; nothing is saved", ctx do
      msg = "Added at has a day but no time. Enter the time too."
      later = turn!(ctx, ctx.d1)
      live = turn!(ctx, ctx.d1)
      live!(live)

      for batch <- [later, live] do
        for blank <- [%{}, %{added_at: ""}, %{added_at: nil}] do
          assert {:error, {:invalid, %{base: [^msg]}}} =
                   check(batch, "boil", Map.put(blank, :added_day, iso(ctx.d1)), ctx.user)
        end

        refute Repo.exists?(from(c in BrewTurnCheck, where: c.brew_turn_id == ^turn(batch).id))
        c = check!(batch, "boil", %{added_day: ""}, ctx.user)

        assert {:error, {:invalid, %{base: [^msg]}}} =
                 BrewDay.correct(
                   c.id,
                   %{"added_day" => iso(ctx.d2), "lock_version" => 1},
                   ctx.user
                 )
      end
    end
  end

  describe "planned_added_at" do
    @d1 ~D[2027-01-07]
    @d2 ~D[2027-01-08]
    @later ~U[2027-01-10 18:00:00Z]
    @turn %{brew_date: @d1, started_at: ~U[2027-01-10 17:00:00Z]}

    defp planned(line, times, opts \\ []) do
      TurnTimes.planned_added_at(
        Map.merge(%{group: :boil, use: "boil", minutes: Decimal.new(30)}, line),
        @turn,
        times,
        Keyword.get(opts, :boil, 60.0),
        opts[:now] || @later
      )
    end

    test "a boil line: the Boil + its minutes − the line's" do
      boil = %{"boil" => at(@d1, ~T[11:45:00])}
      assert planned(%{}, boil) == at(@d1, ~T[12:15:00])
      assert planned(%{use: "kettle", minutes: Decimal.new(10)}, boil) == at(@d1, ~T[12:35:00])
      assert planned(%{minutes: 0}, boil) == at(@d1, ~T[12:45:00])
      # Past midnight, and Flame out recorded elsewhere doesn't move it.
      times = %{"boil" => at(@d1, ~T[23:50:00]), "flame_out" => at(@d2, ~T[01:30:00])}
      assert planned(%{}, times) == at(@d2, ~T[00:20:00])
    end

    test "a flame out line: Flame out, else the Boil + its minutes" do
      line = %{group: :flame_out, use: "flame_out", minutes: nil}
      boil = %{"boil" => at(@d1, ~T[23:50:00])}
      assert planned(line, boil) == at(@d2, ~T[00:50:00])
      flame = at(@d2, ~T[00:58:00])
      assert planned(line, Map.put(boil, "flame_out", flame)) == flame
      assert planned(line, %{"flame_out" => flame}, boil: nil) == flame
    end

    test "nil: no Boil time, no minutes, First Wort, and other lines" do
      boil = %{"boil" => at(@d1, ~T[11:45:00])}
      # Boil's own planned time (Lauter end) isn't used.
      assert planned(%{}, %{"lauter_end" => at(@d1, ~T[11:45:00])}) == nil
      assert planned(%{group: :flame_out}, %{}) == nil
      assert planned(%{minutes: nil}, boil) == nil
      assert planned(%{}, boil, boil: nil) == nil
      assert planned(%{use: "first_wort", minutes: 60}, boil) == nil
      for g <- ~w(mash whirlpool later pitch)a, do: assert(planned(%{group: g}, boil) == nil)
    end

    test "nil when it's still ahead, or on neither of the two days" do
      boil = %{"boil" => at(@d1, ~T[11:45:00])}
      assert planned(%{}, boil, now: at(@d1, ~T[12:14:00])) == nil
      assert planned(%{}, boil, now: at(@d1, ~T[12:15:00])) == at(@d1, ~T[12:15:00])
      assert planned(%{}, %{"boil" => at(@d2, ~T[23:45:00])}) == nil
      # Before the brew date: a 60 min line in a 30 min boil at 00:10.
      assert planned(%{minutes: 60}, %{"boil" => at(@d1, ~T[00:10:00])}, boil: 30) == nil
    end

    test "in the payload: unchecked boil and flame out lines only", ctx do
      batch = turn!(ctx, ctx.d1)

      for use <- ~w(boil flame_out),
          do: assert(json_line(batch, use, ctx.user)["planned_added_at"] == nil)

      set!(batch, "boil", "10:00", ctx.user)

      want = %{"boil" => ~T[10:30:00], "flame_out" => ~T[11:00:00]}

      for l <- screen(batch, ctx.user)["lines"] do
        time = want[l["use"]]
        assert l["planned_added_at"] == (time && iso(at(ctx.d1, time))), inspect(l["use"])
      end
    end
  end

  test "a pitch gets the brew date and no time (the screen sends no day)", ctx do
    y = IngredientFixtures.yeast_catalog!()
    strain = IngredientFixtures.yeast_product!(y.chico, y.fermentis, "US-05")
    batch = turn!(ctx, ctx.d1)
    assert screen(batch, ctx.user)["yeast"]["day"] == iso(ctx.d1)

    {:ok, %{pitch: pitch}} =
      TurnPitches.pitch(
        reload(batch),
        1,
        %{"source" => "none", "product_id" => strain.id, "lb" => "10"},
        ctx.user
      )

    assert pitch.pitched_on == ctx.d1
    refute Map.has_key?(screen(batch, ctx.user)["readings"], "pitch")
  end

  test "the brewhouse device with a staff code: no time saved, and the person's name", ctx do
    {:ok, _} = StaffCodes.set(ctx.p["brewer1"], "1111", ctx.p["breweryMgr"])
    device = AccountsFixtures.device_fixture(%{home: "brewery", name: "Brewhouse"})
    token = AccountsFixtures.device_token_fixture(device, "Brewhouse Tab")
    batch = turn!(ctx, ctx.d1)
    body = %{line_id: line_id(batch, "boil"), amount: "2", staff_code: "1111"}

    json =
      build_conn()
      |> Plug.Conn.put_req_header("authorization", "Bearer " <> token)
      |> post(base(batch) <> "/checks", body)
      |> json_response(200)

    assert %{"added_time" => nil, "by" => %{"name" => name}} = json["data"]["check"]
    assert name == ctx.p["brewer1"].name
    assert %{added_at: nil} = Repo.get_by!(BrewTurnCheck, brew_turn_id: turn(batch).id)
  end
end
