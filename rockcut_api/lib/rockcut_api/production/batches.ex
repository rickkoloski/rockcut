defmodule RockcutApi.Production.Batches do
  @moduledoc """
  D47 §3.5: scheduled batches. A batch planned from a template gets its
  vessels (the tanks it occupies, nil = Unassigned), a copy of the
  template's steps and links dated from the brew day, and a P-number until
  its first Brew day is checked off (`Steps.complete/4`), when it gets its
  real number.

  **Scheduled batches only** (plan decision 2): a batch is part of the
  schedule when it has vessels. Older `batches` rows are left alone here;
  only the batch-number rules (uniqueness, the next-number suggestion) cover
  every row.

  **P-numbers** are computed, never stored: the planned scheduled batches by
  their first Brew day's date, then id, numbered 1, 2, 3, …. A write that can
  change them returns `renumbered` (`with_renumbering/1`). D49 §3.12b:
  pencilled batches get **X-numbers**, a sequence of their own counted the
  same way (`schedule/1`, `pencil/1`).

  **The first Brew day** is the batch's Brew day with the lowest id: the one
  copied from the template (a two-day brew's "2 of 2" is added after it).
  """
  import Ecto.Query, only: [from: 2]

  alias Ecto.Changeset
  alias RockcutApi.Repo
  alias RockcutApi.Brewing.{Batch, Brand}
  alias RockcutApi.Production

  alias RockcutApi.Production.{
    BatchHistory,
    BatchRecipe,
    BatchVessel,
    Parts,
    Step,
    StepLink,
    Steps,
    StepType,
    Tank,
    Template,
    TemplateStep
  }

  @max_number 20
  @max_volume 10_000
  @max_shift 365

  ## Reading

  @doc "A scheduled batch (one with vessels), or nil."
  def get(id) do
    case to_int(id) do
      nil ->
        nil

      id ->
        Repo.one(
          from(b in Batch,
            where: b.id == ^id and b.id in subquery(from(v in BatchVessel, select: v.batch_id)),
            preload: :brand
          )
        )
    end
  end

  @doc """
  The P- and X-numbers: `%{batch_id => "P1" | "X1"}` for every planned
  scheduled batch, P for scheduled ones and X for pencilled ones (D49), each
  sequence by the first Brew day's date (with `overrides`, `%{step_id =>
  date}`, in place of the stored dates: a preview), then id. `leaving`:
  batch ids that won't be planned any more (a brew-day check-off's preview).
  """
  def p_numbers(overrides \\ %{}, leaving \\ []) do
    Repo.all(
      from(s in Step,
        join: b in Batch,
        on: b.id == s.batch_id,
        join: t in StepType,
        on: t.id == s.step_type_id,
        where: b.status == "planned" and t.behavior == "brew",
        select: {s.batch_id, s.id, s.due_on, b.pencilled}
      )
    )
    |> Enum.reject(&(elem(&1, 0) in leaving))
    |> Enum.group_by(&elem(&1, 0))
    |> Enum.map(fn {batch_id, brews} ->
      {_, step_id, due_on, pencilled} = Enum.min_by(brews, &elem(&1, 1))
      {batch_id, Map.get(overrides, step_id, due_on), pencilled}
    end)
    |> Enum.group_by(&elem(&1, 2))
    |> Enum.flat_map(fn {pencilled, list} ->
      letter = if pencilled, do: "X", else: "P"

      list
      |> Enum.sort_by(fn {batch_id, due_on, _} -> {Date.to_gregorian_days(due_on), batch_id} end)
      |> Enum.with_index(1)
      |> Enum.map(fn {{batch_id, _, _}, n} -> {batch_id, "#{letter}#{n}"} end)
    end)
    |> Map.new()
  end

  @doc """
  The P-numbers that differ between `before` and `after` (`p_numbers/1`
  maps), for batches planned in both: `[%{batch_id, brand, from, to}]` with
  `from`/`to` as "P2" (or "X1"), by the new number.
  """
  def renumbered(before, after_) do
    changed =
      for {id, n} <- after_, Map.has_key?(before, id), before[id] != n, do: {id, before[id], n}

    brands = brand_names(Enum.map(changed, &elem(&1, 0)))

    changed
    |> Enum.sort_by(fn {_, _, to} ->
      {String.first(to), String.to_integer(String.slice(to, 1..-1//1))}
    end)
    |> Enum.map(fn {id, from, to} -> %{batch_id: id, brand: brands[id], from: from, to: to} end)
  end

  @doc """
  Run `fun` (inside a transaction) and return `{result, renumbered}`: the
  P-numbers it changed.
  """
  def with_renumbering(fun) do
    before = p_numbers()
    result = fun.()
    {result, renumbered(before, p_numbers())}
  end

  @doc ~S|"Galactic #40", "Altruism P1" (`pnums` from `p_numbers/1`).|
  def label(%Batch{} = batch, pnums) do
    brand = (match?(%Brand{}, batch.brand) && batch.brand.name) || "Batch"
    "#{brand} #{number_label(batch, pnums)}"
  end

  @doc ~S|"#40", "P2" or "X1" ("" for a planned batch that isn't scheduled); a split's part "#40.1", "P2.1" or "X1.2" (D48).|
  def number_label(%Batch{split_parent_id: parent_id, part_number: n} = part, pnums)
      when not is_nil(parent_id) do
    parent =
      case part.split_parent do
        %Batch{} = parent -> parent
        _ -> Repo.get!(Batch, parent_id)
      end

    "#{number_label(parent, pnums)}.#{n}"
  end

  def number_label(%Batch{batch_number: n}, _pnums) when is_binary(n), do: "##{n}"

  def number_label(%Batch{id: id}, pnums) do
    pnums[id] || ""
  end

  @doc """
  The suggested next batch number: one more than the highest plain-number
  batch ("44b" doesn't count), over every batch. "1" when there's none.
  """
  def next_batch_number do
    Repo.all(from(b in Batch, where: not is_nil(b.batch_number), select: b.batch_number))
    |> Enum.flat_map(fn n ->
      case Integer.parse(String.trim(n)) do
        {i, ""} -> [i]
        _ -> []
      end
    end)
    |> Enum.max(fn -> 0 end)
    |> Kernel.+(1)
    |> Integer.to_string()
  end

  @doc """
  Check a batch number for `batch` (nil = any batch): trimmed, leading
  `#`s dropped ("#40" is 40, as the labels show it), 1–20 characters, not another batch's ignoring case. `{:ok, number}`, or
  `{:error, :batch_number_required | :batch_number_invalid}` or
  `{:error, {:batch_number_taken, number, other_label}}`.
  """
  def check_number(raw, batch \\ nil) do
    number = raw && raw |> to_string() |> String.replace(~r/^[#\s]+/u, "") |> String.trim()

    cond do
      number in [nil, ""] ->
        {:error, :batch_number_required}

      String.length(number) > @max_number ->
        {:error, :batch_number_invalid}

      other = number_taken(number, batch && batch.id) ->
        {:error, {:batch_number_taken, number, label(other, %{})}}

      true ->
        {:ok, number}
    end
  end

  defp number_taken(number, id) do
    down = String.downcase(number)

    from(b in Batch,
      where: fragment("lower(?)", b.batch_number) == ^down,
      preload: :brand,
      limit: 1
    )
    |> then(fn q -> if id, do: from(b in q, where: b.id != ^id), else: q end)
    |> Repo.one()
  end

  ## Planning

  @doc """
  Plan a batch (§3.5): `brand_id`, `template_id`, `brew_on`, `volume_bbl`,
  `brew_two_days`, `tank_ids` (one per vessel, in order; nil or missing =
  Unassigned) and `pencilled` (D49: pencilled in, not scheduled). The template must be active and complete
  (`:template_incomplete`); each tank active (`:tank_invalid`).

  Copies every template entry with `due_on` = brew day + its day; a two-day
  brew names the first Brew day "1 of 2" and adds "2 of 2" the next day,
  linked from it. A tank whose exit is a full Package with no CIP & Sanitize
  gets one on the Package day, linked from it (plan decision 3).

  `{:ok, {batch, renumbered}}`.
  """
  def plan(attrs) do
    attrs = stringify(attrs)

    types = %{
      brand_id: :integer,
      template_id: :integer,
      brew_on: :date,
      volume_bbl: :decimal,
      brew_two_days: :boolean,
      pencilled: :boolean
    }

    changeset =
      {%{brew_two_days: false, pencilled: false}, types}
      |> Changeset.cast(attrs, Map.keys(types))
      |> Changeset.validate_required([:brand_id], message: "Pick a brand.")
      |> Changeset.validate_required([:template_id], message: "Pick a template.")
      |> Changeset.validate_required([:brew_on], message: "Pick the brew day.")
      |> Changeset.validate_required([:volume_bbl], message: "Enter the volume.")
      |> validate_volume()
      |> Changeset.validate_change(:brand_id, fn :brand_id, id ->
        case Repo.get(Brand, id) do
          %Brand{status: status} when status != "retired" -> []
          _ -> [brand_id: "Pick a brand."]
        end
      end)

    with {:ok, fields} <- Changeset.apply_action(changeset, :insert) do
      Repo.transaction(fn ->
        template = plannable_template!(fields.template_id)

        # D67 §4.2: the recipe named, else the brand's default.
        recipe =
          %Batch{
            brand_id: fields.brand_id,
            status: "planned",
            volume_bbl: fields.volume_bbl,
            brew_two_days: fields.brew_two_days
          }
          |> BatchRecipe.resolve(attrs, new: true)
          |> ok_or_rollback()

        vessels = template.steps |> Enum.map(& &1.vessel_index) |> Enum.max(fn -> 0 end)
        tanks = tank_ids!(attrs["tank_ids"], vessels)

        {batch, renumbered} =
          with_renumbering(fn ->
            batch =
              Repo.insert!(%Batch{
                brand_id: fields.brand_id,
                template_id: template.id,
                status: "planned",
                volume_bbl: fields.volume_bbl,
                brew_two_days: fields.brew_two_days,
                pencilled: fields.pencilled,
                recipe_version_id: recipe.recipe_version_id,
                turns: recipe.turns,
                day_one_turns: recipe.day_one_turns
              })

            for k <- 0..vessels,
                do:
                  Repo.insert!(%BatchVessel{
                    batch_id: batch.id,
                    vessel_index: k,
                    tank_id: tanks[k]
                  })

            copy_steps!(batch, template, fields.brew_on, fields.brew_two_days)
            # D66: a row per turn.
            RockcutApi.Production.BrewTurns.sync!(batch)
            # D48 DEV QA N1: no tank twice in a row among the tanks picked.
            RockcutApi.Production.BatchChanges.no_tank_twice!(batch, :all)
            batch
          end)

        {batch, renumbered}
      end)
    end
  end

  ## Pencilled or scheduled (D49 §3.12b)

  @doc """
  Schedule a pencilled batch (a part: its whole split): it gets the next
  P-number by date and its flags count. `{:ok, {batch, renumbered}}`, or
  `:not_planned`. Already scheduled: nothing changes.
  """
  def schedule(%Batch{} = batch), do: set_pencilled(batch, false)

  @doc """
  Pencil in a scheduled planned batch (a part: its whole split): back to an
  X-number. `:step_done` once any step of the split is done.
  """
  def pencil(%Batch{} = batch), do: set_pencilled(batch, true)

  defp set_pencilled(batch, value) do
    Repo.transaction(fn ->
      root = Repo.get!(Batch, batch.split_parent_id || batch.id)

      ids = [
        root.id | Repo.all(from(b in Batch, where: b.split_parent_id == ^root.id, select: b.id))
      ]

      if root.status != "planned", do: Repo.rollback(:not_planned)

      if value and
           Repo.exists?(from(s in Step, where: s.batch_id in ^ids and not is_nil(s.done_on))),
         do: Repo.rollback(:step_done)

      {_, renumbered} =
        with_renumbering(fn ->
          Repo.update_all(from(b in Batch, where: b.id in ^ids and b.pencilled != ^value),
            set: [pencilled: value, updated_at: DateTime.utc_now() |> DateTime.truncate(:second)]
          )
        end)

      {Repo.get!(Batch, batch.id), renumbered}
    end)
  end

  defp validate_volume(changeset) do
    Changeset.validate_change(changeset, :volume_bbl, fn :volume_bbl, v ->
      if volume_ok?(v),
        do: [],
        else: [volume_bbl: "Enter a volume more than 0 and under 10,000 bbl."]
    end)
  end

  defp volume_ok?(%Decimal{} = v),
    do: Decimal.gt?(v, 0) and Decimal.lt?(v, @max_volume)

  defp volume_ok?(_), do: false

  @doc false
  def plannable_template!(id) do
    case Production.get_template(id) do
      %Template{retired_at: nil, issues: []} = t -> t
      %Template{retired_at: nil} -> Repo.rollback(:template_incomplete)
      _ -> Repo.rollback(:not_found)
    end
  end

  # `tank_ids` as a list (vessel order) or a map ("0" => id): each nil or an
  # active tank. Vessels past the template's are refused.
  defp tank_ids!(nil, _vessels), do: %{}

  defp tank_ids!(ids, vessels) do
    pairs =
      cond do
        is_list(ids) -> Enum.with_index(ids, fn id, k -> {k, id} end)
        is_map(ids) -> Enum.map(ids, fn {k, id} -> {to_int(k), id} end)
        true -> Repo.rollback(:tank_invalid)
      end

    Map.new(pairs, fn {k, id} ->
      if not is_integer(k) or k < 0 or k > vessels, do: Repo.rollback(:tank_invalid)
      {k, active_tank_id!(id)}
    end)
  end

  @doc false
  def active_tank_id!(id) do
    case blank_to_nil(id) do
      nil ->
        nil

      id ->
        case to_int(id) && Repo.get(Tank, to_int(id)) do
          %Tank{retired_at: nil, id: id} -> id
          _ -> Repo.rollback(:tank_invalid)
        end
    end
  end

  @doc """
  Copy `template`'s entries into `batch` from `brew_on` (plan, and D48's
  Change template): the steps and links, a two-day brew's "2 of 2", and a
  CIP after a full Package.
  """
  def copy_steps!(batch, template, brew_on, two_days) do
    ids =
      Map.new(template.steps, fn %TemplateStep{} = s ->
        brew? = Steps.behavior(%Step{step_type: s.step_type}) == "brew"

        step =
          Repo.insert!(%Step{
            batch_id: batch.id,
            step_type_id: s.step_type_id,
            phase_id: s.phase_id,
            vessel_index: s.vessel_index,
            detail: if(brew? and two_days, do: "1 of 2", else: s.detail),
            temperature: s.temperature,
            split_method: s.split_method,
            cip_method: s.cip_method,
            package_partial: s.package_partial,
            notes: s.notes,
            on_task_list: s.on_task_list,
            position: s.position,
            due_on: Date.add(brew_on, s.day_offset),
            template_step_id: s.id,
            ramp_group: s.ramp_group,
            retest_days: s.retest_days,
            pre_brew: s.day_offset < 0
          })

        {s.id, step}
      end)

    for l <- template.links do
      insert_link!(ids[l.from_step_id].id, ids[l.to_step_id].id, l.default_answer)
    end

    steps = Map.values(ids) |> Repo.preload(:step_type)

    if two_days do
      first = Enum.find(steps, &(Steps.behavior(&1) == "brew"))

      second =
        Repo.insert!(%Step{
          batch_id: batch.id,
          step_type_id: first.step_type_id,
          vessel_index: 0,
          detail: "2 of 2",
          temperature: first.temperature,
          on_task_list: first.on_task_list,
          position: first.position + 1,
          due_on: Date.add(first.due_on, 1)
        })

      insert_link!(first.id, second.id, "move_all")
    end

    add_package_cips!(batch, steps)
  end

  # Plan decision 3: a tank whose exit is a full Package and that has no CIP
  # & Sanitize gets one on the Package day, linked from it.
  defp add_package_cips!(batch, steps) do
    cip = Repo.one!(from(t in StepType, where: t.behavior == "cip", order_by: t.id, limit: 1))

    steps
    |> Enum.group_by(& &1.vessel_index)
    |> Enum.each(fn {k, in_tank} ->
      behaviors = Enum.map(in_tank, &Steps.behavior/1)

      package =
        in_tank
        |> Enum.filter(&(Steps.behavior(&1) == "package" and not &1.package_partial))
        |> Enum.max_by(& &1.due_on, Date, fn -> nil end)

      if package && "cip" not in behaviors do
        step =
          Repo.insert!(%Step{
            batch_id: batch.id,
            step_type_id: cip.id,
            vessel_index: k,
            on_task_list: cip.on_task_list,
            position: package.position + 1,
            due_on: package.due_on
          })

        insert_link!(package.id, step.id, "move_all")
      end
    end)
  end

  defp insert_link!(from_id, to_id, answer) do
    Repo.insert!(%StepLink{from_step_id: from_id, to_step_id: to_id, default_answer: answer})
  end

  ## Changing

  @doc """
  D64 Stop 4: nil, or `{:batch_has_yeast, label}` for the first of
  `batch_ids` with yeast pitched into it or harvested from it
  (`Yeast.Generations.batches_with_yeast/1`): a delete is refused before it
  starts, and nothing changes.
  """
  def yeast_blocked(batch_ids) do
    # D66 (LEAD 2): yeast added by hand "from a batch" names the brink record.
    case source_record(batch_ids) do
      nil -> pitched_or_harvested(batch_ids)
      found -> found
    end
  end

  defp source_record(batch_ids) do
    Repo.one(
      from h in RockcutApi.Yeast.Harvest,
        join: b in assoc(h, :brink),
        join: e in RockcutApi.Yeast.Entry,
        on: e.harvest_id == h.id and e.kind in ["harvested"],
        where: h.source_batch_id in ^batch_ids and h.status != "voided",
        order_by: [e.occurred_on, e.id],
        limit: 1,
        select: {h.source_batch_id, b.name, e.occurred_on}
    )
    |> case do
      nil ->
        nil

      {id, brink, on} ->
        batch = Repo.get!(Batch, id) |> Repo.preload([:brand, :split_parent])
        {:batch_yeast_source, String.trim(label(batch, p_numbers())), brink, on}
    end
  end

  defp pitched_or_harvested(batch_ids) do
    held = RockcutApi.Yeast.Generations.batches_with_yeast(batch_ids)

    case Enum.find(batch_ids, &MapSet.member?(held, &1)) do
      nil -> stock_used(batch_ids)
      id -> {:batch_has_yeast, batch_label(id)}
    end
  end

  # D66 local QA gap 19: other stock movements naming a batch (brew-day
  # check-offs, or anything else used for it) hold it too, and the refusal
  # says so instead of naming yeast.
  defp stock_used(batch_ids) do
    Repo.all(
      from m in RockcutApi.Ingredients.Movement,
        where: m.batch_id in ^batch_ids,
        group_by: m.batch_id,
        select: {m.batch_id, max(m.brew_turn_check_id)}
    )
    |> Enum.sort_by(fn {id, _} -> Enum.find_index(batch_ids, &(&1 == id)) end)
    |> case do
      [] -> nil
      [{id, nil} | _] -> {:batch_has_stock, batch_label(id)}
      [{id, _check} | _] -> {:batch_has_checks, batch_label(id)}
    end
  end

  defp batch_label(id) do
    batch = Repo.get!(Batch, id) |> Repo.preload([:brand, :split_parent])
    String.trim(label(batch, p_numbers()))
  end

  @doc "The refusal's sentence."
  def yeast_message({:batch_has_yeast, label}),
    do: "#{label} has yeast pitched into it or harvested from it. Remove those first."

  def yeast_message({:batch_has_checks, label}),
    do: "#{label} has ingredients checked off on brew day. Un-check them on its turns first."

  def yeast_message({:batch_has_stock, label}),
    do: "#{label} has stock used from inventory for it. Remove those movements first."

  def yeast_message({:batch_yeast_source, label, brink, on}),
    do:
      "#{label} is where the yeast added to #{brink} on #{on.month}/#{on.day} came from. " <>
        "Remove that record from #{brink}'s History first."

  @doc "`yeast_blocked/1` inside a transaction: rolls it back with the refusal."
  def yeast_blocked!(batch_ids) do
    if reason = yeast_blocked(batch_ids), do: Repo.rollback(reason)
    :ok
  end

  @doc """
  Delete a planned batch with its steps, links and vessels (`:not_planned`
  once brewed; `:split` while it's split and `:split_part` for a part: Undo
  split first; D64 Stop 4: `{:batch_has_yeast, label}` with yeast pitched
  into it or harvested from it). `{:ok, renumbered}`.
  """
  def delete_planned(%Batch{split_parent_id: id}) when not is_nil(id), do: {:error, :split_part}

  def delete_planned(%Batch{status: "planned"} = batch) do
    # D48 DEV QA M2: not while it's split.
    if split_parent?(batch) do
      {:error, :split}
    else
      Repo.transaction(fn ->
        yeast_blocked!([batch.id])
        {_, renumbered} = with_renumbering(fn -> Repo.delete!(batch) end)
        renumbered
      end)
    end
  end

  def delete_planned(%Batch{}), do: {:error, :not_planned}

  @doc "Whether `batch` has split parts."
  def split_parent?(%Batch{id: id}),
    do: Repo.exists?(from(b in Batch, where: b.split_parent_id == ^id))

  @doc """
  Move a batch in time by `days`: a planned batch's every step but a
  finished pre-brew one (D56 §3.1, decision 27). A brewed one's (decision
  28): every step but its done Brew days and the steps done before brew day
  by plan (`Steps.before_brew_kind?/2`: pre-brew steps and a pre-brew test's
  retests, finished or not, so none lands on or after brew day). A finished
  step that moves keeps its done day; only its planned day moves. No prompt.
  A split parent whose Split isn't done takes its parts' steps along (D48 DEV
  QA Y1), refused (`:part_done`) while one of them is done.
  `{:ok, %{moved, planned_moved, kept, renumbered}}` (decision 30: `moved`
  unfinished steps, `planned_moved` finished ones' planned days, `kept`
  steps left where they are); `preview: true` (D56 DEV QA) writes nothing,
  refused the same way, `{:ok, {:preview, %{moved, planned_moved, kept}}}`.
  """
  def shift(%Batch{} = batch, days, opts \\ []) do
    case to_int(days) do
      d when is_integer(d) and d != 0 and abs(d) <= @max_shift ->
        Repo.transaction(fn ->
          steps = Repo.all(from(s in Step, where: s.batch_id == ^batch.id, preload: :step_type))

          # D56 §3.1: a finished pre-brew step stays put, even on a planned batch.
          brew = Parts.first_brew(steps)

          # Decision 22: pre-brew as planned, not by date.
          pre_brew_done? = &(&1.pre_brew and &1.done_on != nil)
          by_id = Map.new(steps, &{&1.id, &1})

          # Decision 28: on a brewed batch, the done Brew days and what's done
          # before brew day by plan stay; the rest moves.
          stays? =
            if batch.status == "planned",
              do: pre_brew_done?,
              else:
                &((&1.done_on != nil and Steps.behavior(&1) == "brew") or
                    Steps.before_brew_kind?(by_id, &1))

          {open, done} = Enum.split_with(steps, &(not stays?.(&1)))

          # D56 decision 21 (DEV gaps 3, 9): brew day not before a
          # finished pre-brew step's done day.
          finished = brew && Enum.find(steps, pre_brew_done?)

          if finished && Enum.any?(open, &(&1.id == brew.id)) &&
               Date.compare(Date.add(brew.due_on, d), finished.done_on) == :lt,
             do:
               Repo.rollback(
                 {:before_brew_day, {:pre_brew_done, Steps.name(finished), finished.done_on}}
               )

          # D56 decision 27: the bar drag moves the whole plan, done steps'
          # planned days included, so it may take brew day past a finished
          # step; decision 23 (`Steps.brew_refusal`) isn't applied here.
          open = open ++ carried_parts!(batch, steps)

          # D56 DEV gap 19: a brewed batch's (or its part's) drag obeys the
          # rules every other move does; a planned one's moves brew day with it.
          shift_order!(batch, open, d)

          counts = %{
            moved: Enum.count(open, &is_nil(&1.done_on)),
            planned_moved: Enum.count(open, &(&1.done_on != nil)),
            kept: length(done)
          }

          if opts[:preview], do: Repo.rollback({:preview, counts})

          {_, renumbered} =
            with_renumbering(fn ->
              for s <- open,
                  do: s |> Changeset.change(due_on: Date.add(s.due_on, d)) |> Repo.update!()
            end)

          Map.put(counts, :renumbered, renumbered)
        end)
        |> case do
          {:error, {:preview, preview}} -> {:ok, {:preview, preview}}
          other -> other
        end

      _ ->
        {:error, :days_invalid}
    end
  end

  # D56 DEV gap 19: the steps `open` moved by `d` days, once the batch (a
  # part: its parent) is brewed. A part's step can't
  # land before its parent's Split (`:before_split`), and one that isn't
  # plain or custom can't newly land before the first Brew day (decision
  # 13, `{:not_before_brew, kind}`; a "2 of 2": `:second_brew`).
  defp shift_order!(batch, open, d) do
    root = batch.split_parent_id || batch.id
    if Repo.get!(Batch, root).status != "planned", do: shift_order!(root, batch, open, d)
  end

  defp shift_order!(root, batch, open, d) do
    tree =
      Repo.all(from(s in Step, where: s.batch_id == ^root, preload: :step_type))

    brew = Parts.first_brew(tree)
    split = if batch.split_parent_id, do: Enum.find(tree, &(Steps.behavior(&1) == "split"))
    before? = &(Date.compare(&1, &2) == :lt)

    # D66 Stop 0 (5910): only unfinished steps can refuse; a finished one's
    # planned day moves with the drag (decision 28 keeps its done day).
    for s <- open, s.id != (brew && brew.id), is_nil(s.done_on) do
      to = Date.add(s.due_on, d)

      cond do
        split != nil and before?.(to, split.due_on) and not before?.(s.due_on, split.due_on) ->
          Repo.rollback(:before_split)

        brew != nil and before?.(to, brew.due_on) and not before?.(s.due_on, brew.due_on) and
            not Steps.pre_brew_kind?(s) ->
          Repo.rollback(
            {:not_before_brew,
             if(Steps.behavior(s) == "brew", do: :second_brew, else: kind_name(s))}
          )

        true ->
          :ok
      end
    end
  end

  # "Set temp", "Brew day", "phase marker": as `Steps.refusal/1` words them.
  defp kind_name(%Step{step_type: %StepType{name: name}}), do: name
  defp kind_name(_), do: "phase marker"

  # A split parent's parts' steps, while its Split isn't done (D48 DEV QA Y1).
  defp carried_parts!(batch, steps) do
    split = Enum.find(steps, &(Steps.behavior(&1) == "split"))

    if split && is_nil(split.done_on) do
      parts =
        Repo.all(
          from(s in Step, where: s.batch_id in subquery(parts_q(batch)), preload: :step_type)
        )

      case Enum.find(parts, & &1.done_on) do
        nil ->
          parts

        step ->
          part = Repo.get!(Batch, step.batch_id) |> Repo.preload(:brand)

          Repo.rollback(
            {:part_done, label(part, p_numbers()), Steps.name(Repo.preload(step, :phase))}
          )
      end
    else
      []
    end
  end

  defp parts_q(%Batch{id: id}),
    do: from(b in Batch, where: b.split_parent_id == ^id, select: b.id)

  @doc """
  Put vessel `index` of `batch` in `tank_id` (nil = Unassigned); only that
  part changes. `:not_found` for a vessel the batch doesn't have,
  `:tank_invalid` for a retired or unknown tank, and `same_tank` when it
  would be the tank before or after it (`BatchChanges.no_tank_twice!/3`;
  D48 DEV QA N1, checked on the vessels after the change). On a split, the
  parent's tanks and the staying part's first one are locked (`:split`), and
  a part's change is checked over the whole tree
  (`BatchChanges.no_tree_twice!/3`; fix cycle 4).
  """
  def set_vessel_tank(%Batch{} = batch, index, tank_id) do
    Repo.transaction(fn ->
      vessel =
        Repo.get_by(BatchVessel, batch_id: batch.id, vessel_index: to_int(index) || -1) ||
          Repo.rollback(:not_found)

      # D48 DEV QA fix cycle 4 (X2, Matt): locked while split, else checked
      # over the whole tree.
      RockcutApi.Production.BatchChanges.unlocked!(batch, vessel.vessel_index)
      vessel = vessel |> Changeset.change(tank_id: active_tank_id!(tank_id)) |> Repo.update!()
      k = vessel.vessel_index
      RockcutApi.Production.BatchChanges.no_tree_twice!(batch, [k, k + 1], k)
      vessel
    end)
  end

  @doc """
  Change `volume_bbl` (`:volume_invalid`) and, once brewed, `batch_number`
  (`check_number/2`'s errors; a planned batch's is `:not_brewed`), and
  (D67 §4.2) the recipe: `recipe_version_id`, `turns`, `day_one_turns`
  (`BatchRecipe.resolve/3`; 422 sentences). Options: `brand_changed: true`
  after a brand change (the new brand's default recipe unless named),
  `actor` (who the History lines are by).
  """
  def update(%Batch{} = batch, attrs, opts \\ []) do
    attrs = stringify(attrs)

    Repo.transaction(fn ->
      changes =
        Enum.reduce(attrs, %{}, fn
          {"volume_bbl", v}, acc ->
            # D48 DEV QA minor 6, N3: the parts' volumes add up to the parent's.
            if batch.split_parent_id || split_parent?(batch), do: Repo.rollback(:split)

            case Decimal.cast(v) do
              {:ok, d} ->
                if volume_ok?(d),
                  do: Map.put(acc, :volume_bbl, d),
                  else: Repo.rollback(:volume_invalid)

              :error ->
                Repo.rollback(:volume_invalid)
            end

          {"batch_number", raw}, acc ->
            # D48: a part's number is its parent's.
            if batch.split_parent_id, do: Repo.rollback(:split_part)
            if batch.status == "planned", do: Repo.rollback(:not_brewed)

            case check_number(raw, batch) do
              {:ok, n} -> Map.put(acc, :batch_number, n)
              {:error, reason} -> Repo.rollback(reason)
            end

          _, acc ->
            acc
        end)

      batch = batch |> Changeset.change(changes) |> Repo.update!()

      # D66 §4.1: the batch dialog's answer to "Replace this batch's own recipe?".
      opts = Keyword.put(opts, :replace_copy, attrs["replace_copy"] in [true, "true"])
      set_recipe!(batch, Map.take(attrs, BatchRecipe.fields()), opts)
    end)
  end

  @doc """
  D67 §4.2: set `batch`'s recipe fields from `attrs` (`BatchRecipe.resolve/3`)
  with their History lines (`actor:`). `{:ok, batch}` or a 422.
  """
  def set_recipe(%Batch{} = batch, attrs, opts \\ []) do
    case BatchRecipe.resolve(batch, attrs, brand_changed: opts[:brand_changed]) do
      {:ok, _} -> {:ok, set_recipe!(batch, attrs, opts)}
      error -> error
    end
  end

  # The recipe fields after the write, with their History lines.
  defp set_recipe!(batch, attrs, opts) do
    recipe =
      batch
      |> BatchRecipe.resolve(attrs, brand_changed: opts[:brand_changed])
      |> ok_or_rollback()

    before = Map.take(batch, [:recipe_version_id, :turns, :day_one_turns, :brew_two_days])

    if Map.take(before, Map.keys(recipe)) == recipe do
      batch
    else
      lines = BatchRecipe.history(before, Map.merge(before, recipe))

      changed_version? =
        Map.get(recipe, :recipe_version_id, before.recipe_version_id) != before.recipe_version_id

      if changed_version?, do: replace_own_recipe!(batch, opts)

      batch = batch |> Changeset.change(recipe) |> Repo.update!()
      BatchHistory.add!(batch.id, lines, opts[:actor])

      # D67 Stop 5: substitutions name the old version's lines.
      if changed_version?,
        do: RockcutApi.Production.Substitutions.clear!(batch.id, opts[:actor])

      # D66: the turn rows follow the turns (a started turn is never dropped).
      RockcutApi.Production.BrewTurns.sync!(batch)
      batch
    end
  end

  # D66 §4.1, L16: a batch with its own copy of its recipe asks first
  # (`replace_copy`, else `:replace_own_recipe`). Turns that have started keep
  # the old recipe (it becomes their own pick); the old copy goes unless such
  # a turn still reads it. Turns with their own pick keep it.
  defp replace_own_recipe!(%Batch{recipe_version_id: nil}, _opts), do: :ok

  defp replace_own_recipe!(%Batch{} = batch, opts) do
    alias RockcutApi.Brewing.BrewTurn
    alias RockcutApi.Production.BatchCopy

    old = batch.recipe_version_id

    if BatchCopy.copied?(batch.id, old) and !opts[:replace_copy],
      do: Repo.rollback(:replace_own_recipe)

    started =
      from(t in BrewTurn,
        where:
          t.batch_id == ^batch.id and is_nil(t.recipe_version_id) and
            t.status != "not_started"
      )

    kept = Repo.update_all(started, set: [recipe_version_id: old]) |> elem(0)

    still_read =
      kept > 0 or
        Repo.exists?(
          from(t in BrewTurn, where: t.batch_id == ^batch.id and t.recipe_version_id == ^old)
        )

    unless still_read, do: BatchCopy.drop_copies!(batch.id, [old])
    :ok
  end

  @doc false
  def replace_own_recipe_sentence, do: "Replace this batch's own recipe? Its changes are lost."

  defp ok_or_rollback({:ok, value}), do: value
  defp ok_or_rollback({:error, reason}), do: Repo.rollback(reason)

  ## Versions (D67 QA gap 8)

  @stale "Someone changed this batch since you opened it. Its current values are shown; make your change again."

  @doc """
  D67 QA gap 8: the batch dialog's, Edit batch's and Set volume's writes send
  back the `lock_version` they opened. `:ok` when it's the batch's version now
  (read inside the write's transaction) or none was sent; else
  `{:error, {:conflict, sentence}}` (409). Drags, moves, check-offs, the
  substitute fix and Undo don't send one, but every batch write bumps it
  (`bump_versions!/1`: `Undo.track/4` after each schedule write, Undo after
  it restores, the old Edit Batch, Publish → Move batches).
  """
  def check_version(batch_id, given) do
    case parse_version(given) do
      nil ->
        :ok

      :invalid ->
        {:error, {:invalid, %{lock_version: ["is invalid"]}}}

      version ->
        now = Repo.one(from(b in Batch, where: b.id == ^batch_id, select: b.lock_version))
        if now == version, do: :ok, else: {:error, {:conflict, @stale}}
    end
  end

  @doc "The stale-save sentence (409)."
  def stale_message, do: @stale

  defp parse_version(nil), do: nil
  defp parse_version(v) when is_integer(v), do: v

  defp parse_version(v) when is_binary(v) do
    case Integer.parse(String.trim(v)) do
      {i, ""} -> i
      _ -> :invalid
    end
  end

  defp parse_version(_), do: :invalid

  @doc "Add 1 to the `lock_version` of the batches `ids` (inside the caller's transaction)."
  def bump_versions!([]), do: :ok

  def bump_versions!(ids) do
    Repo.update_all(from(b in Batch, where: b.id in ^Enum.uniq(ids)), inc: [lock_version: 1])
    :ok
  end

  ## Helpers

  defp brand_names([]), do: %{}

  defp brand_names(batch_ids) do
    Repo.all(
      from(b in Batch,
        join: br in Brand,
        on: br.id == b.brand_id,
        where: b.id in ^batch_ids,
        select: {b.id, br.name}
      )
    )
    |> Map.new()
  end

  defp stringify(attrs), do: Map.new(attrs, fn {k, v} -> {to_string(k), v} end)

  defp blank_to_nil(nil), do: nil
  defp blank_to_nil(""), do: nil
  defp blank_to_nil(v), do: v

  @doc false
  def to_int(i) when is_integer(i), do: i

  def to_int(s) when is_binary(s) do
    case Integer.parse(s) do
      {i, ""} -> i
      _ -> nil
    end
  end

  def to_int(_), do: nil
end
