defmodule RockcutApi.Production.Draw do
  @moduledoc """
  D69 Stop 1 (plan "Additions and stock"): **the lot draw**, taken out of
  `Production.BrewDay` (D66 §5.3, D72) so brew day and fermentation draw
  stock one way. No change to brew day's behavior.

  A **line** here is a map with `item` (`{:product, id}`, `{:hop,
  ingredient_id, form}` or `{:salt, ingredient_id}`), `unit`, and
  optionally `stock_unit` (a salt checked in oz draws its lots in lb).

  `draw!/4` takes `amount` of the line's item:

    * `lots` a list of `%{lot_id, amount}` (and `share` for a scaled
      correction): each from its lot, never spilled; a lot short of what was
      asked is refused with a sentence;
    * `{:start, lot_id}`: from that lot, the rest spilled on in use order;
    * anything else: from the lot `preferred.(item_lots)` names (nil: none),
      the rest spilled on in the one draw order (`Locations.draw_order/5`).

  What can't be drawn is **Source needed** (`short`); a draw never blocks
  the check (the record is always saved). Returns `{[{lot, location_id,
  amount}], short}`. Refusals roll back the caller's transaction with
  `{:invalid, %{base: [sentence]}}`.
  """
  import Ecto.Query

  alias RockcutApi.{Repo, Tasks}
  alias RockcutApi.Brewing.IngredientLot
  alias RockcutApi.Ingredients.{Catalog, Inventory, Locations, Movement, Product, Products}
  alias RockcutApi.Ingredients.UseOrder
  alias RockcutApi.Planning.NeedInput

  @zero Decimal.new(0)

  @doc "`{[{lot, location_id, amount}], short}` for `amount` of `line`'s item (see the moduledoc)."
  def draw!(line, amount, lots, preferred \\ fn _ -> nil end) do
    case stock_unit(line) do
      nil ->
        if Decimal.eq?(amount, 0),
          do: {[], @zero},
          else: do_draw!(line, amount, lots, preferred)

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

        {taken, short} = draw!(%{line | unit: stock}, to_stock.(amount), lots, preferred)
        {taken, NeedInput.convert(short, stock, line.unit) |> Decimal.round(4)}
    end
  end

  @doc "The unit a line's lots are drawn in when it isn't the line's own (a salt's); nil otherwise."
  def stock_unit(%{stock_unit: stock, unit: unit}) when is_binary(stock) and stock != unit,
    do: stock

  def stock_unit(_line), do: nil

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

  defp do_draw!(line, amount, lots, _preferred) when is_list(lots) and lots != [] do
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
  defp do_draw!(line, amount, {:start, lot_id}, _preferred) do
    item_lots = item_lots(line.item)

    unless Enum.any?(item_lots, &(&1.id == lot_id)),
      do: invalid!("That lot isn't one of this line's lots.")

    take(item_lots, amount, type_key(line), lot_id)
  end

  defp do_draw!(line, amount, _lots, preferred) do
    item_lots = item_lots(line.item)
    take(item_lots, amount, type_key(line), preferred.(item_lots))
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

  @doc """
  Take `amount` from `lots` in the one draw order (`preferred` lot first);
  `{[{lot, location_id, amount}], short}`. Reads only: nothing is written.
  """
  def take(lots, amount, type_key, preferred) do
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

  @doc "The location-readiness type key of `line`'s item (`hops`, a product's category key)."
  def type_key(%{item: {:hop, _, _}}), do: "hops"
  def type_key(%{item: {:product, pid}}), do: Catalog.product_type_key(pid)

  def type_key(%{item: {:salt, iid}}) do
    case Repo.one(
           from(p in Product,
             where: p.ingredient_id == ^iid,
             order_by: p.id,
             limit: 1,
             select: p.id
           )
         ) do
      nil -> nil
      pid -> Catalog.product_type_key(pid)
    end
  end

  def type_key(_line), do: nil

  @doc """
  Write `taken`'s `used` movements, each with `fields` (`occurred_on`,
  `note`, `batch_id`, `entered_by_id`, `entered_on_device_id` and the
  check's id: `brew_turn_check_id` or `fermentation_check_id`); then the
  lots' statuses.
  """
  def write_movements!(taken, fields) do
    for {lot, loc, amount} <- taken do
      %Movement{}
      |> Movement.changeset(
        Map.merge(fields, %{
          lot_id: lot.id,
          location_id: loc,
          kind: "used",
          quantity: Decimal.negate(amount)
        })
      )
      |> Repo.insert!()
    end

    Inventory.sync_status!(taken |> Enum.map(fn {lot, _, _} -> lot.id end) |> Enum.uniq())
    :ok
  end

  @doc "Delete `movements` (a check's) and put their lots' statuses right."
  def put_back!(movements) do
    ids = Enum.map(movements, & &1.id)
    Repo.delete_all(from(m in Movement, where: m.id in ^ids))
    Inventory.sync_status!(movements |> Enum.map(& &1.lot_id) |> Enum.uniq())
    :ok
  end

  @doc "\"Switched to lot H-14 for 0.6 lb\": every lot after the first, `%{lot_id, lot_number, amount}`."
  def switched([]), do: []
  def switched([_]), do: []

  def switched([{first, _, _} | _] = taken) do
    taken
    |> Enum.group_by(fn {lot, _, _} -> lot.id end)
    |> Enum.reject(fn {id, _} -> id == first.id end)
    |> Enum.map(fn {_id, parts} ->
      {lot, _, _} = hd(parts)
      amount = Enum.reduce(parts, @zero, fn {_, _, a}, acc -> Decimal.add(acc, a) end)
      %{lot_id: lot.id, lot_number: lot_label(lot), amount: amount}
    end)
  end

  @doc """
  D72 Stop 6c gap 25: a correction that gives no lots, of a check drawn from
  several lots, keeps the split, scaled to `amount`: each lot's share in
  proportion, rounded to the line's precision, the rest on the lot drawn
  most. `nil` for a check of one lot or none. The shares are drawn as given
  lots (`share: true`): a lot short of its share is refused, never spilled.
  `check` has `movements` (lots preloaded with products), `amount` and `unit`.
  """
  def scaled_split(%{movements: movements} = check, %Decimal{} = amount) do
    shares =
      movements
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

  @doc """
  D64's LotPitches rule: a count of the product after the check set the
  stock from what was there, so the check can't be put back (`verb`:
  "un-checked", "changed"). `movements` with lots and products preloaded.
  """
  def not_counted_since!([], _verb), do: :ok

  def not_counted_since!(movements, verb) do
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

  @doc "A lot's label: its lot number, else `#id`."
  def lot_label(%IngredientLot{lot_number: n}) when is_binary(n) and n != "", do: n
  def lot_label(%IngredientLot{id: id}), do: "##{id}"

  @doc "Today in Colorado (a movement's date when the caller has none)."
  def today, do: Tasks.today()

  @doc "A typed number (a Decimal, an integer, a float, or text), or a refusal naming `what` (D66's rule)."
  def number!(value, what) do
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

  defp us_date(%Date{} = d), do: "#{d.month}/#{d.day}/#{d.year}"
  defp fmt(%Decimal{} = d), do: d |> Decimal.normalize() |> Decimal.to_string(:normal)

  defp invalid!(sentence), do: Repo.rollback({:invalid, %{base: [sentence]}})

  defp stringify(attrs) when is_map(attrs),
    do: Map.new(attrs, fn {k, v} -> {to_string(k), v} end)
end
