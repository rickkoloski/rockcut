defmodule RockcutApi.Seeds.D73SeedsTest do
  @moduledoc """
  D73 Stop 6 (spec §8, Reseed; `RockcutApi.Seeds.SyntheticD73`):

    * each of the six batches shows what its notes say;
    * no other seeded turn was entered later, and every one's hop IBU is as
      before D73, when a check always counted from its Added at, else from
      when it was checked;
    * the setup run twice leaves one set, and on another day (the clock
      changes among them) the same one; nothing is dated after the start of
      the day it's for, so it holds just after midnight;
    * the other batches, the Brewery board, and planned need don't notice;
    * the cleanup puts the tolerance back and takes a `[TEST-TEMP]` batch's ABV
      events and On schedule reading.
  """
  # Not async: seeds.exs runs the synthetic setup (global env reads).
  use RockcutApi.DataCase, async: false

  import Ecto.Query
  import ExUnit.CaptureIO

  alias RockcutApi.{BrewerySettings, Planning, Tasks}
  alias RockcutApi.Accounts.User
  alias RockcutApi.Brewing.{Batch, Brand, BrewTurn, IngredientLot}
  alias RockcutApi.Fermentation.{Abv, Check, Checks, Lines, Reading, RemovedLine, Warnings}
  alias RockcutApi.Ingredients.Movement

  alias RockcutApi.Production.{
    BatchEvent,
    Batches,
    BatchHistory,
    BatchLog,
    BrewDay,
    BrewTurnCheck,
    BrewTurnReading,
    Schedule,
    Step,
    Steps,
    TurnBrewLog,
    TurnCalc,
    TurnEvent,
    TurnTimes
  }

  alias RockcutApi.Seeds.Synthetic

  @moduletag :capture_log

  # What each batch's notes start with.
  @notes %{
    before: "[SEED] Packaged before D73",
    overridden: "[SEED] Packaged at a listed",
    recorded: "[SEED] Blended",
    midnight: "[SEED] Turn 1 started at 20:10",
    later: "[SEED] Turn 1 was entered",
    split: "[SEED] Split in two"
  }

  setup do
    capture_io(fn -> Code.eval_file("priv/repo/seeds.exs") end)
    :ok
  end

  defp seed!(today \\ Tasks.today()), do: {:ok, _} = Synthetic.setup(today)

  defp batch!(key) do
    Repo.one!(
      from(b in Batch,
        where: like(b.notes, ^"#{@notes[key]}%") and is_nil(b.split_parent_id),
        preload: :brand
      )
    )
  end

  defp parts(batch),
    do: Repo.all(from(b in Batch, where: b.split_parent_id == ^batch.id, order_by: b.part_number))

  defp d73_ids do
    brands = from(b in Brand, where: b.name in ^brand_names(), select: b.id)

    Repo.all(
      from(b in Batch, where: b.brand_id in subquery(brands), order_by: b.id, select: b.id)
    )
  end

  defp brand_names, do: ["[SEED] Ridge Pale", "[SEED] Canyon Blend", "[SEED] Cellar Pale"]
  defp turn(batch), do: Repo.get_by!(BrewTurn, batch_id: batch.id, turn_number: 1)
  defp at(day, h, m), do: TurnTimes.instant(day, Time.new!(h, m, 0))

  defp reading(batch, key),
    do: Repo.get_by!(BrewTurnReading, brew_turn_id: turn(batch).id, key: key)

  defp texts(batch), do: Enum.map(BatchLog.timeline(batch.id), & &1.text)
  defp num(d), do: Decimal.to_float(d)

  defp tank(batch) do
    Repo.one!(
      from(v in RockcutApi.Production.BatchVessel,
        join: t in RockcutApi.Production.Tank,
        on: t.id == v.tank_id,
        where: v.batch_id == ^batch.id and v.vessel_index == 0,
        select: t.name
      )
    )
  end

  defp sheet(batch, key) do
    TurnBrewLog.build(batch, turn(batch)).sheet.steps
    |> Enum.find(&(&1[:keys] == [key]))
    |> Map.fetch!(:values)
  end

  # A turn's hops (by their boil minutes) as the targets table has them.
  defp boil_hops(batch) do
    turn = turn(batch)
    {_read, lines, _salts} = BrewDay.turn_lines(batch, turn)
    hops = TurnCalc.build(batch, turn, lines, TurnCalc.readings(turn.id)).hops
    for l <- lines, l.use == "boil", into: %{}, do: {round(num(l.minutes)), {l.check, hops[l.id]}}
  end

  test "1 and 3: past midnight, each time on its day, the turn on its brew date; 5.2 against 5.0, no flag" do
    seed!()
    b = batch!(:midnight)
    turn = turn(b)
    brewed = Date.add(Tasks.today(), -15)
    next = Date.add(brewed, 1)

    assert {turn.brew_date, turn.status} == {brewed, "finished"}
    assert {turn.started_at, turn.finished_at} == {at(brewed, 20, 10), at(next, 1, 55)}
    refute TurnTimes.entered_later?(turn)
    assert hd(BrewDay.brew_steps(b.id)).done_on == brewed

    assert reading(b, "boil").at == at(brewed, 23, 50)
    assert reading(b, "flame_out").at == at(next, 0, 50)
    assert sheet(b, "boil") == ["23:50"]
    assert sheet(b, "flame_out") == ["00:50 +1"]

    vorlauf = reading(b, "vorlauf")
    assert vorlauf.on_schedule and vorlauf.at == at(brewed, 21, 20)

    assert %{60 => {%{added_at: first}, h60}, 10 => {%{added_at: second}, h10}} = boil_hops(b)
    assert {first, second} == {at(brewed, 23, 50), at(next, 0, 40)}
    for h <- [h60, h10], do: assert_in_delta(h.ibu, h.planned_ibu, 1.0e-6)

    assert tank(b) == "FV13" and b.status == "fermenting" and b.fg_plato
    assert %{value: 5.2, source: :calculated} = Abv.actual(b)
    assert %{value: 5.0, source: :suggested, flag: nil} = Abv.listed_of(b)
  end

  test "2 and 4: entered two days later, one hop at its planned time, one with none; 5.5 against 5.0, flagged" do
    seed!()
    b = batch!(:later)
    turn = turn(b)
    brewed = Date.add(Tasks.today(), -15)

    assert turn.brew_date == brewed and turn.status == "finished"
    assert TurnTimes.date(turn.started_at) == Date.add(brewed, 2)
    assert TurnTimes.entered_later?(turn)

    times = Repo.all(from(r in BrewTurnReading, where: r.brew_turn_id == ^turn.id))
    typed = for r <- times, r.at, do: {TurnTimes.date(r.at), TurnTimes.date(r.entered_at)}
    assert length(typed) == 11
    assert Enum.uniq(typed) == [{brewed, Date.add(brewed, 2)}]

    assert %{60 => {c60, h60}, 10 => {c10, h10}} = boil_hops(b)
    assert c60.added_at == at(brewed, 10, 20) and c10.added_at == nil
    # 60 minutes as boiled; the recipe's 10 where nobody said.
    assert h60.minutes_actual == 60.0 and h10.minutes_actual == nil
    for h <- [h60, h10], do: assert_in_delta(h.ibu, h.planned_ibu, 1.0e-6)

    assert tank(b) == "FV14" and b.status == "fermenting"
    assert %{value: 5.5, source: :calculated} = Abv.actual(b)

    assert %{value: 5.2, source: :suggested, flag: "Actual is 0.5 over target. Listed at 5.2%."} =
             Abv.listed_of(b)
  end

  test "5: blended, 7.4 calculated, 4.2 recorded with a note" do
    seed!()
    b = batch!(:recorded)
    assert tank(b) == "FV15" and b.status == "fermenting"
    assert %{value: 4.2, source: :recorded, calculated: 7.4} = Abv.actual(b)
    assert b.recorded_abv_note =~ "Blended with water"
    assert %{value: 4.2, flag: nil} = Abv.listed_of(b)
    assert Enum.any?(texts(b), &(&1 =~ "4.2"))
  end

  test "6: packaged, the listed ABV changed by a brewer, both numbers in History" do
    seed!()
    b = batch!(:overridden)
    packaged = Date.add(Tasks.today(), -20)
    assert b.status == "completed" and tank(b) == "FV13"

    json = Abv.json(b)
    assert %{value: 5.3, source: :brewer, flag: nil} = json.listed
    assert %{by: %{name: "Riley Wort"}, date: day} = json.listed.saved
    assert day == Date.add(packaged, 2)
    assert [changed, saved] = json.listed.history
    assert {changed.kind, saved.kind} == {"abv_listed", "abv_listed_packaged"}
    assert changed.text =~ "5.2" and changed.text =~ "5.3"
    assert json.can == nil
  end

  test "7: packaged before D73: Not set, with a suggestion to offer" do
    seed!()
    b = batch!(:before)
    assert b.status == "completed" and tank(b) == "FV14"
    assert %{value: nil, text: "Not set", suggested: 5.0, flag: nil} = Abv.listed_of(b)
    assert Abv.json(b).listed.history == []
  end

  test "8: the Mosaic is off part 1 only, with its Undo; need has it on part 2 only" do
    seed!()
    b = batch!(:split)
    [one, two] = parts(b)
    assert {b.status, one.status, two.status} == {"completed", "fermenting", "fermenting"}
    assert {tank(one), tank(two)} == {"FV16", "FV17"}

    names = fn part -> part |> Checks.lines() |> Enum.map(& &1.name) |> Enum.sort() end
    assert [magnum] = names.(one)
    assert magnum =~ "Magnum"
    assert [^magnum, mosaic] = names.(two)
    assert mosaic =~ "Mosaic"

    assert [%{name: ^mosaic, removed: row}] = Lines.removed(one)
    assert row.removed_by.name == "Riley Wort"
    assert Lines.removed(two) == [] and Lines.removed(b) == []

    need = Planning.need(today: Tasks.today())

    hops = fn part ->
      for e <- Planning.for_batch(need, part.id),
          e.kind == :later,
          e.counted,
          do: {e.item, num(e.amount)}
    end

    assert [{{:hop, magnum_id, _}, 0.5}] = hops.(one)
    assert [0.5, 1.0] = two |> hops.() |> Enum.map(&elem(&1, 1)) |> Enum.sort()
    assert [{_, 1.0}] = Enum.reject(hops.(two), fn {{:hop, id, _}, _} -> id == magnum_id end)

    # Undo works on it.
    by = Repo.get_by!(User, email: "brewer1@rockcut-test.com")
    {:ok, _} = Checks.put_back(one, hd(Lines.removed(one)).key, by)
    assert names.(one) == names.(two)
  end

  test "no other seeded turn was entered later; each one's hops have the IBU they had before D73" do
    seed!()
    turns = Repo.all(from(t in BrewTurn, where: t.status == "finished"))
    {later, others} = Enum.split_with(turns, &TurnTimes.entered_later?/1)
    assert Enum.map(later, & &1.batch_id) == [batch!(:later).id]

    with_time = Enum.map(others, &hops/1)
    assert Enum.any?(with_time, fn {now, _} -> map_size(now) > 0 end)
    for {now, before} <- with_time, do: assert(now == before)

    # As from before Added at.
    Repo.update_all(BrewTurnCheck, set: [added_at: nil])
    for {now, before} <- Enum.map(others, &hops/1), do: assert(now == before)
  end

  # {the turn's hops now, and with the rule before D73 written into the checks}
  defp hops(turn) do
    batch = Repo.get!(Batch, turn.batch_id)
    {_read, lines, _salts} = BrewDay.turn_lines(batch, turn)
    readings = TurnCalc.readings(turn.id)

    before =
      for l <- lines do
        if l.check,
          do: %{l | check: %{l.check | added_at: l.check.added_at || l.check.checked_at}},
          else: l
      end

    {TurnCalc.build(batch, turn, lines, readings).hops,
     TurnCalc.build(batch, turn, before, readings).hops}
  end

  ## Whatever day it runs

  # Every moment and day the D73 batches' rows name.
  defp stamps do
    ids = d73_ids()
    turns = Repo.all(from(t in BrewTurn, where: t.batch_id in ^ids, select: t.id))

    moments =
      [
        from(t in BrewTurn, where: t.id in ^turns, select: [t.started_at, t.finished_at]),
        from(e in TurnEvent, where: e.brew_turn_id in ^turns, select: [e.at]),
        from(r in BrewTurnReading, where: r.brew_turn_id in ^turns, select: [r.at, r.entered_at]),
        from(c in BrewTurnCheck,
          where: c.brew_turn_id in ^turns,
          select: [c.added_at, c.checked_at]
        ),
        from(e in BatchEvent, where: e.batch_id in ^ids, select: [e.at]),
        from(h in BatchHistory, where: h.batch_id in ^ids, select: [h.inserted_at]),
        from(c in Check, where: c.batch_id in ^ids, select: [c.added_at, c.checked_at]),
        from(r in Reading, where: r.batch_id in ^ids, select: [r.at]),
        from(r in RemovedLine, where: r.batch_id in ^ids, select: [r.removed_at]),
        from(s in Step, where: s.batch_id in ^ids, select: [s.completed_at]),
        from(b in Batch,
          where: b.id in ^ids,
          select: [b.fg_set_at, b.recorded_abv_at, b.listed_abv_at]
        )
      ]
      |> Enum.map(&Repo.all/1)

    days =
      Repo.all(from(m in Movement, where: m.batch_id in ^ids, select: m.occurred_on)) ++
        Repo.all(from(s in Step, where: s.batch_id in ^ids, select: s.done_on)) ++
        Repo.all(
          from(l in IngredientLot, where: l.lot_number == "[SEED] RP-1", select: l.received_date)
        )

    {moments |> List.flatten() |> Enum.reject(&is_nil/1), Enum.reject(days, &is_nil/1)}
  end

  # The set, relative to `today`.
  defp set(today) do
    days = fn d -> d && Date.diff(d, today) end

    for id <- d73_ids() do
      b = Repo.get!(Batch, id)

      {b.notes, b.part_number, b.status, tank(b), Abv.actual(b), Abv.listed_of(b),
       Repo.all(
         from(s in Step, where: s.batch_id == ^id, order_by: s.id, preload: [:step_type, :phase])
       )
       |> Enum.map(&{Steps.name(&1), days.(&1.due_on), days.(&1.done_on)}),
       for(
         s <- [Reading, Check, BatchEvent, RemovedLine],
         do: Repo.aggregate(from(x in s, where: x.batch_id == ^id), :count)
       )}
    end
  end

  # Nothing later than the day's first moment: true just after midnight too.
  defp assert_past!(today) do
    {moments, days} = stamps()
    assert length(moments) > 200
    start = at(today, 0, 0)
    assert Enum.filter(moments, &(DateTime.compare(&1, start) == :gt)) == []
    assert Enum.filter(days, &(Date.compare(&1, today) != :lt)) == []
  end

  test "twice: one set; nothing dated from today on, and nothing due today" do
    seed!()
    today = Tasks.today()
    first = set(today)
    assert length(first) == 8
    assert_past!(today)

    for {_, _, _, _, _, _, steps, _} <- first, {name, due, _} <- steps, do: assert(due != 0, name)

    seed!()
    assert set(today) == first
    assert_past!(today)

    assert Repo.aggregate(from(b in Brand, where: b.name in ^brand_names()), :count) == 3

    assert Repo.aggregate(from(l in IngredientLot, where: l.lot_number == "[SEED] RP-1"), :count) ==
             6
  end

  # The day before, and the two days whose brew night has a clock change
  # (2026-03-08 02:00 and 2026-11-01 02:00).
  for {name, day} <- [
        {"yesterday", nil},
        {"over the March change", ~D[2026-03-22]},
        {"over the November change", ~D[2026-11-15]}
      ] do
    test "the setup for another day, #{name}: the same set, each time on its day" do
      seed!()
      first = set(Tasks.today())
      day = unquote(Macro.escape(day)) || Date.add(Tasks.today(), -1)
      seed!(day)
      assert set(day) == first
      assert_past!(day)

      b = batch!(:midnight)
      brewed = Date.add(day, -15)
      assert turn(b).brew_date == brewed
      assert sheet(b, "flame_out") == ["00:50 +1"]
      assert sheet(b, "knockout_end") == ["01:50 +1"]

      times =
        for key <- TurnTimes.order(),
            r = Repo.get_by(BrewTurnReading, brew_turn_id: turn(b).id, key: key),
            do: r.at

      assert times == Enum.sort(times, DateTime)
      assert TurnTimes.entered_later?(turn(batch!(:later)))
    end
  end

  ## What it leaves alone

  test "the other batches, the board, the flags, and their stock don't notice" do
    seed!()
    today = Tasks.today()
    ids = d73_ids()

    tasks =
      from(t in Tasks.Task,
        join: s in Step,
        on: s.id == t.production_step_id,
        where: s.batch_id in ^ids
      )

    assert Repo.aggregate(tasks, :count) == 0

    {:ok, sched} = Schedule.load(Date.add(today, -60), Date.add(today, 60), today)
    flags = Enum.filter(sched.flags, fn f -> Enum.any?(f.batch_ids, &(&1 in ids)) end)
    assert Enum.map(flags, & &1.message) == []

    brewery = Repo.get_by!(RockcutApi.Accounts.Department, key: "brewery")
    cards = Warnings.for_board(brewery, Date.add(today, -7), Date.add(today, 14), today)
    refute Enum.any?(cards, &(inspect(&1) =~ "Ridge Pale"))

    # Our lots are used up: nothing of theirs is left for another batch to draw.
    for lot <- Repo.all(from(l in IngredientLot, where: l.lot_number == "[SEED] RP-1")) do
      left = Repo.one(from(m in Movement, where: m.lot_id == ^lot.id, select: sum(m.quantity)))
      assert Decimal.eq?(left, 0), "lot #{lot.id}"
    end

    # And the turns drew on nothing else.
    lots =
      Repo.all(
        from(m in Movement,
          join: l in IngredientLot,
          on: l.id == m.lot_id,
          where: m.batch_id in ^ids,
          distinct: true,
          select: l.lot_number
        )
      )

    assert lots == ["[SEED] RP-1"]
  end

  ## Cleanup

  test "the cleanup: the tolerance back to 0.3, and a [TEST-TEMP] batch's ABV events and On schedule reading" do
    seed!()
    by = Repo.get_by!(User, email: "brewer1@rockcut-test.com")
    source = batch!(:later)

    for clean <- [&Synthetic.cleanup_temp/0, fn -> Synthetic.setup() end] do
      BrewerySettings.get()
      |> Ecto.Changeset.change(listed_abv_tolerance: Decimal.new("0.5"))
      |> Repo.update!()

      clean.()
      assert Decimal.eq?(BrewerySettings.get().listed_abv_tolerance, "0.3")
    end

    {:ok, {batch, _}} =
      Batches.plan(%{
        "brand_id" => batch!(:later).brand_id,
        "template_id" => batch!(:later).template_id,
        "brew_on" => Date.add(Tasks.today(), -1),
        "volume_bbl" => 7,
        "tank_ids" => []
      })

    refute batch.id == source.id
    batch = batch |> Ecto.Changeset.change(notes: "[TEST-TEMP] D73 cleanup") |> Repo.update!()
    brewed = Date.to_iso8601(Date.add(Tasks.today(), -1))
    {:ok, _} = BrewDay.start_turn(batch, 1, %{"brew_date" => brewed}, by)

    {:ok, %{reading: r}} =
      BrewDay.set_reading(
        batch,
        1,
        %{"key" => "lauter_end", "at" => "00:10", "day" => brewed},
        by
      )

    {:ok, %{reading: r2}} =
      BrewDay.set_reading(
        batch,
        1,
        %{"key" => "boil", "at" => DateTime.to_iso8601(r.at), "on_schedule" => true},
        by
      )

    assert r2.on_schedule
    {:ok, _} = BrewDay.finish_turn(batch, 1, %{}, by)
    {:ok, _} = Steps.complete(hd(BrewDay.brew_steps(batch.id)).id, %{"done_on" => brewed}, by)
    {:ok, _} = Abv.record(Repo.get!(Batch, batch.id), %{"abv" => "4.2"}, by)
    {:ok, _} = Abv.list(Repo.get!(Batch, batch.id), %{"abv" => "4.0"}, by)

    kinds = from(e in BatchEvent, where: e.batch_id == ^batch.id, select: e.kind)
    assert Enum.sort(Repo.all(kinds)) == ["abv_listed", "abv_recorded"]

    :ok = Synthetic.cleanup_temp()
    refute Repo.get(Batch, batch.id)
    assert Repo.all(kinds) == []
    for x <- [r, r2], do: refute(Repo.get(BrewTurnReading, x.id))
    assert Repo.get(Batch, batch!(:later).id)
  end
end
