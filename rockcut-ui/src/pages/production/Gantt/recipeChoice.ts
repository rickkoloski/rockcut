// D67 §4.2: the batch dialogs' recipe choice: its shape, the request
// fields, the brand's recipes and the default (`RecipeFields`).

import { useApiQuery } from '../../../hooks/useApiQuery'
import type { RecipeListItem } from '../../../lib/recipes'
import { defaultTurns, defaultVersion, pickRecipes, type BatchRecipeFields, type PickRecipe } from '../../../lib/batchRecipe'

/** What the dialog will save. `dayOne` null = the default split; `turnsTouched` stops turns following the volume. */
export interface RecipeChoice {
  versionId: number | null
  turns: number | null
  dayOne: number | null
  turnsTouched: boolean
}

/** The choice a batch has now. */
export const choiceOf = (b: Pick<BatchRecipeFields, 'recipe_version_id' | 'turns' | 'day_one_turns'>): RecipeChoice => ({
  versionId: b.recipe_version_id,
  turns: b.turns,
  dayOne: b.day_one_turns,
  turnsTouched: true,
})

/** The request fields for a choice (`day_one_turns` only on a two-day brew). */
export const recipePayload = (c: RecipeChoice, twoDays: boolean) => ({
  recipe_version_id: c.versionId,
  turns: c.versionId != null ? c.turns : null,
  day_one_turns: c.versionId != null && twoDays ? c.dayOne : null,
})

/** The brand's recipes in use with their published versions (`GET /api/recipes?brand_id`). */
export function useBrandRecipes(brandId: number | '' | null) {
  const q = useApiQuery<RecipeListItem[]>(['recipes', { brand_id: brandId }], '/api/recipes', brandId ? { brand_id: brandId } : undefined, {
    enabled: !!brandId,
  })
  return { recipes: pickRecipes(q.data), loaded: !brandId || q.isSuccess }
}

/** The brand's default choice for `volume`. */
export function defaultChoice(recipes: PickRecipe[], volume: number | null): RecipeChoice {
  const v = defaultVersion(recipes)
  return { versionId: v?.id ?? null, turns: v ? defaultTurns(volume, v.target_yield_bbl) : null, dayOne: null, turnsTouched: false }
}

