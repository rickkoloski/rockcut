defmodule RockcutApi.Production.TurnPitches do
  @moduledoc """
  D66 §7.1 (decisions 15, 22, 23; L10): the yeast pitch on a turn.

  `pitch/4` records one pitch, in one `BEGIN IMMEDIATE` transaction with the
  rules of a check (`BrewDay.writable_turn!/2`: a started turn of a batch not
  packaged; the controller's `Authz` and staff code), a repeated `client_id`
  answering the first:

    * **brink:** D64's `Harvests.pitch/3` with the batch (its checks: the
      record held, on hand, not before the record's first harvest, the
      record's `lock_version`); the pitch names the `pitched` entry it wrote;
    * **lot:** bricks or pitchables through `Inventory.pitch/4`; its `used`
      movements name the pitch;
    * **none:** saved with the strain and amount, marked **Yeast source
      needed**; nothing is drawn (decision 23).

  `remove/3` takes a pitch back through D64's rules (`Harvests.remove_entry/3`,
  `LotPitches.remove/3`: the refusal names the later entry or count); a
  `none` pitch is just deleted. `correct/3` is a remove and a pitch in one
  write. `link/3` (§7.1) gives a Yeast source needed pitch its brink or lot:
  the draw is written **dated the pitch day** through the same functions, so
  D64's backdating checks apply. Each change goes in `turn_events`.

  `screen/3` is the turn screen's Pitch section: the strains, the brinks
  with yeast in them (the count on or before the pitch day, on hand, the
  weight to pitch, `Recipes.Ledger.pitch_needed/2`), the purchased lots, and
  the batch's pitches by turn.

  D69 Stop 4 (§8, L13, L15): **Add to pitch**. `add_to_pitch/3` records a
  pitch on the batch with no turn (the Fermentation screen's Yeast stage),
  through the same draws, so D64's generation rules see it as any pitch
  into the batch (a split part's own pitches are the part's; its harvests
  count the parent's too, `Yeast.Generations.family/1`). `correct/3`,
  `remove/3` and `link/3` take either kind; a turn-less pitch's changes go
  in the batch's `batch_events` (`pitch_added`, `pitch_added_corrected`,
  `pitch_added_removed`, `pitch_added_linked`) instead of `turn_events`.
  `for_batch/1` and the turn screen read brew-day pitches only, by turn, as
  before; `added_for_batch/1` reads the batch's Add to pitch rows.
  """
  import Ecto.Query

  alias RockcutApi.{BrewerySettings, Repo, Tasks}
  alias RockcutApi.Accounts.User
  alias RockcutApi.Brewing.{Batch, BrewTurn, IngredientLot}
  alias RockcutApi.Ingredients.{Catalog, Inventory, Movement, Product, Products}
  alias RockcutApi.Production.{BatchCopy, BrewDay, BrewTurnPitch, PlannedPitch, TurnCalc}
  alias RockcutApi.Recipes.{Calc, Ledger}
  alias RockcutApi.Yeast.{Brink, Count, Counts, Entry, Harvest, Harvests, LotPitches}

  @max_lb Decimal.new(10_000)
  @open ~w(fermenting conditioning)

  @preloads [
    :pitched_by,
    :device,
    :linked_by,
    :linked_by_device,
    :yeast_brink,
    brew_turn: [],
    product: [:manufacturer, ingredient: :category],
    lot: [product: [:manufacturer, ingredient: :category]]
  ]

  ## Reads

  @doc "The batch's pitches, every turn, in order (turn, then id), with what they name."
  def for_batch(batch_id) do
    Repo.all(
      from(p in BrewTurnPitch,
        join: t in BrewTurn,
        on: t.id == p.brew_turn_id,
        where: t.batch_id == ^batch_id,
        order_by: [t.turn_number, p.id],
        preload: ^@preloads
      )
    )
  end

  @doc "D69 Stop 4: the batch's Add to pitch rows (no turn), in pitch-day order."
  def added_for_batch(batch_id) do
    Repo.all(
      from(p in BrewTurnPitch,
        where: p.batch_id == ^batch_id and is_nil(p.brew_turn_id),
        order_by: [p.pitched_on, p.id],
        preload: ^@preloads
      )
    )
  end

  @doc """
  Which of `batch_ids` have a Yeast source needed pitch (one grouped query):
  a brew-day pitch or, D69 Stop 4, an Add to pitch.
  """
  def source_needed_ids([]), do: MapSet.new()

  def source_needed_ids(batch_ids) do
    Repo.all(
      from(p in BrewTurnPitch,
        where: p.batch_id in ^batch_ids and p.source == "none",
        distinct: true,
        select: p.batch_id
      )
    )
    |> MapSet.new()
  end

  @doc "Whether turn `turn_id` has any pitch (Undo start counts all three sources)."
  def any?(turn_id),
    do: Repo.exists?(from(p in BrewTurnPitch, where: p.brew_turn_id == ^turn_id))

  @doc """
  The turn's Pitch section. `lines` are the turn's recipe lines
  (`BatchCopy.lines_for_turn/2`'s, the yeast line among them: its strain is
  preselected). `day` is the pitch day the figures are for (the turn's brew
  date, else today).
  """
  def screen(%Batch{} = batch, %BrewTurn{} = turn, lines) do
    day = default_day(turn)
    settings = BrewerySettings.get()
    density = settings.slurry_density_lb_per_gal
    pitches = if turn.id, do: for_batch(batch.id), else: []
    need = need(batch, pitches)
    strain_line = Enum.find(lines, &(&1.section == "yeast"))

    %{
      day: day,
      strain_id: strain_line && strain_line.product_id,
      strains: Harvests.yeast_products(),
      density: density,
      need: Map.take(need, [:needed, :pitched, :left, :volume_bbl]),
      brinks: brinks(day, need, density),
      lots: lots(need),
      pitches: Enum.map(pitches, &pitch_json/1),
      # D72 7093: the weight to pitch, as the target row and the Brew Log say it.
      planned: planned_json(planned(batch, turn)),
      # D72 Stop 4 (§7.1): the planned source and its §7.2 sentence (the
      # picker reads its options when it opens: `pitch_sources`).
      planned_source: PlannedPitch.json(batch, day),
      pitched_text: pitched_text(batch, turn, pitches)
    }
  end

  @doc """
  D69 Stop 4 (§8, panel 6): the Pitch form for Add to pitch on `batch` (a
  split's parent: its brew-day need and source), dated `day`: the shape of
  `screen/3`'s (strains, brinks with yeast, lots, the planned source), with
  no pitches and nothing to prefill (the amount stays empty). The strain is
  the brew-day pitch's (`first`), else the planned source's.
  """
  def add_form(%Batch{} = batch, %Date{} = day, first \\ nil) do
    settings = BrewerySettings.get()
    density = settings.slurry_density_lb_per_gal
    need = need(batch, [])

    %{
      day: day,
      strain_id: first && first.product_id,
      strains: Harvests.yeast_products(),
      density: density,
      need: Map.take(need, [:needed, :pitched, :left, :volume_bbl]),
      brinks: brinks(day, need, density),
      lots: lots(need),
      pitches: [],
      planned_source: PlannedPitch.json(batch, day)
    }
  end

  @doc "`planned/2`'s answer for the screen: `state`, `text` and its figures."
  def planned_json({:weight, lb, info}),
    do: Map.merge(info, %{state: "weight", lb: lb, text: Ledger.pitch_text({:weight, lb, info})})

  def planned_json({:units, n, info}),
    do:
      Map.merge(info, %{state: "units", quantity: n, text: Ledger.pitch_text({:units, n, info})})

  def planned_json(state) when state in [:count_needed, :selection_needed],
    do: %{state: to_string(state), text: Ledger.pitch_text(state)}

  @doc """
  D72 7093 (decision 22, §7.2): the weight (or count) to pitch for the turn
  screen's target row and the Brew Log, through `Ledger.pitch_for_planned/2`
  (the Pitch form's brinks go through it too). Stop 4: the source is the
  batch's planned source (`PlannedPitch`); none → the newest brink or lot
  pitch's source once one is pitched (Stop 4 lead decision 2), else
  `:selection_needed`. The
  need is the batch's whole need (nothing pitched taken off): a target, as
  the OG target, moves only with the turn as planned (the lots drawn, never
  at Finish: Stop 6g gap 38); before any pitch it is
  the Pitch form's weight.
  """
  def planned(%Batch{} = batch, %BrewTurn{} = turn) do
    day = default_day(turn)

    # The batch page reads every turn: the batch's need and source once (`ReadMemo`).
    RockcutApi.ReadMemo.fetch(
      {:pitch_planned, batch.id, batch.planned_yeast_brink_id, batch.planned_yeast_lot_id, day},
      fn ->
        need = need(batch, [])
        Ledger.pitch_for_planned(need, planned_source(batch, day, for_batch(batch.id)))
      end
    )
  end

  # D72 Stop 4 (§7.1, §7.2; lead decision 2): the batch's planned source;
  # with none planned, the newest brink or lot pitch's source once something
  # is pitched (so the targets, Post Boil and the Brew Log follow what was
  # pitched); nil before that ("Selection needed").
  defp planned_source(batch, day, pitches),
    do: PlannedPitch.source(batch, day) || pitched_source(pitches, day)

  # The newest brink or lot pitch's source as `Ledger.pitch_for_planned/2`
  # takes it: a brink's count on the harvest the pitch drew from, a lot's
  # pitch size.
  defp pitched_source(pitches, day) do
    case pitches |> Enum.filter(&(&1.source in ["brink", "lot"])) |> List.last() do
      nil ->
        nil

      %BrewTurnPitch{source: "brink"} = p ->
        harvest_id =
          p.yeast_entry_id &&
            Repo.one(from(e in Entry, where: e.id == ^p.yeast_entry_id, select: e.harvest_id))

        count =
          harvest_id &&
            Repo.one(
              from(c in Count,
                where: c.harvest_id == ^harvest_id and c.counted_on <= ^day,
                order_by: [desc: c.counted_on, desc: c.id],
                limit: 1
              )
            )

        %{
          brink: p.yeast_brink && p.yeast_brink.name,
          count: count && count.viable_millions_per_ml,
          counted_on: count && count.counted_on,
          density: BrewerySettings.get().slurry_density_lb_per_gal,
          # D72 Stop 6b gap 16: the Brew Log's Pitch row names what was pitched.
          strain: pitch_strain(p.product_id)
        }

      %BrewTurnPitch{source: "lot", lot: lot} ->
        lot = Repo.preload(lot, [feature_values: :feature_type], force: true)

        %{
          lot: BrewDay.lot_label(lot),
          product: Products.display_name(lot.product),
          pitch_bbl: pitch_bbl(lot),
          unit: Products.unit_label(lot.product),
          strain: lot.product && PlannedPitch.sheet_name(lot.product)
        }
    end
  end

  defp pitch_strain(nil), do: nil

  defp pitch_strain(id) do
    case Repo.get(RockcutApi.Ingredients.Product, id) do
      nil -> nil
      p -> PlannedPitch.sheet_name(p)
    end
  end

  @doc """
  D72 Stop 4 (§7.2, D66 L10): once something is pitched, what was pitched and
  what's still needed: "Pitched 24.5 lb from YB2 · 12.5 lb more needed",
  "… · all pitched". Nil before any pitch.
  """
  def pitched_text(%Batch{} = batch, %BrewTurn{} = turn, pitches) do
    case Enum.reject(pitches, &is_nil(&1.id)) do
      [] ->
        nil

      list ->
        day = default_day(turn)
        need = need(batch, list)

        more =
          cond do
            need.left <= 0 ->
              "all pitched"

            true ->
              case Ledger.pitch_for_planned(need, planned_source(batch, day, list)) do
                {:weight, lb, _} when not is_nil(lb) ->
                  "#{one_place(lb)} lb more needed"

                {:units, n, info} when not is_nil(n) ->
                  "#{n} #{Catalog.count_unit(n, info.unit || "each")} more needed"

                # D72 Stop 6a gap 8: "9,095 billion", grouped like the rest.
                _ ->
                  "#{PlannedPitch.thousands(need.left)} billion cells more needed"
              end
          end

        "Pitched " <> Enum.map_join(list, ", ", &pitched_words/1) <> " · " <> more
    end
  end

  defp pitched_words(%BrewTurnPitch{} = p) do
    j = pitch_json(p)

    amount =
      cond do
        p.lb ->
          "#{fmt(p.lb)} lb"

        p.quantity ->
          String.trim("#{fmt(p.quantity)} #{Catalog.count_unit(p.quantity, j.unit || "")}")

        true ->
          "yeast"
      end

    from = j.brink || j.lot_number

    if from, do: "#{amount} from #{from}", else: "#{amount} (Yeast source needed)"
  end

  defp one_place(lb), do: :erlang.float_to_binary(lb * 1.0, decimals: 1)

  defp default_day(%BrewTurn{brew_date: %Date{} = d}), do: d
  defp default_day(_turn), do: Tasks.today()

  @doc """
  The batch's need (`Ledger.pitch_needed/2` without a brink): each turn's own
  recipe target OG (`TurnCalc.target_input/2`: no line added on brew day,
  such as an accepted sugar; the turn as planned, the lots drawn on a
  checked line, open or finished: D72 Stop 6g gap 38) × its knockout volume (recorded) or planned volume into
  the fermenter, at the recipe's pitch rate; less the cells pitched on any
  turn.
  """
  def need(%Batch{} = batch, pitches \\ nil) do
    pitches = pitches || for_batch(batch.id)

    turns =
      Repo.all(from(t in BrewTurn, where: t.batch_id == ^batch.id, order_by: t.turn_number))
      |> Enum.flat_map(&turn_need(batch, &1))

    pitched = Enum.reduce(pitches, 0.0, &(num(&1.cells_billions) + &2))
    Ledger.pitch_needed(%{turns: turns, pitched_billions: pitched}, %{count: nil, density: 1})
  end

  defp turn_need(batch, turn) do
    case BatchCopy.view(batch, turn: turn.turn_number) do
      {nil, _} ->
        []

      # Local QA gap 5: the recipe's target, without lines added on brew day.
      {view, extras} ->
        c = view |> TurnCalc.target_input(extras, turn) |> Calc.calculate()
        recorded = TurnCalc.readings(turn.id)["knockout_volume"]

        volume =
          if recorded && recorded.value,
            do: Decimal.to_float(recorded.value),
            else: c.volumes.wort_to_fermenter

        if is_number(c.gravity.og),
          do: [%{og: c.gravity.og, volume_bbl: volume, pitch_rate: c.yeast.pitch_rate}],
          else: []
    end
  end

  # Every active brink with yeast in it: strains, on hand, the count on or
  # before `day` and the weight to pitch from it.
  defp brinks(day, need, density) do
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

    on_hand =
      Repo.all(
        from(e in Entry,
          where: e.harvest_id in ^ids,
          group_by: e.harvest_id,
          select: {e.harvest_id, sum(e.quantity_lb)}
        )
      )
      |> Map.new()

    counts =
      Repo.all(
        from(c in Count,
          where: c.harvest_id in ^ids and c.counted_on <= ^day,
          order_by: [desc: c.counted_on, desc: c.id]
        )
      )
      |> Enum.group_by(& &1.harvest_id)

    strains = strain_map(ids)
    names = product_codes(strains |> Map.values() |> List.flatten())

    Enum.map(records, fn {b, h} ->
      count = counts |> Map.get(h.id, []) |> List.first()
      product_ids = Map.get(strains, h.id, [])

      # D72 7093: the one weight function (the target row and Brew Log use it too).
      lb =
        case Ledger.pitch_for_planned(need, %{
               brink: b.name,
               count: count && count.viable_millions_per_ml,
               density: density
             }) do
          {:weight, lb, _} -> lb
          _ -> nil
        end

      %{
        id: b.id,
        name: b.name,
        record_id: h.id,
        lock_version: h.lock_version,
        generation: h.generation,
        coferment: h.coferment,
        product_ids: product_ids,
        strains: Enum.map(product_ids, &names[&1]),
        on_hand_lb: Map.get(on_hand, h.id) || Decimal.new(0),
        count:
          count &&
            %{
              counted_on: count.counted_on,
              viable_millions_per_ml: count.viable_millions_per_ml
            },
        lb: lb
      }
    end)
  end

  # Purchased yeast lots with stock, each with what it would take.
  defp lots(need) do
    for l <- stock_lots() do
      {:units, n, _} =
        Ledger.pitch_for_planned(need, %{lot: l.lot_number, pitch_bbl: l.pitch_bbl, unit: l.unit})

      Map.put(l, :quantity, n)
    end
  end

  @doc """
  Purchased yeast lots with stock, oldest first: `id`, `lot_number`,
  `product_id`, `product`, `unit`, `on_hand`, `pitch_bbl` (a pitchable's
  size; nil for bricks). The turn's Pitch section and Add yeast's lot list.
  """
  def stock_lots do
    yeast = Catalog.category_ids(["yeast"])

    Repo.all(
      from(l in IngredientLot,
        join: p in Product,
        on: p.id == l.product_id,
        join: i in assoc(p, :ingredient),
        where: i.category_id in ^yeast and l.status != "expired",
        order_by: [l.received_date, l.id],
        preload: [product: [:manufacturer, ingredient: :category], feature_values: :feature_type]
      )
    )
    |> Inventory.put_on_hand()
    |> Enum.filter(&Decimal.gt?(&1.on_hand || Decimal.new(0), 0))
    |> Enum.map(fn l ->
      %{
        id: l.id,
        lot_number: BrewDay.lot_label(l),
        product_id: l.product_id,
        product: Products.display_name(l.product),
        unit: Products.unit_label(l.product),
        on_hand: l.on_hand,
        pitch_bbl: pitch_bbl(l)
      }
    end)
  end

  @doc "A pitchable lot's pitch size (bbl), nil for bricks (its `pitch_bbl` feature)."
  def pitch_bbl(%IngredientLot{feature_values: values}) when is_list(values) do
    Enum.find_value(values, fn v ->
      v.feature_type && v.feature_type.key == "pitch_bbl" && v.value
    end)
  end

  def pitch_bbl(_), do: nil

  @doc "A pitch as the screen and the batch page show it."
  def pitch_json(%BrewTurnPitch{} = p) do
    product = p.product || (p.lot && p.lot.product)

    %{
      id: p.id,
      turn: p.brew_turn && p.brew_turn.turn_number,
      source: p.source,
      source_needed: p.source == "none",
      product_id: p.product_id,
      strain: product && (product.name || Products.short_name(product)),
      product: product && Products.display_name(product),
      lb: p.lb,
      quantity: p.quantity,
      unit: if(p.source == "lot" and product, do: Products.unit_label(product)),
      brink: p.yeast_brink && p.yeast_brink.name,
      brink_id: p.yeast_brink_id,
      lot_id: p.lot_id,
      lot_number: p.lot && BrewDay.lot_label(p.lot),
      cells_billions: p.cells_billions,
      pitched_on: p.pitched_on,
      by: p.pitched_by && %{id: p.pitched_by.id, name: p.pitched_by.name},
      device: p.device && p.device.name,
      # D72 Stop 4 (decision 36): who linked the source, when someone else did.
      linked_by: p.linked_by && %{id: p.linked_by.id, name: p.linked_by.name},
      linked_device: p.linked_by_device && p.linked_by_device.name,
      linked_at: p.linked_at,
      note: p.note,
      lock_version: p.lock_version
    }
  end

  ## Writes

  @doc """
  Pitch on turn `n` as `actor`. `attrs`: `source` (`brink | lot | none`),
  `product_id` (the strain; a lot's is its product), `brink_id` +
  `lb` (+ the record's `lock_version`), `lot_id` + `quantity` (whole), or
  for `none` `lb` or `quantity`; `pitched_on` (default the turn's brew
  date; not in the future), `note`, `client_id`. `{:ok, %{pitch, repeat}}`.
  """
  def pitch(%Batch{} = batch, n, attrs, %User{} = actor) do
    attrs = stringify(attrs)

    transaction(fn ->
      {batch, turn} = BrewDay.writable_turn!(batch, n)
      client_id = blank(attrs["client_id"])

      case client_id &&
             Repo.get_by(BrewTurnPitch, brew_turn_id: turn.id, client_id: client_id) do
        %BrewTurnPitch{} = p ->
          %{pitch: load(p.id), repeat: true}

        nil ->
          pitch = write_pitch!(batch, turn, attrs, actor, client_id)

          BrewDay.event!(turn, "pitched", actor, event_payload(pitch))
          %{pitch: pitch, repeat: false}
      end
    end)
  end

  @doc """
  D69 Stop 4 (§8, decision 21, L15): **Add to pitch** on `batch` as `actor`,
  saved on the batch with no turn. `attrs` as `pitch/4`'s (`source`,
  `brink_id` + `lb` + the record's `lock_version`, `lot_id` + `quantity`,
  or `none` with the strain and an amount); `pitched_on` (default today; not
  in the future, not before the first brew day); `note`; `client_id` (a
  repeat for the batch answers the first). Only while the batch ferments
  (Brew day checked off, not packaged, L1); a parent split into parts
  refuses (each part has its own, L13). `{:ok, %{pitch, repeat}}`.
  """
  def add_to_pitch(%Batch{} = batch, attrs, %User{} = actor) do
    attrs = stringify(attrs)

    transaction(fn ->
      batch = fermenting!(batch)
      client_id = blank(attrs["client_id"])

      case client_id &&
             Repo.one(
               from(p in BrewTurnPitch,
                 where:
                   p.batch_id == ^batch.id and is_nil(p.brew_turn_id) and
                     p.client_id == ^client_id
               )
             ) do
        %BrewTurnPitch{} = p ->
          %{pitch: load(p.id), repeat: true}

        nil ->
          pitch = write_pitch!(batch, nil, attrs, actor, client_id)
          event!(batch, nil, "pitched", actor, event_payload(pitch))
          %{pitch: pitch, repeat: false}
      end
    end)
  end

  # D69 Stop 4 (L1, L13): an Add to pitch goes on a fermenting batch, a split part's own.
  defp fermenting!(%Batch{} = batch) do
    batch = Repo.get(Batch, batch.id) || Repo.rollback(:not_found)

    cond do
      batch.status in ["completed", "dumped"] ->
        invalid!("This batch is packaged, so its yeast can't change.")

      RockcutApi.Fermentation.Checks.status(batch) not in @open ->
        invalid!("Add to the pitch after Brew day is checked off.")

      is_nil(batch.split_parent_id) and
          Repo.exists?(from(b in Batch, where: b.split_parent_id == ^batch.id)) ->
        invalid!("Add it on a part (" <> parts_text(batch) <> ").")

      true ->
        batch
    end
  end

  defp parts_text(batch) do
    pnums = RockcutApi.Production.Batches.p_numbers()

    Repo.all(from(b in Batch, where: b.split_parent_id == ^batch.id, order_by: b.part_number))
    |> Enum.map(&RockcutApi.Production.Batches.number_label(&1, pnums))
    |> case do
      [one] -> one
      list -> Enum.join(Enum.drop(list, -1), ", ") <> " or " <> List.last(list)
    end
  end

  # A turn's change goes in its `turn_events`; an Add to pitch's in the
  # batch's `batch_events`, as `pitch_added…`.
  defp event!(_batch, %BrewTurn{} = turn, kind, actor, payload),
    do: BrewDay.event!(turn, kind, actor, payload)

  defp event!(batch, nil, kind, actor, payload),
    do: RockcutApi.Fermentation.Checks.event!(batch, batch_kind(kind), actor, payload)

  defp batch_kind("pitched"), do: "pitch_added"
  defp batch_kind("pitch_removed"), do: "pitch_added_removed"
  defp batch_kind("pitch_corrected"), do: "pitch_added_corrected"
  defp batch_kind("source_linked"), do: "pitch_added_linked"

  # `existing`: a correction keeps its row (and id); nil makes a new one.
  # `turn` nil: an Add to pitch (D69 Stop 4), dated on or after the first brew day.
  defp write_pitch!(batch, turn, attrs, actor, client_id, existing \\ nil) do
    on = day!(attrs["pitched_on"], turn)
    if is_nil(turn), do: not_before_brew!(on, batch)
    note = note(attrs["note"])

    base = %BrewTurnPitch{
      id: existing && existing.id,
      brew_turn_id: turn && turn.id,
      batch_id: batch.id,
      pitched_on: on,
      pitched_by_id: actor.id,
      device_id: actor.on_device_id,
      note: note,
      client_id: client_id
    }

    case attrs["source"] do
      "brink" -> pitch_brink!(base, batch, attrs, actor, existing)
      "lot" -> pitch_lot!(base, batch, attrs, actor, existing)
      "none" -> pitch_none!(base, attrs, existing)
      _ -> invalid!("Pick where the yeast came from.")
    end
  end

  defp not_before_brew!(on, batch) do
    case RockcutApi.Fermentation.Links.first_brew_on(batch) do
      %Date{} = brew_on ->
        if Date.before?(on, brew_on),
          do:
            invalid!("The pitch day can't be before brew day (#{brew_on.month}/#{brew_on.day}).")

      nil ->
        :ok
    end
  end

  @fields ~w(source product_id lb quantity yeast_brink_id yeast_entry_id lot_id cells_billions
             pitched_on pitched_by_id device_id note)a

  # A new pitch, or the corrected one in place (its `lock_version` bumped).
  defp persist!(%BrewTurnPitch{} = pitch, nil), do: Repo.insert!(%{pitch | id: nil})

  defp persist!(%BrewTurnPitch{} = pitch, %BrewTurnPitch{} = existing) do
    existing
    |> Ecto.Changeset.change(
      pitch
      |> Map.take(@fields)
      |> Map.put(:lock_version, existing.lock_version + 1)
    )
    |> Repo.update!()
  end

  defp pitch_brink!(base, batch, attrs, actor, existing) do
    lb = lb!(attrs["lb"])
    brink = brink!(attrs["brink_id"])
    product_id = strain!(attrs["product_id"], :optional)

    entry =
      draw_brink!(brink, batch, lb, base.pitched_on, base.note, attrs["lock_version"], actor)

    %{
      base
      | source: "brink",
        lb: lb,
        yeast_brink_id: brink.id,
        yeast_entry_id: entry.id,
        product_id: product_id || List.first(entry.product_ids || []),
        cells_billions: brink_cells(entry, lb, base.pitched_on)
    }
    |> persist!(existing)
    |> then(&load(&1.id))
  end

  # D64's pitch (its checks), then the entry it wrote.
  defp draw_brink!(brink, batch, lb, on, note, lock_version, actor) do
    %{
      "lb" => Decimal.to_string(lb, :normal),
      "occurred_on" => Date.to_iso8601(on),
      "batch_id" => batch.id,
      "note" => note,
      "lock_version" => lock_version
    }
    |> then(&Harvests.pitch(brink.id, &1, actor))
    |> case do
      {:ok, record} ->
        Repo.one!(
          from(e in Entry,
            where: e.harvest_id == ^record.id and e.kind in ["pitched"],
            order_by: [desc: e.id],
            limit: 1
          )
        )

      {:error, reason} ->
        Repo.rollback(reason)
    end
  end

  defp brink_cells(entry, lb, on) do
    settings = BrewerySettings.get()

    count =
      case Counts.in_effect(entry.harvest_id, on) do
        %Count{viable_millions_per_ml: v} -> v
        nil -> fallback_count(settings)
      end

    decimal(Ledger.slurry_cells(lb, count, settings.slurry_density_lb_per_gal))
  end

  # The Brewery setting's slurry cell count (billion/mL → million/mL).
  defp fallback_count(settings),
    do: settings.slurry_billion_cells_per_ml && num(settings.slurry_billion_cells_per_ml) * 1000

  defp pitch_lot!(base, batch, attrs, actor, existing) do
    lot = lot!(attrs["lot_id"])
    quantity = quantity!(attrs["quantity"])
    product = Repo.get!(Product, lot.product_id) |> Repo.preload(:ingredient)
    lot = Repo.preload(lot, feature_values: :feature_type)

    pitch =
      %{
        base
        | source: "lot",
          quantity: quantity,
          lot_id: lot.id,
          product_id: product.id,
          cells_billions: decimal(Ledger.pitchable_cells(need(batch), quantity, pitch_bbl(lot)))
      }
      |> persist!(existing)

    draw_lot!(pitch, product, lot, batch, quantity, base.pitched_on, base.note, actor)
    load(pitch.id)
  end

  defp draw_lot!(pitch, product, lot, batch, quantity, on, note, actor) do
    attrs = %{
      "quantity" => Decimal.to_string(quantity, :normal),
      "occurred_on" => Date.to_iso8601(on),
      "batch_id" => to_string(batch.id),
      "lot_id" => to_string(lot.id),
      "note" => note
    }

    extra = %{brew_turn_pitch_id: pitch.id, entered_on_device_id: actor.on_device_id}

    case Inventory.pitch(product, attrs, actor, extra) do
      {:ok, _movements} -> :ok
      {:error, reason} -> Repo.rollback(reason)
    end
  end

  defp pitch_none!(base, attrs, existing) do
    product_id = strain!(attrs["product_id"], :required)
    {lb, quantity} = amount!(attrs)
    settings = BrewerySettings.get()

    cells =
      lb && Ledger.slurry_cells(lb, fallback_count(settings), settings.slurry_density_lb_per_gal)

    %{
      base
      | source: "none",
        product_id: product_id,
        lb: lb,
        quantity: quantity,
        cells_billions: decimal(cells)
    }
    |> persist!(existing)
    |> then(&load(&1.id))
  end

  @doc """
  Take back pitch `id` (`lock_version` in `attrs`): its brink entry through
  `Harvests.remove_entry/3`, its lot movements through `LotPitches.remove/3`
  (D64's refusals: a later entry or count); a `none` pitch is just deleted.
  `{:ok, turn}` (an Add to pitch: `{:ok, batch}`).
  """
  def remove(id, attrs, %User{} = actor) do
    attrs = stringify(attrs)

    transaction(fn ->
      {pitch, turn, batch} = writable_pitch!(id)
      lock!(pitch, attrs["lock_version"])
      undraw!(pitch, actor)
      Repo.delete!(pitch)
      event!(batch, turn, "pitch_removed", actor, event_payload(pitch))
      turn || batch
    end)
  end

  @doc """
  Correct pitch `id`: its amount (`lb` or `quantity`), `note` or
  `pitched_on`, the same source (`lock_version`). The old draw is taken
  back and the new one written, in one write, on the same pitch row; the
  History keeps both.
  `{:ok, %{pitch}}`.
  """
  def correct(id, attrs, %User{} = actor) do
    attrs = stringify(attrs)

    transaction(fn ->
      {old, turn, batch} = writable_pitch!(id)
      lock!(old, attrs["lock_version"])
      undraw!(old, actor)

      merged =
        %{
          "source" => old.source,
          "product_id" => old.product_id,
          "brink_id" => old.yeast_brink_id,
          "lot_id" => old.lot_id,
          "lb" => old.lb && Decimal.to_string(old.lb, :normal),
          "quantity" => old.quantity && Decimal.to_string(old.quantity, :normal),
          "pitched_on" => Date.to_iso8601(old.pitched_on),
          "note" => old.note
        }
        |> Map.merge(Map.take(attrs, ~w(lb quantity note pitched_on)))
        |> then(fn m ->
          # One amount: a typed lb clears the count, and back.
          cond do
            Map.has_key?(attrs, "lb") and old.source == "none" -> Map.put(m, "quantity", nil)
            Map.has_key?(attrs, "quantity") and old.source == "none" -> Map.put(m, "lb", nil)
            true -> m
          end
        end)

      new = write_pitch!(batch, turn, merged, actor, nil, old)

      event!(batch, turn, "pitch_corrected", actor, %{
        old: event_payload(old),
        new: event_payload(new)
      })

      %{pitch: new}
    end)
  end

  @doc """
  Link a source (§7.1) to Yeast source needed pitch `id`: `source` `brink`
  (`brink_id`, the brink's record's `lock_version`) or `lot` (`lot_id`,
  `quantity`), `lb` (default the pitch's). The draw is dated the pitch day
  through D64's functions, so their backdating checks apply (a pitch day
  before the record's first harvest is refused with a sentence); the flag
  clears. `{:ok, %{pitch}}`.

  D72 7096 (spec L13): the recorded pitch is never replaced silently. A lot
  needs `quantity` in its unit (required: nothing is assumed from the
  recorded amount); a brink keeps the recorded lb unless `lb` is given.
  The recorded cells stay unless `cells: "source"` asks for the source's
  (or nothing was recorded).
  """
  def link(id, attrs, %User{} = actor) do
    attrs = stringify(attrs)

    transaction(fn ->
      {pitch, turn, batch} = writable_pitch!(id)
      lock!(pitch, attrs["lock_version"])

      unless pitch.source == "none",
        do: invalid!("This pitch has its source already.")

      linked =
        case attrs["source"] do
          "brink" ->
            lb = lb!(blank(attrs["lb"]) || (pitch.lb && Decimal.to_string(pitch.lb, :normal)))
            brink = brink!(attrs["brink_id"])

            entry =
              draw_brink!(
                brink,
                batch,
                lb,
                pitch.pitched_on,
                pitch.note,
                attrs["record_lock_version"],
                actor
              )

            pitch
            |> Ecto.Changeset.change(
              source: "brink",
              lb: lb,
              quantity: nil,
              yeast_brink_id: brink.id,
              yeast_entry_id: entry.id,
              cells_billions:
                linked_cells(pitch, attrs, fn -> brink_cells(entry, lb, pitch.pitched_on) end),
              lock_version: pitch.lock_version + 1
            )
            |> Repo.update!()

          "lot" ->
            lot = lot!(attrs["lot_id"]) |> Repo.preload(feature_values: :feature_type)

            product = Repo.get!(Product, lot.product_id) |> Repo.preload(:ingredient)

            # L13: asked in the lot's unit, never taken from the recorded amount.
            quantity =
              case blank(attrs["quantity"]) do
                nil -> invalid!("Enter how many #{Products.unit_label(product)} were pitched.")
                q -> quantity!(q)
              end

            pitch =
              pitch
              |> Ecto.Changeset.change(
                source: "lot",
                lb: nil,
                quantity: quantity,
                lot_id: lot.id,
                product_id: product.id,
                cells_billions:
                  linked_cells(pitch, attrs, fn ->
                    decimal(Ledger.pitchable_cells(need(batch), quantity, pitch_bbl(lot)))
                  end),
                lock_version: pitch.lock_version + 1
              )
              |> Repo.update!()

            draw_lot!(pitch, product, lot, batch, quantity, pitch.pitched_on, pitch.note, actor)
            pitch

          _ ->
            invalid!("Pick a brink or a lot.")
        end

      # D72 Stop 4 (decision 36): the pitcher stays; someone else's link is
      # named in the Turn log. D72 Stop 7b gap 7: who linked it, when and on
      # which device are recorded either way (the pitcher's own link too).
      other? = linked.pitched_by_id != actor.id

      linked
      |> Ecto.Changeset.change(
        linked_by_id: actor.id,
        linked_by_device_id: actor.on_device_id,
        linked_at: DateTime.utc_now(:second)
      )
      |> Repo.update!()

      linked = load(linked.id)

      payload =
        if other?,
          do: Map.put(event_payload(linked), :linked_by, actor.name),
          else: event_payload(linked)

      event!(batch, turn, "source_linked", actor, payload)
      %{pitch: linked}
    end)
  end

  # L13: the cells recorded with the pitch stay, unless the brewer asks for
  # the source's (or none were recorded).
  defp linked_cells(%BrewTurnPitch{cells_billions: %Decimal{} = cells}, attrs, source_cells) do
    if attrs["cells"] == "source", do: source_cells.(), else: cells
  end

  defp linked_cells(_pitch, _attrs, source_cells), do: source_cells.()

  # D64's rules take the draw back (the refusal names the later entry or count).
  defp undraw!(%BrewTurnPitch{source: "none"}, _actor), do: :ok

  defp undraw!(%BrewTurnPitch{source: "brink", yeast_entry_id: nil}, _actor), do: :ok

  defp undraw!(%BrewTurnPitch{source: "brink", yeast_entry_id: entry_id}, actor) do
    case Harvests.remove_entry(entry_id, actor, as: :brew_turn) do
      {:ok, _} -> :ok
      {:error, :not_found} -> :ok
      {:error, reason} -> Repo.rollback(reason)
    end
  end

  defp undraw!(%BrewTurnPitch{source: "lot", id: id}, actor) do
    Repo.all(from(m in Movement, where: m.brew_turn_pitch_id == ^id, order_by: [desc: m.id]))
    |> Enum.each(fn m ->
      case LotPitches.remove(m.id, actor, as: :brew_turn) do
        {:ok, _} -> :ok
        {:error, reason} -> Repo.rollback(reason)
      end
    end)
  end

  ## Helpers

  @doc false
  def load(id),
    do: Repo.one(from(p in BrewTurnPitch, where: p.id == ^id, preload: ^@preloads))

  # A brew-day pitch by the turn's rules (`BrewDay.open!/1`); an Add to
  # pitch by the batch's (D69 Stop 4: fermenting, not packaged; L1).
  defp writable_pitch!(id) do
    id = RockcutApi.Ids.parse(to_string(id)) || Repo.rollback(:not_found)
    pitch = load(id) || Repo.rollback(:not_found)

    case pitch.brew_turn_id do
      nil ->
        batch = Repo.get!(Batch, pitch.batch_id)

        if batch.status in ["completed", "dumped"],
          do: invalid!("This batch is packaged, so its yeast can't change.")

        {pitch, nil, batch}

      turn_id ->
        turn = Repo.get!(BrewTurn, turn_id)
        batch = Repo.get!(Batch, turn.batch_id)
        BrewDay.open!(batch)
        {pitch, turn, batch}
    end
  end

  @doc "D69 Stop 4: the batch of Add to pitch `id` (a pitch with no turn); nil for any other."
  def added_batch_of(id) do
    with pid when is_integer(pid) <- RockcutApi.Ids.parse(to_string(id)),
         %BrewTurnPitch{brew_turn_id: nil, batch_id: batch_id} <- Repo.get(BrewTurnPitch, pid) do
      Repo.get(Batch, batch_id)
    else
      _ -> nil
    end
  end

  @doc """
  The batch and turn of pitch `id`, for the controller's reply; nil when
  it's gone (or, D69 Stop 4, is an Add to pitch: the turn routes don't take one).
  """
  def turn_of(id) do
    with pid when is_integer(pid) <- RockcutApi.Ids.parse(to_string(id)),
         %BrewTurnPitch{brew_turn_id: turn_id} = p when not is_nil(turn_id) <-
           Repo.get(BrewTurnPitch, pid) do
      turn = Repo.get!(BrewTurn, p.brew_turn_id)
      {Repo.get!(Batch, turn.batch_id), turn}
    else
      _ -> nil
    end
  end

  defp lock!(_pitch, v) when v in [nil, ""], do: :ok

  defp lock!(%BrewTurnPitch{lock_version: v} = p, given) do
    case Integer.parse(to_string(given)) do
      {^v, ""} -> :ok
      _ -> Repo.rollback({:stale_pitch, p})
    end
  end

  defp event_payload(%BrewTurnPitch{} = p) do
    p = if Ecto.assoc_loaded?(p.product), do: p, else: load(p.id) || p
    j = if Ecto.assoc_loaded?(p.product), do: pitch_json(p), else: %{}

    %{
      source: p.source,
      strain: j[:strain],
      lb: fmt(p.lb),
      quantity: fmt(p.quantity),
      unit: j[:unit],
      brink: j[:brink],
      lot: j[:lot_number],
      pitched_on: p.pitched_on && Date.to_iso8601(p.pitched_on),
      note: p.note
    }
  end

  defp day!(blank, turn) when blank in [nil, ""], do: default_day(turn)

  defp day!(value, _turn) do
    case Ecto.Type.cast(:date, value) do
      {:ok, %Date{} = d} ->
        if Date.after?(d, Tasks.today()),
          do: invalid!("The pitch day can't be in the future."),
          else: d

      _ ->
        invalid!("Enter the pitch day.")
    end
  end

  defp lb!(v) do
    case decimal_in(v) do
      nil ->
        invalid!("Enter the weight in lb.")

      d ->
        cond do
          not Decimal.gt?(d, 0) -> invalid!("Enter more than 0 lb.")
          Decimal.gt?(d, @max_lb) -> invalid!("At most 10,000 lb.")
          not Decimal.eq?(Decimal.round(d, 2), d) -> invalid!("Use at most 2 decimals for lb.")
          true -> d
        end
    end
  end

  defp quantity!(v) do
    case decimal_in(v) do
      nil ->
        invalid!("Enter how many.")

      d ->
        cond do
          not Decimal.gt?(d, 0) -> invalid!("Enter at least 1.")
          not Decimal.eq?(Decimal.round(d, 0), d) -> invalid!("Enter a whole number.")
          Decimal.gt?(d, 10_000) -> invalid!("At most 10,000.")
          true -> d
        end
    end
  end

  # `none`: lb or a count, one of the two.
  defp amount!(attrs) do
    case {blank(attrs["lb"]), blank(attrs["quantity"])} do
      {nil, nil} -> invalid!("Enter the weight in lb.")
      {lb, nil} -> {lb!(lb), nil}
      {nil, q} -> {nil, quantity!(q)}
      {lb, _} -> {lb!(lb), nil}
    end
  end

  defp brink!(id) do
    with v when v not in [nil, ""] <- id,
         bid when is_integer(bid) <- RockcutApi.Ids.parse(to_string(v)),
         %Brink{} = b <- Repo.get(Brink, bid) do
      b
    else
      nil -> invalid!("Pick the brink.")
      "" -> invalid!("Pick the brink.")
      _ -> Repo.rollback(:not_found)
    end
  end

  defp lot!(id) do
    with v when v not in [nil, ""] <- id,
         lid when is_integer(lid) <- RockcutApi.Ids.parse(to_string(v)),
         %IngredientLot{} = l <- Repo.get(IngredientLot, lid) do
      l
    else
      nil -> invalid!("Pick the lot.")
      "" -> invalid!("Pick the lot.")
      _ -> Repo.rollback(:not_found)
    end
  end

  defp strain!(v, :optional) when v in [nil, ""], do: nil
  defp strain!(v, :required) when v in [nil, ""], do: invalid!("Pick the strain.")

  defp strain!(v, _) do
    yeast = Catalog.category_ids(["yeast"])
    id = RockcutApi.Ids.parse(to_string(v)) || Repo.rollback(:not_found)

    if Repo.exists?(
         from(p in Product,
           join: i in assoc(p, :ingredient),
           where: p.id == ^id and i.category_id in ^yeast
         )
       ),
       do: id,
       else: invalid!("Pick a yeast strain.")
  end

  defp strain_map([]), do: %{}

  defp strain_map(record_ids) do
    Repo.all(
      from(l in RockcutApi.Yeast.HarvestProduct,
        where: l.harvest_id in ^record_ids,
        order_by: l.product_id,
        select: {l.harvest_id, l.product_id}
      )
    )
    |> Enum.group_by(&elem(&1, 0), &elem(&1, 1))
  end

  defp product_codes(ids) do
    ids = Enum.uniq(ids)

    Repo.all(from(p in Product, where: p.id in ^ids, preload: [ingredient: :category]))
    |> Map.new(&{&1.id, &1.name || Products.short_name(&1)})
  end

  defp transaction(fun) do
    case Repo.transaction(fun, mode: :immediate) do
      {:ok, v} -> {:ok, v}
      {:error, reason} -> {:error, reason}
    end
  end

  defp decimal(nil), do: nil
  defp decimal(f) when is_float(f), do: f |> Decimal.from_float() |> Decimal.round(3)

  defp decimal_in(v) when is_binary(v) or is_number(v) do
    case Ecto.Type.cast(:decimal, v) do
      {:ok, d} -> d
      :error -> nil
    end
  end

  defp decimal_in(_), do: nil

  defp note(v) when v in [nil, ""], do: nil
  defp note(v) when is_binary(v), do: v |> String.trim() |> String.slice(0, 2_000)
  defp note(_), do: nil

  defp fmt(nil), do: nil
  defp fmt(%Decimal{} = d), do: d |> Decimal.normalize() |> Decimal.to_string(:normal)

  defp num(nil), do: 0.0
  defp num(%Decimal{} = d), do: Decimal.to_float(d)
  defp num(n) when is_integer(n), do: n * 1.0
  defp num(n) when is_float(n), do: n

  defp invalid!(sentence), do: Repo.rollback({:invalid, %{base: [sentence]}})
  defp blank(v) when v in [nil, ""], do: nil
  defp blank(v), do: v
  defp stringify(attrs) when is_map(attrs), do: Map.new(attrs, fn {k, v} -> {to_string(k), v} end)
end
