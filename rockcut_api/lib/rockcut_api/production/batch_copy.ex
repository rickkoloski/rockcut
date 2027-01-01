defmodule RockcutApi.Production.BatchCopy do
  @moduledoc """
  D66 §4.1–4.2, §4.1a (decisions 2–5a, L5, L14, L16): **a batch's own copy
  of its recipe**, the UDM Work Effort's copy of the Product's bill (an
  Engineering Change for one batch).

  ## The copy model

  A **copy set** is a batch's lines, salts and steps copied from one
  version (`batch_recipe_lines` / `_salts` / `_steps`, keyed by batch and
  `recipe_version_id`). A batch has at most one set per version: the set
  of its own version, and one per other version a turn picks. A turn's
  **own values** (`batch_turn_overrides`) win over its set's line for that
  turn only.

  A batch has **no copy** until the first change of one of its lines (L5;
  Stop 2: or turn 1's start, `ensure_copy!/2`); until then it follows its
  version as in D67, so planned batches cost nothing extra. A set is made
  with D67's substitutions applied (the substitute's product and amount on
  the line, its rows then gone: the copy carries them).

  ## The one reader

  `lines_for_turn/2` gives a turn's lines: its version (its own pick, else
  the batch's), from that version's copy set with the turn's overrides when
  the set exists, else the version's lines. Planned need (`need_sets/1` +
  `turn_lines/4`, the same pure step), the batch page, the batch recipe
  editor (`view/2`), Make a draft and (Stop 2) the turn screen and Brew Log
  all read through it.

  ## Writes

  Every write is one `BEGIN IMMEDIATE` transaction that checks the batch's
  `lock_version` (stale: `{:error, {:stale, batch_id}}`, the editor's 409
  with the current copy), bumps it, and adds a History line. Refused with a
  sentence on a split's part (the parent brews the recipe) and once the
  batch is packaged or dumped (decision 2: until packaged). A line is named
  by its copy line id, or, while the batch shows its version (no copy yet),
  by the version's line id with `of: "version"`; that write makes the copy
  first.

  `change_line/4` takes a scope (decision 3): `:batch` (the set's line, for
  every turn without its own value), `:turn` (that turn only) or
  `:remaining` (that turn and every later turn on **the same version** that
  hasn't started). Skip, split and replace are changes too.
  """
  import Ecto.Query

  alias RockcutApi.Repo
  alias RockcutApi.Accounts.User
  alias RockcutApi.Brewing.{Batch, BrewTurn}

  alias RockcutApi.Production.{
    BatchHistory,
    BatchRecipe,
    BatchRecipeLine,
    BatchRecipeSalt,
    BatchRecipeStep,
    BatchSubstitution,
    BatchTurnOverride,
    Batches
  }

  alias RockcutApi.Recipes
  alias RockcutApi.Recipes.{Line, Salt, Step, Version}

  @line_fields BatchRecipeLine.line_fields()
  @override_fields BatchTurnOverride.fields()

  ## Reads

  @doc "The versions `batch_id` has a copy set of."
  def copied_versions(batch_id) do
    Repo.all(
      from(l in BatchRecipeLine,
        where: l.batch_id == ^batch_id and not is_nil(l.recipe_version_id),
        distinct: true,
        select: l.recipe_version_id
      )
    )
    |> Enum.concat(
      Repo.all(
        from(s in BatchRecipeSalt,
          where: s.batch_id == ^batch_id,
          distinct: true,
          select: s.recipe_version_id
        )
      )
    )
    |> Enum.uniq()
    |> Enum.sort()
  end

  @doc "Whether `batch_id` has a copy set of `version_id`."
  def copied?(_batch_id, nil), do: false
  def copied?(batch_id, version_id), do: version_id in copied_versions(batch_id)

  @doc "The version turn `n` brews: its own pick, else the batch's (nil: none)."
  def turn_version(%Batch{} = batch, nil), do: batch.recipe_version_id

  def turn_version(%Batch{} = batch, n) do
    # D66 Stop 5: the batch page reads the turns' picks once (`ReadMemo`).
    RockcutApi.ReadMemo.fetch({:turn_pick, batch.id, n}, fn ->
      Repo.one(
        from(t in BrewTurn,
          where: t.batch_id == ^batch.id and t.turn_number == ^n,
          select: t.recipe_version_id
        )
      )
    end) || batch.recipe_version_id
  end

  @doc """
  **The one reader** (plan "One copy model"): turn `n`'s lines (`nil`: the
  batch's own version without any turn's values). `%{version_id, source:
  :copy | :version | :none, lines, salts, steps}`; each line a map with the
  line's fields, `id` (the copy line's, else the version line's),
  `batch_line_id` (nil from the version), `source_line_id`, `skipped`,
  `added_on_brew_day` and `overridden` (the fields the turn sets). Lines
  in section, position, id order; yeast included.
  """
  def lines_for_turn(%Batch{} = batch, n, opts \\ []) do
    vid = turn_version(batch, n)
    # Stop 3: a recipe-less turn reads its lines added on brew day (no version).
    sets = load_sets([batch.id], if(vid, do: [vid], else: []), steps: true)
    entry = Map.get(sets, batch.id, empty_entry())

    version_lines =
      if vid && not Map.has_key?(entry.copies, vid), do: version_lines(vid), else: []

    case turn_lines(entry, vid, n, version_lines, opts) do
      # D72 Stop 7b gap 4: a turn with no copy yet (not started, no saved
      # Change) reads its salts from the version too, as its lines.
      %{source: :version} = read -> %{read | salts: version_salts(vid)}
      read -> read
    end
  end

  @doc "A version's salts in the shape of a copy set's (`lines_for_turn/3`, no copy yet)."
  def version_salts(vid) do
    RockcutApi.ReadMemo.fetch({:version_salts, vid}, fn ->
      Repo.all(
        from(s in Salt,
          join: i in assoc(s, :ingredient),
          where: s.version_id == ^vid,
          order_by: s.id,
          select: {s, i.name}
        )
      )
      |> Enum.map(fn {s, iname} ->
        %{
          id: s.id,
          version_id: s.version_id,
          ingredient_id: s.ingredient_id,
          ingredient_name: iname,
          mash_oz: s.mash_oz,
          lauter_oz: s.lauter_oz,
          kettle_oz: s.kettle_oz,
          brew_turn_number: nil,
          kettle_timing: nil
        }
      end)
    end)
  end

  @doc """
  The pure step behind `lines_for_turn/2` (and `Planning.NeedInput`):
  turn `n`'s lines of version `vid` from a `need_sets/1` entry, or from
  `version_lines` (maps from `version_lines/1`) when the batch has no set of
  that version.
  """
  def turn_lines(entry, vid, n, version_lines, opts \\ [])

  def turn_lines(entry, nil, n, _version_lines, _opts) do
    # L8 (Stop 3): a recipe-less turn has only the lines added on it.
    lines = entry.copies |> Map.get(nil, []) |> of_turn(n)

    %{
      version_id: nil,
      source: :none,
      lines: Enum.map(lines, &apply_override(&1, nil)),
      salts: [],
      steps: []
    }
  end

  def turn_lines(entry, vid, n, version_lines, opts) do
    case Map.fetch(entry.copies, vid) do
      {:ok, lines} ->
        # D72 Stop 6b gap 14: `overrides: false` reads the turn's lines as the batch's recipe has them,
        # without the turn's own changes (a Change… "this turn"): the turn's Recipe expected.
        overrides =
          if n && Keyword.get(opts, :overrides, true),
            do: Map.get(entry.overrides, n, %{}),
            else: %{}

        %{
          version_id: vid,
          source: :copy,
          lines:
            lines
            |> of_turn(n)
            |> Enum.map(&apply_override(&1, Map.get(overrides, &1.id))),
          # D72 Stop 3: a salt added on brew day shows on its own turn only.
          salts: entry.salts |> Map.get(vid, []) |> of_turn(n),
          steps: Map.get(entry.steps, vid, [])
        }

      :error ->
        %{
          version_id: vid,
          source: :version,
          lines: version_lines,
          salts: [],
          steps: []
        }
    end
  end

  # Stop 3: a line added on brew day shows on its own turn only (nil: the
  # batch's view, which lists none of them).
  defp of_turn(lines, n), do: Enum.filter(lines, &(Map.get(&1, :brew_turn_number) in [nil, n]))

  @doc "A line with a turn's own values on it (nil: none)."
  def apply_override(line, nil), do: Map.put(line, :overridden, [])

  def apply_override(line, %{} = ov) do
    set = for f <- @override_fields, Map.get(ov, f) != nil, do: f

    line
    |> Map.merge(Map.take(ov, set))
    |> put_override_name(ov, set)
    |> put_override_auto(set)
    |> Map.put(:overridden, set)
  end

  # D72 Stop 6d gap 26 (D68 §5.10: an auto process aid "is replaced if the
  # brewer types one"): a turn's own amount stops the line being auto on that
  # turn, so the amount typed in Change… is planned, logged and drawn.
  defp put_override_auto(line, set) do
    if :amount in set, do: Map.put(line, :auto, false), else: line
  end

  # D72 7092: a turn's own hop (ingredient) brings its own name; the copy
  # line's joined name is the batch line's ingredient, not the turn's.
  defp put_override_name(line, ov, set) do
    if :ingredient_id in set and Map.has_key?(ov, :ingredient_name),
      do: Map.put(line, :ingredient_name, ov.ingredient_name),
      else: line
  end

  @doc """
  For planned need (and `lines_for_turn/2`), the copy data of `batch_ids` in
  grouped queries, never per batch: `%{batch_id => %{turn_versions: %{n =>
  vid}, copies: %{vid => [line]}, salts: %{vid => [salt]}, steps: %{vid =>
  [step]}, overrides: %{n => %{line_id => override}}}}`. Batches with
  nothing of their own are left out. Queries: the turns' own picks, the copy
  lines with their turn values; then the copy salts only when some batch has
  a copy. Steps only with `steps: true`.
  """
  def need_sets(batch_ids, opts \\ []), do: load_sets(batch_ids, nil, opts)

  defp empty_entry, do: %{turn_versions: %{}, copies: %{}, salts: %{}, steps: %{}, overrides: %{}}

  defp load_sets([], _vids, _opts), do: %{}

  defp load_sets(batch_ids, vids, opts) do
    RockcutApi.ReadMemo.fetch({:copy_sets, batch_ids, vids, opts}, fn ->
      read_sets(batch_ids, vids, opts)
    end)
  end

  defp read_sets(batch_ids, vids, opts) do
    picks =
      Repo.all(
        from(t in BrewTurn,
          where: t.batch_id in ^batch_ids and not is_nil(t.recipe_version_id),
          select: {t.batch_id, t.turn_number, t.recipe_version_id}
        )
      )

    # The copy lines with each one's turn values (one query).
    rows =
      from(l in BatchRecipeLine,
        left_join: i in assoc(l, :ingredient),
        left_join: o in BatchTurnOverride,
        on: o.batch_recipe_line_id == l.id,
        left_join: oi in assoc(o, :ingredient),
        where: l.batch_id in ^batch_ids,
        order_by: [l.batch_id, l.recipe_version_id, l.section, l.position, l.id, o.turn_number],
        select: {l, i.name, o, oi.name}
      )
      |> then(fn q ->
        case vids do
          nil -> q
          [] -> where(q, [l], is_nil(l.recipe_version_id))
          vids -> where(q, [l], l.recipe_version_id in ^vids)
        end
      end)
      |> Repo.all()

    lines =
      rows
      |> Enum.map(fn {l, name, _, _} -> {l, name} end)
      |> Enum.uniq_by(fn {l, _} -> l.id end)

    overrides = for {_l, _name, %BatchTurnOverride{} = o, oname} <- rows, do: {o, oname}
    copied_batches = lines |> Enum.map(fn {l, _} -> l.batch_id end) |> Enum.uniq()

    {salts, steps} =
      if copied_batches == [] do
        {[], []}
      else
        salts =
          Repo.all(
            from(s in BatchRecipeSalt,
              join: i in assoc(s, :ingredient),
              where: s.batch_id in ^copied_batches,
              order_by: [s.batch_id, s.id],
              select: {s, i.name}
            )
          )

        steps =
          if opts[:steps],
            do:
              Repo.all(
                from(s in BatchRecipeStep,
                  where: s.batch_id in ^copied_batches,
                  order_by: [s.batch_id, s.position, s.id]
                )
              ),
            else: []

        {salts, steps}
      end

    acc =
      Enum.reduce(picks, %{}, fn {b, n, v}, acc ->
        update_entry(acc, b, fn e -> put_in(e, [:turn_versions, n], v) end)
      end)

    acc =
      Enum.reduce(lines, acc, fn {l, iname}, acc ->
        update_entry(acc, l.batch_id, fn e ->
          update_in(
            e,
            [:copies],
            &Map.update(&1, l.recipe_version_id, [line_map(l, iname)], fn ls ->
              ls ++ [line_map(l, iname)]
            end)
          )
        end)
      end)

    acc =
      Enum.reduce(salts, acc, fn {s, iname}, acc ->
        update_entry(acc, s.batch_id, fn e ->
          e
          |> update_in(
            [:salts],
            &Map.update(&1, s.recipe_version_id, [salt_map(s, iname)], fn ls ->
              ls ++ [salt_map(s, iname)]
            end)
          )
          # A set with salts and no lines is still a set.
          |> update_in([:copies], &Map.put_new(&1, s.recipe_version_id, []))
        end)
      end)

    acc =
      Enum.reduce(steps, acc, fn s, acc ->
        update_entry(acc, s.batch_id, fn e ->
          update_in(
            e,
            [:steps],
            &Map.update(&1, s.recipe_version_id, [step_map(s)], fn ls -> ls ++ [step_map(s)] end)
          )
        end)
      end)

    Enum.reduce(overrides, acc, fn {o, oname}, acc ->
      update_entry(acc, o.batch_id, fn e ->
        update_in(e, [:overrides], fn by_turn ->
          Map.update(
            by_turn,
            o.turn_number,
            %{o.batch_recipe_line_id => override_map(o, oname)},
            &Map.put(&1, o.batch_recipe_line_id, override_map(o, oname))
          )
        end)
      end)
    end)
  end

  defp update_entry(acc, batch_id, fun),
    do: Map.update(acc, batch_id, fun.(empty_entry()), fun)

  defp line_map(%BatchRecipeLine{} = l, ingredient_name) do
    l
    |> Map.take(@line_fields)
    |> Map.merge(%{
      id: l.id,
      batch_line_id: l.id,
      source_line_id: l.source_line_id,
      version_id: l.recipe_version_id,
      skipped: l.skipped,
      added_on_brew_day: l.added_on_brew_day,
      brew_turn_number: l.brew_turn_number,
      ingredient_name: ingredient_name
    })
  end

  defp salt_map(%BatchRecipeSalt{} = s, ingredient_name) do
    %{
      id: s.id,
      version_id: s.recipe_version_id,
      ingredient_id: s.ingredient_id,
      ingredient_name: ingredient_name,
      mash_oz: s.mash_oz,
      lauter_oz: s.lauter_oz,
      kettle_oz: s.kettle_oz,
      brew_turn_number: s.brew_turn_number,
      kettle_timing: s.kettle_timing
    }
  end

  defp step_map(%BatchRecipeStep{} = s),
    do: Map.take(s, [:id, :position, :type, :temp_f, :minutes, :note, :source_step_id])

  defp override_map(%BatchTurnOverride{} = o, ingredient_name),
    do: o |> Map.take(@override_fields) |> Map.put(:ingredient_name, ingredient_name)

  @doc "A version's lines as `lines_for_turn/2` gives them (section, position, id order)."
  def version_lines(vid) do
    RockcutApi.ReadMemo.fetch({:version_lines, vid}, fn -> read_version_lines(vid) end)
  end

  defp read_version_lines(vid) do
    Repo.all(
      from(l in Line,
        left_join: i in assoc(l, :ingredient),
        where: l.version_id == ^vid,
        order_by: [l.section, l.position, l.id],
        select: {l, i.name}
      )
    )
    |> Enum.map(fn {l, iname} -> version_line_map(l, iname) end)
  end

  @doc false
  def version_line_map(%{} = l, ingredient_name) do
    l
    |> Map.take(@line_fields)
    |> Map.merge(%{
      id: l.id,
      batch_line_id: nil,
      source_line_id: l.id,
      version_id: l.version_id,
      skipped: false,
      added_on_brew_day: false,
      ingredient_name: ingredient_name,
      overridden: []
    })
  end

  ## The batch recipe editor's view

  @doc """
  The batch's recipe as the recipe editor shows a version (`RecipeJSON.version/1`
  takes it): the batch's version with the copy set's lines, salts and steps
  in place of its own (turn `opts[:turn]`'s lines with its values, else the
  batch's set), skipped lines at 0 for the numbers. `{version, extras}` with
  `extras` = `%{copied, lines: %{id => %{skipped, source_line_id,
  batch_line_id, planned_amount, overridden, added_on_brew_day}}}`; nil
  version when the batch has no recipe. `opts[:unskip]` (D73): the ids of
  skipped copy lines to read as if they weren't.
  """
  def view(%Batch{} = batch, opts \\ []) do
    turn = opts[:turn]

    read =
      batch |> lines_for_turn(turn, Keyword.take(opts, [:overrides])) |> unskip(opts[:unskip])

    case read.version_id && Recipes.get_version(read.version_id) do
      nil ->
        {nil, %{copied: false, lines: %{}}}

      version ->
        copied = read.source == :copy
        planned = if copied, do: planned_amounts(read.lines), else: %{}

        lines =
          if copied,
            do: Enum.map(read.lines, &virtual_line(&1, read.version_id)),
            else: version.lines

        lines = preload_view_lines(lines)

        salts =
          if copied,
            do:
              preload_view_salts(
                Enum.map(read.salts, fn s ->
                  %Salt{
                    id: s.id,
                    version_id: read.version_id,
                    ingredient_id: s.ingredient_id,
                    mash_oz: s.mash_oz,
                    lauter_oz: s.lauter_oz,
                    kettle_oz: s.kettle_oz
                  }
                end)
              ),
            else: version.salts

        steps =
          if copied,
            do:
              Enum.map(read.steps, fn s ->
                %Step{
                  id: s.id,
                  version_id: read.version_id,
                  position: s.position,
                  type: s.type,
                  temp_f: s.temp_f,
                  minutes: s.minutes,
                  note: s.note
                }
              end),
            else: version.steps

        extras =
          Map.new(read.lines, fn l ->
            {l.id,
             %{
               skipped: l.skipped,
               amount: l.amount,
               amount_text: l.amount_text,
               source_line_id: l.source_line_id,
               batch_line_id: l.batch_line_id,
               planned_amount: if(copied, do: Map.get(planned, l.source_line_id), else: l.amount),
               overridden: Map.get(l, :overridden, []),
               added_on_brew_day: l.added_on_brew_day
             }}
          end)

        {%{version | lines: lines, salts: salts, steps: steps},
         %{copied: copied, lines: extras, version_id: read.version_id}}
    end
  end

  defp unskip(read, ids) when ids in [nil, []], do: read

  defp unskip(read, ids),
    do: %{
      read
      | lines: Enum.map(read.lines, &if(&1.id in ids, do: %{&1 | skipped: false}, else: &1))
    }

  # D66 Stop 5: the view's lines with their products and ingredients, read
  # once per batch page for the same products (`ReadMemo`); a plain preload
  # elsewhere.
  defp preload_view_lines(lines) do
    preloads = [
      :ingredient,
      product: [:manufacturer, feature_values: :feature_type, ingredient: :category]
    ]

    if RockcutApi.ReadMemo.on?() do
      pids = lines |> Enum.map(& &1.product_id) |> Enum.reject(&is_nil/1) |> Enum.uniq()
      iids = lines |> Enum.map(& &1.ingredient_id) |> Enum.reject(&is_nil/1) |> Enum.uniq()

      products =
        RockcutApi.ReadMemo.fetch({:view_products, Enum.sort(pids)}, fn ->
          Repo.all(from(p in RockcutApi.Ingredients.Product, where: p.id in ^pids))
          |> Repo.preload(Keyword.fetch!(preloads, :product))
          |> Map.new(&{&1.id, &1})
        end)

      ingredients =
        RockcutApi.ReadMemo.fetch({:view_ingredients, Enum.sort(iids)}, fn ->
          Repo.all(from(i in RockcutApi.Brewing.Ingredient, where: i.id in ^iids))
          |> Map.new(&{&1.id, &1})
        end)

      Enum.map(lines, fn l ->
        %{
          l
          | product: l.product_id && products[l.product_id],
            ingredient: l.ingredient_id && ingredients[l.ingredient_id]
        }
      end)
    else
      Repo.preload(lines, preloads)
    end
  end

  defp preload_view_salts(salts) do
    if RockcutApi.ReadMemo.on?() do
      iids = salts |> Enum.map(& &1.ingredient_id) |> Enum.uniq() |> Enum.sort()

      ingredients =
        RockcutApi.ReadMemo.fetch({:view_ingredients, iids}, fn ->
          Repo.all(from(i in RockcutApi.Brewing.Ingredient, where: i.id in ^iids))
          |> Map.new(&{&1.id, &1})
        end)

      Enum.map(salts, &%{&1 | ingredient: ingredients[&1.ingredient_id]})
    else
      Repo.preload(salts, :ingredient)
    end
  end

  # A copy line as a recipe line for Calc and the editor (skipped: 0).
  defp virtual_line(l, vid) do
    fields = Map.take(l, @line_fields)

    fields =
      if l.skipped,
        do: %{fields | amount: Decimal.new(0), amount_text: nil, auto: false},
        else: fields

    struct(Line, Map.merge(fields, %{id: l.id, version_id: vid}))
  end

  # The source lines' amounts (the planned side of planned against used).
  defp planned_amounts(lines) do
    ids = for l <- lines, l.source_line_id, uniq: true, do: l.source_line_id

    if ids == [],
      do: %{},
      else:
        RockcutApi.ReadMemo.fetch({:planned_amounts, Enum.sort(ids)}, fn ->
          Repo.all(from(l in Line, where: l.id in ^ids, select: {l.id, l.amount}))
          |> Map.new()
        end)
  end

  ## Making a copy

  @doc """
  Copy version `version_id` into `batch` (inside the caller's transaction):
  lines, salts and steps, with D67's substitutions applied when it's the
  batch's own version (their rows then removed). Idempotent: one set per
  batch and version. Returns `:copied` or `:exists`.
  """
  def ensure_copy!(%Batch{} = batch, version_id) when is_integer(version_id) do
    if copied?(batch.id, version_id) do
      :exists
    else
      version = Repo.get!(Version, version_id) |> Repo.preload([:lines, :salts, :steps])
      now = DateTime.utc_now(:second)

      subs =
        if version_id == batch.recipe_version_id,
          do:
            Repo.all(from(s in BatchSubstitution, where: s.batch_id == ^batch.id))
            |> Map.new(&{&1.recipe_line_id, &1}),
          else: %{}

      line_rows =
        for l <- version.lines do
          base =
            l
            |> Map.take(@line_fields)
            |> Map.merge(%{
              batch_id: batch.id,
              recipe_version_id: version_id,
              source_line_id: l.id,
              skipped: false,
              added_on_brew_day: false,
              inserted_at: now,
              updated_at: now
            })

          case subs[l.id] do
            nil ->
              base

            s ->
              %{base | product_id: s.product_id, amount: s.amount, preferred_lot_id: nil}
              |> Map.put(:amount_text, Decimal.to_string(s.amount, :normal))
          end
        end

      if line_rows != [], do: Repo.insert_all(BatchRecipeLine, line_rows)

      salt_rows =
        for s <- version.salts do
          s
          |> Map.take([:ingredient_id, :mash_oz, :lauter_oz, :kettle_oz])
          |> Map.merge(%{
            batch_id: batch.id,
            recipe_version_id: version_id,
            inserted_at: now,
            updated_at: now
          })
        end

      if salt_rows != [], do: Repo.insert_all(BatchRecipeSalt, salt_rows)

      step_rows =
        for s <- version.steps do
          s
          |> Map.take([:position, :type, :temp_f, :minutes, :note])
          |> Map.merge(%{
            batch_id: batch.id,
            recipe_version_id: version_id,
            source_step_id: s.id,
            inserted_at: now,
            updated_at: now
          })
        end

      if step_rows != [], do: Repo.insert_all(BatchRecipeStep, step_rows)

      # An empty version still makes a set (so the batch shows it's its own).
      if line_rows == [] and salt_rows == [] and step_rows == [],
        do: Repo.rollback({:invalid, %{base: ["This recipe version has no lines to copy."]}})

      if subs != %{},
        do: Repo.delete_all(from(s in BatchSubstitution, where: s.batch_id == ^batch.id))

      :copied
    end
  end

  @doc """
  Remove `batch`'s copy set of each of `version_ids` (inside the caller's
  transaction): its lines (and their turn values), salts and steps.
  """
  def drop_copies!(_batch_id, []), do: :ok

  def drop_copies!(batch_id, version_ids) do
    for schema <- [BatchRecipeLine, BatchRecipeSalt, BatchRecipeStep] do
      Repo.delete_all(
        from(x in schema, where: x.batch_id == ^batch_id and x.recipe_version_id in ^version_ids)
      )
    end

    :ok
  end

  ## Writes

  @doc """
  Change a line (`line_ref`: a copy line id, or the version's line id with
  `opts[:of] == "version"`) with `attrs` (string keys, a recipe line's:
  `amount_text`, `product_id`, `ingredient_id`, `form`, `use`, `minutes`,
  `day`, `note`, `bittering`, `pitch_rate`, `preferred_lot_id`, and
  `skipped`). Options: `scope` (`:batch` default, `:turn`, `:remaining`;
  `:turn` and `:remaining` need `turn`), `lock_version`, `actor`, `of`.
  `{:ok, batch}` or an error.
  """
  def change_line(%Batch{} = batch, line_ref, attrs, opts \\ []) do
    write(batch, opts, fn batch ->
      line = resolve_line!(batch, line_ref, opts)
      check_previous!(line, opts[:previous], opts[:turn])
      attrs = stringify(attrs)

      case scope!(opts) do
        :batch ->
          change_batch_line!(batch, line, attrs, opts)

        scope ->
          turns = scope_turns!(batch, line, scope, opts[:turn])
          change_turn_lines!(batch, line, attrs, turns, opts)
      end
    end)
  end

  @doc "Skip a line (kept, counts 0): `change_line/4` with `skipped: true`."
  def skip_line(batch, line_ref, opts \\ []),
    do: change_line(batch, line_ref, %{"skipped" => true}, opts)

  @doc """
  Replace a line's product (a hop: its variety + form) with another:
  `change_line/4` with `product_id` (or `ingredient_id` and `form`), and
  the lot preference cleared.
  """
  def replace_line(batch, line_ref, attrs, opts \\ []) do
    attrs =
      attrs
      |> stringify()
      |> Map.take(~w(product_id ingredient_id form amount_text))
      |> Map.put("preferred_lot_id", nil)

    change_line(batch, line_ref, attrs, opts)
  end

  @doc """
  Split a line into two: the new line takes `attrs["amount_text"]` (more
  than 0, less than the line's amount) and optionally its own `product_id`
  (a hop: `ingredient_id` and `form`) and `preferred_lot_id`; the line
  keeps the rest. Both keep the source line. In scope `:turn` or
  `:remaining` the new line is skipped on the batch and used on those turns
  only, and the line's amount drops on those turns only.
  """
  def split_line(%Batch{} = batch, line_ref, attrs, opts \\ []) do
    write(batch, opts, fn batch ->
      line = resolve_line!(batch, line_ref, opts)
      attrs = stringify(attrs)
      scope = scope!(opts)
      turns = if scope == :batch, do: nil, else: scope_turns!(batch, line, scope, opts[:turn])
      version = Repo.get!(Version, line.recipe_version_id)

      # The amount the line has where the split applies.
      current =
        if turns,
          do: turn_value(line, hd(turns), :amount),
          else: line.amount

      part_cs =
        Recipes.copy_line_changeset(
          as_line(line, nil),
          Map.take(attrs, ~w(amount_text product_id ingredient_id form preferred_lot_id)),
          version,
          :update
        )

      part = changes_or_rollback!(part_cs)
      amount = Map.get(part, :amount)

      unless amount && current && Decimal.gt?(amount, 0) && Decimal.lt?(amount, current),
        do:
          invalid!("Split off more than 0 and less than the line's #{fmt(current)} #{line.unit}.")

      rest = Decimal.sub(current, amount)
      shift_positions!(line)

      new_line =
        %BatchRecipeLine{}
        |> Ecto.Changeset.change(
          line
          |> Map.take(@line_fields)
          |> Map.merge(Map.take(part, @line_fields))
          |> Map.merge(%{
            batch_id: batch.id,
            recipe_version_id: line.recipe_version_id,
            source_line_id: line.source_line_id,
            position: line.position + 1,
            bittering: false,
            skipped: turns != nil
          })
        )
        |> Repo.insert!()

      if turns do
        for n <- turns do
          put_override!(batch, new_line, n, %{amount: amount, amount_text: nil, skipped: false})
          put_override!(batch, line, n, %{amount: rest, amount_text: nil})
        end
      else
        line
        |> Ecto.Changeset.change(amount: rest, amount_text: Decimal.to_string(rest, :normal))
        |> Repo.update!()
      end

      history!(
        batch,
        opts,
        "Split #{name(line)}: #{fmt(amount)} #{line.unit} off#{turns_text(turns)}"
      )

      batch
    end)
  end

  @doc "Add a line to the batch's own set (section `attrs[\"section\"]`, at its end)."
  def add_line(%Batch{} = batch, attrs, opts \\ []) do
    write(batch, opts, fn batch ->
      vid = batch.recipe_version_id || invalid!("This batch has no recipe yet. Pick one first.")
      ensure_copy!(batch, vid)
      version = Repo.get!(Version, vid)
      attrs = attrs |> stringify() |> Map.drop(["amount", "auto", "position", "skipped"])
      section = attrs["section"]

      position =
        (Repo.one(
           from(l in BatchRecipeLine,
             where:
               l.batch_id == ^batch.id and l.recipe_version_id == ^vid and
                 l.section == ^to_string(section),
             select: max(l.position)
           )
         ) || -1) + 1

      cs =
        Recipes.copy_line_changeset(
          %Line{version_id: vid, position: position},
          Map.drop(attrs, ["restore_of"]),
          version,
          :create
        )

      fields = changes_or_rollback!(cs)
      check_bittering!(batch.id, vid, nil, fields)

      line =
        %BatchRecipeLine{}
        |> Ecto.Changeset.change(
          fields
          |> Map.take(@line_fields)
          |> Map.merge(%{
            batch_id: batch.id,
            recipe_version_id: vid,
            position: position,
            section: section
          })
        )
        |> Repo.insert!()

      history!(batch, opts, "Added #{name(line)}")
      batch
    end)
  end

  @doc """
  The editor's ✕: a line added on the batch goes; a line from the recipe is
  skipped instead (kept, planned against used shows it).
  """
  def remove_line(%Batch{} = batch, line_ref, opts \\ []) do
    write(batch, opts, fn batch ->
      line = resolve_line!(batch, line_ref, opts)

      if line.source_line_id do
        line |> Ecto.Changeset.change(skipped: true) |> Repo.update!()
        history!(batch, opts, "Skipped #{name(line)}")
      else
        Repo.delete!(line)
        history!(batch, opts, "Removed #{name(line)}")
      end

      batch
    end)
  end

  @doc "A section's lines of the batch's own set in a new order (`attrs[\"ids\"]`: every line, once)."
  def order_lines(%Batch{} = batch, attrs, opts \\ []) do
    write(batch, opts, fn batch ->
      vid = batch.recipe_version_id || invalid!("This batch has no recipe yet. Pick one first.")
      attrs = stringify(attrs)
      section = to_string(attrs["section"])
      ids = attrs["ids"]

      ids =
        if opts[:of] == "version" do
          ensure_copy!(batch, vid)
          map = source_map(batch.id, vid)
          if is_list(ids), do: Enum.map(ids, &Map.get(map, RockcutApi.Ids.parse(&1))), else: nil
        else
          if is_list(ids), do: Enum.map(ids, &RockcutApi.Ids.parse/1), else: nil
        end

      current =
        Repo.all(
          from(l in BatchRecipeLine,
            where:
              l.batch_id == ^batch.id and l.recipe_version_id == ^vid and l.section == ^section,
            select: l.id
          )
        )

      if is_nil(ids) or Enum.sort(ids) != Enum.sort(current),
        do: Repo.rollback({:invalid, %{ids: ["must be every line of the section, each once"]}})

      ids
      |> Enum.with_index()
      |> Enum.each(fn {id, i} ->
        Repo.update_all(from(l in BatchRecipeLine, where: l.id == ^id), set: [position: i])
      end)

      batch
    end)
  end

  ## Mash steps (Stop 5; Stop 1 lead answer 4)

  @doc """
  Add a mash step (infusion rest, mash step, vorlauf, lauter) at the end of
  the batch's own mash, as `Recipes.create_step/3` does for a version: the
  same checks, the settings' minutes by type. The first change makes the
  copy. `{:ok, batch}`.
  """
  def add_step(%Batch{} = batch, attrs, opts \\ []) do
    write(batch, opts, fn batch ->
      vid = own_version!(batch)
      ensure_copy!(batch, vid)
      attrs = stringify(attrs)
      type = attrs["type"]

      unless type in Step.mash_types(),
        do: Repo.rollback({:invalid, %{type: [kept_or_bad(type)]}})

      position =
        (Repo.one(
           from(s in BatchRecipeStep,
             where:
               s.batch_id == ^batch.id and s.recipe_version_id == ^vid and
                 s.type in ^Step.mash_types(),
             select: max(s.position)
           )
         ) || -1) + 1

      attrs =
        if Map.has_key?(attrs, "minutes"),
          do: attrs,
          else: Map.put(attrs, "minutes", default_minutes(type))

      fields = step_fields!(%Step{version_id: vid}, attrs)
      now = DateTime.utc_now(:second)

      Repo.insert!(
        struct(
          BatchRecipeStep,
          Map.merge(fields, %{
            batch_id: batch.id,
            recipe_version_id: vid,
            position: position,
            inserted_at: now,
            updated_at: now
          })
        )
      )

      history!(batch, opts, "Mash step added: #{step_word(type)}")
      batch
    end)
  end

  @doc "Change a mash step of the batch's own mash (`of: \"version\"`: by the recipe's step id)."
  def change_step(%Batch{} = batch, step_ref, attrs, opts \\ []) do
    write(batch, opts, fn batch ->
      step = resolve_step!(batch, step_ref, opts)
      attrs = stringify(attrs) |> Map.drop(["position", "version_id", "batch_id"])

      if Map.has_key?(attrs, "type") and attrs["type"] not in Step.mash_types(),
        do: Repo.rollback({:invalid, %{type: [kept_or_bad(attrs["type"])]}})

      fields =
        step_fields!(
          %Step{
            version_id: step.recipe_version_id,
            type: step.type,
            temp_f: step.temp_f,
            minutes: step.minutes,
            note: step.note
          },
          attrs
        )

      step
      |> Ecto.Changeset.change(fields)
      |> Repo.update!()

      history!(batch, opts, "Mash step changed: #{step_word(fields[:type] || step.type)}")
      batch
    end)
  end

  @doc "Remove a mash step from the batch's own mash."
  def remove_step(%Batch{} = batch, step_ref, opts \\ []) do
    write(batch, opts, fn batch ->
      step = resolve_step!(batch, step_ref, opts)
      Repo.delete!(step)
      history!(batch, opts, "Mash step removed: #{step_word(step.type)}")
      batch
    end)
  end

  @doc "The batch's own mash steps in a new order (`ids`: every mash step, each once)."
  def order_steps(%Batch{} = batch, attrs, opts \\ []) do
    write(batch, opts, fn batch ->
      vid = own_version!(batch)
      ensure_copy!(batch, vid)
      ids = stringify(attrs)["ids"]
      unless is_list(ids), do: Repo.rollback({:invalid, %{ids: ["must be a list"]}})

      mash =
        Repo.all(
          from(s in BatchRecipeStep,
            where:
              s.batch_id == ^batch.id and s.recipe_version_id == ^vid and
                s.type in ^Step.mash_types()
          )
        )

      # The recipe's step ids (`of: "version"`) name their copies.
      by_ref =
        if opts[:of] == "version",
          do: Map.new(mash, &{&1.source_step_id, &1}),
          else: Map.new(mash, &{&1.id, &1})

      ordered = Enum.map(ids, &by_ref[RockcutApi.Ids.parse(to_string(&1))])

      if Enum.any?(ordered, &is_nil/1) or length(Enum.uniq(ordered)) != length(mash),
        do: invalid!("List every mash step once.")

      for {step, i} <- Enum.with_index(ordered) do
        step |> Ecto.Changeset.change(position: i) |> Repo.update!()
      end

      history!(batch, opts, "Mash steps reordered")
      batch
    end)
  end

  defp own_version!(batch),
    do: batch.recipe_version_id || invalid!("This batch has no recipe yet. Pick one first.")

  # The copy step `ref` names (making the copy first for `of: "version"`).
  defp resolve_step!(batch, ref, opts) do
    vid = own_version!(batch)
    ensure_copy!(batch, vid)
    id = RockcutApi.Ids.parse(to_string(ref)) || Repo.rollback(:not_found)

    query =
      if opts[:of] == "version",
        do:
          from(s in BatchRecipeStep,
            where:
              s.batch_id == ^batch.id and s.recipe_version_id == ^vid and s.source_step_id == ^id
          ),
        else:
          from(s in BatchRecipeStep,
            where: s.batch_id == ^batch.id and s.recipe_version_id == ^vid and s.id == ^id
          )

    case Repo.one(query) do
      nil ->
        Repo.rollback(:not_found)

      %{type: t} = s ->
        if t in Step.mash_types(),
          do: s,
          else: Repo.rollback({:invalid, %{type: [kept_or_bad(t)]}})
    end
  end

  # The recipe step's own checks (ranges, places, the note's length).
  defp step_fields!(%Step{} = base, attrs) do
    cs = Step.changeset(base, Map.drop(attrs, ["version_id", "position"]))

    case Ecto.Changeset.apply_action(cs, :update) do
      {:ok, s} -> Map.take(s, [:type, :temp_f, :minutes, :note])
      {:error, cs} -> Repo.rollback(cs)
    end
  end

  defp kept_or_bad(type) when type in ["boil", "whirlpool", "hop_stand"],
    do: "Boil, whirlpool and hop stand follow the recipe's values"

  defp kept_or_bad(_), do: "must be infusion_rest, mash_step, vorlauf or lauter"

  defp default_minutes(type) do
    s = RockcutApi.BrewerySettings.get()

    case type do
      "infusion_rest" -> s.mash_rest_min
      "vorlauf" -> s.vorlauf_min
      "lauter" -> s.lauter_min
      _ -> nil
    end
  end

  defp step_word("infusion_rest"), do: "Rest"
  defp step_word("mash_step"), do: "Mash step"
  defp step_word("vorlauf"), do: "Vorlauf"
  defp step_word("lauter"), do: "Lauter"
  defp step_word(other), do: to_string(other)

  @doc "The batch's own set's salts (`attrs[\"salts\"]`, as `Recipes.put_salts/3` takes them)."
  def put_salts(%Batch{} = batch, attrs, opts \\ []) do
    write(batch, opts, fn batch ->
      vid = batch.recipe_version_id || invalid!("This batch has no recipe yet. Pick one first.")
      ensure_copy!(batch, vid)
      rows = stringify(attrs)["salts"]
      unless is_list(rows), do: Repo.rollback({:invalid, %{salts: ["must be a list"]}})
      now = DateTime.utc_now(:second)

      entries =
        for row <- rows do
          row = stringify(row)

          cs =
            Salt.changeset(%Salt{}, %{
              "version_id" => vid,
              "ingredient_id" => row["ingredient_id"],
              "mash_oz" => row["mash_oz"] || 0,
              "lauter_oz" => row["lauter_oz"] || 0,
              "kettle_oz" => row["kettle_oz"] || 0
            })

          salt = Ecto.Changeset.apply_action(cs, :insert)

          case salt do
            {:ok, s} ->
              %{
                batch_id: batch.id,
                recipe_version_id: vid,
                ingredient_id: s.ingredient_id,
                mash_oz: s.mash_oz,
                lauter_oz: s.lauter_oz,
                kettle_oz: s.kettle_oz,
                inserted_at: now,
                updated_at: now
              }

            {:error, cs} ->
              Repo.rollback(cs)
          end
        end

      if length(Enum.uniq_by(entries, & &1.ingredient_id)) != length(entries),
        do: invalid!("A salt is listed twice.")

      # D72 Stop 3: the salts added on brew day stay (they're the turn's).
      Repo.delete_all(
        from(s in BatchRecipeSalt,
          where:
            s.batch_id == ^batch.id and s.recipe_version_id == ^vid and
              is_nil(s.brew_turn_number)
        )
      )

      if entries != [], do: Repo.insert_all(BatchRecipeSalt, entries)
      history!(batch, opts, "Water salts changed")
      batch
    end)
  end

  @doc """
  §4.2, L14 (Make a draft recipe from this batch): a new draft on turn
  `n`'s recipe with that turn's lines (skipped ones left out), salts and
  steps, with the turn's used amounts as recorded. **No scaling** (D72
  7095, D66 §4.2 and L14 as updated): a turn that hit its volume gives a
  draft with what went in; `each` lines (Whirlfloc tablets) stay whole.
  `{:ok, version}`.
  """
  def make_draft(%Batch{} = batch, n, %User{} = user, opts \\ []) do
    Repo.transaction(
      fn ->
        batch = Repo.get(Batch, batch.id) || Repo.rollback(:not_found)
        turns = batch.turns || 0
        n = to_int(n) || last_finished(batch.id) || turns

        unless n >= 1 and n <= turns,
          do: invalid!("Pick a turn from 1 to #{max(turns, 1)}.")

        turn = Repo.get_by(BrewTurn, batch_id: batch.id, turn_number: n)
        # D66 §4.2: used amounts where the line was checked on that turn, planned elsewhere.
        read = turn && used_lines(lines_for_turn(batch, n), turn)
        read = read || lines_for_turn(batch, n)
        source = read.version_id && Repo.get(Version, read.version_id)
        unless source, do: invalid!("Turn #{n} has no recipe to make a draft from.")

        lines =
          read.lines
          |> Enum.reject(& &1.skipped)
          |> Enum.map(fn l -> l |> Map.take(@line_fields) |> whole_each() end)

        {salts, steps} =
          case read.source do
            :copy ->
              {read.salts |> Enum.map(&draft_salt/1) |> merge_salts(),
               Enum.map(read.steps, &Map.take(&1, [:position, :type, :temp_f, :minutes, :note]))}

            _ ->
              source = Repo.preload(source, [:salts, :steps])

              {Enum.map(source.salts, &draft_salt(Map.from_struct(&1))),
               Enum.map(source.steps, &Map.take(&1, [:position, :type, :temp_f, :minutes, :note]))}
          end

        label = Batches.number_label(Repo.preload(batch, :split_parent), Batches.p_numbers())
        name = opts[:name] || default_draft_name(label, n)

        draft =
          Recipes.draft_from_rows!(source, name, user, %{lines: lines, salts: salts, steps: steps})

        BatchHistory.add!(batch.id, ["Draft made from turn #{n}: #{draft.name}"], user)
        draft
      end,
      mode: :immediate
    )
  end

  defp last_finished(batch_id) do
    Repo.one(
      from(t in BrewTurn,
        where: t.batch_id == ^batch_id and t.status == "finished",
        order_by: [desc: t.turn_number],
        limit: 1,
        select: t.turn_number
      )
    )
  end

  # The turn's lines with each checked line's recorded amount (in the line's
  # unit) and the lot it drew first as its preferred lot.
  defp used_lines(read, %BrewTurn{id: turn_id}) do
    checks =
      Repo.all(
        from(c in RockcutApi.Production.BrewTurnCheck,
          where: c.brew_turn_id == ^turn_id and not is_nil(c.batch_recipe_line_id),
          preload: [movements: ^from(m in RockcutApi.Ingredients.Movement, order_by: m.id)]
        )
      )
      |> Map.new(&{&1.batch_recipe_line_id, &1})

    lines =
      Enum.map(read.lines, fn l ->
        case l.batch_line_id && checks[l.batch_line_id] do
          nil ->
            l

          c ->
            unit = l.unit || c.unit
            amount = RockcutApi.Planning.NeedInput.convert(c.amount, c.unit, unit) || c.amount
            amount = Decimal.round(amount, 4)
            lot = Enum.find_value(c.movements, & &1.lot_id) || l.preferred_lot_id

            %{
              l
              | amount: amount,
                amount_text: fmt(amount),
                preferred_lot_id: lot
            }
        end
      end)

    %{read | lines: lines}
  end

  # "From #41 turn 2" (a planned batch: "From P3 turn 2"), at most 60.
  defp default_draft_name(label, n) do
    label = if label in [nil, ""], do: "batch", else: label
    String.slice("From #{label} turn #{n}", 0, 60)
  end

  # D72 7095: an `each` line (tablets) is a whole number in the draft.
  defp whole_each(%{unit: "each", amount: %Decimal{} = a} = l) do
    whole = Decimal.round(a, 0)

    if Decimal.eq?(whole, a),
      do: l,
      else: %{l | amount: whole, amount_text: Decimal.to_string(whole, :normal)}
  end

  defp whole_each(l), do: l

  defp draft_salt(s),
    do: Map.take(s, [:ingredient_id, :mash_oz, :lauter_oz, :kettle_oz])

  # D72 Stop 3: a salt added on brew day joins the version's salt of the same
  # ingredient (a recipe lists each salt once).
  defp merge_salts(salts) do
    salts
    |> Enum.group_by(& &1.ingredient_id)
    |> Enum.map(fn {_iid, [first | _] = same} ->
      sum = fn k -> Enum.reduce(same, Decimal.new(0), &Decimal.add(&2, Map.get(&1, k) || 0)) end
      %{first | mash_oz: sum.(:mash_oz), lauter_oz: sum.(:lauter_oz), kettle_oz: sum.(:kettle_oz)}
    end)
  end

  ## Write helpers

  defp write(%Batch{} = batch, opts, fun) do
    Repo.transaction(
      fn ->
        batch = Repo.get(Batch, batch.id) || Repo.rollback(:not_found)

        case Batches.check_version(batch.id, opts[:lock_version]) do
          :ok -> :ok
          {:error, {:conflict, _}} -> Repo.rollback({:stale, batch.id})
          {:error, other} -> Repo.rollback(other)
        end

        open!(batch)
        result = fun.(batch)
        Batches.bump_versions!([batch.id])
        # D69 Stop 1: a changed line day finds its addition step (gaps only).
        RockcutApi.Fermentation.Links.sync!([batch.id])
        result
      end,
      mode: :immediate
    )
  end

  @doc false
  def open!(%Batch{split_parent_id: p}) when not is_nil(p),
    do: invalid!(BatchRecipe.part_sentence())

  def open!(%Batch{status: s}) when s in ["completed", "dumped"],
    do: invalid!("This batch is packaged, so its recipe can't change.")

  def open!(_batch), do: :ok

  defp scope!(opts) do
    case opts[:scope] do
      nil -> :batch
      s when s in [:batch, :turn, :remaining] -> s
      s when s in ["batch", "turn", "remaining"] -> String.to_existing_atom(s)
      _ -> invalid!("Pick This turn, All remaining turns or the whole batch.")
    end
  end

  # The copy line `ref` names: a copy line of this batch, or (of: "version")
  # the batch's line copied from that version line, making the copy first.
  defp resolve_line!(batch, ref, opts) do
    id = RockcutApi.Ids.parse(ref) || Repo.rollback(:not_found)

    if opts[:of] == "version" do
      source = Repo.get(Line, id) || Repo.rollback(:not_found)
      unless source.version_id in versions_used(batch), do: Repo.rollback(:not_found)
      ensure_copy!(batch, source.version_id)

      Repo.one(
        from(l in BatchRecipeLine,
          where:
            l.batch_id == ^batch.id and l.recipe_version_id == ^source.version_id and
              l.source_line_id == ^id,
          order_by: l.id,
          limit: 1
        )
      ) || Repo.rollback(:not_found)
    else
      Repo.get_by(BatchRecipeLine, id: id, batch_id: batch.id) || Repo.rollback(:not_found)
    end
  end

  # The batch's version and every turn's own pick.
  defp versions_used(batch) do
    picks =
      Repo.all(
        from(t in BrewTurn,
          where: t.batch_id == ^batch.id and not is_nil(t.recipe_version_id),
          select: t.recipe_version_id
        )
      )

    Enum.uniq(Enum.reject([batch.recipe_version_id | picks], &is_nil/1))
  end

  defp source_map(batch_id, vid) do
    Repo.all(
      from(l in BatchRecipeLine,
        where: l.batch_id == ^batch_id and l.recipe_version_id == ^vid,
        order_by: l.id,
        select: {l.source_line_id, l.id}
      )
    )
    |> Enum.reverse()
    |> Map.new()
  end

  # Turns a `:turn` / `:remaining` change applies to (each on the line's version).
  defp scope_turns!(batch, line, scope, turn) do
    n = to_int(turn) || invalid!("Pick the turn this change is for.")
    turns = Repo.all(from(t in BrewTurn, where: t.batch_id == ^batch.id, order_by: t.turn_number))
    this = Enum.find(turns, &(&1.turn_number == n)) || invalid!("This batch has no turn #{n}.")

    on_line? = fn t ->
      (t.recipe_version_id || batch.recipe_version_id) == line.recipe_version_id
    end

    unless on_line?.(this),
      do: invalid!("Turn #{n} brews another recipe, so this line isn't one of its lines.")

    case scope do
      :turn ->
        [n]

      :remaining ->
        later =
          for t <- turns,
              t.turn_number > n,
              t.status == "not_started",
              on_line?.(t),
              do: t.turn_number

        [n | later]
    end
  end

  defp change_batch_line!(batch, line, attrs, opts) do
    {skipped, attrs} = Map.pop(attrs, "skipped")

    attrs =
      Map.drop(attrs, ["amount", "auto", "section", "position", "version_id", "move_bittering"])

    version = Repo.get!(Version, line.recipe_version_id)
    attrs = drop_bittering_on_use(line, attrs)

    fields =
      if attrs == %{} do
        %{}
      else
        cs = Recipes.copy_line_changeset(as_line(line, nil), attrs, version, :update)
        changes_or_rollback!(cs)
      end

    fields = Map.take(fields, @line_fields)

    if Map.get(fields, :bittering),
      do: check_bittering!(batch.id, line.recipe_version_id, line.id, fields)

    fields =
      case skipped do
        nil -> fields
        v -> Map.put(fields, :skipped, v in [true, "true"])
      end

    before = line
    line = line |> Ecto.Changeset.change(fields) |> Repo.update!()
    history!(batch, opts, describe(before, line, fields, nil))
    batch
  end

  defp change_turn_lines!(batch, line, attrs, turns, opts) do
    {skipped, attrs} = Map.pop(attrs, "skipped")

    allowed =
      Enum.map(@override_fields -- [:skipped, :amount, :unit], &to_string/1) ++ ["amount_text"]

    extra = Map.keys(attrs) -- allowed

    if extra != [],
      do: invalid!("A turn's own change is its amount, lot, product, Use or minutes.")

    version = Repo.get!(Version, line.recipe_version_id)

    for n <- turns do
      current = turn_line(line, n)

      fields =
        if attrs == %{} do
          %{}
        else
          current
          |> as_line(nil)
          |> Recipes.copy_line_changeset(attrs, version, :update)
          |> changes_or_rollback!()
          |> Map.take(@override_fields)
        end

      fields =
        case skipped do
          nil -> fields
          v -> Map.put(fields, :skipped, v in [true, "true"])
        end

      put_override!(batch, line, n, fields)
    end

    history!(batch, opts, describe(line, line, Map.new(attrs, fn {k, v} -> {k, v} end), turns))
    batch
  end

  # The line as turn `n` has it (its own values on the batch line).
  defp turn_line(line, n) do
    case Repo.get_by(BatchTurnOverride, batch_recipe_line_id: line.id, turn_number: n) do
      nil ->
        line

      ov ->
        Map.merge(
          line,
          ov |> Map.take(@override_fields) |> Map.reject(fn {_, v} -> is_nil(v) end)
        )
    end
  end

  defp turn_value(line, n, field), do: Map.get(turn_line(line, n), field)

  # D66 local QA gap 6 (spec §5.3, 6896): the turn screen's Change… sends the
  # line's values as the screen showed them (`previous`); a value someone
  # changed since is `{:stale_line, line_id}`, never a silent overwrite.
  @previous_keys ~w(amount_text preferred_lot_id minutes product_id ingredient_id form use)

  defp check_previous!(_line, previous, _n) when not is_map(previous), do: :ok

  defp check_previous!(line, previous, n) do
    current = if n, do: turn_line(line, n), else: line

    stale? =
      Enum.any?(previous, fn {key, seen} ->
        key = to_string(key)

        key in @previous_keys and
          same_value(Map.get(current, String.to_existing_atom(key))) != same_value(seen)
      end)

    if stale?, do: Repo.rollback({:stale_line, line.id}), else: :ok
  end

  defp same_value(v) when v in [nil, ""], do: nil
  defp same_value(%Decimal{} = d), do: d |> Decimal.normalize() |> Decimal.to_string(:normal)
  defp same_value(v) when is_integer(v), do: Integer.to_string(v)
  defp same_value(v) when is_float(v), do: same_value(Decimal.from_float(v))

  defp same_value(v) when is_binary(v) do
    t = String.trim(v)

    case Decimal.parse(t) do
      {d, ""} -> same_value(d)
      _ -> if t == "", do: nil, else: t
    end
  end

  defp same_value(v), do: to_string(v)

  defp put_override!(batch, line, n, fields) do
    fields = Map.take(fields, @override_fields)

    case Repo.get_by(BatchTurnOverride, batch_recipe_line_id: line.id, turn_number: n) do
      nil ->
        %BatchTurnOverride{batch_id: batch.id, batch_recipe_line_id: line.id, turn_number: n}
        |> Ecto.Changeset.change(fields)
        |> Repo.insert!()

      ov ->
        ov |> Ecto.Changeset.change(fields) |> Repo.update!()
    end
  end

  defp as_line(%{} = line, _),
    do:
      struct(
        Line,
        line
        |> Map.take(@line_fields)
        |> Map.merge(%{id: line.id, version_id: line.recipe_version_id})
      )

  defp changes_or_rollback!(%Ecto.Changeset{valid?: true} = cs), do: cs.changes
  defp changes_or_rollback!(cs), do: Repo.rollback(cs)

  # D66 Stop 0 (6507) here too: the bittering line's Use moved off Boil / First Wort clears the mark.
  defp drop_bittering_on_use(%{bittering: true}, %{"use" => use} = attrs) when is_binary(use) do
    if use in Line.bittering_uses() or attrs["bittering"] in [true, "true"],
      do: attrs,
      else: Map.put(attrs, "bittering", false)
  end

  defp drop_bittering_on_use(_line, attrs), do: attrs

  # One bittering line per copy set.
  defp check_bittering!(batch_id, vid, line_id, fields) do
    if Map.get(fields, :bittering) do
      other =
        from(l in BatchRecipeLine,
          where: l.batch_id == ^batch_id and l.recipe_version_id == ^vid and l.bittering
        )
        |> then(fn q -> if line_id, do: where(q, [l], l.id != ^line_id), else: q end)
        |> Repo.exists?()

      if other,
        do: Repo.rollback({:invalid, %{bittering: ["Only one hop can be the bittering hop"]}})
    end

    :ok
  end

  defp shift_positions!(line) do
    from(l in BatchRecipeLine,
      where:
        l.batch_id == ^line.batch_id and l.recipe_version_id == ^line.recipe_version_id and
          l.section == ^line.section and l.position > ^line.position
    )
    |> Repo.update_all(inc: [position: 1])
  end

  ## History

  defp history!(batch, opts, text), do: BatchHistory.add!(batch.id, [text], opts[:actor])

  defp describe(before, after_, fields, turns) do
    changes =
      cond do
        Map.get(fields, :skipped) == true or fields["skipped"] in [true, "true"] ->
          "skipped"

        Map.get(fields, :skipped) == false ->
          "back in"

        Map.has_key?(fields, :product_id) and before.product_id != after_.product_id ->
          "replaced with #{product_name(after_.product_id)}"

        Map.has_key?(fields, :amount) or Map.has_key?(fields, "amount_text") ->
          "#{fmt(before.amount)} → #{fmt(Map.get(fields, :amount) || fields["amount_text"])} #{before.unit}"

        true ->
          "changed"
      end

    "Own recipe: #{name(before)} #{changes}#{turns_text(turns)}"
  end

  defp turns_text(nil), do: ""
  defp turns_text([n]), do: " (turn #{n})"
  defp turns_text(list), do: " (turns #{Enum.join(list, ", ")})"

  defp name(%{product_id: pid}) when not is_nil(pid), do: product_name(pid)

  defp name(%{ingredient_id: iid, form: form}) when not is_nil(iid) do
    iname =
      Repo.one(from(i in RockcutApi.Brewing.Ingredient, where: i.id == ^iid, select: i.name))

    "#{iname} #{form}"
  end

  defp name(_), do: "a line"

  defp product_name(pid) do
    case Repo.one(
           from(p in RockcutApi.Ingredients.Product,
             where: p.id == ^pid,
             preload: [:manufacturer, ingredient: :category]
           )
         ) do
      nil -> "a product"
      p -> RockcutApi.Ingredients.Products.display_name(p) || p.name
    end
  end

  defp fmt(nil), do: "—"
  defp fmt(%Decimal{} = d), do: d |> Decimal.normalize() |> Decimal.to_string(:normal)
  defp fmt(other), do: to_string(other)

  defp invalid!(sentence), do: Repo.rollback({:invalid, %{base: [sentence]}})

  defp stringify(attrs), do: Map.new(attrs, fn {k, v} -> {to_string(k), v} end)

  defp to_int(i) when is_integer(i), do: i

  defp to_int(s) when is_binary(s) do
    case Integer.parse(s) do
      {i, ""} -> i
      _ -> nil
    end
  end

  defp to_int(_), do: nil
end
