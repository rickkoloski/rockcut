defmodule RockcutApi.Fermentation.Screen do
  @moduledoc """
  D69 Stop 2 (spec §4, §5, L1, L2, L13): the **Fermentation screen** of a
  batch in one read (`GET /api/production/batches/:id/fermentation`).

    * `batch`: number, label, brand, recipe, tank (the one the beer is in
      now), status, first brew day, packaged; a split part names its parent
      and a parent its parts (each part has its own screen, L13).
    * `available` (Brew day checked off: fermenting or later, L1) and
      `read_only` (packaged).
    * `day` (Day N from the first brew day, L2; day 0 is brew day), the
      Gantt's `phase` (`TankStatus.phase_on/3`, decision 29), `set_temp`
      (the latest Set temp done, else Brew day's), `next` (the next Gantt
      step not done after today).
    * `steps`: the batch's Gantt steps after brew day, but plug dumps and
      harvests (they're the Yeast stage's, decision 25) and phase markers,
      each with its day and `state` (`done`, `due`, `overdue`, `later`).
    * `lines`: the summed dry hop and fermenter lines (`Fermentation.Checks`
      over the brewed turns, decision 7), each with its effective day, its
      group (`dry_hop`, `fermentables`, `spices`, `process_aid`), its step
      (`attached` false: "Not on the Gantt", L5), per-turn amounts, the draw
      it would make as planned, its check, and `state`.
    * `removed_lines` (D73 §6): the lines taken off the batch or this part,
      each with its amount, day, step, who, and when (`Lines.removed/1`).
    * `lots`: each line item's lots for the lot picker.
    * `targets`: Brand target, Recipe expected and This batch (OG, eOG and
      volume from `Fermentation.Og`'s ledger, Stop 5; FG and ABV from Set FG
      or the latest reading, Stop 3), and `og_ledger` (`Og.json/1`).
    * `log` (notes and the batch's fermentation events, newest first),
      `knockouts` (each turn's knockout, the Readings stage's summary until
      Stop 3) and `pitches` (the brew-day pitches, the Yeast stage's).
    * `add_types`: the step types + Add to the Gantt adds (`dry_hop`: Dry
      hop, `other`: Addition).
  """
  import Ecto.Query

  alias RockcutApi.{Repo, Tasks}
  alias RockcutApi.Brewing.{Batch, IngredientLot}
  alias RockcutApi.Fermentation.{Abv, Checks, Lines, Links, Og, Readings, Yeast}
  alias RockcutApi.Ingredients.{Inventory, Products}
  alias RockcutApi.Production.{BatchCopy, BatchLog, BatchPage, BatchRecipe, BatchVessel, Batches}

  alias RockcutApi.Production.{
    Draw,
    Step,
    StepLink,
    Steps,
    StepType,
    Tank,
    TankStatus,
    TurnPitches
  }

  alias RockcutApi.Recipes.{Calc, CalcInput}

  @fermenting ~w(fermenting conditioning)
  @packaged ~w(completed dumped)
  @yeast_stage ~w(plug_dump yeast_harvest)

  @doc """
  The screen's payload for `batch` on `today` (Colorado). `opts`: `page`
  (the root's `BatchPage`, when the caller has it: the batch page, Stop 6)
  `lots: false` (no lot picker lists), and `viewer` (the `abv` block's `can`).
  """
  def build(%Batch{} = batch, today \\ Tasks.today(), opts \\ []) do
    batch = Repo.preload(batch, [:brand, :split_parent], force: true)
    root = Lines.root(batch)
    pnums = Batches.p_numbers()
    brew_on = Links.first_brew_on(batch)
    status = Checks.status(batch)
    available = status in @fermenting or status in @packaged
    steps = steps(batch)
    own = Enum.filter(steps, &(&1.batch_id == batch.id))
    links = step_links(steps)

    base = %{
      batch: batch_json(batch, root, pnums, brew_on, own),
      available: available,
      read_only: batch.status in @packaged,
      today: today,
      day: brew_on && Date.diff(today, brew_on),
      add_types: add_types()
    }

    if available and brew_on do
      Map.merge(base, details(batch, root, today, brew_on, steps, own, links, opts))
    else
      base
    end
  end

  defp details(batch, root, today, brew_on, steps, own, links, opts) do
    phase_id = TankStatus.phase_on(steps, links, today)
    phases = Map.new(Repo.all(RockcutApi.Production.Phase), &{&1.id, &1.name})
    lines = Checks.lines(batch)
    lines = if Checks.status(batch) in @fermenting, do: planned(batch, lines), else: lines
    # QA fix 3 (GAP 24): a split parent shows what it checked before the split, read-only.
    lines = lines ++ Checks.parent_checked(batch)
    ferm_links = Map.get(Links.by_batch([batch.id]), batch.id, %{})
    stage_steps = Enum.filter(own, &stage_step?(&1, brew_on))
    page = Keyword.get(opts, :page) || BatchPage.build(root)
    ledger = Og.ledger(batch, page)
    readings = readings_json(batch, ledger, brew_on)
    targets = batch |> targets(root, page, ledger) |> with_fg(batch, readings)
    crash_id = RockcutApi.Production.default_crash_phase_id()

    %{
      phase: phase_id && %{id: phase_id, name: phases[phase_id]},
      set_temp: set_temp(steps),
      next: next_step(stage_steps, today, brew_on, phases),
      steps:
        Enum.map(
          stage_steps,
          &(step_json(&1, today, brew_on, phases)
            |> Map.merge(%{
              starts_crash: crash_id != nil and &1.phase_id == crash_id,
              result: &1.result
            }))
        ),
      lines:
        lines
        |> Enum.map(&line_json(&1, ferm_links, brew_on, today))
        |> with_no_extract(ledger)
        |> with_before_split(batch),
      # D73 (§6): the lines taken off the batch (or this part), each with Undo.
      removed_lines: Enum.map(Lines.removed(batch), &removed_json(&1, ferm_links, brew_on)),
      lots: if(Keyword.get(opts, :lots, true), do: lots_json(lines), else: %{}),
      targets: targets,
      # D69 Stop 3 (§6): readings with ABV and attenuation, the FG, the expected FG.
      readings: readings,
      eog: Og.eog_at(ledger, DateTime.utc_now()),
      # D69 Stop 5 (§7): the OG / eOG ledger (the Targets OG note; the batch page's in Stop 6).
      og_ledger: Og.json(ledger),
      fg: fg_json(batch, readings, ledger),
      # D73 §5: the actual and listed ABV (`fg.abv` stays the calculated one).
      abv: Abv.json(batch, Keyword.get(opts, :viewer)),
      expected_fg: targets.recipe && targets.recipe.fg,
      knockouts: knockouts(page, ledger),
      pitches: Enum.map(TurnPitches.for_batch(root.id), &pitch_json/1),
      # D69 Stop 4 (§8): the Yeast stage.
      yeast: Yeast.section(batch, root, own, brew_on, today),
      log: log(batch, own, brew_on, ledger),
      ledger: ledger
    }
  end

  ## The Log (spec §4.3; lead decisions 2_1 #2; Stop 6, L19)

  @doc """
  The Log stage, newest first: the batch's notes and fermentation events
  (`BatchLog.timeline/1`), merged with its Gantt steps checked off in the
  fermentation period (read from the steps: who, device, when; Brew day and
  the steps before it left out), as `step_checked` entries in
  `TurnSentences`' words, and (Stop 6) the eOG's changes from the ledger
  (`eog_changed`, `turn_joined`). A Gravity check or FG check whose reading
  or result is a batch event already isn't said twice.

  The batch page's Log is `entries/4` with the turns' events too, oldest
  first: the same sentences (L19).
  """
  def log(%Batch{} = batch, own, brew_on, ledger \\ nil) do
    batch
    |> entries(own, brew_on, ledger, BatchLog.timeline(batch.id))
    |> Enum.filter(&(&1.source != "turn"))
    |> Enum.sort_by(&{DateTime.to_unix(&1.at), Map.get(&1, :order, 0), &1.id}, :desc)
    |> Enum.map(&Map.delete(&1, :order))
  end

  @doc """
  The batch page's Log (L19), oldest first: `BatchLog.timeline/1` (notes,
  the turns' events, the batch's events) with the Fermentation screen's
  step check-offs and eOG changes, every one in `TurnSentences`' words.
  """
  def batch_log(%Batch{} = batch) do
    own =
      Repo.all(
        from(s in Step,
          where: s.batch_id == ^batch.id,
          preload: [:step_type, :phase, :done_by, :done_on_device]
        )
      )

    brew_on = Links.first_brew_on(batch)
    ledger = if brew_on, do: Og.ledger(batch)

    batch
    |> entries(own, brew_on, ledger, BatchLog.timeline(batch.id))
    |> Enum.sort_by(&{DateTime.to_unix(&1.at), Map.get(&1, :order, 0), &1.id})
    |> Enum.map(&Map.delete(&1, :order))
  end

  defp entries(%Batch{} = batch, own, brew_on, ledger, timeline) do
    said =
      for e <- timeline,
          e.kind in ["ferm_reading_added", "fg_check"],
          id = e.payload["step_id"] || e.payload[:step_id],
          into: MapSet.new(),
          do: id

    harvests = harvest_entries(own)

    steps =
      for s <- own,
          s.done_on,
          not Step.marker?(s),
          Steps.behavior(s) != "brew",
          not s.pre_brew,
          brew_on != nil,
          Date.compare(s.done_on, brew_on) != :lt,
          not MapSet.member?(said, s.id),
          do: step_entry(s, harvests)

    timeline ++ steps ++ eog_entries(ledger, tank_label(batch, own)) ++ no_extract_entries(ledger)
  end

  # DEV fix 3 (gap 1): each checked fermentable with no extract set: "eOG
  # unchanged · Dextrose day 3: no extract set". Not stored: it follows the
  # ledger (setting the extract takes it away and the eOG line comes).
  defp no_extract_entries(nil), do: []

  defp no_extract_entries(ledger) do
    for a <- Map.get(ledger, :no_extract, []), a.at != nil do
      ledger_entry("eog_no_extract", %{at: a.at}, a.check_id, %{
        name: a.name,
        day: a.day,
        kind: a.kind,
        product_id: a.product_id
      })
    end
  end

  defp tank_label(batch, own) do
    case tank(batch.id, own) do
      nil -> nil
      t -> t.abbreviation || t.name
    end
  end

  # The ledger's changes after the first knockout: each checked fermentable
  # that moved the eOG ("eOG 15.2 → 15.6 °P"), each turn into a tank
  # already holding beer. Not stored: they follow the ledger (an un-checked
  # addition takes its line away; its own un-check event stays).
  defp eog_entries(nil, _tank), do: []

  defp eog_entries(ledger, tank) do
    ledger.timeline
    |> one_per_group()
    |> Enum.reduce({nil, [], []}, fn e, {prev, turns, acc} ->
      # authz-boundary: data invariant
      turns = if e.cause.kind == "turn", do: turns ++ [e.cause.turn], else: turns

      entry =
        cond do
          prev == nil or e.at == nil ->
            nil

          # authz-boundary: data invariant
          e.cause.kind == "addition" and is_number(prev.eog) and is_number(e.eog) and
              Float.round(prev.eog, 1) != Float.round(e.eog, 1) ->
            ledger_entry("eog_changed", e, e.cause.check_id, %{
              old: prev.eog,
              new: e.eog,
              name: e.cause.name,
              day: e.cause.day,
              names: Map.get(e.cause, :names)
            })

          # authz-boundary: data invariant
          e.cause.kind == "turn" ->
            ledger_entry("turn_joined", e, e.cause.turn, %{
              turn: e.cause.turn,
              tank: tank,
              turns: Enum.sort(turns),
              old_og: prev.og,
              new_og: e.og,
              old_eog: prev.eog,
              new_eog: e.eog,
              old_volume: prev.volume,
              new_volume: e.volume
            })

          true ->
            nil
        end

      {e, turns, if(entry, do: [entry | acc], else: acc)}
    end)
    |> elem(2)
    |> Enum.reverse()
  end

  # QA fix 2: the fermentables one group Check added (one `group_key`, one
  # after another in the timeline) are one change: the last one's values,
  # caused by all of them (`names`: each one's name and day).
  defp one_per_group(timeline) do
    timeline
    |> Enum.chunk_while(
      [],
      fn e, chunk ->
        case chunk do
          # authz-boundary: data invariant
          [last | _] when last.cause.kind == "addition" and e.cause.kind == "addition" ->
            same = last.cause[:group_key] && last.cause[:group_key] == e.cause[:group_key]
            if same, do: {:cont, [e | chunk]}, else: {:cont, Enum.reverse(chunk), [e]}

          [] ->
            {:cont, [e]}

          _ ->
            {:cont, Enum.reverse(chunk), [e]}
        end
      end,
      fn
        [] -> {:cont, []}
        chunk -> {:cont, Enum.reverse(chunk), []}
      end
    )
    |> Enum.map(fn
      [one] ->
        one

      [first | _] = group ->
        last = List.last(group)
        names = Enum.map(group, &%{name: &1.cause.name, day: &1.cause.day})
        %{last | cause: Map.merge(first.cause, %{names: names})}
    end)
  end

  defp ledger_entry(kind, e, id, payload) do
    %{
      source: "ledger",
      id: id,
      order: 4,
      at: e.at,
      turn: nil,
      kind: kind,
      payload: payload,
      text: RockcutApi.Production.TurnSentences.text(kind, payload),
      text_sg: RockcutApi.Production.TurnSentences.text(kind, payload, :sg),
      gravity: nil,
      temperature: nil,
      ph: nil,
      by: nil,
      device: nil
    }
    |> BatchLog.with_clock()
  end

  # D69 Stop 4 (§8): a Yeast harvest step's D64 entry, for its Log sentence.
  defp harvest_entries(own) do
    ids = for s <- own, s.done_on, Steps.behavior(s) == "yeast_harvest", do: s.id

    if ids == [] do
      %{}
    else
      entries =
        Repo.all(
          from(e in RockcutApi.Yeast.Entry,
            where: e.production_step_id in ^ids and e.kind in ["harvested"],
            preload: [harvest: :brink]
          )
        )

      codes =
        entries
        |> Enum.flat_map(&(&1.product_ids || []))
        |> Enum.uniq()
        |> then(
          &Repo.all(
            from(p in RockcutApi.Ingredients.Product,
              where: p.id in ^&1,
              preload: [ingredient: :category]
            )
          )
        )
        |> Map.new(&{&1.id, &1.name || Products.short_name(&1)})

      Map.new(entries, fn e ->
        {e.production_step_id,
         %{
           brink: e.harvest && e.harvest.brink && e.harvest.brink.name,
           lb: fmt(e.quantity_lb),
           strains: Enum.map(e.product_ids || [], &codes[&1]),
           generation: e.generation
         }}
      end)
    end
  end

  # A step's Log entry: "Checked off Plug dump"; D69 Stop 4, a Yeast harvest
  # says what it harvested ("Yeast harvest: 38 lb US-05 gen 4 into YB3"), once.
  defp step_entry(%Step{} = s, harvests) do
    at =
      s.completed_at ||
        s.done_on
        |> DateTime.new!(~T[12:00:00], RockcutApi.Scheduling.Recurrence.zone())
        |> DateTime.shift_zone!("Etc/UTC")

    {kind, payload} =
      if Steps.behavior(s) == "yeast_harvest",
        do:
          {"yeast_harvest",
           Map.merge(
             %{step: Steps.name(s), step_id: s.id, outcome: s.yeast_outcome, note: s.yeast_note},
             Map.get(harvests, s.id, %{})
           )},
        else: {"step_checked", %{step: Steps.name(s), step_id: s.id, result: s.result}}

    %{
      source: "step",
      id: s.id,
      order: 3,
      at: at,
      turn: nil,
      kind: kind,
      payload: payload,
      text: RockcutApi.Production.TurnSentences.text(kind, payload),
      text_sg: nil,
      gravity: nil,
      temperature: nil,
      ph: nil,
      by: s.done_by && %{id: s.done_by.id, name: s.done_by.name},
      device: s.done_on_device && s.done_on_device.name
    }
    |> BatchLog.with_clock()
  end

  ## The batch

  defp batch_json(batch, root, pnums, brew_on, own) do
    parts =
      if is_nil(batch.split_parent_id),
        do:
          Repo.all(
            from(b in Batch,
              where: b.split_parent_id == ^batch.id,
              order_by: b.part_number,
              preload: [:brand, :split_parent]
            )
          ),
        else: []

    %{
      id: batch.id,
      number: Batches.number_label(batch, pnums),
      label: Batches.label(batch, pnums),
      brand: batch.brand && batch.brand.name,
      recipe: recipe_label(root),
      status: batch.status,
      packaged: batch.status in @packaged,
      brewed_on: brew_on,
      tank: tank(batch.id, own),
      lock_version: batch.lock_version,
      part:
        batch.split_parent_id &&
          %{
            parent_id: batch.split_parent_id,
            parent_label: Batches.label(batch.split_parent, pnums),
            share: share(batch, root)
          },
      parts: Enum.map(parts, &%{id: &1.id, label: Batches.label(&1, pnums), status: &1.status})
    }
  end

  defp recipe_label(%Batch{recipe_version_id: nil}), do: nil

  defp recipe_label(root) do
    case Repo.get(RockcutApi.Recipes.Version, root.recipe_version_id) do
      nil -> nil
      v -> BatchRecipe.label(v)
    end
  end

  defp share(batch, root) do
    case BatchRecipe.share(batch.volume_bbl, root.volume_bbl) do
      nil -> nil
      s -> s |> Decimal.round(4) |> fmt()
    end
  end

  # The tank the beer is in now: the highest vessel a done step is in (a
  # Transfer/Filter starts the next one), else the first.
  defp tank(batch_id, own) do
    index =
      own
      |> Enum.filter(&(&1.done_on && Steps.behavior(&1) != "cip"))
      |> Enum.map(& &1.vessel_index)
      |> Enum.max(fn -> 0 end)

    Repo.one(
      from(v in BatchVessel,
        join: t in Tank,
        on: t.id == v.tank_id,
        where: v.batch_id == ^batch_id and v.vessel_index <= ^index,
        order_by: [desc: v.vessel_index],
        limit: 1,
        select: %{id: t.id, name: t.name, abbreviation: t.abbreviation}
      )
    )
  end

  ## Steps

  @doc "The Gantt's phase on `today` for `batch` (`TankStatus.phase_on/3`; a part's with its parent's steps), or nil."
  def phase_id(%Batch{} = batch, today) do
    steps = steps(batch)
    TankStatus.phase_on(steps, step_links(steps), today)
  end

  # The batch's steps (a part's with its parent's, for the phase before the split).
  defp steps(%Batch{} = batch) do
    ids = Enum.reject([batch.id, batch.split_parent_id], &is_nil/1)

    Repo.all(
      from(s in Step,
        where: s.batch_id in ^ids,
        order_by: [s.due_on, s.position, s.id],
        preload: [:step_type, :phase, :done_by, :done_on_device]
      )
    )
  end

  defp step_links(steps) do
    ids = Enum.map(steps, & &1.id)

    Repo.all(
      from(l in StepLink,
        where: l.from_step_id in ^ids or l.to_step_id in ^ids,
        select: %{from_step_id: l.from_step_id, to_step_id: l.to_step_id}
      )
    )
  end

  # A day stage's steps: from brew day on (a step done early on brew day stays), typed (or a custom step), not Brew
  # day, and not the Yeast stage's plug dumps and harvests.
  defp stage_step?(%Step{} = s, brew_on) do
    behavior = Steps.behavior(s)

    not Step.marker?(s) and behavior != "brew" and behavior not in @yeast_stage and
      Date.compare(s.due_on, brew_on) != :lt
  end

  defp set_temp(steps) do
    case steps
         |> Enum.filter(&((Steps.behavior(&1) == "set_temp" and &1.done_on) && &1.temperature))
         |> Enum.max_by(&{Date.to_gregorian_days(&1.done_on), &1.id}, fn -> nil end) do
      nil ->
        brew = Enum.find(steps, &(Steps.behavior(&1) == "brew" and &1.temperature))
        brew && brew.temperature

      s ->
        s.temperature
    end
  end

  defp next_step(stage_steps, today, brew_on, phases) do
    stage_steps
    |> Enum.filter(&(is_nil(&1.done_on) and Date.compare(&1.due_on, today) == :gt))
    |> Enum.min_by(&{Date.to_gregorian_days(&1.due_on), &1.position, &1.id}, fn -> nil end)
    |> case do
      nil -> nil
      s -> step_json(s, today, brew_on, phases)
    end
  end

  defp step_json(%Step{} = s, today, brew_on, phases) do
    %{
      id: s.id,
      name: Steps.name(s),
      type: s.step_type && s.step_type.name,
      full_name: s.step_type && s.step_type.full_name,
      behavior: Steps.behavior(s),
      phase: s.phase_id && phases[s.phase_id],
      temperature: s.temperature,
      due_on: s.due_on,
      done_on: s.done_on,
      day: Date.diff(s.due_on, brew_on),
      in_days: Date.diff(s.due_on, today),
      state: state(s.done_on != nil, s.due_on, today),
      done_by: s.done_by && %{id: s.done_by.id, name: s.done_by.name},
      done_device: s.done_on_device && s.done_on_device.name,
      batch_id: s.batch_id
    }
  end

  defp state(true, _on, _today), do: "done"
  defp state(false, nil, _today), do: "later"

  defp state(false, on, today) do
    case Date.compare(on, today) do
      :lt -> "overdue"
      :eq -> "due"
      :gt -> "later"
    end
  end

  ## Lines

  # QA fix 1 (GAP 9): the open lines' draws as planned, the board's numbers.
  defp planned(batch, lines) do
    {open, _} = Enum.split_with(lines, &is_nil(&1.check))
    by_key = Map.new(Checks.with_planned_draws(batch, open), &{&1.key, &1})
    Enum.map(lines, &Map.get(by_key, &1.key, &1))
  end

  @doc "A line's group on its day (spec §5.2, decision 6)."
  def group(%{kind: "dry_hop"}), do: "dry_hop"
  def group(%{section: "process_aid"}), do: "process_aid"
  def group(%{section: "spice"}), do: "spices"
  def group(_line), do: "fermentables"

  defp line_json(l, links, brew_on, today) do
    on = Links.effective_on(links, brew_on, l.recipe_day, l.kind)

    %{
      key: l.key,
      recipe_day: l.recipe_day,
      day: Links.effective_day(links, brew_on, l.recipe_day, l.kind),
      on: on,
      kind: l.kind,
      group: group(l),
      section: l.section,
      use: l.use,
      name: l.name,
      form: l.form,
      item: item_key(l.item),
      amount: fmt(l.amount),
      unit: l.unit,
      per_turn: Enum.map(l.per_turn, &%{turn: &1.turn, amount: fmt(&1.amount)}),
      step_id: l.step_id,
      attached: l.step_id != nil,
      preferred_lot_id: l.preferred_lot_id,
      state: state(l.check != nil, on, today),
      short: fmt(Map.get(l, :short)),
      draws:
        Enum.map(
          Map.get(l, :draws, []),
          &%{
            lot_id: &1.lot_id,
            lot_number: &1.lot_number,
            location: &1.location,
            ready: &1.ready,
            amount: fmt(&1.amount)
          }
        ),
      check: l.check && check_json(l.check),
      # D69 Stop 3 (decision 43): its + Add addition part (the batch's total), and whether it's only that.
      added: Map.get(l, :added) && %{id: l.added.id, amount: fmt(l.added.amount)},
      recipe: l.refs != [],
      read_only: Map.get(l, :read_only, false)
    }
  end

  defp removed_json(%{removed: row} = l, links, brew_on) do
    at = DateTime.shift_zone!(row.removed_at, RockcutApi.Scheduling.Recurrence.zone())

    %{
      key: l.key,
      recipe_day: l.recipe_day,
      day: Links.effective_day(links, brew_on, l.recipe_day, l.kind),
      on: Links.effective_on(links, brew_on, l.recipe_day, l.kind),
      kind: l.kind,
      group: group(l),
      name: l.name,
      amount: fmt(l.amount),
      unit: l.unit,
      step_id: l.step_id,
      date: DateTime.to_date(at),
      time: Calendar.strftime(at, "%H:%M"),
      by: row.removed_by && %{id: row.removed_by.id, name: row.removed_by.name},
      device: row.device && row.device.name
    }
  end

  # DEV fix 3 (gap 1): a fermentable whose product has no extract (fruit: no
  # Brix) set: "No extract set, so eOG is unchanged", with its product. A
  # checked line by what it drew (the ledger's); an open one by its product.
  defp with_no_extract(lines, ledger) do
    checked = Map.new(Map.get(ledger, :no_extract, []), &{&1.check_id, &1.kind})

    open_ids =
      for l <- lines,
          l.group == "fermentables",
          is_nil(l.check),
          "product:" <> id <- [l.item || ""],
          uniq: true,
          do: String.to_integer(id)

    open_unknown = open_unknown(open_ids)

    Enum.map(lines, fn l ->
      product_id =
        case l.item do
          "product:" <> id -> String.to_integer(id)
          _ -> nil
        end

      kind =
        cond do
          l.group != "fermentables" or product_id == nil -> nil
          l.check -> checked[l.check.id]
          true -> open_unknown[product_id]
        end

      Map.put(l, :no_extract, if(kind, do: %{product_id: product_id, kind: kind}))
    end)
  end

  defp open_unknown([]), do: %{}

  defp open_unknown(ids) do
    Repo.all(
      from(p in RockcutApi.Ingredients.Product,
        where: p.id in ^ids,
        preload: [feature_values: :feature_type]
      )
    )
    |> Enum.filter(&(RockcutApi.Ingredients.Catalog.product_key(&1.id) in ~w(sugars fruits)))
    |> Enum.flat_map(fn p ->
      specs = CalcInput.sugar_specs(p, nil)
      if no_extract?(specs), do: [{p.id, specs.kind}], else: []
    end)
    |> Map.new()
  end

  # Fruit counts by its Brix, a sugar by its extract (as `Og`).
  defp no_extract?(%{kind: "fruit", brix: brix}), do: is_nil(brix)
  defp no_extract?(%{extract_pct: pct}), do: is_nil(pct)

  @doc "DEV fix 3 (gap 1): the ledger's fermentables with no extract set, as the API sends them."
  def no_extract_json(ledger) do
    for a <- Map.get(ledger, :no_extract, []) do
      %{
        check_id: a.check_id,
        product_id: a.product_id,
        kind: a.kind,
        name: a.name,
        day: a.day,
        amount: a.amount,
        unit: a.unit
      }
    end
  end

  # QA fix 4 (item 2): a split part's line not on its Gantt whose day comes
  # before its parent's Split: the step for that day stayed on the parent
  # (D48 moves only steps due on or after the split day), and the part
  # can't have a step before the split, so + Add to the Gantt would be
  # refused. `before_split`: the Split's day and the parent's step that the
  # line was on (nil when none), `%{split_on, parent_label, parent_step,
  # parent_step_done}`.
  defp with_before_split(lines, %Batch{split_parent_id: nil}), do: lines

  defp with_before_split(lines, %Batch{split_parent_id: parent_id} = batch) do
    split_on =
      Repo.one(
        from(s in Step,
          join: t in StepType,
          on: t.id == s.step_type_id,
          where: s.batch_id == ^parent_id and t.behavior == "split",
          order_by: [desc: s.due_on],
          limit: 1,
          select: s.due_on
        )
      )

    parent_links = Map.get(Links.by_batch([parent_id]), parent_id, %{})
    parent_label = split_on && Batches.label(batch.split_parent, Batches.p_numbers())

    Enum.map(lines, fn l ->
      if split_on && is_nil(l.step_id) && l.on && Date.compare(l.on, split_on) == :lt do
        step = parent_links[{l.recipe_day, l.kind}]

        Map.put(l, :before_split, %{
          split_on: split_on,
          parent_label: parent_label,
          parent_step: step && step.name,
          parent_step_done: step != nil and step.done_on != nil
        })
      else
        l
      end
    end)
  end

  ## Readings and FG (spec §6; Stop 3)

  @doc "A batch's readings as the screen shows them (oldest first)."
  def readings_json(%Batch{} = batch, ledger, brew_on) do
    for r <- Readings.list(batch.id) do
      eog = Og.eog_at(ledger, r.at)
      g = r.gravity_plato && Decimal.to_float(r.gravity_plato)
      local = DateTime.shift_zone!(r.at, RockcutApi.Scheduling.Recurrence.zone())
      step = r.production_step

      %{
        id: r.id,
        at: r.at,
        date: DateTime.to_date(local),
        time: Calendar.strftime(local, "%H:%M"),
        day: brew_on && Date.diff(DateTime.to_date(local), brew_on),
        gravity_plato: fmt(r.gravity_plato),
        typed_unit: r.typed_unit,
        typed_text: r.typed_text,
        temp_f: fmt(r.temp_f),
        ph: fmt(r.ph),
        note: r.note,
        eog: eog,
        abv: Og.abv(eog, g),
        attenuation: Og.attenuation(eog, g),
        step:
          step &&
            %{
              id: step.id,
              name: Steps.name(step),
              behavior: Steps.behavior(step),
              result: step.result
            },
        by: r.by && %{id: r.by.id, name: r.by.name},
        device: r.device && r.device.name,
        lock_version: r.lock_version
      }
    end
  end

  @doc """
  The batch's FG (nil: not set) with who, when and its history (newest
  first). With the batch's readings and ledger, `abv_now` (lead decisions
  5_2 #2; L12 as amended in QA fix 1): the ABV the FG gives on the eOG in
  force now when that differs from the stored one, else nil; the stored ABV
  changes only when FG is set again.
  """
  def fg_json(batch, readings \\ nil, ledger \\ nil)

  def fg_json(%Batch{fg_plato: nil}, _readings, _ledger), do: nil

  def fg_json(%Batch{} = batch, readings, ledger) do
    batch = Repo.preload(batch, [:fg_set_by, :fg_device], force: true)

    local =
      batch.fg_set_at &&
        DateTime.shift_zone!(batch.fg_set_at, RockcutApi.Scheduling.Recurrence.zone())

    %{
      plato: fmt(batch.fg_plato),
      typed_unit: batch.fg_typed_unit,
      typed_text: batch.fg_typed_text,
      abv: fmt(batch.fg_abv),
      reading_id: batch.fg_reading_id,
      note: batch.fg_note,
      set_at: batch.fg_set_at,
      date: local && DateTime.to_date(local),
      time: local && Calendar.strftime(local, "%H:%M"),
      by: batch.fg_set_by && %{id: batch.fg_set_by.id, name: batch.fg_set_by.name},
      device: batch.fg_device && batch.fg_device.name,
      abv_now: abv_now(batch, readings, ledger),
      history:
        batch.id
        |> BatchLog.timeline()
        |> Enum.filter(&(&1.source == "batch" and &1.kind in ["fg_set", "fg_changed"]))
        |> Enum.reverse()
    }
  end

  # L12 as amended (QA fix 1, GAP 6): on the eOG in force now, as Set FG
  # stores it, from a reading or typed.
  defp abv_now(%Batch{} = batch, readings, ledger) when is_list(readings) and is_map(ledger) do
    now = Og.abv(Og.eog_at(ledger, nil), Decimal.to_float(batch.fg_plato))

    stored = batch.fg_abv && Decimal.to_float(batch.fg_abv)
    if is_number(now) and now != stored, do: now
  end

  defp abv_now(_batch, _readings, _ledger), do: nil

  @doc "A fermentation check as the screen shows it (the turn screen's check shape)."
  def check_json(c) do
    added =
      c.added_at && DateTime.shift_zone!(c.added_at, RockcutApi.Scheduling.Recurrence.zone())

    %{
      id: c.id,
      amount: fmt(c.amount),
      unit: c.unit,
      source_needed: fmt(c.source_needed),
      salt_timing: nil,
      added_at: c.added_at,
      added_time: added && Calendar.strftime(added, "%H:%M"),
      added_on: added && DateTime.to_date(added),
      checked_at: c.checked_at,
      time: added && Calendar.strftime(added, "%H:%M"),
      by: c.checked_by && %{id: c.checked_by.id, name: c.checked_by.name},
      device: c.device && c.device.name,
      lock_version: c.lock_version,
      group_key: c.group_key,
      lots:
        Enum.map(c.movements, fn m ->
          %{
            movement_id: m.id,
            lot_id: m.lot_id,
            lot_number: Draw.lot_label(m.lot),
            location_id: m.location_id,
            amount: m |> Draw.drawn(c.unit) |> Decimal.round(4) |> fmt()
          }
        end)
    }
  end

  defp lots_json(lines) do
    items = lines |> Enum.map(& &1.item) |> Enum.reject(&is_nil/1) |> Enum.uniq()
    by_item = Map.new(items, &{&1, Draw.item_lots(&1)})
    ids = by_item |> Map.values() |> List.flatten() |> Enum.map(& &1.id) |> Enum.uniq()

    loaded =
      Repo.all(
        from(l in IngredientLot,
          where: l.id in ^ids,
          preload: [product: [:ingredient, :manufacturer], feature_values: :feature_type]
        )
      )
      |> Inventory.put_on_hand()
      |> Map.new(&{&1.id, &1})

    Map.new(by_item, fn {item, ls} ->
      {item_key(item), for(l <- ls, lot = loaded[l.id], do: lot_json(lot))}
    end)
  end

  defp lot_json(lot) do
    %{
      id: lot.id,
      lot_number: Draw.lot_label(lot),
      on_hand: fmt(lot.on_hand),
      product_id: lot.product_id,
      product: lot.product && Products.display_name(lot.product),
      pack_size: fmt(lot.pack_size),
      pack_name: lot.pack_name,
      alpha: fmt(alpha(lot))
    }
  end

  defp alpha(%IngredientLot{feature_values: values}) when is_list(values) do
    Enum.find_value(values, fn v ->
      v.feature_type && v.feature_type.key == "alpha_acid_pct" && v.value
    end)
  end

  defp alpha(_), do: nil

  @doc "The lots map's key for a line item (the turn screen's)."
  def item_key({:product, id}), do: "product:#{id}"
  def item_key({:hop, id, form}), do: "hop:#{id}:#{form}"
  def item_key(_), do: nil

  ## Targets (spec §4.2, §7)

  defp targets(batch, root, page, ledger) do
    brand = batch.brand
    turns = length(Lines.counted_turns(batch))

    share =
      if batch.split_parent_id,
        do: to_f(BatchRecipe.share(batch.volume_bbl, root.volume_bbl)) || 1.0,
        else: 1.0

    recipe = recipe_targets(root, turns, share)
    summary = page.summary

    %{
      brand: %{
        og: nil,
        eog: brand && to_f(brand.target_eog),
        fg: nil,
        abv: brand && to_f(brand.target_abv),
        ibu: brand && to_f(brand.target_ibu),
        volume: nil
      },
      recipe: recipe,
      # D69 Stop 5 (§7): OG, eOG and the volume from the `Og` ledger.
      batch: %{
        og: ledger.og,
        og_measured: ledger.og != nil and ledger.measured,
        og_turns: ledger.turns,
        # Lead decisions 5_2 #1: why an OG is "—" (the batch page says the same).
        og_reason: Og.og_reason(ledger),
        eog: ledger.eog,
        eog_additions: ledger.additions,
        # DEV fix 3 (gap 1): checked fermentables with no extract set (eOG unchanged).
        eog_no_extract: no_extract_json(ledger),
        fg: nil,
        abv: nil,
        ibu: summary.ibu,
        volume: ledger.volume
      }
    }
  end

  # D69 Stop 3 (§4.2): This batch's FG from Set FG, else the latest reading's
  # (`fg_latest`, about the FG only: "latest · FG not set"). D73: its ABV is
  # the actual one, else the latest reading's (`abv_source`).
  defp with_fg(targets, batch, readings) do
    latest = readings |> Enum.filter(& &1.gravity_plato) |> List.last()
    abv = Abv.shown(batch, latest && latest.abv)

    targets
    |> put_fg(batch, latest)
    |> update_in([:batch], &Map.merge(&1, %{abv: abv.value, abv_source: abv.source}))
  end

  defp put_fg(targets, %Batch{fg_plato: %Decimal{} = fg}, _latest) do
    put_in(
      targets,
      [:batch],
      Map.merge(targets.batch, %{
        fg: Decimal.to_float(fg),
        fg_latest: false
      })
    )
  end

  defp put_fg(targets, _batch, latest) do
    case latest do
      nil ->
        put_in(targets, [:batch, :fg_latest], false)

      r ->
        put_in(
          targets,
          [:batch],
          Map.merge(targets.batch, %{
            fg: String.to_float(normal_float(r.gravity_plato)),
            fg_latest: true
          })
        )
    end
  end

  defp normal_float(s), do: if(String.contains?(s, "."), do: s, else: s <> ".0")

  defp recipe_targets(root, turns, share) do
    case BatchCopy.view(root, turn: 1) do
      {nil, _} ->
        nil

      {view, _} ->
        c = view |> CalcInput.build() |> Calc.calculate()
        per_turn = c.volumes.wort_to_fermenter + c.volumes.water_to_fermenter

        %{
          og: c.gravity.og,
          eog: c.gravity.eog,
          fg: c.gravity.fg,
          abv: c.abv,
          ibu: c.ibu.default,
          volume: per_turn * max(turns, 1) * share
        }
    end
  rescue
    _ -> nil
  end

  ## The knockouts and pitches

  # D69 Stop 5: each knockout's time is the `Og` ledger's (D72's Knockout
  # end, else start), so it sorts among the readings. With no knockout time
  # typed, its brew day with no time (QA fix 4 gap 27, `OgInput.knockout_at/4`).
  defp knockouts(page, ledger) do
    zone = RockcutApi.Scheduling.Recurrence.zone()
    # authz-boundary: data invariant
    at = for r <- ledger.rows, r.kind == "turn", r.at, into: %{}, do: {r.turn, r}

    for t <- page.turns, t.status != "not_started" do
      row = at[t.number]
      local = row && DateTime.shift_zone!(row.at, zone)

      %{
        turn: t.number,
        brew_date: t.brew_date,
        date: local && DateTime.to_date(local),
        time: if(local && Map.get(row, :timed, true), do: Calendar.strftime(local, "%H:%M")),
        og: t.og,
        og_measured: t.og_measured,
        volume: t.volume,
        volume_measured: t.volume_measured
      }
    end
  end

  defp pitch_json(p) do
    j = TurnPitches.pitch_json(p)
    Map.merge(j, %{lb: fmt(j.lb), quantity: fmt(j.quantity)})
  end

  ## + Add to the Gantt (L5)

  defp add_types do
    types =
      Repo.all(
        from(t in StepType,
          where: t.behavior == "addition" and is_nil(t.retired_at),
          order_by: [t.position, t.id]
        )
      )

    pick = fn names ->
      Enum.find(types, &(String.downcase(&1.name) in names)) || List.first(types)
    end

    %{
      dry_hop: id_of(pick.(["dry hop"])),
      other: id_of(pick.(["addition"]))
    }
  end

  defp id_of(nil), do: nil
  defp id_of(t), do: t.id

  defp to_f(nil), do: nil
  defp to_f(%Decimal{} = d), do: Decimal.to_float(d)
  defp to_f(n) when is_number(n), do: n / 1

  defp fmt(nil), do: nil
  defp fmt(%Decimal{} = d), do: d |> Decimal.normalize() |> Decimal.to_string(:normal)
  defp fmt(n) when is_number(n), do: fmt(Decimal.from_float(n / 1))
  defp fmt(other), do: other
end
