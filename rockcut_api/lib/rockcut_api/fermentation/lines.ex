defmodule RockcutApi.Fermentation.Lines do
  @moduledoc """
  D69 §5.1–5.3 (decisions 3, 7, L9, L13): a batch's **dry hop and
  fermenter lines** after brew day, **summed** per item, recipe day and
  kind across its turns: "Citra T90 · 4 lb · 2 turns × 2 lb".

    * A line is a dry hop (`kind` `dry_hop`, section `hop_dry`) or a
      fermenter line (`other`, `use: "fermenter"`: sugar, fruit, spice and
      process aid lines). Its **recipe day** is the line's `day` (the
      version line, copy line or turn value; nil is day 0).
    * **Which turns** (L9): every planned turn while the batch is planned or
      brewing; once Brew day is checked off, only the turns brewed (started
      or finished). A batch with no turn started (No brew record) counts
      its planned turns.
    * Each turn's lines come from `BatchCopy.lines_for_turn/2` (the one
      reader); skipped lines are left out; amounts are in the item's unit
      (`NeedInput.convert/3`); an auto process aid's amount is its turn's
      calculated one (`BrewDay.auto_amounts/3`).
    * **Split parts** (L13): a part's lines are its parent's at the part's
      share; a parent with parts has none (its parts carry them), as in
      D67's need.

  Each summed line: `key` ("dry_hop:7:hop-12-T90", the line's id in the
  API), `recipe_day`, `kind`, `item`, `section`, `use`, `product_id`,
  `ingredient_id`, `form`, `name`, `unit`, `amount` (nil when no turn has
  one), `per_turn` (`[%{turn, amount}]`), `preferred_lot_id`, and (D69
  Stop 2) `refs`: the recipe lines it sums, `[%{id, of}]` (`of` "version"
  for a version's line not copied yet), for Remove from this batch.
  D69 Stop 3 (decision 43): `added`, the line's + Add addition part
  (`%{id, amount, amount_text}`, the batch's total; nil: none). An added
  line of the same item, day and kind as a recipe line is summed into it;
  any other is its own line with no turns. Read-only.

  D73 (spec §6): a **part's** removed lines (`RemovedLine`) are left out
  before the added ones are summed in, so a line added later with the same
  item, day, and kind is its own and shows. `removed/1` gives the removed
  ones, for the screen and Undo. An unsplit batch's are skipped in its own
  recipe; its rows take nothing off here.
  """
  import Ecto.Query

  alias RockcutApi.Repo
  alias RockcutApi.Brewing.{Batch, BrewTurn}
  alias RockcutApi.Fermentation.{AddedLine, Links, RemovedLine}
  alias RockcutApi.Ingredients.{Product, Products}
  alias RockcutApi.Planning.NeedInput
  alias RockcutApi.Production.{BatchCopy, BatchRecipe, BrewDay}

  @brewed_statuses ~w(fermenting conditioning completed dumped)

  @doc "`\"dry_hop\"`, `\"other\"`, or nil for a line used on brew day (or yeast)."
  def kind(%{section: "hop_dry"}), do: "dry_hop"
  def kind(%{section: "yeast"}), do: nil
  def kind(%{use: "fermenter"}), do: "other"
  def kind(_line), do: nil

  @doc "The line's recipe day (nil is day 0)."
  def recipe_day(%{day: day}) when is_integer(day), do: day
  def recipe_day(_line), do: 0

  @doc "The batch whose recipe and turns `batch` brews (a part's parent; itself otherwise)."
  def root(%Batch{split_parent_id: nil} = batch), do: batch
  def root(%Batch{split_parent_id: id}), do: Repo.get!(Batch, id)

  @doc "The turns that count for `batch`'s later lines (see the moduledoc, L9)."
  def counted_turns(%Batch{} = batch) do
    root = root(batch)
    planned = if root.turns && root.turns > 0, do: Enum.to_list(1..root.turns), else: []

    if root.status in @brewed_statuses do
      brewed =
        Repo.all(
          from(t in BrewTurn,
            where: t.batch_id == ^root.id and t.status != "not_started",
            order_by: t.turn_number,
            select: t.turn_number
          )
        )

      if brewed == [], do: planned, else: brewed
    else
      planned
    end
  end

  @doc "The batch's summed later lines (see the moduledoc), in recipe day, kind, name order."
  def lines(%Batch{} = batch) do
    if batch.split_parent_id == nil and has_parts?(batch), do: [], else: own_lines(batch)
  end

  @doc """
  QA fix 3 (GAP 24): `batch`'s lines as if it had no parts. A split parent
  has no lines of its own (`lines/1`), but what it checked before the split
  is its record: `Checks.parent_checked/1` reads those here.
  """
  def own_lines(%Batch{} = batch) do
    batch
    |> recipe_lines(&if(Map.get(&1, :skipped, false), do: nil, else: &1))
    |> drop_removed(batch)
    |> merge_added(added(batch.id))
    |> drop_parent_checked(batch)
    |> sort()
  end

  defp sort(lines), do: Enum.sort_by(lines, &{&1.recipe_day, &1.kind, &1.name})

  # The recipe lines `pick` keeps (the line, or nil), summed. `unskip`: the
  # copy lines it keeps though they're skipped (their auto amounts).
  defp recipe_lines(%Batch{} = batch, pick, unskip \\ []) do
    root = root(batch)

    share =
      if batch.split_parent_id,
        do: BatchRecipe.share(batch.volume_bbl, root.volume_bbl) || Decimal.new(1),
        else: Decimal.new(1)

    per_turn =
      for n <- counted_turns(batch),
          read = BatchCopy.lines_for_turn(root, n),
          kept = read.lines |> Enum.map(pick) |> Enum.reject(&is_nil/1),
          autos = BrewDay.auto_amounts(root, n, kept, unskip: unskip),
          line <- kept,
          kind = kind(line),
          kind != nil,
          item = item(line),
          item != nil,
          do: {n, kind, item, line, Map.get(autos, line.id)}

    products = products(per_turn)

    per_turn
    |> Enum.group_by(fn {_n, kind, item, line, _} -> {recipe_day(line), kind, item} end)
    |> Enum.map(fn {{day, kind, item}, rows} ->
      summed(day, kind, item, rows, products, share)
    end)
  end

  ## Removed lines (D73 §6)

  # A part's removed lines. An unsplit batch's are skipped in its recipe.
  defp drop_removed(lines, %Batch{split_parent_id: nil}), do: lines

  defp drop_removed(lines, %Batch{id: id}) do
    removed = MapSet.new(removed_rows(id), &row_key/1)
    Enum.reject(lines, &MapSet.member?(removed, &1.key))
  end

  @doc """
  The lines taken off `batch` and not put back, as `lines/1` gives a line
  (its amount is what Undo brings back), with `removed` (the `RemovedLine`,
  who and device loaded) and `step_id` (the step its day is tied to). A
  part's own only; none on a split's parent. A row whose line is gone from
  the recipe, or back in it (someone put it back in the batch recipe
  editor), isn't listed.
  """
  def removed(%Batch{} = batch) do
    rows = Map.new(removed_rows(batch.id), &{row_key(&1), &1})

    cond do
      rows == %{} ->
        []

      batch.split_parent_id ->
        batch
        |> recipe_lines(&if(Map.get(&1, :skipped, false), do: nil, else: &1))
        |> drop_parent_checked(batch)
        |> with_rows(rows, batch)

      has_parts?(batch) ->
        []

      true ->
        ids = Enum.flat_map(rows, fn {_key, r} -> r.copy_line_ids end)
        batch |> recipe_lines(&skipped_by(&1, rows), ids) |> with_rows(rows, batch)
    end
  end

  # An unsplit batch's line that its row skipped and still is (a turn's own
  # skip isn't the row's, so that turn has none to bring back).
  defp skipped_by(line, rows) do
    with true <- Map.get(line, :skipped, false),
         false <- :skipped in Map.get(line, :overridden, []),
         kind when kind != nil <- kind(line),
         item when item != nil <- item(line),
         %RemovedLine{copy_line_ids: ids} <- rows[key(kind, recipe_day(line), item)],
         true <- line.batch_line_id in ids do
      %{line | skipped: false}
    else
      _ -> nil
    end
  end

  defp with_rows(lines, rows, batch) do
    links = Map.get(Links.by_batch([batch.id]), batch.id, %{})

    for l <- sort(lines), row = rows[l.key] do
      link = Map.get(links, {l.recipe_day, l.kind})
      Map.merge(l, %{removed: row, step_id: link && link.step_id})
    end
  end

  defp removed_rows(batch_id) do
    Repo.all(
      from(r in RemovedLine, where: r.batch_id == ^batch_id, preload: [:removed_by, :device])
    )
  end

  defp row_key(%RemovedLine{} = r), do: key(r.kind, r.recipe_day, RemovedLine.item(r))

  # D69 QA fix 2 (GAP 19): a line checked on the parent before the split
  # stays on the parent's record (its check, the Log); a part has none of it
  # left to do.
  defp drop_parent_checked(lines, %Batch{split_parent_id: nil}), do: lines

  defp drop_parent_checked(lines, %Batch{split_parent_id: parent_id}) do
    checked = parent_checked_keys(parent_id)
    Enum.reject(lines, &MapSet.member?(checked, &1.key))
  end

  @doc "QA fix 2 (GAP 19): the line keys checked on batch `batch_id` (`kind:day:item`)."
  def parent_checked_keys(batch_id) do
    Repo.all(
      from(c in RockcutApi.Fermentation.Check,
        where: c.batch_id == ^batch_id,
        select: {c.kind, c.recipe_day, c.product_id, c.ingredient_id, c.form}
      )
    )
    |> MapSet.new(fn
      {"dry_hop", day, _p, i, f} -> key("dry_hop", day, {:hop, i, f})
      {kind, day, p, _i, _f} -> key(kind, day, {:product, p})
    end)
  end

  ## + Add addition (decision 43)

  @doc "Batch `batch_id`'s lines added with + Add addition (`Fermentation.AddedLine`), with their item."
  def added(batch_id) do
    Repo.all(
      from(a in AddedLine,
        where: a.batch_id == ^batch_id,
        order_by: a.id,
        preload: [:ingredient, product: [:ingredient, :manufacturer]]
      )
    )
  end

  # Lead decisions 3_1 #2: an added line of the same item, day and kind as a
  # recipe line is summed into it (`added` names its part); any other is a
  # line of its own (no turns).
  defp merge_added(lines, []), do: lines

  defp merge_added(lines, added) do
    by_key = Map.new(lines, &{&1.key, &1})

    by_key =
      Enum.reduce(added, by_key, fn a, acc ->
        item = AddedLine.item(a)
        key = key(a.kind, a.recipe_day, item)
        part = %{id: a.id, amount: a.amount, amount_text: a.amount_text}

        case Map.get(acc, key) do
          nil ->
            Map.put(acc, key, added_line(a, key, item, part))

          line ->
            total = Decimal.add(line.amount || Decimal.new(0), a.amount)
            Map.put(acc, key, %{line | amount: total} |> Map.put(:added, part))
        end
      end)

    Map.values(by_key)
  end

  defp added_line(%AddedLine{} = a, key, item, part) do
    {name, unit} =
      case item do
        {:hop, _, form} ->
          {"#{a.ingredient && a.ingredient.name} #{form}", "lb"}

        {:product, _} ->
          {(a.product && Products.display_name(a.product)) || "A line",
           (a.product && a.product.unit) || a.unit}
      end

    %{
      key: key,
      recipe_day: a.recipe_day,
      kind: a.kind,
      item: item,
      section: a.section,
      use: a.use,
      product_id: a.product_id,
      ingredient_id: a.ingredient_id || (a.product && a.product.ingredient_id),
      form: a.form,
      name: name,
      unit: unit,
      amount: a.amount,
      per_turn: [],
      preferred_lot_id: a.preferred_lot_id,
      refs: [],
      added: part
    }
  end

  @doc "The `key` of a summed line: `kind:day:item`."
  def key(kind, day, {:hop, i, form}), do: "#{kind}:#{day}:hop-#{i}-#{form}"
  def key(kind, day, {:product, p}), do: "#{kind}:#{day}:p-#{p}"

  @doc "Whether `batch` has split parts."
  def has_parts?(%Batch{id: id}),
    do: Repo.exists?(from(b in Batch, where: b.split_parent_id == ^id))

  defp item(%{section: "hop_dry", ingredient_id: i, form: f}) when not is_nil(i), do: {:hop, i, f}
  defp item(%{section: "hop_dry"}), do: nil
  defp item(%{product_id: p}) when not is_nil(p), do: {:product, p}
  defp item(_), do: nil

  defp products(rows) do
    ids = for {_, _, {:product, p}, _, _} <- rows, uniq: true, do: p

    if ids == [],
      do: %{},
      else:
        Repo.all(from(p in Product, where: p.id in ^ids, preload: [:ingredient, :manufacturer]))
        |> Map.new(&{&1.id, &1})
  end

  defp summed(day, kind, item, rows, products, share) do
    {_, _, _, first, _} = hd(rows)

    {name, unit} =
      case item do
        {:hop, _, form} ->
          {"#{first.ingredient_name} #{form}", "lb"}

        {:product, pid} ->
          p = products[pid]
          {(p && Products.display_name(p)) || first.ingredient_name || "A line", p && p.unit}
      end

    per_turn =
      rows
      |> Enum.group_by(fn {n, _, _, _, _} -> n end)
      |> Enum.sort_by(&elem(&1, 0))
      |> Enum.map(fn {n, list} ->
        amounts =
          for {_, _, _, line, auto} <- list do
            raw = if Map.get(line, :auto) && auto, do: auto, else: line.amount
            raw && NeedInput.convert(raw, line.unit || unit, unit || line.unit)
          end

        amount =
          if Enum.all?(amounts, &is_nil/1),
            do: nil,
            else:
              amounts
              |> Enum.reject(&is_nil/1)
              |> Enum.reduce(&Decimal.add/2)
              |> Decimal.mult(share)
              |> Decimal.round(4)

        %{turn: n, amount: amount}
      end)

    total =
      case Enum.reject(per_turn, &is_nil(&1.amount)) do
        [] -> nil
        list -> list |> Enum.map(& &1.amount) |> Enum.reduce(&Decimal.add/2)
      end

    %{
      key: key(kind, day, item),
      recipe_day: day,
      kind: kind,
      item: item,
      section: first.section,
      use: first.use,
      product_id: elem_product(item),
      ingredient_id: elem_ingredient(item, first),
      form: elem_form(item),
      name: name,
      unit: unit || first.unit,
      amount: total,
      per_turn: per_turn,
      preferred_lot_id: Map.get(first, :preferred_lot_id),
      refs: refs(rows),
      added: nil
    }
  end

  # The batch's copy lines (or a version's lines not copied yet) the summed line comes from.
  defp refs(rows) do
    rows
    |> Enum.map(fn {_, _, _, line, _} ->
      case Map.get(line, :batch_line_id) do
        nil -> %{id: line.id, of: "version"}
        id -> %{id: id, of: nil}
      end
    end)
    |> Enum.uniq()
  end

  defp elem_product({:product, p}), do: p
  defp elem_product(_), do: nil
  defp elem_ingredient({:hop, i, _}, _), do: i
  defp elem_ingredient(_, line), do: Map.get(line, :ingredient_id)
  defp elem_form({:hop, _, f}), do: f
  defp elem_form(_), do: nil
end
