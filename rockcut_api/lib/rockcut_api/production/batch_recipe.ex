defmodule RockcutApi.Production.BatchRecipe do
  @moduledoc """
  D67 §4 (Stop 2): the recipe on a batch: the version it will brew
  (`recipe_version_id`), its `turns` (1–3) and, for a batch brewed over two
  days, how the turns split (`day_one_turns`).

  **Which versions:** only a **published** version of a recipe **of the
  batch's brand** that is **in use** (not retired); anything else is a 422
  sentence. No recipe is allowed (a brand with none yet).

  **Defaults** (§4.2): the brand's recipe in use, first by position (then
  id) among those with a published version, at its newest published
  version; turns = round(volume ÷ the version's target yield), kept between
  1 and 3. Changing the **brand** clears the recipe and applies the new
  brand's default unless the request names one. Picking another version
  without naming turns takes that version's default turns; otherwise turns
  stay as they are.

  **Turns by day** (L4, `turns_by_day/3`, the one function Stop 4 calls):
  every turn is on day 1 unless the batch is brewed over two days; then
  the larger half first (2 = 1 + 1, 3 = 2 + 1, 1 = 1 + 0). A changed split
  is kept in `day_one_turns`; a split equal to the default is stored blank,
  so it follows the default when turns change. A kept split that no longer
  fits after a turns change (day 1 more than turns) goes back to blank.

  **Locked:** a brewed batch (D66 owns its own copy) and a split's part (L3:
  the parent's recipe and turns apply to the whole tree; a part's share is
  its volume ÷ the parent's) refuse a recipe, turns or split change with a
  sentence. Sending the value they already have isn't a change.

  History lines are written by `apply!/3`'s caller through `history/2`.
  """
  import Ecto.Query, only: [from: 2, dynamic: 2]

  alias RockcutApi.Repo
  alias RockcutApi.Brewing.Batch
  alias RockcutApi.Recipes.{Recipe, Version}

  @fields ~w(recipe_version_id turns day_one_turns)

  @doc "The request keys that set a batch's recipe."
  def fields, do: @fields

  ## Pure

  @doc """
  The turns on day 1 and day 2: `{day_one, day_two}`, or nil without turns.
  Every turn on day 1 unless `two_days`; then `day_one_turns` when it fits,
  else the larger half first.
  """
  def turns_by_day(nil, _two_days, _day_one), do: nil
  def turns_by_day(turns, false, _day_one), do: {turns, 0}
  def turns_by_day(turns, nil, _day_one), do: {turns, 0}

  def turns_by_day(turns, true, day_one) do
    d1 = if is_integer(day_one) and day_one in 0..turns, do: day_one, else: default_day_one(turns)
    {d1, turns - d1}
  end

  @doc "The default turns on day 1 of a two-day brew: the larger half (1 → 1, 2 → 1, 3 → 2)."
  def default_day_one(turns), do: div(turns + 1, 2)

  @doc "round(volume ÷ target yield), kept between 1 and 3 (1 without a volume or yield)."
  def default_turns(%Decimal{} = volume, %Decimal{} = yield) do
    if Decimal.gt?(yield, 0) do
      volume
      |> Decimal.div(yield)
      |> Decimal.round(0, :half_up)
      |> Decimal.to_integer()
      |> max(1)
      |> min(3)
    else
      1
    end
  end

  def default_turns(_volume, _yield), do: 1

  @doc "A part's share of its parent's recipe: its volume ÷ the parent's (nil when either is missing)."
  def share(%Decimal{} = part, %Decimal{} = parent) do
    if Decimal.gt?(parent, 0), do: Decimal.round(Decimal.div(part, parent), 4)
  end

  def share(_, _), do: nil

  ## Labels

  @doc ~S|"Recipe A 1.0", "Recipe A 1.2 · Citra short" (needs `:recipe`); nil for none.|
  def label(nil), do: nil

  def label(%Version{recipe: %Recipe{name: name}} = v), do: "#{name} #{Version.display_label(v)}"
  def label(%Version{} = v), do: label(Repo.preload(v, :recipe))

  ## Defaults and checks

  @doc "The brand's default version (see the moduledoc), or nil."
  def default_version(nil), do: nil

  def default_version(brand_id) do
    from(v in Version,
      join: r in Recipe,
      on: r.id == v.recipe_id,
      where: r.brand_id == ^brand_id and r.status == "in_use" and v.status == "published",
      order_by: [r.position, r.id, desc: v.major, desc: v.minor],
      limit: 1,
      preload: [recipe: r]
    )
    |> Repo.one()
  end

  @doc "`{:ok, version}` when `id` may go on a batch of `brand_id`, else a 422 sentence."
  def check_version(id, brand_id) do
    case RockcutApi.Ids.parse(id) && Repo.get(Version, RockcutApi.Ids.parse(id)) do
      %Version{} = v ->
        v = Repo.preload(v, :recipe)

        cond do
          v.recipe.brand_id != brand_id ->
            invalid("That recipe is for another brand. Pick one of this brand's recipes.")

          v.status != "published" ->
            invalid("#{v.name} is a draft. Pick a published version.")

          v.recipe.status != "in_use" ->
            invalid("#{v.recipe.name} is retired. Pick a recipe in use.")

          true ->
            {:ok, v}
        end

      _ ->
        invalid("Pick a recipe.")
    end
  end

  defp invalid(sentence), do: {:error, {:invalid, %{base: [sentence]}}}

  ## Resolving a write

  @doc """
  The recipe fields for `batch` after a write: `{:ok, %{recipe_version_id,
  turns, day_one_turns}}` or a 422. `batch` is the batch as the write left
  its other fields (brand, volume); `attrs` (string keys) may name any of
  `fields/0`. Options: `brand_changed: true` (the default recipe of the new
  brand unless `attrs` names one), `new: true` (a batch being planned: the
  default when `attrs` doesn't name a recipe).
  """
  def resolve(%Batch{} = batch, attrs, opts \\ []) do
    attrs = Map.new(attrs, fn {k, v} -> {to_string(k), v} end)
    current = Map.take(batch, [:recipe_version_id, :turns, :day_one_turns])

    with {:ok, version} <- pick_version(batch, attrs, opts),
         {:ok, turns} <- pick_turns(batch, attrs, version),
         {:ok, day_one} <- pick_day_one(batch, attrs, turns),
         result = %{
           recipe_version_id: version && version.id,
           turns: turns,
           day_one_turns: day_one
         },
         :ok <- locked(batch, current, result, attrs, opts) do
      {:ok, result}
    end
  end

  defp pick_version(batch, attrs, opts) do
    cond do
      Map.has_key?(attrs, "recipe_version_id") ->
        case attrs["recipe_version_id"] do
          v when v in [nil, ""] ->
            {:ok, nil}

          id ->
            if RockcutApi.Ids.parse(id) == batch.recipe_version_id and
                 !opts[:brand_changed] and !opts[:new],
               do: {:ok, current_version(batch)},
               else: check_version(id, batch.brand_id)
        end

      opts[:brand_changed] || opts[:new] ->
        {:ok, default_version(batch.brand_id)}

      true ->
        {:ok, current_version(batch)}
    end
  end

  defp current_version(%Batch{recipe_version_id: nil}), do: nil
  defp current_version(%Batch{recipe_version_id: id}), do: Repo.get(Version, id)

  defp pick_turns(_batch, _attrs, nil), do: {:ok, nil}

  defp pick_turns(batch, attrs, version) do
    case Map.get(attrs, "turns") do
      blank when blank in [nil, ""] ->
        if batch.turns && batch.recipe_version_id == version.id,
          do: {:ok, batch.turns},
          else: {:ok, default_turns(batch.volume_bbl, version.target_yield_bbl)}

      raw ->
        case int(raw) do
          n when n in 1..3 -> {:ok, n}
          _ -> invalid("Turns are 1, 2 or 3.")
        end
    end
  end

  defp pick_day_one(_batch, _attrs, nil), do: {:ok, nil}
  defp pick_day_one(%Batch{brew_two_days: two}, _attrs, _turns) when two != true, do: {:ok, nil}

  defp pick_day_one(batch, attrs, turns) do
    if Map.has_key?(attrs, "day_one_turns") do
      case attrs["day_one_turns"] do
        blank when blank in [nil, ""] ->
          {:ok, nil}

        raw ->
          case int(raw) do
            n when is_integer(n) and n >= 0 and n <= turns ->
              {:ok, if(n == default_day_one(turns), do: nil, else: n)}

            _ ->
              invalid("Day 1 takes 0 to #{turns} turns; day 2 takes the rest.")
          end
      end
    else
      kept = batch.day_one_turns

      if is_integer(kept) and kept <= turns and kept != default_day_one(turns),
        do: {:ok, kept},
        else: {:ok, nil}
    end
  end

  defp locked(batch, current, result, attrs, opts) do
    named = Enum.any?(@fields, &Map.has_key?(attrs, &1))
    changed = current != result

    cond do
      not changed -> :ok
      opts[:brand_changed] && !named -> :ok
      batch.split_parent_id -> invalid(part_sentence())
      batch.status != "planned" -> invalid(brewed_sentence())
      true -> :ok
    end
  end

  @doc false
  def part_sentence,
    do: "This is a part of a split batch: it brews its parent's recipe. Change it on the parent."

  @doc false
  def brewed_sentence,
    do: "This batch has been brewed, so its recipe can't be changed here."

  ## Publish → Move batches (§4.3)

  @doc """
  The unbrewed batches (planned and pencilled; a split's parts never: the
  parent carries the recipe) on another version of `version`'s recipe, by
  P-number then X-number: `[%{batch_id, label, brand, brew_on, version_label,
  pencilled}]`. What Publish offers to move.
  """
  def move_candidates(%Version{} = version) do
    batches =
      Repo.all(
        from(b in Batch,
          as: :batch,
          join: v in Version,
          on: v.id == b.recipe_version_id,
          where:
            v.recipe_id == ^version.recipe_id and v.id != ^version.id and
              b.status == "planned" and is_nil(b.split_parent_id),
          where: ^follows(),
          preload: [:brand, recipe_version: :recipe]
        )
      )

    pnums = if batches == [], do: %{}, else: RockcutApi.Production.Batches.p_numbers()
    brew_days = brew_days(Enum.map(batches, & &1.id))

    batches
    |> Enum.map(fn b ->
      %{
        batch_id: b.id,
        label: RockcutApi.Production.Batches.number_label(b, pnums),
        brand: b.brand && b.brand.name,
        brew_on: brew_days[b.id],
        version_label: Version.display_label(b.recipe_version),
        pencilled: b.pencilled
      }
    end)
    |> Enum.sort_by(
      &{&1.pencilled, &1.brew_on && Date.to_gregorian_days(&1.brew_on), &1.batch_id}
    )
  end

  # D66 §4.1, §4.1a (decision 4, L16): a batch follows its recipe's new
  # versions while it has no copy of its own version and some turn that
  # hasn't started has no pick of its own (no turn rows: D67's batches).
  defp follows do
    alias RockcutApi.Brewing.BrewTurn
    alias RockcutApi.Production.{BatchRecipeLine, BatchRecipeSalt}

    dynamic(
      [b],
      not exists(
        from(l in BatchRecipeLine,
          where:
            l.batch_id == parent_as(:batch).id and
              l.recipe_version_id == parent_as(:batch).recipe_version_id,
          select: 1
        )
      ) and
        not exists(
          from(s in BatchRecipeSalt,
            where:
              s.batch_id == parent_as(:batch).id and
                s.recipe_version_id == parent_as(:batch).recipe_version_id,
            select: 1
          )
        ) and
        (exists(
           from(t in BrewTurn,
             where:
               t.batch_id == parent_as(:batch).id and t.status == "not_started" and
                 is_nil(t.recipe_version_id),
             select: 1
           )
         ) or
           not exists(from(t in BrewTurn, where: t.batch_id == parent_as(:batch).id, select: 1)))
    )
  end

  # Each batch's first Brew day (the lowest-id Brew day step).
  defp brew_days([]), do: %{}

  defp brew_days(ids) do
    Repo.all(
      from(s in RockcutApi.Production.Step,
        join: t in RockcutApi.Production.StepType,
        on: t.id == s.step_type_id,
        where: s.batch_id in ^ids and t.behavior == "brew",
        order_by: s.id,
        select: {s.batch_id, s.due_on}
      )
    )
    |> Enum.reverse()
    |> Map.new()
  end

  @doc """
  §4.3: move the batches `batch_ids` to `version_id` in one `BEGIN
  IMMEDIATE` write, each with a History line, as `actor`. Turns and the
  day split stay. Refused (422, naming them) for a batch not on that
  recipe, brewed, a split's part, or already on that version; for a version
  that isn't published or a retired recipe. `{:ok, moved_ids}`.
  """
  def move_batches(version_id, batch_ids, actor) do
    Repo.transaction(
      fn ->
        version =
          case RockcutApi.Ids.parse(version_id) &&
                 Repo.get(Version, RockcutApi.Ids.parse(version_id)) do
            %Version{} = v -> Repo.preload(v, :recipe)
            _ -> Repo.rollback(:not_found)
          end

        if version.status != "published",
          do: rollback("#{version.name} is a draft. Publish it first.")

        if version.recipe.status != "in_use",
          do: rollback("#{version.recipe.name} is retired. Put it back in use first.")

        ids = ids!(batch_ids)

        batches =
          Repo.all(
            from(b in Batch,
              where: b.id in ^ids,
              preload: [:split_parent, recipe_version: :recipe]
            )
          )

        if length(batches) != length(ids), do: Repo.rollback(:not_found)
        pnums = RockcutApi.Production.Batches.p_numbers()
        label = &RockcutApi.Production.Batches.number_label(&1, pnums)

        refuse(
          Enum.filter(batches, &(&1.split_parent_id != nil)),
          label,
          "a part of a split batch",
          "parts of a split batch"
        )

        refuse(
          Enum.filter(batches, &(&1.status != "planned")),
          label,
          "already brewed",
          "already brewed"
        )

        # D66 decision 4: a batch with its own copy of its recipe stays on it.
        refuse(
          Enum.filter(
            batches,
            &RockcutApi.Production.BatchCopy.copied?(&1.id, &1.recipe_version_id)
          ),
          label,
          "on its own recipe",
          "on their own recipes"
        )

        refuse(
          Enum.filter(batches, &(&1.recipe_version_id == version.id)),
          label,
          "already on #{Version.label(version)}",
          "already on #{Version.label(version)}"
        )

        refuse(
          Enum.filter(
            batches,
            &(is_nil(&1.recipe_version) or &1.recipe_version.recipe_id != version.recipe_id)
          ),
          label,
          "not on #{version.recipe.name}",
          "not on #{version.recipe.name}"
        )

        for b <- batches do
          before = Map.take(b, [:recipe_version_id, :turns, :day_one_turns, :brew_two_days])
          lines = history(before, %{before | recipe_version_id: version.id})

          b
          |> Ecto.Changeset.change(recipe_version_id: version.id)
          |> Repo.update!()

          # QA gap 8: a dialog open on it is stale now.
          RockcutApi.Production.Batches.bump_versions!([b.id])

          RockcutApi.Production.BatchHistory.add!(b.id, lines, actor)
          # D67 Stop 5: substitutions name the old version's lines.
          RockcutApi.Production.Substitutions.clear!(b.id, actor)
        end

        Enum.sort(ids)
      end,
      mode: :immediate
    )
  end

  defp ids!(list) when is_list(list) and list != [] do
    ids = Enum.map(list, &RockcutApi.Ids.parse/1)
    if Enum.any?(ids, &is_nil/1), do: rollback("Pick the batches to move.")
    Enum.uniq(ids)
  end

  defp ids!(_), do: rollback("Pick the batches to move.")

  defp refuse([], _label, _one, _many), do: :ok

  defp refuse([b], label, one, _many),
    do: rollback("#{label.(b)} is #{one}. Untick it and try again.")

  defp refuse(list, label, _one, many) do
    names = list |> Enum.map(label) |> Enum.sort() |> Enum.join(", ")
    rollback("#{names} are #{many}. Untick them and try again.")
  end

  defp rollback(sentence), do: Repo.rollback({:invalid, %{base: [sentence]}})

  ## History

  @doc """
  The History lines for a change from `before` to `after` (maps with
  `recipe_version_id`, `turns`, `day_one_turns`, `brew_two_days`):
  "Recipe A 1.0 → 1.1", "Recipe: none → Recipe A 1.0", "Turns 2 → 3",
  "Turns by day 1 + 1 → 2 + 0".
  """
  def history(before, after_) do
    versions = versions([before.recipe_version_id, after_.recipe_version_id])
    b = versions[before.recipe_version_id]
    a = versions[after_.recipe_version_id]

    recipe =
      cond do
        before.recipe_version_id == after_.recipe_version_id -> []
        is_nil(b) -> ["Recipe: none → #{label(a)}"]
        is_nil(a) -> ["Recipe: #{label(b)} → none"]
        a.recipe_id == b.recipe_id -> ["#{label(b)} → #{Version.display_label(a)}"]
        true -> ["Recipe: #{label(b)} → #{label(a)}"]
      end

    # D67 QA gap 1: a brand change's reset of the turns (to or from none) is
    # a line too.
    turns =
      if before.turns != after_.turns,
        do: ["Turns #{before.turns || "none"} → #{after_.turns || "none"}"],
        else: []

    split_before = split(before)
    split_after = split(after_)

    split =
      if split_before != nil and split_after != nil and split_before != split_after and
           Map.get(after_, :brew_two_days) == true,
         do: ["Turns by day #{split_text(split_before)} → #{split_text(split_after)}"],
         else: []

    recipe ++ turns ++ split
  end

  defp split(m), do: turns_by_day(m.turns, Map.get(m, :brew_two_days), m.day_one_turns)
  defp split_text({d1, d2}), do: "#{d1} + #{d2}"

  defp versions(ids) do
    ids = ids |> Enum.reject(&is_nil/1) |> Enum.uniq()

    Repo.all(from(v in Version, where: v.id in ^ids, preload: :recipe))
    |> Map.new(&{&1.id, &1})
  end

  defp int(i) when is_integer(i), do: i

  defp int(s) when is_binary(s) do
    case Integer.parse(String.trim(s)) do
      {i, ""} -> i
      _ -> nil
    end
  end

  defp int(_), do: nil
end
