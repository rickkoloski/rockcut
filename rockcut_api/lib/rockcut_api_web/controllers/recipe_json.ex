defmodule RockcutApiWeb.RecipeJSON do
  @moduledoc """
  D68 Stop 2: recipes, versions, lines, steps and salts as the API answers
  them. A version carries `calc` (spec §6.6, `Recipes.Calc`'s output),
  `based_on` (the version it was copied from, a draft's name or "1.0"),
  `based_on_published` (the nearest published version up that chain) and
  `latest_published` (lead decisions 2, Stop 2 fixes 2: the UI says "Based
  on 1.0; 1.1 has been published since" when `based_on_published` isn't
  `latest_published`).
  """
  alias RockcutApi.Ingredients.Products
  alias RockcutApi.Recipes
  alias RockcutApi.Recipes.Version

  def list_item(%{recipe: r, in_use: in_use, drafts: drafts, last_changed_at: at}) do
    %{
      id: r.id,
      name: r.name,
      status: r.status,
      position: r.position,
      brand: %{id: r.brand.id, name: r.brand.name},
      in_use: ref(in_use),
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
            based_on: ref(v.based_on),
            based_on_published: ref(Recipes.based_on_published(v)),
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
            major: v.major,
            minor: v.minor,
            published_at: v.published_at,
            published_by: person(v.published_by)
          }
        end),
      inserted_at: r.inserted_at,
      updated_at: r.updated_at
    }
  end

  @doc "A version, everything on it, and `calc`."
  def version(v) do
    brand = v.recipe.brand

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
          attenuation_low_pct: brand.attenuation_low_pct,
          attenuation_typical_pct: brand.attenuation_typical_pct,
          attenuation_high_pct: brand.attenuation_high_pct,
          knockout_temp_f: brand.knockout_temp_f,
          category: brand.category && %{id: brand.category.id, name: brand.category.name}
        }
      },
      status: v.status,
      label: Version.label(v),
      name: v.name,
      major: v.major,
      minor: v.minor,
      based_on: ref(v.based_on),
      based_on_published: ref(Recipes.based_on_published(v)),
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
      lines: Enum.map(v.lines, &line/1),
      steps: Enum.map(v.steps, &step/1),
      salts: Enum.map(v.salts, &salt/1),
      calc: Recipes.calc(v)
    }
  end

  defp line(l) do
    %{
      id: l.id,
      section: l.section,
      position: l.position,
      product:
        l.product &&
          %{
            id: l.product.id,
            name: Products.display_name(l.product),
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
      preferred_lot_id: l.preferred_lot_id
    }
  end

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
  defp ref(%Version{} = v), do: %{id: v.id, label: Version.label(v)}

  defp person(%{id: id, name: name}), do: %{id: id, name: name}
  defp person(_), do: nil
end
