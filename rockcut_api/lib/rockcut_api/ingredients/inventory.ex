defmodule RockcutApi.Ingredients.Inventory do
  @moduledoc """
  D60 §3.7–3.8: lots, their stock (the sum of their movements, in the
  product's unit; D62 §3.5) and the movements and counts that change it.

  Every write that reads stock first runs in one `BEGIN IMMEDIATE`
  transaction (as D32's series writes) and recomputes on-hand inside it, so
  two brewers can't take the same packs. Outgoing movements and total counts
  share `allocate/3`: oldest lots first by received date, then lot id (a hop's
  in its use order, D63 §4.3),
  skipping `expired` lots (Matt, 2026-11-17: a brewer can still pick an
  expired lot by hand, and a by-lot count includes it). A movement never
  takes a lot below 0. A lot's status follows its on-hand
  (`depleted` at 0, `available` above) unless it's `expired`; a lot with no
  movements at all (a lot of a category `Catalog` doesn't manage yet) keeps
  the status it was given.

  D60 lead decisions 2: the refusals a person can meet are whole sentences
  under `base`, with quantities in the person's packs/total setting
  (`Units.quantity_display/1`) and the product's unit; quantities are kept
  to 2 decimals and one under 0.01 is refused; no movement is dated after
  today (Colorado).

  D67 §8 (Stop 3): every movement names a location (`Locations`). Totals
  still sum all of a lot's movements; on hand per location is added to the
  reads. Draws (`allocate/4`) follow the one draw order
  (`Locations.draw_order/5`, D67 lead decisions 1 item 7, which replaced
  Stop 3's "most on hand first within a lot"): stock ready to use first,
  then the oldest lot (a hop's use order), then the smallest share. A count
  is of one location and changes only that location; Move writes a `moved`
  pair.
  """
  import Ecto.Query

  alias RockcutApi.{Repo, Tasks}
  alias RockcutApi.Brewing.{Ingredient, IngredientLot}

  alias RockcutApi.Ingredients.{
    Catalog,
    Features,
    Locations,
    Movement,
    Parties,
    Product,
    Products,
    SupplierOffer,
    Units,
    UseOrder,
    Valuation
  }

  @incoming ~w(opening received traded_in loaned_in)
  @outgoing ~w(used traded_out loaned_out)
  @with_partner ~w(traded_out traded_in loaned_out loaned_in)
  @initial ~w(opening received)

  @lot_preloads [
    :supplier,
    ingredient: :category,
    product: [:manufacturer, :ingredient],
    feature_values: :feature_type
  ]

  @movement_preloads [
    :partner,
    :location,
    :entered_by,
    purchase_order_line: :order,
    lot: [product: [:manufacturer, :ingredient]]
  ]

  ## On hand

  @doc "On hand for each of `lot_ids` (0 for a lot with no movements)."
  def on_hand_by_lot(lot_ids) do
    sums = exact_sums(lot_ids, :lot)
    Map.new(lot_ids, &{&1, Map.get(sums, &1, Decimal.new(0))})
  end

  # D74 Stop 4 (brief step 7): the movements' sum per lot (`:lot`) or per lot
  # and location (`:lot_location`), added up in the database and exactly the
  # `Decimal.add/2` sum of the rows as Ecto reads them, to the last digit and
  # exponent. SQLite keeps a `DECIMAL` as an INTEGER or a REAL (a float), and
  # Ecto reads a REAL with `Decimal.from_float/1`, so a plain `SUM` would be
  # float arithmetic. Instead each row is taken as a whole number of
  # millionths when the database can prove that is what Ecto would read: an
  # INTEGER (exponent 0), or a REAL that is the nearest float to `k / 10^d`
  # for its `d` of 1–6 decimal places (exponent `-d`), under 1e9 in size. A
  # group's sum is those whole numbers added (exact integers) at the smallest
  # exponent, as `Decimal.add/2` keeps it. A group with any other row (a
  # whole-number REAL, more decimals, TEXT) is read and added up row by row
  # as before.
  defmacrop places(q) do
    quote do
      fragment(
        """
        CASE
          WHEN typeof(?) = 'integer' AND abs(?) < 1000000000 THEN 0
          WHEN typeof(?) = 'real' AND abs(?) < 1000000000 AND round(?) <> ? THEN
            CASE
              WHEN round(? * 10) / 10.0 = ? THEN 1
              WHEN round(? * 100) / 100.0 = ? THEN 2
              WHEN round(? * 1000) / 1000.0 = ? THEN 3
              WHEN round(? * 10000) / 10000.0 = ? THEN 4
              WHEN round(? * 100000) / 100000.0 = ? THEN 5
              WHEN round(? * 1000000) / 1000000.0 = ? THEN 6
            END
        END
        """,
        unquote_splicing(List.duplicate(q, 18))
      )
    end
  end

  defmacrop millionths(q) do
    quote do
      fragment("CAST(round(? * 1000000) AS INTEGER)", unquote(q))
    end
  end

  @doc false
  def exact_sums([], _by), do: %{}

  def exact_sums(lot_ids, by) do
    grouped =
      case by do
        :lot ->
          from(m in Movement,
            where: m.lot_id in ^lot_ids,
            group_by: m.lot_id,
            select:
              {m.lot_id, sum(millionths(m.quantity)), max(places(m.quantity)), count(m.id),
               count(places(m.quantity))}
          )

        :lot_location ->
          from(m in Movement,
            where: m.lot_id in ^lot_ids,
            group_by: [m.lot_id, m.location_id],
            select:
              {{m.lot_id, m.location_id}, sum(millionths(m.quantity)), max(places(m.quantity)),
               count(m.id), count(places(m.quantity))}
          )
      end
      |> Repo.all()

    {exact, rest} =
      Enum.split_with(grouped, fn {_key, sum, places, n, proven} ->
        n == proven and rem(sum, Integer.pow(10, 6 - places)) == 0
      end)

    sums =
      Map.new(exact, fn {key, sum, places, _, _} ->
        coef = div(abs(sum), Integer.pow(10, 6 - places))
        {key, Decimal.new(if(sum < 0, do: -1, else: 1), coef, -places)}
      end)

    case rest do
      [] -> sums
      _ -> Map.merge(sums, row_sums(Enum.map(rest, &elem(&1, 0)), by))
    end
  end

  # The groups the database couldn't add up exactly: their rows, added up here.
  defp row_sums(keys, :lot) do
    from(m in Movement, where: m.lot_id in ^keys, select: {m.lot_id, m.quantity})
    |> Repo.all()
    |> sum_by()
  end

  defp row_sums(keys, :lot_location) do
    lots = keys |> Enum.map(&elem(&1, 0)) |> Enum.uniq()
    wanted = MapSet.new(keys)

    from(m in Movement, where: m.lot_id in ^lots, select: {{m.lot_id, m.location_id}, m.quantity})
    |> Repo.all()
    |> Enum.filter(fn {key, _} -> MapSet.member?(wanted, key) end)
    |> sum_by()
  end

  @doc "On hand for each of `product_ids` in its unit: the sum over their lots."
  def on_hand_by_product(product_ids) do
    Map.new(stock_by_product(product_ids), fn {id, {on_hand, _expired}} -> {id, on_hand} end)
  end

  @doc """
  `{on_hand, expired}` for each of `product_ids` (one query): the sum
  over all their lots, and the part of it in `expired` lots.
  """
  def stock_by_product(product_ids),
    do: product_ids |> stock_and_locations() |> elem(0)

  @doc "D67 §8.2: `%{product_id => %{location_id => on_hand}}` over all of each product's lots."
  def stock_by_product_location(product_ids),
    do: product_ids |> stock_and_locations() |> elem(1)

  @doc "Both of the above from one query: `{stock_by_product, stock_by_product_location}`."
  def stock_and_locations(product_ids) do
    rows =
      from(m in Movement,
        join: l in IngredientLot,
        on: l.id == m.lot_id,
        where: l.product_id in ^product_ids,
        select: {l.product_id, l.status, m.location_id, m.quantity}
      )
      |> Repo.all()

    on_hand = rows |> Enum.map(fn {id, _, _, q} -> {id, q} end) |> sum_by()

    expired =
      for({id, "expired", _, q} <- rows, do: {id, q})
      |> sum_by()

    zero = Decimal.new(0)

    by_location =
      Enum.reduce(rows, Map.new(product_ids, &{&1, %{}}), fn {pid, _, loc, q}, acc ->
        Map.update!(acc, pid, &Map.update(&1, loc, q, fn s -> Decimal.add(s, q) end))
      end)

    {Map.new(product_ids, fn id ->
       {id, {Map.get(on_hand, id, zero), Map.get(expired, id, zero)}}
     end), by_location}
  end

  @doc """
  On hand of an ingredient: the sum over all its lots, with the unit its
  products share (D62 §3.9). `{:ok, sum, unit}` (lb when it has no
  products), or `{:error, :mixed_units}` when its products are in more than
  one unit.
  """
  def on_hand_for_ingredient(ingredient_id) do
    units =
      from(p in Product, where: p.ingredient_id == ^ingredient_id, distinct: true, select: p.unit)
      |> Repo.all()

    case units do
      [_, _ | _] ->
        {:error, :mixed_units}

      units ->
        sum =
          from(m in Movement,
            join: l in IngredientLot,
            on: l.id == m.lot_id,
            where: l.ingredient_id == ^ingredient_id,
            select: m.quantity
          )
          |> Repo.all()
          |> Enum.reduce(Decimal.new(0), &Decimal.add/2)

        {:ok, sum, List.first(units, "lb")}
    end
  end

  @doc """
  Fill each lot's virtual `on_hand` and `delete_blocked` (why it can't be
  deleted, or nil; lead decisions 3, gap 15).
  """
  def put_on_hand(lots) when is_list(lots) do
    ids = Enum.map(lots, & &1.id)
    by_location = Locations.on_hand(ids)
    # D74 Stop 4: a lot's on hand is its locations' sums added up (the same
    # Decimal as `on_hand_by_lot/1`'s: exact, the smallest exponent), so the
    # movements are read once.
    on_hand =
      Map.new(by_location, fn {id, sums} ->
        case Map.values(sums) do
          [] -> {id, Decimal.new(0)}
          [first | rest] -> {id, Enum.reduce(rest, first, &Decimal.add(&2, &1))}
        end
      end)

    blocked = delete_blocked(ids)
    locations = Locations.list()

    Enum.map(
      lots,
      &%{
        &1
        | on_hand: Map.fetch!(on_hand, &1.id),
          delete_blocked: Map.fetch!(blocked, &1.id),
          on_hand_by_location: Locations.rows(Map.fetch!(by_location, &1.id), locations)
      }
    )
  end

  def put_on_hand(%IngredientLot{} = lot), do: hd(put_on_hand([lot]))

  defp sum_by(pairs) do
    Enum.reduce(pairs, %{}, fn {id, q}, acc ->
      Map.update(acc, id, q, &Decimal.add(&1, q))
    end)
  end

  ## Allocation

  @doc """
  Which lots and locations of `product_id` give `quantity` (a positive
  Decimal in its unit), in **the one draw order** (`Locations.draw_order/5`,
  D67 lead decisions 1 item 7; planned need uses the same):

    * `:oldest_first`: the lots that aren't expired; pieces (lot ×
      location) in a location ready to use for the product's type first,
      then the rest; within each, the oldest lot (received date, then lot
      id; a hop product's lots in use order, D63 §4.3); within a lot, the
      smallest share first (ties: the location listed first);
    * `{:prefer, lot_id}` (D66's brew day, a line's lot preference): that
      lot first while it has stock, then as `:oldest_first`;
    * a lot id: all from that lot (expired or not), which must be the
      product's, its pieces in the same order.

  With `location_id`, only that location. `{:ok, [{lot, location_id,
  quantity}]}`, or `{:error, :short, on_hand}` with what could be drawn.
  Reads stock as it is now: call it inside the write transaction.
  """
  def allocate(product_id, quantity, target, location_id \\ nil)

  def allocate(product_id, %Decimal{} = quantity, :oldest_first, location_id),
    do: allocate(product_id, quantity, {:prefer, nil}, location_id)

  def allocate(product_id, %Decimal{} = quantity, {:prefer, preferred}, location_id) do
    lots = product_id |> product_lots() |> Enum.reject(&(&1.status == "expired"))
    draw(product_id, lots, quantity, location_id, preferred)
  end

  def allocate(product_id, %Decimal{} = quantity, lot_id, location_id) do
    case Repo.get(IngredientLot, lot_id) do
      %IngredientLot{product_id: ^product_id} = lot ->
        draw(product_id, [lot], quantity, location_id, nil)

      _ ->
        {:error, :not_found}
    end
  end

  defp draw(product_id, lots, quantity, location_id, preferred) do
    by_location =
      lots
      |> Enum.map(& &1.id)
      |> Locations.on_hand()
      |> Map.new(fn {lot, at} -> {lot, only(at, location_id)} end)

    by_id = Map.new(lots, &{&1.id, &1})

    sources =
      for {lot_id, loc} <-
            Locations.draw_order(
              Enum.map(lots, & &1.id),
              by_location,
              available_for(product_id),
              Locations.positions(),
              preferred
            ),
          do:
            {Map.fetch!(by_id, lot_id), loc, by_location |> Map.fetch!(lot_id) |> Map.fetch!(loc)}

    total = Enum.reduce(sources, Decimal.new(0), fn {_, _, q}, acc -> Decimal.add(acc, q) end)

    if Decimal.gt?(quantity, total) do
      {:error, :short, total}
    else
      {taken, _left} =
        Enum.reduce_while(sources, {[], quantity}, fn {lot, loc, there}, {taken, left} ->
          take = Decimal.min(left, there)
          left = Decimal.sub(left, take)
          taken = if Decimal.gt?(take, 0), do: [{lot, loc, take} | taken], else: taken
          if Decimal.gt?(left, 0), do: {:cont, {taken, left}}, else: {:halt, {taken, left}}
        end)

      {:ok, Enum.reverse(taken)}
    end
  end

  # The locations ready to use for the product's type (Ready to use, §8.3).
  defp available_for(product_id),
    do: Locations.available_ids(Locations.readiness(), Catalog.product_type_key(product_id))

  defp only(by_location, nil), do: by_location
  defp only(by_location, location_id), do: Map.take(by_location, [location_id])

  # The order stock is taken in: received date, then lot id; a hop's lots in
  # use order (D63 §4.3). Its last lot isn't the newest: see `newest/1`.
  defp product_lots(product_id) do
    lots =
      from(l in IngredientLot,
        where: l.product_id == ^product_id,
        order_by: [asc: l.received_date, asc: l.id]
      )
      |> Repo.all()

    if Catalog.product_key(product_id) == "hops", do: UseOrder.sort(lots), else: lots
  end

  # The newest of `lots` by received date, then lot id (no date is the
  # oldest), whatever order they're in; nil when there are none.
  defp newest([]), do: nil
  defp newest(lots), do: Enum.max_by(lots, &{received_day(&1), &1.id})

  defp received_day(%{received_date: nil}), do: 0
  defp received_day(%{received_date: date}), do: Date.to_gregorian_days(date)

  @doc "D63 §4.3: a hop's lots in use order across makers, for one form (`UseOrder.use_order/2`)."
  defdelegate use_order(ingredient_id, form), to: UseOrder

  ## Movements

  @doc """
  Movements newest first (date, then id), for `product_id` (all its lots)
  or `lot_id`. Neither: `{:error, ...}`.
  """
  def list_movements(params) do
    base =
      from(m in Movement,
        join: l in IngredientLot,
        on: l.id == m.lot_id,
        order_by: [desc: m.occurred_on, desc: m.id],
        preload: ^@movement_preloads
      )

    case {blank(params["product_id"]), blank(params["lot_id"])} do
      {nil, nil} ->
        {:error, {:invalid, %{base: ["Give a product_id or a lot_id"]}}}

      {product_id, nil} ->
        {:ok, Repo.all(where(base, [_m, l], l.product_id == ^product_id))}

      {_, lot_id} ->
        {:ok, Repo.all(where(base, [m], m.lot_id == ^lot_id))}
    end
  end

  @doc """
  Record a movement (spec §3.7): `kind`, `quantity` (> 0, in the product's
  unit; the sign comes
  from the kind), `occurred_on`, `note`, `party_id` (a partner brewery, for
  trades and loans only), and `lot_id`, or `product_id` with
  `allocation: "oldest_first"` (outgoing kinds). Counts go through
  `count/3`. `{:ok, movements}`, one per lot touched.
  """
  def create_movement(attrs, user), do: create_movement(attrs, user, %{})

  # `extra` goes on every movement written (D64: a pitch's `batch_id`).
  defp create_movement(attrs, user, extra) do
    kind = attrs["kind"]

    with :ok <- movement_kind(kind),
         {:ok, quantity} <- positive(attrs["quantity"], attrs_unit(attrs)),
         {:ok, date} <- movement_date(attrs["occurred_on"]),
         :ok <- partner(kind, attrs["party_id"]),
         {:ok, location_id} <- Locations.given(attrs["location_id"]),
         {:ok, target} <- movement_target(kind, attrs),
         :ok <- Products.check_whole(target_product(target), quantity) do
      sign = if kind in @outgoing, do: Decimal.negate(quantity), else: quantity

      write(fn ->
        allocation =
          case target do
            {:lot, lot} when kind in @incoming ->
              {:ok, [{lot, location_id || incoming_location(lot), quantity}]}

            {:lot, lot} ->
              allocate(lot.product_id, quantity, lot.id, location_id)

            {:product, product_id} ->
              allocate(product_id, quantity, :oldest_first, location_id)
          end

        case allocation do
          {:ok, parts} ->
            base = %{
              kind: kind,
              occurred_on: date,
              note: attrs["note"],
              partner_party_id: blank(attrs["party_id"]),
              entered_by_id: user.id
            }

            insert_movements!(parts, Map.merge(base, extra), Decimal.negative?(sign))

          {:error, :short, on_hand} ->
            Repo.rollback(
              short(
                on_hand,
                target,
                {Units.quantity_display(user), target_unit(target)},
                location_id
              )
            )
        end
      end)
    end
  end

  # D67 §8.2: stock coming onto a lot by hand goes where most of the lot is;
  # a lot with none, its category's default (L11).
  defp incoming_location(lot) do
    case Locations.most_first(Locations.on_hand([lot.id])[lot.id], Locations.positions()) do
      [id | _] -> id
      [] -> Locations.default_id_for_lot(lot)
    end
  end

  @doc """
  D64 §4.6, §6.4: pitch purchased yeast into a batch. `occurred_on` (not
  after today), `batch_id` (an existing batch), `quantity` (whole bricks or
  pitchables, at least 1), `lot_id` (optional: Oldest first without one)
  and `note`. Writes `used` movements that name the batch, in one `BEGIN
  IMMEDIATE` transaction as every movement (`create_movement/2`). Only a
  yeast product is pitched (422 otherwise). `{:ok, movements}`.
  """
  def pitch(%Product{} = product, attrs, user), do: pitch(product, attrs, user, %{})

  @doc """
  `pitch/3` with `extra` on every movement written (D66 Stop 4: the turn's
  pitch, `brew_turn_pitch_id`, and the device, `entered_on_device_id`).
  """
  def pitch(%Product{} = product, attrs, user, extra) when is_map(extra) do
    with :ok <- yeast_product(product),
         {:ok, batch_id} <- pitch_batch(attrs["batch_id"]) do
      attrs
      |> Map.take(["quantity", "occurred_on", "note", "location_id"])
      |> Map.merge(%{"kind" => "used", "product_id" => product.id})
      |> then(fn a ->
        case blank(attrs["lot_id"]) do
          nil -> Map.put(a, "allocation", "oldest_first")
          lot_id -> Map.put(a, "lot_id", lot_id)
        end
      end)
      |> create_movement(user, Map.put(extra, :batch_id, batch_id))
    end
  end

  @doc """
  D67 §8.2: Move stock of a lot from one location to another:
  `from_location_id`, `to_location_id` (active, not the same), `quantity`
  (> 0, in the product's unit), `occurred_on` (not after today) and `note`.
  Writes a `moved` pair (out of `from`, into `to`, the same date and note) in
  one `BEGIN IMMEDIATE` transaction; more than the lot has in `from` is
  refused with a sentence. The lot's total doesn't change. `{:ok, movements}`.
  """
  def move(%IngredientLot{} = lot, attrs, user) do
    unit = lot_unit(lot.id)

    with {:ok, quantity} <- positive(attrs["quantity"], unit),
         {:ok, date} <- movement_date(attrs["occurred_on"]),
         {:ok, from} <- move_end(attrs["from_location_id"], "Pick where it's moving from"),
         {:ok, to} <- move_end(attrs["to_location_id"], "Pick where it's moving to"),
         :ok <- if(from == to, do: refuse("Pick two different locations"), else: :ok),
         {:ok, to} <- Locations.given(to),
         {:ok, product_unit} <- {:ok, target_unit({:lot, lot})} do
      write(fn ->
        there = Locations.on_hand_at(lot.id, from)

        if Decimal.gt?(quantity, there) do
          Repo.rollback(
            refusal(
              "That's more than lot #{lot.lot_number || "##{lot.id}"} has in " <>
                "#{Locations.get!(from).name} " <>
                "(#{qty(there, {lot.pack_name, lot.pack_size}, {Units.quantity_display(user), product_unit})})"
            )
          )
        end

        base = %{
          kind: "moved",
          occurred_on: date,
          note: blank(attrs["note"]),
          entered_by_id: user.id
        }

        insert_movements!([{lot, from, quantity}], base, true) ++
          insert_movements!([{lot, to, quantity}], base, false)
      end)
    end
  end

  # A location id given for a Move (from may be inactive: it holds nothing).
  defp move_end(value, missing) do
    case blank(value) && RockcutApi.Ids.parse(to_string(value)) do
      nil ->
        refuse(missing)

      id when is_integer(id) ->
        if Repo.exists?(from(l in RockcutApi.Ingredients.StockLocation, where: l.id == ^id)),
          do: {:ok, id},
          else: {:error, {:invalid, %{location_id: ["does not exist"]}}}

      _ ->
        {:error, {:invalid, %{location_id: ["does not exist"]}}}
    end
  end

  defp yeast_product(%Product{ingredient_id: ingredient_id}) do
    if Catalog.ingredient_key(ingredient_id) == "yeast",
      do: :ok,
      else: refuse("Only yeast is pitched into a batch; record a movement instead")
  end

  defp pitch_batch(id) do
    case blank(id) do
      nil ->
        {:error, {:invalid, %{batch_id: ["Pick the batch"]}}}

      id ->
        case RockcutApi.Ids.parse(id) do
          id when is_integer(id) ->
            if Repo.exists?(from(b in RockcutApi.Brewing.Batch, where: b.id == ^id)),
              do: {:ok, id},
              else: {:error, {:invalid, %{batch_id: ["does not exist"]}}}

          _ ->
            {:error, {:invalid, %{batch_id: ["does not exist"]}}}
        end
    end
  end

  @doc """
  A count of a product (spec §3.8) on `counted_on`, in its unit. `mode:
  "total"` with `counted`: a shortfall comes off the oldest lots first (a
  hop's in use order), an overage goes onto the newest lot by received date. Expired lots count towards the total
  but a shortfall can't come off them (a 422 when the non-expired stock is
  too small), and an overage goes onto the newest non-expired lot (a 422
  when every lot is expired: count by lot instead). `mode: "by_lot"` with
  `lots: [%{lot_id, counted}]`: one adjustment per lot whose number
  differs. A count that matches on-hand writes a 0 count movement
  ("Counted, no change", Matt 2026-11-18): on the newest lot that isn't
  expired for a total, on each lot counted by lot. `{:ok, adjustments}`.
  """
  def count(%Product{} = product, attrs, user) do
    # The unit as the refusals name it ("tablets" on a Tablet `each`, D65).
    unit = Products.unit_label(product)

    with {:ok, date} <- movement_date(attrs["counted_on"]),
         {:ok, plan} <- count_plan(attrs, unit),
         :ok <- whole_plan(product, plan),
         {:ok, given} <- Locations.given(attrs["location_id"]) do
      base = %{kind: "count", occurred_on: date, note: attrs["note"], entered_by_id: user.id}

      write(fn ->
        location_id = given || count_location(product.id)

        product.id
        |> count_parts(plan, {Units.quantity_display(user), unit}, location_id)
        |> Enum.flat_map(fn {parts, negative?} -> insert_movements!(parts, base, negative?) end)
      end)
    end
  end

  # D67 (lead, Stop 3 reading 2): a count names its location; without one,
  # the one location holding the product's stock (none: its category's
  # default); stock in two or more is refused.
  defp count_location(product_id) do
    held =
      product_id
      |> stock_by_product_location_list()
      |> Enum.filter(fn {_, q} -> not Decimal.eq?(q, 0) end)

    case held do
      [] -> Locations.default_id_for_product(product_id)
      [{id, _}] -> id
      _ -> Repo.rollback(refusal("Pick the location you counted"))
    end
  end

  defp stock_by_product_location_list(product_id),
    do: Map.to_list(Map.fetch!(stock_by_product_location([product_id]), product_id))

  # Each lot's on hand at one location.
  defp at_location(lots, location_id) do
    by_location = Locations.on_hand(Enum.map(lots, & &1.id))
    zero = Decimal.new(0)
    Map.new(lots, &{&1.id, Map.get(Map.fetch!(by_location, &1.id), location_id, zero)})
  end

  # D65 §4.3: an `each` count is whole, in total and on every lot.
  defp whole_plan(product, {:total, counted}), do: Products.check_whole(product, counted)

  defp whole_plan(product, {:by_lot, entries}) do
    Enum.find_value(entries, :ok, fn {_id, counted} ->
      case Products.check_whole(product, counted) do
        :ok -> nil
        error -> error
      end
    end)
  end

  defp count_plan(%{"mode" => "total"} = attrs, unit) do
    with {:ok, counted} <- non_negative(attrs["counted"], unit),
         do: {:ok, {:total, counted}}
  end

  defp count_plan(%{"mode" => "by_lot", "lots" => lots}, unit)
       when is_list(lots) and lots != [] do
    parsed =
      Enum.map(lots, fn
        %{"lot_id" => id} = entry when is_integer(id) or is_binary(id) ->
          with {:ok, counted} <- non_negative(entry["counted"], unit),
               do: {:ok, {RockcutApi.Ids.parse(id), counted}}

        _ ->
          {:error, {:invalid, %{lots: ["each needs a lot_id and counted"]}}}
      end)

    case Enum.find(parsed, &match?({:error, _}, &1)) do
      nil ->
        entries = Enum.map(parsed, fn {:ok, e} -> e end)
        ids = Enum.map(entries, &elem(&1, 0))

        if length(Enum.uniq(ids)) == length(ids),
          do: {:ok, {:by_lot, entries}},
          else: {:error, {:invalid, %{lots: ["a lot is listed twice"]}}}

      error ->
        error
    end
  end

  defp count_plan(%{"mode" => "by_lot"}, _unit),
    do: {:error, {:invalid, %{lots: ["list each lot with its counted"]}}}

  defp count_plan(_, _unit), do: {:error, {:invalid, %{mode: ["must be total or by_lot"]}}}

  # [{[{lot, quantity}], negative?}] inside the write transaction. `mode` is
  # {quantity display, unit}.
  defp count_parts(product_id, {:total, counted}, mode, location_id) do
    lots = product_lots(product_id)
    on_hand = at_location(lots, location_id)
    total = Enum.reduce(Map.values(on_hand), Decimal.new(0), &Decimal.add/2)
    diff = Decimal.sub(counted, total)
    newest = lots |> Enum.reject(&(&1.status == "expired")) |> newest()

    cond do
      lots == [] ->
        Repo.rollback(refusal("This product has no lots; add a lot first"))

      Decimal.eq?(diff, 0) ->
        [{[{newest || newest(lots), location_id, Decimal.new(0)}], false}]

      Decimal.negative?(diff) ->
        case allocate(product_id, Decimal.negate(diff), :oldest_first, location_id) do
          {:ok, parts} ->
            [{parts, true}]

          {:error, :short, usable} ->
            pack = shared_pack(lots, on_hand)

            Repo.rollback(
              refusal(
                "The count is #{qty(Decimal.negate(diff), pack, mode)} under on-hand, more than " <>
                  "the #{qty(usable, pack, mode)} in lots that aren't expired; count by lot instead"
              )
            )
        end

      is_nil(newest) ->
        Repo.rollback(refusal("Every lot is expired; count by lot instead"))

      true ->
        [{[{newest, location_id, diff}], false}]
    end
  end

  defp count_parts(product_id, {:by_lot, entries}, _mode, location_id) do
    lots = Map.new(product_lots(product_id), &{&1.id, &1})

    unless Enum.all?(entries, fn {id, _} -> Map.has_key?(lots, id) end) do
      Repo.rollback({:invalid, %{lots: ["a lot isn't this product's"]}})
    end

    on_hand = at_location(Map.values(lots), location_id)

    changed =
      for {id, counted} <- entries,
          diff = Decimal.sub(counted, Map.fetch!(on_hand, id)),
          not Decimal.eq?(diff, 0) do
        {[{Map.fetch!(lots, id), location_id, Decimal.abs(diff)}], Decimal.negative?(diff)}
      end

    # Nothing differs: the check still leaves a trace on each lot counted.
    if changed == [],
      do: [
        {Enum.map(entries, fn {id, _} -> {Map.fetch!(lots, id), location_id, Decimal.new(0)} end),
         false}
      ],
      else: changed
  end

  defp insert_movements!(parts, base, negative?) do
    movements =
      for {lot, location_id, amount} <- parts do
        quantity = if negative?, do: Decimal.negate(amount), else: amount

        %Movement{}
        |> Movement.changeset(
          Map.merge(base, %{lot_id: lot.id, location_id: location_id, quantity: quantity})
        )
        |> Repo.insert!()
      end

    sync_status!(Enum.map(parts, fn {lot, _, _} -> lot.id end))
    Repo.preload(movements, @movement_preloads)
  end

  @doc """
  Set each lot's status from its on-hand: `depleted` at 0, `available`
  above, an `expired` lot left alone.
  """
  def sync_status!(lot_ids) do
    for {id, on_hand} <- on_hand_by_lot(lot_ids) do
      status = if Decimal.gt?(on_hand, 0), do: "available", else: "depleted"

      from(l in IngredientLot, where: l.id == ^id and l.status != "expired")
      |> Repo.update_all(set: [status: status])
    end

    :ok
  end

  defp movement_kind(kind) when kind in @incoming or kind in @outgoing, do: :ok

  defp movement_kind("moved"),
    do: {:error, {:invalid, %{kind: ["Moves are recorded with Move"]}}}

  defp movement_kind("count"),
    do: {:error, {:invalid, %{kind: ["Counts are recorded with Count"]}}}

  defp movement_kind(_),
    do:
      {:error, {:invalid, %{kind: ["must be one of #{Enum.join(@incoming ++ @outgoing, ", ")}"]}}}

  # A trade or loan names a partner brewery; nothing else names one.
  defp partner(kind, party_id) when kind in @with_partner do
    case blank(party_id) do
      nil ->
        refuse("Pick the partner brewery for a trade or loan")

      id ->
        if Parties.has_role?(id, "partner_brewery"),
          do: :ok,
          else: refuse("The partner must be a partner brewery")
    end
  end

  defp partner(_kind, party_id) do
    if blank(party_id),
      do: refuse("Only a trade or a loan names a partner brewery"),
      else: :ok
  end

  # {:lot, lot} or {:product, id}. Incoming kinds go onto a lot.
  defp movement_target(kind, attrs) do
    case {blank(attrs["lot_id"]), blank(attrs["product_id"])} do
      {nil, nil} ->
        refuse("Pick a lot, or Oldest first")

      {nil, product_id} when kind in @outgoing ->
        cond do
          attrs["allocation"] != "oldest_first" ->
            {:error, {:invalid, %{allocation: ["must be oldest_first, or pick a lot"]}}}

          not Repo.exists?(from(p in Product, where: p.id == ^product_id)) ->
            {:error, {:invalid, %{product_id: ["does not exist"]}}}

          true ->
            {:ok, {:product, RockcutApi.Ids.parse(product_id)}}
        end

      {nil, _product_id} ->
        refuse("Pick the lot this goes into")

      {lot_id, product_id} ->
        case Repo.get(IngredientLot, lot_id) do
          nil ->
            refuse("That lot doesn't exist")

          %IngredientLot{product_id: nil} ->
            refuse("That lot isn't a lot of a product")

          lot ->
            if product_id && RockcutApi.Ids.parse(product_id) != lot.product_id,
              do: refuse("That lot isn't this product's"),
              else: {:ok, {:lot, lot}}
        end
    end
  end

  defp short(on_hand, target, mode, nil), do: short(on_hand, target, mode)

  defp short(on_hand, {:lot, lot}, mode, location_id),
    do:
      refusal(
        "That's more than lot #{lot.lot_number || "##{lot.id}"} has in " <>
          "#{Locations.get!(location_id).name} " <>
          "(#{qty(on_hand, {lot.pack_name, lot.pack_size}, mode)})"
      )

  defp short(on_hand, {:product, product_id}, mode, location_id) do
    lots = product_lots(product_id)
    pack = shared_pack(lots, on_hand_by_lot(Enum.map(lots, & &1.id)))

    refusal(
      "That's more than the #{qty(on_hand, pack, mode)} on hand in " <>
        "#{Locations.get!(location_id).name} in lots that aren't expired"
    )
  end

  defp short(on_hand, {:lot, lot}, mode),
    do:
      refusal(
        "That's more than lot #{lot.lot_number || "##{lot.id}"} has on hand " <>
          "(#{qty(on_hand, {lot.pack_name, lot.pack_size}, mode)})"
      )

  defp short(on_hand, {:product, product_id}, mode) do
    lots = product_lots(product_id)
    by_lot = on_hand_by_lot(Enum.map(lots, & &1.id))
    pack = shared_pack(lots, by_lot)

    expired =
      for(%{status: "expired", id: id} <- lots, do: Map.fetch!(by_lot, id))
      |> Enum.reduce(Decimal.new(0), &Decimal.add/2)

    refusal(
      if Decimal.gt?(expired, 0),
        do:
          "That's more than the #{qty(on_hand, pack, mode)} on hand in lots that aren't " <>
            "expired (plus #{qty(expired, pack, mode)} in expired lots; pick that lot " <>
            "to use it)",
        else: "That's more than the #{qty(on_hand, pack, mode)} on hand"
    )
  end

  # The one pack (name and size) a product's stocked lots share (as the
  # UI's `productPack`), so a message reads like the dialog; {nil, nil}
  # when mixed.
  defp shared_pack(lots, on_hand) do
    packs =
      for l <- lots,
          Decimal.gt?(Map.fetch!(on_hand, l.id), 0),
          uniq: true,
          do: {l.pack_name, l.pack_size && Decimal.normalize(l.pack_size)}

    case packs do
      [{_name, %Decimal{}} = pack] -> pack
      _ -> {nil, nil}
    end
  end

  defp qty(quantity, {pack_name, pack_size}, {mode, unit}),
    do: Units.format_quantity(quantity, pack_name, pack_size, unit, mode)

  # The unit of the lot or product a movement names (lb when neither).
  defp attrs_unit(attrs) do
    case {blank(attrs["lot_id"]), blank(attrs["product_id"])} do
      {nil, nil} -> "lb"
      {nil, product_id} -> Products.unit_label(product_id)
      {lot_id, _} -> lot_unit(lot_id)
    end
  end

  defp lot_unit(lot_id) do
    from(l in IngredientLot,
      join: p in Product,
      on: p.id == l.product_id,
      where: l.id == ^lot_id,
      select: {p.unit, p.form}
    )
    |> Repo.one()
    |> case do
      nil ->
        "lb"

      {unit, form} ->
        Products.unit_label(%Product{
          unit: unit,
          form: form,
          id: nil,
          ingredient_id: lot_ingredient(lot_id)
        })
    end
  end

  defp lot_ingredient(lot_id),
    do: Repo.one(from(l in IngredientLot, where: l.id == ^lot_id, select: l.ingredient_id))

  defp target_product({:lot, lot}), do: lot.product_id
  defp target_product({:product, product_id}), do: product_id

  # As the refusals name it ("tablets" on a Tablet `each`, D65).
  defp target_unit({:lot, lot}), do: Products.unit_label(lot.product_id)
  defp target_unit({:product, product_id}), do: Products.unit_label(product_id)

  ## Lots

  @doc ~S"""
  D62 §4.8: a hop lot's label in a lot picker (D68: a recipe line's lot
  preference), "Yakima Chief
  Hops Citra T90 Pellet · L-1 · 2025 · 12.4% AA" (the product's display
  name, lot #, crop year and alpha acid); nil for a lot without a crop year
  (every other lot) or with its product or features not loaded.
  """
  def lot_label(%IngredientLot{crop_year: year, product: %Product{} = product} = lot)
      when is_integer(year) do
    alpha =
      case lot.feature_values do
        values when is_list(values) ->
          Enum.find_value(values, fn v ->
            v.feature_type.key == "alpha_acid_pct" && "#{Units.round(v.value, 2)}% AA"
          end)

        _ ->
          nil
      end

    [Products.display_name(product), lot.lot_number || "##{lot.id}", year, alpha]
    |> Enum.reject(&is_nil/1)
    |> Enum.join(" · ")
  end

  # D65 A11: a fruit, spice, sugar or other consumable lot, "Aseptic Fruit
  # Strawberry Purée · L-7 · 8.5 °Bx" (Brix only when the lot has it).
  def lot_label(
        %IngredientLot{
          product: %Product{} = product,
          ingredient: %{category: %RockcutApi.Brewing.IngredientCategory{} = category}
        } = lot
      ) do
    # D64: a yeast lot too, "Chico Ale US-05 · Fermentis · F1", a Liquid one with its pitch size ("10.0 bbl").
    if Catalog.key(category) in ~w(fruits spices sugars consumables yeast) do
      brix =
        case lot.feature_values do
          values when is_list(values) ->
            Enum.find_value(values, fn v ->
              # Lead decisions 1 (gap 4): always one place, "14.0 °Bx".
              (v.feature_type.key == "brix" &&
                 "#{v.value |> Decimal.round(1) |> Decimal.to_string(:normal)} °Bx") ||
                (v.feature_type.key == "pitch_bbl" &&
                   "#{v.value |> Decimal.round(1) |> Decimal.to_string(:normal)} bbl")
            end)

          _ ->
            nil
        end

      [Products.display_name(product), lot.lot_number || "##{lot.id}", brix]
      |> Enum.reject(&is_nil/1)
      |> Enum.join(" · ")
    end
  end

  def lot_label(_lot), do: nil

  @doc """
  Lots, newest first, with what the lot JSON shows (`on_hand` and, D61
  §3.4, today's cost and value filled).
  """
  def list_lots(params) do
    IngredientLot
    |> filter(:ingredient_id, params)
    |> filter(:product_id, params)
    |> filter(:status, params)
    |> order_by([l], desc: l.received_date, desc: l.id)
    |> preload(^@lot_preloads)
    |> Repo.all()
    |> put_on_hand()
    |> Valuation.put_values()
    |> Features.put_outside_range()
  end

  def get_lot!(id) do
    IngredientLot
    |> Repo.get!(id)
    |> Repo.preload(@lot_preloads)
    |> List.wrap()
    |> put_on_hand()
    |> Valuation.put_values()
    |> Features.put_outside_range()
    |> hd()
  end

  @doc """
  D61 (lead, Stop 1 note 4): the product's lot with this number, trimmed and
  in any case (`w123` is lot `W123`), or nil.
  """
  def find_lot(product_id, number) when is_binary(number) do
    case String.trim(number) do
      "" ->
        nil

      number ->
        from(l in IngredientLot,
          where:
            l.product_id == ^product_id and
              fragment("? = ? COLLATE NOCASE", l.lot_number, ^number),
          order_by: l.id,
          limit: 1
        )
        |> Repo.one()
    end
  end

  def find_lot(_product_id, _number), do: nil

  # A product's lot numbers are unique in any case: "This product already
  # has lot W123" before the index would refuse it; a `base` message so no
  # dialog shows a "lot number:" prefix (lead decisions 1, gap 1).
  defp lot_number_free(attrs, except_id) do
    product_id = RockcutApi.Ids.parse(attrs["product_id"])

    case product_id && find_lot(product_id, attrs["lot_number"]) do
      %IngredientLot{id: id} = lot when id != except_id ->
        {:error, {:invalid, %{base: ["This product already has lot #{lot.lot_number}"]}}}

      _ ->
        :ok
    end
  end

  @doc """
  Add a lot (spec §4.4). A lot of a category `Catalog` manages (grain and
  hops) needs its product, a received date and its
  first movement (`initial_kind` opening or received, `initial_quantity` >
  0, in the product's unit); other lots may give one. The ingredient comes from the product. The supplier
  must hold the supplier role. The product's standard features its
  category copies are copied onto the lot; `features` in the body replace
  them key by key (nil drops one). D62 §3.4: a hop lot needs its crop year
  and its alpha acid (`lot_required`), and is in 11 lb boxes; no other lot
  has a crop year. D62 lead decisions 5: a lot of a product with an active
  offer needs its supplier (decision 17).
  """
  def create_lot(attrs, user) do
    with {:ok, attrs} <- product_ingredient(attrs),
         {:ok, managed?} <- managed_lot?(attrs),
         :ok <- product_rules(attrs, managed?),
         {:ok, attrs} <- category_lot_rules(attrs, nil),
         :ok <- supplier(attrs["supplier_party_id"]),
         :ok <- supplier_given(attrs),
         {:ok, initial} <- initial(attrs, managed?),
         {:ok, initial_location} <- Locations.given(attrs["initial_location_id"]),
         :ok <- whole_lot(attrs, initial),
         :ok <- lot_number_free(attrs, nil),
         {:ok, features} <-
           Features.validate(
             attrs["features"],
             attrs["ingredient_id"],
             :lot,
             product_form(product_id(attrs))
           ),
         :ok <-
           required_features(
             managed?,
             attrs["ingredient_id"],
             features,
             Features.copied_keys(product_id(attrs)),
             product_form(product_id(attrs))
           ) do
      write(fn ->
        lot =
          %IngredientLot{}
          |> IngredientLot.changeset(Map.delete(attrs, "status"))
          |> UseOrder.insert_lot()
          |> rollback_on_error()

        if lot.product_id do
          given = Enum.map(features, fn {type, _} -> type.id end)
          Features.copy_standard!(lot.product_id, lot.id, given)
        end

        Features.write!({:lot, lot.id}, features)

        if initial do
          {kind, quantity} = initial

          insert_movements!(
            [{lot, initial_location || Locations.default_id_for_lot(lot), quantity}],
            %{
              kind: kind,
              occurred_on: lot.received_date || Tasks.today(),
              note: attrs["initial_note"],
              entered_by_id: user.id
            },
            false
          )
        end

        get_lot!(lot.id)
      end)
    end
  end

  @doc """
  Change a lot. `features` change key by key (nil drops one). The status
  may be set to `expired` (or back); otherwise it follows on-hand once the
  lot has movements. The product can't change once the lot has movements,
  nor the pack size once it has movements after its first (lead decisions
  2, gap 14: past movements would read differently).
  """
  def update_lot(%IngredientLot{} = lot, attrs) do
    movements = Repo.aggregate(from(m in Movement, where: m.lot_id == ^lot.id), :count)
    moved? = movements > 0

    new_product =
      Map.has_key?(attrs, "product_id") and
        RockcutApi.Ids.parse(attrs["product_id"]) != lot.product_id

    with :ok <- if(moved? and new_product, do: product_fixed(), else: :ok),
         :ok <- if(movements > 1, do: pack_size_fixed(lot, attrs), else: :ok),
         {:ok, merged} <-
           attrs
           |> Map.put_new("product_id", lot.product_id)
           |> Map.put_new("ingredient_id", lot.ingredient_id)
           |> product_ingredient(),
         ingredient_id = merged["ingredient_id"],
         attrs = Map.put(attrs, "ingredient_id", ingredient_id),
         {:ok, managed?} <- managed_lot?(merged),
         :ok <- product_rules(merged, managed?),
         {:ok, attrs} <- category_lot_rules(attrs, lot),
         :ok <- Products.check_whole(blank(merged["product_id"]), blank(attrs["pack_size"])),
         :ok <- supplier(attrs["supplier_party_id"]),
         :ok <-
           lot_number_free(
             %{"product_id" => merged["product_id"], "lot_number" => attrs["lot_number"]},
             lot.id
           ),
         {:ok, features} <-
           Features.validate(
             attrs["features"],
             ingredient_id,
             :lot,
             product_form(blank(merged["product_id"]))
           ),
         :ok <-
           required_features(
             managed?,
             ingredient_id,
             features,
             lot_feature_keys(lot),
             product_form(blank(merged["product_id"]))
           ) do
      write(fn ->
        # D63 §4.1: another product may be another use list, or none.
        lot =
          UseOrder.keep([lot.id], fn ->
            lot
            |> IngredientLot.changeset(attrs)
            |> Repo.update()
            |> rollback_on_error()
          end)

        Features.write!({:lot, lot.id}, features)
        if moved?, do: sync_status!([lot.id])
        get_lot!(lot.id)
      end)
    end
  end

  @doc """
  Delete a lot that has only its first movement (or none) and that no
  recipe line prefers (spec §3.7; D68 §14 A6). Otherwise a 422.
  """
  def delete_lot(%IngredientLot{} = lot) do
    write(fn ->
      case Map.fetch!(delete_blocked([lot.id]), lot.id) do
        nil -> Repo.delete!(lot)
        refusal -> Repo.rollback({:invalid, %{base: [refusal]}})
      end
    end)
  end

  @doc """
  Why each of `lot_ids` can't be deleted, or nil when it can: a recipe line
  prefers it (D68 §14 A6, any version), or it has movements after its first
  (two queries).
  """
  def delete_blocked(lot_ids) do
    movements =
      from(m in Movement,
        where: m.lot_id in ^lot_ids,
        group_by: m.lot_id,
        select: {m.lot_id, count(m.id)}
      )
      |> Repo.all()
      |> Map.new()

    used =
      from(l in RockcutApi.Recipes.Line,
        where: l.preferred_lot_id in ^lot_ids,
        distinct: true,
        select: l.preferred_lot_id
      )
      |> Repo.all()
      |> MapSet.new()

    Map.new(lot_ids, fn id ->
      {id, delete_refusal(MapSet.member?(used, id), Map.get(movements, id, 0))}
    end)
  end

  defp delete_refusal(true, _), do: "A recipe prefers this lot, so it can't be deleted"

  defp delete_refusal(false, movements) when movements > 1,
    do: "This lot has movements after its first; correct it with a movement or a count"

  defp delete_refusal(false, _), do: nil

  defp product_fixed,
    do: {:error, {:invalid, %{product_id: ["can't change once the lot has movements"]}}}

  defp pack_size_fixed(lot, attrs) do
    same? =
      case Map.fetch(attrs, "pack_size") do
        :error -> true
        {:ok, given} -> same_decimal?(given, lot.pack_size)
      end

    if same?,
      do: :ok,
      else:
        refuse(
          "This lot has movements after its first, so its #{lot.pack_name || "pack"} size " <>
            "can't change " <>
            "(its history would read differently)"
        )
  end

  defp same_decimal?(given, current) when given in [nil, ""], do: is_nil(current)

  defp same_decimal?(given, current) do
    case cast_decimal(given) do
      {:ok, d} -> not is_nil(current) and Decimal.eq?(d, current)
      :error -> false
    end
  end

  # The product decides the ingredient (a lot of "Rahr 2-Row" is 2-Row); an
  # ingredient given with it must be that one.
  defp product_ingredient(attrs) do
    case blank(attrs["product_id"]) do
      nil ->
        {:ok, attrs}

      id ->
        case {Repo.get(Product, id), blank(attrs["ingredient_id"])} do
          {nil, _} ->
            {:error, {:invalid, %{product_id: ["does not exist"]}}}

          {product, nil} ->
            {:ok, Map.put(attrs, "ingredient_id", product.ingredient_id)}

          {product, given} ->
            if RockcutApi.Ids.parse(given) == product.ingredient_id,
              do: {:ok, Map.put(attrs, "ingredient_id", product.ingredient_id)},
              else: {:error, {:invalid, %{ingredient_id: ["isn't this product's ingredient"]}}}
        end
    end
  end

  # Whether the ingredient's category is one `Catalog` manages (products,
  # packs, movements; grain in Stage 1). An unknown ingredient is left to
  # the changeset.
  defp managed_lot?(attrs) do
    case blank(attrs["ingredient_id"]) do
      nil -> {:ok, false}
      id -> {:ok, id |> Catalog.ingredient_key() |> Catalog.managed?()}
    end
  end

  # A managed lot needs its product (spec §3.7); `product_ingredient/1`
  # checked that it exists.
  defp product_rules(attrs, true = _managed?) do
    cond do
      blank(attrs["product_id"]) ->
        :ok

      Catalog.ingredient_key(attrs["ingredient_id"]) == "grains" ->
        {:error, {:invalid, %{product_id: ["A grain lot needs its maltster product"]}}}

      true ->
        {:error, {:invalid, %{product_id: ["A lot needs its product"]}}}
    end
  end

  defp product_rules(_attrs, false), do: :ok

  # D62 §3.4–3.5, decision 6: a hop lot (`lot` nil: a new one) needs its crop
  # year, and is in the category's one pack (set when not given); no other
  # lot has a crop year. `attrs` has the lot's ingredient.
  defp category_lot_rules(attrs, lot) do
    key = Catalog.ingredient_key(attrs["ingredient_id"])
    crop_year = blank(attrs["crop_year"])
    given? = Map.has_key?(attrs, "crop_year")

    cond do
      key != "hops" and crop_year != nil ->
        {:error, {:invalid, %{crop_year: ["Only hop lots have a crop year"]}}}

      key == "hops" and is_nil(crop_year) and (is_nil(lot) or given?) ->
        {:error, {:invalid, %{crop_year: ["can't be blank"]}}}

      true ->
        with {:ok, attrs} <- fixed_pack(attrs, Catalog.fixed_pack(key), lot),
             do: pack_in_category(attrs, key)
    end
  end

  # D65 §4.2: a new lot of another category with no pack named starts with
  # its unit's usual one (lb → bag, gal → pail, …), not the schema's sack;
  # lead decisions 1 (gap 3): the category's first pack when the unit's
  # usual one isn't in its list.
  defp fixed_pack(attrs, nil, nil) do
    with nil <- blank(attrs["pack_name"]),
         # D64 §4.1: a yeast lot starts with its form's pack (Dry brick, Liquid pitchable).
         {:yeast, nil} <-
           {:yeast,
            (Catalog.ingredient_key(attrs["ingredient_id"]) == "yeast" &&
               Catalog.yeast_pack(product_form(product_id(attrs)))) || nil},
         key when key not in ["grains", nil] <- Catalog.ingredient_key(attrs["ingredient_id"]),
         names = Catalog.pack_names(key, ingredient_category(attrs["ingredient_id"])),
         name when is_binary(name) <-
           Catalog.default_pack_in(Products.unit(product_id(attrs)), names) do
      {:ok, Map.put(attrs, "pack_name", name)}
    else
      {:yeast, name} when is_binary(name) -> {:ok, Map.put(attrs, "pack_name", name)}
      _ -> {:ok, attrs}
    end
  end

  defp fixed_pack(attrs, nil, _lot), do: {:ok, attrs}

  defp fixed_pack(attrs, {name, size}, lot) do
    given_name = blank(attrs["pack_name"])
    given_size = blank(attrs["pack_size"])

    cond do
      given_name not in [nil, name] or (given_size && not same_decimal?(given_size, size)) ->
        refuse("Hop lots are #{size} lb boxes")

      is_nil(lot) ->
        {:ok, Map.merge(attrs, %{"pack_name" => name, "pack_size" => size})}

      true ->
        {:ok, attrs}
    end
  end

  # D65 lead decisions 1 (gap 11): a pack name given for a lot is one its
  # category's offers may use (`Catalog.pack_names/2`: a child of Other
  # Consumables its own list), refused in the offers' words. A lot that
  # doesn't name one keeps its own (grain sack, hop box).
  defp pack_in_category(attrs, nil), do: {:ok, attrs}

  defp pack_in_category(attrs, key) do
    case blank(attrs["pack_name"]) do
      nil ->
        {:ok, attrs}

      name ->
        names =
          Catalog.pack_names_for(
            key,
            ingredient_category(attrs["ingredient_id"]),
            product_form(product_id(attrs))
          )

        if name in names,
          do: {:ok, attrs},
          else: {:error, {:invalid, %{pack_name: ["must be #{Enum.join(names, " or ")}"]}}}
    end
  end

  defp ingredient_category(nil), do: nil

  defp ingredient_category(ingredient_id) do
    Repo.one(
      from(i in Ingredient,
        join: c in assoc(i, :category),
        where: i.id == ^ingredient_id,
        select: c
      )
    )
  end

  # A2: the features a managed lot can't be without (`Features.check_required/3`).
  defp required_features(false, _ingredient_id, _features, _existing, _form), do: :ok

  defp required_features(true, ingredient_id, features, existing, form),
    do: Features.check_required(ingredient_id, features, existing, form)

  defp lot_feature_keys(lot) do
    from(v in RockcutApi.Ingredients.LotFeatureValue,
      join: t in assoc(v, :feature_type),
      where: v.lot_id == ^lot.id,
      select: t.key
    )
    |> Repo.all()
  end

  # D65 §4.3: an `each` lot's pack size and first movement are whole.
  defp whole_lot(attrs, initial) do
    product_id = product_id(attrs)

    with :ok <- Products.check_whole(product_id, blank(attrs["pack_size"])) do
      case initial do
        {_kind, quantity} -> Products.check_whole(product_id, quantity)
        nil -> :ok
      end
    end
  end

  defp supplier_given(attrs) do
    product_id = blank(attrs["product_id"])

    offered? =
      product_id != nil and
        Repo.exists?(from(o in SupplierOffer, where: o.product_id == ^product_id and o.active))

    if offered? and blank(attrs["supplier_party_id"]) == nil,
      do: refuse("Pick the supplier; this product's lots come from its offers' suppliers"),
      else: :ok
  end

  defp supplier(party_id) do
    case blank(party_id) do
      nil ->
        :ok

      id ->
        if Parties.has_role?(id, "supplier"),
          do: :ok,
          else: {:error, {:invalid, %{supplier_party_id: ["must be a supplier"]}}}
    end
  end

  # The first movement: required for a managed lot, with its received date.
  defp initial(attrs, managed?) do
    kind = blank(attrs["initial_kind"])

    cond do
      is_nil(kind) and is_nil(blank(attrs["initial_quantity"])) and not managed? ->
        {:ok, nil}

      kind not in @initial ->
        {:error, {:invalid, %{initial_kind: ["must be opening or received"]}}}

      managed? and is_nil(blank(attrs["received_date"])) ->
        {:error, {:invalid, %{received_date: ["can't be blank"]}}}

      true ->
        with {:ok, quantity} <-
               positive(attrs["initial_quantity"], Products.unit_label(product_id(attrs))),
             :ok <- not_future(attrs["received_date"]),
             do: {:ok, {kind, quantity}}
    end
  end

  ## Helpers

  defp write(fun) do
    Repo.transaction(fun, mode: :immediate)
  end

  defp rollback_on_error({:ok, record}), do: record
  defp rollback_on_error({:error, changeset}), do: Repo.rollback(changeset)

  defp filter(query, field, params) do
    case blank(params[to_string(field)]) do
      nil -> query
      value -> where(query, ^[{field, value}])
    end
  end

  defp blank(v) when v in [nil, ""], do: nil
  defp blank(v), do: v

  defp refusal(message), do: {:invalid, %{base: [message]}}
  defp refuse(message), do: {:error, refusal(message)}

  defp product_id(attrs), do: blank(attrs["product_id"])

  # D65: the product's form, for features only one form takes (Brix on Liquid sugars).
  defp product_form(nil), do: nil
  defp product_form(id), do: Repo.one(from(p in Product, where: p.id == ^id, select: p.form))

  # A quantity in the product's unit: at least 0.01 and under 1,000,000,
  # kept to 2 decimals. D65 (Stop 1 LEAD note 10): a count (`each`, its
  # "tablets" label) starts at 1: "at least 1 tablet", "at least 1".
  defp positive(v, unit) do
    count? = unit == "each" or Map.has_key?(Catalog.count_words(), unit)
    least = if count?, do: Decimal.new(1), else: Decimal.new("0.01")

    case cast_decimal(v) do
      {:ok, d} ->
        if Decimal.compare(d, least) != :lt and Decimal.lt?(d, 1_000_000),
          do: {:ok, Units.round(d, 2)},
          else: refuse(least_message(unit))

      :error ->
        refuse("The quantity must be a number")
    end
  end

  # D64: "bricks", "pitchables" read as tablets do.
  defp least_message(unit) when unit in ["tablets", "bricks", "pitchables"],
    do:
      "Enter a quantity of at least 1 #{Map.fetch!(Catalog.count_words(), unit)} and under 1,000,000 #{unit}"

  defp least_message("each"), do: "Enter a quantity of at least 1 and under 1,000,000"

  defp least_message(unit),
    do: "Enter a quantity of at least 0.01 #{unit} and under 1,000,000 #{unit}"

  defp non_negative(v, unit) do
    case cast_decimal(v) do
      {:ok, d} ->
        if not Decimal.negative?(d) and Decimal.lt?(d, 1_000_000),
          do: {:ok, Units.round(d, 2)},
          else: refuse("The count must be 0 or more and under 1,000,000 #{unit}")

      :error ->
        refuse("The count must be a number")
    end
  end

  defp cast_decimal(v) when is_binary(v) or is_number(v), do: Ecto.Type.cast(:decimal, v)
  defp cast_decimal(_), do: :error

  # A movement's or count's date: a date, not after today in Colorado
  # (Matt, 2026-11-18, gap 13).
  defp movement_date(v) do
    case Ecto.Type.cast(:date, v) do
      {:ok, %Date{} = d} ->
        if Date.after?(d, Tasks.today()), do: future(), else: {:ok, d}

      _ ->
        refuse("Pick the date")
    end
  end

  # A lot's received date is its first movement's date.
  defp not_future(v) do
    case Ecto.Type.cast(:date, v) do
      {:ok, %Date{} = d} -> if Date.after?(d, Tasks.today()), do: future(), else: :ok
      _ -> :ok
    end
  end

  defp future, do: refuse("The date can't be in the future")
end
