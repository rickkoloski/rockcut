defmodule RockcutApi.Production.BrewTurns do
  @moduledoc """
  D66 (Stop 1 brief lead decision 1, spec §4.1a): a batch's turn rows.

  **In step with `batches.turns`** (`sync!/1`): every batch with turns (not a
  split's part: the parent brews them) has a `brew_turns` row for each,
  numbered 1…turns. More turns add rows; fewer remove the extra ones, but
  never a turn that has started (refused with a sentence); no recipe (turns
  nil) leaves no unstarted row.

  **A recipe per turn** (`set_recipe/5`, decision 5a, L16): a turn may brew
  another version of the batch's recipe, or another recipe (any published
  version of a recipe in use). nil goes back to the batch's. A turn's recipe
  is fixed from its first check-off (`fixed?/1`) and
  once it's finished. One `BEGIN IMMEDIATE` write with the batch's
  `lock_version`, a History line, and the batch's version bumped.
  """
  import Ecto.Query

  alias RockcutApi.Repo
  alias RockcutApi.Brewing.{Batch, BrewTurn}
  alias RockcutApi.Production.{BatchHistory, BatchRecipe, Batches}
  alias RockcutApi.Recipes.Version

  @doc "The batch's turn rows by number."
  def list(batch_id) do
    Repo.all(from(t in BrewTurn, where: t.batch_id == ^batch_id, order_by: t.turn_number))
  end

  @doc """
  Make `batch`'s turn rows match its `turns` (inside the caller's
  transaction). Rolls back with a 422 sentence when a turn that would go has
  started.
  """
  def sync!(%Batch{split_parent_id: parent}) when not is_nil(parent), do: :ok

  def sync!(%Batch{} = batch) do
    n = batch.turns || 0
    rows = list(batch.id)
    have = MapSet.new(rows, & &1.turn_number)
    extra = Enum.filter(rows, &(&1.turn_number > n))

    case Enum.filter(extra, &BrewTurn.started?/1) do
      [] ->
        :ok

      started ->
        last = started |> Enum.map(& &1.turn_number) |> Enum.max()
        Repo.rollback({:invalid, %{base: [started_sentence(last)]}})
    end

    if extra != [],
      do: Repo.delete_all(from(t in BrewTurn, where: t.id in ^Enum.map(extra, & &1.id)))

    now = DateTime.utc_now(:second)

    missing =
      for i <- 1..n//1, not MapSet.member?(have, i) do
        %{
          batch_id: batch.id,
          turn_number: i,
          status: "not_started",
          lock_version: 1,
          inserted_at: now,
          updated_at: now
        }
      end

    if missing != [], do: Repo.insert_all(BrewTurn, missing)
    :ok
  end

  @doc false
  def started_sentence(n),
    do: "Turn #{n} has started, so this batch can't have fewer than #{n} turns."

  @doc """
  Whether a turn's recipe is fixed: once it's finished, or once it has a
  check-off (D66 §4.1a, L16).
  """
  def fixed?(%BrewTurn{status: "finished"}), do: true

  def fixed?(%BrewTurn{id: id}) when is_integer(id),
    do: Repo.exists?(from(c in RockcutApi.Production.BrewTurnCheck, where: c.brew_turn_id == ^id))

  def fixed?(%BrewTurn{}), do: false

  @doc """
  Set turn `number`'s recipe to `version_id` (nil or "": the batch's) as
  `actor`. `lock_version` is the batch's as the screen opened it (nil: not
  checked). `{:ok, turn}`, `{:error, {:conflict, sentence}}`,
  `{:error, :not_found}` or a 422 sentence.
  """
  def set_recipe(%Batch{} = batch, number, version_id, actor, lock_version \\ nil) do
    Repo.transaction(
      fn ->
        batch = Repo.get!(Batch, batch.id)
        check_lock!(batch, lock_version)

        if batch.split_parent_id, do: invalid!(BatchRecipe.part_sentence())

        if batch.status in ["completed", "dumped"],
          do: invalid!("This batch is packaged, so its turns can't change.")

        # Not a whole number from 1 (a word, "1.5", a huge number): no such turn.
        n = to_int(number) || Repo.rollback(:not_found)

        turn =
          Repo.get_by(BrewTurn, batch_id: batch.id, turn_number: n) ||
            Repo.rollback(:not_found)

        if fixed?(turn),
          do:
            invalid!("Turn #{turn.turn_number} has started brewing, so its recipe can't change.")

        version = pick!(version_id)
        new_id = version && version.id

        if new_id == turn.recipe_version_id do
          turn
        else
          before = label_for(turn.recipe_version_id, batch)
          after_ = label_for(new_id, batch)

          turn =
            turn
            |> Ecto.Changeset.change(
              recipe_version_id: new_id,
              lock_version: turn.lock_version + 1
            )
            |> Repo.update!()

          # A started turn brews from the batch's copy (L5): copy its new recipe too.
          effective = new_id || batch.recipe_version_id

          if BrewTurn.started?(turn) and effective,
            do: RockcutApi.Production.BatchCopy.ensure_copy!(batch, effective)

          BatchHistory.add!(batch.id, ["Turn #{turn.turn_number}: #{before} → #{after_}"], actor)
          Batches.bump_versions!([batch.id])
          turn
        end
      end,
      mode: :immediate
    )
  end

  defp pick!(blank) when blank in [nil, ""], do: nil

  defp pick!(id) do
    version =
      case RockcutApi.Ids.parse(id) do
        nil -> nil
        vid -> Repo.get(Version, vid)
      end

    case version && Repo.preload(version, :recipe) do
      nil ->
        invalid!("Pick a recipe.")

      %Version{status: status} = v when status != "published" ->
        invalid!("#{v.name} is a draft. Pick a published version.")

      %Version{recipe: %{status: status}} = v when status != "in_use" ->
        invalid!("#{v.recipe.name} is retired. Pick a recipe in use.")

      v ->
        v
    end
  end

  defp label_for(nil, %Batch{recipe_version_id: nil}), do: "the batch's recipe (none)"

  defp label_for(nil, %Batch{recipe_version_id: vid}),
    do: "the batch's recipe (#{BatchRecipe.label(Repo.get(Version, vid))})"

  defp label_for(vid, _batch), do: BatchRecipe.label(Repo.get(Version, vid))

  @doc false
  def check_lock!(_batch, nil), do: :ok

  def check_lock!(%Batch{} = batch, given) do
    case Batches.check_version(batch.id, given) do
      :ok -> :ok
      {:error, reason} -> Repo.rollback(reason)
    end
  end

  defp invalid!(sentence), do: Repo.rollback({:invalid, %{base: [sentence]}})

  @max_turn 1_000

  defp to_int(i) when is_integer(i) and i >= 1 and i <= @max_turn, do: i

  defp to_int(s) when is_binary(s) do
    case Integer.parse(s) do
      {i, ""} -> to_int(i)
      _ -> nil
    end
  end

  defp to_int(_), do: nil
end
