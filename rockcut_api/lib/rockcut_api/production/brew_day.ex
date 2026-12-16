defmodule RockcutApi.Production.BrewDay do
  @moduledoc """
  D66 §5.1–5.3, §5.8, §6 (decisions 6–11, 14–17; L4, L6, L8, L15, L18):
  **brewing a turn**. Start it, check its brew-day lines off as they go in
  (stock leaves inventory then, from the lot recorded), un-check or correct
  a check, finish the turn and hand the screen over.

  ## Writes

  Every write is one `BEGIN IMMEDIATE` transaction. The turn-level writes
  (`start_turn/4`, `finish_turn/4`, `hand_over/4`) take the turn's
  `lock_version` (nil: not checked; stale: `{:error, {:stale_turn, turn}}`).
  A check guards its own line: checking a line someone has checked already
  is `{:error, {:stale_check, check}}` ("Ana checked this line at 14:32"),
  and `uncheck/3` and `correct/4` take the check's `lock_version`. So two
  people on one turn can check different lines at once (§15), and the
  second of two changes to the same line is refused and reloads.

  Each write adds a `turn_events` row (the turn's History: who, on which
  device, when, old and new values, L18).

  ## Starting (decision 14, §6.1, L5, L8, L15)

  `start_turn/4` takes the turn's recipe and version (default: the previous
  turn's; turn 1: the batch's), makes the batch's own copy of it (L5), and on
  a planned batch gives the batch its number (the next one, as the Gantt
  gives it) and sets it to `brewing`, with the brew date (default today,
  Denver). A batch with no recipe can start (L8): its screen has no lines.

  ## Checking (decisions 6, 7, 9, 11; §5.3)

  `check/4` draws the amount through `Locations.draw_order/5`: hops from the
  variety + form's use order, spilling into the next lot ("Switched to lot
  … for … lb", the weighted alpha); everything else from the oldest lot. The
  first lot: the brewer's (`lots`), else the turn's own lot, else the lot
  the previous turn of this batch ended on (later turns continue the lot),
  else the line's lot preference, else the draw order's. Grain may be given
  as sacks + loose lb (the lot's pack size). Each lot drawn is a `used`
  movement with the batch, the location, the check, who and the device. What
  can't be drawn is the check's **Source needed** amount; nothing is drawn
  for it, and the check is saved (decision 9). A check carries the screen's
  `client_id`: a repeat for the same turn returns the first check.

  The turn's first check fixes its recipe (`BrewTurns.fixed?/1`).

  ## Un-check and correct (decision 15, L6, L18)

  The check's movements are deleted (and, for a correction, written again),
  refused when the product was counted after the check (D64's `LotPitches`
  rule: the count set the stock from what was there, so putting the check's
  amount back would count it twice). The sentence names the count. Open to
  any Brewery member (and the brewhouse device with a staff code) until the
  batch is packaged.

  ## Finishing (§5.8, L12)

  `finish_turn/4` with `preview: true` lists the unchecked brew-day lines
  and the empty OG and knockout volume; it never blocks. After a day's last
  turn the answer names the brew-day step to check off (`check_off`).
  """
  import Ecto.Query

  alias RockcutApi.{Repo, Tasks}
  alias RockcutApi.Accounts.User
  alias RockcutApi.Brewing.{Batch, BrewTurn, IngredientLot}
  alias RockcutApi.Ingredients.{Catalog, Inventory, Locations, Movement, Product, Products}
  alias RockcutApi.Ingredients.UseOrder
  alias RockcutApi.Planning.NeedInput

  alias RockcutApi.Production.{
    BatchCopy,
    BatchHistory,
    BatchRecipe,
    Batches,
    BrewTurnCheck,
    BrewTurns,
    Step,
    StepType,
    TurnEvent
  }

  alias RockcutApi.Recipes.Version

  @zero Decimal.new(0)
  @brew_groups ~w(mash boil flame_out whirlpool)a

  ## Line groups (§5.2, L1)

  @doc """
  Where a line goes on the turn screen, in Brew Log order: `:mash` (grist and
  mash additions), `:boil` (First Wort, boil hops, kettle sugars, process aids
  and spices), `:flame_out`, `:whirlpool` (whirlpool and hop stand), `:later`
  (dry hop and fermenter lines, D69's) or `:pitch` (yeast, Stop 4).
  """
  def group(%{section: "yeast"}), do: :pitch
  def group(%{section: "hop_dry"}), do: :later
  def group(%{use: "fermenter"}), do: :later
  def group(%{use: "mash"}), do: :mash
  def group(%{use: use}) when use in ["first_wort", "boil", "kettle"], do: :boil
  def group(%{use: "flame_out"}), do: :flame_out
  def group(%{use: use}) when use in ["whirlpool", "hop_stand"], do: :whirlpool
  def group(_line), do: :boil

  @doc "Whether a line is checked off on brew day (decision 6)."
  def brew_day?(line), do: group(line) in @brew_groups

  ## Reads

  @doc "Turn `n` of `batch` (nil when there's none)."
  def get_turn(%Batch{} = batch, n) do
    case to_int(n) do
      nil -> nil
      n -> Repo.get_by(BrewTurn, batch_id: batch.id, turn_number: n)
    end
  end

  @doc "The checks of a turn, with their movements and lots."
  def checks(nil), do: []

  def checks(turn_id) do
    Repo.all(
      from(c in BrewTurnCheck,
        where: c.brew_turn_id == ^turn_id,
        order_by: c.id,
        preload: [:checked_by, :device, movements: [lot: :product]]
      )
    )
  end

  @doc """
  Turn `n`'s lines as the screen lists them, with their checks: `{read,
  lines, salts}`, `read` from `BatchCopy.lines_for_turn/2`. Each line has
  `group`, `item`, `unit` (the product's; hops lb), `planned` (in that unit),
  and `check` (nil or the check). Each salt part is its own line
  (`salt_part` mash, lauter or kettle, planned oz in the salt's unit).
  """
  def turn_lines(%Batch{} = batch, %BrewTurn{} = turn) do
    read = BatchCopy.lines_for_turn(batch, turn.turn_number)
    checks = checks(turn.id)
    by_line = Map.new(for(c <- checks, c.batch_recipe_line_id, do: {c.batch_recipe_line_id, c}))

    by_salt =
      Map.new(
        for c <- checks, c.batch_recipe_salt_id, do: {{c.batch_recipe_salt_id, c.salt_part}, c}
      )

    products = products_of(read.lines)

    lines =
      read.lines
      |> Enum.reject(&(&1.section == "yeast"))
      |> Enum.map(fn l ->
        {item, unit} = item_unit(l, products)

        planned =
          if l.skipped,
            do: @zero,
            else: l.amount && NeedInput.convert(l.amount, l.unit || unit, unit)

        l
        |> Map.merge(%{
          group: group(l),
          item: item,
          unit: unit,
          planned: planned,
          product: products[l.product_id],
          check: l.batch_line_id && by_line[l.batch_line_id]
        })
      end)

    salt_units = salt_units(Enum.map(read.salts, & &1.ingredient_id))

    salts =
      for s <- read.salts,
          {part, oz} <- [mash: s.mash_oz, lauter: s.lauter_oz, kettle: s.kettle_oz],
          Decimal.gt?(oz || @zero, 0) or by_salt[{s.id, to_string(part)}] != nil do
        unit = Map.get(salt_units, s.ingredient_id, "oz")

        %{
          salt_id: s.id,
          salt_part: to_string(part),
          ingredient_id: s.ingredient_id,
          name: s.ingredient_name,
          item: {:salt, s.ingredient_id},
          unit: unit,
          planned: NeedInput.convert(oz, "oz", unit),
          check: by_salt[{s.id, to_string(part)}]
        }
      end

    {read, lines, salts}
  end

  ## Start (decision 14, §6.1)

  @doc """
  Start turn `n` as `actor` (the person; on a device the staff code's):
  `recipe_version_id` (blank: the previous turn's, turn 1: the batch's),
  `brew_date` (a planned batch's first turn; default today), `batch_number`
  (the same; default the next), `lock_version` (the turn's). `preview: true`
  returns the dialog's defaults without writing. `{:ok, turn}`.
  """
  def start_turn(%Batch{} = batch, n, attrs, %User{} = actor) do
    attrs = stringify(attrs)

    Repo.transaction(
      fn ->
        batch = Repo.get(Batch, batch.id) || Repo.rollback(:not_found)
        open!(batch)
        # LEAD 4: what the start makes, so Undo start takes back just that.
        row_made? = is_nil(get_turn(batch, n))
        batch = ensure_recipe_less_turn!(batch, n, attrs["preview"] in [true, "true"])
        # L8: the preview of a recipe-less batch's turn 1 (its row comes with the start).
        turn = get_turn(batch, n) || unsaved_turn(batch, n) || Repo.rollback(:not_found)
        check_turn_lock!(turn, attrs["lock_version"])

        if turn.status != "not_started",
          do: invalid!("Turn #{turn.turn_number} has started already.")

        numbering? = batch.status == "planned"
        default_vid = default_version(batch, turn)

        if attrs["preview"] in [true, "true"] do
          %{
            turn: turn.turn_number,
            recipe_version_id: default_vid,
            recipe_label: default_vid && BatchRecipe.label(Repo.get(Version, default_vid)),
            numbering: numbering?,
            next_batch_number: if(numbering?, do: Batches.next_batch_number()),
            brew_date: Date.to_iso8601(Tasks.today())
          }
        else
          vid = pick_version!(attrs, default_vid)
          today = Tasks.today()
          brew_date = brew_date!(attrs["brew_date"], today)
          own_pick = if vid == batch.recipe_version_id, do: nil, else: vid

          turn =
            turn
            |> Ecto.Changeset.change(
              recipe_version_id: own_pick,
              status: "in_progress",
              brew_date: brew_date,
              started_at: now(),
              started_by_id: actor.id,
              holder_id: actor.id,
              lock_version: turn.lock_version + 1
            )
            |> Repo.update!()

          # L5: turn 1's start (any turn's, on another version) makes the copy.
          copied = if vid, do: BatchCopy.ensure_copy!(batch, vid)

          {_, renumbered} =
            Batches.with_renumbering(fn ->
              if numbering? do
                number =
                  case Batches.check_number(
                         blank(attrs["batch_number"]) || Batches.next_batch_number(),
                         batch
                       ) do
                    {:ok, number} -> number
                    {:error, reason} -> Repo.rollback(reason)
                  end

                batch
                |> Ecto.Changeset.change(status: "brewing", batch_number: number)
                |> Repo.update!()
              end
            end)

          event!(turn, "started", actor, %{
            recipe: vid && BatchRecipe.label(Repo.get(Version, vid)),
            brew_date: Date.to_iso8601(brew_date),
            # For Undo start (LEAD 4): the batch as it was, and what the start made.
            numbered: numbering?,
            previous_number: batch.batch_number,
            copy_made: copied == :copied && vid,
            row_made: row_made?
          })

          BatchHistory.add!(batch.id, ["Turn #{turn.turn_number} started"], actor)
          Batches.bump_versions!([batch.id])
          {turn, renumbered}
        end
      end,
      mode: :immediate
    )
  end

  defp unsaved_turn(%Batch{turns: nil, recipe_version_id: nil} = batch, n) do
    if to_int(n) == 1,
      do: %BrewTurn{batch_id: batch.id, turn_number: 1, status: "not_started", lock_version: 1}
  end

  defp unsaved_turn(_batch, _n), do: nil

  # L8: a batch with no recipe has no turns (`batches.turns` is NULL without
  # one); its turn 1 row is made when it starts, and the started row stays
  # (`BrewTurns.sync!/1` never drops a started turn).
  defp ensure_recipe_less_turn!(%Batch{turns: nil, recipe_version_id: nil} = batch, n, preview?) do
    if to_int(n) == 1 and not preview? do
      if is_nil(get_turn(batch, 1)) do
        now = now()

        Repo.insert!(%BrewTurn{
          batch_id: batch.id,
          turn_number: 1,
          status: "not_started",
          lock_version: 1,
          inserted_at: now,
          updated_at: now
        })
      end

      batch
    else
      if to_int(n) == 1,
        do: batch,
        else: Repo.rollback(:not_found)
    end
  end

  defp ensure_recipe_less_turn!(batch, _n, _preview?), do: batch

  # The previous turn's version (its own pick or the batch's); turn 1 the batch's.
  defp default_version(batch, %BrewTurn{turn_number: 1} = turn),
    do: turn.recipe_version_id || batch.recipe_version_id

  defp default_version(batch, turn) do
    prev = Repo.get_by(BrewTurn, batch_id: batch.id, turn_number: turn.turn_number - 1)

    cond do
      turn.recipe_version_id -> turn.recipe_version_id
      prev && prev.recipe_version_id -> prev.recipe_version_id
      true -> batch.recipe_version_id
    end
  end

  defp pick_version!(attrs, default) do
    case Map.fetch(attrs, "recipe_version_id") do
      :error ->
        default

      {:ok, blank} when blank in [nil, ""] ->
        default

      {:ok, id} ->
        version =
          case RockcutApi.Ids.parse(id) do
            nil -> nil
            vid -> Repo.get(Version, vid) |> then(&(&1 && Repo.preload(&1, :recipe)))
          end

        case version do
          nil ->
            invalid!("Pick a recipe.")

          %Version{status: s} = v when s != "published" ->
            invalid!("#{v.name} is a draft.")

          %Version{id: ^default} ->
            default

          %Version{recipe: %{status: s}} = v when s != "in_use" ->
            invalid!("#{v.recipe.name} is retired.")

          v ->
            v.id
        end
    end
  end

  defp brew_date!(blank, today) when blank in [nil, ""], do: today

  defp brew_date!(value, today) do
    case Date.from_iso8601(to_string(value)) do
      {:ok, date} ->
        if Date.compare(date, today) == :gt,
          do: invalid!("A brew date can't be in the future."),
          else: date

      _ ->
        invalid!("Enter the brew date.")
    end
  end

  ## Check (decisions 6, 7, 9, 11)

  @doc """
  Check a line off on turn `n` as `actor`. `attrs`: `line_id` (a copy line)
  or `salt_id` + `salt_part`; `amount` (in the product's unit), or `sacks` +
  `loose` (grain); `lots` (`[%{lot_id, amount}]`, the brewer's split; each
  lot must have its share); `salt_timing` (kettle salts); `client_id`.
  `{:ok, %{check, switched, repeat}}`.
  """
  def check(%Batch{} = batch, n, attrs, %User{} = actor) do
    attrs = stringify(attrs)

    Repo.transaction(
      fn ->
        {batch, turn} = writable_turn!(batch, n)
        client_id = blank(attrs["client_id"])

        case client_id &&
               Repo.get_by(BrewTurnCheck, brew_turn_id: turn.id, client_id: client_id) do
          %BrewTurnCheck{} = check ->
            %{check: load_check(check.id), switched: [], repeat: true}

          nil ->
            {_read, lines, salts} = turn_lines(batch, turn)
            line = find_line!(lines, salts, attrs)

            if line.check,
              do: Repo.rollback({:stale_check, load_check(line.check.id)})

            amount = amount!(line, attrs)
            timing = salt_timing!(line, attrs["salt_timing"])

            check =
              %BrewTurnCheck{
                brew_turn_id: turn.id,
                batch_recipe_line_id: Map.get(line, :batch_line_id),
                batch_recipe_salt_id: Map.get(line, :salt_id),
                salt_part: Map.get(line, :salt_part),
                amount: amount,
                unit: line.unit || "lb",
                salt_timing: timing,
                checked_by_id: actor.id,
                device_id: actor.on_device_id,
                checked_at: now(),
                client_id: client_id
              }
              |> Repo.insert!()

            {taken, short} = draw!(batch, turn, line, amount, lots_param(attrs))
            write_movements!(check, batch, turn, taken, actor)

            check =
              check
              |> Ecto.Changeset.change(source_needed: short)
              |> Repo.update!()

            switched = switched(taken)

            event!(turn, "checked", actor, %{
              line: line_name(line),
              amount: fmt(amount),
              unit: check.unit,
              lots: lots_text(taken),
              source_needed: fmt(short)
            })

            %{check: load_check(check.id), switched: switched, repeat: false}
        end
      end,
      mode: :immediate
    )
  end

  defp find_line!(lines, salts, attrs) do
    cond do
      id = blank(attrs["line_id"]) ->
        id = RockcutApi.Ids.parse(to_string(id)) || Repo.rollback(:not_found)

        line =
          Enum.find(lines, &(&1.batch_line_id == id)) ||
            invalid!("That line isn't on this turn. Reload the turn.")

        cond do
          line.skipped ->
            invalid!("That line is skipped on this turn.")

          not brew_day?(line) ->
            invalid!(
              "That line is used after brew day (D69); record it with Record movement for now."
            )

          is_nil(line.item) ->
            invalid!("That line has no product to draw from. Change it first.")

          true ->
            line
        end

      salt = blank(attrs["salt_id"]) ->
        id = RockcutApi.Ids.parse(to_string(salt)) || Repo.rollback(:not_found)
        part = to_string(attrs["salt_part"] || "")

        Enum.find(salts, &(&1.salt_id == id and &1.salt_part == part)) ||
          invalid!("That salt isn't on this turn. Reload the turn.")

      true ->
        invalid!("Pick the line to check off.")
    end
  end

  # `lots` (exact amounts from each lot), else `lot_id` (the lot to start
  # from), else nil (the line's own lot, the previous turn's, or use order).
  defp lots_param(attrs) do
    case {attrs["lots"], blank(attrs["lot_id"])} do
      {l, _} when is_list(l) and l != [] ->
        l

      {_, nil} ->
        nil

      {_, id} ->
        {:start, RockcutApi.Ids.parse(to_string(id)) || Repo.rollback(:not_found)}
    end
  end

  # The amount in the line's unit: `amount`, or grain's sacks + loose lb.
  defp amount!(line, attrs) do
    sacks = blank(attrs["sacks"])
    loose = blank(attrs["loose"])

    raw =
      if sacks || loose do
        pack = pack_size(line) || invalid!("This product has no sack size. Enter the lb.")
        s = number!(sacks || "0", "sacks")
        l = number!(loose || "0", "loose lb")
        Decimal.add(Decimal.mult(s, pack), l)
      else
        number!(attrs["amount"], "amount")
      end

    cond do
      Decimal.lt?(raw, 0) -> invalid!("Enter an amount of 0 or more.")
      Decimal.gt?(raw, 1_000_000) -> invalid!("That amount is too large.")
      true -> Decimal.round(raw, 4)
    end
  end

  defp number!(value, what) do
    case value do
      %Decimal{} = d ->
        d

      v when is_integer(v) ->
        Decimal.new(v)

      v when is_float(v) ->
        Decimal.from_float(v)

      v when is_binary(v) ->
        case Decimal.parse(String.trim(v)) do
          {d, ""} -> d
          _ -> invalid!("Enter the #{what} as a number.")
        end

      _ ->
        invalid!("Enter the #{what}.")
    end
  end

  defp salt_timing!(%{salt_part: "kettle"}, value) when value in ["kettle_fill", "flame_out"],
    do: value

  defp salt_timing!(%{salt_part: "kettle"}, blank) when blank in [nil, ""], do: nil

  defp salt_timing!(%{salt_part: "kettle"}, _),
    do: invalid!("Pick when the kettle salts went in: kettle fill or flame out.")

  defp salt_timing!(_line, _), do: nil

  @doc "A grain line's pack size (lb per sack): its lot's, else the product's newest lot's."
  def pack_size(%{item: {:product, pid}, preferred_lot_id: lot_id}) when not is_nil(pid) do
    lot_pack =
      lot_id && Repo.one(from(l in IngredientLot, where: l.id == ^lot_id, select: l.pack_size))

    lot_pack ||
      Repo.one(
        from(l in IngredientLot,
          where: l.product_id == ^pid and not is_nil(l.pack_size),
          order_by: [desc: l.received_date, desc: l.id],
          limit: 1,
          select: l.pack_size
        )
      )
  end

  def pack_size(_), do: nil

  ## Drawing stock

  # {[{lot, location_id, amount}], short} for `amount` of the line's item.
  defp draw!(batch, turn, line, amount, lots) do
    if Decimal.eq?(amount, 0), do: {[], @zero}, else: do_draw!(batch, turn, line, amount, lots)
  end

  defp do_draw!(_batch, _turn, line, amount, lots) when is_list(lots) and lots != [] do
    item_lots = item_lots(line.item)
    by_id = Map.new(item_lots, &{&1.id, &1})

    {taken, total} =
      Enum.reduce(lots, {[], @zero}, fn spec, {acc, total} ->
        spec = stringify(spec)

        lot_id =
          RockcutApi.Ids.parse(to_string(spec["lot_id"] || "")) || Repo.rollback(:not_found)

        lot = by_id[lot_id] || invalid!("That lot isn't one of this line's lots.")
        want = number!(spec["amount"], "amount from lot #{lot_label(lot)}")

        {got, short} = take([lot], want, type_key(line), lot.id)

        if Decimal.gt?(short, 0),
          do:
            invalid!(
              "Lot #{lot_label(lot)} has #{fmt(Decimal.sub(want, short))} #{line.unit} on hand."
            )

        {acc ++ got, Decimal.add(total, want)}
      end)

    if Decimal.gt?(total, amount),
      do: invalid!("The lots add up to more than the amount."),
      else:
        {taken, Decimal.sub(amount, total) |> then(&if(Decimal.gt?(&1, 0), do: &1, else: @zero))}
  end

  # The brewer picked the lot to start from: the rest spills on in use order.
  defp do_draw!(_batch, _turn, line, amount, {:start, lot_id}) do
    item_lots = item_lots(line.item)

    unless Enum.any?(item_lots, &(&1.id == lot_id)),
      do: invalid!("That lot isn't one of this line's lots.")

    take(item_lots, amount, type_key(line), lot_id)
  end

  defp do_draw!(batch, turn, line, amount, _lots) do
    item_lots = item_lots(line.item)
    preferred = first_lot(batch, turn, line, item_lots)
    take(item_lots, amount, type_key(line), preferred)
  end

  # The lot to start from: the turn's own lot, else the previous turn's last
  # lot of this item (later turns continue the lot), else the line's.
  defp first_lot(batch, turn, line, item_lots) do
    own = if :preferred_lot_id in Map.get(line, :overridden, []), do: line.preferred_lot_id

    own || continued_lot(batch, turn, Enum.map(item_lots, & &1.id)) ||
      Map.get(line, :preferred_lot_id)
  end

  @doc "The lot the latest earlier turn of `batch` drew last among `lot_ids` (nil: none)."
  def continued_lot(_batch, _turn, []), do: nil

  def continued_lot(%Batch{} = batch, %BrewTurn{} = turn, lot_ids) do
    Repo.one(
      from(m in Movement,
        join: c in BrewTurnCheck,
        on: c.id == m.brew_turn_check_id,
        join: t in BrewTurn,
        on: t.id == c.brew_turn_id,
        where:
          t.batch_id == ^batch.id and t.turn_number < ^turn.turn_number and
            m.lot_id in ^lot_ids,
        order_by: [desc: t.turn_number, desc: m.id],
        limit: 1,
        select: m.lot_id
      )
    )
  end

  @doc """
  The lots of an item that stock is drawn from, in age order: a product's
  (received date, then id), a hop variety + form's use order, a salt's
  across its products; expired lots never.
  """
  def item_lots({:product, pid}) do
    Repo.all(
      from(l in IngredientLot,
        where: l.product_id == ^pid and l.status != "expired",
        order_by: [asc: l.received_date, asc: l.id]
      )
    )
  end

  def item_lots({:hop, ingredient_id, form}),
    do: ingredient_id |> UseOrder.use_order(form) |> Enum.reject(&(&1.status == "expired"))

  def item_lots({:salt, ingredient_id}) do
    Repo.all(
      from(l in IngredientLot,
        join: p in Product,
        on: p.id == l.product_id,
        where: p.ingredient_id == ^ingredient_id and l.status != "expired",
        order_by: [asc: l.received_date, asc: l.id]
      )
    )
  end

  def item_lots(_), do: []

  # Take `amount` from `lots` in the one draw order (preferred lot first);
  # {[{lot, location_id, amount}], short}.
  defp take(lots, amount, type_key, preferred) do
    ids = Enum.map(lots, & &1.id)
    by_id = Map.new(lots, &{&1.id, &1})
    stock = Locations.on_hand(ids)
    available = Locations.available_ids(Locations.readiness(), type_key)
    order = Locations.draw_order(ids, stock, available, Locations.positions(), preferred)

    {taken, left} =
      Enum.reduce_while(order, {[], amount}, fn {lot_id, loc}, {acc, left} ->
        there = stock |> Map.fetch!(lot_id) |> Map.fetch!(loc)
        got = Decimal.min(left, there)
        left = Decimal.sub(left, got)
        acc = if Decimal.gt?(got, 0), do: [{by_id[lot_id], loc, got} | acc], else: acc
        if Decimal.gt?(left, 0), do: {:cont, {acc, left}}, else: {:halt, {acc, left}}
      end)

    {Enum.reverse(taken), left}
  end

  defp type_key(%{item: {:hop, _, _}}), do: "hops"
  defp type_key(%{item: {:product, pid}}), do: Catalog.product_key(pid)

  defp type_key(%{item: {:salt, iid}}) do
    case Repo.one(
           from(p in Product,
             where: p.ingredient_id == ^iid,
             order_by: p.id,
             limit: 1,
             select: p.id
           )
         ) do
      nil -> nil
      pid -> Catalog.product_key(pid)
    end
  end

  defp write_movements!(check, batch, turn, taken, actor) do
    date = turn.brew_date || Tasks.today()
    note = "Brew day: #{batch_number(batch)} turn #{turn.turn_number}"

    for {lot, loc, amount} <- taken do
      %Movement{}
      |> Movement.changeset(%{
        lot_id: lot.id,
        location_id: loc,
        kind: "used",
        quantity: Decimal.negate(amount),
        occurred_on: date,
        note: note,
        batch_id: batch.id,
        entered_by_id: actor.id,
        entered_on_device_id: actor.on_device_id,
        brew_turn_check_id: check.id
      })
      |> Repo.insert!()
    end

    Inventory.sync_status!(taken |> Enum.map(fn {lot, _, _} -> lot.id end) |> Enum.uniq())
    :ok
  end

  defp batch_number(%Batch{batch_number: n}) when is_binary(n), do: "##{n}"
  defp batch_number(%Batch{id: id}), do: "batch #{id}"

  # "Switched to lot H-14 for 0.6 lb": every lot after the first.
  defp switched([]), do: []
  defp switched([_]), do: []

  defp switched([{first, _, _} | _] = taken) do
    taken
    |> Enum.group_by(fn {lot, _, _} -> lot.id end)
    |> Enum.reject(fn {id, _} -> id == first.id end)
    |> Enum.map(fn {_id, parts} ->
      {lot, _, _} = hd(parts)
      amount = Enum.reduce(parts, @zero, fn {_, _, a}, acc -> Decimal.add(acc, a) end)
      %{lot_id: lot.id, lot_number: lot_label(lot), amount: amount}
    end)
  end

  ## Un-check and correct (decision 15, L6, L18)

  @doc """
  Un-check `check_id` (its movements go back) as `actor`. `lock_version` is
  the check's as the screen had it. `{:ok, %{turn_id}}`.
  """
  def uncheck(check_id, attrs, %User{} = actor) do
    attrs = stringify(attrs)

    Repo.transaction(
      fn ->
        {check, batch, turn} = writable_check!(check_id)
        check_lock!(check, attrs["lock_version"])
        not_counted_since!(check, "un-checked")
        old = check_values(check)
        lot_ids = Enum.map(check.movements, & &1.lot_id)

        Repo.delete_all(from(m in Movement, where: m.brew_turn_check_id == ^check.id))
        Inventory.sync_status!(Enum.uniq(lot_ids))
        Repo.delete!(check)

        event!(turn, "unchecked", actor, Map.put(old, :line, check_line_name(check, batch, turn)))
        %{turn_id: turn.id}
      end,
      mode: :immediate
    )
  end

  @doc """
  Correct a check (decision 15): `amount` (or `sacks` + `loose`), `lots`,
  `salt_timing`, `lock_version`. Its movements are deleted and written again
  in this transaction. `{:ok, %{check, switched}}`.
  """
  def correct(check_id, attrs, %User{} = actor) do
    attrs = stringify(attrs)

    Repo.transaction(
      fn ->
        {check, batch, turn} = writable_check!(check_id)
        check_lock!(check, attrs["lock_version"])
        not_counted_since!(check, "changed")
        old = check_values(check)

        {_read, lines, salts} = turn_lines(batch, turn)

        line =
          if check.batch_recipe_line_id,
            do: Enum.find(lines, &(&1.batch_line_id == check.batch_recipe_line_id)),
            else:
              Enum.find(
                salts,
                &(&1.salt_id == check.batch_recipe_salt_id and &1.salt_part == check.salt_part)
              )

        line = line || invalid!("That line isn't on this turn any more.")
        amount = amount!(line, attrs)

        timing =
          if Map.has_key?(attrs, "salt_timing"),
            do: salt_timing!(line, attrs["salt_timing"]),
            else: check.salt_timing

        lot_ids = Enum.map(check.movements, & &1.lot_id)
        Repo.delete_all(from(m in Movement, where: m.brew_turn_check_id == ^check.id))
        Inventory.sync_status!(Enum.uniq(lot_ids))

        # Without lots given, the correction starts from the lot the check drew first.
        lots =
          case attrs["lots"] do
            l when is_list(l) and l != [] -> l
            _ -> nil
          end

        line =
          case {lots, check.movements} do
            {nil, [first | _]} ->
              Map.put(line, :preferred_lot_id, first.lot_id)
              |> Map.put(:overridden, [:preferred_lot_id])

            _ ->
              line
          end

        {taken, short} = draw!(batch, turn, line, amount, lots)
        write_movements!(check, batch, turn, taken, actor)

        check =
          check
          |> Ecto.Changeset.change(
            amount: amount,
            source_needed: short,
            salt_timing: timing,
            lock_version: check.lock_version + 1
          )
          |> Repo.update!()

        new = check_values(load_check(check.id))
        event!(turn, "corrected", actor, %{line: line_name(line), old: old, new: new})
        %{check: load_check(check.id), switched: switched(taken)}
      end,
      mode: :immediate
    )
  end

  # D64's LotPitches rule: a count of the product after the check set the
  # stock from what was there, so the check can't be put back.
  defp not_counted_since!(%BrewTurnCheck{movements: []}, _verb), do: :ok

  defp not_counted_since!(%BrewTurnCheck{movements: movements}, verb) do
    first = movements |> Enum.map(& &1.id) |> Enum.min()
    product_ids = movements |> Enum.map(& &1.lot.product_id) |> Enum.uniq()

    count =
      Repo.one(
        from(m in Movement,
          join: l in assoc(m, :lot),
          # authz-boundary: data invariant
          where: m.kind == "count" and m.id > ^first and l.product_id in ^product_ids,
          order_by: m.id,
          limit: 1,
          preload: [lot: [product: [:ingredient, :manufacturer]]]
        )
      )

    if count do
      name = Products.display_name(count.lot.product) || "This product"

      invalid!(
        "#{name} was counted on #{us_date(count.occurred_on)}, after this check, " <>
          "so it can't be #{verb}."
      )
    end

    :ok
  end

  defp check_values(check) do
    %{
      amount: fmt(check.amount),
      unit: check.unit,
      lots:
        lots_text(
          Enum.map(check.movements, &{&1.lot, &1.location_id, Decimal.negate(&1.quantity)})
        ),
      source_needed: fmt(check.source_needed),
      salt_timing: check.salt_timing
    }
  end

  ## Finish (§5.8, L12)

  @doc """
  Finish turn `n` as `actor`. `preview: true`: `%{missing_lines, missing}`
  (the unchecked brew-day lines' names, and "OG" / "Knockout volume" when
  empty) without writing. Otherwise the turn is finished (`lock_version`
  checked) and the answer adds `check_off` (`%{step_id, name}`) after the
  day's last turn when that day's brew-day step isn't done.
  """
  def finish_turn(%Batch{} = batch, n, attrs, %User{} = actor) do
    attrs = stringify(attrs)

    Repo.transaction(
      fn ->
        {batch, turn} = writable_turn!(batch, n)
        check_turn_lock!(turn, attrs["lock_version"])

        if turn.status == "finished",
          do: invalid!("Turn #{turn.turn_number} is finished already.")

        {_read, lines, salts} = turn_lines(batch, turn)

        missing_lines =
          for(l <- lines, brew_day?(l), not l.skipped, is_nil(l.check), do: line_name(l)) ++
            for(s <- salts, is_nil(s.check), do: line_name(s))

        missing =
          [
            is_nil(turn.actual_og) && "OG",
            is_nil(turn.knockout_volume_bbl) && "Knockout volume"
          ]
          |> Enum.filter(& &1)

        if attrs["preview"] in [true, "true"] do
          %{missing_lines: missing_lines, missing: missing}
        else
          turn =
            turn
            |> Ecto.Changeset.change(
              status: "finished",
              finished_at: now(),
              finished_by_id: actor.id,
              holder_id: nil,
              lock_version: turn.lock_version + 1
            )
            |> Repo.update!()

          event!(turn, "finished", actor, %{unchecked: missing_lines})
          BatchHistory.add!(batch.id, ["Turn #{turn.turn_number} finished"], actor)
          Batches.bump_versions!([batch.id])
          %{turn: turn, check_off: check_off(batch, turn)}
        end
      end,
      mode: :immediate
    )
  end

  @doc """
  The brew-day step to offer after `turn` (§5.8): when every turn of its day
  is finished and that day's step isn't done, `%{step_id, name}`; else nil.
  A two-day brew's day 2 is the second Brew day step.
  """
  def check_off(%Batch{} = batch, %BrewTurn{} = turn) do
    day = turn_day(batch, turn.turn_number)
    turns = BrewTurns.list(batch.id)
    of_day = Enum.filter(turns, &(turn_day(batch, &1.turn_number) == day))

    if Enum.all?(of_day, &(&1.status == "finished")) do
      case Enum.at(brew_steps(batch.id), day - 1) do
        %Step{done_on: nil} = step -> %{step_id: step.id, name: step.name}
        _ -> nil
      end
    end
  end

  @doc "The day (1 or 2) turn `n` is brewed on (D67 `day_one_turns`)."
  def turn_day(%Batch{} = batch, n) do
    {t1, _} =
      BatchRecipe.turns_by_day(batch.turns || 1, batch.brew_two_days == true, batch.day_one_turns)

    if n <= t1, do: 1, else: 2
  end

  @doc """
  The turns brewed on a Brew day step, for its menus (§5.1): `[1, 2]` on the
  first day of a two-day brew of 3 turns, `[3]` on the second. [] for any
  other step, a part (its turns are its parent's) or `step_type` not loaded.
  Only a two-day brew reads its Brew day steps.
  """
  def step_turns(
        %Step{step_type: %StepType{behavior: "brew"}} = step,
        %Batch{split_parent_id: nil} = batch
      ) do
    total = batch.turns || 1
    {t1, t2} = BatchRecipe.turns_by_day(total, batch.brew_two_days == true, batch.day_one_turns)

    if batch.brew_two_days == true do
      case Enum.find_index(brew_steps(batch.id), &(&1.id == step.id)) do
        1 -> Enum.to_list((t1 + 1)..(t1 + t2)//1)
        _ -> Enum.to_list(1..t1//1)
      end
    else
      Enum.to_list(1..total//1)
    end
  end

  def step_turns(_step, _batch), do: []

  @doc "A batch's Brew day steps, in order (a two-day brew has two)."
  def brew_steps(batch_id) do
    Repo.all(
      from(s in Step,
        join: t in StepType,
        on: t.id == s.step_type_id,
        where: s.batch_id == ^batch_id and t.behavior == "brew",
        order_by: s.id
      )
    )
  end

  ## Undo start (Matt, LEAD 4)

  @doc """
  Take back turn `n`'s start: the turn is Not started again. Refused with a
  sentence once anything was recorded on it: a check-off, a reading (OG,
  volume, efficiency, knockout volume, notes) or a yeast pitch into the batch.
  Its holder or a Brewery manager (`Authz` `:undo_start` on the turn; the
  device with that person's staff code). When no other turn of the batch has
  started, the batch is Planned again and the batch number the start gave it
  is taken back (`with_renumbering`), so the batch can be deleted as before.
  The copy the start made goes when no other started turn brews that version;
  a recipe-less batch's turn row made by the start goes too. History on the
  turn and the batch. `lock_version`: the turn's. `{:ok, {turn, renumbered}}`.
  """
  def undo_start(%Batch{} = batch, n, attrs, %User{} = actor) do
    attrs = stringify(attrs)

    Repo.transaction(
      fn ->
        batch = Repo.get(Batch, batch.id) || Repo.rollback(:not_found)
        open!(batch)
        turn = get_turn(batch, n) || Repo.rollback(:not_found)
        check_turn_lock!(turn, attrs["lock_version"])

        unless RockcutApi.Authz.can?(actor, :undo_start, {:brew_turn, turn}),
          do: Repo.rollback(:forbidden)

        label = "Turn #{turn.turn_number}"

        if turn.status == "not_started", do: invalid!("#{label} hasn't started.")

        if Repo.exists?(from(c in BrewTurnCheck, where: c.brew_turn_id == ^turn.id)),
          do:
            invalid!(
              "#{label} has lines checked off, so its start can't be undone. Un-check them first."
            )

        if readings?(turn),
          do: invalid!("#{label} has readings, so its start can't be undone. Clear them first.")

        if pitched?(batch.id),
          do:
            invalid!(
              "Yeast was pitched into this batch, so #{String.downcase(label)}'s start can't be undone. Take the pitch back first."
            )

        started = started_event(turn.id)
        payload = (started && started.payload) || %{}

        others =
          Repo.all(
            from(t in BrewTurn,
              where: t.batch_id == ^batch.id and t.id != ^turn.id and t.status != "not_started"
            )
          )

        {_, renumbered} =
          Batches.with_renumbering(fn ->
            if others == [] and batch.status == "brewing" and payload["numbered"] != false do
              batch
              |> Ecto.Changeset.change(
                status: "planned",
                batch_number: payload["previous_number"]
              )
              |> Repo.update!()
            end
          end)

        copy = payload["copy_made"]

        if is_integer(copy) and
             not Enum.any?(others, &((&1.recipe_version_id || batch.recipe_version_id) == copy)),
           do: BatchCopy.drop_copies!(batch.id, [copy])

        event!(turn, "start_undone", actor, %{
          brew_date: turn.brew_date && Date.to_iso8601(turn.brew_date)
        })

        turn =
          if payload["row_made"] == true and batch.recipe_version_id == nil do
            Repo.delete_all(from(e in TurnEvent, where: e.brew_turn_id == ^turn.id))
            Repo.delete!(turn)
            %{turn | status: "not_started"}
          else
            turn
            |> Ecto.Changeset.change(
              status: "not_started",
              brew_date: nil,
              started_at: nil,
              started_by_id: nil,
              finished_at: nil,
              finished_by_id: nil,
              holder_id: nil,
              lock_version: turn.lock_version + 1
            )
            |> Repo.update!()
          end

        BatchHistory.add!(batch.id, ["#{label}: start undone"], actor)
        Batches.bump_versions!([batch.id])
        {turn, renumbered}
      end,
      mode: :immediate
    )
  end

  defp readings?(%BrewTurn{} = t) do
    Enum.any?([t.actual_og, t.actual_volume, t.actual_efficiency, t.knockout_volume_bbl]) or
      (is_binary(t.notes) and String.trim(t.notes) != "")
  end

  # A pitch: purchased yeast's `used` movement naming the batch (not a
  # brew-day check's), or a brink's `pitched` entry.
  defp pitched?(batch_id) do
    Repo.exists?(
      from(m in Movement, where: m.batch_id == ^batch_id and is_nil(m.brew_turn_check_id))
    ) or
      Repo.exists?(
        # authz-boundary: data invariant
        from(e in RockcutApi.Yeast.Entry, where: e.batch_id == ^batch_id and e.kind == "pitched")
      )
  end

  defp started_event(turn_id) do
    Repo.one(
      from(e in TurnEvent,
        # authz-boundary: data invariant
        where: e.brew_turn_id == ^turn_id and e.kind == "started",
        order_by: [desc: e.id],
        limit: 1
      )
    )
  end

  ## Hand over (decision 16, §6.2)

  @doc """
  The turn screen's holder becomes `actor` (the next person's staff code on
  the device; the person themselves elsewhere). `lock_version` is the
  turn's. Holding the same person changes nothing. `{:ok, turn}`.
  """
  def hand_over(%Batch{} = batch, n, attrs, %User{} = actor) do
    attrs = stringify(attrs)

    Repo.transaction(
      fn ->
        {_batch, turn} = writable_turn!(batch, n)
        check_turn_lock!(turn, attrs["lock_version"])

        if turn.status != "in_progress",
          do:
            invalid!(
              "Turn #{turn.turn_number} isn't being brewed, so there's nothing to hand over."
            )

        if turn.holder_id == actor.id do
          turn
        else
          from_name = turn.holder_id && name_of(turn.holder_id)

          turn =
            turn
            |> Ecto.Changeset.change(holder_id: actor.id, lock_version: turn.lock_version + 1)
            |> Repo.update!()

          event!(turn, "handed_over", actor, %{from: from_name, to: actor.name})
          turn
        end
      end,
      mode: :immediate
    )
  end

  ## No brew record (decision 14, L4)

  @doc """
  Whether the brew-day step of `batch` needs the "No brew record" approval:
  no turn of the batch has started (a batch with no recipe has none), and no
  Brew day of it was approved already. A split's part: never (it brews with
  its parent).
  """
  def needs_no_record?(%Batch{split_parent_id: p}) when not is_nil(p), do: false

  def needs_no_record?(%Batch{id: id}) do
    # L4 (Matt, LEAD 2): every batch, recipe or not; one with no turn rows
    # (no recipe) has started none.
    statuses = Repo.all(from(t in BrewTurn, where: t.batch_id == ^id, select: t.status))

    Enum.all?(statuses, &(&1 == "not_started")) and
      not Repo.exists?(from(s in Step, where: s.batch_id == ^id and s.no_brew_record == true))
  end

  @doc "Record the approval on `step` (inside the check-off's transaction)."
  def no_record!(%Step{} = step, %User{} = actor) do
    step
    |> Ecto.Changeset.change(
      no_brew_record: true,
      no_brew_record_by_id: actor.id,
      no_brew_record_at: now()
    )
    |> Repo.update!()
  end

  @doc "Whether `batch` has an approved \"No brew record\" (L4)."
  def no_record?(batch_id),
    do: Repo.exists?(from(s in Step, where: s.batch_id == ^batch_id and s.no_brew_record == true))

  ## History

  @doc "A turn's History, newest first, with who and the device."
  def events(turn_id) do
    Repo.all(
      from(e in TurnEvent,
        where: e.brew_turn_id == ^turn_id,
        order_by: [desc: e.at, desc: e.id],
        preload: [:by, :device]
      )
    )
  end

  @doc false
  def event!(%BrewTurn{} = turn, kind, %User{} = actor, payload) do
    Repo.insert!(%TurnEvent{
      brew_turn_id: turn.id,
      kind: kind,
      payload: payload,
      by_id: actor.id,
      device_id: actor.on_device_id,
      at: now()
    })
  end

  ## Helpers

  # The batch (not packaged, not a part) and its started turn `n`.
  defp writable_turn!(%Batch{} = batch, n) do
    batch = Repo.get(Batch, batch.id) || Repo.rollback(:not_found)
    open!(batch)
    turn = get_turn(batch, n) || Repo.rollback(:not_found)

    if turn.status == "not_started",
      do: invalid!("Start turn #{turn.turn_number} first.")

    {batch, turn}
  end

  defp writable_check!(check_id) do
    id = RockcutApi.Ids.parse(to_string(check_id)) || Repo.rollback(:not_found)
    check = Repo.get(BrewTurnCheck, id) || Repo.rollback(:not_found)
    check = Repo.preload(check, movements: [lot: :product])
    turn = Repo.get!(BrewTurn, check.brew_turn_id)
    batch = Repo.get!(Batch, turn.batch_id)
    open!(batch)
    {check, batch, turn}
  end

  @doc "The batch's turns can't change once it's packaged or dumped, nor on a split's part."
  def open!(%Batch{split_parent_id: p}) when not is_nil(p),
    do: invalid!(BatchRecipe.part_sentence())

  def open!(%Batch{status: s}) when s in ["completed", "dumped"],
    do: invalid!("This batch is packaged, so its turns can't change.")

  def open!(_batch), do: :ok

  defp check_turn_lock!(_turn, nil), do: :ok
  defp check_turn_lock!(_turn, ""), do: :ok

  defp check_turn_lock!(%BrewTurn{lock_version: v} = turn, given) do
    if to_int(given) == v, do: :ok, else: Repo.rollback({:stale_turn, turn})
  end

  defp check_lock!(_check, nil), do: :ok
  defp check_lock!(_check, ""), do: :ok

  defp check_lock!(%BrewTurnCheck{lock_version: v} = check, given) do
    if to_int(given) == v, do: :ok, else: Repo.rollback({:stale_check, load_check(check.id)})
  end

  @doc false
  def load_check(id) do
    Repo.one(
      from(c in BrewTurnCheck,
        where: c.id == ^id,
        preload: [:checked_by, :device, movements: [lot: :product]]
      )
    )
  end

  defp products_of(lines) do
    ids = for l <- lines, l.product_id, uniq: true, do: l.product_id

    if ids == [],
      do: %{},
      else:
        Repo.all(from(p in Product, where: p.id in ^ids, preload: [:ingredient, :manufacturer]))
        |> Map.new(&{&1.id, &1})
  end

  # The item a line draws from and its unit (D67 Need's items).
  defp item_unit(%{section: s} = l, _products) when s in ["hop_brew_day", "hop_dry"],
    do: {l.ingredient_id && {:hop, l.ingredient_id, l.form}, "lb"}

  defp item_unit(%{product_id: nil} = l, _products), do: {nil, l.unit}

  defp item_unit(l, products) do
    case products[l.product_id] do
      nil -> {nil, l.unit}
      p -> {{:product, p.id}, p.unit}
    end
  end

  defp salt_units([]), do: %{}

  defp salt_units(ids) do
    Repo.all(
      from(p in Product,
        where: p.ingredient_id in ^ids,
        order_by: p.id,
        select: {p.ingredient_id, p.unit}
      )
    )
    |> Enum.reverse()
    |> Map.new()
  end

  @doc "A line's name on the screen and in History."
  def line_name(%{salt_part: part, name: name}),
    do: "#{name} (#{part_word(part)})"

  def line_name(%{product: %Product{} = p}), do: Products.display_name(p) || p.name || "A line"

  def line_name(%{section: s, ingredient_name: name, form: form})
      when s in ["hop_brew_day", "hop_dry"],
      do: Enum.join(Enum.reject([name, form], &is_nil/1), " ")

  def line_name(%{ingredient_name: name}) when is_binary(name), do: name
  def line_name(_), do: "A line"

  defp part_word("mash"), do: "Mash"
  defp part_word("lauter"), do: "Lauter"
  defp part_word("kettle"), do: "Kettle"
  defp part_word(other), do: other

  defp check_line_name(check, batch, turn) do
    {_read, lines, salts} = turn_lines(batch, turn)

    found =
      if check.batch_recipe_line_id,
        do: Enum.find(lines, &(&1.batch_line_id == check.batch_recipe_line_id)),
        else:
          Enum.find(
            salts,
            &(&1.salt_id == check.batch_recipe_salt_id and &1.salt_part == check.salt_part)
          )

    if found, do: line_name(found), else: "A line"
  end

  defp lots_text(taken) do
    taken
    |> Enum.group_by(fn {lot, _, _} -> lot.id end)
    |> Enum.map(fn {_id, parts} ->
      {lot, _, _} = hd(parts)
      amount = Enum.reduce(parts, @zero, fn {_, _, a}, acc -> Decimal.add(acc, a) end)
      %{lot_id: lot.id, lot_number: lot_label(lot), amount: fmt(amount)}
    end)
  end

  @doc false
  def lot_label(%IngredientLot{lot_number: n}) when is_binary(n) and n != "", do: n
  def lot_label(%IngredientLot{id: id}), do: "##{id}"

  defp name_of(user_id), do: Repo.one(from(u in User, where: u.id == ^user_id, select: u.name))

  defp us_date(%Date{} = d), do: "#{d.month}/#{d.day}/#{d.year}"

  defp fmt(nil), do: nil
  defp fmt(%Decimal{} = d), do: d |> Decimal.normalize() |> Decimal.to_string(:normal)

  defp now, do: DateTime.utc_now(:second)

  defp invalid!(sentence), do: Repo.rollback({:invalid, %{base: [sentence]}})

  defp blank(v) when v in [nil, ""], do: nil
  defp blank(v), do: v

  defp stringify(attrs) when is_map(attrs), do: Map.new(attrs, fn {k, v} -> {to_string(k), v} end)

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
