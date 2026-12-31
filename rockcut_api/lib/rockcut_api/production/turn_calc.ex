defmodule RockcutApi.Production.TurnCalc do
  @moduledoc """
  D66 §5.4–5.7 (decisions 8, 12, 18–21; L9, L11, L13): the numbers on a
  turn screen, from the database. The math is pure elsewhere:
  `Recipes.Calc` (the recipe's targets, IBU per line), `Recipes.Ledger`
  (the running gravity and the sugar calculator) and `Recipes.HopSwap`
  (the swap suggestions); this module only gathers their input.

    * **Targets** come from the turn's recipe (its copy, with the turn's own
      values, without the lines added on brew day): OG, IBU, SRM, the
      volume into the fermenter.
    * **Expected** values come from the turn's lines as brewed: a checked
      line at what was drawn and its lots' extract, moisture and alpha
      (weighted by what each lot gave), an unchecked line at its plan;
      readings override them (`Ledger.turn/1`).
    * **IBU per lot** (§5.6): each brew-day hop line through
      `Calc.line_ibu/4` at its lots' weighted alpha, in the Brewery
      setting's equation. The turn's total so far counts the checked lines;
      the batch's average is the started turns' totals, by volume.
    * **Swap** (decision 19), **sugar** (decision 18) and the **bittering
      default** question (decision 20) are offered only when their rules
      say so.

  A turn with no recipe (L8) has readings only: no targets.
  """
  import Ecto.Query

  alias RockcutApi.Repo
  alias RockcutApi.Brewing.{Batch, BrewTurn, IngredientLot}
  alias RockcutApi.Ingredients.{Catalog, Product}

  alias RockcutApi.Production.{
    BatchCopy,
    BitteringAnswers,
    BrewDay,
    BrewTurnReading,
    TurnPitches,
    TurnTimes
  }

  alias RockcutApi.Recipes
  alias RockcutApi.Recipes.{BrewLog, Calc, CalcInput, HopSwap, Ledger, Version}

  @ledger_keys ~w(preboil_volume preboil_gravity kettle_volume flame_out_gravity og
                  knockout_volume)

  @doc "A turn's readings, by key."
  def readings(nil), do: %{}

  def readings(turn_id) do
    RockcutApi.ReadMemo.fetch({:readings, turn_id}, fn -> read_readings(turn_id) end)
  end

  @doc "Several turns' readings at once (`%{turn_id => %{key => reading}}`)."
  def readings_of([]), do: %{}

  def readings_of(turn_ids) do
    found =
      Repo.all(
        from(r in BrewTurnReading,
          where: r.brew_turn_id in ^turn_ids,
          preload: [:entered_by, :device]
        )
      )
      |> Enum.group_by(& &1.brew_turn_id)

    Map.new(turn_ids, fn id -> {id, Map.new(Map.get(found, id, []), &{&1.key, &1})} end)
  end

  defp read_readings(turn_id) do
    Repo.all(
      from(r in BrewTurnReading,
        where: r.brew_turn_id == ^turn_id,
        preload: [:entered_by, :device]
      )
    )
    |> Map.new(&{&1.key, &1})
  end

  @doc """
  D66 local QA gaps 5 and 15: the ids of a turn's lines added on brew day,
  from `BatchCopy.view/2`'s extras. They are brewed and listed, but never
  part of the turn's targets (the recipe's OG, IBU, the pitch): the sugar
  calculator's sugar makes up a shortfall, it doesn't move the target.
  """
  def added_ids(%{lines: lines}),
    do: for({id, e} <- lines, e.added_on_brew_day, into: MapSet.new(), do: id)

  def added_ids(_extras), do: MapSet.new()

  @doc """
  The turn's targets as `Recipes.Calc` input (the batch's yeast need): its
  view without the lines added on brew day, with the turn as planned
  (`with_drawn/2`: the lots drawn on a checked line, open or finished) when
  `turn` is given. D72 Stop 6g gap 38: it took the lots drawn only once the
  turn was finished (`with_recorded/2`), so the need moved at Finish.
  """
  def target_input(view, extras, turn \\ nil) do
    input = view |> CalcInput.build() |> with_drawn(turn)
    added = added_ids(extras)
    %{input | lines: Enum.reject(input.lines, &MapSet.member?(added, &1.id))}
  end

  ## Lot specs as recorded (local QA gap 12)

  # The lot features each section's targets read, by input field.
  @spec_fields %{
    "grist" => [
      extract_fgdb: "extract_fgdb",
      moisture_pct: "moisture_pct",
      color_lovibond: "color_lovibond"
    ],
    "sugar" => [extract_pct: "extract_fgdb", brix: "brix", color_lovibond: "color_lovibond"],
    "hop_brew_day" => [alpha_pct: "alpha_acid_pct"],
    "hop_dry" => [alpha_pct: "alpha_acid_pct"]
  }

  @doc """
  D66 local QA gap 12: a finished turn's Calc input with each line's lot
  specs as recorded, not as today's lot order and stock would give them: a
  checked line takes its drawn lots' (weighted by what each gave), and an
  unchecked line the specs it had when the turn was finished (kept on the
  `finished` event, `finish_specs/1`). A turn still brewing (decision 8),
  or a line with nothing recorded, keeps `CalcInput`'s expected lot.
  Amounts are never changed: the targets stay the recipe's.
  """
  def with_recorded(input, nil), do: input
  def with_recorded(input, %BrewTurn{id: nil}), do: input

  def with_recorded(input, %BrewTurn{} = turn) do
    # Only once finished: while brewing, decision 8 holds (a check from
    # another lot moves the expected OG, never the target).
    if turn.status == "finished" do
      checks = BrewDay.checks(turn.id)
      lots = drawn_lots_of(checks)

      drawn =
        for c <- checks, c.batch_recipe_line_id, into: %{} do
          parts =
            for m <- c.movements, lot = lots[m.lot_id], do: {lot, num(Decimal.negate(m.quantity))}

          {c.batch_recipe_line_id, parts}
        end

      frozen = finished_specs(turn.id)
      %{input | lines: Enum.map(input.lines, &recorded_line(&1, drawn, frozen))}
    else
      input
    end
  end

  @doc """
  D72 Stop 6e §1 (Matt, 2026-12-23): the lots of a turn **as planned**, open or
  finished: a checked line takes its drawn lots' specs (weighted by what each
  gave), an unchecked line the recipe's expected lot (on a finished turn, the
  specs kept at Finish, as `with_recorded/2`). Amounts are never changed.
  The Brew Log's calc figures and the gravity behind a turn's hop IBUs, so an
  open and a finished turn with the same draws read the same (gap 32).
  """
  def with_drawn(input, nil), do: input
  def with_drawn(input, %BrewTurn{id: nil}), do: input
  def with_drawn(input, %BrewTurn{status: "finished"} = turn), do: with_recorded(input, turn)

  def with_drawn(input, %BrewTurn{} = turn) do
    checks = BrewDay.checks(turn.id)
    lots = drawn_lots_of(checks)

    drawn =
      for c <- checks, c.batch_recipe_line_id, into: %{} do
        parts =
          for m <- c.movements, lot = lots[m.lot_id], do: {lot, num(Decimal.negate(m.quantity))}

        {c.batch_recipe_line_id, parts}
      end

    %{input | lines: Enum.map(input.lines, &recorded_line(&1, drawn, %{}))}
  end

  @doc """
  D72 Stop 6f gap 34: a turn's plan at its **expected** lots, open or
  finished: while brewing `CalcInput`'s expected lot (unchanged); once
  finished, every line's specs as kept at Finish (`finish_specs/1`, the
  expected lots then), never the lots drawn. The turn screen's targets and
  each line's plan start from it, so Finish moves none of them; the lots
  drawn are added the same way on both (`with_drawn/2`, the `brewed` lines).
  """
  def with_expected(input, nil), do: input
  def with_expected(input, %BrewTurn{id: nil}), do: input

  def with_expected(input, %BrewTurn{status: "finished"} = turn) do
    frozen = finished_specs(turn.id)
    %{input | lines: Enum.map(input.lines, &recorded_line(&1, %{}, frozen))}
  end

  def with_expected(input, %BrewTurn{}), do: input

  defp recorded_line(l, drawn, frozen) do
    fields = Map.get(@spec_fields, l.section, [])

    case {Map.get(drawn, l.id), Map.get(frozen, to_string(l.id))} do
      {parts, _} when is_list(parts) and parts != [] ->
        Enum.reduce(fields, l, fn {field, key}, acc ->
          case weighted(parts, key) do
            nil -> acc
            v -> Map.put(acc, field, v)
          end
        end)

      {_, %{} = kept} ->
        Enum.reduce(fields, l, fn {field, _key}, acc ->
          case kept_number(Map.get(kept, to_string(field))) do
            nil -> acc
            v -> Map.put(acc, field, v)
          end
        end)

      _ ->
        l
    end
  end

  defp kept_number(v) when is_number(v), do: v * 1.0

  defp kept_number(v) when is_binary(v) do
    case Float.parse(v) do
      {f, _} -> f
      :error -> nil
    end
  end

  defp kept_number(_), do: nil

  defp drawn_lots_of(checks) do
    ids = for c <- checks, m <- c.movements, uniq: true, do: m.lot_id
    pool = RockcutApi.ReadMemo.get(:drawn_lots)

    cond do
      ids == [] -> %{}
      is_map(pool) and Enum.all?(ids, &Map.has_key?(pool, &1)) -> Map.take(pool, ids)
      true -> lots_by_id(ids)
    end
  end

  @doc "Several turns' kept specs at once (the batch page's one read): put in the memo."
  def put_finished_specs([]), do: :ok

  def put_finished_specs(turn_ids) do
    found =
      Repo.all(
        from(e in RockcutApi.Production.TurnEvent,
          where: e.brew_turn_id in ^turn_ids and e.kind in ["finished"],
          order_by: [asc: e.id],
          select: {e.brew_turn_id, e.payload}
        )
      )
      |> Map.new()

    for id <- turn_ids do
      payload = Map.get(found, id)
      RockcutApi.ReadMemo.put({:finished_specs, id}, specs_of(payload))
      RockcutApi.ReadMemo.put({:recipe_specs, id}, recipe_specs_of(payload))
    end

    :ok
  end

  defp finished_specs(turn_id) do
    RockcutApi.ReadMemo.fetch({:finished_specs, turn_id}, fn ->
      turn_id |> finished_payload() |> specs_of()
    end)
  end

  defp recipe_specs(turn_id) do
    RockcutApi.ReadMemo.fetch({:recipe_specs, turn_id}, fn ->
      turn_id |> finished_payload() |> recipe_specs_of()
    end)
  end

  defp finished_payload(turn_id) do
    Repo.one(
      from(e in RockcutApi.Production.TurnEvent,
        where: e.brew_turn_id == ^turn_id and e.kind in ["finished"],
        order_by: [desc: e.id],
        limit: 1,
        select: e.payload
      )
    )
  end

  defp specs_of(%{"specs" => %{} = specs}), do: specs
  defp specs_of(_payload), do: %{}

  # D72 Stop 6d gap 29: the recipe's lot specs at Finish; a turn finished
  # before they were kept falls back to its lines' specs.
  defp recipe_specs_of(%{"recipe_specs" => %{} = specs}), do: specs
  defp recipe_specs_of(payload), do: specs_of(payload)

  @doc """
  D72 Stop 6d gap 29: a turn's **Recipe expected** input (the Targets row,
  the Brew Log header). The gap 14 rule holds on finished turns too: the
  recipe's lots, never the lots drawn. While brewing that is `CalcInput`'s
  expected lot (unchanged); once finished, the recipe's lot specs as they
  stood at Finish (`recipe_specs` on the `finished` event: the turn's lines
  without its own changes), so neither the draw nor later stock moves it.
  Only an edit to the batch's own recipe does (its amounts and lines).
  """
  def with_recipe_lots(input, nil), do: input
  def with_recipe_lots(input, %BrewTurn{id: nil}), do: input

  def with_recipe_lots(input, %BrewTurn{} = turn) do
    if turn.status == "finished" do
      frozen = recipe_specs(turn.id)
      %{input | lines: Enum.map(input.lines, &recorded_line(&1, %{}, frozen))}
    else
      input
    end
  end

  @doc """
  The lot specs of `input`'s lines as they stand (`%{"<line id>" =>
  %{"extract_fgdb" => …}}`), kept on the turn's `finished` event so its
  unchecked lines' targets don't follow later lot changes.
  """
  def finish_specs(input) do
    for l <- input.lines,
        fields = Map.get(@spec_fields, l.section, []),
        fields != [],
        kept = for({f, _} <- fields, v = Map.get(l, f), into: %{}, do: {to_string(f), v}),
        kept != %{},
        into: %{},
        do: {to_string(l.id), kept}
  end

  @doc """
  D72 Stop 6b gap 14 (Matt): "Recipe expected" stays at the recipe. A turn's
  own changes (Change… "this turn": overrides on the batch's copy) don't move
  it; the batch's own recipe (Edit on the batch recipe changes the copy
  itself) is the recipe for that batch. The turn's lines without its
  overrides, the lines added on brew day left out (`added`), at the recipe's
  lots (Stop 6d gap 29, `with_recipe_lots/2`: never the lots drawn); `c`
  itself when nothing on an open turn is overridden.
  """
  def recipe_calc(batch, turn, view, extras, added, c) do
    overridden? =
      Enum.any?(Map.values((extras || %{})[:lines] || %{}), &(Map.get(&1, :overridden, []) != []))

    # D72 Stop 6d gap 29: a finished turn's recipe at the recipe's lots too (`with_recipe_lots/2`).
    finished? = turn.id != nil and turn.status == "finished"

    rview =
      cond do
        overridden? -> elem(BatchCopy.view(batch, turn: turn.turn_number, overrides: false), 0)
        finished? -> view
        true -> nil
      end

    case rview do
      %Version{} ->
        input = rview |> CalcInput.build() |> with_recipe_lots(turn)
        Calc.calculate(%{input | lines: Enum.reject(input.lines, &MapSet.member?(added, &1.id))})

      _ ->
        c
    end
  end

  @doc """
  Everything the turn screen shows beyond its lines: `rows` (the reading
  rows, `BrewLog.reading_rows/2`), `targets`, `ledger`, `hops` (line id →
  IBU at its lots), `swap`, `sugar`, `bittering_default` and `batch` (the
  batch's average IBU and blended OG). `lines` are `BrewDay.turn_lines/2`'s;
  `opts[:aim]` is the swap's aim on turn 2+ (`"recipe"` or
  `"batch_average"`).
  """
  def build(%Batch{} = batch, %BrewTurn{} = turn, lines, readings, opts \\ []) do
    case BatchCopy.view(batch, turn: turn.turn_number) do
      {nil, _} ->
        recipe_less(readings)

      {view, extras} ->
        with_recipe(batch, turn, lines, readings, view, Keyword.put(opts, :extras, extras))
    end
  end

  # L8: readings only, with the kettle fill rows to the measured volume.
  defp recipe_less(readings) do
    preboil = value(readings["preboil_volume"])

    %{
      rows: BrewLog.reading_rows(nil, preboil),
      targets: nil,
      ledger: nil,
      hops: %{},
      swap: nil,
      sugar: nil,
      bittering_default: nil,
      batch: nil,
      clock: clock(nil, nil, readings),
      schedule: schedule(nil, nil, readings)
    }
  end

  defp with_recipe(batch, turn, lines, readings, view, opts) do
    # D72 Stop 6f gap 34: the turn's plan at its expected lots, open or finished (a
    # finished turn's as kept at Finish, `with_expected/2`), so the targets and each
    # line's plan don't move at Finish; the lots drawn come in below (`brewed`,
    # `with_drawn/2`), the same way open or finished.
    input = view |> CalcInput.build() |> with_expected(turn)
    added = for l <- lines, l.added_on_brew_day, l.batch_line_id, into: MapSet.new(), do: l.id

    # The recipe's targets: the turn's lines without those added on brew day.
    target_input = %{input | lines: Enum.reject(input.lines, &MapSet.member?(added, &1.id))}
    c = Calc.calculate(target_input)
    c_all = Calc.calculate(input)
    cr = recipe_calc(batch, turn, view, opts[:extras], added, c)

    by_id = Map.new(lines, &{&1.id, &1})
    lots = drawn_lots(lines)
    brewed = Enum.map(input.lines, &brewed_line(&1, Map.get(by_id, &1.id), lots, turn))
    r = ledger_readings(readings)

    ledger =
      Ledger.turn(%{
        lines: Enum.map(brewed, &ledger_line/1),
        efficiency_pct: view.mash_efficiency_pct,
        kettle_loss_bbl: view.kettle_loss_bbl,
        water_to_fermenter_bbl: view.water_to_fermenter_bbl,
        volumes: c_all.volumes,
        attenuation_pct: c.attenuation_pct,
        readings: r
      })

    # D72 Stop 6e gap 32: the hops' IBU at the gravity of the turn as planned with the lots
    # drawn (`with_drawn/2`), open or finished, so Finish alone moves no number. Their
    # planned IBU stays the target's.
    drawn_input = with_drawn(input, turn)
    cd = if drawn_input == input, do: c_all, else: Calc.calculate(drawn_input)

    hops =
      hop_ibus(input, brewed, %{c | gravity: cd.gravity, volumes: cd.volumes}, %{
        lines: by_id,
        clock: boil_clock(readings, input)
      })

    turn_total = hops |> Map.values() |> Enum.filter(& &1.checked) |> sum(& &1.ibu)
    projected = hops |> Map.values() |> sum(& &1.ibu)
    target_ibu = c.targets.ibu || c.ibu.default
    others = other_turns(batch, turn, opts)
    batch_avg = batch_average(others, turn_total, ledger.fermenter_volume, lines)

    rows =
      BrewLog.reading_rows(
        view,
        c,
        max_volume(c.volumes.preboil, value(readings["preboil_volume"])),
        # D72 7093: the Pitch form's weight, never the recipe's nominal count.
        Ledger.pitch_text(TurnPitches.planned(batch, turn))
      )

    %{
      rows: rows,
      targets: %{
        # D72 Stop 6b gap 14: the Recipe expected row is the batch's recipe (`recipe_calc/5`).
        og: cr.gravity.og,
        og_sg: cr.gravity.og_sg,
        expected_og: ledger.og,
        expected_og_sg: Calc.sg(ledger.og),
        og_measured: r[:og] != nil,
        ibu_target: target_ibu,
        ibu_recipe: cr.ibu.default,
        ibu_turn: turn_total,
        ibu_projected: projected,
        ibu_batch: batch_avg,
        ibu_equation: c.ibu.equation,
        ibu_tolerance: input.settings.ibu_tolerance && num(input.settings.ibu_tolerance),
        # D72 Stop 6f gap 34: the Current turn's SRM at the lots drawn, as the Brew
        # Log's Color (the turn as planned), open or finished.
        srm: cd.srm,
        srm_target: c.targets.srm,
        # D72 Stop 1: the targets table's Brand target and Recipe expected rows
        # (the brand's ABV, IBU and SRM; the recipe's ABV and SRM without the
        # lines added on brew day). Passed through from Calc, no new math.
        brand: %{abv: c.targets.abv, ibu: c.targets.ibu, srm: c.targets.srm},
        recipe: %{abv: cr.abv, srm: cr.srm},
        volume_target: cr.volumes.wort_to_fermenter + cr.volumes.water_to_fermenter,
        volume_expected: ledger.fermenter_volume,
        volume_measured: r[:knockout_volume] != nil,
        fg: ledger.fg,
        abv: ledger.abv
      },
      ledger: ledger_json(ledger),
      hops:
        Map.new(hops, fn {id, h} ->
          {id,
           Map.take(h, [
             :ibu,
             :alpha,
             :per_lb,
             :planned_ibu,
             :checked,
             :minutes_actual,
             :flame_out
           ])}
        end),
      # D66 Stop 5: the batch page's summary (`summary: true`) needs none of the prompts.
      swap: unless(opts[:summary], do: swap(hops, lines, target_ibu, input, turn, others, opts)),
      sugar: unless(opts[:summary], do: sugar(ledger, r, c.gravity.og)),
      bittering_default:
        unless(opts[:summary], do: bittering_default(view.id, lines, lots, turn)),
      batch: %{ibu_average: batch_avg, turns: others},
      # D72 Stop 3 (§6.1): the timed steps' minutes and the boil clock.
      # D73: at the sheet's hop stand (`target_input`, the lines its rows are made from).
      clock: clock(view, target_input, readings),
      schedule: schedule(view, target_input, readings)
    }
  end

  @doc """
  D72 Stop 3 (spec §6.1, §6.2): what the turn screen's timers need. Each
  timed step's planned minutes, from the turn's recipe, else the Brewery
  settings' defaults (D68): `mash` (the mash rests' minutes together, else
  Mash rest), `vorlauf`, `lauter`, `boil` (the version's), `whirlpool` (the
  whirl) and `whirl_rest` (the version's, the brand's, else Whirlpool rest,
  as `Calc`'s timeline). `boil_start` and `boil_end` are `boil_clock/2`'s, so
  the screen's boil end and the IBU's agree. A recipe-less turn has no boil
  minutes (nil).

  D73: with a hop stand, `whirlpool` and `whirl_rest` are the hop stand's
  whirl and rest, as the Brew Log prints them.
  """
  def clock(view, input, readings) do
    m = schedule(view, input, readings).minutes
    boil = if input, do: boil_clock(readings, input), else: %{start: nil, end: nil}

    %{
      minutes:
        Map.new(~w(mash vorlauf lauter boil whirlpool whirl_rest)a, &{&1, m[to_string(&1)]}),
      boil_start: boil[:start],
      boil_end: boil[:end]
    }
  end

  @doc """
  D73 §4.3: what `TurnTimes.planned/4` works on: `%{rows, minutes}`, the
  turn's time rows in the sheet's order and each step's planned minutes
  (`clock/3`'s, plus each rest's own and the hop stand's `cooling`). `input`
  is the turn's without the lines added on brew day, as the sheet's rows are.
  A recipe-less turn has the sheet's one rest and Vorlauf; its hop stand
  counts once it has a time (nothing says there is one before that).
  """
  def schedule(view, input, readings) do
    s = RockcutApi.BrewerySettings.get()
    steps = (view && view.steps) || []
    rests = Enum.filter(steps, &(&1.type in ~w(infusion_rest mash_step)))
    vorlauf? = is_nil(view) or Enum.any?(steps, &(&1.type == "vorlauf"))
    hop_stand? = if input, do: hop_stand?(input), else: readings["hop_stand"] != nil

    minutes_of = fn types ->
      found = for st <- steps, st.type in types, st.minutes, do: num(st.minutes)
      if found == [], do: nil, else: Enum.sum(found)
    end

    v = (input && input.version) || %{}
    b = (input && input.brand) || %{}

    {whirl, rest} =
      if hop_stand?,
        do:
          {s.hop_stand_whirl_min, v[:hop_stand_min] || b[:hop_stand_min] || s.hop_stand_rest_min},
        else:
          {s.whirlpool_whirl_min, v[:whirlpool_min] || b[:whirlpool_min] || s.whirlpool_rest_min}

    rest_minutes =
      for {st, i} <- Enum.with_index(rests, 1), into: %{} do
        {"rest_#{i}", st.minutes && num(st.minutes)}
      end

    rest_rows = if view, do: Enum.map(1..length(rests)//1, &"rest_#{&1}"), else: ["rest_1"]

    %{
      rows:
        ["mash_in"] ++
          rest_rows ++
          if(vorlauf?, do: ["vorlauf"], else: []) ++
          ~w(lauter_start lauter_end boil flame_out) ++
          if(hop_stand?, do: ["hop_stand"], else: []) ++
          ~w(whirlpool whirl_rest knockout_start knockout_end pitch),
      minutes:
        Map.merge(rest_minutes, %{
          "mash" => minutes_of.(~w(infusion_rest mash_step)) || num(s.mash_rest_min),
          "vorlauf" => minutes_of.(~w(vorlauf)) || num(s.vorlauf_min),
          "lauter" => minutes_of.(~w(lauter)) || num(s.lauter_min),
          "boil" => v[:boil_min] && num(v[:boil_min]),
          "cooling" => num(s.hop_stand_cooling_min),
          "whirlpool" => num(whirl),
          "whirl_rest" => num(rest)
        })
    }
  end

  # `Calc`'s rule: a brew-day hop line used in the hop stand.
  defp hop_stand?(input),
    do: Enum.any?(input.lines, &(&1.section == "hop_brew_day" and &1[:use] == "hop_stand"))

  @doc """
  D73 §4.3: the turn's planned times (`TurnTimes.planned_times/5`) from its
  recipe as it stands and `readings`, for the write that enters one.
  """
  def planned_times(%Batch{} = batch, %BrewTurn{} = turn, readings, now) do
    schedule =
      case BatchCopy.view(batch, turn: turn.turn_number) do
        {nil, _} -> schedule(nil, nil, readings)
        {view, extras} -> schedule(view, target_input(view, extras), readings)
      end

    TurnTimes.planned_times(turn, schedule.rows, times(readings), schedule.minutes, now)
  end

  @doc "The time readings' times: `%{key => %DateTime{}}`."
  def times(readings), do: for({k, %{at: %DateTime{} = at}} <- readings, into: %{}, do: {k, at})

  ## Lines as brewed

  # The lots the turn's checks drew, with their features (one query).
  defp drawn_lots(lines) do
    ids =
      for l <- lines, c = l.check, m <- c.movements, uniq: true, do: m.lot_id

    pool = RockcutApi.ReadMemo.get(:drawn_lots)

    cond do
      ids == [] ->
        %{}

      # D66 Stop 5: the batch page reads every turn's drawn lots at once.
      is_map(pool) and Enum.all?(ids, &Map.has_key?(pool, &1)) ->
        Map.take(pool, ids)

      true ->
        lots_by_id(ids)
    end
  end

  @doc "Lots by id with their features (the drawn lots' read)."
  def lots_by_id([]), do: %{}

  def lots_by_id(ids) do
    # D74 Stop 4: from the read's lot pool when it holds them all (`LotPool`).
    RockcutApi.Ingredients.LotPool.by_ids(ids) || read_lots_by_id(ids)
  end

  defp read_lots_by_id(ids) do
    Repo.all(
      from(l in IngredientLot, where: l.id in ^ids, preload: [feature_values: :feature_type])
    )
    |> Map.new(&{&1.id, &1})
  end

  # A Calc input line as brewed: checked → the amount recorded (in the
  # product's unit) and the drawn lots' specs, weighted by what each gave.
  defp brewed_line(input_line, nil, _lots, _turn), do: Map.put(input_line, :checked, false)

  defp brewed_line(input_line, %{check: nil}, _lots, _turn),
    do: Map.put(input_line, :checked, false)

  defp brewed_line(input_line, %{check: check} = line, lots, turn) do
    parts =
      for m <- check.movements, lot = lots[m.lot_id], do: {lot, num(Decimal.negate(m.quantity))}

    specs =
      case input_line.section do
        "grist" -> %{extract_fgdb: "extract_fgdb", moisture_pct: "moisture_pct"}
        "sugar" -> %{extract_pct: "extract_fgdb", brix: "brix"}
        s when s in ["hop_brew_day", "hop_dry"] -> %{alpha_pct: "alpha_acid_pct"}
        _ -> %{}
      end

    drawn =
      Map.new(specs, fn {field, key} ->
        {field, weighted(parts, key) || Map.get(input_line, field)}
      end)

    input_line
    |> Map.merge(drawn)
    |> Map.merge(%{
      amount: check.amount,
      unit: line.unit || check.unit,
      checked: true,
      added_at: TurnTimes.added_at(check, turn)
    })
  end

  defp weighted(parts, key) do
    with_value = for {lot, amount} <- parts, v = feature(lot, key), do: {v, amount}
    total = sum(with_value, &elem(&1, 1))

    cond do
      with_value == [] -> nil
      total <= 0 -> elem(hd(with_value), 0)
      true -> Enum.reduce(with_value, 0.0, fn {v, a}, acc -> acc + v * a end) / total
    end
  end

  defp feature(%IngredientLot{feature_values: values}, key) when is_list(values) do
    Enum.find_value(values, fn v ->
      v.feature_type && v.feature_type.key == key && v.value && Decimal.to_float(v.value)
    end)
  end

  defp feature(_lot, _key), do: nil

  defp ledger_line(l) do
    %{
      section: l.section,
      use: l[:use],
      lb: Calc.to_lb(l[:amount], l[:unit] || "lb"),
      extract_fgdb: opt(l[:extract_fgdb]),
      moisture_pct: opt(l[:moisture_pct]),
      extract_pct: opt(l[:extract_pct]),
      kind: l[:kind],
      brix: opt(l[:brix])
    }
  end

  defp ledger_readings(readings) do
    for key <- @ledger_keys, r = readings[key], r.value != nil, into: %{} do
      {String.to_existing_atom(key), Decimal.to_float(r.value)}
    end
  end

  ## IBU (§5.6; D72 §5.2, L5)

  @doc """
  Each brew-day hop line (not skipped): its IBU now (checked: at what was
  drawn), the IBU of 1 lb of it, and its IBU in the recipe's plan. `at` is
  `%{lines: by_id, clock: boil_clock/2}`.

  D72 §5.2: a **checked boil hop**'s minutes are the boil's end (flame out
  as recorded, else the boil's start + its planned minutes) − its Added at,
  at least 0 (`minutes_actual`); a **First Wort** hop's are the boil's
  length (start to flame out, or the planned minutes) × the First Wort
  factor. Whirlpool and hop stand hops, and every unchecked hop, keep the
  recipe's minutes (L5). With no boil start or flame out recorded, or no
  Added at (D73 §4.4, a turn entered later), the recipe's minutes stand.
  """
  def hop_ibus(input, brewed, c, %{lines: by_id, clock: clock}) do
    key = String.to_existing_atom(c.ibu.equation)
    planned = Map.new(c.lines, &{&1.id, &1.ibu && &1.ibu[key]})

    for l <- brewed,
        l.section == "hop_brew_day",
        line = by_id[l.id],
        line && not line.skipped,
        into: %{} do
      actual = minutes_actual(l, clock)
      {calc_input, calc_line} = actual_input(input, l, actual, clock)
      ibu = Calc.line_ibu(calc_input, calc_line, c.gravity, c.volumes)[key]

      per_lb =
        Calc.line_ibu(calc_input, %{calc_line | amount: 1, unit: "lb"}, c.gravity, c.volumes)[
          key
        ]

      {l.id,
       %{
         ibu: ibu,
         per_lb: per_lb,
         alpha: opt(l[:alpha_pct]),
         planned_ibu: planned[l.id] || 0.0,
         checked: l.checked,
         lb: Calc.to_lb(l[:amount], l[:unit] || "lb") || 0.0,
         bittering: line.bittering == true,
         name: BrewDay.line_name(line),
         use: line.use,
         minutes: line.minutes,
         minutes_actual: actual,
         flame_out: clock.flame_out != nil
       }}
    end
  end

  @doc """
  D72 §5.2: the boil's clock from a turn's readings: `%{start, flame_out,
  end, length}` (`end` is flame out, else start + the planned minutes;
  `length` in minutes, nil without a start or a flame out).
  """
  def boil_clock(readings, input) do
    start = reading_at(readings["boil"])
    flame_out = reading_at(readings["flame_out"])
    planned = num(input.version[:boil_min])

    finish =
      cond do
        flame_out -> flame_out
        start -> DateTime.add(start, round(planned * 60), :second)
        true -> nil
      end

    length =
      cond do
        start && finish -> max(DateTime.diff(finish, start, :second), 0) / 60
        true -> nil
      end

    %{start: start, flame_out: flame_out, end: finish, length: length, planned: planned}
  end

  defp reading_at(%BrewTurnReading{at: %DateTime{} = at}), do: at
  defp reading_at(_), do: nil

  @doc """
  D72 §5.2: a hop line's minutes from the times recorded, or nil when the
  recipe's minutes stand (unchecked, whirlpool or hop stand, no boil clock).
  Boil: the boil's end − Added at, at least 0 and at most the boil's length
  (in before the boil started: the whole boil), to one decimal. First Wort:
  the boil's length.
  """
  def minutes_actual(%{checked: true, use: "boil"} = l, %{end: %DateTime{} = finish} = clock) do
    case l[:added_at] do
      %DateTime{} = added ->
        minutes = max(DateTime.diff(finish, added, :second), 0) / 60
        # In before the boil started: the whole boil.
        minutes = if clock.length, do: min(minutes, clock.length), else: minutes
        Float.round(minutes * 1.0, 1)

      _ ->
        nil
    end
  end

  def minutes_actual(%{checked: true, use: "first_wort"}, %{length: length})
      when is_number(length),
      do: Float.round(length * 1.0, 1)

  def minutes_actual(_line, _clock), do: nil

  # The Calc input and line for a hop at its actual minutes. A boil hop's
  # minutes are capped by the boil's length in Calc, so the boil's length is
  # the actual one (at least the hop's own minutes); First Wort is the whole
  # boil, so its length is the boil's.
  defp actual_input(input, l, nil, _clock), do: {input, l}

  defp actual_input(input, %{use: "first_wort"} = l, actual, _clock),
    do: {put_boil_min(input, actual), l}

  defp actual_input(input, l, actual, clock) do
    length = max(clock.length || clock.planned, actual)
    {put_boil_min(input, length), Map.put(l, :minutes, actual)}
  end

  defp put_boil_min(input, minutes),
    do: %{input | version: Map.put(input.version, :boil_min, minutes)}

  # The batch's other started turns, each with its IBU so far and volume.
  defp other_turns(_batch, _turn, opts) when is_list(opts) do
    Keyword.get(opts, :others, [])
  end

  @doc """
  The batch's other started turns' IBU so far and volume into the fermenter,
  for the batch's average (`[%{number, ibu, volume}]`). Each is that turn's
  own `build/5` without the others, as a summary (`summary: true`).
  """
  def turn_summaries(%Batch{} = batch, %BrewTurn{} = except) do
    Repo.all(
      from(t in BrewTurn,
        where: t.batch_id == ^batch.id and t.id != ^except.id and t.status != "not_started",
        order_by: t.turn_number
      )
    )
    |> Enum.flat_map(fn t ->
      {_read, lines, _salts} = BrewDay.turn_lines(batch, t)

      # D74 Stop 4: the batch page's summary build (no swap, sugar or
      # bittering prompts) over the page's shared reads (`ReadMemo`, `LotPool`).
      case build(batch, t, lines, readings(t.id), summary: true) do
        %{targets: %{ibu_turn: ibu, volume_expected: vol}, ledger: ledger} ->
          [
            %{
              number: t.turn_number,
              status: t.status,
              ibu: ibu,
              volume: vol,
              extract: ledger.knockout_extract
            }
          ]

        _ ->
          []
      end
    end)
  end

  # By volume: this turn's IBU so far with the other turns' (only turns
  # with a hop checked count). nil when nothing is in yet.
  defp batch_average(others, turn_total, volume, lines) do
    this =
      if Enum.any?(lines, &(&1.section == "hop_brew_day" and &1.check)),
        do: [%{ibu: turn_total, volume: volume}],
        else: []

    counted = Enum.filter(others, &(&1.ibu > 0)) ++ this
    total = sum(counted, & &1.volume)

    cond do
      counted == [] -> nil
      total > 0 -> Enum.reduce(counted, 0.0, &(&1.ibu * &1.volume + &2)) / total
      true -> sum(counted, & &1.ibu) / length(counted)
    end
  end

  defp swap(hops, lines, target, input, turn, others, opts) do
    order = lines |> Enum.filter(&(&1.section == "hop_brew_day")) |> Enum.sort(&in_order/2)

    swap_lines =
      for l <- order, h = hops[l.id] do
        %{
          id: l.id,
          name: h.name,
          checked: h.checked,
          bittering: h.bittering,
          lb: h.lb,
          ibu: h.ibu,
          ibu_per_lb: h.per_lb,
          planned_ibu: h.planned_ibu
        }
      end

    if swap_lines == [] do
      nil
    else
      before = Enum.filter(others, &(&1.number < turn.turn_number and &1.ibu > 0))
      vol = sum(before, & &1.volume)

      avg =
        cond do
          before == [] -> nil
          vol > 0 -> Enum.reduce(before, 0.0, &(&1.ibu * &1.volume + &2)) / vol
          true -> sum(before, & &1.ibu) / length(before)
        end

      HopSwap.suggest(%{
        lines: swap_lines,
        target: target,
        tolerance: input.settings.ibu_tolerance,
        turn: turn.turn_number,
        aim: Keyword.get(opts, :aim, "recipe"),
        batch: avg && %{turns: length(before), average: avg}
      })
      |> Map.put(:aims, if(turn.turn_number > 1, do: ["recipe", "batch_average"], else: []))
    end
  end

  # The order hops go in: First Wort, then boil by minutes left, then flame
  # out, whirlpool and hop stand.
  defp in_order(a, b), do: order_key(a) <= order_key(b)

  defp order_key(%{use: "first_wort"}), do: {0, 0}
  defp order_key(%{use: "boil", minutes: m}), do: {1, -num(m || 0)}
  defp order_key(%{use: "flame_out"}), do: {2, 0}
  defp order_key(%{use: "whirlpool"}), do: {3, 0}
  defp order_key(%{use: "hop_stand"}), do: {4, 0}
  defp order_key(_), do: {5, 0}

  ## Sugar (decision 18, L9)

  # Offered after a pre-boil or end-of-boil gravity, until the OG is in.
  defp sugar(ledger, r, target_og) do
    if (r[:preboil_gravity] || r[:flame_out_gravity]) && is_nil(r[:og]) do
      Ledger.sugar(ledger, target_og, sugars())
    end
  end

  @doc "The Sugars with an extract value (`[%{product_id, name, extract_pct}]`)."
  def sugars do
    ids = Catalog.category_ids(["sugars"])

    Repo.all(
      from(p in Product,
        join: i in assoc(p, :ingredient),
        where: i.category_id in ^ids and p.active != false,
        preload: [:ingredient, :manufacturer, feature_values: :feature_type]
      )
    )
    |> Enum.flat_map(fn p ->
      case Enum.find(
             p.feature_values,
             &(&1.feature_type && &1.feature_type.key == "extract_fgdb")
           ) do
        %{value: %Decimal{} = v} ->
          [
            %{
              product_id: p.id,
              name: RockcutApi.Ingredients.Products.display_name(p) || p.ingredient.name,
              extract_pct: Decimal.to_float(v),
              unit: p.unit
            }
          ]

        _ ->
          []
      end
    end)
  end

  ## The bittering default (decision 20)

  # After a hop lot change on brew day (a checked hop drawn at another alpha
  # than the recipe expects): the recipe's bittering weight at those lots'
  # alpha that hits the brand's IBU.
  # D66 local QA gap 8: a brew-day hop drawn at another alpha than the
  # recipe's expected lot (a spill, the brewer's own lots, or the lot picked
  # with Change…) asks about the recipe's bittering default. The comparison
  # is with the version's expected lots (`CalcInput.build/1` of the
  # version), not the turn's: a lot picked with Change… is the turn's
  # expected lot, so comparing with the turn's never asked.
  # D72 7094: not asked again once the turn answered it for that line.
  defp bittering_default(version_id, lines, lots, turn) do
    case offered_bittering(version_id, lines, lots) do
      %{line_id: line_id} = offer ->
        unless BitteringAnswers.answered?(turn.id, line_id), do: offer

      other ->
        other
    end
  end

  defp offered_bittering(version_id, lines, lots) do
    case changed_hops(version_id, lines, lots) do
      nil ->
        nil

      {version, vinput, changed} ->
        alphas = Map.new(changed, fn {id, {alpha, _lot}} -> {id, alpha} end)
        if map_size(alphas) > 0, do: bittering_offer(version, vinput, alphas)
    end
  end

  # The recipe's own hop lines checked at another alpha than the recipe
  # expects: `{version, vinput, %{recipe line id => {alpha, lot id}}}` (the
  # lot: the one the check drew most from), or nil when no hop is checked.
  defp changed_hops(version_id, lines, lots) do
    checked =
      for l <- lines, l.section == "hop_brew_day", l.check, l.source_line_id, do: l

    if checked != [] do
      version = Recipes.get_version(version_id)
      vinput = CalcInput.build(version)
      expected = Map.new(vinput.lines, &{&1.id, opt(&1[:alpha_pct])})
      # D72 Stop 6a gap 10: the suggestion is a change to the recipe, so only
      # the recipe's own hops count. A line swapped to another hop (or form)
      # for this turn only (7092) isn't the recipe line's hop at another lot.
      hops = Map.new(vinput.version.lines, &{&1.id, {&1.ingredient_id, &1.form}})

      # D72 Stop 6c gap 24: the weight is sized at the alpha of the lot the
      # draft will carry (the one drawn most), not the split's blend, so the
      # draft reads on target with that lot.
      changed =
        for l <- checked,
            hops[l.source_line_id] == {l.ingredient_id, l.form},
            main = main_lot(l.check),
            alpha = lot_alpha(main, lots) || check_alpha(l.check, lots),
            e = expected[l.source_line_id],
            abs(alpha - e) > 0.05,
            into: %{},
            do: {l.source_line_id, {alpha, main}}

      {version, vinput, changed}
    end
  end

  defp main_lot(check) do
    check.movements
    |> Enum.filter(& &1.lot_id)
    |> Enum.group_by(& &1.lot_id, &num(Decimal.negate(&1.quantity)))
    |> Enum.max_by(fn {_id, qs} -> Enum.sum(qs) end, fn -> {nil, []} end)
    |> elem(0)
  end

  @doc """
  D72 Stop 6b gap 18: the lots the bittering suggestion was sized for, for
  the draft a Yes makes: each recipe hop line (of `version_id`) the turn
  checked at another alpha, with the lot its check drew most from.
  """
  def bittering_lots(version_id, lines) do
    case changed_hops(version_id, lines, drawn_lots(lines)) do
      nil -> %{}
      {_v, _vi, changed} -> for {id, {_a, lot}} <- changed, lot, into: %{}, do: {id, lot}
    end
  end

  defp bittering_offer(version, vinput, changed) do
    vinput = %{
      vinput
      | lines:
          Enum.map(vinput.lines, fn vl ->
            case changed[vl.id] do
              nil -> vl
              a -> Map.put(vl, :alpha_pct, a)
            end
          end)
    }

    case Calc.calculate(vinput).bittering do
      %{status: status, suggested_lb: lb, current_lb: current, line_id: line_id}
      when status in ["suggest", "still_over"] and is_number(lb) and is_number(current) ->
        if abs(lb - current) >= 0.05,
          do: %{
            version_id: version.id,
            version_label: Version.display_label(version),
            recipe: version.recipe && version.recipe.name,
            line_id: line_id,
            current_lb: current,
            suggested_lb: Float.round(lb * 20) / 20
          }

      _ ->
        nil
    end
  end

  defp lot_alpha(nil, _lots), do: nil

  defp lot_alpha(lot_id, lots) do
    case lots[lot_id] do
      nil -> nil
      lot -> feature(lot, "alpha_acid_pct")
    end
  end

  defp check_alpha(check, lots) do
    parts =
      for m <- check.movements, lot = lots[m.lot_id], do: {lot, num(Decimal.negate(m.quantity))}

    weighted(parts, "alpha_acid_pct")
  end

  ## JSON

  defp ledger_json(l) do
    point = fn p ->
      %{
        volume: p.volume,
        plato: p.plato,
        sg: Calc.sg(p.plato),
        measured: Enum.map(p.measured, &to_string/1)
      }
    end

    %{
      preboil: point.(l.preboil),
      end_of_boil: point.(l.end_of_boil),
      knockout: point.(l.knockout),
      knockout_extract: l.knockout.extract,
      og: l.og,
      fg: l.fg,
      abv: l.abv,
      fermenter_volume: l.fermenter_volume
    }
  end

  ## Helpers

  defp max_volume(planned, nil), do: planned
  defp max_volume(planned, measured), do: max(planned, measured)

  defp value(nil), do: nil
  defp value(%BrewTurnReading{value: nil}), do: nil
  defp value(%BrewTurnReading{value: v}), do: Decimal.to_float(v)

  defp sum(list, fun), do: Enum.reduce(list, 0.0, &((fun.(&1) || 0.0) + &2))

  defp opt(nil), do: nil
  defp opt(v), do: num(v)

  defp num(%Decimal{} = d), do: Decimal.to_float(d)
  defp num(n) when is_integer(n), do: n * 1.0
  defp num(n) when is_float(n), do: n
  defp num(nil), do: 0.0
end
