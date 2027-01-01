defmodule RockcutApi.Fermentation.Checks do
  @moduledoc """
  D69 §5.1–5.3 (decisions 4–7, L7, L8): checking off a batch's **dry hop and
  fermenter lines** after brew day, with their stock.

    * `check/3`: one line or a **group** (the ticked lines, each with its
      amount and optional lots, one `added_at`) in one `BEGIN IMMEDIATE`
      transaction. Each line draws from its lot(s) through `Production.Draw`
      (D63's use order from the line's lot, spill to the next lot, **Source
      needed** when stock runs out; never blocks the check). One
      `batch_events` row (`ferm_checked`) names the lines: "Checked FDH:
      Citra T90 6 lb (CT-24-02), Mosaic T90 4 lb (MO-24-03)".
    * **The step checks itself off** (L7) when the last line of its link(s)
      is checked: `Steps.complete/4` today, `move_only` (a step done early
      or late moves alone, as on the Gantt).
    * `correct/3` (amount, lots, Added at) and `uncheck/3` per line, until
      the batch is packaged (L8), refused once the product was counted
      since (D64's rule, `Draw.not_counted_since!/2`). Un-checking a line of
      a checked-off step **re-opens** the step (`Steps.uncomplete/2`, L7).
    * `step_lines!/2`: the Gantt's **Check all N as planned** (spec §5.1,
      panel 3), inside `Steps.complete/4`'s transaction: every open line of
      the step at its planned amount, drawn as planned, added now.

  Lines are named by their `key` (`Fermentation.Lines`). Only once Brew day
  is checked off (the batch fermenting or conditioning); a packaged or
  dumped batch refuses with a sentence. Refusals are `{:invalid, %{base:
  [sentence]}}`; a check changed since is `{:stale_ferm_check, check}`.
  """
  import Ecto.Query

  alias RockcutApi.{Repo, Tasks}
  alias RockcutApi.Accounts.User
  alias RockcutApi.Brewing.Batch
  alias RockcutApi.Fermentation.{Check, Lines, Links, RemovedLine}
  alias RockcutApi.Ingredients.Movement

  alias RockcutApi.Production.{
    BatchCopy,
    BatchEvent,
    Batches,
    Draw,
    Step,
    Steps,
    TaskLink
  }

  alias RockcutApi.Scheduling.Recurrence

  @open ~w(fermenting conditioning)
  @grace 120

  ## Reads

  @doc """
  The batch's summed later lines with their check (nil: to do) and the step
  each is tied to: `Lines.lines/1` plus `check` and `step_id`.
  """
  def lines(%Batch{} = batch) do
    checks = checks_by_key(batch.id)
    links = Map.get(Links.by_batch([batch.id]), batch.id, %{})

    for l <- Lines.lines(batch) do
      link = Map.get(links, {l.recipe_day, l.kind})

      l
      |> Map.put(:check, Map.get(checks, l.key))
      |> Map.put(:step_id, link && link.step_id)
    end
  end

  @doc """
  QA fix 3 (GAP 24): a split parent's own lines checked before the split
  (recipe lines and + Add additions), with their check and `read_only:
  true`; `[]` for any other batch. They are no part's to-do (`Lines`'
  `drop_parent_checked`), so without these the parent's batch page and
  Fermentation screen lost them. The screen shows them without ⋮ (the parts
  check the batch's additions now); the API still takes a correction or an
  un-check of them, as before the split.
  """
  def parent_checked(%Batch{split_parent_id: nil} = batch) do
    if Lines.has_parts?(batch) do
      checks = checks_by_key(batch.id)
      links = Map.get(Links.by_batch([batch.id]), batch.id, %{})

      for l <- Lines.own_lines(batch), c = Map.get(checks, l.key), c != nil do
        link = Map.get(links, {l.recipe_day, l.kind})

        l
        |> Map.put(:check, c)
        |> Map.put(:step_id, link && link.step_id)
        |> Map.put(:read_only, true)
      end
    else
      []
    end
  end

  def parent_checked(%Batch{}), do: []

  @doc """
  The open lines of `step` (an addition step on a brewed batch), each with
  the draw it would make as planned (`draws: [%{lot_id, lot_number,
  location_id, location, ready, amount}]`, `short`); `[]` for any other
  step. Reads only.
  """
  def open_lines(%Step{batch_id: nil}), do: []

  def open_lines(%Step{} = step) do
    step = Repo.preload(step, :step_type)
    batch = Repo.get!(Batch, step.batch_id)

    if Steps.behavior(step) == "addition" and status(batch) in @open do
      with_planned_draws(
        batch,
        batch |> lines() |> Enum.filter(&(&1.step_id == step.id and is_nil(&1.check)))
      )
    else
      []
    end
  end

  @doc """
  D69 §5.1 (L6): the lines a move takes along, for the move prompt's one
  line ("FDH's 3 hops move to day 9"): for each of `step_ids` with linked
  lines still to do, `%{step_id, count, noun, brew_on}` (`noun` "hop" when
  they're all dry hops, else "addition"; the prompt counts the day from
  `brew_on` and the step's new date).
  """
  def lines_moving(step_ids) do
    links = Links.of_steps(step_ids)

    links
    |> Enum.map(& &1.batch_id)
    |> Enum.uniq()
    |> Enum.flat_map(fn batch_id ->
      batch = Repo.get!(Batch, batch_id)
      brew_on = Links.first_brew_on(batch)

      batch
      |> lines()
      |> Enum.filter(&(&1.step_id in step_ids and is_nil(&1.check)))
      |> Enum.group_by(& &1.step_id)
      |> Enum.map(fn {step_id, ls} ->
        %{
          step_id: step_id,
          count: length(ls),
          noun: if(Enum.all?(ls, &dry_hop?/1), do: "hop", else: "addition"),
          brew_on: brew_on
        }
      end)
    end)
  end

  defp dry_hop?(%{kind: "dry_hop"}), do: true
  defp dry_hop?(_line), do: false

  @doc """
  `open_lines/1` as the check-off preview sends it (Dialogs panel 3):
  `[%{key, name, amount, unit, kind, recipe_day, short, draws: [%{lot_number,
  location, ready, amount}]}]`, amounts as strings.
  """
  def preview_lines(%Step{} = step) do
    for l <- open_lines(step) do
      %{
        key: l.key,
        name: l.name,
        amount: fmt(l.amount),
        unit: l.unit,
        kind: l.kind,
        recipe_day: l.recipe_day,
        short: fmt(l.short),
        draws:
          Enum.map(
            l.draws,
            &%{
              lot_number: &1.lot_number,
              location: &1.location,
              ready: &1.ready,
              amount: fmt(&1.amount)
            }
          )
      }
    end
  end

  @doc """
  QA fix 1 (GAP 9): `batch`'s open `lines`, each with the draw it makes **as
  planned**: the planned need's own draws for the line (`Planning.need/1`,
  readiness included: stock in brew-day order, so another batch's line
  drawing earlier, an overdue one too (L17), takes its share first). The
  Fermentation screen, the Gantt's check-off preview and the board's Not
  ready to use card (the flag's Move… amount) all read these, so they say
  one number. A line the need has no entry for (no amount, a substitute)
  falls back to `with_planned_draw/1` on the stock as it is. Reads only.
  """
  def with_planned_draws(_batch, []), do: []

  def with_planned_draws(%Batch{} = batch, lines) do
    need = RockcutApi.Planning.need(readiness: true)
    readiness = need.readiness
    names = Map.new(readiness.locations, &{&1.id, &1.name})

    entries =
      need
      |> RockcutApi.Planning.for_batch(batch.id)
      |> Enum.filter(&match?(%{kind: :later, counted: true}, &1))
      |> Enum.group_by(&{&1.recipe_day, &1.ferm_kind, &1.item})

    for line <- lines do
      case Map.get(entries, {line.recipe_day, line.kind, line.item}) do
        nil -> with_planned_draw(line)
        mine -> from_need(line, mine, readiness, names)
      end
    end
  end

  defp from_need(line, entries, readiness, names) do
    ready =
      RockcutApi.Ingredients.Locations.available_ids(readiness, hd(entries).type_key)

    draws =
      entries
      |> Enum.flat_map(& &1.draws)
      |> Enum.group_by(&{&1.lot_id, &1.location_id})
      |> Enum.map(fn {{lot_id, loc}, [d | _] = ds} ->
        %{
          lot_id: lot_id,
          lot_number: d.lot_number,
          location_id: loc,
          location: names[loc],
          ready: MapSet.member?(ready, loc),
          amount: ds |> Enum.map(& &1.amount) |> Enum.reduce(&Decimal.add/2)
        }
      end)

    short = entries |> Enum.map(& &1.short) |> Enum.reduce(Decimal.new(0), &Decimal.add/2)
    Map.merge(line, %{draws: draws, short: short})
  end

  @doc "A line with the draw it would make on the stock as it is (`draws`, `short`). Reads only."
  def with_planned_draw(line) do
    amount = line.amount || Decimal.new(0)
    lots = Draw.item_lots(line.item)
    {taken, short} = Draw.take(lots, amount, Draw.type_key(line), line.preferred_lot_id)
    readiness = RockcutApi.Ingredients.Locations.readiness()
    ready = RockcutApi.Ingredients.Locations.available_ids(readiness, Draw.type_key(line))
    names = Map.new(readiness.locations, &{&1.id, &1.name})

    Map.merge(line, %{
      draws:
        for {lot, loc, a} <- taken do
          %{
            lot_id: lot.id,
            lot_number: Draw.lot_label(lot),
            location_id: loc,
            location: names[loc],
            ready: loc in ready,
            amount: a
          }
        end,
      short: short
    })
  end

  defp checks_by_key(batch_id) do
    Repo.all(
      from(c in Check,
        where: c.batch_id == ^batch_id,
        preload: [:checked_by, :device, movements: [lot: [product: [:ingredient, :manufacturer]]]]
      )
    )
    |> Map.new(&{Lines.key(&1.kind, &1.recipe_day, Check.item(&1)), &1})
  end

  ## Check

  @doc """
  Check off `attrs["lines"]` (`[%{key, amount, lots}]`; amount blank: the
  planned amount) on `batch`, added at `attrs["added_at"]` (blank / "now",
  "HH:MM" today or "YYYY-MM-DDTHH:MM", Denver; not in the future, not before
  the first brew day), as `actor`. `client_id` makes a repeat answer the
  first. `group` names the group in the event (default: the step's name,
  else the first line's).

  Lead decision 1.1 #3 (Matt's rule: what was done is always saved): the
  lines are checked, their stock drawn and the event written in one
  transaction; then each step whose last line that was checks itself off in
  a transaction of its own. A refusal there (the order rules) leaves the
  lines checked and the step open: it's in `held` as `%{step_id, name,
  reason}` (the controller says the reason's sentence).
  `{:ok, %{checks, stepped: [step_id], held, repeat}}`.
  """
  def check(%Batch{} = batch, attrs, %User{} = actor) do
    attrs = stringify(attrs)

    with {:ok, result} <- safe_check_lines(batch, attrs, actor) do
      {stepped, held} = auto_check_off(batch, result.due, actor)

      {:ok,
       result
       |> Map.delete(:due)
       |> Map.merge(%{stepped: stepped, held: held})}
    end
  end

  # QA fix 1 (GAP 1): a unique index refusing an insert (two people on one
  # line in the same instant) answers a 409 with a sentence, never a 500.
  defp safe_check_lines(batch, attrs, actor) do
    check_lines(batch, attrs, actor)
  rescue
    e in Ecto.ConstraintError ->
      if e.type == :unique, do: {:error, :ferm_check_conflict}, else: reraise(e, __STACKTRACE__)
  end

  defp check_lines(batch, attrs, actor) do
    Repo.transaction(
      fn ->
        batch = writable!(batch)
        client_id = blank(attrs["client_id"])

        # QA fix 1 (GAP 1): the group's `client_id` is its `group_key`; only
        # the group's first line stores it (the unique index), so a repeat
        # finds every line of the group by its key.
        case client_id &&
               Repo.all(
                 from(c in Check,
                   where:
                     c.batch_id == ^batch.id and
                       (c.client_id == ^client_id or c.group_key == ^client_id)
                 )
               ) do
          # QA fix 2 (GAP 1, 17): the replay answers as the first save did,
          # each check loaded with who, device and lots (the JSON reads them).
          [_ | _] = done ->
            %{
              checks: done |> Enum.sort_by(& &1.id) |> Enum.map(&load!(&1.id)),
              due: [],
              repeat: true
            }

          _ ->
            requested = requested!(attrs["lines"])
            added_at = added_at!(attrs["added_at"], batch)
            by_key = Map.new(lines(batch), &{&1.key, &1})

            picked =
              for {key, spec} <- requested do
                line = by_key[key] || invalid!(gone_sentence(batch, key))
                if line.check, do: Repo.rollback({:stale_ferm_check, line.check})
                {line, spec}
              end

            group_key = client_id || Ecto.UUID.generate()

            checks =
              for {{line, spec}, i} <- Enum.with_index(picked) do
                check_line!(batch, line, spec, added_at, group_key, i == 0 && client_id, actor)
              end

            event!(batch, "ferm_checked", actor, %{
              group: blank(attrs["group"]) || group_name(picked),
              lines: Enum.map(checks, &check_values/1)
            })

            %{
              checks: Enum.map(checks, &load!(&1.id)),
              due: due_steps(batch, Enum.map(picked, &elem(&1, 0))),
              repeat: false
            }
        end
      end,
      mode: :immediate
    )
  end

  @doc """
  The Gantt's **Check all N as planned** (spec §5.1): inside the caller's
  transaction (`Steps.complete/4` with `lines: "all"`), every open line of
  `step` at its planned amount, drawn as planned, added now. The step's
  own check-off is the caller's. `:ok`.
  """
  def step_lines!(%Step{} = step, %User{} = actor) do
    batch = Repo.get!(Batch, step.batch_id)

    case open_lines(step) do
      [] ->
        :ok

      open ->
        batch = writable!(batch)

        for l <- open,
            is_nil(l.amount),
            do: invalid!("#{l.name} has no planned amount. Check it on the Fermentation screen.")

        added_at = DateTime.utc_now(:second)
        group_key = Ecto.UUID.generate()

        checks =
          for l <- open, do: check_line!(batch, l, %{}, added_at, group_key, nil, actor)

        step = Repo.preload(step, :step_type)

        event!(batch, "ferm_checked", actor, %{
          group: Steps.name(step),
          step_id: step.id,
          lines: Enum.map(checks, &check_values/1)
        })

        :ok
    end
  end

  defp check_line!(batch, line, spec, added_at, group_key, client_id, actor) do
    amount = amount!(line, spec["amount"])

    check =
      %Check{
        batch_id: batch.id,
        recipe_day: line.recipe_day,
        kind: line.kind,
        ingredient_id: line.ingredient_id,
        product_id: line.product_id,
        form: line.form,
        amount: amount,
        unit: line.unit || "lb",
        added_at: added_at,
        checked_at: DateTime.utc_now(:second),
        checked_by_id: actor.id,
        device_id: actor.on_device_id,
        client_id: client_id || nil,
        group_key: group_key
      }
      |> Repo.insert!()

    lots = lots_param(spec["lots"])
    lots_match!(line, amount, lots)
    {taken, short} = draw!(line, amount, lots)
    write!(check, batch, line, taken, actor)

    check |> Ecto.Changeset.change(source_needed: short) |> Repo.update!() |> then(&load!(&1.id))
  end

  # L7: the open steps whose every linked line is now checked.
  defp due_steps(batch, lines) do
    links = Map.get(Links.by_batch([batch.id]), batch.id, %{})
    all = lines(batch)

    lines
    |> Enum.map(&Map.get(links, {&1.recipe_day, &1.kind}))
    |> Enum.reject(&is_nil/1)
    |> Enum.uniq_by(& &1.step_id)
    |> Enum.filter(fn link ->
      is_nil(link.done_on) and
        Enum.all?(Enum.filter(all, &(&1.step_id == link.step_id)), &(&1.check != nil))
    end)
  end

  # Each due step checks itself off today (`move_only`), in its own
  # transaction, after the lines are saved: a refusal leaves it open.
  # `also`: what the caller writes with a step's check-off, in its transaction.
  defp auto_check_off(batch, due, actor, also \\ fn _step_id -> :ok end) do
    today = Tasks.today()

    Enum.reduce(due, {[], []}, fn link, {stepped, held} ->
      Repo.transaction(
        fn ->
          case Steps.complete(
                 link.step_id,
                 %{"done_on" => Date.to_iso8601(today), "answer" => "move_only"},
                 actor,
                 today: today
               ) do
            {:ok, _} ->
              also.(link.step_id)
              synced!(batch, link.step_id)

            {:error, reason} ->
              Repo.rollback(reason)
          end
        end,
        mode: :immediate
      )
      |> case do
        {:ok, _} ->
          {stepped ++ [link.step_id], held}

        {:error, reason} ->
          {stepped, held ++ [%{step_id: link.step_id, name: link.name, reason: reason}]}
      end
    end)
  end

  @doc """
  Lead decision 1.1 #2: what un-checking or undoing addition steps
  `step_ids` leaves: "FDH's 3 checked lines stay checked; un-check them from
  the batch." for each with checked lines, or nil.
  """
  def stay_checked(step_ids) do
    step_ids = Enum.uniq(step_ids)

    Links.of_steps(step_ids)
    |> Enum.map(& &1.batch_id)
    |> Enum.uniq()
    |> Enum.flat_map(fn batch_id ->
      Repo.get!(Batch, batch_id)
      |> lines()
      |> Enum.filter(&(&1.step_id in step_ids and &1.check != nil))
    end)
    |> Enum.group_by(& &1.step_id)
    |> Enum.map(fn {step_id, ls} ->
      name =
        case Repo.get(Step, step_id) |> Repo.preload([:step_type, :phase]) do
          nil -> "The step"
          step -> Steps.name(step)
        end

      case length(ls) do
        1 ->
          "#{name}'s checked line stays checked; un-check it on the Fermentation screen."

        n ->
          "#{name}'s #{n} checked lines stay checked; un-check them on the Fermentation screen."
      end
    end)
    |> case do
      [] -> nil
      sentences -> Enum.join(sentences, " ")
    end
  end

  ## Remove from this batch (spec §5.1–5.2, Stop 2)

  @doc """
  ⋮ → **Remove from this batch** on the Fermentation screen: the summed line
  `key` (not checked) stops counting as need, and a `RemovedLine` keeps who,
  when, and what Undo (`put_back/3`) needs.

    * **Unsplit batch:** it's skipped in the batch's own recipe (every recipe
      line it sums, `BatchCopy.skip_line/3`; the recipe itself is unchanged).
      A line that a turn's own value still uses after that is refused.
    * **A split's part** (D73 §6): the row alone takes it off that part. The
      parent, its recipe, and the other parts don't change.
    * A line with a + Add addition part loses only that part, with no row.

  An open step whose other lines are all checked then checks itself off (L7,
  as `check/3` does; a refusal leaves it open, in `held`), and the row keeps
  that step. `{:ok, %{removed, stepped, held}}`.
  """
  def remove(%Batch{} = batch, key, %User{} = actor) do
    Repo.transaction(
      fn ->
        batch = writable!(batch)

        line =
          Enum.find(lines(batch), &(&1.key == key)) || invalid!(gone_sentence(batch, key))

        if line.check, do: invalid!("#{line.name} is checked. Un-check it first.")

        # D69 Stop 3 (lead decisions 3_1 #2): a line with a + Add addition
        # part loses only that part; the recipe's part stays.
        row =
          if Map.get(line, :added) do
            RockcutApi.Fermentation.Added.remove!(batch, line, actor)
            nil
          else
            row = take_off!(batch, line, actor)

            event!(batch, "ferm_removed", actor, %{
              line: line.name,
              amount: fmt(line.amount),
              unit: line.unit,
              day: line.recipe_day,
              part: batch.split_parent_id != nil
            })

            row
          end

        %{line: line, row: row, due: if(line.step_id, do: due_steps(batch, [line]), else: [])}
      end,
      mode: :immediate
    )
    |> case do
      {:ok, %{line: line, row: row, due: due}} ->
        {stepped, held} = auto_check_off(batch, due, actor, &keep_step!(row, &1))
        {:ok, %{removed: line.key, stepped: stepped, held: held}}

      other ->
        other
    end
  end

  # The line's `RemovedLine`. A skip on the batch doesn't reach a turn whose
  # own value uses the line, so a line still there after it is refused, with
  # nothing changed (lead, Stop 5).
  defp take_off!(%Batch{split_parent_id: nil} = batch, line, actor) do
    was_skipped = batch |> skipped_ids() |> MapSet.new()

    for ref <- line.refs do
      opts = [actor: actor] ++ if(ref.of, do: [of: ref.of], else: [])

      case BatchCopy.skip_line(batch, ref.id, opts) do
        {:ok, _} -> :ok
        {:error, reason} -> Repo.rollback(reason)
      end
    end

    if Enum.any?(Lines.own_lines(batch), &(&1.key == line.key)),
      do:
        invalid!("Only some turns use #{line.name}, so it can't be removed from the whole batch.")

    ids = Enum.reject(skipped_ids(batch), &MapSet.member?(was_skipped, &1))
    removed_row!(batch, line, ids, actor)
  end

  defp take_off!(%Batch{} = part, line, actor) do
    row = removed_row!(part, line, [], actor)
    Batches.bump_versions!([part.id])
    row
  end

  defp skipped_ids(batch) do
    Repo.all(
      from(l in RockcutApi.Production.BatchRecipeLine,
        where: l.batch_id == ^batch.id and l.skipped,
        order_by: l.id,
        select: l.id
      )
    )
  end

  # One row per line: a line put back in the batch recipe editor and removed
  # here again takes its old row's place.
  defp removed_row!(batch, line, copy_line_ids, actor) do
    old = removed_row(batch.id, line.key)
    if old, do: Repo.delete!(old)

    Repo.insert!(%RemovedLine{
      batch_id: batch.id,
      kind: line.kind,
      recipe_day: line.recipe_day,
      product_id: line.product_id,
      ingredient_id: if(line.product_id, do: nil, else: line.ingredient_id),
      form: line.form,
      copy_line_ids: Enum.uniq(((old && old.copy_line_ids) || []) ++ copy_line_ids),
      removed_at: DateTime.utc_now(:second),
      removed_by_id: actor.id,
      device_id: actor.on_device_id
    })
  end

  defp removed_row(batch_id, key) do
    Repo.all(from(r in RemovedLine, where: r.batch_id == ^batch_id))
    |> Enum.find(&(Lines.key(&1.kind, &1.recipe_day, RemovedLine.item(&1)) == key))
  end

  defp keep_step!(nil, _step_id), do: :ok

  defp keep_step!(%RemovedLine{id: id}, step_id) do
    Repo.update_all(from(r in RemovedLine, where: r.id == ^id),
      set: [production_step_id: step_id]
    )

    :ok
  end

  @doc """
  D73 (§6, L9): **Undo** of `remove/3`, until the batch or part is packaged
  or dumped. In one transaction: the row goes (on an unsplit batch its copy
  lines come back, and only those, so a turn's own amount and lot do too),
  need returns, and a step the removal checked off, and still is, opens
  again (a refusal of that refuses the whole Undo). Undo of a line that is
  back already changes nothing. `{:ok, %{put_back, reopened, repeat}}`.
  """
  def put_back(%Batch{} = batch, key, %User{} = actor) do
    Repo.transaction(
      fn ->
        batch = writable!(batch)

        if is_nil(batch.split_parent_id) and Lines.has_parts?(batch),
          do: invalid!("This batch was split, so its additions are on its parts.")

        on_batch = Enum.find(lines(batch), &(&1.key == key))

        case Enum.find(Lines.removed(batch), &(&1.key == key)) do
          nil ->
            unless on_batch, do: invalid!("That line isn't on this batch any more.")
            %{put_back: key, reopened: nil, repeat: true}

          line ->
            # Added again since, and that one checked: its check is for the whole line.
            if on_batch && on_batch.check,
              do: invalid!("#{line.name} is checked. Un-check it first.")

            put_back!(batch, line, actor)
        end
      end,
      mode: :immediate
    )
  end

  defp put_back!(batch, %{removed: row} = line, actor) do
    skipped = batch |> skipped_ids() |> MapSet.new()

    for id <- row.copy_line_ids, MapSet.member?(skipped, id) do
      case BatchCopy.change_line(batch, id, %{"skipped" => false}, actor: actor) do
        {:ok, _} -> :ok
        {:error, reason} -> Repo.rollback(reason)
      end
    end

    Repo.delete!(row)

    event!(batch, "ferm_put_back", actor, %{
      line: line.name,
      amount: fmt(line.amount),
      unit: line.unit,
      day: line.recipe_day
    })

    step = row.production_step_id && Repo.get(Step, row.production_step_id)
    reopened = if step && step.done_on, do: reopen!(batch, step.id, actor)

    Links.sync!(batch.id)
    Batches.bump_versions!([batch.id])
    %{put_back: line.key, reopened: reopened, repeat: false}
  end

  defp reopen!(batch, step_id, actor) do
    case Steps.uncomplete(step_id, actor) do
      {:ok, _} -> synced!(batch, step_id)
      {:error, reason} -> Repo.rollback(reason)
    end

    step_id
  end

  # Why `key` isn't one of the batch's lines: someone took it off, or it's gone.
  defp gone_sentence(batch, key) do
    case Enum.find(Lines.removed(batch), &(&1.key == key)) do
      nil ->
        "That line isn't on this batch any more."

      %{removed: row} = line ->
        who = (row.removed_by && row.removed_by.name) || "Someone"

        "#{who} removed #{line.name} from this #{if batch.split_parent_id, do: "part", else: "batch"}."
    end
  end

  ## Correct and un-check (L8)

  @doc """
  Correct check `check_id`: `amount`, `lots`, `added_at`, `lock_version`.
  Its movements are deleted and written again (only Added at: they stay).
  `{:ok, %{check, switched}}`.
  """
  def correct(check_id, attrs, %User{} = actor) do
    attrs = stringify(attrs)

    Repo.transaction(
      fn ->
        {check, batch} = writable_check!(check_id)
        numbers!(attrs)

        case lock_or_replay(check, batch, attrs) do
          :replay -> %{check: check, switched: [], repeat: true}
          :ok -> correct!(check, batch, attrs, actor)
        end
      end,
      mode: :immediate
    )
  end

  # QA fix 2 (GAP 1): a correction sent again (its answer lost) finds the
  # check one version on. It answers as the first did when the stored check
  # is that save (its `client_id` on the check's last correction) or already
  # holds what was asked; anything else is the 409.
  defp lock_or_replay(check, batch, attrs) do
    given = attrs["lock_version"]

    cond do
      given in [nil, ""] or to_string(check.lock_version) == to_string(given) -> :ok
      replay?(check, batch, attrs) -> :replay
      true -> Repo.rollback({:stale_ferm_check, check})
    end
  end

  defp replay?(check, batch, attrs) do
    client_id = blank(attrs["client_id"])
    last = last_correction(check)

    (client_id && last && last.payload["client_id"] == client_id) ||
      holds?(check, batch, attrs)
  end

  defp holds?(check, batch, attrs) do
    amount = dec(attrs["amount"])

    amount_same =
      is_nil(blank(attrs["amount"])) or (amount != nil and Decimal.eq?(amount, check.amount))

    lots_same =
      case lots_param(attrs["lots"]) do
        nil ->
          true

        lots ->
          given =
            lots
            |> Enum.map(&stringify/1)
            |> Enum.group_by(&to_string(&1["lot_id"]), &dec(&1["amount"] || attrs["amount"]))
            |> Map.new(fn {k, vs} ->
              {k, Enum.reduce(vs, Decimal.new(0), &Decimal.add(&1 || Decimal.new(0), &2))}
            end)

          stored =
            check.movements
            |> Enum.group_by(&to_string(&1.lot_id), &Draw.drawn(&1, check.unit))
            |> Map.new(fn {k, vs} -> {k, Enum.reduce(vs, &Decimal.add/2)} end)

          Map.keys(given) |> Enum.sort() == Map.keys(stored) |> Enum.sort() and
            Enum.all?(given, fn {k, v} -> Decimal.eq?(v, stored[k]) end)
      end

    added_same =
      is_nil(blank(attrs["added_at"])) or
        DateTime.compare(added_at!(attrs["added_at"], batch), check.added_at) == :eq

    !!(amount_same and lots_same and added_same)
  end

  @doc """
  QA fix 2 (GAP 20): the latest correction event of `check` (`ferm_corrected`
  with its `check_id`), with who made it; nil when it was never corrected.
  """
  def last_correction(%Check{} = check) do
    Repo.one(
      from(e in BatchEvent,
        where: e.batch_id == ^check.batch_id,
        # authz-boundary: data invariant
        where: e.kind == "ferm_corrected",
        where: fragment("json_extract(?, '$.check_id')", e.payload) == ^check.id,
        order_by: [desc: e.at, desc: e.id],
        limit: 1,
        preload: [:by]
      )
    )
  end

  @doc """
  QA fix 2 (GAP 20): the 409's sentence for a line changed since it was
  opened: its most recent action ("Jake Brewer changed this line to 2 lb at
  01:21."), else who checked it.
  """
  def stale_sentence(%Check{} = check) do
    check = Repo.preload(check, :checked_by)

    case last_correction(check) do
      %BatchEvent{} = e ->
        who = (e.by && e.by.name) || "Someone"
        new = e.payload["new"] || %{}
        amount = Enum.join(Enum.reject([new["amount"], new["unit"]], &is_nil/1), " ")
        to = if amount == "", do: "", else: " to #{amount}"
        "#{who} changed this line#{to} at #{clock(e.at)}. It shows what it is now."

      nil ->
        who = (check.checked_by && check.checked_by.name) || "Someone"
        "#{who} checked this line at #{clock(check.checked_at)}. It shows what it is now."
    end
  end

  defp correct!(check, batch, attrs, actor) do
    old = check_values(check)
    line = line_of!(batch, check)

    added_at =
      if blank(attrs["added_at"]),
        do: added_at!(attrs["added_at"], batch),
        else: check.added_at

    amount = if blank(attrs["amount"]), do: amount!(line, attrs["amount"]), else: check.amount
    given = lots_param(attrs["lots"])

    {check, switched} =
      if is_nil(given) and Decimal.eq?(amount, check.amount) do
        {check
         |> Ecto.Changeset.change(added_at: added_at, lock_version: check.lock_version + 1)
         |> Repo.update!(), []}
      else
        Draw.not_counted_since!(check.movements, "changed")
        lots_match!(line, amount, given)
        lots = given || Draw.scaled_split(check, amount)
        Draw.put_back!(check.movements)

        line =
          case {lots, check.movements} do
            {nil, [first | _]} -> %{line | preferred_lot_id: first.lot_id}
            _ -> line
          end

        {taken, short} = draw!(line, amount, lots)
        write!(check, batch, line, taken, actor)

        {check
         |> Ecto.Changeset.change(
           amount: amount,
           source_needed: short,
           added_at: added_at,
           lock_version: check.lock_version + 1
         )
         |> Repo.update!(), Draw.switched(taken)}
      end

    check = load!(check.id)
    new = check_values(check)

    if RockcutApi.Production.TurnSentences.changed?(old, new),
      do:
        event!(batch, "ferm_corrected", actor, %{
          line: line.name,
          old: old,
          new: new,
          check_id: check.id,
          client_id: blank(attrs["client_id"])
        })

    %{check: check, switched: switched, repeat: false}
  end

  @doc """
  Un-check `check_id` (`lock_version`): its movements go back; a checked-off
  step it's tied to is re-opened (L7). `{:ok, %{batch_id, reopened}}`.
  """
  def uncheck(check_id, attrs, %User{} = actor) do
    attrs = stringify(attrs)

    Repo.transaction(
      fn ->
        {check, batch} = writable_check!(check_id)
        lock!(check, attrs["lock_version"])
        Draw.not_counted_since!(check.movements, "un-checked")
        old = check_values(check)
        Draw.put_back!(check.movements)
        Repo.delete!(check)

        event!(batch, "ferm_unchecked", actor, Map.put(old, :line, old.line))

        link =
          Map.get(
            Map.get(Links.by_batch([batch.id]), batch.id, %{}),
            {check.recipe_day, check.kind}
          )

        reopened =
          if link && link.done_on, do: reopen!(batch, link.step_id, actor)

        %{batch_id: batch.id, reopened: reopened}
      end,
      mode: :immediate
    )
  end

  ## Helpers

  @doc """
  D69 Stop 2 (L13): the status the batch's fermentation goes by. A split
  part is `planned` until its parent's Split is checked off (D48 Z1), but
  its lines are its share of a brew already fermenting: until then it goes
  by its parent's status.
  """
  def status(%Batch{split_parent_id: nil, status: s}), do: s

  def status(%Batch{status: "planned", split_parent_id: parent_id}) do
    case Repo.get(Batch, parent_id) do
      %Batch{status: s} when s in @open -> s
      _ -> "planned"
    end
  end

  def status(%Batch{status: s}), do: s

  defp writable!(%Batch{} = batch) do
    batch = Repo.get(Batch, batch.id) || Repo.rollback(:not_found)

    cond do
      batch.status in ["completed", "dumped"] ->
        invalid!("This batch is packaged, so its additions can't change.")

      status(batch) not in @open ->
        invalid!("Check these off after Brew day is checked off.")

      true ->
        batch
    end
  end

  defp writable_check!(check_id) do
    id = RockcutApi.Ids.parse(to_string(check_id)) || Repo.rollback(:not_found)
    check = load(id) || Repo.rollback(:not_found)
    batch = Repo.get!(Batch, check.batch_id)

    if batch.status in ["completed", "dumped"],
      do: invalid!("This batch is packaged, so its additions can't change.")

    {check, batch}
  end

  defp lock!(_check, blank) when blank in [nil, ""], do: :ok

  defp lock!(%Check{lock_version: v} = check, given) do
    lock_version!(given)

    if to_string(v) == to_string(given), do: :ok, else: Repo.rollback({:stale_ferm_check, check})
  end

  defp line_of!(batch, check) do
    key = Lines.key(check.kind, check.recipe_day, Check.item(check))

    Enum.find(Lines.lines(batch), &(&1.key == key)) ||
      %{
        key: key,
        item: Check.item(check),
        unit: check.unit,
        name: check_name(check),
        preferred_lot_id: nil,
        recipe_day: check.recipe_day,
        kind: check.kind
      }
  end

  defp draw!(line, amount, lots),
    do:
      Draw.draw!(%{item: line.item, unit: line.unit}, amount, lots, fn _ ->
        line.preferred_lot_id
      end)

  defp write!(check, batch, line, taken, actor) do
    Draw.write_movements!(taken, %{
      occurred_on: local_date(check.added_at),
      note: "Fermentation: #{number(batch)} day #{line.recipe_day}",
      batch_id: batch.id,
      entered_by_id: actor.id,
      entered_on_device_id: actor.on_device_id,
      fermentation_check_id: check.id
    })
  end

  defp synced!(batch, step_id) do
    TaskLink.sync!([step_id])
    Batches.bump_versions!([batch.id])
  end

  defp requested!(lines) when is_list(lines) and lines != [] do
    specs =
      Enum.map(lines, fn
        spec when is_map(spec) ->
          spec = stringify(spec)

          case spec["key"] do
            key when is_binary(key) and key != "" -> {key, spec}
            _ -> invalid!("Name each line to check.")
          end

        _ ->
          invalid!("Name each line to check.")
      end)

    if length(Enum.uniq_by(specs, &elem(&1, 0))) != length(specs),
      do: invalid!("A line is named twice."),
      else: specs
  end

  defp requested!(%{} = by_index), do: requested!(Map.values(by_index))
  defp requested!(_), do: invalid!("Pick the lines to check.")

  defp amount!(line, value) when value in [nil, ""] do
    line.amount ||
      invalid!("#{line.name} has no planned amount. Enter the amount.")
  end

  defp amount!(_line, value) do
    raw = Draw.number!(value, "amount")

    cond do
      Decimal.lt?(raw, 0) -> invalid!("Enter an amount of 0 or more.")
      Decimal.gt?(raw, 1_000_000) -> invalid!("That amount is too large.")
      true -> Decimal.round(raw, 4)
    end
  end

  # QA fix 3 (GAP 23): a correction's numbers (amount, each lot's amount,
  # lock_version) are refused with a sentence before anything reads them, the
  # replay test for a save one version behind included (it read `nil and …`
  # for "lots" and answered a 500).
  defp numbers!(attrs) do
    if blank(attrs["amount"]), do: Draw.number!(attrs["amount"], "amount")

    for l <- lots_param(attrs["lots"]) || [] do
      l = stringify(l)
      if blank(l["amount"]), do: Draw.number!(l["amount"], "amount")
    end

    lock_version!(attrs["lock_version"])
  end

  # A `lock_version` is blank or a whole number; anything else is a sentence.
  defp lock_version!(v) when v in [nil, ""] or is_integer(v), do: :ok

  defp lock_version!(v) when is_binary(v) do
    if match?({_, ""}, Integer.parse(v)), do: :ok, else: lock_version!(nil, :bad)
  end

  defp lock_version!(_v), do: lock_version!(nil, :bad)

  defp lock_version!(_, :bad),
    do: invalid!("Reload and try again: this line's version isn't a number.")

  # QA fix 1 (GAP 16): lots given must add up to the amount, so the stored
  # amount is the stock drawn: "4 lb doesn't match the lots: 3 lb from
  # QHB-1." (Source needed comes only from a draw that runs out, never from
  # lots that don't add up.) A lot amount that isn't a number is `Draw`'s to
  # refuse.
  defp lots_match!(_line, _amount, nil), do: :ok

  defp lots_match!(line, amount, lots) do
    parts =
      for spec <- lots do
        spec = stringify(spec)

        {RockcutApi.Ids.parse(to_string(spec["lot_id"] || "")), dec(spec["amount"])}
      end

    if Enum.all?(parts, fn {id, a} -> id && a end) do
      total = parts |> Enum.map(&elem(&1, 1)) |> Enum.reduce(Decimal.new(0), &Decimal.add/2)

      unless Decimal.eq?(total, amount) do
        unit = line.unit || "lb"
        labels = lot_labels(Enum.map(parts, &elem(&1, 0)))

        froms =
          Enum.map_join(parts, ", ", fn {id, a} -> "#{fmt(a)} #{unit} from #{labels[id]}" end)

        invalid!("#{fmt(amount)} #{unit} doesn't match the lots: #{froms}.")
      end
    end

    :ok
  end

  defp dec(%Decimal{} = d), do: d
  defp dec(v) when is_integer(v), do: Decimal.new(v)
  defp dec(v) when is_float(v), do: Decimal.from_float(v)

  defp dec(v) when is_binary(v) do
    case Decimal.parse(String.trim(v)) do
      {d, ""} -> d
      _ -> nil
    end
  end

  defp dec(_), do: nil

  defp lot_labels(ids) do
    from(l in RockcutApi.Brewing.IngredientLot, where: l.id in ^ids)
    |> Repo.all()
    |> Map.new(&{&1.id, Draw.lot_label(&1)})
  end

  defp lots_param(lots) when is_list(lots) and lots != [], do: lots
  defp lots_param(%{} = lots) when map_size(lots) > 0, do: Map.values(lots)
  defp lots_param(_), do: nil

  # When it went in: now, or a Denver time; not in the future (2 minutes'
  # grace), not before the first brew day (L10's rule for readings).
  defp added_at!(value, batch) do
    at =
      case RockcutApi.Production.BatchLog.parse_at(value) do
        {:ok, at} -> at
        {:error, {:invalid, %{at: [sentence]}}} -> invalid!(sentence)
      end

    brew_on = Links.first_brew_on(batch)

    cond do
      DateTime.compare(at, DateTime.add(DateTime.utc_now(), @grace)) == :gt ->
        invalid!("Added at can't be in the future.")

      brew_on && Date.compare(local_date(at), brew_on) == :lt ->
        invalid!("Added at can't be before brew day (#{brew_on.month}/#{brew_on.day}).")

      true ->
        at
    end
  end

  defp group_name([{line, _} | _] = picked) do
    case length(picked) do
      1 -> line.name
      _ -> step_name(line) || line.name
    end
  end

  defp step_name(%{step_id: nil}), do: nil

  defp step_name(%{step_id: id}) do
    case Repo.get(Step, id) |> Repo.preload([:step_type, :phase]) do
      nil -> nil
      step -> Steps.name(step)
    end
  end

  @doc "A check's values for an event (line, amount, unit, lots, Source needed, Added at)."
  def check_values(%Check{} = check) do
    %{
      line: check_name(check),
      amount: fmt(check.amount),
      unit: check.unit,
      lots:
        check.movements
        |> Enum.group_by(& &1.lot_id)
        |> Enum.map(fn {_id, [m | _] = ms} ->
          %{
            lot_id: m.lot_id,
            lot_number: Draw.lot_label(m.lot),
            amount:
              ms |> Enum.map(&Draw.drawn(&1, check.unit)) |> Enum.reduce(&Decimal.add/2) |> fmt()
          }
        end)
        |> Enum.sort_by(& &1.lot_number),
      source_needed: fmt(check.source_needed),
      added_at: check.added_at && clock(check.added_at),
      # DEV fix 3 (gap 3): the day too, so a moved day says so in the Log.
      added_on: check.added_at && local_date(check.added_at) |> Date.to_iso8601()
    }
  end

  defp check_name(%Check{kind: "dry_hop", ingredient: %{name: n}, form: f}), do: "#{n} #{f}"

  defp check_name(%Check{product: %{} = p}),
    do: RockcutApi.Ingredients.Products.display_name(p) || p.name || "A line"

  defp check_name(_), do: "A line"

  @doc "A check with its movements (lots and products), who, device, item."
  def load(id) do
    Repo.one(
      from(c in Check,
        where: c.id == ^id,
        preload: [
          :checked_by,
          :device,
          :ingredient,
          product: [:ingredient, :manufacturer],
          movements:
            ^from(m in Movement,
              order_by: m.id,
              preload: [lot: [product: [:ingredient, :manufacturer]]]
            )
        ]
      )
    )
  end

  defp load!(id), do: load(id) || Repo.rollback(:not_found)

  @doc "Write a `batch_events` row (the batch's fermentation History)."
  def event!(%Batch{} = batch, kind, %User{} = actor, payload) do
    %BatchEvent{
      batch_id: batch.id,
      kind: kind,
      payload: payload,
      by_id: actor.id,
      device_id: actor.on_device_id,
      at: DateTime.utc_now(:second)
    }
    |> Repo.insert!()
  end

  defp number(%Batch{batch_number: n}) when is_binary(n), do: "##{n}"
  defp number(%Batch{id: id}), do: "batch #{id}"

  defp local_date(%DateTime{} = at),
    do: at |> DateTime.shift_zone!(Recurrence.zone()) |> DateTime.to_date()

  defp clock(at), do: at |> DateTime.shift_zone!(Recurrence.zone()) |> Calendar.strftime("%H:%M")

  defp fmt(nil), do: nil
  defp fmt(%Decimal{} = d), do: d |> Decimal.normalize() |> Decimal.to_string(:normal)

  defp invalid!(sentence), do: Repo.rollback({:invalid, %{base: [sentence]}})

  defp blank(v) when v in [nil, ""], do: nil
  defp blank(v), do: v

  defp stringify(attrs) when is_map(attrs), do: Map.new(attrs, fn {k, v} -> {to_string(k), v} end)
  defp stringify(_), do: %{}
end
