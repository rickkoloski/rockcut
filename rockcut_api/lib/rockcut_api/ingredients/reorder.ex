defmodule RockcutApi.Ingredients.Reorder do
  @moduledoc """
  D61 §3.5 (decisions 30, 31): a product's minimum on hand, in whole packs
  (D62 §3.5; sacks for grain), and what to order to get back to it.

  The packs are the product's **reorder offer**'s: the one picked on To
  order (`reorder_offer_id`, lead decisions 1 gap 4) while it's active, else
  the offer on its most recent order line while it's active, else its first
  active offer (by id). On hand is the
  stock in lots that aren't expired ÷ that offer's pack size; on order is
  the quantity on open order lines for the product (any supplier, any
  offer) ÷ that pack size too, to 2 decimals (lead decisions 1, item 20, as
  17a). To order =
  ⌈minimum − on hand − on order⌉ when above 0. Below minimum = on hand <
  minimum. A product with no offer has no
  pack size, so nothing is computed for it (`offer` nil). Quantities are in
  the product's unit.

  **D67 §7 (decision 9):** planned need counts too: To order =
  ⌈(planned need + minimum − on hand − on order) ÷ pack size⌉, never below 0
  (planned need in packs to 2 decimals, as on hand and on order). A product
  with **no minimum** gets a To order when planned need is more than on hand
  + on order, and is listed while it has planned need. Below minimum is
  unchanged. A hop's need is its share of its variety + form's (L9,
  `Planning.Need`). Planned need is one `Planning.need/1` for the whole
  page.
  """
  import Ecto.Query

  alias RockcutApi.Repo
  alias RockcutApi.Brewing.IngredientLot

  alias RockcutApi.Ingredients.{
    Movement,
    Offers,
    Product,
    Products,
    PurchaseOrder,
    PurchaseOrderLine,
    SupplierOffer
  }

  @doc """
  The To order list: every product with a minimum or with planned need, by
  name, each with its reorder offer (supplier and current price),
  `on_hand_packs`, `on_order_packs`, `planned_need` (`Planning.Need`'s
  product total, or nil), `planned_need_packs`, `to_order` and
  `below_minimum`. `need` is a `Planning.need/1` result (one is computed
  when not given).
  """
  def list(need \\ nil) do
    need = need || RockcutApi.Planning.need()
    needed = Map.keys(need.by_product)

    products =
      from(p in Product,
        where: not is_nil(p.min_on_hand_packs) or p.id in ^needed,
        preload: [:manufacturer, :ingredient]
      )
      |> Repo.all()

    status = status(products, need)

    products
    |> Enum.map(fn p -> Map.merge(%{product: p}, Map.fetch!(status, p.id)) end)
    |> Enum.sort_by(&{Products.display_name(&1.product), &1.product.id})
  end

  @doc """
  `%{product_id => %{offer, on_hand, on_hand_packs, on_order,
  on_order_packs, planned_need, planned_need_packs, to_order,
  below_minimum}}` for `products` (four queries however many; none when no
  product has a minimum or planned need). `need` is a `Planning.need/1`
  result, or nil to leave planned need out (the product list, which shows
  only Below minimum). Products with neither a minimum nor planned need get
  nil figures and `below_minimum` false.
  """
  def status(products, need \\ nil) do
    by_product = (need && need.by_product) || %{}

    with_min =
      Enum.filter(products, &(&1.min_on_hand_packs != nil or Map.has_key?(by_product, &1.id)))

    ids = Enum.map(with_min, & &1.id)

    blank = %{
      offer: nil,
      on_hand: nil,
      on_hand_packs: nil,
      on_order: nil,
      on_order_packs: nil,
      planned_need: nil,
      planned_need_packs: nil,
      to_order: nil,
      below_minimum: false
    }

    if ids == [] do
      Map.new(products, &{&1.id, blank})
    else
      offers = reorder_offers(with_min)
      usable = usable(ids)
      on_order = on_order(ids)

      Map.new(products, fn p ->
        offer = Map.get(offers, p.id)
        quantity = Map.get(usable, p.id, Decimal.new(0))
        planned = Map.get(by_product, p.id)
        planned_quantity = planned && planned.total

        cond do
          is_nil(p.min_on_hand_packs) and is_nil(planned) ->
            {p.id, %{blank | offer: offer}}

          # No offer, no pack size: on hand in the unit only (To order says
          # "No offer"). No pack size to convert to: on order in packs as ordered.
          is_nil(offer) ->
            {ordered, ordered_packs} = Map.get(on_order, p.id, {Decimal.new(0), 0})

            {p.id,
             %{
               blank
               | on_hand: quantity,
                 on_order: ordered,
                 on_order_packs: ordered_packs,
                 planned_need: planned
             }}

          true ->
            on_hand = Decimal.round(Decimal.div(quantity, offer.pack_size), 2)
            {ordered_quantity, _} = Map.get(on_order, p.id, {Decimal.new(0), 0})
            ordered_in_size = Decimal.round(Decimal.div(ordered_quantity, offer.pack_size), 2)
            ordered = packs(ordered_in_size)

            need_packs =
              if planned_quantity,
                do: Decimal.round(Decimal.div(planned_quantity, offer.pack_size), 2),
                else: Decimal.new(0)

            need =
              Decimal.new(p.min_on_hand_packs || 0)
              |> Decimal.add(need_packs)
              |> Decimal.sub(on_hand)
              |> Decimal.sub(ordered_in_size)
              |> Decimal.round(0, :ceiling)
              |> Decimal.to_integer()

            {p.id,
             %{
               offer: offer,
               on_hand: quantity,
               on_hand_packs: on_hand,
               on_order: ordered_quantity,
               on_order_packs: ordered,
               planned_need: planned,
               planned_need_packs: planned && packs(need_packs),
               to_order: max(need, 0),
               below_minimum:
                 p.min_on_hand_packs != nil and Decimal.lt?(on_hand, p.min_on_hand_packs)
             }}
        end
      end)
    end
  end

  # The product's picked offer, else the offer on its most recent order line
  # (order date, then id), else its first active offer by id; each only
  # while active; current prices filled.
  defp reorder_offers(products) do
    product_ids = Enum.map(products, & &1.id)

    recent =
      from(l in PurchaseOrderLine,
        join: o in PurchaseOrder,
        on: o.id == l.order_id,
        join: f in SupplierOffer,
        on: f.id == l.offer_id,
        where: f.product_id in ^product_ids,
        order_by: [asc: f.product_id, desc: o.ordered_on, desc: o.id, desc: l.id],
        select: {f.product_id, l.offer_id}
      )
      |> Repo.all()
      |> Enum.reduce(%{}, fn {p, o}, acc -> Map.put_new(acc, p, o) end)

    offers =
      from(f in SupplierOffer,
        where: f.product_id in ^product_ids,
        order_by: f.id,
        preload: :supplier
      )
      |> Repo.all()
      |> Offers.put_current_prices()

    by_id = Map.new(offers, &{&1.id, &1})

    first_active =
      offers
      |> Enum.filter(& &1.active)
      |> Enum.reduce(%{}, fn o, acc -> Map.put_new(acc, o.product_id, o) end)

    # Lead, Stop 2 note 7: the latest order's offer only while it's active.
    Map.new(products, fn %{id: id} = p ->
      picked = p.reorder_offer_id && by_id[p.reorder_offer_id]
      latest = recent[id] && by_id[recent[id]]

      {id,
       cond do
         picked && picked.active -> picked
         latest && latest.active -> latest
         true -> first_active[id]
       end}
    end)
    |> Map.reject(fn {_, o} -> is_nil(o) end)
  end

  # The quantity in lots that aren't expired, per product.
  defp usable(product_ids) do
    from(m in Movement,
      join: l in IngredientLot,
      on: l.id == m.lot_id,
      where: l.product_id in ^product_ids and l.status != "expired",
      select: {l.product_id, m.quantity}
    )
    |> Repo.all()
    |> Enum.reduce(%{}, fn {id, q}, acc -> Map.update(acc, id, q, &Decimal.add(&1, q)) end)
  end

  # Whole packs as JSON shows them, else to 2 decimals.
  defp packs(d) do
    d = Decimal.round(d, 2)

    if Decimal.eq?(d, Decimal.round(d, 0)),
      do: Decimal.to_integer(Decimal.round(d, 0)),
      else: Decimal.to_float(d)
  end

  @doc """
  D67 Stop 5, **Add to an order** (§6.2 item 1, L8): where a shortage of
  `quantity` (in the product's unit) of `product_id` goes. The product's
  reorder offer (picked, else the latest order's, else the first active),
  the packs (⌈quantity ÷ pack size⌉, at least 1: §7's whole packs) and the
  offer's current price; `order_id` is the supplier's open order when it
  has exactly one, else nil (a new order). `{:error, :no_offer}` when the
  product has no active offer.
  """
  def order_target(product_id, %Decimal{} = quantity) do
    product = Repo.get!(Product, product_id)

    case reorder_offers([product])[product.id] do
      nil ->
        {:error, :no_offer}

      offer ->
        packs =
          quantity
          |> Decimal.div(offer.pack_size)
          |> Decimal.round(0, :ceiling)
          |> Decimal.to_integer()
          |> max(1)

        open =
          Repo.all(
            from(o in PurchaseOrder,
              where: o.supplier_party_id == ^offer.supplier_party_id and o.status == "open",
              order_by: o.id,
              select: o.id
            )
          )

        {:ok,
         %{
           product_id: product.id,
           offer_id: offer.id,
           supplier_party_id: offer.supplier_party_id,
           supplier_name: offer.supplier && offer.supplier.name,
           packs: packs,
           pack_name: offer.pack_name,
           price: offer.current_price && offer.current_price.price_per_pack,
           order_id: if(length(open) == 1, do: hd(open)),
           open_orders: length(open)
         }}
    end
  end

  @doc "`%{product_id => {quantity, packs}}` on open order lines (any supplier, any offer)."
  def on_order(product_ids) do
    from(l in PurchaseOrderLine,
      join: o in PurchaseOrder,
      on: o.id == l.order_id,
      join: f in SupplierOffer,
      on: f.id == l.offer_id,
      where: f.product_id in ^product_ids and o.status == "open",
      select: {f.product_id, l.packs_ordered, f.pack_size}
    )
    |> Repo.all()
    |> Enum.reduce(%{}, fn {id, n, size}, acc ->
      Map.update(acc, id, {Decimal.mult(size, n), n}, fn {q, s} ->
        {Decimal.add(q, Decimal.mult(size, n)), s + n}
      end)
    end)
  end
end
