defmodule RockcutApi.Production.Schedule do
  @moduledoc """
  D47 §3.15: the Gantt's one request. `load/3` returns the active tanks
  (with their out-of-service periods), every phase and step type (retired
  ones too, so old steps keep their names and colors), the scheduled batches
  whose steps reach into the range (with vessels, steps and links), the
  standalone CIPs in it, the Brewery members (assignee pickers), the
  P-numbers and the next batch number, each tank's status line and the
  flags, and the tanks' clean / dirty marks (D48), and the done Sanitize
  steps that found their tank dirty (D49 §3.12a), and planned need (D67
  §5, `Planning.need/1`: every planned batch, not only those in range).

  Everything is loaded in a fixed number of queries, whatever the range.
  `batches/1` loads given batches the same way, for write responses.
  """
  import Ecto.Query, only: [from: 2]

  alias RockcutApi.{Production, Repo}
  alias RockcutApi.Accounts.{Department, Membership, User}
  alias RockcutApi.Brewing.Batch

  alias RockcutApi.Production.{
    BatchVessel,
    Batches,
    ConditionMarks,
    Flags,
    Parts,
    ReadTiming,
    Signoffs,
    Step,
    StepLink,
    TankStatus
  }

  # Days in the range, both ends included (the UI's "7 to 730 days").
  @min_days 7
  @max_days 730

  # Tank status and flags look past the view: every batch still going, and
  # what happened in the last 180 days (a tank emptied or cleaned then).
  @history_days 180

  @doc """
  The schedule from `from` to `to` (dates, 7 to 730 days with both ends
  included: `:range_invalid` otherwise) as seen on `today`: also each active tank's
  `statuses` (`TankStatus`) and the `flags` (`Flags`, with sign-offs),
  worked out over the range and every batch still going.
  """
  def load(%Date{} = from, %Date{} = to, %Date{} = today) do
    days = Date.diff(to, from) + 1

    if days < @min_days or days > @max_days do
      {:error, :range_invalid}
    else
      # D71 (probe 9): one transaction, so every query sees the same moment. On
      # one SQLite connection another request's write could otherwise run between
      # two reads (a batch deleted after its vessels were read and before its
      # steps: a part with no start, and Flags raised). The write waits instead.
      Repo.transaction(fn -> read(from, to, today) end)
    end
  end

  defp read(from, to, today) do
    since = Date.add(today, -@history_days)

    in_range =
      t(:in_range, fn ->
        Repo.all(
          from(s in Step,
            where: not is_nil(s.batch_id),
            group_by: s.batch_id,
            having: min(s.due_on) <= ^to and max(s.due_on) >= ^from,
            select: s.batch_id
          )
        )
      end)

    going =
      t(:going, fn ->
        Repo.all(
          from(s in Step,
            join: b in Batch,
            on: b.id == s.batch_id,
            group_by: s.batch_id,
            having: max(s.due_on) >= ^since or fragment("max(?) != 'completed'", b.status),
            select: s.batch_id
          )
        )
      end)

    pnums = t(:p_numbers, fn -> Batches.p_numbers() end)
    # D67 §5: planned need, in the same transaction as the flags will read it (Stop 5).
    need =
      t(:need, fn ->
        RockcutApi.Planning.need(today: today, p_numbers: pnums, readiness: true)
      end)

    # Stop 5: "(2 packs on order)" on a shortage flag (one query, short items only).
    on_order = t(:on_order, fn -> short_on_order(need) end)
    entries = t(:batches, fn -> batches(Enum.uniq(in_range ++ going), pnums) end)
    shown = MapSet.new(in_range)

    cips =
      t(:cips, fn ->
        Repo.all(
          from(s in Step,
            where: is_nil(s.batch_id) and (s.due_on >= ^since or is_nil(s.done_on)),
            order_by: [s.due_on, s.id],
            preload: [:step_type, :phase, :assignee, :done_by, :done_on_device]
          )
        )
      end)

    tanks = t(:tanks, fn -> Production.list_tanks() |> Enum.filter(&is_nil(&1.retired_at)) end)
    phases = t(:phases, fn -> Production.list_phases() end)
    step_types = t(:step_types, fn -> Production.list_step_types() end)
    parts = t(:parts, fn -> Parts.build(entries) end)
    marks = t(:marks, fn -> ConditionMarks.list() end)
    signoffs = t(:signoffs, fn -> Signoffs.list() end)

    %{
      from: from,
      to: to,
      today: today,
      tanks: tanks,
      phases: phases,
      step_types: step_types,
      batches: Enum.filter(entries, &MapSet.member?(shown, &1.batch.id)),
      cips:
        Enum.filter(
          cips,
          &(Date.compare(&1.due_on, from) != :lt and Date.compare(&1.due_on, to) != :gt)
        ),
      statuses: t(:statuses, fn -> statuses(tanks, parts, cips, marks, today, phases) end),
      flags:
        t(:flags, fn ->
          Flags.compute(
            %{
              parts: parts,
              cips: cips,
              marks: marks,
              tanks: tanks,
              today: today,
              need: need,
              on_order: on_order
            },
            signoffs
          )
        end),
      marks: marks,
      sanitize_on_dirty: t(:sanitize, fn -> sanitize_on_dirty(tanks, parts, cips, marks) end),
      p_numbers: pnums,
      need: need,
      next_batch_number: t(:next_number, fn -> Batches.next_batch_number() end),
      brewers: t(:brewers, fn -> brewers() end)
    }
  end

  @doc """
  `Reorder.on_order/1` over the products of the items some batch is short
  of, for the shortage flag's "(2 packs on order)"; no query when nothing
  is short. D69 Stop 7: the Brewery board's warning cards read it too.
  """
  def short_on_order(need) do
    ids =
      for e <- need.entries,
          Decimal.gt?(e.short, 0),
          pid <- need.item_info |> Map.get(e.item, %{}) |> Map.get(:product_ids, []),
          uniq: true,
          do: pid

    if ids == [], do: %{}, else: RockcutApi.Ingredients.Reorder.on_order(ids)
  end

  # D67 Stop 0: a named part of the read, timed when ReadTiming is on.
  defp t(name, fun), do: ReadTiming.part(name, fun)

  defp statuses(tanks, parts, cips, marks, today, phases) do
    parts_by_tank = Enum.group_by(parts, & &1.tank_id)
    cips_by_tank = Enum.group_by(cips, & &1.tank_id)
    marks_by_tank = Enum.group_by(marks, & &1.tank_id)
    names = Map.new(phases, &{&1.id, &1.name})

    Enum.map(tanks, fn t ->
      TankStatus.for(
        t,
        Map.get(parts_by_tank, t.id, []),
        Map.get(cips_by_tank, t.id, []),
        today,
        names,
        Map.get(marks_by_tank, t.id, [])
      )
    end)
  end

  # D49 §3.12a: the ids of done Sanitize steps done on a dirty tank ("The
  # tank was dirty: run a CIP first."), from each tank's timeline.
  defp sanitize_on_dirty(tanks, parts, cips, marks) do
    parts_by_tank = Enum.group_by(parts, & &1.tank_id)
    cips_by_tank = Enum.group_by(cips, & &1.tank_id)
    marks_by_tank = Enum.group_by(marks, & &1.tank_id)

    for t <- tanks,
        step <-
          Map.get(parts_by_tank, t.id, [])
          |> Parts.condition_events(
            Map.get(cips_by_tank, t.id, []),
            Map.get(marks_by_tank, t.id, [])
          )
          |> Parts.condition()
          |> elem(1),
        uniq: true,
        do: step.id
  end

  @doc """
  The scheduled batches `ids` with brand, template, vessels, steps (type,
  phase, assignee, done by) and links, each with `p_number` and `label` in
  its virtual fields (`Batch` has none, so this returns
  `%{batch:, origin:, vessels:, steps:, links:, p_number:, label:}` maps;
  `origin` is a split part's parent's Split step and first Brew day), by first
  step date.
  """
  def batches(ids, pnums \\ nil) do
    ids = Enum.uniq(ids)
    pnums = pnums || Batches.p_numbers()

    batches =
      Repo.all(
        from(b in Batch,
          where: b.id in ^ids,
          preload: [
            :brand,
            :template,
            recipe_version: :recipe,
            split_parent: [recipe_version: :recipe]
          ]
        )
      )

    vessels =
      Repo.all(from(v in BatchVessel, where: v.batch_id in ^ids, order_by: v.vessel_index))
      |> Enum.group_by(& &1.batch_id)

    steps =
      Repo.all(
        from(s in Step,
          where: s.batch_id in ^ids,
          order_by: [s.due_on, s.position, s.id],
          preload: [:step_type, :phase, :assignee, :done_by, :done_on_device]
        )
      )
      |> Enum.group_by(& &1.batch_id)

    batch_of = for {batch_id, list} <- steps, s <- list, into: %{}, do: {s.id, batch_id}
    step_ids = Map.keys(batch_of)

    links =
      Repo.all(from(l in StepLink, where: l.from_step_id in ^step_ids, order_by: l.id))
      |> Enum.group_by(&batch_of[&1.from_step_id])

    origins = origins(batches)
    # D66 Stop 4 (L3): Yeast source needed on the bar, one grouped query.
    yeast_needed = RockcutApi.Production.TurnPitches.source_needed_ids(ids)

    batches
    |> Enum.filter(&Map.has_key?(vessels, &1.id))
    |> Enum.map(fn b ->
      %{
        batch: b,
        origin: origins[b.id],
        p_number: pnums[b.id],
        label: Batches.label(b, pnums),
        vessels: vessels[b.id],
        steps: Map.get(steps, b.id, []),
        links: Map.get(links, b.id, []),
        yeast_source_needed: MapSet.member?(yeast_needed, b.id)
      }
    end)
    |> Enum.sort_by(fn %{batch: b, steps: s} ->
      {s |> Enum.map(&Date.to_gregorian_days(&1.due_on)) |> Enum.min(fn -> 0 end), b.id}
    end)
  end

  # D48: where each split part comes from: its parent's Split step (what
  # fills the part), first Brew day (its days count from there), and steps
  # and links (its phase and temperature so far).
  defp origins(batches) do
    parents = for b <- batches, b.split_parent_id, uniq: true, do: b.split_parent_id

    if parents == [] do
      %{}
    else
      parent_steps = Repo.all(from(s in Step, where: s.batch_id in ^parents, preload: :step_type))
      by_parent = Enum.group_by(parent_steps, & &1.batch_id)
      batch_of = Map.new(parent_steps, &{&1.id, &1.batch_id})
      ids = Map.keys(batch_of)

      links =
        Repo.all(from(l in StepLink, where: l.from_step_id in ^ids))
        |> Enum.group_by(&batch_of[&1.from_step_id])

      for b <- batches, b.split_parent_id, into: %{} do
        steps = Map.get(by_parent, b.split_parent_id, [])

        split =
          steps
          |> Enum.filter(&(Parts.behavior(&1) == "split"))
          |> Enum.min_by(&Parts.order/1, fn -> nil end)

        {b.id,
         %{
           fill: split,
           first_brew: Parts.first_brew(steps),
           steps: steps,
           links: Map.get(links, b.split_parent_id, [])
         }}
      end
    end
  end

  @doc "The Brewery's active people, by name: who steps can be assigned to."
  def brewers do
    Repo.all(
      from(u in User,
        join: m in Membership,
        on: m.user_id == u.id,
        join: d in Department,
        on: d.id == m.department_id,
        # authz-boundary: data invariant (the assignable people, as Authz.can_take_task?/2)
        where: d.key == "brewery" and u.active and u.kind == "person",
        distinct: true,
        order_by: u.name,
        select: %{id: u.id, name: u.name}
      )
    )
  end
end
