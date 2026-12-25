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

  ## Readings (§5.4, decision 12, L2, L12, L18; Stop 3)

  `set_reading/4` and `clear_reading/4` keep one current value per reading
  key (`Recipes.BrewLog.reading_spec/1`), in a `BEGIN IMMEDIATE`
  transaction with the same holder, staff code and device rules as a check.
  A time row takes `now` or a Denver wall-clock time on the brew date (L2);
  every other row a number through `Brewing.Ranges` (gravity stored as SG,
  given as SG or °P), °F, bbl or pH. Staleness is per reading: a reading
  someone else set or changed since the screen read it is
  `{:error, {:stale_reading, reading}}`. The same `client_id` answers the
  first save. Each change keeps the old value in the History (L18).

  ## Notes and the pitch (Stop 4)

  `set_notes/4` saves the turn's notes like a reading (History keeps the old
  text). The yeast pitch is `Production.TurnPitches` (`pitch/4` here).

  ## Lines added on brew day (L8, LEAD 5; decision 18)

  `add_line/4` adds a brew-day line to one turn (a recipe-less turn's Add
  line, the sugar calculator's kettle sugar): a copy line marked "added on
  brew day" with `brew_turn_number`, checked off as any other.
  `remove_added_line/4` takes back one that isn't checked.

  ## Finishing (§5.8, L12)

  `finish_turn/4` with `preview: true` lists the unchecked brew-day lines
  and the empty OG and knockout volume readings; it never blocks. After a day's last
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
    BatchRecipeLine,
    BatchRecipeSalt,
    BrewTurnCheck,
    BrewTurnReading,
    BrewTurns,
    Step,
    StepType,
    TurnEvent,
    TurnSentences
  }

  alias RockcutApi.Recipes.{BrewLog, Calc, Version}
  alias RockcutApi.Scheduling.Recurrence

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
  # D72 Stop 2: grist is always the mash's, with or without a use (recipe grist lines carry none).
  def group(%{section: "grist"}), do: :mash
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
    # D66 Stop 5: the batch page reads every turn's checks at once (`checks_of/1`).
    RockcutApi.ReadMemo.fetch({:checks, turn_id}, fn -> read_checks(turn_id) end)
  end

  @doc "The checks of several turns at once (`%{turn_id => [check]}`), as `checks/1` reads them."
  def checks_of([]), do: %{}

  def checks_of(turn_ids) do
    found =
      Repo.all(
        from(c in BrewTurnCheck,
          where: c.brew_turn_id in ^turn_ids,
          order_by: c.id,
          preload: [:checked_by, :device, movements: [lot: :product]]
        )
      )
      |> Enum.group_by(& &1.brew_turn_id)

    Map.new(turn_ids, &{&1, Map.get(found, &1, [])})
  end

  defp read_checks(turn_id) do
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
  (`salt_part` mash, lauter or kettle): planned in oz, the recipe's unit
  (D72 Stop 6d gap 27, D66 §5.2 "Salts (oz)"), its check in oz too;
  `stock_unit` is the salt's product unit (lb), what its lots are drawn in.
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
    autos = auto_amounts(batch, turn.turn_number, read.lines)

    lines =
      read.lines
      |> Enum.reject(&(&1.section == "yeast"))
      |> Enum.map(fn l ->
        {item, unit} = item_unit(l, products)
        amount = if l.auto, do: Map.get(autos, l.id, l.amount), else: l.amount

        planned =
          if l.skipped,
            do: @zero,
            else: amount && NeedInput.convert(amount, l.unit || unit, unit)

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
        %{
          salt_id: s.id,
          salt_part: to_string(part),
          ingredient_id: s.ingredient_id,
          name: s.ingredient_name,
          item: {:salt, s.ingredient_id},
          # D72 Stop 6d gap 27: in oz, as the recipe and the Brew Log; drawn in the product's unit.
          unit: "oz",
          stock_unit: Map.get(salt_units, s.ingredient_id, "oz"),
          planned: oz,
          check: by_salt[{s.id, to_string(part)}],
          # D72 Stop 3: a salt added on this turn, and a kettle salt's planned timing.
          added_on_brew_day: Map.get(s, :brew_turn_number) != nil,
          kettle_timing: Map.get(s, :kettle_timing)
        }
      end

    {read, lines, salts}
  end

  # Local QA gap 12: the lot specs turn `turn`'s lines have now.
  defp finish_specs(batch, turn, opts) do
    case BatchCopy.view(batch, [turn: turn.turn_number] ++ opts) do
      {nil, _} ->
        %{}

      {view, _} ->
        view
        |> RockcutApi.Recipes.CalcInput.build()
        |> RockcutApi.Production.TurnCalc.finish_specs()
    end
  end

  @doc """
  D66 local QA gap 1: the calculated amount of each auto process aid on turn
  `n` (`%{line_id => Decimal}` in the line's unit), from `Recipes.Calc` on
  the turn's recipe (`BatchCopy.view/2` through `CalcInput`) without the
  lines added on brew day: the same calculation and input the Brew Log's
  additions and planned need use (`Calc`'s `auto_amount`). Empty when the
  turn has no auto line.
  """
  def auto_amounts(%Batch{} = batch, n, lines) do
    if Enum.any?(lines, &(&1.auto && not &1.skipped)) do
      RockcutApi.ReadMemo.fetch({:turn_autos, batch.id, n}, fn ->
        case BatchCopy.view(batch, turn: n) do
          {nil, _} ->
            %{}

          {view, _} ->
            added = for l <- lines, l.added_on_brew_day, into: MapSet.new(), do: l.id
            input = RockcutApi.Recipes.CalcInput.build(view)
            input = %{input | lines: Enum.reject(input.lines, &MapSet.member?(added, &1.id))}

            for cl <- Calc.calculate(input).lines, is_number(cl.auto_amount), into: %{} do
              {cl.id, Decimal.from_float(cl.auto_amount * 1.0) |> Decimal.round(4)}
            end
        end
      end)
    else
      %{}
    end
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
          clear_no_record!(batch, turn, actor)
          sync_tasks!(batch.id, renumbered)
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

            timing =
              salt_timing!(line, attrs["salt_timing"] || Map.get(line, :kettle_timing))

            checked_at = now()
            added_at = added_at!(attrs["added_at"], turn, checked_at)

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
                checked_at: checked_at,
                added_at: added_at,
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
              # D72 7101: the line (or salt part) the event is about.
              line_id: Map.get(line, :batch_line_id),
              salt_id: Map.get(line, :salt_id),
              salt_part: Map.get(line, :salt_part),
              line: line_name(line),
              amount: fmt(amount),
              unit: check.unit,
              lots: lots_text(taken, line),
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
    case stock_unit(line) do
      nil ->
        if Decimal.eq?(amount, 0),
          do: {[], @zero},
          else: do_draw!(batch, turn, line, amount, lots)

      # D72 Stop 6d gap 27: a salt checked in oz draws its lots in lb.
      stock ->
        to_stock = &NeedInput.convert(&1, line.unit, stock)

        lots =
          if is_list(lots),
            do:
              Enum.map(lots, fn spec ->
                spec = stringify(spec)
                Map.put(spec, "amount", to_string(to_stock.(number!(spec["amount"], "amount"))))
              end),
            else: lots

        {taken, short} = draw!(batch, turn, %{line | unit: stock}, to_stock.(amount), lots)
        {taken, NeedInput.convert(short, stock, line.unit) |> Decimal.round(4)}
    end
  end

  # The unit a line's lots are drawn in when it isn't the line's own (a salt's).
  defp stock_unit(%{stock_unit: stock, unit: unit}) when is_binary(stock) and stock != unit,
    do: stock

  defp stock_unit(_line), do: nil

  @doc """
  D72 Stop 6d gap 27: what movement `m` (its lot preloaded with its product)
  drew, in `unit` (the check's): a salt checked in oz drew lb.
  """
  def drawn(m, unit) do
    q = Decimal.negate(m.quantity)

    from =
      case Map.get(m, :lot) do
        %{product: %{unit: u}} -> u
        _ -> nil
      end

    (from && unit && NeedInput.convert(q, from, unit)) || q
  end

  defp do_draw!(_batch, _turn, line, amount, lots) when is_list(lots) and lots != [] do
    item_lots = item_lots(line.item)
    by_id = Map.new(item_lots, &{&1.id, &1})

    {taken, total} =
      Enum.reduce(lots, {[], @zero}, fn spec, {acc, total} ->
        spec = stringify(spec)

        lot_id =
          RockcutApi.Ids.parse(to_string(spec["lot_id"] || "")) || Repo.rollback(:not_found)

        lot =
          by_id[lot_id] ||
            if(spec["share"],
              do:
                invalid!(
                  "A lot this check drew from can't be drawn from now. Pick the lot to draw from."
                ),
              else: invalid!("That lot isn't one of this line's lots.")
            )

        want = number!(spec["amount"], "amount from lot #{lot_label(lot)}")

        {got, short} = take([lot], want, type_key(line), lot.id)

        cond do
          not Decimal.gt?(short, 0) ->
            :ok

          # D72 Stop 6c gap 25: a scaled share never spills onto a lot nobody chose.
          spec["share"] ->
            invalid!(
              "Lot #{lot_label(lot)} has #{fmt(Decimal.sub(want, short))} #{line.unit} on hand, " <>
                "less than its share of the new amount (#{fmt(want)} #{line.unit}). Pick the lot to draw from."
            )

          true ->
            invalid!(
              "Lot #{lot_label(lot)} has #{fmt(Decimal.sub(want, short))} #{line.unit} on hand."
            )
        end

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

        event!(
          turn,
          "unchecked",
          actor,
          old
          |> Map.put(:line, check_line_name(check, batch, turn))
          |> Map.merge(check_ref(check))
        )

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
        old = check_values(check)

        added_at =
          if blank(attrs["added_at"]),
            do: added_at!(attrs["added_at"], turn, now()),
            else: check.added_at || check.checked_at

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

        # D72 §5.1: without an amount, the amount stays (a change of Added at only).
        amount =
          if Enum.any?(~w(amount sacks loose), &blank(attrs[&1])),
            do: amount!(line, attrs),
            else: check.amount

        timing =
          if Map.has_key?(attrs, "salt_timing"),
            do: salt_timing!(line, attrs["salt_timing"]),
            else: check.salt_timing

        given_lots =
          case attrs["lots"] do
            l when is_list(l) and l != [] -> l
            _ -> nil
          end

        if is_nil(given_lots) and Decimal.eq?(amount, check.amount) and
             timing == check.salt_timing,
           do: correct_time!(check, turn, actor, line, old, added_at),
           else:
             correct_draw!(
               check,
               batch,
               turn,
               actor,
               line,
               old,
               amount,
               timing,
               given_lots,
               added_at
             )
      end,
      mode: :immediate
    )
  end

  # D72 §5.1: only Added at changes: the check's movements stay as they are.
  defp correct_time!(check, turn, actor, line, old, added_at) do
    check =
      check
      |> Ecto.Changeset.change(added_at: added_at, lock_version: check.lock_version + 1)
      |> Repo.update!()

    new = check_values(load_check(check.id))

    if TurnSentences.changed?(old, new),
      do:
        event!(
          turn,
          "corrected",
          actor,
          Map.merge(%{line: line_name(line), old: old, new: new}, check_ref(check))
        )

    %{check: load_check(check.id), switched: []}
  end

  defp correct_draw!(check, batch, turn, actor, line, old, amount, timing, lots, added_at) do
    not_counted_since!(check, "changed")
    lot_ids = Enum.map(check.movements, & &1.lot_id)
    # D72 Stop 6c gap 25: without lots given, a split check keeps its split, scaled.
    lots = lots || scaled_split(check, amount)
    Repo.delete_all(from(m in Movement, where: m.brew_turn_check_id == ^check.id))
    Inventory.sync_status!(Enum.uniq(lot_ids))

    # Without lots given, the correction starts from the lot the check drew first.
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
        # D72 Stop 6d gap 27: a salt checked in lb before is corrected in oz, as its line.
        unit: line.unit || check.unit,
        source_needed: short,
        salt_timing: timing,
        added_at: added_at,
        lock_version: check.lock_version + 1
      )
      |> Repo.update!()

    new = check_values(load_check(check.id))

    # D72 7097 (decision 27): a correction that changes nothing writes no line.
    if TurnSentences.changed?(old, new),
      do:
        event!(
          turn,
          "corrected",
          actor,
          Map.merge(%{line: line_name(line), old: old, new: new}, check_ref(check))
        )

    %{check: load_check(check.id), switched: switched(taken)}
  end

  @doc """
  D72 Stop 6c gap 25: a correction that gives no lots, of a check drawn from
  several lots, keeps the split, scaled to `amount`: each lot's share in
  proportion, rounded to the line's precision (`share_places/1`), the rest on
  the lot drawn most (the first of those drawn most). The part that was
  Source needed scales with it. `nil` for a check of one lot or none (it
  starts from that lot, as before). The shares are drawn as given lots
  (`share: true`): a lot short of its share is refused, never spilled.
  """
  def scaled_split(%BrewTurnCheck{} = check, %Decimal{} = amount) do
    shares =
      check.movements
      |> Enum.group_by(& &1.lot_id)
      |> Enum.map(fn {lot_id, ms} ->
        # D72 Stop 6d gap 27: in the check's unit (the shares are drawn as the line's).
        {lot_id, ms |> Enum.map(&drawn(&1, check.unit)) |> Enum.reduce(&Decimal.add/2),
         ms |> Enum.map(& &1.id) |> Enum.min()}
      end)
      |> Enum.filter(fn {_, q, _} -> Decimal.gt?(q, 0) end)
      |> Enum.sort_by(fn {_, _, first} -> first end)

    if length(shares) < 2 or Decimal.eq?(check.amount, 0),
      do: nil,
      else: scale_shares(shares, check, amount)
  end

  defp scale_shares(shares, check, amount) do
    places = share_places(check.unit)
    drawn = shares |> Enum.map(&elem(&1, 1)) |> Enum.reduce(&Decimal.add/2)
    factor = Decimal.div(amount, check.amount)
    target = drawn |> Decimal.mult(factor) |> Decimal.round(4)
    {most, _, _} = Enum.max_by(shares, &elem(&1, 1), &(Decimal.compare(&1, &2) != :lt))

    scaled = fn mode ->
      others =
        for {id, q, _} <- shares,
            id != most,
            do: {id, q |> Decimal.mult(factor) |> Decimal.round(places, mode)}

      rest =
        Decimal.sub(
          target,
          others |> Enum.map(&elem(&1, 1)) |> Enum.reduce(@zero, &Decimal.add/2)
        )

      {others, rest}
    end

    {others, rest} =
      case scaled.(:half_up) do
        {_, rest} = r -> if Decimal.lt?(rest, 0), do: scaled.(:floor), else: r
      end

    for {id, q} <-
          [{most, rest} | others]
          |> Enum.sort_by(fn {id, _} -> Enum.find_index(shares, &(elem(&1, 0) == id)) end),
        Decimal.gt?(q, 0),
        do: %{
          "lot_id" => id,
          "amount" => Decimal.to_string(Decimal.normalize(q), :normal),
          "share" => true
        }
  end

  # The line's precision for a lot's share: whole numbers for counted units, else 2 places
  # (the screen's `unitDecimals`).
  defp share_places(unit) when unit in ~w(each tablets bricks pitchables), do: 0
  defp share_places(_unit), do: 2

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

  # D72 7101: which line (or salt part) a check event is about.
  defp check_ref(%BrewTurnCheck{} = c),
    do: %{
      line_id: c.batch_recipe_line_id,
      salt_id: c.batch_recipe_salt_id,
      salt_part: c.salt_part
    }

  defp check_values(check) do
    %{
      amount: fmt(check.amount),
      unit: check.unit,
      # D72 Stop 6d gap 27: in the check's unit (a salt's oz, drawn in lb).
      lots:
        lots_text(
          Enum.map(
            check.movements,
            &{&1.lot, &1.location_id, &1 |> drawn(check.unit) |> Decimal.round(4)}
          )
        ),
      source_needed: fmt(check.source_needed),
      salt_timing: check.salt_timing,
      # D72 §5.1 (decision 27): "Changed Columbus added at: 09:50 → 09:55".
      added_at:
        (check.added_at || check.checked_at) && clock_text(check.added_at || check.checked_at)
    }
  end

  # D72 §5.1 (L4): when the line went in. Blank or "now": `default`; else
  # "HH:MM" (Denver, on the turn's brew date; the day after when that's before
  # the start, for a turn past midnight) or ISO 8601. Not in the future (2
  # minutes' grace), not before the turn's start, not more than 24 hours after.
  @added_grace 120
  @added_max_hours 24

  defp added_at!(value, _turn, default) when value in [nil, "", "now"], do: default

  defp added_at!(value, %BrewTurn{} = turn, _default) do
    at = time!(to_string(value), turn)
    start = turn.started_at

    at =
      if (start && DateTime.compare(at, start) == :lt) and
           Regex.match?(~r/\A\s*\d{1,2}:\d{2}\s*\z/, to_string(value)) and
           DateTime.compare(DateTime.add(at, 1, :day), DateTime.add(now(), @added_grace)) != :gt,
         do: DateTime.add(at, 1, :day),
         else: at

    cond do
      DateTime.compare(at, DateTime.add(now(), @added_grace)) == :gt ->
        invalid!("Added at can't be in the future. It's #{clock_text(now())} now.")

      start && DateTime.compare(at, start) == :lt ->
        invalid!("Added at can't be before the turn started (#{clock_text(start)}).")

      start && DateTime.compare(at, DateTime.add(start, @added_max_hours, :hour)) == :gt ->
        invalid!("Added at can't be more than 24 hours after the turn started.")

      true ->
        at
    end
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

        # Stop 3: the readings table is the one source.
        have = reading_keys(turn.id)

        missing =
          [
            "og" not in have && "OG",
            "knockout_volume" not in have && "Knockout volume"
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

          # Local QA gap 12: the lot specs the turn's lines have now, so an
          # unchecked line's targets don't follow later lot changes.
          specs = finish_specs(batch, turn, [])

          # D72 Stop 6d gap 29: the recipe's (the lines without the turn's own changes), for Recipe expected.
          recipe_specs = finish_specs(batch, turn, overrides: false)

          event!(turn, "finished", actor, %{
            unchecked: missing_lines,
            specs: specs,
            recipe_specs: recipe_specs
          })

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
        %Step{done_on: nil} = step ->
          %{step_id: step.id, name: RockcutApi.Production.Steps.name(step)}

        _ ->
          nil
      end
    end
  end

  @doc """
  D72 Stop 4 (§10, L15): the brew-day step of `turn`'s day for the turn
  screen: `%{id, name, checked, day_finished}` (`day_finished`: every turn of
  that day is finished); nil when the batch has no such step (a split's
  part, a batch with no Brew day step).
  """
  def brew_day_step(%Batch{split_parent_id: p}, _turn) when not is_nil(p), do: nil

  def brew_day_step(%Batch{} = batch, %BrewTurn{} = turn) do
    day = turn_day(batch, turn.turn_number)

    case Enum.at(brew_steps(batch.id), day - 1) do
      nil ->
        nil

      %Step{} = step ->
        of_day =
          batch.id
          |> BrewTurns.list()
          |> Enum.filter(&(turn_day(batch, &1.turn_number) == day))

        %{
          id: step.id,
          name: RockcutApi.Production.Steps.name(step),
          checked: not is_nil(step.done_on),
          day_finished: of_day != [] and Enum.all?(of_day, &(&1.status == "finished"))
        }
    end
  end

  @doc """
  D72 Stop 4 (§10, L15): the batch page's "Brew day not checked off · Check
  off": each Brew day step whose day's turns are all finished and which
  isn't checked, `[%{step_id, name}]` in order.
  """
  def unchecked_brew_days(%Batch{split_parent_id: p}) when not is_nil(p), do: []

  def unchecked_brew_days(%Batch{} = batch) do
    turns = BrewTurns.list(batch.id)

    batch.id
    |> brew_steps()
    |> Enum.with_index(1)
    |> Enum.flat_map(fn {step, day} ->
      of_day = Enum.filter(turns, &(turn_day(batch, &1.turn_number) == day))

      if is_nil(step.done_on) and of_day != [] and Enum.all?(of_day, &(&1.status == "finished")),
        do: [%{step_id: step.id, name: RockcutApi.Production.Steps.name(step)}],
        else: []
    end)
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
        order_by: s.id,
        preload: [:step_type, :phase]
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

        # D72 Stop 6a gap 13: refused with a sentence, never a bare "Forbidden".
        unless RockcutApi.Authz.can?(actor, :undo_start, {:brew_turn, turn}),
          do: Repo.rollback({:undo_start_not_yours, turn})

        label = "Turn #{turn.turn_number}"

        if turn.status == "not_started", do: invalid!("#{label} hasn't started.")

        # D72 Stop 6f gap 37: not once the turn's Brew day is checked off.
        if refused = undo_start_refused(batch, turn), do: invalid!(refused)

        if Repo.exists?(from(c in BrewTurnCheck, where: c.brew_turn_id == ^turn.id)),
          do:
            invalid!(
              "#{label} has lines checked off, so its start can't be undone. Un-check them first."
            )

        if readings?(turn),
          do: invalid!("#{label} has readings, so its start can't be undone. Clear them first.")

        # Stop 4: a pitch on this turn, any source (a Yeast source needed
        # one too), is something recorded.
        if RockcutApi.Production.TurnPitches.any?(turn.id),
          do:
            invalid!(
              "#{label} has a yeast pitch, so its start can't be undone. Remove the pitch first."
            )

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

        # Stop 5 (lead decision 3): the No brew record marks this start
        # cleared go back on, on a Brew day step that is still checked off.
        restored = restore_no_record!(turn, started)

        # "brewing" with no other turn started means nothing brewed it: Planned
        # again. The number goes back to what it was when this start gave it,
        # else (a No brew record approval's number, its Brew day un-checked
        # since) it's freed, as un-checking Brew day frees it.
        {_, renumbered} =
          Batches.with_renumbering(fn ->
            if others == [] and Repo.get!(Batch, batch.id).status == "brewing" do
              batch
              |> Ecto.Changeset.change(
                status: "planned",
                batch_number:
                  if(payload["numbered"] != false, do: payload["previous_number"], else: nil)
              )
              |> Repo.update!()
            end
          end)

        # Stop 3: lines added on this turn go with its start (none is checked).
        Repo.delete_all(
          from(l in BatchRecipeLine,
            where:
              l.batch_id == ^batch.id and l.brew_turn_number == ^turn.turn_number and
                l.added_on_brew_day == true
          )
        )

        copy = payload["copy_made"]

        if is_integer(copy) and
             not Enum.any?(others, &((&1.recipe_version_id || batch.recipe_version_id) == copy)),
           do: BatchCopy.drop_copies!(batch.id, [copy])

        undone = %{
          brew_date: turn.brew_date && Date.to_iso8601(turn.brew_date),
          marks_restored: restored
        }

        event!(turn, "start_undone", actor, undone)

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

        BatchHistory.add!(
          batch.id,
          ["#{label}: " <> TurnSentences.batch_text("start_undone", undone)],
          actor
        )

        sync_tasks!(batch.id, renumbered)
        Batches.bump_versions!([batch.id])
        {turn, renumbered}
      end,
      mode: :immediate
    )
  end

  # D72 Stop 6g gap 39: Start and Undo start give or free a batch number (and
  # renumber the planned batches' P-numbers) outside `Undo.track/4`, so the
  # Brewery board's linked tasks are made to match here, in the same
  # transaction: every unfinished step's, plus the done steps of this batch,
  # the batches renumbered and their split parts (a done pre-brew step's
  # title carries the label too).
  defp sync_tasks!(batch_id, renumbered) do
    ids = [batch_id | Enum.map(renumbered, & &1.batch_id)]

    touched =
      Repo.all(
        from(s in Step,
          join: b in Batch,
          on: b.id == s.batch_id,
          where: b.id in ^ids or b.split_parent_id in ^ids,
          select: s.id
        )
      )

    RockcutApi.Production.TaskLink.sync!(touched)
  end

  @doc """
  D72 Stop 6f gap 37: why turn `turn`'s start can't be undone because its
  day's Brew day step is checked off, as a sentence, else nil. A turn started
  after a No brew record check-off, whose start cleared that step's approval,
  is the exception: its Undo start puts the approval back (Stop 5, lead
  decision 3). The turn screen hides Undo start when it's not nil.
  """
  def undo_start_refused(%Batch{} = batch, %BrewTurn{id: id} = turn) when not is_nil(id) do
    with true <- turn.status != "not_started",
         %{checked: true, id: step_id, name: name} <- brew_day_step(batch, turn),
         false <- cleared_approval?(turn, step_id) do
      "#{name} is checked off, so turn #{turn.turn_number}'s start " <>
        "can't be undone. Mark #{name} not done on Brewery → Production first."
    else
      _ -> nil
    end
  end

  def undo_start_refused(_batch, _turn), do: nil

  # The No brew record approval on `step_id` that this turn's latest start cleared.
  defp cleared_approval?(%BrewTurn{} = turn, step_id) do
    after_id =
      case started_event(turn.id) do
        %{id: id} -> id
        _ -> 0
      end

    Repo.all(
      from(e in TurnEvent,
        # authz-boundary: data invariant
        where: e.brew_turn_id == ^turn.id and e.kind == "no_record_cleared" and e.id > ^after_id,
        select: e.payload
      )
    )
    |> Enum.any?(&(&1["step_id"] == step_id))
  end

  # The steps `started`'s start cleared (its `no_record_cleared` events, after
  # it), marked again where the step is still done. The count restored.
  defp restore_no_record!(%BrewTurn{} = turn, started) do
    after_id = (started && started.id) || 0

    Repo.all(
      from(e in TurnEvent,
        # authz-boundary: data invariant
        where: e.brew_turn_id == ^turn.id and e.kind == "no_record_cleared" and e.id > ^after_id
      )
    )
    |> Enum.count(fn e ->
      step = e.payload["step_id"] && Repo.get(Step, e.payload["step_id"])

      if step && step.done_on && not step.no_brew_record do
        {at, by_id} = approval(e.payload, step)

        step
        |> Ecto.Changeset.change(
          no_brew_record: true,
          no_brew_record_by_id: by_id,
          no_brew_record_at: at
        )
        |> Repo.update!()

        true
      else
        false
      end
    end)
  end

  # The approval as it was; a missing approver (deleted since) leaves none.
  defp approval(payload, step) do
    at =
      case payload["at"] && DateTime.from_iso8601(payload["at"]) do
        {:ok, at, _} -> at
        _ -> step.completed_at || now()
      end

    by_id = payload["by_id"]
    by_id = if by_id && Repo.get(User, by_id), do: by_id, else: nil
    {at, by_id}
  end

  # Stop 3: any reading in the readings table (the old dialog's columns are
  # no longer read here), or notes.
  defp readings?(%BrewTurn{} = t) do
    Repo.exists?(from(r in BrewTurnReading, where: r.brew_turn_id == ^t.id)) or
      (is_binary(t.notes) and String.trim(t.notes) != "")
  end

  defp reading_keys(turn_id),
    do: Repo.all(from(r in BrewTurnReading, where: r.brew_turn_id == ^turn_id, select: r.key))

  # A pitch: purchased yeast's `used` movement naming the batch (not a
  # brew-day check's), or a brink's `pitched` entry.
  # Yeast pitched into the batch outside the turn screen (D64's pitch from a
  # brink or a lot). A turn's own pitches count only for that turn (Stop 4,
  # `TurnPitches.any?/1`), so turn 2 can be undone with turn 1's pitch.
  defp pitched?(batch_id) do
    turn_entries =
      from(p in RockcutApi.Production.BrewTurnPitch,
        where: not is_nil(p.yeast_entry_id),
        select: p.yeast_entry_id
      )

    Repo.exists?(
      from(m in Movement,
        where:
          m.batch_id == ^batch_id and is_nil(m.brew_turn_check_id) and
            is_nil(m.brew_turn_pitch_id)
      )
    ) or
      Repo.exists?(
        from(e in RockcutApi.Yeast.Entry,
          # authz-boundary: data invariant
          where:
            e.batch_id == ^batch_id and e.kind in ["pitched"] and
              e.id not in subquery(turn_entries)
        )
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

  ## Readings (§5.4; Stop 3)

  @doc """
  Set reading `key` of turn `n` as `actor`. `attrs`: `key`; `value` (a
  number; a gravity with `unit` `"sg"` (default) or `"plato"`) or, for a
  time row, `at` (`"now"`, a Denver wall-clock `"HH:MM"` on the brew date,
  or an ISO 8601 time); `lock_version` (the reading's as the screen had it;
  blank when it had none); `client_id`. Blank `value` / `at` clears it.
  `{:ok, %{reading, repeat}}` (`reading` nil after a clear).
  """
  def set_reading(%Batch{} = batch, n, attrs, %User{} = actor) do
    attrs = stringify(attrs)
    key = to_string(attrs["key"] || "")

    blank? =
      case BrewLog.reading_spec(key) do
        {:ok, %{kind: :time}} -> blank(attrs["at"]) == nil
        _ -> blank(attrs["value"]) == nil
      end

    if blank?,
      do: clear_reading(batch, n, key, attrs, actor) |> then(&wrap_clear/1),
      else: write_reading(batch, n, key, attrs, actor)
  end

  defp wrap_clear({:ok, _}), do: {:ok, %{reading: nil, repeat: false}}
  defp wrap_clear(other), do: other

  defp write_reading(batch, n, key, attrs, actor) do
    Repo.transaction(
      fn ->
        {_batch, turn} = writable_turn!(batch, n)
        spec = reading_spec!(key)
        client_id = blank(attrs["client_id"])
        existing = Repo.get_by(BrewTurnReading, brew_turn_id: turn.id, key: key)

        if existing && client_id && existing.client_id == client_id do
          %{reading: existing, repeat: true}
        else
          reading_lock!(existing, attrs["lock_version"])
          {value, at} = reading_value!(spec, attrs, turn)
          old = existing && reading_text(existing)
          now = now()
          decimals = typed_decimals(spec, attrs)
          typed_unit = typed_unit(spec, attrs)

          reading =
            (existing || %BrewTurnReading{brew_turn_id: turn.id, key: key, lock_version: 0})
            |> Ecto.Changeset.change(
              value: value,
              at: at,
              unit: spec.unit,
              entered_by_id: actor.id,
              device_id: actor.on_device_id,
              entered_at: now,
              client_id: client_id,
              decimals: decimals,
              typed_unit: typed_unit,
              lock_version: ((existing && existing.lock_version) || 0) + 1
            )
            |> Repo.insert_or_update!()

          event!(turn, "reading", actor, %{
            key: key,
            old: old,
            old_decimals: existing && existing.decimals,
            old_typed_unit: existing && existing.typed_unit,
            new: reading_text(reading),
            decimals: decimals,
            typed_unit: typed_unit,
            unit: spec.unit
          })

          %{reading: reading, repeat: false}
        end
      end,
      mode: :immediate
    )
  end

  @doc """
  Clear reading `key` of turn `n` (`lock_version`: the reading's as the
  screen had it). The old value stays in the History. `{:ok, turn}`.
  """
  def clear_reading(%Batch{} = batch, n, key, attrs, %User{} = actor) do
    attrs = stringify(attrs)
    key = to_string(key)

    Repo.transaction(
      fn ->
        {_batch, turn} = writable_turn!(batch, n)
        spec = reading_spec!(key)

        case Repo.get_by(BrewTurnReading, brew_turn_id: turn.id, key: key) do
          nil ->
            # Cleared already (by someone else, or a repeat): nothing to do.
            turn

          reading ->
            # As a check's un-check: no lock_version given is not checked.
            unless blank(attrs["lock_version"]) == nil,
              do: reading_lock!(reading, attrs["lock_version"])

            Repo.delete!(reading)

            event!(turn, "reading_cleared", actor, %{
              key: key,
              old: reading_text(reading),
              old_decimals: reading.decimals,
              old_typed_unit: reading.typed_unit,
              unit: spec.unit
            })

            turn
        end
      end,
      mode: :immediate
    )
  end

  defp reading_spec!(key) do
    case BrewLog.reading_spec(key) do
      {:ok, spec} -> spec
      :error -> invalid!("That isn't a reading on this turn.")
    end
  end

  # A reading that's there must be the one the screen had; one the screen
  # had (a lock_version) must still be there.
  defp reading_lock!(nil, given) when given in [nil, ""], do: :ok
  defp reading_lock!(nil, _given), do: Repo.rollback({:stale_reading, nil})

  defp reading_lock!(%BrewTurnReading{} = r, given) do
    if to_int(given) == r.lock_version,
      do: :ok,
      else: Repo.rollback({:stale_reading, load_reading(r.id)})
  end

  @doc false
  def load_reading(id),
    do: Repo.one(from(r in BrewTurnReading, where: r.id == ^id, preload: [:entered_by, :device]))

  @gravity_min Decimal.new("0.950")
  @gravity_max Decimal.new("1.200")

  # {value, at} for the reading, or a sentence.
  @plato_min Decimal.new("-13.5")
  @plato_max Decimal.new("43.9")
  @plato_refusal "Enter °P from −13.5 to 43.9 with up to two decimals. For an SG like 1.059, switch to SG."
  @sg_refusal "Enter SG from 0.950 to 1.200. For °P like 14.5, switch to °P."

  # D72 7098 (L10): the digits typed after the point, kept for showing the
  # value as typed. Stop 6b gap 12: a gravity sent with `unit: "sg"` (the
  # screen's SG mode) keeps its digits too, and its unit (`typed_unit/2`); one
  # sent with no unit (an API caller, the 6-place value) keeps none, as before.
  defp typed_decimals(%{kind: :time}, _attrs), do: nil

  defp typed_decimals(%{kind: :gravity} = spec, attrs) do
    if typed_unit(spec, attrs),
      do: TurnSentences.decimals(attrs["value"]),
      else: nil
  end

  defp typed_decimals(_spec, attrs), do: TurnSentences.decimals(attrs["value"])

  defp typed_unit(%{kind: :gravity}, attrs) do
    case to_string(attrs["unit"] || "") do
      u when u in ["plato", "sg"] -> u
      _ -> nil
    end
  end

  defp typed_unit(_spec, _attrs), do: nil

  defp reading_value!(%{kind: :time}, attrs, turn), do: {nil, time!(attrs["at"], turn)}

  defp reading_value!(%{kind: kind}, attrs, _turn) do
    raw = number!(attrs["value"], "reading")

    # Matt (Stop 3): the unit is what the field's toggle says, never a guess.
    # A °P value is −13.5 to 43.9 (SG 0.950–1.200) with up to two decimals
    # as typed (Matt: 14.25 and 1.05 are °P; "1.050" has three), so
    # 1.059 sent as °P is refused, not read as SG.
    value =
      if kind == :gravity and to_string(attrs["unit"] || "sg") == "plato" do
        if Decimal.lt?(raw, @plato_min) or Decimal.gt?(raw, @plato_max) or
             raw.exp < -2,
           do: invalid!(@plato_refusal),
           else:
             raw |> Decimal.to_float() |> Calc.sg() |> Decimal.from_float() |> Decimal.round(6)
      else
        raw
      end

    {check_range!(kind, value), nil}
  end

  # `Brewing.Ranges`' limits: SG 0.950–1.200; temperatures, pH and volumes
  # in their plain ranges. D66 local QA gap 4: SG kept to 6 places, so a °P
  # typed to 2 decimals comes back the same (`Calc.plato/1` of it rounds to
  # what was typed); 4 places stored 14.22 and 14.23 °P alike.
  defp check_range!(:gravity, v) do
    if Decimal.lt?(v, @gravity_min) or Decimal.gt?(v, @gravity_max),
      do: invalid!(@sg_refusal),
      else: Decimal.round(v, 6)
  end

  defp check_range!(:temp, v), do: between!(v, 0, 250, "a temperature from 0 to 250 °F", 1)
  defp check_range!(:ph, v), do: between!(v, 0, 14, "a pH from 0 to 14", 2)
  defp check_range!(:volume, v), do: between!(v, 0, 100, "a volume from 0 to 100 bbl", 2)

  defp between!(v, min, max, words, places) do
    cond do
      Decimal.lt?(v, min) or Decimal.gt?(v, max) ->
        invalid!("Enter #{words}.")

      not Decimal.eq?(Decimal.round(v, places), v) ->
        invalid!("#{RockcutApi.Brewing.Ranges.places_message(places)}.")

      true ->
        v
    end
  end

  # L2: "now", a Denver wall-clock "HH:MM" on the turn's brew date, or an
  # ISO 8601 time (with its offset).
  defp time!("now", _turn), do: now()

  defp time!(value, turn) when is_binary(value) do
    value = String.trim(value)

    cond do
      Regex.match?(~r/\A\d{1,2}:\d{2}\z/, value) ->
        [h, m] = value |> String.split(":") |> Enum.map(&String.to_integer/1)

        with true <- h < 24 and m < 60,
             {:ok, time} <- Time.new(h, m, 0),
             {:ok, naive} <- NaiveDateTime.new(turn.brew_date || Tasks.today(), time) do
          case DateTime.from_naive(naive, Recurrence.zone()) do
            {:ok, dt} -> dt
            {:ambiguous, first, _} -> first
            {:gap, _, after_gap} -> after_gap
            _ -> invalid!("Enter the time as HH:MM.")
          end
          |> DateTime.shift_zone!("Etc/UTC")
          |> DateTime.truncate(:second)
        else
          _ -> invalid!("Enter the time as HH:MM.")
        end

      true ->
        case DateTime.from_iso8601(value) do
          {:ok, dt, _} -> dt |> DateTime.shift_zone!("Etc/UTC") |> DateTime.truncate(:second)
          _ -> invalid!("Enter the time as HH:MM.")
        end
    end
  end

  defp time!(_value, _turn), do: invalid!("Enter the time as HH:MM.")

  @doc "A reading as History shows it: \"14:32\" or the value (\"1.059\")."
  def reading_text(%BrewTurnReading{at: %DateTime{} = at}), do: clock_text(at)
  def reading_text(%BrewTurnReading{value: %Decimal{} = v}), do: fmt(v)
  def reading_text(_), do: nil

  defp clock_text(at),
    do: at |> DateTime.shift_zone!(Recurrence.zone()) |> Calendar.strftime("%H:%M")

  ## Notes (§5.2 item 12; Stop 4)

  @doc "D66 §7.1: a yeast pitch on turn `n` (`Production.TurnPitches.pitch/4`)."
  def pitch(%Batch{} = batch, n, attrs, %User{} = actor),
    do: RockcutApi.Production.TurnPitches.pitch(batch, n, attrs, actor)

  @doc """
  The turn's notes, saved like a reading: `notes` (blank clears them, at
  most 4,000 characters) and `previous` (the notes as the screen had them;
  someone else's change since is `{:error, {:stale_notes, turn}}`). The same
  text again is no change (a retried save answers once). The old text stays
  in the History. `{:ok, turn}`.
  """
  def set_notes(%Batch{} = batch, n, attrs, %User{} = actor) do
    attrs = stringify(attrs)

    Repo.transaction(
      fn ->
        {_batch, turn} = writable_turn!(batch, n)
        new = notes_text(attrs["notes"])
        old = notes_text(turn.notes)

        cond do
          new == old ->
            turn

          Map.has_key?(attrs, "previous") and notes_text(attrs["previous"]) != old ->
            Repo.rollback({:stale_notes, turn})

          true ->
            turn = turn |> Ecto.Changeset.change(notes: new) |> Repo.update!()
            event!(turn, "notes", actor, %{old: old, new: new})
            turn
        end
      end,
      mode: :immediate
    )
  end

  defp notes_text(v) when is_binary(v) do
    case String.trim(v) do
      "" ->
        nil

      t when byte_size(t) > 16_000 ->
        invalid!("Notes are at most 4,000 characters.")

      t ->
        if String.length(t) > 4_000, do: invalid!("Notes are at most 4,000 characters."), else: t
    end
  end

  defp notes_text(_), do: nil

  ## Lines added on brew day (L8, LEAD 5; decision 18)

  @added_sections ~w(grist sugar hop_brew_day process_aid spice)

  @doc """
  Add a brew-day line to turn `n` as `actor` (a recipe-less turn's Add line;
  the sugar calculator's kettle sugar; D72's "+ Add addition", also before
  Start): `section` (grist, sugar,
  hop_brew_day, process_aid, spice), `product_id` (or `ingredient_id` +
  `form` for a hop), `amount_text`, `use`, `minutes`. It's a copy line of
  the turn's set (none for a recipe-less batch) marked "added on brew day"
  that belongs to this turn only, ready to check off. `{:ok, line}`.
  """
  def add_line(%Batch{} = batch, n, attrs, %User{} = actor) do
    attrs = stringify(attrs)

    if attrs["section"] == "salt",
      do: add_salt(batch, n, attrs, actor),
      else: add_recipe_line(batch, n, attrs, actor)
  end

  # D72 Stop 3 (lead decision 4): "+ Add addition" → Salt. The brewer picks
  # the timing; D66's salt parts and kettle timings: `mash` (Mash), `lauter`
  # (Lauter), `kettle_fill` (a kettle salt in Lauter) or `flame_out` (a
  # kettle salt in Post Boil, L3). The salt is a row of the turn's copy set
  # (`batch_recipe_salts`) on this turn only; `amount_text` in oz, as the
  # recipe keeps salts.
  @salt_timings %{
    "mash" => {:mash_oz, nil},
    "lauter" => {:lauter_oz, nil},
    "kettle_fill" => {:kettle_oz, "kettle_fill"},
    "flame_out" => {:kettle_oz, "flame_out"}
  }

  defp add_salt(batch, n, attrs, actor) do
    Repo.transaction(
      fn ->
        {batch, turn} = changeable_turn!(batch, n)
        vid = BatchCopy.turn_version(batch, turn.turn_number)

        unless vid,
          do: invalid!("A turn with no recipe has no water salts. Add it as a process aid.")

        {field, timing} =
          Map.get(@salt_timings, to_string(attrs["timing"] || "")) ||
            invalid!("Pick when the salt goes in: mash, lauter, kettle fill or flame out.")

        iid = RockcutApi.Ids.parse(to_string(attrs["ingredient_id"] || ""))
        salt = iid && water_salt(iid)
        unless salt, do: invalid!("Pick a water salt.")

        # In oz, as the recipe keeps salts (the turn shows the salt's unit).
        amount =
          case Decimal.parse(String.trim(to_string(attrs["amount_text"] || ""))) do
            {d, ""} -> d
            _ -> invalid!("Enter the amount as a number.")
          end

        unless Decimal.gt?(amount, 0), do: invalid!("Enter an amount over 0.")
        oz = amount

        if Decimal.gt?(oz, RockcutApi.Recipes.Salt.max_oz()),
          do: invalid!(RockcutApi.Recipes.Salt.max_message())

        BatchCopy.ensure_copy!(batch, vid)

        row =
          Repo.insert!(
            struct(
              %BatchRecipeSalt{
                batch_id: batch.id,
                recipe_version_id: vid,
                ingredient_id: iid,
                brew_turn_number: turn.turn_number,
                kettle_timing: timing
              },
              [{field, Decimal.round(oz, 3)}]
            )
          )

        part = field |> to_string() |> String.replace_suffix("_oz", "")
        name = line_name(%{salt_part: part, name: salt.name})
        event!(turn, "line_added", actor, %{line: name, amount: fmt(amount), unit: "oz"})

        BatchHistory.add!(
          batch.id,
          ["Turn #{turn.turn_number}: added #{name} on brew day"],
          actor
        )

        Batches.bump_versions!([batch.id])
        row
      end,
      mode: :immediate
    )
  end

  defp water_salt(iid) do
    Repo.one(
      from(i in RockcutApi.Brewing.Ingredient,
        where: i.id == ^iid,
        preload: [category: :parent]
      )
    )
    |> case do
      %{category: category} = i -> if Catalog.water_salts?(category), do: i
      _ -> nil
    end
  end

  defp add_recipe_line(batch, n, attrs, actor) do
    Repo.transaction(
      fn ->
        {batch, turn} = changeable_turn!(batch, n)
        section = to_string(attrs["section"] || "")

        unless section in @added_sections,
          do: invalid!("Pick what to add: grain, a sugar, a hop, a process aid or a spice.")

        vid = BatchCopy.turn_version(batch, turn.turn_number)
        if vid, do: BatchCopy.ensure_copy!(batch, vid)

        version =
          if vid,
            do: Repo.get!(Version, vid),
            else: %Version{recipe: %RockcutApi.Recipes.Recipe{brand: nil}}

        attrs =
          attrs
          |> Map.take(~w(product_id ingredient_id form amount_text use minutes))
          |> Map.put("section", section)

        # A recipe-less turn has no rest minutes to default from.
        attrs =
          if is_nil(vid) and attrs["use"] in ["whirlpool", "hop_stand"] and
               blank(attrs["minutes"]) == nil,
             do: Map.put(attrs, "minutes", "0"),
             else: attrs

        position =
          (Repo.one(
             from(l in BatchRecipeLine,
               where: l.batch_id == ^batch.id and l.section == ^section,
               select: max(l.position)
             )
           ) || -1) + 1

        cs =
          RockcutApi.Recipes.copy_line_changeset(
            # A recipe-less turn's line names no version: the line checks run on
            # a stand-in (never saved; only the line's own fields are kept).
            %RockcutApi.Recipes.Line{version_id: vid || 0, position: position},
            attrs,
            version,
            :create
          )

        fields =
          if cs.valid?,
            do: Ecto.Changeset.apply_changes(cs),
            else: Repo.rollback({:invalid, changeset_errors(cs)})

        if is_nil(fields.amount), do: invalid!("Enter the amount.")

        line =
          %BatchRecipeLine{}
          |> Ecto.Changeset.change(
            fields
            |> Map.take(BatchRecipeLine.line_fields())
            |> Map.merge(%{
              batch_id: batch.id,
              recipe_version_id: vid,
              position: position,
              section: section,
              bittering: false,
              added_on_brew_day: true,
              brew_turn_number: turn.turn_number
            })
          )
          |> Repo.insert!()

        {_read, lines, _salts} = turn_lines(batch, turn)
        added = Enum.find(lines, &(&1.batch_line_id == line.id))

        if added && not brew_day?(added) do
          invalid!("That use comes after brew day (D69). Pick a brew-day use.")
        end

        name = (added && line_name(added)) || "A line"

        event!(turn, "line_added", actor, %{line: name, amount: fmt(line.amount), unit: line.unit})

        BatchHistory.add!(
          batch.id,
          ["Turn #{turn.turn_number}: added #{name} on brew day"],
          actor
        )

        Batches.bump_versions!([batch.id])
        line
      end,
      mode: :immediate
    )
  end

  @doc """
  D72 Stop 4 (Stop 3 lead decision 3): take back a water salt added on brew
  day to turn `n` by mistake (Add line → Salt), while it isn't checked off:
  its `batch_recipe_salts` row (this turn's only) goes, and the Turn log says
  "Removed Gypsum (0.5 oz, kettle fill)". A recipe's salt can't be removed
  this way (404). `{:ok, turn}`.
  """
  def remove_added_salt(%Batch{} = batch, n, salt_id, %User{} = actor) do
    Repo.transaction(
      fn ->
        {batch, turn} = changeable_turn!(batch, n)
        id = RockcutApi.Ids.parse(to_string(salt_id)) || Repo.rollback(:not_found)

        salt =
          Repo.one(
            from(s in BatchRecipeSalt,
              where:
                s.id == ^id and s.batch_id == ^batch.id and
                  s.brew_turn_number == ^turn.turn_number,
              preload: [:ingredient]
            )
          ) || Repo.rollback(:not_found)

        if Repo.exists?(from(c in BrewTurnCheck, where: c.batch_recipe_salt_id == ^salt.id)),
          do: invalid!("That salt is checked off. Un-check it first.")

        {part, oz} =
          Enum.find_value([mash: :mash_oz, lauter: :lauter_oz, kettle: :kettle_oz], fn {p, f} ->
            v = Map.get(salt, f)
            if v && Decimal.gt?(v, 0), do: {to_string(p), v}
          end) || {nil, nil}

        Repo.delete!(salt)

        event!(turn, "salt_removed", actor, %{
          line: salt.ingredient && salt.ingredient.name,
          amount: oz && fmt(oz),
          unit: "oz",
          timing: salt.kettle_timing || part
        })

        BatchHistory.add!(
          batch.id,
          [
            "Turn #{turn.turn_number}: removed #{(salt.ingredient && salt.ingredient.name) || "a salt"} added on brew day"
          ],
          actor
        )

        Batches.bump_versions!([batch.id])
        turn
      end,
      mode: :immediate
    )
  end

  @doc """
  Take back a line added on brew day to turn `n` (not checked off).
  `{:ok, turn}`.
  """
  def remove_added_line(%Batch{} = batch, n, line_id, %User{} = actor) do
    Repo.transaction(
      fn ->
        {batch, turn} = changeable_turn!(batch, n)
        id = RockcutApi.Ids.parse(to_string(line_id)) || Repo.rollback(:not_found)

        line =
          Repo.get_by(BatchRecipeLine,
            id: id,
            batch_id: batch.id,
            brew_turn_number: turn.turn_number,
            added_on_brew_day: true
          ) || Repo.rollback(:not_found)

        if Repo.exists?(from(c in BrewTurnCheck, where: c.batch_recipe_line_id == ^line.id)),
          do: invalid!("That line is checked off. Un-check it first.")

        {_read, lines, _salts} = turn_lines(batch, turn)
        name = (found = Enum.find(lines, &(&1.batch_line_id == line.id))) && line_name(found)
        Repo.delete!(line)
        event!(turn, "line_removed", actor, %{line: name || "A line"})
        Batches.bump_versions!([batch.id])
        turn
      end,
      mode: :immediate
    )
  end

  defp changeset_errors(cs) do
    Ecto.Changeset.traverse_errors(cs, fn {msg, opts} ->
      Enum.reduce(opts, msg, fn {k, v}, acc -> String.replace(acc, "%{#{k}}", to_string(v)) end)
    end)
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

        join? = attrs["join"] in [true, "true"]
        current_device = holder_device(turn)
        same_device? = (current_device && current_device.id) == actor.on_device_id

        cond do
          turn.holder_id == actor.id and (not join? or same_device?) ->
            turn

          # D72 Stop 3 (lead decision 2): a Join on a device writes an event,
          # so `holder_device/1` names it and the Turn log says who took over
          # where, also when the holder joins again on another device.
          join? ->
            from_name =
              turn.holder_id && turn.holder_id != actor.id && name_of(turn.holder_id)

            turn =
              turn
              |> Ecto.Changeset.change(holder_id: actor.id, lock_version: turn.lock_version + 1)
              |> Repo.update!()

            event!(turn, "joined", actor, %{
              from: from_name || nil,
              to: actor.name,
              device: actor.on_device_id && name_of(actor.on_device_id)
            })

            turn

          true ->
            hand_over_to!(turn, actor)
        end
      end,
      mode: :immediate
    )
  end

  defp hand_over_to!(turn, actor) do
    from_name = turn.holder_id && name_of(turn.holder_id)

    turn =
      turn
      |> Ecto.Changeset.change(holder_id: actor.id, lock_version: turn.lock_version + 1)
      |> Repo.update!()

    event!(turn, "handed_over", actor, %{from: from_name, to: actor.name})
    turn
  end

  @doc """
  D72 Stop 2 (decision 6): the device the turn's holder holds it on
  (`%{id, name}`), from the start or hand over that made them the holder;
  nil when a person holds it as themselves, or nobody does.
  """
  def holder_device(%BrewTurn{id: id, holder_id: holder})
      when is_integer(id) and is_integer(holder) do
    Repo.one(
      from(e in TurnEvent,
        join: d in User,
        on: d.id == e.device_id,
        where:
          e.brew_turn_id == ^id and e.kind in ["started", "handed_over", "joined"] and
            e.by_id == ^holder,
        order_by: [desc: e.id],
        limit: 1,
        select: %{id: d.id, name: d.name}
      )
    )
  end

  def holder_device(_turn), do: nil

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

  # D72 Stop 4 (decision 32): a turn brewed after all clears the batch's
  # "No brew record" marks (header, batch page, flags) in Start's
  # transaction; the approval stays in History and the batch Log ("No brew
  # record approved by Ana on 12/20/2026, later brewed turn 1"). The event's
  # payload keeps the step and the approval (`step_id`, `by_id`, `at`), so
  # Undo start can put the marks back (Stop 5, lead decision 3).
  defp clear_no_record!(%Batch{} = batch, %BrewTurn{} = turn, %User{} = actor) do
    steps = Repo.all(from(s in Step, where: s.batch_id == ^batch.id and s.no_brew_record == true))

    for step <- steps do
      payload = %{
        approved_by: step.no_brew_record_by_id && name_of(step.no_brew_record_by_id),
        approved_on: step.no_brew_record_at && us_date(local_date(step.no_brew_record_at)),
        turn: turn.turn_number,
        step: step.name,
        # Stop 5 (lead decision 3): what Undo start puts back.
        step_id: step.id,
        by_id: step.no_brew_record_by_id,
        at: step.no_brew_record_at && DateTime.to_iso8601(step.no_brew_record_at)
      }

      step
      |> Ecto.Changeset.change(
        no_brew_record: false,
        no_brew_record_by_id: nil,
        no_brew_record_at: nil
      )
      |> Repo.update!()

      event!(turn, "no_record_cleared", actor, payload)
      BatchHistory.add!(batch.id, [TurnSentences.text("no_record_cleared", payload)], actor)
    end
  end

  defp local_date(%DateTime{} = at),
    do: at |> DateTime.shift_zone!(Recurrence.zone()) |> DateTime.to_date()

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
  @doc false
  def writable_turn!(%Batch{} = batch, n) do
    batch = Repo.get(Batch, batch.id) || Repo.rollback(:not_found)
    open!(batch)
    turn = get_turn(batch, n) || Repo.rollback(:not_found)

    if turn.status == "not_started",
      do: invalid!("Start turn #{turn.turn_number} first.")

    {batch, turn}
  end

  # D72 Stop 2 (decision 12): lines change before Start too (Add line,
  # Remove), on a turn that has its row; the checks are writable_turn!'s
  # otherwise. A recipe-less turn 1 with no row yet still asks for Start.
  @doc false
  def changeable_turn!(%Batch{} = batch, n) do
    batch = Repo.get(Batch, batch.id) || Repo.rollback(:not_found)
    open!(batch)
    turn = get_turn(batch, n) || invalid!("Start turn #{n} first.")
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
        RockcutApi.ReadMemo.fetch({:turn_products, Enum.sort(ids)}, fn ->
          Repo.all(from(p in Product, where: p.id in ^ids, preload: [:ingredient, :manufacturer]))
          |> Map.new(&{&1.id, &1})
        end)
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
    RockcutApi.ReadMemo.fetch({:salt_units, Enum.sort(Enum.uniq(ids))}, fn ->
      read_salt_units(ids)
    end)
  end

  defp read_salt_units(ids) do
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

  @doc """
  D66 local QA gap 14: what Change… did to `line` (as the turn showed it),
  in words for the History: "2 → 3 lb", "now Cascade T90", "Whirlpool",
  "60 → 30 min", "skipped" or "back in", joined with commas.
  """
  def change_text(line, changes) do
    [
      skip_word(changes["skipped"]),
      product_word(line, changes),
      amount_word(line, changes["amount_text"]),
      use_word(line, changes["use"]),
      minutes_word(line, changes["minutes"])
    ]
    |> Enum.reject(&is_nil/1)
    |> case do
      [] -> nil
      words -> Enum.join(words, ", ")
    end
  end

  # The turn screen's words for a Use (`lineUseText` in brewDay.ts).
  @use_words %{
    "first_wort" => "First Wort",
    "boil" => "Boil",
    "kettle" => "Kettle",
    "flame_out" => "Flame out",
    "whirlpool" => "Whirlpool",
    "hop_stand" => "Hop stand",
    "mash" => "Mash",
    "fermenter" => "Fermenter"
  }

  defp skip_word(v) when v in [true, "true"], do: "skipped"
  defp skip_word(v) when v in [false, "false"], do: "back in"
  defp skip_word(_), do: nil

  defp product_word(line, %{"product_id" => pid}) when pid not in [nil, ""] do
    case RockcutApi.Ids.parse(to_string(pid)) do
      id when is_integer(id) and id != line.product_id ->
        p = Repo.get(Product, id) |> Repo.preload([:manufacturer, ingredient: :category])
        p && "now #{Products.display_name(p) || p.name}"

      _ ->
        nil
    end
  end

  defp product_word(line, %{"ingredient_id" => iid, "form" => form})
       when iid not in [nil, ""] do
    with id when is_integer(id) <- RockcutApi.Ids.parse(to_string(iid)),
         true <- id != line.ingredient_id or form != line.form,
         name when is_binary(name) <-
           Repo.one(from(i in RockcutApi.Brewing.Ingredient, where: i.id == ^id, select: i.name)) do
      "now #{Enum.join(Enum.reject([name, form], &is_nil/1), " ")}"
    else
      _ -> nil
    end
  end

  defp product_word(_line, _changes), do: nil

  defp amount_word(_line, nil), do: nil

  defp amount_word(line, text) do
    was = line.amount_text || (line.planned && fmt(line.planned))
    if to_string(text) != to_string(was), do: "#{was || "—"} → #{text} #{line.unit}"
  end

  defp use_word(line, use) when is_binary(use) and use != "" do
    if use != line.use, do: Map.get(@use_words, use, use)
  end

  defp use_word(_line, _use), do: nil

  defp minutes_word(line, m) when m not in [nil, ""] do
    if to_string(m) != to_string(line.minutes),
      do: "#{line.minutes || "—"} → #{m} min"
  end

  defp minutes_word(_line, _m), do: nil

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

  # D72 Stop 6d gap 27: `taken` is in the stock unit; the text in the line's (a salt's oz).
  defp lots_text(taken, line) do
    case stock_unit(line) do
      nil ->
        lots_text(taken)

      stock ->
        taken
        |> Enum.map(fn {lot, loc, a} ->
          {lot, loc, NeedInput.convert(a, stock, line.unit) |> Decimal.round(4)}
        end)
        |> lots_text()
    end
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
