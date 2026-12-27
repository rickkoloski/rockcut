defmodule RockcutApi.Fermentation.Yeast do
  @moduledoc """
  D69 Stop 4 (spec §8, decisions 21–26, 37; L1, L13, L15): the
  Fermentation screen's **Yeast** stage.

    * `section/4`: PITCH (the brew-day pitches as recorded, the planned
      source, then the batch's Add to pitch rows) and PLUG DUMPS AND
      HARVESTS (one row per Plug dump or Yeast harvest step, in day order,
      a harvest's result from its D64 entry), with the step types + Plug
      dump and + Yeast harvest add.
    * `pitch_form/2`: the Pitch form's sources for Add to pitch (D66's
      brinks with yeast, purchased lots, strains, the planned source),
      dated today; read when the dialog opens.
    * `add_pitch/3`, `correct_pitch/3`, `remove_pitch/3`, `link_pitch/3`:
      Add to pitch, through `Production.TurnPitches` (the same draws, D64's
      generation rules; saved on the batch, not a turn, L15). The pitch ids
      these take are turn-less ones only (`:not_found` for a brew-day
      pitch: the turn screen has those).
    * `add_plug_dump/3` (decision 37): D48's add step (a Plug dump today),
      then its check-off, in the caller's transaction (the controller
      wraps it in `Undo.track/4`, so one Undo takes both back). + Yeast
      harvest is D48's add step and the Harvest dialog (the UI's flow).

  Plug dumps and harvests are Gantt steps: their check-offs are the steps'
  own (`Steps.complete/4`), said in the Log from the step
  (`Fermentation.Screen.log/3`).
  """
  import Ecto.Query

  alias RockcutApi.{Repo, Tasks}
  alias RockcutApi.Accounts.User
  alias RockcutApi.Brewing.Batch
  alias RockcutApi.Fermentation.Checks
  alias RockcutApi.Ingredients.{Product, Products}
  alias RockcutApi.Production.{BatchChanges, PlannedPitch, Step, Steps, StepType, TurnPitches}
  alias RockcutApi.Yeast.Entry

  @open ~w(fermenting conditioning)
  @kinds ~w(plug_dump yeast_harvest)

  ## The stage

  @doc """
  The Yeast stage for `batch` (`root`: its parent when it's a split part,
  whose brew-day pitches it shows; its own Add to pitch rows and steps,
  L13). `own`: the batch's own steps (preloaded).
  """
  def section(%Batch{} = batch, %Batch{} = root, own, brew_on, today \\ Tasks.today()) do
    steps =
      own
      |> Enum.filter(&(Steps.behavior(&1) in @kinds))
      |> Enum.sort_by(&{Date.to_gregorian_days(&1.due_on), &1.position, &1.id})

    harvests = harvests(Enum.map(steps, & &1.id))

    %{
      pitches: Enum.map(TurnPitches.for_batch(root.id), &pitch_json/1),
      added: Enum.map(TurnPitches.added_for_batch(batch.id), &pitch_json/1),
      planned_source: PlannedPitch.json(root, today),
      steps: Enum.map(steps, &step_json(&1, harvests, brew_on, today)),
      types: types()
    }
  end

  @doc "A pitch as the Yeast stage shows it (`TurnPitches.pitch_json/1` with its clock)."
  def pitch_json(p) do
    j = TurnPitches.pitch_json(p)
    local = p.inserted_at && DateTime.shift_zone!(p.inserted_at, zone())

    # The pitch day is a date; the clock is when it was saved, shown only on that day.
    time =
      if local && Date.compare(DateTime.to_date(local), p.pitched_on) == :eq,
        do: Calendar.strftime(local, "%H:%M")

    Map.merge(j, %{lb: fmt(j.lb), quantity: fmt(j.quantity), time: time})
  end

  defp step_json(%Step{} = s, harvests, brew_on, today) do
    done_at = s.completed_at && DateTime.shift_zone!(s.completed_at, zone())

    %{
      id: s.id,
      name: Steps.name(s),
      behavior: Steps.behavior(s),
      batch_id: s.batch_id,
      due_on: s.due_on,
      day: brew_on && Date.diff(s.due_on, brew_on),
      state: state(s, today),
      done_on: s.done_on,
      done_time: done_at && Calendar.strftime(done_at, "%H:%M"),
      done_by: s.done_by && %{id: s.done_by.id, name: s.done_by.name},
      done_device: s.done_on_device && s.done_on_device.name,
      added: s.added,
      detail: s.detail,
      outcome: s.yeast_outcome,
      note: s.yeast_note,
      harvest: Map.get(harvests, s.id)
    }
  end

  defp state(%Step{done_on: %Date{}}, _today), do: "done"

  defp state(%Step{due_on: on}, today) do
    case Date.compare(on, today) do
      :lt -> "overdue"
      :eq -> "due"
      :gt -> "later"
    end
  end

  # Each harvest step's D64 entry: the brink, the weight, the strains and the generation.
  defp harvests([]), do: %{}

  defp harvests(step_ids) do
    entries =
      Repo.all(
        from(e in Entry,
          where: e.production_step_id in ^step_ids and e.kind in ["harvested"],
          order_by: [e.id],
          preload: [harvest: :brink]
        )
      )

    products =
      entries
      |> Enum.flat_map(&(&1.product_ids || []))
      |> Enum.uniq()
      |> then(&Repo.all(from(p in Product, where: p.id in ^&1, preload: [ingredient: :category])))
      |> Map.new(&{&1.id, &1.name || Products.short_name(&1)})

    Map.new(entries, fn e ->
      {e.production_step_id,
       %{
         brink: e.harvest && e.harvest.brink && e.harvest.brink.name,
         lb: fmt(e.quantity_lb),
         strains: Enum.map(e.product_ids || [], &products[&1]),
         generation: e.generation,
         occurred_on: e.occurred_on
       }}
    end)
  end

  defp types do
    types =
      Repo.all(
        from(t in StepType,
          where: t.behavior in ^@kinds and is_nil(t.retired_at),
          order_by: [t.position, t.id]
        )
      )

    %{
      plug_dump: id_of(Enum.find(types, &(&1.behavior == "plug_dump"))),
      yeast_harvest: id_of(Enum.find(types, &(&1.behavior == "yeast_harvest")))
    }
  end

  defp id_of(nil), do: nil
  defp id_of(t), do: t.id

  ## The Pitch form (Add to pitch)

  @doc "The Pitch form's sources for Add to pitch on `batch`, dated `day` (today)."
  def pitch_form(%Batch{} = batch, day \\ Tasks.today()) do
    root = if batch.split_parent_id, do: Repo.get!(Batch, batch.split_parent_id), else: batch
    brew_day = TurnPitches.for_batch(root.id)
    TurnPitches.add_form(root, day, List.first(brew_day))
  end

  ## Writes

  @doc "Add to pitch on `batch` (`TurnPitches.add_to_pitch/3`)."
  def add_pitch(%Batch{} = batch, attrs, %User{} = actor),
    do: TurnPitches.add_to_pitch(batch, attrs, actor)

  @doc "Correct Add to pitch `id` (its amount, day or note)."
  def correct_pitch(id, attrs, actor),
    do: added(id, fn -> TurnPitches.correct(id, attrs, actor) end)

  @doc "Take back Add to pitch `id` (D64's rules)."
  def remove_pitch(id, attrs, actor),
    do: added(id, fn -> TurnPitches.remove(id, attrs, actor) end)

  @doc "Link a source to an Add to pitch with No record."
  def link_pitch(id, attrs, actor), do: added(id, fn -> TurnPitches.link(id, attrs, actor) end)

  @doc "The batch of Add to pitch `id`, nil for any other id."
  def batch_of(id), do: TurnPitches.added_batch_of(id)

  defp added(id, fun) do
    case TurnPitches.added_batch_of(id) do
      %Batch{} -> fun.()
      nil -> {:error, :not_found}
    end
  end

  @doc """
  + Plug dump (decision 37): a Plug dump step added to `batch` on `today`
  (D48's add step: on the Gantt, editable), then checked off by `actor`.
  Run it inside `Undo.track/4`. `{:ok, %{batch_ids, step_id}}`.
  """
  def add_plug_dump(%Batch{} = batch, %User{} = actor, today \\ Tasks.today()) do
    Repo.transaction(fn ->
      batch = Repo.get(Batch, batch.id) || Repo.rollback(:not_found)

      cond do
        batch.status in ["completed", "dumped"] ->
          invalid!("This batch is packaged, so its yeast can't change.")

        Checks.status(batch) not in @open ->
          invalid!("Add a plug dump after Brew day is checked off.")

        true ->
          :ok
      end

      type_id = types().plug_dump || invalid!("There's no Plug dump step type to add.")
      on = Date.to_iso8601(today)

      step_id =
        case BatchChanges.add_step(batch, %{"step_type_id" => type_id, "due_on" => on}) do
          {:ok, %{step_ids: [id]}} -> id
          {:error, reason} -> Repo.rollback(reason)
        end

      case Steps.complete(step_id, %{"done_on" => on}, actor, today: today) do
        {:ok, _} -> %{batch_ids: [batch.id], step_id: step_id}
        {:error, reason} -> Repo.rollback(reason)
      end
    end)
  end

  defp zone, do: RockcutApi.Scheduling.Recurrence.zone()

  defp invalid!(sentence), do: Repo.rollback({:invalid, %{base: [sentence]}})

  defp fmt(nil), do: nil
  defp fmt(%Decimal{} = d), do: d |> Decimal.normalize() |> Decimal.to_string(:normal)
  defp fmt(other), do: other
end
