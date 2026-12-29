defmodule RockcutApi.Recipes.CalcInput do
  @moduledoc """
  D68 plan "Calculations first, and alone": builds `RockcutApi.Recipes.Calc`'s
  input map for a version from the database. Read-only: no lot is reserved
  or moved (§5.7).

  **Expected lots** (§5.7, §2.27, §14 A6), on each line as `expected`:

    * **Grain, sugar and fruit:** the product's oldest received lot with
      stock (received date, then id; a lot without a date is the oldest).
      Its own extract % FGDB, moisture, color and Brix are used over the
      product's standard specs where the lot has them.
    * **Hops:** the hop's use order for the line's form (D63, across makers),
      lots with stock only. The line takes from the first, spilling into the
      next; its alpha is the weighted alpha of what it takes. `short` when
      the lots with stock don't cover the amount. With no stock at all the
      alpha is the first lot in use order's (used up), else the middle of
      the products' alpha range, else none.
    * **A lot preference** wins while that lot has stock (a hop spills from
      it into the use order); when it has none the line goes back to the
      usual rule and `preference` says `"used_up"`.

  Expired lots are never expected. `expected` is
  `%{lots: [%{id, lot_number, lb}], preferred_lot_id, preference, short}`
  (`preference`: nil, `"used"` or `"used_up"`; `lb` is what's taken in the
  product's unit).
  """
  import Ecto.Query

  alias RockcutApi.{BrewerySettings, Repo}
  alias RockcutApi.Brewing.IngredientLot
  alias RockcutApi.Ingredients.{Catalog, Inventory, Ions, Product, UseOrder}
  alias RockcutApi.Recipes.{Calc, Line, Version}

  @doc "Calc's input for a version (an id or a `%Version{}`)."
  def build(%Version{} = version) do
    version =
      Repo.preload(version, [
        :salts,
        recipe: [brand: :category],
        lines:
          {from(l in Line, order_by: [l.section, l.position, l.id]),
           [:ingredient, product: [:ingredient, feature_values: :feature_type]]}
      ])

    %{
      version: Map.from_struct(version),
      brand: brand(version.recipe.brand),
      settings: settings(BrewerySettings.get()),
      lines: Enum.map(version.lines, &line/1),
      salts: salts(version.salts)
    }
  end

  def build(id), do: build(Repo.get!(Version, id))

  @doc "Calc's `settings` from the Brewery settings row."
  def settings(s) do
    numbers =
      ~w(boil_temp_f evaporation_bbl_per_hr pellet_factor first_wort_factor ibu_tolerance
         hop_stand_temp_f
         hop_stand_cooling_min hop_stand_whirl_min hop_stand_rest_min whirlpool_whirl_min
         whirlpool_rest_min whirlfloc_tablets_per_bbl clarity_ferm_ml_per_plato_bbl
         zinc_g_per_bbl pitch_rate slurry_billion_cells_per_ml slurry_density_lb_per_gal)a

    numbers
    |> Map.new(&{&1, Map.fetch!(s, &1)})
    |> Map.put(:ibu_equation, s.ibu_equation)
    |> Map.put(
      :water,
      Map.new(~w(ca mg na co3 hco3 so4 cl), &{&1, Map.fetch!(s, :"water_#{&1}_ppm")})
    )
  end

  defp brand(brand) do
    brand
    |> Map.take(
      ~w(target_ibu target_abv target_srm target_eog attenuation_typical_pct knockout_temp_f whirlpool_min
         hop_stand_min)a
    )
    |> Map.put(:category_knockout_temp_f, brand.category && brand.category.knockout_temp_f)
    |> Map.put(:category_name, brand.category && brand.category.name)
  end

  defp salts(salts) do
    ions = Ions.by_ingredient(Enum.map(salts, & &1.ingredient_id))

    Enum.map(salts, fn s ->
      by_key = Map.get(ions, s.ingredient_id, %{})

      %{
        ingredient_id: s.ingredient_id,
        mash_oz: s.mash_oz,
        lauter_oz: s.lauter_oz,
        kettle_oz: s.kettle_oz,
        ions:
          Map.new(by_key, fn {key, v} -> {String.replace_suffix(key, "_ppm_per_g_gal", ""), v} end)
      }
    end)
  end

  ## Lines

  defp line(%Line{} = l) do
    base =
      l
      |> Map.take(~w(id section amount unit use minutes bittering auto pitch_rate form)a)

    Map.merge(base, by_section(l))
  end

  defp by_section(%Line{section: "grist", product: %Product{} = p} = l) do
    expected = product_lots(p.id, l.preferred_lot_id)
    lot = first_lot(expected)

    %{
      extract_fgdb: spec(lot, p, "extract_fgdb"),
      moisture_pct: spec(lot, p, "moisture_pct"),
      color_lovibond: spec(lot, p, "color_lovibond"),
      expected: public(expected)
    }
  end

  defp by_section(%Line{section: "sugar", product: %Product{} = p} = l) do
    expected = product_lots(p.id, l.preferred_lot_id)
    lot = first_lot(expected)

    p
    |> sugar_specs(lot)
    |> Map.merge(%{color_lovibond: spec(lot, p, "color_lovibond"), expected: public(expected)})
  end

  defp by_section(%Line{section: section, ingredient_id: id, form: form} = l)
       when section in ["hop_brew_day", "hop_dry"] and is_integer(id) do
    need = Calc.to_lb(l.amount, l.unit || "lb") || 0.0
    hop_lots(id, form, need, l.preferred_lot_id)
  end

  defp by_section(%Line{section: "process_aid", product: %Product{ingredient: i}}),
    do: %{aid: aid(i && i.name)}

  defp by_section(_line), do: %{}

  @doc """
  A sugar or fruit product's specs as Calc counts its extract (§5.2):
  `kind` ("fruit" or "sugar"), `extract_pct` (FGDB), `brix` (the lot's,
  else the product's typical) and `brix_typical`, on `lot` (nil: the
  product's own). `product` and `lot` need `feature_values: :feature_type`.
  D69 Stop 5's `Fermentation.Og` reads a checked addition's extract with it.
  """
  def sugar_specs(%Product{} = p, lot) do
    fruit? = Catalog.product_key(p.id) == "fruits"
    lot_brix = lot_value(lot, "brix")
    {brix, typical?} = if lot_brix, do: {lot_brix, false}, else: {typical(p, "brix"), fruit?}

    %{
      kind: if(fruit?, do: "fruit", else: "sugar"),
      extract_pct: spec(lot, p, "extract_fgdb"),
      brix: brix,
      brix_typical: typical? and not is_nil(brix)
    }
  end

  @doc """
  §5.10: which rate a process aid follows, by its ingredient's name (any
  case, anywhere in it: "[SEED] Whirlfloc" too):
  `"whirlfloc"`, `"clarity_ferm"`, `"zinc"`, `"amylo"`, or nil.
  """
  def aid(nil), do: nil

  def aid(name) do
    name = String.downcase(name)

    cond do
      String.contains?(name, "whirlfloc") -> "whirlfloc"
      String.contains?(name, "clarity ferm") -> "clarity_ferm"
      String.contains?(name, "zinc") -> "zinc"
      String.contains?(name, "amylo") -> "amylo"
      true -> nil
    end
  end

  ## Grain, sugar and fruit lots

  @doc """
  The expected lot of a product: the preferred lot while it has stock, else
  the oldest received with stock. `%{lots, preferred_lot_id, preference,
  short}` (the lots loaded with their features).
  """
  def product_lots(product_id, preferred_lot_id) do
    # D66 Stop 5: once per batch page (`ReadMemo`).
    RockcutApi.ReadMemo.fetch({:product_lots, product_id, preferred_lot_id}, fn ->
      read_product_lots(product_id, preferred_lot_id)
    end)
  end

  defp read_product_lots(product_id, preferred_lot_id) do
    # D74 Stop 4: from the read's lot pool when one is loaded (`LotPool`).
    lots =
      case RockcutApi.Ingredients.LotPool.by_product(product_id) do
        nil ->
          from(l in IngredientLot,
            where: l.product_id == ^product_id and l.status != "expired",
            preload: [feature_values: :feature_type]
          )
          |> Repo.all()
          |> Inventory.put_on_hand()

        pooled ->
          Enum.filter(pooled, &(&1.status != "expired"))
      end

    stocked =
      lots
      |> Enum.filter(&Decimal.gt?(&1.on_hand, 0))
      |> Enum.sort_by(&{received(&1), &1.id})

    {lots, preference} = prefer(stocked, preferred_lot_id)

    %{
      lots: Enum.take(lots, 1) |> Enum.map(&Map.put(&1, :take, nil)),
      preferred_lot_id: preferred_lot_id,
      preference: preference,
      short: lots == []
    }
  end

  ## Hop lots

  @doc """
  §2.27: a hop line's lots and alpha for `need_lb` of `ingredient_id` in
  `form`. `%{alpha_pct, expected}`.
  """
  def hop_lots(ingredient_id, form, need_lb, preferred_lot_id) do
    in_order =
      RockcutApi.ReadMemo.fetch({:use_order, ingredient_id, form}, fn ->
        UseOrder.use_order(ingredient_id, form)
      end)

    stocked =
      Enum.filter(in_order, &(&1.status != "expired" and Decimal.gt?(&1.on_hand, 0)))

    {ordered, preference} = prefer(stocked, preferred_lot_id)
    {taken, left} = take(ordered, need_lb)

    alpha =
      case weighted_alpha(taken) do
        nil -> fallback_alpha(ordered, in_order, ingredient_id, form)
        a -> a
      end

    %{
      alpha_pct: alpha,
      expected: %{
        lots:
          Enum.map(taken, fn {lot, lb} -> %{id: lot.id, lot_number: lot.lot_number, lb: lb} end),
        preferred_lot_id: preferred_lot_id,
        preference: preference,
        short: left > 1.0e-9 or ordered == []
      }
    }
  end

  # Take `need` lb from the lots in order; {[{lot, lb}], lb still needed}.
  # Nothing needed (a blank amount) takes nothing but the first lot (its alpha).
  defp take([], need), do: {[], need}
  defp take([first | _], need) when need <= 0, do: {[{first, 0.0}], 0.0}

  defp take(lots, need) do
    Enum.reduce_while(lots, {[], need}, fn lot, {acc, left} ->
      have = Decimal.to_float(lot.on_hand)
      lb = min(have, left)
      acc = [{lot, lb} | acc]
      if left - lb <= 1.0e-9, do: {:halt, {acc, 0.0}}, else: {:cont, {acc, left - lb}}
    end)
    |> then(fn {acc, left} -> {Enum.reverse(acc), left} end)
  end

  defp weighted_alpha([]), do: nil

  defp weighted_alpha([{lot, lb}]) when lb == 0.0, do: lot_value(lot, "alpha_acid_pct")

  defp weighted_alpha(taken) do
    with_alpha = for {lot, lb} <- taken, a = lot_value(lot, "alpha_acid_pct"), do: {a, lb}
    total = with_alpha |> Enum.map(&elem(&1, 1)) |> Enum.sum()

    cond do
      with_alpha == [] -> nil
      total == 0 -> elem(hd(with_alpha), 0)
      true -> Enum.reduce(with_alpha, 0.0, fn {a, lb}, acc -> acc + a * lb end) / total
    end
  end

  defp fallback_alpha(ordered, in_order, ingredient_id, form) do
    Enum.find_value(ordered ++ in_order, &lot_value(&1, "alpha_acid_pct")) ||
      product_alpha(ingredient_id, form)
  end

  # The middle of the hop's products' alpha range, for the form.
  defp product_alpha(ingredient_id, form) do
    RockcutApi.ReadMemo.fetch({:product_alpha, ingredient_id, form}, fn ->
      read_product_alpha(ingredient_id, form)
    end)
  end

  defp read_product_alpha(ingredient_id, form) do
    from(p in Product,
      where: p.ingredient_id == ^ingredient_id and p.form == ^form,
      preload: [feature_values: :feature_type]
    )
    |> Repo.all()
    |> Enum.find_value(&typical(&1, "alpha_acid_pct"))
  end

  ## Shared

  # The preferred lot first while it has stock; else the usual order and
  # "used_up". {lots, preference}.
  defp prefer(lots, nil), do: {lots, nil}

  defp prefer(lots, preferred_id) do
    case Enum.split_with(lots, &(&1.id == preferred_id)) do
      {[preferred], rest} -> {[preferred | rest], "used"}
      {[], lots} -> {lots, "used_up"}
    end
  end

  defp first_lot(%{lots: [lot | _]}), do: lot
  defp first_lot(_), do: nil

  # The lot's value for `key`, else the product's standard.
  defp spec(lot, product, key), do: lot_value(lot, key) || product_value(product, key)

  defp lot_value(%IngredientLot{feature_values: values}, key) when is_list(values),
    do: find_value(values, key, :value)

  defp lot_value(_lot, _key), do: nil

  defp product_value(%Product{feature_values: values}, key) when is_list(values),
    do: find_value(values, key, :value)

  defp product_value(_product, _key), do: nil

  # A range's middle; one end when the other is blank.
  defp typical(%Product{feature_values: values}, key) when is_list(values) do
    case Enum.find(values, &(&1.feature_type.key == key)) do
      nil -> nil
      %{value: nil, value_high: nil} -> nil
      %{value: low, value_high: nil} -> Decimal.to_float(low)
      %{value: nil, value_high: high} -> Decimal.to_float(high)
      %{value: low, value_high: high} -> (Decimal.to_float(low) + Decimal.to_float(high)) / 2
    end
  end

  defp typical(_product, _key), do: nil

  defp find_value(values, key, field) do
    case Enum.find(values, &(&1.feature_type.key == key)) do
      %{^field => %Decimal{} = d} -> Decimal.to_float(d)
      _ -> nil
    end
  end

  defp received(%{received_date: nil}), do: 0
  defp received(%{received_date: date}), do: Date.to_gregorian_days(date)

  # What a screen needs of the expected lots (no structs).
  defp public(%{lots: lots} = expected) do
    %{
      expected
      | lots:
          Enum.map(lots, fn lot ->
            %{id: lot.id, lot_number: lot.lot_number, lb: lot.take}
          end)
    }
  end
end
