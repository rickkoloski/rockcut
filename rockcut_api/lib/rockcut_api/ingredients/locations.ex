defmodule RockcutApi.Ingredients.Locations do
  @moduledoc """
  D67 §8 (decisions 10–12, L11, L12): where stock is kept.

    * **The list** (§8.2, §11): Warehouse and On-site to start; owners and
      Brewery managers add, rename, reorder and deactivate (`Authz`
      `:brewery_settings` `:manage`, the same rule as the Ready to use settings
      beside it). A location with stock can't be deactivated (the sentence
      names the lots); at least one stays active.
    * **Defaults** (decision 11, L11): grain and hops → Warehouse, everything
      else → On-site, by the category key. The migration
      (`20261210120001_d67_stock_locations`) filled every existing movement by
      the same rule, and the reference seeds use `default_id_for_lot/1`, so a
      lot seeded on prod after the release lands where the fill put the old
      ones (`Locations` test). A default named location that was renamed or
      deactivated falls back to the first active location by position.
    * **On hand per location:** the sum of a lot's movements there. Every
      total reader still sums all of a lot's movements.
    * **Ready to use** (§8.3): per ingredient type, which locations are
      available for use and a lead time (0–14 days). A type with no row for a
      location is unticked (L12). Read by anyone in Brewery and the brewhouse
      device; changed by owners and Brewery managers. No flag yet (Stop 5).
  """
  import Ecto.Query

  alias RockcutApi.Repo
  alias RockcutApi.Brewing.IngredientLot
  alias RockcutApi.Ingredients.{Catalog, CategorySetting, LocationReadiness, Movement, Product}
  alias RockcutApi.Ingredients.StockLocation

  @warehouse "Warehouse"
  @on_site "On-site"

  # §8.3: the ingredient types that count as need, in the screen's order.
  @types [
    {"grains", "Grains"},
    {"hops", "Hops"},
    {"sugars", "Sugars and Extracts"},
    {"fruits", "Fruits"},
    {"spices", "Spices & Flavorings"},
    {"water_salts", "Water Salts"},
    {"process_aids", "Process Aids"}
  ]

  ## The list

  @doc "Every location, active or not, by position then id."
  def list do
    Repo.all(from(l in StockLocation, order_by: [l.position, l.id]))
  end

  @doc "The active locations, by position then id."
  def active, do: Enum.filter(list(), & &1.active)

  def get!(id), do: Repo.get!(StockLocation, id)

  @doc "Add a location (`name`) at the end, active. It starts unticked for every type (L12)."
  def create(attrs) do
    write(fn ->
      position = (Repo.one(from(l in StockLocation, select: max(l.position))) || 0) + 1
      name_free!(attrs["name"], nil)

      %StockLocation{}
      |> StockLocation.changeset(%{name: attrs["name"], position: position, active: true})
      |> Repo.insert()
      |> ok_or_rollback()
    end)
  end

  @doc """
  Rename (`name`) or deactivate / reactivate (`active`) a location. A
  location holding stock can't be deactivated, and the last active one
  stays.
  """
  def update(%StockLocation{} = location, attrs) do
    write(fn ->
      location = Repo.get!(StockLocation, location.id)
      changes = Map.take(attrs, ["name", "active"])
      if Map.has_key?(changes, "name"), do: name_free!(changes["name"], location.id)

      if changes["active"] in [false, "false"] and location.active do
        if Repo.aggregate(from(l in StockLocation, where: l.active), :count) <= 1,
          do: Repo.rollback(refusal("At least one location stays active"))

        case stocked_lots(location.id) do
          [] ->
            :ok

          lots ->
            Repo.rollback(
              refusal(
                "#{location.name} still holds stock (#{lot_list(lots)}). " <>
                  "Move or use it before you deactivate the location."
              )
            )
        end
      end

      location
      |> StockLocation.changeset(changes)
      |> Repo.update()
      |> ok_or_rollback()
    end)
  end

  # Unique in any case among all rows, a sentence before the index refuses.
  defp name_free!(name, except_id) when is_binary(name) do
    trimmed = String.trim(name)

    taken =
      Repo.one(
        from(l in StockLocation,
          where: fragment("? = ? COLLATE NOCASE", l.name, ^trimmed),
          select: l.name,
          limit: 1
        )
      )

    taken_id =
      taken &&
        Repo.one(from(l in StockLocation, where: l.name == ^taken, select: l.id, limit: 1))

    if (trimmed != "" and taken) && taken_id != except_id,
      do: Repo.rollback(refusal("There's already a location named #{taken}"))
  end

  defp name_free!(_name, _except_id), do: :ok

  @doc "Put the locations in the order of `ids` (every location, once)."
  def reorder(ids) when is_list(ids) do
    write(fn ->
      all = Repo.all(from(l in StockLocation, select: l.id))
      given = Enum.map(ids, &RockcutApi.Ids.parse(to_string(&1)))

      if Enum.sort(given) != Enum.sort(all) or Enum.uniq(given) != given,
        do: Repo.rollback({:invalid, %{ids: ["must list every location once"]}})

      given
      |> Enum.with_index(1)
      |> Enum.each(fn {id, position} ->
        Repo.update_all(from(l in StockLocation, where: l.id == ^id), set: [position: position])
      end)

      list()
    end)
  end

  def reorder(_), do: {:error, {:invalid, %{ids: ["must list every location once"]}}}

  # The lots with stock in a location: "lot L-1 (Rahr 2-Row)", by product then lot.
  defp stocked_lots(location_id) do
    from(m in Movement,
      join: l in IngredientLot,
      on: l.id == m.lot_id,
      left_join: p in Product,
      on: p.id == l.product_id,
      where: m.location_id == ^location_id,
      group_by: l.id,
      having: fragment("abs(sum(?)) > 0.000001", m.quantity),
      order_by: [l.product_id, l.lot_number, l.id],
      select: {l.id, l.lot_number, p.id}
    )
    |> Repo.all()
  end

  defp lot_list(lots) do
    names =
      lots
      |> Enum.map(fn {_id, _number, product_id} -> product_id end)
      |> Enum.uniq()
      |> then(fn ids ->
        from(p in Product, where: p.id in ^ids, preload: [:manufacturer, :ingredient])
        |> Repo.all()
        |> Map.new(&{&1.id, RockcutApi.Ingredients.Products.display_name(&1)})
      end)

    lots
    |> Enum.map(fn {id, number, product_id} ->
      "lot #{number || "##{id}"}" <>
        if(names[product_id], do: " of #{names[product_id]}", else: "")
    end)
    |> oxford()
  end

  @doc "\"a\", \"a and b\", \"a, b, and c\"."
  def oxford([one]), do: one
  def oxford([a, b]), do: "#{a} and #{b}"
  def oxford(list), do: Enum.join(Enum.drop(list, -1), ", ") <> ", and " <> List.last(list)

  ## Defaults

  @doc "Decision 11, L11: the default location's name for a category key."
  def default_name_for_key(key) when key in ["grains", "hops"], do: @warehouse
  def default_name_for_key(_key), do: @on_site

  @doc "The default location's id for a category key (see the moduledoc's fallback)."
  def default_id_for_key(key) do
    name = default_name_for_key(key)

    Repo.one(
      from(l in StockLocation,
        where: l.active and fragment("? = ? COLLATE NOCASE", l.name, ^name),
        select: l.id,
        limit: 1
      )
    ) || first_active_id()
  end

  @doc "The default location for a lot (struct or id), by its ingredient's category."
  def default_id_for_lot(%IngredientLot{ingredient_id: ingredient_id}),
    do: default_id_for_key(Catalog.ingredient_key(ingredient_id))

  def default_id_for_lot(lot_id),
    do: default_id_for_lot(Repo.get!(IngredientLot, lot_id))

  @doc "The default location for a product (id), by its ingredient's category."
  def default_id_for_product(product_id), do: default_id_for_key(Catalog.product_key(product_id))

  defp first_active_id do
    Repo.one(
      from(l in StockLocation,
        where: l.active,
        order_by: [l.position, l.id],
        select: l.id,
        limit: 1
      )
    )
  end

  @doc """
  A location id given in a write: `{:ok, id}` for an active location, a
  sentence when it's unknown or inactive, `{:ok, nil}` when none was given.
  """
  def given(value) do
    case value do
      v when v in [nil, ""] ->
        {:ok, nil}

      v ->
        case RockcutApi.Ids.parse(to_string(v)) do
          id when is_integer(id) ->
            case Repo.get(StockLocation, id) do
              %StockLocation{active: true} -> {:ok, id}
              %StockLocation{name: name} -> {:error, refusal("#{name} isn't in use")}
              nil -> {:error, {:invalid, %{location_id: ["does not exist"]}}}
            end

          _ ->
            {:error, {:invalid, %{location_id: ["does not exist"]}}}
        end
    end
  end

  ## On hand per location

  @doc "`%{lot_id => %{location_id => on_hand}}` for `lot_ids` (a lot with no movements: `%{}`)."
  def on_hand(lot_ids) do
    sums =
      from(m in Movement,
        where: m.lot_id in ^lot_ids,
        select: {m.lot_id, m.location_id, m.quantity}
      )
      |> Repo.all()
      |> Enum.reduce(%{}, fn {lot, loc, q}, acc ->
        Map.update(acc, lot, %{loc => q}, &Map.update(&1, loc, q, fn s -> Decimal.add(s, q) end))
      end)

    Map.new(lot_ids, &{&1, Map.get(sums, &1, %{})})
  end

  @doc "A lot's on hand at one location (0 when none)."
  def on_hand_at(lot_id, location_id),
    do: on_hand([lot_id]) |> Map.fetch!(lot_id) |> Map.get(location_id, Decimal.new(0))

  @doc """
  `%{location_id => on_hand}` as the JSON's `on_hand_by_location`: the
  locations with stock (not 0), by position: `[%{location_id, name, on_hand}]`.
  """
  def rows(by_location, locations \\ nil) do
    locations = locations || list()

    for l <- locations,
        q = Map.get(by_location, l.id),
        q != nil and not Decimal.eq?(q, 0),
        do: %{location_id: l.id, name: l.name, on_hand: q}
  end

  @doc "Sum several `%{location_id => q}` maps."
  def add(maps) do
    Enum.reduce(maps, %{}, fn m, acc ->
      Map.merge(acc, m, fn _k, a, b -> Decimal.add(a, b) end)
    end)
  end

  @doc """
  The location ids of `by_location` with stock, most first (ties: lowest
  position). Only for stock coming **onto** a lot by hand ("where most of the
  lot is"); draws use `draw_order/5`.
  """
  def most_first(by_location, positions) do
    by_location
    |> Enum.filter(fn {_, q} -> Decimal.gt?(q, 0) end)
    |> Enum.sort_by(fn {id, q} -> {Decimal.negate(q), Map.get(positions, id, 0), id} end, fn
      {a, p, i}, {b, q, j} ->
        case Decimal.compare(a, b) do
          :lt -> true
          :gt -> false
          :eq -> {p, i} <= {q, j}
        end
    end)
    |> Enum.map(&elem(&1, 0))
  end

  @doc """
  D67 lead decisions 1 item 7: **the one draw order** for a product's (or a
  hop variety + form's, or a salt's) stock. Planned need, the not-ready
  flag, `Inventory.allocate/4` (Record movement's Oldest first, D66's brew
  day) and Record movement's default location all use it.

  `lot_ids` are the lots in age order (received date, then id; hops: the
  use order), `stock` is `%{lot_id => %{location_id => on_hand}}`,
  `available` the location ids ready to use for the ingredient type (a
  MapSet), `preferred` a line's lot preference (or nil). Each **piece** (a
  lot in a location, with stock above 0) is drawn in this order:

    1. the preferred lot's pieces first, when it has stock anywhere (a piece
       not available still gets the not-ready flag);
    2. then every piece in an available location before any piece that
       isn't;
    3. within each group, the oldest lot first (its place in `lot_ids`);
    4. within a lot, the smallest share first, to use up small portions;
       ties go to the location listed first (position, then id).

  The preferred lot's own pieces follow 2 and 4. Returns `[{lot_id,
  location_id}]`.
  """
  def draw_order(lot_ids, stock, available, positions, preferred \\ nil) do
    rank = lot_ids |> Enum.with_index() |> Map.new()

    pieces =
      for lot <- lot_ids,
          {loc, q} <- Map.get(stock, lot, %{}),
          Decimal.gt?(q, 0),
          do: {lot, loc, q}

    {mine, rest} = Enum.split_with(pieces, fn {lot, _, _} -> lot == preferred end)

    key = fn {lot, loc, q} ->
      {piece_group(loc, available), rank[lot], q, Map.get(positions, loc, 0), loc}
    end

    # The preferred lot ranks as if it were the oldest.
    mine_key = fn {_lot, loc, q} ->
      {piece_group(loc, available), 0, q, Map.get(positions, loc, 0), loc}
    end

    sorted_pieces(mine, mine_key) ++ sorted_pieces(rest, key)
  end

  defp piece_group(loc, available), do: if(MapSet.member?(available, loc), do: 0, else: 1)

  defp sorted_pieces(pieces, key) do
    pieces
    |> Enum.sort(fn a, b -> key_le(key.(a), key.(b)) end)
    |> Enum.map(fn {lot, loc, _q} -> {lot, loc} end)
  end

  # Tuples of {group, rank, Decimal share, position, id}: Decimals compared as numbers.
  defp key_le({g1, r1, q1, p1, i1}, {g2, r2, q2, p2, i2}) do
    cond do
      {g1, r1} != {g2, r2} -> {g1, r1} < {g2, r2}
      not Decimal.eq?(q1, q2) -> Decimal.lt?(q1, q2)
      true -> {p1, i1} <= {p2, i2}
    end
  end

  @doc """
  The location ids ready to use for an ingredient type key (`readiness/0`'s
  `available`), as a MapSet; none for a type without settings.
  """
  def available_ids(readiness, type_key) do
    case Enum.find(readiness.types, &(&1.key == type_key)) do
      %{available: ids} -> MapSet.new(ids)
      nil -> MapSet.new()
    end
  end

  @doc "`%{location_id => position}`."
  def positions, do: Map.new(list(), &{&1.id, &1.position})

  ## Ready to use (§8.3)

  def types, do: @types

  @doc """
  The settings: `%{locations: active, types: [%{key, label, lead_days,
  available: [location_id]}]}`. A location with no row is unticked (L12).
  """
  def readiness do
    locations = active()
    active_ids = MapSet.new(locations, & &1.id)

    available =
      from(r in LocationReadiness, where: r.available, select: {r.category_key, r.location_id})
      |> Repo.all()
      |> Enum.filter(fn {_, id} -> MapSet.member?(active_ids, id) end)
      |> Enum.group_by(&elem(&1, 0), &elem(&1, 1))

    lead =
      Map.new(Repo.all(CategorySetting), &{&1.category_key, &1.lead_days})

    %{
      locations: locations,
      types:
        for {key, label} <- @types do
          %{
            key: key,
            label: label,
            lead_days: Map.get(lead, key, 1),
            available:
              Enum.filter(Enum.map(locations, & &1.id), &(&1 in Map.get(available, key, [])))
          }
        end
    }
  end

  @doc """
  Replace the settings: `types: [%{key, lead_days, available: [location_id]}]`,
  any of the types (each one given is replaced whole). Lead time 0–14 whole
  days; only active locations.
  """
  def update_readiness(%{"types" => types}) when is_list(types) do
    keys = Enum.map(@types, &elem(&1, 0))
    active_ids = MapSet.new(active(), & &1.id)

    write(fn ->
      for t <- types do
        t = if is_map(t), do: t, else: Repo.rollback({:invalid, %{types: ["is invalid"]}})
        key = t["key"]

        unless key in keys,
          do: Repo.rollback({:invalid, %{types: ["#{inspect(key)} isn't a type"]}})

        label = @types |> List.keyfind(key, 0) |> elem(1)

        days =
          case t["lead_days"] do
            d when is_integer(d) and d in 0..14 -> d
            _ -> Repo.rollback(refusal("The lead time for #{label} must be 0 to 14 days"))
          end

        ids =
          case t["available"] do
            list when is_list(list) ->
              Enum.map(list, fn v ->
                id = RockcutApi.Ids.parse(to_string(v))

                if MapSet.member?(active_ids, id),
                  do: id,
                  else: Repo.rollback({:invalid, %{available: ["isn't an active location"]}})
              end)

            _ ->
              Repo.rollback({:invalid, %{available: ["list the locations ticked"]}})
          end

        now = DateTime.truncate(DateTime.utc_now(), :second)

        Repo.insert!(
          %CategorySetting{category_key: key, lead_days: days, inserted_at: now, updated_at: now},
          on_conflict: [set: [lead_days: days, updated_at: now]],
          conflict_target: :category_key
        )

        for id <- MapSet.to_list(active_ids) do
          Repo.insert!(
            %LocationReadiness{
              category_key: key,
              location_id: id,
              available: id in ids,
              inserted_at: now,
              updated_at: now
            },
            on_conflict: [set: [available: id in ids, updated_at: now]],
            conflict_target: [:category_key, :location_id]
          )
        end
      end

      readiness()
    end)
  end

  def update_readiness(_), do: {:error, {:invalid, %{types: ["list the types"]}}}

  ## Helpers

  defp write(fun), do: Repo.transaction(fun, mode: :immediate)

  defp ok_or_rollback({:ok, record}), do: record
  defp ok_or_rollback({:error, changeset}), do: Repo.rollback(changeset)

  defp refusal(message), do: {:invalid, %{base: [message]}}
end
