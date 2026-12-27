defmodule RockcutApi.Fermentation.Links do
  @moduledoc """
  D69 §5.1 (decision 3, L4–L7): a batch's dry hop and fermenter lines tied
  to its **addition steps** (types with the `addition` behavior).

    * A link is per batch, **recipe day** and **kind** (`dry_hop` /
      `other`): it covers every turn, version set and turn value at once.
    * **Effective day:** a linked line's day is its step's due day; an
      unlinked line's is its recipe day (first brew day + `day`). Days count
      from the first brew day (L2).
    * `sync!/1` **fills gaps only**: for each recipe day and kind with
      lines and no link, it links the batch's addition step due on that day
      (first brew day + recipe day). With more than one, the one whose type
      name matches the kind (a dry hop to PDH / FDH / Dry hop, any other to
      Addition / Amylo / Fining), then the first by time (L4). With none
      the lines stay unlinked ("Not on the Gantt", L5).
    * **Moving a step never re-links** (decision 3): the link follows the
      step, so its lines and their need move with it (L6). A deleted step
      deletes its links (the foreign key); the lines fall back to their
      recipe day until a step on that day is added.
    * **Split parts** (L13) have their own steps and links; a parent with
      parts has no lines of its own (`Fermentation.Lines`).

  `sync!/1` runs where `TaskLink.sync!/1` does (`Undo.track/4` and Undo,
  every schedule write, splits and recipe changes included), after brew-day
  turn changes, and after a batch's copy of its recipe changes.
  """
  import Ecto.Query

  alias RockcutApi.Repo
  alias RockcutApi.Brewing.Batch
  alias RockcutApi.Fermentation.{Link, Lines}
  alias RockcutApi.Production.{Parts, Step, StepType}

  @dry_hop_names ["pdh", "fdh", "dry hop"]
  @other_names ["addition", "amylo", "fining"]

  @doc """
  Fill the link gaps of the batches `batch_ids` (and of the parts of any of
  them). Cheap when a batch has no unlinked addition step: one query.
  """
  def sync!(batch_ids) when is_list(batch_ids) do
    ids = batch_ids |> Enum.reject(&is_nil/1) |> Enum.uniq()

    if ids == [] do
      :ok
    else
      ids = Enum.uniq(ids ++ parts_of(ids))

      for id <- candidates(ids), batch = Repo.get(Batch, id), batch != nil do
        sync_batch!(batch)
      end

      :ok
    end
  end

  def sync!(batch_id), do: sync!([batch_id])

  # The batches with an addition step that isn't linked yet.
  defp candidates(ids) do
    Repo.all(
      from(s in Step,
        join: t in StepType,
        on: t.id == s.step_type_id,
        left_join: l in Link,
        on: l.production_step_id == s.id,
        where: s.batch_id in ^ids and t.behavior == "addition" and is_nil(l.id),
        distinct: true,
        select: s.batch_id
      )
    )
  end

  defp parts_of(ids),
    do: Repo.all(from(b in Batch, where: b.split_parent_id in ^ids, select: b.id))

  defp sync_batch!(%Batch{} = batch) do
    case first_brew_on(batch) do
      nil ->
        :ok

      brew_on ->
        linked =
          Repo.all(
            from(l in Link, where: l.batch_id == ^batch.id, select: {l.recipe_day, l.kind})
          )
          |> MapSet.new()

        gaps =
          batch
          |> Lines.lines()
          |> Enum.map(&{&1.recipe_day, &1.kind})
          |> Enum.uniq()
          |> Enum.reject(&MapSet.member?(linked, &1))

        if gaps != [] do
          steps = addition_steps(batch.id)
          now = DateTime.utc_now(:second)

          for {day, kind} <- gaps,
              step = pick(steps, Date.add(brew_on, day), kind),
              step != nil do
            Repo.insert!(
              %Link{
                batch_id: batch.id,
                recipe_day: day,
                kind: kind,
                production_step_id: step.id,
                inserted_at: now,
                updated_at: now
              },
              on_conflict: :nothing,
              conflict_target: [:batch_id, :recipe_day, :kind]
            )
          end
        end

        :ok
    end
  end

  @doc """
  D69 Stop 3 (+ Add addition): link `batch`'s (`recipe_day`, `kind`) to the
  addition step due that day (L4's pick) when it has no link yet, even if
  that step is linked to the other kind already. `:ok` either way.
  """
  def link_day!(%Batch{} = batch, recipe_day, kind) do
    with brew_on when not is_nil(brew_on) <- first_brew_on(batch),
         false <-
           Repo.exists?(
             from(l in Link,
               # authz-boundary: data invariant
               where: l.batch_id == ^batch.id and l.recipe_day == ^recipe_day and l.kind == ^kind
             )
           ),
         %Step{} = step <- pick(addition_steps(batch.id), Date.add(brew_on, recipe_day), kind) do
      now = DateTime.utc_now(:second)

      Repo.insert!(
        %Link{
          batch_id: batch.id,
          recipe_day: recipe_day,
          kind: kind,
          production_step_id: step.id,
          inserted_at: now,
          updated_at: now
        },
        on_conflict: :nothing,
        conflict_target: [:batch_id, :recipe_day, :kind]
      )

      :ok
    else
      _ -> :ok
    end
  end

  # L4: the addition step due on `day`; with more than one, the one whose
  # type name matches the kind, then the first by time.
  defp pick(steps, day, kind) do
    names = if kind == "dry_hop", do: @dry_hop_names, else: @other_names

    case Enum.filter(steps, &(&1.due_on == day)) do
      [] ->
        nil

      [one] ->
        one

      many ->
        matching = Enum.filter(many, &(String.downcase(&1.step_type.name) in names))
        hd(if(matching == [], do: many, else: matching))
    end
  end

  defp addition_steps(batch_id) do
    Repo.all(
      from(s in Step,
        join: t in StepType,
        on: t.id == s.step_type_id,
        where: s.batch_id == ^batch_id and t.behavior == "addition",
        order_by: [s.due_on, s.position, s.id],
        preload: [step_type: t]
      )
    )
  end

  @doc "The first brew day of `batch` (a part's: its parent's), nil when it has none."
  def first_brew_on(%Batch{} = batch) do
    root_id = batch.split_parent_id || batch.id
    Map.get(first_brew_on_by_root([root_id]), root_id)
  end

  @doc """
  `%{root_id => first brew day}` for `root_ids` (batches without a split
  parent), in one query: the screen's day 0 (`first_brew_on/1`) and the
  Batches list's and Dashboard's Ferm Start (`ListValues`, QA fix 3 gap 25)
  read it here. A root with no Brew day step is absent.
  """
  def first_brew_on_by_root([]), do: %{}

  def first_brew_on_by_root(root_ids) do
    Repo.all(
      from(s in Step,
        join: t in StepType,
        on: t.id == s.step_type_id,
        where: s.batch_id in ^root_ids and t.behavior == "brew",
        order_by: s.id,
        preload: [step_type: t]
      )
    )
    |> Enum.group_by(& &1.batch_id)
    |> Enum.flat_map(fn {id, steps} ->
      case Parts.first_brew(steps) do
        nil -> []
        step -> [{id, step.due_on}]
      end
    end)
    |> Map.new()
  end

  @doc """
  `%{batch_id => %{{recipe_day, kind} => %{step_id, due_on, done_on, name}}}`
  for `batch_ids`, in one query: where each linked line goes.
  """
  def by_batch([]), do: %{}

  def by_batch(batch_ids) do
    Repo.all(
      from(l in Link,
        join: s in Step,
        on: s.id == l.production_step_id,
        join: t in StepType,
        on: t.id == s.step_type_id,
        where: l.batch_id in ^batch_ids,
        select: {l.batch_id, l.recipe_day, l.kind, s.id, s.due_on, s.done_on, t.name}
      )
    )
    |> Enum.reduce(%{}, fn {b, day, kind, sid, due, done, name}, acc ->
      entry = %{step_id: sid, due_on: due, done_on: done, name: name}
      Map.update(acc, b, %{{day, kind} => entry}, &Map.put(&1, {day, kind}, entry))
    end)
  end

  @doc "The links of `step_ids`: `[%{batch_id, recipe_day, kind, step_id}]`."
  def of_steps([]), do: []

  def of_steps(step_ids) do
    Repo.all(
      from(l in Link,
        where: l.production_step_id in ^step_ids,
        order_by: [l.recipe_day, l.kind],
        select: %{
          batch_id: l.batch_id,
          recipe_day: l.recipe_day,
          kind: l.kind,
          step_id: l.production_step_id
        }
      )
    )
  end

  @doc """
  A line's effective day as a date: its link's step's due day, else first
  brew day + recipe day (nil without a brew day). `links` is one batch's
  `by_batch/1` map.
  """
  def effective_on(links, brew_on, recipe_day, kind) do
    case Map.get(links, {recipe_day, kind}) do
      %{due_on: due} -> due
      nil -> brew_on && Date.add(brew_on, recipe_day)
    end
  end

  @doc "The effective day as days from the first brew day (L2)."
  def effective_day(links, brew_on, recipe_day, kind) do
    case effective_on(links, brew_on, recipe_day, kind) do
      nil -> recipe_day
      on -> Date.diff(on, brew_on)
    end
  end
end
