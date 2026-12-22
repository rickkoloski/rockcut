// D67 §4 (Stop 2): the recipe on a batch, as the dialogs show it. The same
// rules as the API's `Production.BatchRecipe` (the server decides; these
// show the defaults and the sentences before saving).

// No imports from ./recipes: production.ts (which the e2e specs read) types
// its batches from here, and recipes.ts brings the API client with it.

/** What `pickRecipes` reads of a `/api/recipes` list item (`RecipeListItem`). */
interface ListedRecipe {
  id: number
  name: string
  status: 'in_use' | 'retired'
  published?: PickVersion[]
}

/** A published version the Recipe picker offers. */
export interface PickVersion {
  id: number
  label: string
  display_label: string
  target_yield_bbl: number | null
}

/** A recipe in use with its published versions, newest first. */
export interface PickRecipe {
  id: number
  name: string
  versions: PickVersion[]
}

/** The batch fields every batch JSON carries (`JSONHelpers.batch_recipe/1`). */
export interface BatchRecipeFields {
  recipe_version_id: number | null
  recipe_id: number | null
  recipe_name: string | null
  recipe_version_label: string | null
  /** "Recipe A 1.0", "Recipe A 1.2 · Citra short" */
  recipe_label: string | null
  target_yield_bbl: number | null
  turns: number | null
  day_one_turns: number | null
  /** [day 1, day 2] */
  turns_by_day: [number, number] | null
  /** A split's part: its parent's recipe, read-only. */
  recipe_from_parent: boolean
  /** A part's share of its parent (volume ÷ the parent's). */
  share: number | null
  /** Planned and not a part. */
  recipe_editable: boolean
  /** D67 QA gap 10: its recipe is retired (the batch keeps it until changed). */
  recipe_retired?: boolean
}

/**
 * D67 QA gap 10: the batch's saved version as the Recipe picker's current
 * value when the picker doesn't list it (a retired recipe): "Recipe B 1.2
 * (retired)", with its yield for the turns arithmetic. Null with no recipe.
 */
export interface CurrentVersion {
  versionId: number
  label: string
  targetYield: number | null
}

export function currentVersionOf(b: Partial<BatchRecipeFields>): CurrentVersion | null {
  if (b.recipe_version_id == null) return null
  const name = [b.recipe_name, b.recipe_version_label].filter(Boolean).join(' ') || b.recipe_label || 'This recipe'
  return { versionId: b.recipe_version_id, label: b.recipe_retired ? `${name} (retired)` : name, targetYield: b.target_yield_bbl ?? null }
}

/** The brand's recipes in use that have a published version, by position (the list's order). */
export function pickRecipes(list: ListedRecipe[] | undefined): PickRecipe[] {
  return (list ?? [])
    .filter((r) => r.status === 'in_use' && (r.published ?? []).length > 0)
    .map((r) => ({ id: r.id, name: r.name, versions: r.published ?? [] }))
}

/** The default: the first recipe in use (by position), its newest published version. */
export function defaultVersion(recipes: PickRecipe[]): PickVersion | null {
  return recipes[0]?.versions[0] ?? null
}

export function findVersion(recipes: PickRecipe[], id: number | null): { recipe: PickRecipe; version: PickVersion } | null {
  for (const recipe of recipes) {
    const version = recipe.versions.find((v) => v.id === id)
    if (version) return { recipe, version }
  }
  return null
}

/** round(volume ÷ target yield), kept between 1 and 3 (1 without both). */
export function defaultTurns(volume: number | null | undefined, yieldBbl: number | null | undefined): number {
  if (!volume || !yieldBbl || yieldBbl <= 0) return 1
  return Math.min(3, Math.max(1, Math.round(volume / yieldBbl)))
}

/** The default turns on day 1 of a two-day brew: the larger half. */
export const defaultDayOne = (turns: number) => Math.floor((turns + 1) / 2)

/** [day 1, day 2]: all on day 1 unless brewed over two days; then the kept split when it fits, else the larger half first. */
export function turnsByDay(turns: number, twoDays: boolean, dayOne: number | null): [number, number] {
  if (!twoDays) return [turns, 0]
  const d1 = dayOne != null && dayOne >= 0 && dayOne <= turns ? dayOne : defaultDayOne(turns)
  return [d1, turns - d1]
}

const num = (n: number) => String(Math.round(n * 100) / 100)

/** "2 turns × 7 bbl = 14 bbl" */
export function turnsText(turns: number, yieldBbl: number): string {
  return `${turns} ${turns === 1 ? 'turn' : 'turns'} × ${num(yieldBbl)} bbl = ${num(turns * yieldBbl)} bbl`
}

/**
 * §4.2: "batch is 15 bbl, 2 turns × 7 bbl = 14 bbl" when the volume isn't
 * turns × yield (to 2 places); null when they match or something's missing.
 */
export function mismatchSentence(volume: number | null | undefined, turns: number | null, yieldBbl: number | null): string | null {
  if (volume == null || !turns || !yieldBbl) return null
  const cents = (n: number) => Math.round(n * 100)
  if (cents(volume) === cents(turns * yieldBbl)) return null
  return `batch is ${num(volume)} bbl, ${turnsText(turns, yieldBbl)}`
}

export const NO_RECIPE = 'No recipe: planned need not counted'

/** D66 Stop 1 (§4.1): the question before a batch's own recipe is replaced (the API's 422 says it too). */
export const REPLACE_OWN_RECIPE = "Replace this batch's own recipe? Its changes are lost."

/** The API refused a recipe change because the batch has its own recipe: ask, then resend with `replace_copy: true`. */
export function replaceOwnRecipe(err: unknown): boolean {
  const r = (err as { response?: { status?: number; data?: { code?: string } } })?.response
  return r?.status === 422 && r.data?.code === 'replace_own_recipe'
}
