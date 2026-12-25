defmodule RockcutApi.Production.PlannedPitch do
  @moduledoc """
  D72 Stop 4 (spec §7, decisions 22–24, L9): a batch's **planned pitch
  source**, a brink or a purchased yeast lot (bricks or pitchables), or none.

    * `source/2` reads it as `Recipes.Ledger.pitch_for_planned/2` takes it
      (a brink with its latest count on or before the pitch day; a lot with
      its product's pitch size), with `empty` for a dumped brink or a used-up
      lot (it stays named: "YB2 is empty · Change").
    * `json/2` is what the batch page, the turn screen and the batch dialogs
      show: the source, the §7.2 answer and its sentence.
    * `options/2` is the one picker's list (L9): brinks with yeast in them
      and yeast lots with stock, the recipe's strain first and the rest under
      "Other strains…", each naming its latest count or what's left.
    * `put!/4` writes it (inside the caller's transaction) with a History
      line, and on the turn screen a turn event, through `TurnSentences`.
  """
  import Ecto.Query

  alias RockcutApi.{BrewerySettings, Repo, Tasks}
  alias RockcutApi.Accounts.User
  alias RockcutApi.Brewing.{Batch, BrewTurn, IngredientLot}
  alias RockcutApi.Ingredients.{Inventory, Products}
  alias RockcutApi.Production.{BatchHistory, BatchRecipeLine, Batches, BrewDay, TurnPitches}
  alias RockcutApi.Production.TurnSentences
  alias RockcutApi.Recipes.{Ledger, Line}
  alias RockcutApi.Yeast.{Brink, Count, Counts, Harvest, HarvestProduct}

  ## Reads

  @doc """
  The batch's planned source as `Ledger.pitch_for_planned/2` takes it, on
  `day` (the pitch day: the turn's brew date, else today), plus `kind`,
  `id`, `name` and `empty`; nil when none is planned.
  """
  def source(%Batch{planned_yeast_brink_id: id}, day) when is_integer(id) do
    case Repo.get(Brink, id) do
      nil ->
        nil

      brink ->
        record = record_in(brink.id)
        count = record && Counts.in_effect(record.id, day)

        %{
          kind: "brink",
          id: brink.id,
          name: brink.name,
          brink: brink.name,
          count: count && count.viable_millions_per_ml,
          counted_on: count && count.counted_on,
          density: BrewerySettings.get().slurry_density_lb_per_gal,
          empty: is_nil(record),
          strain: record && brink_strain(record.id)
        }
    end
  end

  def source(%Batch{planned_yeast_lot_id: id}, _day) when is_integer(id) do
    case lot(id) do
      nil ->
        nil

      lot ->
        on_hand = Inventory.on_hand_by_lot([lot.id])[lot.id] || Decimal.new(0)
        name = lot_name(lot)

        %{
          kind: "lot",
          id: lot.id,
          name: name,
          lot: name,
          product: Products.display_name(lot.product),
          pitch_bbl: TurnPitches.pitch_bbl(lot),
          unit: Products.unit_label(lot.product),
          empty: not Decimal.gt?(on_hand, 0),
          strain: lot.product && sheet_name(lot.product)
        }
    end
  end

  def source(_batch, _day), do: nil

  @doc "The pitch day the batch page's figures are for: turn 1's brew date, else today."
  def day(%Batch{id: id}) do
    Repo.one(
      from(t in BrewTurn,
        where: t.batch_id == ^id and not is_nil(t.brew_date),
        order_by: t.turn_number,
        limit: 1,
        select: t.brew_date
      )
    ) || Tasks.today()
  end

  @doc """
  The batch page's, the turn screen's and the dialogs' planned source:
  `%{kind, id, name, empty, key, state, text, detail}` (`key` "brink:3" /
  "lot:7" / nil; `state`, `text`: `TurnPitches.planned_json/1`'s; `detail`
  the §7.2 sentence), on `day`.
  """
  def json(%Batch{} = batch, day \\ nil) do
    day = day || day(batch)
    src = source(batch, day)
    need = TurnPitches.need(batch, [])
    answer = Ledger.pitch_for_planned(need, src)

    TurnPitches.planned_json(answer)
    |> Map.merge(%{
      kind: src && src.kind,
      id: src && src.id,
      name: src && src.name,
      key: src && "#{src.kind}:#{src.id}",
      empty: (src && src.empty) || false,
      detail: detail(answer, src, need)
    })
  end

  @doc """
  §7.2's sentence for an answer: "36.5 lb from YB2 · 1,410 M/mL counted
  12/12", "3 bricks from WLP001 lot 4417", "Count needed: YB2 has no cell
  count. Count it to see the weight to pitch.", "Selection needed: Needs
  47,045 billion cells. Pick a brink or a lab lot."
  """
  def detail({:weight, _lb, info} = answer, _src, _need) do
    count =
      if info[:count],
        do:
          " · #{thousands(info.count)} M/mL" <>
            if(info[:counted_on], do: " counted #{short(info.counted_on)}", else: "")

    "#{Ledger.pitch_text(answer)} from #{info.brink}#{count}"
  end

  # Stop 4 lead decision 1: a lot with no pitch size (bricks: D64 keeps a
  # pitch size on Liquid products only) says where one is set.
  def detail({:units, nil, info}, _src, _need),
    do:
      "Pitch size needed: #{info.lot} has no pitch size. A pitch size is set on a Liquid yeast product " <>
        "(Ingredients → Yeast Strains); bricks have none."

  def detail({:units, _n, info} = answer, _src, _need),
    do: "#{Ledger.pitch_text(answer)} from #{info.lot}"

  def detail(:count_needed, src, _need),
    do:
      "Count needed: #{(src && src.name) || "The brink"} has no cell count. Count it to see the weight to pitch."

  def detail(:selection_needed, _src, need),
    do:
      "Selection needed: Needs #{thousands(need.needed)} billion cells. Pick a brink or a lab lot."

  @doc """
  The picker (L9): `%{strain_id, strain, matching, others}`, each option
  `%{key, kind, id, label, strains}`: brinks with yeast in them ("YB2 ·
  1,410 M/mL counted 12/12", "YB4 · no count yet") and yeast lots with stock
  ("WLP001 lot 4417 · 3 pitchables left"); the recipe's strain first, the
  rest under "Other strains…".
  """
  def options(%Batch{} = batch, day \\ nil) do
    day = day || Tasks.today()
    strain_id = strain_id(batch)
    brinks = brink_options(day)
    lots = lot_options()
    all = brinks ++ lots
    {matching, others} = Enum.split_with(all, &(strain_id in &1.product_ids))

    %{
      strain_id: strain_id,
      strain: strain_id && strain_name(strain_id),
      matching: Enum.map(matching, &Map.delete(&1, :product_ids)),
      others: Enum.map(others, &Map.delete(&1, :product_ids))
    }
  end

  @doc "The recipe's yeast strain on `batch` (its own copy's yeast line, else its version's)."
  def strain_id(%Batch{} = batch) do
    Repo.one(
      from(l in BatchRecipeLine,
        where:
          l.batch_id == ^batch.id and l.section == "yeast" and is_nil(l.brew_turn_number) and
            not is_nil(l.product_id),
        order_by: l.position,
        limit: 1,
        select: l.product_id
      )
    ) ||
      (batch.recipe_version_id &&
         Repo.one(
           from(l in Line,
             where:
               l.version_id == ^batch.recipe_version_id and l.section == "yeast" and
                 not is_nil(l.product_id),
             order_by: l.position,
             limit: 1,
             select: l.product_id
           )
         ))
  end

  defp brink_options(day) do
    records =
      Repo.all(
        from(h in Harvest,
          join: b in Brink,
          on: b.id == h.brink_id,
          where: h.status == "in_brink" and b.active,
          order_by: [b.position, b.name, b.id],
          select: {b, h}
        )
      )

    ids = Enum.map(records, fn {_, h} -> h.id end)

    counts =
      Repo.all(
        from(c in Count,
          where: c.harvest_id in ^ids and c.counted_on <= ^day,
          order_by: [desc: c.counted_on, desc: c.id]
        )
      )
      |> Enum.group_by(& &1.harvest_id)

    strains =
      Repo.all(
        from(l in HarvestProduct,
          where: l.harvest_id in ^ids,
          select: {l.harvest_id, l.product_id}
        )
      )
      |> Enum.group_by(&elem(&1, 0), &elem(&1, 1))

    names = strain_names(strains |> Map.values() |> List.flatten())

    Enum.map(records, fn {b, h} ->
      count = counts |> Map.get(h.id, []) |> List.first()
      product_ids = Map.get(strains, h.id, [])

      %{
        key: "brink:#{b.id}",
        kind: "brink",
        id: b.id,
        label: brink_label(b.name, count),
        strains: Enum.map(product_ids, &names[&1]),
        product_ids: product_ids
      }
    end)
  end

  defp lot_options do
    for l <- TurnPitches.stock_lots() do
      strain = strain_names([l.product_id])[l.product_id]
      name = "#{strain} lot #{l.lot_number}"

      %{
        key: "lot:#{l.id}",
        kind: "lot",
        id: l.id,
        label:
          "#{name} · #{plain(l.on_hand)} #{RockcutApi.Ingredients.Catalog.count_unit(plain(l.on_hand), l.unit)} left",
        strains: [strain],
        product_ids: [l.product_id]
      }
    end
  end

  defp brink_label(name, nil), do: "#{name} · no count yet"

  defp brink_label(name, %Count{} = c),
    do: "#{name} · #{thousands(c.viable_millions_per_ml)} M/mL counted #{short(c.counted_on)}"

  ## Writes

  @doc """
  Set `batch`'s planned source from `attrs` (inside the caller's
  transaction): `source` ("brink:3", "lot:7", or blank for none), or
  `planned_yeast_brink_id` / `planned_yeast_lot_id`. A change writes a
  History line ("Planned pitch source: YB2 → WLP001 lot 4417") and, with
  `turn:` (the turn screen), a turn event in the Turn log, the turn's
  History and the batch page's Log; no change writes nothing. Returns the
  batch, or rolls back with the changeset's 422.
  """
  def put!(%Batch{} = batch, attrs, %User{} = actor, opts \\ []) do
    fields = fields!(attrs)
    before = source(batch, Tasks.today())
    cs = Batch.planned_source_changeset(batch, fields)

    if cs.changes == %{} do
      batch
    else
      updated =
        case Repo.update(cs) do
          {:ok, b} -> b
          {:error, cs} -> Repo.rollback(cs)
        end

      now = source(updated, Tasks.today())

      payload = %{
        from: before && before.name,
        to: now && now.name,
        by: actor.name
      }

      BatchHistory.add!(batch.id, [TurnSentences.text("planned_source", payload)], actor)

      case opts[:turn] do
        %BrewTurn{id: id} = turn when not is_nil(id) ->
          BrewDay.event!(turn, "planned_source", actor, payload)

        _ ->
          :ok
      end

      Batches.bump_versions!([batch.id])
      updated
    end
  end

  @doc """
  The turn screen's change (§7.1): the Post Boil pitch line's lot link, as
  `actor` (on the brewhouse device, the staff code's person). `attrs`:
  `planned_pitch_source` ("brink:3", "lot:7", blank) and the batch's
  `lock_version` (optional; a stale one is the 409). The batch must be open
  (not packaged, not a split's part); the turn needn't have started. Writes
  the turn event. `{:ok, batch}`.
  """
  def set_from_turn(%Batch{} = batch, n, attrs, %User{} = actor) do
    attrs = Map.new(attrs, fn {k, v} -> {to_string(k), v} end)

    Repo.transaction(
      fn ->
        batch = Repo.get(Batch, batch.id) || Repo.rollback(:not_found)
        BrewDay.open!(batch)
        if batch.split_parent_id, do: Repo.rollback(:split_part)
        turn = BrewDay.get_turn(batch, n)

        case Batches.check_version(batch.id, attrs["lock_version"]) do
          :ok -> :ok
          {:error, reason} -> Repo.rollback(reason)
        end

        unless Map.has_key?(attrs, "planned_pitch_source"),
          do: invalid!("Pick a brink or a yeast lot as the planned pitch source.")

        put!(batch, Map.take(attrs, ["planned_pitch_source"]), actor, turn: turn)
      end,
      mode: :immediate
    )
  end

  @doc "Whether `attrs` names the planned source (the batch writes pass it on to `put!/4`)."
  def given?(attrs) when is_map(attrs) do
    Enum.any?(
      ~w(planned_pitch_source planned_yeast_brink_id planned_yeast_lot_id),
      &Map.has_key?(attrs, &1)
    )
  end

  defp fields!(attrs) do
    attrs = Map.new(attrs, fn {k, v} -> {to_string(k), v} end)

    case Map.fetch(attrs, "planned_pitch_source") do
      {:ok, v} ->
        parse_key!(v)

      :error ->
        Map.take(attrs, ~w(planned_yeast_brink_id planned_yeast_lot_id))
        |> blanks()
    end
  end

  defp parse_key!(v) when v in [nil, "", "none"],
    do: %{"planned_yeast_brink_id" => nil, "planned_yeast_lot_id" => nil}

  defp parse_key!(v) when is_binary(v) do
    case String.split(v, ":") do
      ["brink", id] -> %{"planned_yeast_brink_id" => id, "planned_yeast_lot_id" => nil}
      ["lot", id] -> %{"planned_yeast_brink_id" => nil, "planned_yeast_lot_id" => id}
      _ -> invalid!("Pick a brink or a yeast lot as the planned pitch source.")
    end
  end

  defp parse_key!(_), do: invalid!("Pick a brink or a yeast lot as the planned pitch source.")

  defp blanks(m), do: Map.new(m, fn {k, v} -> {k, if(v == "", do: nil, else: v)} end)

  ## Helpers

  defp record_in(brink_id) do
    Repo.one(
      from(h in Harvest,
        where: h.brink_id == ^brink_id and h.status == "in_brink",
        order_by: [desc: h.id],
        limit: 1
      )
    )
  end

  defp lot(id) do
    Repo.one(
      from(l in IngredientLot,
        where: l.id == ^id,
        preload: [product: [:manufacturer, ingredient: :category], feature_values: :feature_type]
      )
    )
  end

  @doc "A yeast lot's name in the pitch sentences: \"WLP001 lot 4417\"."
  def lot_name(%IngredientLot{} = lot) do
    product = lot.product
    strain = product && (product.name || Products.short_name(product))
    "#{strain} lot #{BrewDay.lot_label(lot)}"
  end

  defp strain_name(id), do: strain_names([id])[id]

  @doc """
  D72 Stop 6b gap 16: a yeast product as the Brew Log's Pitch row names it,
  as it names a recipe's yeast line (ingredient and product: "Ale Yeast
  WLP001"); a brink's record by its strains joined with " + ".
  """
  def sheet_name(%RockcutApi.Ingredients.Product{} = p) do
    p = Repo.preload(p, :ingredient)
    Enum.join(Enum.reject([p.ingredient && p.ingredient.name, p.name], &is_nil/1), " ")
  end

  defp brink_strain(harvest_id) do
    ids =
      Repo.all(
        from(l in HarvestProduct,
          where: l.harvest_id == ^harvest_id,
          order_by: l.product_id,
          select: l.product_id
        )
      )

    case Repo.all(
           from(p in RockcutApi.Ingredients.Product, where: p.id in ^ids, preload: :ingredient)
         ) do
      [] ->
        nil

      products ->
        products
        |> Enum.sort_by(&Enum.find_index(ids, fn id -> id == &1.id end))
        |> Enum.map_join(" + ", &sheet_name/1)
    end
  end

  defp strain_names(ids) do
    ids = Enum.uniq(ids)

    Repo.all(
      from(p in RockcutApi.Ingredients.Product,
        where: p.id in ^ids,
        preload: [ingredient: :category]
      )
    )
    |> Map.new(&{&1.id, &1.name || Products.short_name(&1)})
  end

  defp short(%Date{month: m, day: d}), do: "#{m}/#{d}"

  @doc "A whole number with thousands commas (\"9,095\"); D72 Stop 6a gap 8 shares it."
  def thousands(nil), do: "0"
  def thousands(%Decimal{} = d), do: d |> Decimal.to_float() |> thousands()

  def thousands(n) when is_number(n) do
    n
    |> round()
    |> Integer.to_string()
    |> String.reverse()
    |> String.replace(~r/(\d{3})(?=\d)/, "\\1,")
    |> String.reverse()
  end

  defp plain(nil), do: "0"
  defp plain(%Decimal{} = d), do: d |> Decimal.normalize() |> Decimal.to_string(:normal)

  defp invalid!(sentence), do: Repo.rollback({:invalid, %{base: [sentence]}})
end
