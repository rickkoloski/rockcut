defmodule RockcutApi.Ingredients.LotPool do
  @moduledoc """
  D74 Stop 4 (brief step 3): the lots of a read's ingredients, loaded once
  and in bulk inside `RockcutApi.ReadMemo.run/1` (the turn page and the
  writes that answer with it).

  The turn page reads an item's lots through several paths (the line's lot
  list, the recipe's expected lot, a hop's use order, the yeast lots), each
  of which used to load them, with their on hand, by item. Inside a memo
  `prefill/1` loads every lot of the given ingredients at once: one query for
  the lots and one per preload, and on hand, delete refusals and stock by
  location for all of them (`Inventory.put_on_hand/1`, one call). The
  readers below then answer from it.

  Outside a memo every reader returns `nil` and its caller reads as before.
  The lots are `IngredientLot`s with `supplier`, `product` (`manufacturer`,
  `ingredient`) and `feature_values` (`feature_type`) preloaded, and
  `on_hand`, `delete_blocked` and `on_hand_by_location` set.
  """

  import Ecto.Query

  alias RockcutApi.{ReadMemo, Repo}
  alias RockcutApi.Brewing.IngredientLot
  alias RockcutApi.Ingredients.{Inventory, Product}

  @preloads [:supplier, product: [:manufacturer, :ingredient], feature_values: :feature_type]

  @doc """
  Load the lots of `ingredient_ids` not yet in the pool (by the lot's
  ingredient or its product's). A no-op outside a memo.
  """
  def prefill(ingredient_ids) do
    if ReadMemo.on?() do
      missing =
        ingredient_ids
        |> Enum.reject(&is_nil/1)
        |> Enum.uniq()
        |> Enum.reject(&Map.has_key?(loaded(), &1))

      if missing != [], do: load(missing)
    end

    :ok
  end

  @doc """
  Prefill with every ingredient `batch`'s recipe can name: its own lines and
  salts (every turn's) and those of each recipe version it or its turns use.
  Three queries. A no-op outside a memo.
  """
  def prefill_batch(%{id: batch_id, recipe_version_id: vid} = batch) do
    if ReadMemo.on?() do
      versions =
        Repo.all(
          from(t in RockcutApi.Brewing.BrewTurn,
            where: t.batch_id == ^batch_id and not is_nil(t.recipe_version_id),
            select: t.recipe_version_id
          )
          |> union_all(
            ^from(l in RockcutApi.Production.BatchRecipeLine,
              where: l.batch_id == ^batch_id and not is_nil(l.recipe_version_id),
              select: l.recipe_version_id
            )
          )
        )

      vids = Enum.uniq(Enum.reject([vid | versions], &is_nil/1))
      ReadMemo.put(:lot_pool_keep, keep(batch, vids))
      lines = line_ingredients(batch_id, vids)
      prefill(lines)
    end

    :ok
  end

  @doc """
  D74 Stop 4 (brief step 6, Matt 2026-12-29): the used-up (`depleted`) lots
  the batch's turn page still lists: those the batch uses or points to.
  Lots drawn by a check (or its correction) on any of its turns or by any
  other movement of the batch (a pitch, an addition), a line's preferred
  lot (the batch's own lines, every turn's, and its recipe versions'), its
  pitches' lots and its planned yeast lot. (The specs kept at Finish are
  values by line, not lots.) `nil` before `prefill_batch/1`.
  """
  def kept, do: ReadMemo.get(:lot_pool_keep)

  defp keep(batch, vids) do
    batch_id = batch.id

    # The batch's movements, and its turns' checks' (each by its index).
    drawn =
      from(m in RockcutApi.Ingredients.Movement,
        where: m.batch_id == ^batch_id,
        select: m.lot_id
      )

    checked =
      from(t in RockcutApi.Brewing.BrewTurn,
        join: c in RockcutApi.Production.BrewTurnCheck,
        on: c.brew_turn_id == t.id,
        join: m in RockcutApi.Ingredients.Movement,
        on: m.brew_turn_check_id == c.id,
        where: t.batch_id == ^batch_id,
        select: m.lot_id
      )

    preferred =
      from(l in RockcutApi.Production.BatchRecipeLine,
        where: l.batch_id == ^batch_id and not is_nil(l.preferred_lot_id),
        select: l.preferred_lot_id
      )

    version_preferred =
      from(l in RockcutApi.Recipes.Line,
        where: l.version_id in ^vids and not is_nil(l.preferred_lot_id),
        select: l.preferred_lot_id
      )

    pitched =
      from(p in RockcutApi.Production.BrewTurnPitch,
        left_join: t in RockcutApi.Brewing.BrewTurn,
        on: t.id == p.brew_turn_id,
        where: (p.batch_id == ^batch_id or t.batch_id == ^batch_id) and not is_nil(p.lot_id),
        select: p.lot_id
      )

    drawn
    |> union_all(^checked)
    |> union_all(^preferred)
    |> union_all(^version_preferred)
    |> union_all(^pitched)
    |> Repo.all()
    |> Enum.concat(Enum.reject([Map.get(batch, :planned_yeast_lot_id)], &is_nil/1))
    |> MapSet.new()
  end

  @doc """
  Whether a turn page lists `lot` (step 6): every lot not used up, and a
  used-up one the batch uses or points to (`kept/0`). Everything outside a
  turn page's memo.
  """
  def listed?(lot) do
    case kept() do
      nil -> true
      keep -> lot.status != "depleted" or MapSet.member?(keep, lot.id)
    end
  end

  defp line_ingredients(batch_id, vids) do
    from(l in RockcutApi.Production.BatchRecipeLine,
      left_join: p in Product,
      on: p.id == l.product_id,
      where: l.batch_id == ^batch_id,
      select: coalesce(p.ingredient_id, l.ingredient_id)
    )
    |> union_all(
      ^from(s in RockcutApi.Production.BatchRecipeSalt,
        where: s.batch_id == ^batch_id,
        select: s.ingredient_id
      )
    )
    |> union_all(
      ^from(l in RockcutApi.Recipes.Line,
        left_join: p in Product,
        on: p.id == l.product_id,
        where: l.version_id in ^vids,
        select: coalesce(p.ingredient_id, l.ingredient_id)
      )
    )
    |> union_all(
      ^from(s in RockcutApi.Recipes.Salt, where: s.version_id in ^vids, select: s.ingredient_id)
    )
    |> Repo.all()
  end

  @doc """
  `%{id => lot}` for `ids` when the pool holds every one of them, else nil
  (and nil outside a memo).
  """
  def by_ids(ids) do
    if ReadMemo.on?() do
      index = ReadMemo.get(:lot_pool_ids, %{})
      found = Map.take(index, ids)
      if map_size(found) == length(Enum.uniq(ids)), do: found
    end
  end

  @doc "Every lot whose own ingredient is `ingredient_id` (any status), or nil outside a memo."
  def by_ingredient(ingredient_id) do
    with lots when is_list(lots) <- pool(ingredient_id),
         do: Enum.filter(lots, &(&1.ingredient_id == ingredient_id))
  end

  @doc "Every lot of a product of `ingredient_id` (any status), or nil outside a memo."
  def by_product_ingredient(ingredient_id) do
    with lots when is_list(lots) <- pool(ingredient_id),
         do: Enum.filter(lots, &(&1.product && &1.product.ingredient_id == ingredient_id))
  end

  @doc "Every lot of `product_id` (any status), or nil outside a memo."
  def by_product(product_id) do
    if ReadMemo.on?() do
      case ingredient_of(product_id) do
        nil -> []
        iid -> iid |> pool() |> Enum.filter(&(&1.product_id == product_id))
      end
    end
  end

  @doc "The ingredient of each of `product_ids`, read once per memo (`%{product_id => ingredient_id}`)."
  def ingredients_of(product_ids) do
    known = ReadMemo.get(:lot_pool_products, %{})

    missing =
      product_ids
      |> Enum.reject(&is_nil/1)
      |> Enum.uniq()
      |> Enum.reject(&Map.has_key?(known, &1))

    known =
      if missing == [] do
        known
      else
        found =
          Repo.all(from(p in Product, where: p.id in ^missing, select: {p.id, p.ingredient_id}))
          |> Map.new()

        known = Map.merge(known, Map.new(missing, &{&1, Map.get(found, &1)}))
        ReadMemo.put(:lot_pool_products, known)
        known
      end

    Map.take(known, product_ids)
  end

  defp ingredient_of(product_id), do: Map.get(ingredients_of([product_id]), product_id)

  defp pool(ingredient_id) do
    if ReadMemo.on?() do
      prefill([ingredient_id])
      Map.get(loaded(), ingredient_id, [])
    end
  end

  defp loaded, do: ReadMemo.get(:lot_pool, %{})

  defp load(iids) do
    products = from(p in Product, where: p.ingredient_id in ^iids, select: p.id)

    lots =
      from(l in IngredientLot,
        where: l.ingredient_id in ^iids or l.product_id in subquery(products),
        order_by: l.id,
        preload: ^@preloads
      )
      |> Repo.all()
      |> with_on_hand()

    # A lot under its own ingredient and its product's (the same one in
    # practice; the readers filter by the key their query used).
    keys = fn l -> Enum.uniq([l.ingredient_id, l.product && l.product.ingredient_id]) end

    by_iid =
      Enum.reduce(lots, Map.new(iids, &{&1, []}), fn l, acc ->
        Enum.reduce(keys.(l), acc, fn k, acc ->
          if Map.has_key?(acc, k), do: Map.update!(acc, k, &[l | &1]), else: acc
        end)
      end)
      |> Map.new(fn {k, ls} -> {k, Enum.reverse(ls)} end)

    ReadMemo.put(:lot_pool, Map.merge(loaded(), by_iid))

    ReadMemo.put(
      :lot_pool_ids,
      Map.merge(ReadMemo.get(:lot_pool_ids, %{}), Map.new(lots, &{&1.id, &1}))
    )

    ReadMemo.put(
      :lot_pool_products,
      Map.merge(
        ReadMemo.get(:lot_pool_products, %{}),
        Map.new(lots, &{&1.product_id, &1.product && &1.product.ingredient_id})
      )
    )
  end

  # On hand, added up for every lot a turn page lists (`listed?/1`); a
  # used-up lot it doesn't list is at 0 or below (its status says so), and
  # nothing on the page reads more of it than that (a lot with stock is one
  # above 0), so its movements aren't read: history doesn't grow the page.
  defp with_on_hand(lots) do
    {summed, skipped} = Enum.split_with(lots, &listed?/1)
    zero = Decimal.new(0)

    (Inventory.put_on_hand(summed) ++
       Enum.map(skipped, &%{&1 | on_hand: zero, on_hand_by_location: []}))
    |> Enum.sort_by(& &1.id)
  end

  @doc "Received date order as SQLite sorts it (no date first), then id."
  def received_order(lots),
    do:
      Enum.sort_by(lots, fn l ->
        {if(l.received_date, do: Date.to_gregorian_days(l.received_date), else: -1), l.id}
      end)
end
