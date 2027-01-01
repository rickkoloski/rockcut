defmodule RockcutApi.Planning.NeedInput do
  @moduledoc """
  D67 §5: builds `Planning.Need`'s input from the database in a **fixed
  number of queries** (never per batch or per line): the batches that can
  count and their brew days, their substitutions (Stop 5), the versions
  with their lines and salts, the
  products, the lots with on hand per location, the locations' order, and
  each hop's and salt's most recently ordered product. Auto amounts
  (Whirlfloc, Clarity Ferm, zinc, Amylo) come from `Recipes.Calc`, once per
  version (three more queries when any version has one).

  Read-only. Call it inside the caller's transaction when the caller reads
  other things too (the schedule read does), so need and the rest see one
  moment.

  **Which batches:** every scheduled batch (one with a Brew day step) that
  isn't packaged or dumped, and the parents of split parts still going
  (the parts brew their parent's recipe, L3). Pencilled ones too: `Need`
  works their need out without counting it.

  **Lines:** every section but yeast (decision 5; yeast comes from brinks,
  D66), in the item's unit (`convert/3`); a line whose unit doesn't convert
  to its product's has no amount (`unit_mismatch`). **Salts** (L6): mash,
  lauter and kettle oz together, as one brew-day line per salt.

  Options: `today` (required), `p_numbers` (the schedule read's, to save a
  query). `Locations.readiness/0` is always in the input (the draw order
  reads it, lead decisions 1 item 7); the old `readiness: true` option is
  ignored.
  """
  import Ecto.Query

  alias RockcutApi.{BrewerySettings, Repo}
  alias RockcutApi.Brewing.{Batch, Brand, Ingredient, IngredientCategory, IngredientLot}

  alias RockcutApi.Ingredients.{
    Locations,
    LotFeatureValue,
    Movement,
    Product,
    ProductFeatureValue,
    Products,
    PurchaseOrder,
    PurchaseOrderLine,
    SupplierOffer
  }

  alias RockcutApi.Production.{BatchCopy, Batches, Step, StepType}
  alias RockcutApi.Recipes.{Calc, CalcInput, Line, Recipe, Salt, Version}

  @done ~w(completed dumped)

  @doc "`Planning.Need`'s input (see the moduledoc for the options)."
  def build(opts) do
    today = Keyword.fetch!(opts, :today)
    batches = batches()
    by_id = Map.new(batches, &{&1.id, &1})
    roots = for b <- batches, is_nil(b.split_parent_id), do: b.id
    {brew_days, no_record} = brew_days(roots)
    pnums = Keyword.get_lazy(opts, :p_numbers, fn -> Batches.p_numbers() end)

    # D66 §4.3: each turn's own recipe (a pick, a copy, its own values).
    sets = BatchCopy.need_sets(roots)

    pick_ids = for {_b, e} <- sets, {_n, v} <- e.turn_versions, do: v

    version_ids =
      batches
      |> Enum.map(& &1.recipe_version_id)
      |> Enum.concat(pick_ids)
      |> Enum.reject(&is_nil/1)
      |> Enum.uniq()

    versions = versions(version_ids)
    lines = lines(version_ids)
    salts = salts(version_ids)
    subs = substitutions(roots)
    {copy_lines, copy_salts, override_refs} = copy_refs(sets)

    # D69 Stop 3 (decision 43): lines added with + Add addition (one query).
    added = added_lines(Enum.map(batches, & &1.id))

    products =
      products(
        lines ++ copy_lines ++ override_refs ++ Enum.map(added, &{&1, nil}),
        salts ++ copy_salts,
        Enum.map(subs, & &1.product_id)
      )

    lots = lots(Map.keys(products))
    fallback = fallback_products(products)

    resolved = resolve_versions(versions, lines, salts, products, lots)
    subs_by_batch = substitution_maps(subs, lines, products)
    autos = Map.new(resolved, fn {id, {_lines, autos}} -> {id, autos} end)
    {turn_sets, copied} = turn_sets(batches, sets, products, autos)
    # D66 §4.3: what a brewing batch's turns have used up (one query, only
    # when a batch is brewing).
    done =
      turns_done(
        for(b <- batches, is_nil(b.split_parent_id), b.status == "brewing", do: b.id),
        sets
      )

    # D69 Stop 1 (§5.1, §5.3, L9): where each later line goes (its link's
    # step), the later lines checked off, and the turns actually brewed.
    ids = Enum.map(batches, & &1.id)
    ferm = ferm(ids, batches)
    added_maps = added_maps(added, products)

    input = %{
      today: today,
      batches:
        batch_maps(batches, by_id, brew_days, pnums, versions, subs_by_batch)
        |> Enum.map(&put_turn_sets(&1, turn_sets))
        |> Enum.map(&put_brewed(&1, no_record, done))
        |> Enum.map(&put_ferm(&1, ferm))
        |> Enum.map(&Map.put(&1, :ferm_added, Map.get(added_maps, &1.id, []))),
      versions:
        resolved
        |> Map.new(fn {id, {lines, _}} -> {id, lines} end)
        |> Map.merge(copied),
      items:
        Map.merge(
          substitute_items(subs, products),
          items(
            Map.to_list(resolved) ++
              Enum.map(copied, fn {k, ls} -> {k, {ls, nil}} end) ++
              [{:added, {added_maps |> Map.values() |> List.flatten(), nil}}],
            products,
            fallback
          )
        ),
      lots: lots
    }

    # Lead decisions 1 item 7: the draw order reads Ready to use, so every
    # caller gets it (and Stop 5's flags read it from here). Positions come
    # from its active locations: an inactive one holds no stock.
    readiness = Locations.readiness()

    input
    |> Map.put(:readiness, readiness)
    |> Map.put(:positions, Map.new(readiness.locations, &{&1.id, &1.position}))
  end

  ## Batches

  # Every batch not packaged or dumped, and the parents of those that are parts.
  defp batches do
    going =
      Repo.all(
        from(b in Batch,
          left_join: br in Brand,
          on: br.id == b.brand_id,
          where:
            b.status not in ^@done or
              b.id in subquery(
                from(p in Batch,
                  where: not is_nil(p.split_parent_id) and p.status not in ^@done,
                  select: p.split_parent_id
                )
              ),
          select: %{
            id: b.id,
            brand: br.name,
            batch_number: b.batch_number,
            status: b.status,
            pencilled: b.pencilled,
            split_parent_id: b.split_parent_id,
            part_number: b.part_number,
            recipe_version_id: b.recipe_version_id,
            turns: b.turns,
            day_one_turns: b.day_one_turns,
            brew_two_days: b.brew_two_days,
            volume_bbl: b.volume_bbl,
            lock_version: b.lock_version
          }
        )
      )

    going
  end

  # {%{batch_id => [day 1, day 2]}, MapSet of batches with "No brew record"}:
  # the Brew day steps by id (D47: the first is "1 of 2" on a two-day brew;
  # D66 L4: an approved No brew record on any of them).
  defp brew_days([]), do: {%{}, MapSet.new()}

  defp brew_days(ids) do
    rows =
      Repo.all(
        from(s in Step,
          join: t in StepType,
          on: t.id == s.step_type_id,
          where: s.batch_id in ^ids and t.behavior == "brew",
          order_by: [s.batch_id, s.id],
          select: {s.batch_id, s.due_on, s.no_brew_record}
        )
      )

    {Enum.group_by(rows, &elem(&1, 0), &elem(&1, 1)),
     for({b, _, true} <- rows, into: MapSet.new(), do: b)}
  end

  # D66 §4.3: `%{batch_id => %{turn => :all | MapSet of line keys}}` for the
  # brewing batches: a finished turn has used everything (`:all`); a turn in
  # progress the lines it checked (copy line ids) and the salts whose every
  # part with an amount is checked (the salt's negative id, as its need line).
  defp turns_done([], _sets), do: %{}

  defp turns_done(ids, sets) do
    rows =
      Repo.all(
        from(t in RockcutApi.Brewing.BrewTurn,
          left_join: c in RockcutApi.Production.BrewTurnCheck,
          on: c.brew_turn_id == t.id,
          where: t.batch_id in ^ids and t.status != "not_started",
          select:
            {t.batch_id, t.turn_number, t.status, c.batch_recipe_line_id, c.batch_recipe_salt_id,
             c.salt_part}
        )
      )

    salts =
      for {b, e} <- sets, {_vid, ss} <- e.salts, s <- ss, into: %{} do
        parts =
          for {part, oz} <- [
                {"mash", s.mash_oz},
                {"lauter", s.lauter_oz},
                {"kettle", s.kettle_oz}
              ],
              oz && Decimal.gt?(oz, 0),
              do: part

        {{b, s.id}, MapSet.new(parts)}
      end

    rows
    |> Enum.group_by(fn {b, n, _, _, _, _} -> {b, n} end)
    |> Enum.reduce(%{}, fn {{b, n}, list}, acc ->
      value =
        if Enum.any?(list, fn {_, _, status, _, _, _} -> status == "finished" end) do
          :all
        else
          lines = for {_, _, _, l, _, _} <- list, l, into: MapSet.new(), do: l

          checked_parts =
            Enum.group_by(
              for({_, _, _, _, salt, part} <- list, salt, do: {salt, part}),
              &elem(&1, 0),
              &elem(&1, 1)
            )

          full =
            for {salt, parts} <- checked_parts,
                needed = Map.get(salts, {b, salt}, MapSet.new()),
                MapSet.subset?(needed, MapSet.new(parts)),
                into: MapSet.new(),
                do: -salt

          MapSet.union(lines, full)
        end

      Map.update(acc, b, %{n => value}, &Map.put(&1, n, value))
    end)
  end

  # D69 Stop 3 (decision 43): the batches' + Add addition lines.
  defp added_lines([]), do: []

  defp added_lines(ids),
    do:
      Repo.all(
        from(a in RockcutApi.Fermentation.AddedLine, where: a.batch_id in ^ids, order_by: a.id)
      )

  # Each as a version line's map (`line/4`), the batch's total on one turn.
  # Negative ids past the salts': an added line isn't a recipe line.
  defp added_maps(added, products) do
    inames = Map.new(Map.values(products), &{&1.ingredient_id, &1.ingredient.name})

    added
    |> Enum.map(fn a ->
      raw = %{
        id: -(10_000_000 + a.id),
        section: a.section,
        use: a.use,
        day: a.recipe_day,
        position: 20_000 + a.id,
        ingredient_id: a.ingredient_id,
        product_id: a.product_id,
        form: a.form,
        amount: a.amount,
        unit: a.unit,
        preferred_lot_id: a.preferred_lot_id,
        auto: false
      }

      need_line = line(raw, Map.get(inames, a.ingredient_id), products, nil)
      # D73: a part's removed recipe line never hides one added since.
      {a.batch_id, Map.put(need_line, :ferm_added, true)}
    end)
    |> Enum.group_by(&elem(&1, 0), &elem(&1, 1))
  end

  # D69: `%{links, checked, brewed}` per batch (three queries), and D73's
  # `removed` (one more when a batch is split).
  defp ferm(ids, batches) do
    links = RockcutApi.Fermentation.Links.by_batch(ids)

    checked =
      Repo.all(
        from(c in RockcutApi.Fermentation.Check,
          where: c.batch_id in ^ids,
          select: {c.batch_id, c.recipe_day, c.kind, c.product_id, c.ingredient_id, c.form}
        )
      )
      |> Enum.reduce(%{}, fn {b, day, kind, pid, iid, form}, acc ->
        item = if kind == "dry_hop", do: {:hop, iid, form}, else: {:product, pid}
        Map.update(acc, b, MapSet.new([{day, kind, item}]), &MapSet.put(&1, {day, kind, item}))
      end)

    # L9: a root whose Brew day is checked off counts the turns brewed; one
    # with no turn started (No brew record) its planned turns.
    brewed_roots =
      for b <- batches,
          is_nil(b.split_parent_id),
          b.status in ~w(fermenting conditioning completed dumped),
          do: b.id

    turns =
      if brewed_roots == [],
        do: %{},
        else:
          Repo.all(
            from(t in RockcutApi.Brewing.BrewTurn,
              where: t.batch_id in ^brewed_roots,
              select: {t.batch_id, t.turn_number, t.status}
            )
          )
          |> Enum.group_by(&elem(&1, 0))
          |> Enum.flat_map(fn {b, rows} ->
            case for({_, n, st} <- rows, st != "not_started", do: n) do
              # No turn brewed on the screen (No brew record): the planned turns.
              [] -> []
              brewed -> [{b, Enum.sort(brewed)}]
            end
          end)
          |> Map.new()

    %{links: links, checked: checked, brewed: turns, removed: ferm_removed(batches)}
  end

  # D73 (§6): the lines taken off each split part, in one query. An unsplit
  # batch's rows aren't read: its need goes by the skip in its own recipe.
  defp ferm_removed(batches) do
    case for(b <- batches, b.split_parent_id, do: b.id) do
      [] ->
        %{}

      part_ids ->
        Repo.all(
          from(r in RockcutApi.Fermentation.RemovedLine,
            where: r.batch_id in ^part_ids,
            select: map(r, [:batch_id, :recipe_day, :kind, :product_id, :ingredient_id, :form])
          )
        )
        |> Enum.group_by(
          & &1.batch_id,
          &{&1.recipe_day, &1.kind, RockcutApi.Fermentation.RemovedLine.item(&1)}
        )
        |> Map.new(fn {id, keys} -> {id, MapSet.new(keys)} end)
    end
  end

  defp put_ferm(batch, ferm) do
    root = batch.parent_id || batch.id

    batch
    |> Map.put(:ferm_links, Map.get(ferm.links, batch.id, %{}))
    # D69 QA fix 2 (GAP 19): a part's lines checked on its parent before the
    # split count as checked for the part (they stay on the parent's record).
    |> Map.put(
      :ferm_checked,
      MapSet.union(
        Map.get(ferm.checked, batch.id, MapSet.new()),
        if(batch.parent_id,
          do: Map.get(ferm.checked, batch.parent_id, MapSet.new()),
          else: MapSet.new()
        )
      )
    )
    |> Map.put(:ferm_removed, Map.get(ferm.removed, batch.id, MapSet.new()))
    |> Map.put(:brewed_turns, Map.get(ferm.brewed, root))
  end

  defp put_brewed(batch, no_record, done) do
    root = batch.parent_id || batch.id

    batch
    |> Map.put(:no_record, MapSet.member?(no_record, root))
    |> Map.put(:done, Map.get(done, root, %{}))
  end

  defp batch_maps(batches, by_id, brew_days, pnums, versions, subs_by_batch) do
    parents = for b <- batches, b.split_parent_id, into: MapSet.new(), do: b.split_parent_id

    batches
    |> Enum.map(fn b ->
      parent = b.split_parent_id && Map.get(by_id, b.split_parent_id)
      root = parent || b
      version = versions[root.recipe_version_id]

      %{
        id: b.id,
        label: label(b, parent, pnums),
        # D67 Stop 5: the flags' "#41 Enos Pils".
        number:
          if(parent, do: "#{number(parent, pnums)}.#{b.part_number}", else: number(b, pnums)),
        brand: b.brand,
        # The root's (a part's grain is its parent's): %{line_id => %{item, amount}}.
        substitutions: Map.get(subs_by_batch, root.id, %{}),
        p_number: pnums[root.id],
        part_number: b.part_number,
        status: b.status,
        pencilled: b.pencilled or (parent != nil and parent.pencilled),
        brew_days: Map.get(brew_days, root.id, []),
        version_id: root.recipe_version_id,
        turns: root.turns,
        day_one_turns: root.day_one_turns,
        two_days: root.brew_two_days == true,
        share:
          parent &&
            RockcutApi.Production.BatchRecipe.share(b.volume_bbl, parent.volume_bbl),
        parent_id: b.split_parent_id,
        has_parts: MapSet.member?(parents, b.id),
        volume_bbl: b.volume_bbl,
        # D67 QA gap 8: the volume fix sends it back.
        lock_version: b.lock_version,
        target_yield_bbl: version && version.target_yield_bbl
      }
    end)
    |> Enum.reject(&(&1.parent_id != nil and is_nil(&1.share)))
  end

  # "Altruism P3", "Altruism #40", "Altruism P2.1" (as `Batches.label/2`).
  defp label(b, parent, pnums) do
    number =
      if parent,
        do: "#{number(parent, pnums)}.#{b.part_number}",
        else: number(b, pnums)

    "#{b.brand || "Batch"} #{number}"
  end

  defp number(%{batch_number: n}, _pnums) when is_binary(n), do: "##{n}"
  defp number(%{id: id}, pnums), do: pnums[id] || ""

  ## Substitutions (D67 Stop 5, §6.2 item 2)

  # Every substitution of the root batches (one query).
  defp substitutions([]), do: []

  defp substitutions(ids) do
    Repo.all(
      from(s in RockcutApi.Production.BatchSubstitution,
        where: s.batch_id in ^ids,
        select: %{
          batch_id: s.batch_id,
          line_id: s.recipe_line_id,
          product_id: s.product_id,
          amount: s.amount
        }
      )
    )
  end

  # %{batch_id => %{line_id => %{item, amount (per turn, in the substitute's unit)}}}.
  # A substitution whose line isn't read (yeast, another version) is left out.
  defp substitution_maps(subs, lines, products) do
    raw = Map.new(lines, fn {l, _} -> {l.id, l} end)

    for s <- subs, line = raw[s.line_id], line != nil, reduce: %{} do
      acc ->
        from_unit = line.unit || (products[line.product_id] && products[line.product_id].unit)
        to_unit = products[s.product_id] && products[s.product_id].unit

        entry = %{
          item: {:product, s.product_id},
          amount: convert(s.amount, from_unit, to_unit),
          for_item: {:product, line.product_id}
        }

        Map.update(acc, s.batch_id, %{s.line_id => entry}, &Map.put(&1, s.line_id, entry))
    end
  end

  defp substitute_items(subs, products) do
    for %{product_id: pid} <- subs, p = products[pid], p != nil, into: %{} do
      {{:product, pid},
       %{
         name: Products.display_name(p),
         unit: p.unit,
         type_key: type_key(p),
         fallback_product_id: pid,
         product_ids: [pid]
       }}
    end
  end

  ## Versions, lines, salts

  defp versions([]), do: %{}

  defp versions(ids) do
    Repo.all(
      from(v in Version,
        join: r in Recipe,
        on: r.id == v.recipe_id,
        left_join: br in Brand,
        on: br.id == r.brand_id,
        left_join: c in assoc(br, :category),
        where: v.id in ^ids,
        preload: [recipe: {r, brand: {br, category: c}}]
      )
    )
    |> Map.new(&{&1.id, &1})
  end

  defp lines([]), do: []

  defp lines(ids) do
    # Plain maps of the fields need reads (no structs: a version has dozens of lines).
    Repo.all(
      from(l in Line,
        left_join: i in Ingredient,
        on: i.id == l.ingredient_id,
        where: l.version_id in ^ids and l.section != "yeast",
        order_by: [l.version_id, l.section, l.position, l.id],
        select:
          {map(l, [
             :id,
             :version_id,
             :section,
             :position,
             :product_id,
             :ingredient_id,
             :form,
             :amount,
             :unit,
             :use,
             :minutes,
             :day,
             :bittering,
             :auto,
             :pitch_rate,
             :preferred_lot_id
           ]), i.name}
      )
    )
  end

  defp salts([]), do: []

  defp salts(ids) do
    Repo.all(
      from(s in Salt,
        join: i in Ingredient,
        on: i.id == s.ingredient_id,
        where: s.version_id in ^ids,
        order_by: [s.version_id, s.id],
        select: {s, i.name}
      )
    )
  end

  ## Products and lots

  # The lines' products, and every product of a hop or salt the lines use
  # (a hop draws across makers; a salt across its products), with
  # manufacturer, ingredient and category in one query.
  defp products(lines, salts, extra_ids) do
    product_ids =
      Enum.uniq(for({l, _} <- lines, l.product_id, do: l.product_id) ++ extra_ids)

    ingredient_ids =
      Enum.uniq(
        for({l, _} <- lines, l.ingredient_id, do: l.ingredient_id) ++
          for({s, _} <- salts, do: s.ingredient_id)
      )

    if product_ids == [] and ingredient_ids == [] do
      %{}
    else
      Repo.all(
        from(p in Product,
          join: i in Ingredient,
          on: i.id == p.ingredient_id,
          left_join: c in IngredientCategory,
          on: c.id == i.category_id,
          left_join: pc in IngredientCategory,
          on: pc.id == c.parent_id,
          left_join: m in assoc(p, :manufacturer),
          where: p.id in ^product_ids or p.ingredient_id in ^ingredient_ids,
          select:
            {p.id, p.name, p.unit, p.form, p.ingredient_id, p.manufacturer_party_id, i.name, c.id,
             c.name, c.key, c.parent_id, pc.key, m.name}
        )
      )
      |> Map.new(fn row -> {elem(row, 0), product(row)} end)
    end
  end

  # Just what `Products.display_name/1` and `type_key/1` read, as structs
  # they match (a full preload builds every field of four tables).
  defp product(
         {id, name, unit, form, iid, maker_id, iname, cid, cname, ckey, cparent, pkey, maker}
       ) do
    parent = cparent && %IngredientCategory{id: cparent, key: pkey}

    %Product{
      id: id,
      name: name,
      unit: unit,
      form: form,
      ingredient_id: iid,
      manufacturer_party_id: maker_id,
      manufacturer: maker && %RockcutApi.Ingredients.Party{id: maker_id, name: maker},
      ingredient: %Ingredient{
        id: iid,
        name: iname,
        category:
          cid &&
            %IngredientCategory{
              id: cid,
              name: cname,
              key: ckey,
              parent_id: cparent,
              parent: parent
            }
      }
    }
  end

  # Every lot of `product_ids` with its on hand per location (one query).
  defp lots([]), do: []

  defp lots(product_ids) do
    rows =
      Repo.all(
        from(l in IngredientLot,
          join: p in Product,
          on: p.id == l.product_id,
          left_join: m in Movement,
          on: m.lot_id == l.id,
          where: l.product_id in ^product_ids,
          select:
            {l.id, l.lot_number, l.product_id, l.ingredient_id, p.form, l.received_date,
             l.use_position, l.status, m.location_id, m.quantity}
        )
      )

    rows
    |> Enum.group_by(&elem(&1, 0))
    |> Enum.map(fn {id, [{_, number, pid, iid, form, received, pos, status, _, _} | _] = rs} ->
      on_hand =
        Enum.reduce(rs, %{}, fn
          {_, _, _, _, _, _, _, _, nil, _}, acc -> acc
          {_, _, _, _, _, _, _, _, loc, q}, acc -> Map.update(acc, loc, q, &Decimal.add(&1, q))
        end)

      %{
        id: id,
        lot_number: number,
        product_id: pid,
        ingredient_id: iid,
        form: form,
        received_date: received,
        use_position: pos,
        status: status,
        on_hand: on_hand
      }
    end)
    |> Enum.sort_by(& &1.id)
  end

  # L9: each hop's (ingredient + form) and salt's (ingredient) product with
  # the most recent order line (order date, then ids), else its lowest id.
  defp fallback_products(products) when products == %{}, do: %{}

  defp fallback_products(products) do
    ids = Map.keys(products)

    recent =
      Repo.all(
        from(l in PurchaseOrderLine,
          join: o in PurchaseOrder,
          on: o.id == l.order_id,
          join: f in SupplierOffer,
          on: f.id == l.offer_id,
          where: f.product_id in ^ids,
          order_by: [desc: o.ordered_on, desc: o.id, desc: l.id],
          select: f.product_id
        )
      )

    by_recency = recent |> Enum.uniq() |> Enum.with_index() |> Map.new()

    pick = fn list ->
      Enum.min_by(list, &{Map.get(by_recency, &1.id, :infinity), &1.id}).id
    end

    hops =
      products
      |> Map.values()
      |> Enum.group_by(&{:hop, &1.ingredient_id, &1.form})
      |> Map.new(fn {k, list} -> {k, pick.(list)} end)

    salts =
      products
      |> Map.values()
      |> Enum.group_by(&{:salt, &1.ingredient_id})
      |> Map.new(fn {k, list} -> {k, pick.(list)} end)

    Map.merge(hops, salts)
  end

  ## Resolving lines

  # %{version_id => {[need line], unit by item}}.
  defp resolve_versions(versions, lines, salts, products, lots) do
    by_version = Enum.group_by(lines, fn {l, _} -> l.version_id end)
    salts_by_version = Enum.group_by(salts, fn {s, _} -> s.version_id end)
    all_autos = auto_amounts(versions, by_version, products, lots)

    Map.new(versions, fn {vid, _version} ->
      autos =
        for {l, _} <- Map.get(by_version, vid, []),
            Map.has_key?(all_autos, l.id),
            into: %{},
            do: {l.id, all_autos[l.id]}

      need_lines =
        Map.get(by_version, vid, [])
        |> Enum.with_index()
        |> Enum.map(fn {{l, name}, i} ->
          l |> line(name, products, Map.get(autos, l.id)) |> Map.put(:position, i)
        end)

      salt_lines =
        Map.get(salts_by_version, vid, [])
        |> Enum.with_index()
        |> Enum.map(fn {{s, name}, i} -> salt_line(s, name, i, products) end)

      {vid, {need_lines ++ salt_lines, autos}}
    end)
  end

  ## A recipe per turn (D66 §4.1a, §4.3)

  # The copy lines and salts as `products/3` takes them, and the products and
  # hops the turns' own values name.
  defp copy_refs(sets) do
    entries = Map.values(sets)

    lines =
      for e <- entries,
          {_vid, ls} <- e.copies,
          l <- ls,
          l.section != "yeast",
          do: {l, l.ingredient_name}

    salts = for e <- entries, {_vid, ss} <- e.salts, s <- ss, do: {s, s.ingredient_name}

    overrides =
      for e <- entries,
          {_n, by_line} <- e.overrides,
          {_id, o} <- by_line,
          o.product_id || o.ingredient_id,
          do: {%{product_id: o.product_id, ingredient_id: o.ingredient_id}, nil}

    {lines, salts, overrides}
  end

  # Each batch with a pick or a copy: its turns' set keys (a version id for a
  # turn that reads its version's lines; `{:copy, batch, version}` for its
  # copy set; `{:copy, batch, version, turn}` when that turn has its own
  # values) and the need lines of each copy key, through
  # `BatchCopy.turn_lines/4` (the one reader's step). Batches with neither
  # keep D67's path (no `turn_sets`).
  defp turn_sets(batches, sets, products, autos) do
    Enum.reduce(batches, {%{}, %{}}, fn b, {keys_acc, lines_acc} ->
      case Map.get(sets, b.id) do
        nil ->
          {keys_acc, lines_acc}

        _entry when is_nil(b.turns) ->
          {keys_acc, lines_acc}

        entry ->
          {keys, lines_acc} =
            Enum.map_reduce(1..b.turns//1, lines_acc, fn n, acc ->
              vid = Map.get(entry.turn_versions, n) || b.recipe_version_id

              cond do
                is_nil(vid) ->
                  {nil, acc}

                Map.has_key?(entry.copies, vid) ->
                  read = BatchCopy.turn_lines(entry, vid, n, [])
                  # A turn's own values, or lines added on it (Stop 3), make its own key.
                  own? =
                    Enum.any?(
                      read.lines,
                      &(&1.overridden != [] or Map.get(&1, :brew_turn_number) != nil)
                    )

                  key = if own?, do: {:copy, b.id, vid, n}, else: {:copy, b.id, vid}

                  acc =
                    Map.put_new_lazy(acc, key, fn ->
                      copy_need_lines(read, products, Map.get(autos, vid) || %{})
                    end)

                  {key, acc}

                true ->
                  {vid, acc}
              end
            end)

          {Map.put(keys_acc, b.id, keys), lines_acc}
      end
    end)
  end

  defp put_turn_sets(batch, turn_sets) do
    case Map.get(turn_sets, batch.parent_id || batch.id) do
      nil -> batch
      keys -> Map.put(batch, :turn_sets, keys)
    end
  end

  # A copy set's need lines for one turn: every line but yeast and skipped
  # ones, as `line/4` gives a version's (an auto amount from the version's
  # source line), then its salts. `line_id` is the source line (0 for a line
  # added on the batch), `batch_line_id` the copy line.
  defp copy_need_lines(read, products, autos) do
    lines =
      read.lines
      |> Enum.reject(&(&1.section == "yeast" or &1.skipped))
      |> Enum.with_index()
      |> Enum.map(fn {l, i} ->
        auto = l.source_line_id && Map.get(autos, l.source_line_id)

        l
        # D72 7092: the line's own name (a turn's own hop brings its own).
        |> line(l.ingredient_name, products, auto)
        |> Map.merge(%{id: l.source_line_id || 0, batch_line_id: l.id, position: i})
      end)

    salt_lines =
      read.salts
      |> Enum.with_index()
      |> Enum.map(fn {s, i} ->
        s |> salt_line(s.ingredient_name, i, products) |> Map.put(:id, -s.id)
      end)

    lines ++ salt_lines
  end

  defp line(%{section: section} = l, ingredient_name, _products, _auto)
       when section in ["hop_brew_day", "hop_dry"] do
    %{
      id: l.id,
      section: section,
      use: l.use,
      day: l.day,
      position: l.position,
      item: {:hop, l.ingredient_id, l.form},
      item_name: "#{ingredient_name} #{l.form}",
      item_unit: "lb",
      type_key: "hops",
      amount: convert(l.amount, l.unit || "lb", "lb"),
      unit_mismatch: false,
      preferred_lot_id: l.preferred_lot_id
    }
  end

  defp line(l, _name, products, auto) do
    product = Map.get(products, l.product_id)
    unit = product && product.unit
    raw = if l.auto && auto, do: auto, else: l.amount
    amount = product && convert(raw, l.unit || unit, unit)

    %{
      id: l.id,
      section: l.section,
      use: l.use,
      day: l.day,
      position: l.position,
      item: {:product, l.product_id},
      item_name: product && Products.display_name(product),
      item_unit: unit,
      type_key: product && type_key(product),
      amount: amount,
      unit_mismatch: raw != nil and product != nil and is_nil(amount),
      preferred_lot_id: l.preferred_lot_id
    }
  end

  # L6: one brew-day line per salt (mash + lauter + kettle oz), in its products' unit.
  defp salt_line(%{} = s, name, i, products) do
    unit =
      products
      |> Map.values()
      |> Enum.find_value("lb", &(&1.ingredient_id == s.ingredient_id && &1.unit))

    oz = s.mash_oz |> Decimal.add(s.lauter_oz) |> Decimal.add(s.kettle_oz)

    %{
      # Negative ids: a salt isn't a recipe line.
      id: -s.id,
      section: "salt",
      use: "mash",
      day: nil,
      position: 10_000 + i,
      item: {:salt, s.ingredient_id},
      item_name: name,
      item_unit: unit,
      type_key: "water_salts",
      amount: if(Decimal.gt?(oz, 0), do: convert(oz, "oz", unit)),
      unit_mismatch: false,
      preferred_lot_id: nil
    }
  end

  defp items(resolved, products, fallback) do
    inames = Map.new(Map.values(products), &{&1.ingredient_id, &1.ingredient.name})

    for {_vid, {lines, _}} <- resolved, l <- lines, into: %{} do
      fb =
        case l.item do
          {:product, pid} -> pid
          other -> Map.get(fallback, other)
        end

      {l.item,
       %{
         name: item_name(l.item, products, inames) || l.item_name,
         unit: l.item_unit,
         type_key: l.type_key,
         fallback_product_id: fb,
         product_ids: product_ids(l.item, products)
       }}
    end
  end

  # D72 7092: an item's name comes from its id (the product, or the hop's or
  # salt's ingredient), never from whichever batch's line was read last; the
  # line's name only when no product of that ingredient is known.
  defp item_name({:product, pid}, products, _inames),
    do: (p = Map.get(products, pid)) && Products.display_name(p)

  defp item_name({:hop, iid, form}, _products, inames) do
    case Map.get(inames, iid) do
      nil -> nil
      name -> Enum.join(Enum.reject([name, form], &is_nil/1), " ")
    end
  end

  defp item_name({:salt, iid}, _products, inames), do: Map.get(inames, iid)
  defp item_name(_, _, _), do: nil

  defp product_ids({:product, pid}, _products), do: [pid]

  defp product_ids({:hop, iid, form}, products),
    do: for({id, p} <- products, p.ingredient_id == iid and p.form == form, do: id) |> Enum.sort()

  defp product_ids({:salt, iid}, products),
    do: for({id, p} <- products, p.ingredient_id == iid, do: id) |> Enum.sort()

  @doc """
  §8.3: a product's ingredient type (the Ready to use keys): its category
  key, except Other Consumables' children by name (`water_salts`,
  `process_aids`; the old name Finings too). The product needs
  `ingredient: [category: :parent]`.
  """
  def type_key(%Product{ingredient: %{category: %IngredientCategory{} = c}}),
    do: RockcutApi.Ingredients.Catalog.type_key(c)

  def type_key(_product), do: nil

  ## Units

  @g_per_lb Decimal.new("453.59237")
  @ml_per_floz Decimal.new("29.5735295625")
  @ml_per_gal Decimal.new("3785.411784")

  @doc """
  `amount` (a Decimal) from one unit to another of the same kind, as
  Decimals (weights lb, oz, g, kg; volumes mL, L, fl oz, gal; each only to
  itself). nil when they don't convert or `amount` is nil.
  """
  def convert(nil, _from, _to), do: nil
  def convert(_amount, _from, nil), do: nil
  def convert(%Decimal{} = amount, unit, unit), do: amount

  def convert(%Decimal{} = amount, from, to) do
    case {in_lb(from), in_lb(to), in_ml(from), in_ml(to)} do
      {%Decimal{} = a, %Decimal{} = b, _, _} -> amount |> Decimal.mult(a) |> Decimal.div(b)
      {_, _, %Decimal{} = a, %Decimal{} = b} -> amount |> Decimal.mult(a) |> Decimal.div(b)
      _ -> nil
    end
  end

  def convert(amount, from, to) when is_number(amount),
    do: convert(Decimal.from_float(amount * 1.0), from, to)

  defp in_lb("lb"), do: Decimal.new(1)
  defp in_lb("oz"), do: Decimal.div(1, 16)
  defp in_lb("g"), do: Decimal.div(1, @g_per_lb)
  defp in_lb("kg"), do: Decimal.div(1000, @g_per_lb)
  defp in_lb(_), do: nil

  defp in_ml("mL"), do: Decimal.new(1)
  defp in_ml("L"), do: Decimal.new(1000)
  defp in_ml("fl oz"), do: @ml_per_floz
  defp in_ml("gal"), do: @ml_per_gal
  defp in_ml(_), do: nil

  ## Auto amounts (§5.2: `Recipes.Calc`, once per version)

  # %{line_id => Decimal}: the calculated amount of each auto line, in the
  # line's unit. Only versions with an auto line are worked out; their
  # grist and sugar specs as `CalcInput` takes them (the expected lot's,
  # else the product's standard), from two queries for all of them.
  defp auto_amounts(versions, by_version, products, lots) do
    with_auto =
      for {vid, ls} <- by_version, Enum.any?(ls, fn {l, _} -> l.auto end), do: vid

    if with_auto == [] do
      %{}
    else
      # The row alone (`BrewerySettings.get/0` also loads who changed it).
      settings =
        CalcInput.settings(Repo.get(BrewerySettings.Settings, 1) || BrewerySettings.get())

      spec_products =
        for vid <- with_auto,
            {l, _} <- by_version[vid],
            l.product_id,
            uniq: true,
            do: l.product_id

      {product_specs, lot_specs} = specs(spec_products, lots)

      for vid <- with_auto, into: %{} do
        lines =
          Enum.map(by_version[vid], fn {l, _} ->
            calc_line(l, products, lots, product_specs, lot_specs)
          end)

        version = versions[vid]

        calc =
          Calc.calculate(%{
            version: Map.from_struct(version),
            brand: brand(version.recipe.brand),
            settings: settings,
            lines: lines,
            salts: []
          })

        {vid, calc.lines}
      end
      |> Enum.flat_map(fn {_vid, calc_lines} ->
        for cl <- calc_lines, cl.auto_amount != nil, do: {cl.id, cl.auto_amount}
      end)
      |> Map.new()
    end
  end

  defp brand(nil), do: %{}

  defp brand(brand) do
    brand
    |> Map.take(
      ~w(target_ibu target_abv target_srm target_eog attenuation_typical_pct knockout_temp_f whirlpool_min
         hop_stand_min)a
    )
    |> Map.put(:category_knockout_temp_f, brand.category && brand.category.knockout_temp_f)
    |> Map.put(:category_name, brand.category && brand.category.name)
  end

  # Calc's line map: the specs it needs for gravity (grist and sugar) and
  # the aid's rate (process aids). Hop alpha isn't needed for amounts.
  defp calc_line(l, products, lots, product_specs, lot_specs) do
    base = Map.take(l, ~w(id section amount unit use minutes bittering auto pitch_rate form)a)
    product = Map.get(products, l.product_id)

    case l.section do
      s when s in ["grist", "sugar"] and product != nil ->
        lot = expected_lot(l.product_id, l.preferred_lot_id, lots)

        spec = fn key ->
          lot_value(lot_specs, lot, key) ||
            Map.get(Map.get(product_specs, l.product_id, %{}), key)
        end

        fruit? = type_key(product) == "fruits"

        Map.merge(base, %{
          extract_fgdb: spec.("extract_fgdb"),
          moisture_pct: spec.("moisture_pct"),
          color_lovibond: spec.("color_lovibond"),
          extract_pct: spec.("extract_fgdb"),
          kind: if(s == "sugar", do: if(fruit?, do: "fruit", else: "sugar")),
          brix: lot_value(lot_specs, lot, "brix") || typical(product_specs, l.product_id, "brix")
        })

      "process_aid" ->
        Map.put(
          base,
          :aid,
          CalcInput.aid(product && product.ingredient && product.ingredient.name)
        )

      _ ->
        base
    end
  end

  # As `CalcInput.product_lots/2`: the preferred lot while it has stock,
  # else the oldest received with stock; expired lots never.
  defp expected_lot(product_id, preferred, lots) do
    stocked =
      lots
      |> Enum.filter(&(&1.product_id == product_id and &1.status != "expired"))
      |> Enum.filter(fn lot ->
        lot.on_hand
        |> Map.values()
        |> Enum.reduce(Decimal.new(0), &Decimal.add/2)
        |> Decimal.gt?(0)
      end)
      |> Enum.sort_by(
        &{if(&1.received_date, do: Date.to_gregorian_days(&1.received_date), else: 0), &1.id}
      )

    Enum.find(stocked, &(&1.id == preferred)) || List.first(stocked)
  end

  defp lot_value(_lot_specs, nil, _key), do: nil
  defp lot_value(lot_specs, lot, key), do: lot_specs |> Map.get(lot.id, %{}) |> Map.get(key)

  # %{product_id => %{key => value}} (product standards, `{low, high}` kept
  # for ranges) and %{lot_id => %{key => value}}: two queries.
  defp specs([], _lots), do: {%{}, %{}}

  defp specs(product_ids, lots) do
    product_rows =
      Repo.all(
        from(v in ProductFeatureValue,
          join: t in assoc(v, :feature_type),
          where: v.product_id in ^product_ids,
          select: {v.product_id, t.key, v.value, v.value_high}
        )
      )

    lot_ids = for lot <- lots, lot.product_id in product_ids, do: lot.id

    lot_rows =
      Repo.all(
        from(v in LotFeatureValue,
          join: t in assoc(v, :feature_type),
          where: v.lot_id in ^lot_ids,
          select: {v.lot_id, t.key, v.value}
        )
      )

    products =
      Enum.reduce(product_rows, %{}, fn {pid, key, low, high}, acc ->
        Map.update(acc, pid, %{key => f(low), {:range, key} => {f(low), f(high)}}, fn m ->
          m |> Map.put(key, f(low)) |> Map.put({:range, key}, {f(low), f(high)})
        end)
      end)

    lots =
      Enum.reduce(lot_rows, %{}, fn {lid, key, value}, acc ->
        Map.update(acc, lid, %{key => f(value)}, &Map.put(&1, key, f(value)))
      end)

    {products, lots}
  end

  # A range's middle; one end when the other is blank (as `CalcInput`).
  defp typical(product_specs, product_id, key) do
    case product_specs |> Map.get(product_id, %{}) |> Map.get({:range, key}) do
      {nil, nil} -> nil
      {low, nil} -> low
      {nil, high} -> high
      {low, high} -> (low + high) / 2
      nil -> nil
    end
  end

  defp f(nil), do: nil
  defp f(%Decimal{} = d), do: Decimal.to_float(d)
end
