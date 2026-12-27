defmodule RockcutApiWeb.RecipeJSON do
  @moduledoc """
  D68 Stop 2: recipes, versions, lines, steps and salts as the API answers
  them. A version carries `calc` (spec §6.6, `Recipes.Calc`'s output),
  `based_on` (the version it was copied from, a draft's name or "1.0"),
  `based_on_published` (the nearest published version up that chain) and
  `latest_published` (lead decisions 2, Stop 2 fixes 2: the UI says "Based
  on 1.0; 1.1 has been published since" when `based_on_published` isn't
  `latest_published`). Stop 7c (gap 28): a base in another recipe (a copied
  recipe's first draft) carries `recipe: %{id, name}`.
  """
  import Ecto.Query, only: [from: 2]

  alias RockcutApi.Ingredients.Products
  alias RockcutApi.Recipes
  alias RockcutApi.Recipes.Version

  def list_item(%{recipe: r, in_use: in_use, drafts: drafts, last_changed_at: at} = item) do
    %{
      id: r.id,
      name: r.name,
      status: r.status,
      position: r.position,
      brand: %{id: r.brand.id, name: r.brand.name},
      in_use: ref(in_use),
      # D67 §4.2: the batch dialogs' Recipe picker (newest first, no drafts).
      published:
        Enum.map(
          Map.get(item, :published, []),
          &%{
            id: &1.id,
            label: Version.label(&1),
            display_label: Version.display_label(&1),
            target_yield_bbl: &1.target_yield_bbl && Decimal.to_float(&1.target_yield_bbl)
          }
        ),
      drafts: drafts,
      last_changed_at: at
    }
  end

  def recipe(r) do
    {drafts, published} = Enum.split_with(r.versions, &(&1.status == "draft"))

    %{
      id: r.id,
      name: r.name,
      status: r.status,
      position: r.position,
      brand: %{id: r.brand.id, name: r.brand.name},
      in_use: ref(Recipes.in_use(r.versions)),
      drafts:
        Enum.map(drafts, fn v ->
          %{
            id: v.id,
            name: v.name,
            based_on: ref(v.based_on, r.id),
            based_on_published: ref(Recipes.based_on_published(v), r.id),
            lock_version: v.lock_version,
            updated_at: v.updated_at,
            updated_by: person(v.updated_by)
          }
        end),
      published:
        Enum.map(published, fn v ->
          %{
            id: v.id,
            label: Version.label(v),
            # D67 §9.2: "1.2 · Citra short".
            name: v.name,
            display_label: Version.display_label(v),
            major: v.major,
            minor: v.minor,
            published_at: v.published_at,
            published_by: person(v.published_by)
          }
        end),
      # D67 §9.3: "1.2 deleted by …", newest first.
      notes: Enum.map(r.notes, &%{id: &1.id, text: &1.text, inserted_at: &1.inserted_at}),
      inserted_at: r.inserted_at,
      updated_at: r.updated_at
    }
  end

  @doc "A version, everything on it, and `calc`."
  def version(v) do
    brand = v.recipe.brand
    input = RockcutApi.Recipes.CalcInput.build(v)
    inputs = Map.new(input.lines, &{&1.id, &1})
    active_hops = active_hops(v.lines)

    %{
      id: v.id,
      recipe: %{
        id: v.recipe.id,
        name: v.recipe.name,
        status: v.recipe.status,
        brand: %{
          id: brand.id,
          name: brand.name,
          target_ibu: brand.target_ibu,
          target_abv: brand.target_abv,
          target_srm: brand.target_srm,
          target_eog: brand.target_eog,
          attenuation_low_pct: brand.attenuation_low_pct,
          attenuation_typical_pct: brand.attenuation_typical_pct,
          attenuation_high_pct: brand.attenuation_high_pct,
          knockout_temp_f: brand.knockout_temp_f,
          category: brand.category && %{id: brand.category.id, name: brand.category.name}
        }
      },
      status: v.status,
      label: Version.label(v),
      display_label: Version.display_label(v),
      name: v.name,
      major: v.major,
      minor: v.minor,
      based_on: ref(v.based_on, v.recipe_id),
      based_on_published: ref(Recipes.based_on_published(v), v.recipe_id),
      latest_published: ref(Recipes.in_use(v.recipe.versions)),
      lock_version: v.lock_version,
      target_yield_bbl: v.target_yield_bbl,
      fermenter_loss_bbl: v.fermenter_loss_bbl,
      water_to_fermenter_bbl: v.water_to_fermenter_bbl,
      kettle_loss_bbl: v.kettle_loss_bbl,
      mash_efficiency_pct: v.mash_efficiency_pct,
      boil_min: v.boil_min,
      ferm_temp_f: v.ferm_temp_f,
      knockout_temp_f: v.knockout_temp_f,
      whirlpool_min: v.whirlpool_min,
      hop_stand_min: v.hop_stand_min,
      notes: v.notes,
      published_at: v.published_at,
      published_by: person(v.published_by),
      updated_at: v.updated_at,
      updated_by: person(v.updated_by),
      lines: Enum.map(v.lines, &line(&1, Map.get(inputs, &1.id), active_hops)),
      steps: Enum.map(v.steps, &step/1),
      salts: Enum.map(v.salts, &salt/1),
      calc: RockcutApi.Recipes.Calc.calculate(input)
    }
  end

  # D68 Stop 7 (gap 18): the hop varieties + forms some active product has.
  defp active_hops(lines) do
    ids = for l <- lines, l.ingredient_id, uniq: true, do: l.ingredient_id

    from(p in RockcutApi.Ingredients.Product,
      where: p.ingredient_id in ^ids and p.active,
      select: {p.ingredient_id, p.form}
    )
    |> RockcutApi.Repo.all()
    |> MapSet.new()
  end

  # Gap 18: a line whose product (or hop variety + form) is no longer active.
  defp inactive?(%{product: %{active: active}}, _hops), do: not active

  defp inactive?(%{ingredient_id: id, form: form}, hops) when not is_nil(id),
    do: not MapSet.member?(hops, {id, form})

  defp inactive?(_, _), do: false

  defp line(l, input, active_hops) do
    %{
      id: l.id,
      section: l.section,
      position: l.position,
      product:
        l.product &&
          %{
            id: l.product.id,
            name: Products.display_name(l.product),
            # Stop 3: the editor's line name (the maker has its own column).
            short_name: Products.short_name(l.product),
            unit: l.product.unit,
            unit_label: Products.unit_label(l.product),
            form: l.product.form,
            ingredient_id: l.product.ingredient_id
          },
      ingredient: l.ingredient && %{id: l.ingredient.id, name: l.ingredient.name},
      form: l.form,
      amount: l.amount,
      unit: l.unit,
      amount_text: l.amount_text,
      use: l.use,
      minutes: l.minutes,
      day: l.day,
      note: l.note,
      bittering: l.bittering,
      auto: l.auto,
      pitch_rate: l.pitch_rate,
      preferred_lot_id: l.preferred_lot_id,
      inactive: inactive?(l, active_hops),
      stats: stats(l, input)
    }
  end

  # D68 §2.12 (Stop 3): the key stats beside a line, from its expected lot
  # (else the product's standard): grain = maker, extract %, °L, °Lintner;
  # hops = lots, alpha %; sugar and fruit = maker, sugar content; yeast =
  # fermentation temperature. Data shown as stored, not calculated.
  defp stats(l, input) do
    input = input || %{}
    expected = input[:expected]

    %{
      maker: l.product && l.product.manufacturer && l.product.manufacturer.name,
      extract_pct: input[:extract_fgdb] || input[:extract_pct],
      lovibond: input[:color_lovibond],
      lintner: feature(l.product, "diastatic_power_lintner"),
      alpha_pct: input[:alpha_pct],
      brix: input[:brix],
      brix_typical: input[:brix_typical] || false,
      kind: input[:kind],
      ferm_temp_f: feature_range(l.product, "ferm_temp_f"),
      lots: expected && Enum.map(expected.lots, & &1.lot_number),
      short: (expected && expected.short) || false,
      preference: expected && expected.preference
    }
  end

  defp feature(%{feature_values: values}, key) when is_list(values) do
    case Enum.find(values, &(&1.feature_type.key == key)) do
      %{value: %Decimal{} = v} -> v
      _ -> nil
    end
  end

  defp feature(_, _), do: nil

  defp feature_range(%{feature_values: values}, key) when is_list(values) do
    case Enum.find(values, &(&1.feature_type.key == key)) do
      nil -> nil
      v -> %{low: v.value, high: v.value_high}
    end
  end

  defp feature_range(_, _), do: nil

  defp step(s) do
    %{
      id: s.id,
      type: s.type,
      position: s.position,
      temp_f: s.temp_f,
      minutes: s.minutes,
      note: s.note,
      kept: s.type in RockcutApi.Recipes.Step.kept_types()
    }
  end

  defp salt(s) do
    %{
      id: s.id,
      ingredient: %{id: s.ingredient.id, name: s.ingredient.name},
      mash_oz: s.mash_oz,
      lauter_oz: s.lauter_oz,
      kettle_oz: s.kettle_oz
    }
  end

  defp ref(nil), do: nil

  defp ref(%Version{} = v),
    do: %{id: v.id, label: Version.label(v), display_label: Version.display_label(v)}

  # Stop 7c (gap 28): a base in another recipe (a copy's) names that recipe.
  defp ref(nil, _recipe_id), do: nil
  defp ref(%Version{recipe_id: id} = v, id), do: ref(v)

  defp ref(%Version{} = v, _recipe_id),
    do: Map.put(ref(v), :recipe, %{id: v.recipe_id, name: Recipes.recipe_name(v.recipe_id)})

  defp person(%{id: id, name: name}), do: %{id: id, name: name}
  defp person(_), do: nil
end
