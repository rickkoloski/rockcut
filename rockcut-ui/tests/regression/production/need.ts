import { expect, type Page } from '@playwright/test'
import { apiAs, tempTag } from './helpers'
import { clearTooltips } from './schedule'

// D67 Stop 4: what the planned-need specs share. Each test makes its own
// [TEST-TEMP] brand and a recipe whose only lines are the test's own
// [TEST-TEMP] products (made with the ingredients helpers), so need and
// Short read stock no other test or worker touches (D71: `production` runs
// at 4 workers). Recipes start as copies of [SEED] Sample Trail Pale (target
// yield 7 bbl, 60-minute boil), lose every line and salt, get the test's,
// and are published 1.0; they're retired after (their brands stay for the
// reseed: a brand with a recipe can't be deleted).

const SAMPLE = '[SEED] Sample Trail Pale'

export type NeedLine =
  | { section: 'grist'; product_id: number; amount: number }
  | { section: 'hop_brew_day'; ingredient_id: number; form: string; amount: number; use?: 'boil' | 'first_wort' | 'whirlpool'; minutes?: number; bittering?: boolean }
  | { section: 'hop_dry'; ingredient_id: number; form: string; amount: number; day: number }
  /** D69 Stop 2: `use: 'fermenter'` with its `day` (an addition in fermentation); kettle by default. */
  | { section: 'sugar'; product_id: number; amount: number; use?: 'kettle' | 'fermenter'; day?: number }
  /** D66 Stop 4: the recipe's yeast (its strain is the Pitch section's default; the rate in million cells/mL/°P). */
  | { section: 'yeast'; product_id: number; pitch_rate?: number }

/** D73 7111: a water salt's oz per turn by step. */
export type NeedSalt = { ingredient_id: number; mash_oz: string; lauter_oz: string; kettle_oz: string }

export class NeedRecipes {
  private recipes: number[] = []
  private salted: number[] = []

  async brand(label: string) {
    const res = await (await apiAs('brewer1')).post('/api/brands', { data: { name: tempTag(label) } })
    expect(res.status(), await res.text()).toBe(201)
    return (await res.json()).data as { id: number; name: string }
  }

  /**
   * A recipe on `brandId` with only `lines` (per turn), published 1.0: its version id. With `salts` (oz per turn), they
   * go on a 1.1 and `v10` is that one's id: `cleanup` deletes it (a recipe's only version can't be), so the salt is on
   * no recipe and `cleanupIngredients` can delete it.
   */
  async recipe(brandId: number, label: string, lines: NeedLine[], salts: NeedSalt[] = []): Promise<{ v10: number; name: string }> {
    const api = await apiAs('brewer1')
    const list = (await (await api.get('/api/recipes')).json()).data as { id: number; name: string; in_use: { id: number } | null }[]
    const from = list.find((r) => r.name === SAMPLE)!.in_use!.id
    const made = await api.post('/api/recipes', { data: { brand_id: brandId, from_version_id: from, name: tempTag(label) } })
    expect(made.status(), await made.text()).toBe(201)
    const r = (await made.json()).data as { id: number; name: string; drafts: { id: number }[] }
    this.recipes.push(r.id)
    let vid = r.drafts[0].id

    const write = async (method: 'post' | 'put' | 'delete', path: string, body: Record<string, unknown> = {}) => {
      const v = (await (await api.get(`/api/recipe_versions/${vid}`)).json()).data as { lock_version: number }
      const res = await api[method](`/api/recipe_versions/${vid}${path}`, { data: { ...body, lock_version: v.lock_version } })
      expect(res.status(), await res.text()).toBe(200)
    }
    const version = (await (await api.get(`/api/recipe_versions/${vid}`)).json()).data as { lines: { id: number }[] }
    for (const l of version.lines) await write('delete', `/lines/${l.id}`)
    await write('put', '/salts', { salts: [] })
    for (const l of lines) {
      const body =
        l.section === 'grist' || l.section === 'sugar'
          ? { section: l.section, product_id: l.product_id, amount_text: String(l.amount), ...(l.section === 'sugar' ? (l.use === 'fermenter' ? { use: 'fermenter', day: l.day ?? 3 } : { use: 'kettle' }) : {}) }
          : l.section === 'yeast'
            ? { section: 'yeast', product_id: l.product_id, use: 'pitch', pitch_rate: l.pitch_rate ?? 0.75 }
            : l.section === 'hop_brew_day'
              ? { section: 'hop_brew_day', ingredient_id: l.ingredient_id, form: l.form, use: l.use ?? 'boil', amount_text: String(l.amount), minutes: l.minutes ?? 60, ...(l.bittering ? { bittering: true } : {}) }
              : { section: 'hop_dry', ingredient_id: l.ingredient_id, form: l.form, amount_text: String(l.amount), day: l.day }
      await write('post', '/lines', body)
    }
    const publish = async () => {
      const v = (await (await api.get(`/api/recipe_versions/${vid}`)).json()).data as { lock_version: number }
      const pub = await api.post(`/api/recipe_versions/${vid}/publish`, { data: { kind: 'minor', lock_version: v.lock_version } })
      expect(pub.status(), await pub.text()).toBe(200)
      return ((await pub.json()).data as { id: number }).id
    }
    const v10 = await publish()
    if (!salts.length) return { v10, name: r.name }
    const draft = await api.post(`/api/recipe_versions/${v10}/drafts`, { data: {} })
    expect(draft.status(), await draft.text()).toBe(201)
    vid = ((await draft.json()).data as { id: number }).id
    await write('put', '/salts', { salts })
    const v11 = await publish()
    this.salted.push(v11)
    return { v10: v11, name: r.name }
  }

  async cleanup() {
    const api = await apiAs('owner')
    for (const id of this.salted.splice(0)) {
      const res = await api.delete(`/api/recipe_versions/${id}/published`)
      expect(res.ok(), await res.text()).toBe(true)
    }
    for (const id of this.recipes.splice(0)) {
      const res = await api.patch(`/api/recipes/${id}`, { data: { status: 'retired' } })
      expect(res.status(), await res.text()).toBe(200)
    }
  }
}

export interface NeedJson {
  batch_id: number
  has_recipe: boolean
  counted: boolean
  reason: string | null
  lines_short: number
  entries: { line_id: number; section: string; name: string; amount: string; use_day: string; turn_day: number | null; short: string; counted: boolean; reason: string | null; on_parent: boolean; draws: { lot_number: string | null; location: string | null; amount: string }[] }[]
}

/** The batch's Need as the API answers it. */
export async function needOf(batchId: number): Promise<NeedJson> {
  const res = await (await apiAs('brewer1')).get(`/api/production/batches/${batchId}/need`)
  expect(res.status(), await res.text()).toBe(200)
  return (await res.json()).data
}

/** Open a batch's dialog from its bar and its Need section. */
export async function openNeed(page: Page, batchId: number) {
  await clearTooltips(page)
  await page.getByTestId(`gantt-bar-${batchId}-0`).click()
  await expect(page.getByTestId('batch-dialog')).toBeVisible()
  await page.getByTestId('batch-need-toggle').click()
  await expect(page.getByTestId('batch-need-body')).toBeVisible()
}

/** A Need line by its product or hop name (and, for a two-day brew, which day). */
export function needLine(page: Page, name: string, turnDay?: 1 | 2) {
  const lines = page.getByTestId('batch-need-line').filter({ has: page.getByTestId('batch-need-name').getByText(name, { exact: true }) })
  return turnDay ? lines.and(page.locator(`[data-turn-day="${turnDay}"]`)) : lines
}
