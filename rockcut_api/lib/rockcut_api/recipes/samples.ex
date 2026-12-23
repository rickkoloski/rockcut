defmodule RockcutApi.Recipes.Samples do
  @moduledoc """
  D68 Stop 1: two **made-up** recipes, A and B, with made-up specs (never
  Rockcut's; spec §11). `RockcutApi.Recipes.CalcTest` checks `Recipes.Calc`
  against numbers worked by hand from these values, and Stop 2 seeds them
  as the `[SEED]` recipes. Change a value here and the hand-worked numbers
  in that test must be worked again.

    * **A** (a pale ale): single infusion, boil hops only, one kettle sugar,
      no bittering line, two salts.
    * **B** (a fruited IPA): three-step mash, a whirlpool and a hop stand, a
      fermenter fruit with a blank Brix (the product's typical), auto
      Whirlfloc and Clarity Ferm, a bittering line, a dry hop, water to
      fermenter, a recipe knockout override.

  `calc_input/1` is Calc's input for one, with the Brewery settings at the
  values they start at (`settings/0`). `build!/3` makes one in the database
  (brand, catalog rows with the samples' specs, the recipe through
  `Recipes`, published 1.0; A also gets a draft "Draft 1"): `Seeds.Synthetic`
  makes the `[SEED]` recipes with it, and the API tests their own.
  """
  import Ecto.Query

  alias RockcutApi.{Recipes, Repo}
  alias RockcutApi.Brewing.{Ingredient, IngredientCategory}
  alias RockcutApi.Ingredients.{FeatureType, IngredientFeatureValue, Product, ProductFeatureValue}
  alias RockcutApi.Recipes.{Step, Version}

  @doc "The Brewery settings' starting values (D63 + D68), as Calc's `settings`."
  def settings do
    %{
      boil_temp_f: 202,
      evaporation_bbl_per_hr: 0.23,
      pellet_factor: 1.1,
      first_wort_factor: 1.1,
      ibu_equation: "modified_tinseth",
      ibu_tolerance: 2.0,
      hop_stand_temp_f: 170,
      hop_stand_cooling_min: 15,
      hop_stand_whirl_min: 20,
      hop_stand_rest_min: 20,
      whirlpool_whirl_min: 20,
      whirlpool_rest_min: 20,
      whirlfloc_tablets_per_bbl: 2,
      clarity_ferm_ml_per_plato_bbl: 1.3333,
      zinc_g_per_bbl: 0.09375,
      pitch_rate: 1.5,
      slurry_billion_cells_per_ml: 1.0,
      slurry_density_lb_per_gal: 8.8,
      water: %{"ca" => 20, "mg" => 3, "na" => 4, "co3" => 0, "hco3" => 18, "so4" => 2, "cl" => 3}
    }
  end

  @doc "Recipe A or B (`:a`, `:b`): brand, version, lines, steps and salts, with their made-up specs."
  def recipe(:a) do
    %{
      brand: %{
        name: "Sample Trail Pale",
        category: "Ale",
        target_ibu: 40,
        attenuation_low_pct: 75,
        attenuation_typical_pct: 78,
        attenuation_high_pct: 81
      },
      name: "Sample Trail Pale",
      version: %{
        target_yield_bbl: 7,
        fermenter_loss_bbl: 0.5,
        water_to_fermenter_bbl: 0,
        kettle_loss_bbl: 0.21,
        mash_efficiency_pct: 75.0,
        boil_min: 60,
        ferm_temp_f: 66
      },
      lines: [
        grain(1, "Sample 2-Row", 380, 80.0, 4.0, 1.8),
        grain(2, "Sample Crystal 40", 20, 75.0, 5.0, 40),
        %{
          id: 3,
          section: "sugar",
          product: "Sample Dextrose",
          kind: "sugar",
          amount: 20,
          unit: "lb",
          use: "kettle",
          minutes: 15,
          extract_pct: 91.3,
          color_lovibond: 0
        },
        hop(4, "Sample Columbus", "T90 Pellet", 1.5, 15.0, "boil", 60),
        hop(5, "Sample Cascade", "T90 Pellet", 2.0, 6.0, "boil", 10),
        %{id: 6, section: "yeast", product: "Sample Ale Yeast", use: "pitch"}
      ],
      steps: [
        %{type: "infusion_rest", temp_f: 152, minutes: 60},
        %{type: "vorlauf", minutes: 15},
        %{type: "lauter", minutes: 90}
      ],
      salts: [
        salt("Sample Gypsum", 4, %{"ca" => 61.5, "so4" => 147.4}),
        salt("Sample Calcium Chloride", 2, %{"ca" => 72.0, "cl" => 127.4})
      ]
    }
  end

  def recipe(:b) do
    %{
      brand: %{
        name: "Sample Bramble IPA",
        category: "Ale",
        target_ibu: 55,
        attenuation_low_pct: 77,
        attenuation_typical_pct: 80,
        attenuation_high_pct: 83
      },
      name: "Sample Bramble IPA",
      version: %{
        target_yield_bbl: 7,
        fermenter_loss_bbl: 0.5,
        water_to_fermenter_bbl: 0.2,
        kettle_loss_bbl: 0.21,
        mash_efficiency_pct: 72.5,
        boil_min: 90,
        ferm_temp_f: 64,
        knockout_temp_f: 64
      },
      lines: [
        grain(1, "Sample Pilsner", 360, 81.0, 4.5, 1.6),
        grain(2, "Sample Munich", 30, 79.0, 4.0, 9.0),
        %{
          id: 3,
          section: "sugar",
          product: "Sample Raspberry Purée",
          kind: "fruit",
          amount: 50,
          unit: "lb",
          use: "fermenter",
          day: 5,
          # Blank on the lot: the product's typical (8–12 °Bx → 10).
          brix: 10.0,
          brix_typical: true
        },
        hop(4, "Sample Magnum", "T90 Pellet", 1.0, 13.0, "boil", 60) |> Map.put(:bittering, true),
        hop(5, "Sample Citra", "Cryo", 1.5, 24.0, "whirlpool", nil),
        hop(6, "Sample Mosaic", "Whole leaf", 2.0, 12.0, "hop_stand", nil),
        %{
          id: 7,
          section: "hop_dry",
          ingredient: "Sample Citra",
          form: "T90 Pellet",
          amount: 10,
          unit: "lb",
          day: 3,
          alpha_pct: 12.0
        },
        aid(8, "Sample Whirlfloc", "each", "kettle", "whirlfloc"),
        aid(9, "Sample Clarity Ferm", "mL", "fermenter", "clarity_ferm"),
        %{id: 10, section: "yeast", product: "Sample IPA Yeast", use: "pitch", pitch_rate: 1.0}
      ],
      steps: [
        %{type: "infusion_rest", temp_f: 122, minutes: 20},
        %{type: "mash_step", temp_f: 148, minutes: 40},
        %{type: "mash_step", temp_f: 162, minutes: 20},
        %{type: "vorlauf", minutes: 15},
        %{type: "lauter", minutes: 90}
      ],
      salts: []
    }
  end

  @doc "`Recipes.Calc`'s input for recipe A or B."
  def calc_input(which) do
    r = recipe(which)

    %{
      version: r.version,
      brand: Map.put(r.brand, :category_knockout_temp_f, 68),
      settings: settings(),
      lines: r.lines,
      salts: Enum.map(r.salts, &Map.drop(&1, [:ingredient]))
    }
  end

  defp grain(id, product, lb, fgdb, moisture, lovibond) do
    %{
      id: id,
      section: "grist",
      product: product,
      amount: lb,
      unit: "lb",
      use: "mash",
      extract_fgdb: fgdb,
      moisture_pct: moisture,
      color_lovibond: lovibond
    }
  end

  defp hop(id, ingredient, form, lb, alpha, use, minutes) do
    %{
      id: id,
      section: "hop_brew_day",
      ingredient: ingredient,
      form: form,
      amount: lb,
      unit: "lb",
      use: use,
      minutes: minutes,
      alpha_pct: alpha
    }
  end

  defp aid(id, product, unit, use, aid) do
    %{
      id: id,
      section: "process_aid",
      product: product,
      unit: unit,
      use: use,
      auto: true,
      aid: aid
    }
  end

  defp salt(ingredient, mash_oz, ions),
    do: %{ingredient: ingredient, mash_oz: mash_oz, lauter_oz: 0, kettle_oz: 0, ions: ions}

  ## Building one in the database

  @doc "Whether the catalog has every category the samples' lines need."
  def categories_ready?, do: Enum.all?(Map.values(category_ids()))

  @doc """
  Recipe `which` in the database, as `user`: a seasonal brand "<tag>
  <brand>", ingredients "<tag> <name>" with the samples' specs as product
  standards, one stocked lot per grain and hop product with the same specs
  (a hop's alpha range is low = high), and the recipe built
  and published 1.0 through `Recipes`. Recipe A also gets a draft "Draft 1".
  Options: `tag` (default "[SEED]"), `maker` (the manufacturer party grain,
  hops and yeast need). Answers `%{brand, recipe, published, draft}`.
  """
  def build!(which, user, opts) do
    tag = Keyword.get(opts, :tag, "[SEED]")
    maker = Keyword.fetch!(opts, :maker)
    keys = category_ids()
    r = recipe(which)

    {:ok, brand} =
      RockcutApi.Brewing.create_brand(
        r.brand
        |> Map.drop([:category])
        |> stringify()
        |> Map.merge(%{"name" => "#{tag} #{r.brand.name}", "status" => "seasonal"})
      )

    {:ok, recipe} = Recipes.create_recipe(%{"brand_id" => brand.id}, user)
    [draft] = recipe.versions
    id = draft.id
    lock = fn -> Repo.get!(Version, id).lock_version end
    w = fn fun -> {:ok, _} = fun.(%{"lock_version" => lock.()}) end

    w.(&Recipes.update_version(id, Map.merge(&1, stringify(r.version)), user))

    for step <- Repo.all(from(x in Step, where: x.version_id == ^id)),
        step.type in Step.mash_types(),
        do: w.(&Recipes.delete_step(id, step.id, &1, user))

    for step <- r.steps, do: w.(&Recipes.create_step(id, Map.merge(&1, stringify(step)), user))

    cache = :ets.new(:sample_ingredients, [:set, :private])

    for line <- r.lines do
      attrs =
        line
        |> Map.take([:section, :use, :minutes, :day, :bittering, :pitch_rate])
        |> Map.reject(fn {_, v} -> is_nil(v) end)
        |> stringify()
        |> Map.merge(line_names(line, keys, maker, tag, cache))
        |> then(fn a ->
          if line[:amount], do: Map.put(a, "amount_text", to_string(line.amount)), else: a
        end)

      w.(&Recipes.create_line(id, Map.merge(&1, attrs), user))
    end

    salts =
      for salt <- r.salts do
        ingredient = ingredient(salt.ingredient, keys["salt"], tag, cache)
        put_ions(ingredient, salt.ions)

        %{
          "ingredient_id" => ingredient.id,
          "mash_oz" => to_string(salt.mash_oz),
          "lauter_oz" => to_string(salt.lauter_oz),
          "kettle_oz" => to_string(salt.kettle_oz)
        }
      end

    if salts != [], do: w.(&Recipes.put_salts(id, Map.put(&1, "salts", salts), user))
    :ets.delete(cache)

    {:ok, published} = Recipes.publish(id, "minor", user, lock.())

    new_draft =
      if which == :a do
        {:ok, d} = Recipes.new_draft(published.id, %{"name" => "Draft 1"}, user)
        d
      end

    %{brand: brand, recipe: Recipes.get_recipe(recipe.id), published: published, draft: new_draft}
  end

  defp category_ids do
    top = fn key ->
      Repo.one(from(c in IngredientCategory, where: c.key == ^key, select: c.id))
    end

    consumables = top.("consumables")

    child = fn name ->
      consumables &&
        Repo.one(
          from(c in IngredientCategory,
            where: c.parent_id == ^consumables and fragment("lower(?)", c.name) == ^name,
            select: c.id,
            limit: 1
          )
        )
    end

    grains = top.("grains")

    grain_child =
      grains &&
        (Repo.one(
           from(c in IngredientCategory,
             where: c.parent_id == ^grains,
             order_by: c.sort_order,
             select: c.id,
             limit: 1
           )
         ) || grains)

    %{
      "grist" => grain_child,
      "sugar" => top.("sugars"),
      "fruit" => top.("fruits"),
      "hops" => top.("hops"),
      "process_aid" => child.("process aids"),
      "salt" => child.("water salts"),
      "yeast" => top.("yeast")
    }
  end

  defp stringify(map),
    do: Map.new(map, fn {k, v} -> {to_string(k), if(is_number(v), do: to_string(v), else: v)} end)

  # The line's product (or hop ingredient + form), made with the sample's specs.
  defp line_names(%{section: section} = line, keys, maker, tag, cache)
       when section in ["hop_brew_day", "hop_dry"] do
    hop = ingredient(line.ingredient, keys["hops"], tag, cache)
    alpha = dec(line.alpha_pct)
    p = product(hop, line.form, "lb", maker, [{"alpha_acid_pct", alpha, alpha}], cache)
    stock!(p, tag, [{"alpha_acid_pct", alpha}], {"box", 11, 55}, cache)
    %{"ingredient_id" => hop.id, "form" => line.form}
  end

  defp line_names(line, keys, maker, tag, cache) do
    {category, form, unit, made_by, features} =
      case line.section do
        "grist" ->
          {keys["grist"], nil, "lb", maker,
           [
             {"extract_fgdb", line.extract_fgdb, nil},
             {"moisture_pct", line.moisture_pct, nil},
             {"color_lovibond", line.color_lovibond, nil}
           ]}

        "sugar" ->
          if match?(%{kind: "fruit"}, line),
            do: {keys["fruit"], "Purée", "lb", nil, [{"brix", 8, 12}]},
            else:
              {keys["sugar"], "Dry", "lb", nil,
               [
                 {"extract_fgdb", line.extract_pct, nil},
                 {"color_lovibond", line.color_lovibond, nil}
               ]}

        "process_aid" ->
          {keys["process_aid"], if(line.unit == "each", do: "Tablet", else: "Liquid"), line.unit,
           nil, []}

        "yeast" ->
          {keys["yeast"], "Dry", "each", maker, []}
      end

    ingredient = ingredient(line.product, category, tag, cache)

    product =
      product(
        ingredient,
        form,
        unit,
        made_by,
        for({key, low, high} <- features, low != nil, do: {key, dec(low), high && dec(high)}),
        cache
      )

    if line.section == "grist" do
      stock!(
        product,
        tag,
        for({key, value, _} <- features, value != nil, do: {key, dec(value)}),
        {"sack", 55, 2200},
        cache
      )
    end

    %{"product_id" => product.id}
  end

  # Stop 2 fixes (3): one lot with stock for each grain and hop product,
  # its own specs the samples' (as the product's standard), so Calc's numbers
  # don't change and the Brew Log names a lot. Enough for both recipes.
  defp lot_ingredient_name(product), do: Repo.get!(Ingredient, product.ingredient_id).name

  defp stock!(product, tag, features, {pack, size, quantity}, cache) do
    case :ets.lookup(cache, {:lot, product.id}) do
      [{_, lot}] ->
        lot

      [] ->
        today = Date.utc_today()

        lot =
          RockcutApi.Ingredients.UseOrder.insert_lot!(%RockcutApi.Brewing.IngredientLot{
            ingredient_id: product.ingredient_id,
            product_id: product.id,
            # Named after the ingredient and form, never an id (stable across rebuilds).
            lot_number: lot_number(product, pack),
            received_date: today,
            crop_year: if(pack == "box", do: today.year - 1),
            pack_name: pack,
            pack_size: Decimal.new(size),
            status: "available"
          })

        for {key, value} <- features do
          Repo.insert!(%RockcutApi.Ingredients.LotFeatureValue{
            lot_id: lot.id,
            feature_type_id: Repo.get_by!(FeatureType, key: key).id,
            value: value
          })
        end

        Repo.insert!(%RockcutApi.Ingredients.Movement{
          lot_id: lot.id,
          location_id: RockcutApi.Ingredients.Locations.default_id_for_lot(lot.id),
          kind: "opening",
          quantity: Decimal.new(quantity),
          occurred_on: today,
          note: "#{tag} Opening amount"
        })

        :ets.insert(cache, {{:lot, product.id}, lot})
        lot
    end
  end

  # D72 Stop 6e lead decisions 1 (Matt, 2026-12-23): a hop lot's number shaped like a
  # real one, short enough for the Brew Log's Lot / AA cell: SMP-<variety>-24<form>
  # ("SMP-COL-2401"; 01 T90 Pellet, 02 Cryo, 03 Whole leaf, 04 Extract). The tag stays
  # off (the cleanup finds a lot by its tagged product). Grain lots keep the name.
  @hop_form_codes %{"T90 Pellet" => "01", "Cryo" => "02", "Whole leaf" => "03", "Extract" => "04"}

  defp lot_number(product, "box") do
    variety =
      product
      |> lot_ingredient_name()
      |> String.split(" ")
      |> List.last()
      |> String.slice(0, 3)
      |> String.upcase()

    "SMP-#{variety}-24#{Map.fetch!(@hop_form_codes, product.form)}"
  end

  defp lot_number(product, _pack),
    do: Enum.join(Enum.reject([lot_ingredient_name(product), product.form], &is_nil/1), " ")

  defp dec(n) when is_float(n), do: Decimal.from_float(n)
  defp dec(n) when is_integer(n), do: Decimal.new(n)

  defp ingredient(name, category_id, tag, cache) do
    case :ets.lookup(cache, {:ingredient, name}) do
      [{_, i}] ->
        i

      [] ->
        i = Repo.insert!(%Ingredient{name: "#{tag} #{name}", category_id: category_id})
        :ets.insert(cache, {{:ingredient, name}, i})
        i
    end
  end

  defp product(ingredient, form, unit, maker, features, cache) do
    case :ets.lookup(cache, {:product, ingredient.id, form}) do
      [{_, p}] ->
        p

      [] ->
        p =
          Repo.insert!(%Product{
            ingredient_id: ingredient.id,
            manufacturer_party_id: maker && maker.id,
            form: form,
            unit: unit
          })

        for {key, value, high} <- features do
          Repo.insert!(%ProductFeatureValue{
            product_id: p.id,
            feature_type_id: Repo.get_by!(FeatureType, key: key).id,
            value: value,
            value_high: high
          })
        end

        :ets.insert(cache, {{:product, ingredient.id, form}, p})
        p
    end
  end

  defp put_ions(ingredient, ions) do
    for {ion, value} <- ions do
      Repo.insert!(%IngredientFeatureValue{
        ingredient_id: ingredient.id,
        feature_type_id: Repo.get_by!(FeatureType, key: "#{ion}_ppm_per_g_gal").id,
        value: dec(value)
      })
    end
  end
end
