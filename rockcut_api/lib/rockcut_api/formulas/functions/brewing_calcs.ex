defmodule RockcutApi.Formulas.Functions.BrewingCalcs do
  @moduledoc """
  Brewing calculation formula functions (IBU, OG).
  """

  import Ecto.Query

  alias RockcutApi.Brewing.{
    Recipe,
    RecipeIngredient,
    IngredientLot,
    Ingredient,
    IngredientCategory
  }

  alias RockcutApi.Ingredients.{FeatureType, LotFeatureValue, Units}

  @default_efficiency 0.72
  @gallons_per_bbl 31.0

  @doc """
  Estimated IBU for a recipe using the Tinseth formula.

  Tinseth IBU per addition = (mg/L alpha acid) * utilization
  where utilization depends on boil time and wort gravity.
  """
  def est_ibu(context, params) do
    recipe_id = params["recipe_id"] || params[:recipe_id]
    repo = context.repo

    with {:ok, recipe} <- fetch_recipe(repo, recipe_id) do
      batch_volume_gallons = batch_volume_gallons(recipe)

      hop_additions = load_hop_additions(repo, recipe_id)

      total_ibu =
        hop_additions
        |> Enum.map(fn ri -> ibu_contribution(ri, batch_volume_gallons) end)
        |> Enum.sum()

      {:ok, %{value: Float.round(total_ibu + 0.0, 1)}}
    end
  end

  @doc """
  Estimated original gravity from grain bill.

  gravity points = sum of (weight_lbs * potential_gravity_points * efficiency) / volume
  OG = 1.000 + (total_points / 1000)

  The recipe's `efficiency_target` is a percentage (D60: 68 means 0.68;
  before D60 it was used as a fraction, so any target gave a wild OG); with
  none, 72%.
  """
  def est_og(context, params) do
    recipe_id = params["recipe_id"] || params[:recipe_id]
    repo = context.repo

    with {:ok, recipe} <- fetch_recipe(repo, recipe_id) do
      batch_volume_gallons = batch_volume_gallons(recipe)
      efficiency = efficiency(recipe.efficiency_target)

      grain_additions = load_grain_additions(repo, recipe_id)

      total_points =
        grain_additions
        |> Enum.map(fn ri -> gravity_points(ri, efficiency) end)
        |> Enum.sum()

      og =
        if batch_volume_gallons > 0 do
          1.0 + total_points / batch_volume_gallons / 1000.0
        else
          1.0
        end

      {:ok, %{value: Float.round(og, 4)}}
    end
  end

  # -- Private helpers --

  # D68 Stop 0: a deleted (or missing) recipe is that call's error with a
  # sentence, not a raised Ecto error in the batch.
  defp fetch_recipe(repo, recipe_id) do
    case repo.get(Recipe, recipe_id) do
      nil -> {:error, :not_found, "Recipe not found"}
      recipe -> {:ok, recipe}
    end
  end

  defp load_hop_additions(repo, recipe_id) do
    hop_category_ids = get_category_ids(repo, ["hops"])

    RecipeIngredient
    |> where(recipe_id: ^recipe_id)
    |> join(:inner, [ri], lot in IngredientLot, on: ri.lot_id == lot.id)
    |> join(:inner, [ri, lot], ing in Ingredient, on: lot.ingredient_id == ing.id)
    |> where([ri, lot, ing], ing.category_id in ^hop_category_ids)
    |> join_feature("alpha_acid_pct")
    |> select([ri, feature: fv], %{
      amount: ri.amount,
      unit: ri.unit,
      time_minutes: ri.time_minutes,
      alpha_acid: fv.value
    })
    |> repo.all()
  end

  defp load_grain_additions(repo, recipe_id) do
    grain_category_ids = get_category_ids(repo, ["grains", "sugars"])

    RecipeIngredient
    |> where(recipe_id: ^recipe_id)
    |> join(:inner, [ri], lot in IngredientLot, on: ri.lot_id == lot.id)
    |> join(:inner, [ri, lot], ing in Ingredient, on: lot.ingredient_id == ing.id)
    |> where([ri, lot, ing], ing.category_id in ^grain_category_ids)
    |> join_feature("extract_fgdb")
    |> select([ri, feature: fv], %{
      amount: ri.amount,
      unit: ri.unit,
      extract_potential_fgdb: fv.value
    })
    |> repo.all()
  end

  # D60 §3.4: the lot's value for one feature (nil when the lot has none).
  defp join_feature(query, key) do
    query
    |> join(:left, [], f in FeatureType, on: f.key == ^key)
    |> join(:left, [_ri, lot, _ing, f], fv in LotFeatureValue,
      as: :feature,
      on: fv.lot_id == lot.id and fv.feature_type_id == f.id
    )
  end

  # The categories with these keys (`Ingredients.Catalog`, D62) and their
  # children (D60: a grain is on one of Grains' children).
  defp get_category_ids(repo, keys) do
    IngredientCategory
    |> join(:left, [c], p in IngredientCategory, on: c.parent_id == p.id)
    |> where([c, p], c.key in ^keys or p.key in ^keys)
    |> select([c], c.id)
    |> repo.all()
  end

  defp ibu_contribution(addition, batch_volume_gallons) do
    alpha_acid = decimal_to_float(addition.alpha_acid) || 0.0
    weight_oz = to_ounces(addition.amount, addition.unit)
    boil_time = addition.time_minutes || 0

    if alpha_acid > 0 and weight_oz > 0 and boil_time > 0 and batch_volume_gallons > 0 do
      # Tinseth utilization (simplified — assumes ~1.050 average gravity)
      bigness = 1.65 * :math.pow(0.000125, 1.050 - 1.0)
      boil_factor = (1.0 - :math.exp(-0.04 * boil_time)) / 4.15
      utilization = bigness * boil_factor

      # mg/L alpha acid
      mg_per_l =
        alpha_acid / 100.0 * (weight_oz * 28.3495) * 1000.0 / (batch_volume_gallons * 3.78541)

      mg_per_l * utilization
    else
      0.0
    end
  end

  defp gravity_points(addition, efficiency) do
    fgdb = decimal_to_float(addition.extract_potential_fgdb) || 0.0
    weight_lbs = to_pounds(addition.amount, addition.unit)

    # PPG (points per pound per gallon) from fine-grind dry-basis extract %
    # (D60 §3.5: FGDB × 46.214 ÷ 100, the UI's constant; 80.3% -> ~37.1 PPG).
    # This returns weight * PPG * efficiency; est_og/2 divides by batch volume
    # and by 1000 to produce the final OG.
    Units.ppg(fgdb) * weight_lbs * efficiency
  end

  defp efficiency(nil), do: @default_efficiency
  defp efficiency(target), do: decimal_to_float(target) / 100.0

  defp batch_volume_gallons(recipe) do
    size = decimal_to_float(recipe.batch_size) || 0.0

    case recipe.batch_size_unit do
      "bbls" -> size * @gallons_per_bbl
      "gallons" -> size
      "liters" -> size * 0.264172
      _ -> size
    end
  end

  defp to_ounces(amount, unit) do
    val = decimal_to_float(amount) || 0.0

    case unit do
      "oz" -> val
      "lb" -> val * 16.0
      "g" -> val / 28.3495
      "kg" -> val * 1000.0 / 28.3495
      _ -> val
    end
  end

  defp to_pounds(amount, unit) do
    val = decimal_to_float(amount) || 0.0

    case unit do
      "lb" -> val
      "oz" -> val / 16.0
      "g" -> val / 453.592
      "kg" -> val * 2.20462
      _ -> val
    end
  end

  defp decimal_to_float(nil), do: nil
  defp decimal_to_float(%Decimal{} = d), do: Decimal.to_float(d)
  defp decimal_to_float(f) when is_float(f), do: f
  defp decimal_to_float(i) when is_integer(i), do: i * 1.0
end
