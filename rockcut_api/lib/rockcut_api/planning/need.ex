defmodule RockcutApi.Planning.Need do
  @moduledoc """
  D67 §5 (decisions 3–6, L5, L6, L7, L9, L16): **planned need**, what every
  planned batch will use, on the day it's used, set against stock in that
  order. Pure, like `Recipes.Calc`: no Repo, no clock. `Planning.NeedInput`
  builds the input from the database in a fixed number of queries; every
  caller (the schedule read, the batch Need tab, the product and Use order
  pages, To order) runs the same `compute/1` on it, so they agree.

  Planned need is a calculated requirement, not a reservation: nothing is
  held and nothing leaves inventory here (decision 4).

  ## Input

      %{
        today: Date,
        batches: [%{id, label, p_number ("P3" | nil), part_number, status,
                    pencilled, brew_days: [day 1, day 2 (two-day brews)],
                    version_id, turns, day_one_turns, two_days,
                    share (Decimal, a split's part; nil otherwise),
                    parent_id, has_parts, volume_bbl, target_yield_bbl,
                    number, brand, substitutions: %{line_id => %{item, amount}}}],
        versions: %{version_id => [%{id, section, use, day, position, item,
                                      amount (per turn, in the item's unit; nil
                                      = no amount), preferred_lot_id}]},
        items: %{item => %{name, unit, type_key, fallback_product_id}},
        lots: [%{id, lot_number, product_id, ingredient_id, form,
                 received_date, use_position, status,
                 on_hand: %{location_id => Decimal}}],
        positions: %{location_id => position}
      }

  An **item** is what a line draws from: `{:product, id}` (grain, sugars,
  fruit, spices, process aids), `{:hop, ingredient_id, form}` (a hop
  variety + form, through its use list) or `{:salt, ingredient_id}` (a water
  salt on the version, L6: across the salt's products). A part's batch map
  carries its parent's version and turns (L3) and its `share`.

  ## What counts (§5.1, decisions 3 and 5, L5, L6)

  Planned, unbrewed batches with a recipe; pencilled batches never (their
  own entries are worked out, `counted: false`, reason `"pencilled"`); see
  `counts/4` for brewed batches (the L5 interim rule). Yeast is never a
  line here (D66: brinks); water isn't a line; salts count.

  ## Amount and day (§5.2)

  Per-turn amount × the turns that day (× the part's share). Brew-day lines
  (mash, boil, First Wort, whirlpool, hop stand, kettle, flame out, salts)
  go on the brew day of their turns (`BatchRecipe.turns_by_day/3`: a
  two-day 2 + 1 puts two thirds on day 1); dry hop and fermenter lines on
  the first brew day + the line's day.

  **A split's parts:** the parent brews every turn, so the brew-day lines
  are the parent's. The dry hop and fermenter lines are the parts', each
  its share; the parent doesn't count them. A part shows its share of the
  brew-day lines too (`on_parent: true`), never counted, so its Need tab
  reads as its share of the whole recipe.

  ## Draws

  In order (use day, then first brew day, then P-number, then batch, line),
  each counted entry takes from its item's stock in **the one draw order**
  (`Locations.draw_order/5`, lead decisions 1 item 7): the line's lot
  preference first while it has stock anywhere; then every piece (lot ×
  location) in a location ready to use for the item's type before any that
  isn't; within each, the oldest lot (hops: the variety + form's use list,
  D63; no date is the oldest); within a lot, the smallest share first (ties:
  the location listed first). Readiness comes from the input's `readiness`
  (none: no location is available, so the order is lot age, then share).
  Stock = on hand in **every** location (Ready to use orders it, never
  reduces it, §8.3), expired lots never, minus what earlier entries took. On
  order never covers a shortage (L7).

  **Pencilled** entries (gap 3) are worked out as if the batch were planned,
  in their place in the order: against the stock the counted entries before
  them leave, less what the same batch's (or split tree's) earlier entries
  would take, with Short where it runs out. Nothing they take is kept for
  any other batch.

  ## Rounding (L16)

  Full precision inside (Decimals). `places/1`: `each` 0, `oz` 1, every
  other unit 2. A shortage is real only when it is above 0 after rounding
  half up to those places (so 0.004 lb short is covered; 0.005 lb is
  0.01 lb short); `short` is then the rounded amount, else 0.

  ## Output (`compute/1`)

    * `entries`: every entry in draw order: `batch_id`, `label`, `line_id`,
      `section`, `use`, `item`, `name`, `unit`, `type_key`, `amount`,
      `use_day`, `brew_day`, `turn_day` (1 or 2 for brew-day lines, nil
      after), `kind` (`:brew_day` / `:later`), `counted`, `reason` (nil,
      `"pencilled"`, `"brewed"`, `"used"`, `"packaged"`), `on_parent`,
      `no_amount`, `substitute_for` (nil, or `%{item, name}` of the line's
      own product when a substitute takes its place, Stop 5),
      `preferred_lot_id`, `preference` (nil, `"used"`,
      `"used_up"`), `draws` (`[%{lot_id, lot_number, product_id,
      location_id, amount}]`), `short` (rounded, 0 when covered),
      `short_raw`, `short_product_id` (the product a shortage is ordered
      as, `by_product`'s rule; nil when covered).
    * `by_batch`: `%{batch_id => [entry]}` in draw order (what the Need tab
      shows, a part's `on_parent` entries included).
    * `batches`: `%{batch_id => %{has_recipe, counted, lines, lines_short,
      volume_bbl, turns, target_yield_bbl}}` (the Gantt's summary; Stop 5's
      volume vs turns × yield facts).
    * `items`: per item, counted entries only: `%{total, unit, name,
      batches: [%{batch_id, label, brew_day, use_day, amount}]}`.
    * `by_product`: the same per product. A hop or salt item's need is
      split across its products by the lots it draws (L9); a shortfall goes
      to the preferred lot's product, else the item's
      `fallback_product_id` (the product with the most recent order).
    * `item_info`: the input's `items` (name, unit, type key, products).
    * `readiness`: the input's (`Locations.readiness/0`), when given.

  ## Substitutes (Stop 5, §6.2 item 2, L10)

  A batch's substitution for a line (its root's, for a part) replaces the
  line's item and per-turn amount for that batch only; the entry keeps
  `line_id` and says what it stands in for (`substitute_for`). No lot
  preference carries over.
  """

  alias RockcutApi.Production.BatchRecipe

  @zero Decimal.new(0)

  # §5.2: dry hop and fermenter lines are used after the brew day.
  @later_uses ~w(fermenter)

  @doc "Display places for a unit (L16): each 0, oz 1, everything else 2."
  def places(unit) when unit in ["each", "tablets", "bricks", "pitchables"], do: 0
  def places("oz"), do: 1
  def places(_unit), do: 2

  @doc "`amount` rounded half up to `unit`'s display places."
  def display(nil, _unit), do: nil
  def display(%Decimal{} = amount, unit), do: Decimal.round(amount, places(unit), :half_up)

  @doc "Planned need for `input` (see the moduledoc)."
  def compute(input) do
    today = input.today
    lots = Map.new(input.lots, &{&1.id, &1})
    order = lot_order(input.lots)

    entries =
      input.batches
      |> Enum.flat_map(
        &(batch_entries(&1, input.versions, input.items, today) ++
            added_entries(&1, input.items, today))
      )
      |> Enum.sort_by(&sort_key/1)

    ctx = %{
      order: order,
      lots: lots,
      positions: input.positions,
      available: available(Map.get(input, :readiness))
    }

    {entries, _acc} =
      Enum.map_reduce(entries, {stock(input.lots), %{}}, fn e, acc -> draw(e, acc, ctx) end)

    entries = Enum.map(entries, &put_short_product(&1, lots, input.items))
    counted = Enum.filter(entries, & &1.counted)

    %{
      readiness: Map.get(input, :readiness),
      entries: entries,
      by_batch: Enum.group_by(entries, & &1.batch_id),
      batches: summaries(input.batches, entries),
      items: totals(counted, & &1.item, input.items),
      by_product: by_product(counted, lots, input.items),
      item_info: input.items
    }
  end

  ## What counts

  @doc """
  Whether a batch's entry counts as need, and why not: `{true, nil}` or
  `{false, reason}`. `kind` is `:brew_day` or `:later`.

    * pencilled (the batch or its parent): never (decision 3);
    * planned: always;
    * packaged (`completed`) or dumped: never;
    * **D66 §4.3 (L4):** a batch with an approved "No brew record" counts
      no brew-day lines; a `brewing` batch's brew-day lines count per turn
      until the line is checked off on that turn or the turn is finished
      (`batch.done`, see `batch_entries/4`): on hand has dropped by what
      was recorded. Once brew day is checked off (fermenting and later) its
      brew-day lines don't count;
    * **D69 §5.3 (replaces D67's L5 interim rule):** a brewed batch's dry
      hop and fermenter lines count **until checked off** (a checked one is
      `counted: false`, reason `"checked"`, see `own/8`); an unchecked
      line past its day still counts. `use_day` and `today` are no longer
      read; they stay for the callers.
  """
  def counts(batch, kind, _use_day, _today) do
    cond do
      batch.pencilled -> {false, "pencilled"}
      kind == :brew_day and Map.get(batch, :no_record, false) -> {false, "no_record"}
      batch.status == "planned" -> {true, nil}
      batch.status in ["completed", "dumped"] -> {false, "packaged"}
      kind == :brew_day and batch.status == "brewing" -> {true, nil}
      kind == :brew_day -> {false, "brewed"}
      true -> {true, nil}
    end
  end

  ## Entries

  defp batch_entries(%{version_id: nil}, _versions, _items, _today), do: []
  defp batch_entries(%{turns: nil}, _versions, _items, _today), do: []
  defp batch_entries(%{brew_days: []}, _versions, _items, _today), do: []

  # D66 §4.3: a batch whose turns read their own lines (a pick, a copy, a
  # turn's own values): each turn counts its own set, on its day. Turns on
  # the same set and day are one entry (× those turns), as D67's are.
  defp batch_entries(%{turn_sets: keys} = batch, versions, items, today) when is_list(keys) do
    [day_one | rest] = batch.brew_days
    day_two = List.first(rest) || Date.add(day_one, 1)

    {t1, _t2} =
      BatchRecipe.turns_by_day(batch.turns, batch.two_days == true, batch.day_one_turns)

    share = batch.share || Decimal.new(1)
    part? = not is_nil(batch.parent_id)

    turns =
      keys
      |> Enum.with_index(1)
      |> Enum.reject(fn {key, _n} -> is_nil(key) end)

    brew_groups =
      turns
      |> Enum.group_by(fn {key, n} -> {key, if(n <= t1, do: 1, else: 2)} end)
      |> Enum.sort_by(fn {{_key, day}, list} -> {day, list |> hd() |> elem(1)} end)

    # D69 L9: after Brew day, only the turns brewed.
    brewed = Map.get(batch, :brewed_turns)

    later_groups =
      turns
      |> Enum.filter(fn {_key, n} -> is_nil(brewed) or n in brewed end)
      |> Enum.group_by(fn {key, _n} -> key end)
      |> Enum.sort_by(fn {_key, list} -> list |> hd() |> elem(1) end)

    done = Map.get(batch, :done, %{})

    brew_day =
      Enum.flat_map(brew_groups, fn {{key, turn_day}, list} ->
        use_day = if turn_day == 1, do: day_one, else: day_two
        numbers = Enum.map(list, &elem(&1, 1))

        for line <- Map.get(versions, key, []),
            kind(line) == :brew_day,
            # D66 §4.3: the turns this line was checked off on (or that are
            # finished) don't count; they show as "checked".
            {pending, checked} = Enum.split_with(numbers, &(not done?(done, &1, line))),
            {turns, checked?} <- [{pending, false}, {checked, true}],
            entry <-
              own(
                batch,
                line,
                :brew_day,
                [{turn_day, use_day, turns}],
                share,
                items,
                today,
                part?
              ),
            do: if(checked?, do: %{entry | counted: false, reason: "checked"}, else: entry)
      end)

    later =
      if batch.has_parts do
        []
      else
        Enum.flat_map(later_groups, fn {key, list} ->
          for line <- Map.get(versions, key, []),
              kind(line) == :later,
              entry <-
                own(
                  batch,
                  line,
                  :later,
                  [{nil, later_on(batch, day_one, line), Enum.map(list, &elem(&1, 1))}],
                  share,
                  items,
                  today,
                  false
                ),
              do: entry
        end)
      end

    brew_day ++ later
  end

  defp batch_entries(batch, versions, items, today) do
    lines = Map.get(versions, batch.version_id, [])
    [day_one | rest] = batch.brew_days
    day_two = List.first(rest) || Date.add(day_one, 1)

    {t1, t2} = BatchRecipe.turns_by_day(batch.turns, batch.two_days == true, batch.day_one_turns)
    share = batch.share || Decimal.new(1)
    part? = not is_nil(batch.parent_id)

    Enum.flat_map(lines, fn line ->
      kind = kind(line)

      cond do
        # A part shows its share of the parent's brew day, never counted.
        kind == :brew_day ->
          own(batch, line, kind, [{1, day_one, t1}, {2, day_two, t2}], share, items, today, part?)

        batch.has_parts ->
          []

        true ->
          # D69 L9: after Brew day, only the turns brewed.
          turns =
            case Map.get(batch, :brewed_turns) do
              nil -> batch.turns
              brewed -> length(brewed)
            end

          own(
            batch,
            line,
            kind,
            [{nil, later_on(batch, day_one, line), turns}],
            share,
            items,
            today,
            false
          )
      end
    end)
  end

  # D69 Stop 3 (decision 43): a batch's + Add addition lines, each the
  # batch's total (one "turn", no share), on its effective day, until checked.
  defp added_entries(
         %{ferm_added: [_ | _] = added, brew_days: [day_one | _]} = batch,
         items,
         today
       ) do
    if Map.get(batch, :has_parts),
      do: [],
      else:
        Enum.flat_map(added, fn line ->
          own(
            batch,
            line,
            :later,
            [{nil, later_on(batch, day_one, line), 1}],
            Decimal.new(1),
            items,
            today,
            false
          )
        end)
  end

  defp added_entries(_batch, _items, _today), do: []

  # D73 (§6): a line taken off a split's part is no entry of that part's, as
  # a skipped line is none of its batch's.
  defp own(batch, line, kind, days, share, items, today, on_parent) do
    if ferm_removed?(batch, line, kind),
      do: [],
      else: entries(batch, line, kind, days, share, items, today, on_parent)
  end

  defp entries(batch, line, kind, days, share, items, today, on_parent) do
    # D67 Stop 5: a substitute takes the line's place for this batch (L10).
    # D66: a copy line has its substitute on it already.
    subs = if Map.get(line, :batch_line_id), do: %{}, else: Map.get(batch, :substitutions, %{})

    {line, substitute_for} =
      case Map.get(subs, line.id) do
        %{item: sub_item, amount: amount} ->
          original = items |> Map.get(line.item, %{}) |> Map.get(:name)

          {%{line | item: sub_item, amount: amount, preferred_lot_id: nil},
           %{item: line.item, name: original}}

        nil ->
          {line, nil}
      end

    item = Map.get(items, line.item, %{})
    first_brew = hd(batch.brew_days)

    for {turn_day, use_day, turns} <- days, count(turns) > 0 do
      # D66: the per-turn path names the turns an entry stands for.
      {turns, turn_numbers} = if is_list(turns), do: {length(turns), turns}, else: {turns, nil}

      {counted, reason} =
        cond do
          on_parent ->
            {false, "on_parent"}

          # D69 §5.3: a checked later line stops counting.
          ferm_checked?(batch, line, kind) and counts(batch, kind, use_day, today) == {true, nil} ->
            {false, "checked"}

          true ->
            counts(batch, kind, use_day, today)
        end

      link =
        if kind == :later,
          do: Map.get(Map.get(batch, :ferm_links, %{}), {line.day || 0, ferm_kind(line)})

      amount =
        if line.amount,
          do: line.amount |> Decimal.mult(turns) |> Decimal.mult(share),
          else: @zero

      %{
        batch_id: batch.id,
        label: batch.label,
        order: {p_order(batch.p_number), batch.part_number || 0, batch.id},
        # A pencilled tree previews as one batch (gap 3): its own earlier
        # entries take from what its later ones see.
        root_id: batch.parent_id || batch.id,
        line_id: line.id,
        # D66: the batch's copy line (nil for a version line).
        batch_line_id: Map.get(line, :batch_line_id),
        line_position: {Map.get(line, :position, 0), Map.get(line, :batch_line_id) || line.id},
        section: line.section,
        use: line.use,
        item: line.item,
        name: item[:name],
        unit: item[:unit],
        type_key: item[:type_key],
        amount: amount,
        use_day: use_day,
        brew_day: first_brew,
        turn_day: turn_day,
        turn_numbers: turn_numbers,
        kind: kind,
        # D69 §5.1: a later line's recipe day, kind and the step it's tied to (nil: none).
        recipe_day: if(kind == :later, do: line.day || 0),
        ferm_kind: if(kind == :later, do: ferm_kind(line)),
        step_id: link && link.step_id,
        counted: counted,
        reason: reason,
        on_parent: on_parent,
        no_amount: is_nil(line.amount),
        unit_mismatch: Map.get(line, :unit_mismatch, false),
        substitute_for: substitute_for,
        preferred_lot_id: line.preferred_lot_id,
        preference: nil,
        draws: [],
        short: @zero,
        short_raw: @zero
      }
    end
  end

  # D69 §5.1 (decision 3): a later line's day is its link's step's due day
  # (it moves with the step), else first brew day + its recipe day.
  defp later_on(batch, day_one, line) do
    case Map.get(Map.get(batch, :ferm_links, %{}), {line.day || 0, ferm_kind(line)}) do
      %{due_on: due} -> due
      nil -> Date.add(day_one, line.day || 0)
    end
  end

  defp ferm_kind(%{section: "hop_dry"}), do: "dry_hop"
  defp ferm_kind(_line), do: "other"

  # D69 §5.3: a later line checked off on the batch (item, recipe day, kind).
  defp ferm_checked?(batch, line, :later),
    do:
      MapSet.member?(
        Map.get(batch, :ferm_checked, MapSet.new()),
        {line.day || 0, ferm_kind(line), line.item}
      )

  defp ferm_checked?(_batch, _line, _kind), do: false

  # By the recipe line's own item (a substitute stands in for it), never a
  # + Add addition line: one added after the removal counts.
  defp ferm_removed?(batch, line, :later) do
    not Map.get(line, :ferm_added, false) and
      MapSet.member?(
        Map.get(batch, :ferm_removed, MapSet.new()),
        {line.day || 0, ferm_kind(line), line.item}
      )
  end

  defp ferm_removed?(_batch, _line, _kind), do: false

  # D66: `done` is `%{turn => :all | MapSet of line keys}` (a copy line's
  # `batch_line_id`; a salt's negative id) for a brewing batch's turns.
  defp done?(done, n, line) do
    case Map.get(done, n) do
      :all -> true
      %MapSet{} = keys -> MapSet.member?(keys, Map.get(line, :batch_line_id) || line.id)
      _ -> false
    end
  end

  defp count(list) when is_list(list), do: length(list)
  defp count(n), do: n

  defp kind(%{section: "hop_dry"}), do: :later
  defp kind(%{use: use}) when use in @later_uses, do: :later
  defp kind(_line), do: :brew_day

  # "P12" → 12; a brewed batch (no P-number) before any planned one that day.
  defp p_order("P" <> n) do
    case Integer.parse(n) do
      {i, _} -> i
      :error -> 0
    end
  end

  # Pencilled (X) after every planned one: they're never counted.
  defp p_order("X" <> n) do
    case Integer.parse(n) do
      {i, _} -> 1_000_000 + i
      :error -> 1_000_000
    end
  end

  defp p_order(_), do: 0

  defp sort_key(e) do
    {Date.to_gregorian_days(e.use_day), Date.to_gregorian_days(e.brew_day), e.order,
     e.line_position, e.turn_day || 0}
  end

  ## Stock and draws

  # %{lot_id => %{location_id => Decimal}}: what's left, expired lots out.
  defp stock(lots) do
    for lot <- lots, lot.status != "expired", into: %{} do
      {lot.id, Map.filter(lot.on_hand, fn {_, q} -> Decimal.gt?(q, 0) end)}
    end
  end

  # Each item's lots in draw order (expired out).
  defp lot_order(lots) do
    usable = Enum.reject(lots, &(&1.status == "expired"))

    products =
      usable
      |> Enum.group_by(&{:product, &1.product_id})
      |> Map.new(fn {k, ls} -> {k, ls |> Enum.sort_by(&received_key/1) |> ids()} end)

    hops =
      usable
      |> Enum.filter(&(&1.form != nil))
      |> Enum.group_by(&{:hop, &1.ingredient_id, &1.form})
      |> Map.new(fn {k, ls} -> {k, ls |> Enum.sort_by(&use_key/1) |> ids()} end)

    salts =
      usable
      |> Enum.group_by(&{:salt, &1.ingredient_id})
      |> Map.new(fn {k, ls} -> {k, ls |> Enum.sort_by(&received_key/1) |> ids()} end)

    products |> Map.merge(hops) |> Map.merge(salts)
  end

  defp ids(lots), do: Enum.map(lots, & &1.id)

  defp received_key(lot), do: {received(lot), lot.id}

  # D63: `UseOrder.sort/1`'s order: position (none last), received, id.
  defp use_key(lot),
    do: {is_nil(lot.use_position), lot.use_position, received(lot), lot.id}

  defp received(%{received_date: nil}), do: 0
  defp received(%{received_date: date}), do: Date.to_gregorian_days(date)

  defp draw(%{counted: false, reason: reason} = e, acc, _ctx) when reason != "pencilled",
    do: {e, acc}

  defp draw(%{no_amount: true} = e, acc, _ctx), do: {e, acc}

  # A pencilled entry (gap 3) draws, in its place in the order, from the
  # stock the counted entries before it leave, less what its own batch's
  # earlier entries would have taken: what it would draw if it were planned.
  # Nothing it takes is kept for anyone else.
  defp draw(%{counted: false} = e, {left, previews}, ctx) do
    own = Map.get(previews, e.root_id, %{})
    {e, taken} = take(e, minus(left, own), ctx)
    {e, {left, Map.put(previews, e.root_id, add_taken(own, taken))}}
  end

  defp draw(e, {left, previews}, ctx) do
    {e, taken} = take(e, left, ctx)
    {e, {minus(left, taken), previews}}
  end

  # The entry's draws from `left` in the one draw order
  # (`Locations.draw_order/5`, lead decisions 1 item 7), and what it took
  # (`%{lot_id => %{location_id => amount}}`).
  defp take(e, left, ctx) do
    in_order = Map.get(ctx.order, e.item, [])
    {preferred, preference} = prefer(in_order, e.preferred_lot_id, left)
    available = Map.get(ctx.available, e.type_key, MapSet.new())

    pieces =
      RockcutApi.Ingredients.Locations.draw_order(
        in_order,
        Map.take(left, in_order),
        available,
        ctx.positions,
        preferred
      )

    {draws, need} =
      Enum.reduce_while(pieces, {[], e.amount}, fn {lot_id, loc}, {draws, need} ->
        there = left |> Map.fetch!(lot_id) |> Map.fetch!(loc)
        take = Decimal.min(need, there)
        lot = Map.fetch!(ctx.lots, lot_id)

        draw = %{
          lot_id: lot_id,
          lot_number: lot.lot_number,
          product_id: lot.product_id,
          location_id: loc,
          amount: take
        }

        need = Decimal.sub(need, take)
        acc = {[draw | draws], need}
        if Decimal.gt?(need, 0), do: {:cont, acc}, else: {:halt, acc}
      end)

    draws = Enum.reverse(draws)
    short = display(need, e.unit)
    short = if Decimal.gt?(short, 0), do: short, else: @zero

    taken =
      Enum.reduce(draws, %{}, fn d, acc ->
        add_taken(acc, %{d.lot_id => %{d.location_id => d.amount}})
      end)

    {%{e | draws: draws, short: short, short_raw: need, preference: preference}, taken}
  end

  # `left` less `taken`, per lot and location.
  defp minus(left, taken) do
    Enum.reduce(taken, left, fn {lot, at}, left ->
      Map.update(left, lot, %{}, fn have ->
        Enum.reduce(at, have, fn {loc, q}, have ->
          Map.update(have, loc, @zero, &Decimal.max(@zero, Decimal.sub(&1, q)))
        end)
      end)
    end)
  end

  defp add_taken(a, b) do
    Map.merge(a, b, fn _lot, x, y -> Map.merge(x, y, fn _loc, p, q -> Decimal.add(p, q) end) end)
  end

  # %{type_key => MapSet of the location ids ready to use}; none without readiness.
  defp available(%{types: types}), do: Map.new(types, &{&1.key, MapSet.new(&1.available)})
  defp available(_), do: %{}

  # The preferred lot (to go first) while it has stock anywhere; else none
  # and "used_up" (as `CalcInput`).
  defp prefer(_in_order, nil, _left), do: {nil, nil}

  defp prefer(in_order, preferred, left) do
    has = left |> Map.get(preferred, %{}) |> Map.values() |> Enum.any?(&Decimal.gt?(&1, 0))

    if preferred in in_order and has,
      do: {preferred, "used"},
      else: {nil, "used_up"}
  end

  ## Totals

  defp summaries(batches, entries) do
    by_batch = Enum.group_by(entries, & &1.batch_id)

    Map.new(batches, fn b ->
      own = Map.get(by_batch, b.id, [])
      mine = Enum.reject(own, & &1.on_parent)

      {b.id,
       %{
         has_recipe: not is_nil(b.version_id),
         counted: Enum.any?(mine, & &1.counted),
         lines: length(mine),
         lines_short: Enum.count(mine, &Decimal.gt?(&1.short, 0)),
         volume_bbl: b.volume_bbl,
         turns: b.turns,
         target_yield_bbl: b.target_yield_bbl,
         lock_version: Map.get(b, :lock_version),
         # Stop 5's flags: "#41 Enos Pils", and which batches they're about.
         number: Map.get(b, :number),
         brand: Map.get(b, :brand),
         label: b.label,
         status: b.status,
         pencilled: b.pencilled,
         parent_id: b.parent_id
       }}
    end)
  end

  defp totals(entries, key_fun, items) do
    entries
    |> Enum.group_by(key_fun)
    |> Map.new(fn {key, list} ->
      item = Map.get(items, key, %{})
      {key, total(list, fn e -> e.amount end, item[:unit], item[:name])}
    end)
  end

  defp total(list, amount_fun, unit, name) do
    rows =
      list
      |> Enum.map(&{&1, amount_fun.(&1)})
      |> Enum.reject(fn {_, a} -> Decimal.eq?(a, 0) end)

    batches =
      rows
      |> Enum.group_by(fn {e, _} -> {e.batch_id, e.use_day} end)
      |> Enum.map(fn {{batch_id, use_day}, group} ->
        {e, _} = hd(group)

        %{
          batch_id: batch_id,
          label: e.label,
          brew_day: e.brew_day,
          use_day: use_day,
          amount: sum(Enum.map(group, &elem(&1, 1))),
          sort: sort_key(e)
        }
      end)
      |> Enum.sort_by(& &1.sort)
      |> Enum.map(&Map.delete(&1, :sort))

    %{
      total: sum(Enum.map(rows, &elem(&1, 1))),
      unit: unit,
      name: name,
      batch_count: batches |> Enum.map(& &1.batch_id) |> Enum.uniq() |> length(),
      batches: batches
    }
  end

  # L9: a hop's (or salt's) need per product by the lots it draws; the
  # shortfall to the preferred lot's product, else the item's fallback.
  defp by_product(entries, lots, items) do
    pieces =
      Enum.flat_map(entries, fn e ->
        drawn =
          e.draws
          |> Enum.group_by(& &1.product_id)
          |> Enum.map(fn {pid, ds} -> {pid, e, sum(Enum.map(ds, & &1.amount))} end)

        short =
          if Decimal.gt?(e.short_raw, 0) do
            case short_product(e, lots, items) do
              nil -> []
              pid -> [{pid, e, e.short_raw}]
            end
          else
            []
          end

        drawn ++ short
      end)

    pieces
    |> Enum.group_by(&elem(&1, 0))
    |> Map.new(fn {pid, list} ->
      unit = items |> Map.get(elem(hd(list), 1).item, %{}) |> Map.get(:unit)
      # Each piece carries its own amount: tag the entries so `total/4` reads it.
      tagged =
        list |> Enum.with_index() |> Enum.map(fn {{_, e, a}, i} -> {Map.put(e, :piece, i), a} end)

      amounts = Map.new(tagged, fn {e, a} -> {e.piece, a} end)
      {pid, total(Enum.map(tagged, &elem(&1, 0)), &Map.fetch!(amounts, &1.piece), unit, nil)}
    end)
  end

  # Stop 5: the product a shortage is ordered as (Add to an order).
  defp put_short_product(e, lots, items) do
    Map.put(
      e,
      :short_product_id,
      if(Decimal.gt?(e.short_raw, 0), do: short_product(e, lots, items))
    )
  end

  defp short_product(%{item: {:product, pid}}, _lots, _items), do: pid

  defp short_product(e, lots, items) do
    case e.preferred_lot_id && Map.get(lots, e.preferred_lot_id) do
      %{product_id: pid} -> pid
      _ -> items |> Map.get(e.item, %{}) |> Map.get(:fallback_product_id)
    end
  end

  defp sum(list), do: Enum.reduce(list, @zero, &Decimal.add/2)
end
