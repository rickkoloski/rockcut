import { test, expect, type Page } from '@playwright/test'
import { authFile } from '../../config/test-env'
import { apiAs } from './helpers'
import { addDays, Made, today } from './schedule'
import { NeedRecipes, needOf } from './need'
import { cleanupIngredients, makeHopProduct, makeProduct, type ApiProduct } from '../ingredients/helpers'

// D66 Stop 1, spec §15 "The batch's own recipe" (§4, §4.1a, §4.2) as
// brewer1 on the batch page:
//   * Recipe → change the boil hop 2 → 2.5 lb: "Own recipe · from <recipe>
//     1.0"; Need counts 5 lb (2 turns); publishing 1.1 doesn't list the batch
//     in Move batches;
//   * Edit Batch to recipe B: "Replace the batch's own recipe?"; Cancel keeps
//     it, Replace drops the copy;
//   * skip a line (dimmed, Put back), split the grain into two lines (the new
//     one on another product), and Need follows;
//   * turn 2 on 1.1 on the Turns list: "Mixed recipes"; Need counts each
//     turn's; Make a draft from turn 2 opens a draft on 1.1's lines.
// Worker-safe (D71): the brands, recipes, products, tanks and batches are
// the test's own [TEST-TEMP] ones (Made.cleanup, NeedRecipes.cleanup,
// cleanupIngredients).

test.use({ storageState: authFile('brewer1'), viewport: { width: 1440, height: 1100 } })
test.beforeEach(() => test.slow())

const ALE = '[SEED] Standard ale'
const made = new Made()
const recipes = new NeedRecipes()
test.afterEach(async () => {
  await made.cleanup()
  await recipes.cleanup()
  await cleanupIngredients()
})

const hopName = (p: ApiProduct) => `${p.ingredient!.name} T90 Pellet`

interface Setup {
  brand: { id: number; name: string }
  hop: ApiProduct
  grain: ApiProduct
  v10: number
  name: string
  batch: { id: number }
}

/** A recipe (2 lb hop, 50 lb grain a turn) on its own brand, and a 14 bbl batch on it (2 turns). */
async function setup(label: string, tankLabel: string): Promise<Setup> {
  const hop = await makeHopProduct(`${label} hop`)
  const grain = await makeProduct(`${label} malt`)
  const brand = await recipes.brand(label)
  const r = await recipes.recipe(brand.id, `${label} recipe`, [
    { section: 'grist', product_id: grain.id, amount: 50 },
    { section: 'hop_brew_day', ingredient_id: hop.ingredient_id, form: 'T90 Pellet', amount: 2 },
  ])
  const tank = await made.tank(tankLabel)
  const batch = await made.plan({ brand_id: brand.id, template: ALE, brew_on: addDays(today(), 20), volume: 14, tank_ids: [tank.id] })
  return { brand, hop, grain, v10: r.v10, name: r.name, batch }
}

/** Publish a new minor version from `from` with the hop at `hopLb`: its id, and the batches Move batches lists. */
async function publishFrom(from: number, hopLb: string) {
  const api = await apiAs('brewer1')
  const d = await api.post(`/api/recipe_versions/${from}/drafts`, { data: { name: 'More hop' } })
  expect(d.status(), await d.text()).toBe(201)
  const draft = (await d.json()).data as { id: number; lock_version: number; lines: { id: number; section: string }[] }
  const hop = draft.lines.find((l) => l.section === 'hop_brew_day')!
  const u = await api.patch(`/api/recipe_versions/${draft.id}/lines/${hop.id}`, { data: { amount_text: hopLb, lock_version: draft.lock_version } })
  expect(u.status(), await u.text()).toBe(200)
  const lock = ((await u.json()).data as { lock_version: number }).lock_version
  const pub = await api.post(`/api/recipe_versions/${draft.id}/publish`, { data: { kind: 'minor', lock_version: lock } })
  expect(pub.status(), await pub.text()).toBe(200)
  const body = (await pub.json()) as { data: { id: number }; move_batches?: { batch_id: number }[] }
  return { id: body.data.id, moveIds: (body.move_batches ?? []).map((b) => b.batch_id) }
}

const sectionRows = (page: Page, section: string) => page.locator(`[data-testid^="grid-${section}-row-"]`)

async function typeIn(page: Page, section: string, index: number, text: string) {
  const r = sectionRows(page, section).nth(index)
  await r.locator('[data-testid$="-amount"]').first().click()
  const input = r.locator('input[data-testid$="-amount"]')
  await input.fill(text)
  await input.press('Tab')
}

async function saved(page: Page) {
  await expect(page.getByTestId('recipe-save-state')).toHaveText('Saved')
}

/** Need's amounts for the batch by line name, summed over turns and days. */
async function needBy(batchId: number) {
  const need = await needOf(batchId)
  const out: Record<string, number> = {}
  for (const e of need.entries) out[e.name] = (out[e.name] ?? 0) + Number(e.amount)
  return out
}

async function openOwnRecipe(page: Page, batchId: number) {
  await page.goto(`/batches/${batchId}`)
  await page.getByTestId('batch-page-recipe-open').click()
  await expect(page).toHaveURL(new RegExp(`/batches/${batchId}/recipe$`))
  await expect(page.getByTestId('batch-editor-title')).toBeVisible()
}

test("a hop changed on the batch: its own recipe, Need counts it, Move batches doesn't list it", async ({ page }) => {
  const s = await setup('D66 Own', 'FV66O')
  expect((await needBy(s.batch.id))[hopName(s.hop)]).toBe(4)

  await openOwnRecipe(page, s.batch.id)
  await expect(page.getByTestId('batch-editor-label')).toHaveText(`${s.name} 1.0`)
  await typeIn(page, 'hop_brew_day', 0, '2.5')
  await saved(page)
  await expect(page.getByTestId('batch-editor-label')).toHaveText(`Own recipe · from ${s.name} 1.0`)
  await expect(page.getByTestId('own-line-note')).toHaveText('The recipe has 2.0 lb.')
  expect((await needBy(s.batch.id))[hopName(s.hop)]).toBe(5)

  await page.getByTestId('batch-editor-back').click()
  await expect(page.getByTestId('batch-page-recipe-chip')).toHaveText(`Own recipe · from ${s.name} 1.0`)

  // The recipe itself is unchanged; 1.1 doesn't offer to move this batch.
  const v11 = await publishFrom(s.v10, '3')
  expect(v11.moveIds).not.toContain(s.batch.id)
})

test("Edit Batch to another recipe asks first: Cancel keeps the batch's own recipe, Replace drops it", async ({ page }) => {
  const s = await setup('D66 Replace', 'FV66R')
  const other = await recipes.recipe(s.brand.id, 'D66 Replace B', [{ section: 'grist', product_id: s.grain.id, amount: 60 }])
  const api = await apiAs('brewer1')
  const view = (await (await api.get(`/api/production/batches/${s.batch.id}/recipe`)).json()) as { data: { lines: { id: number; section: string }[] }; batch: { lock_version: number } }
  const grain = view.data.lines.find((l) => l.section === 'grist')!
  const res = await api.patch(`/api/batches/${s.batch.id}/recipe/lines/${grain.id}`, { data: { of: 'version', amount_text: '45', lock_version: view.batch.lock_version } })
  expect(res.status(), await res.text()).toBe(200)

  await page.goto(`/batches/${s.batch.id}`)
  await page.getByTestId('batch-page-edit').click()
  const dialog = page.getByTestId('batch-form')
  await expect(dialog).toBeVisible()
  await page.getByTestId('batch-form-recipe').click()
  await page.getByTestId(`batch-form-recipe-${other.v10}`).click()
  await dialog.getByRole('button', { name: 'Save' }).click()

  const ask = page.getByTestId('batch-replace-own-recipe')
  await expect(ask).toBeVisible()
  await expect(ask).toContainText("Replace this batch's own recipe? Its changes are lost.")
  await ask.getByRole('button', { name: 'Cancel' }).click()
  await expect(ask).toBeHidden()
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByTestId('batch-page-recipe-chip')).toHaveText(`Own recipe · from ${s.name} 1.0`)

  await page.getByTestId('batch-page-edit').click()
  await expect(dialog).toBeVisible()
  await page.getByTestId('batch-form-recipe').click()
  await page.getByTestId(`batch-form-recipe-${other.v10}`).click()
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(ask).toBeVisible()
  await ask.getByRole('button', { name: 'Replace' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByTestId('batch-page-recipe-chip')).toHaveText(`${other.name} 1.0`)
  expect((await needBy(s.batch.id))[s.grain.display_name]).toBe(120)
})

test('skip, put back, and split a line on the batch: Need follows each', async ({ page }) => {
  const s = await setup('D66 Skip', 'FV66S')
  const other = await makeProduct('D66 Skip other malt')
  await openOwnRecipe(page, s.batch.id)

  // ✕ on the hop: kept, dimmed, Skipped; Need drops it.
  const hop = sectionRows(page, 'hop_brew_day').first()
  await hop.locator('[data-testid*="-remove-"]').click()
  await saved(page)
  await expect(sectionRows(page, 'hop_brew_day')).toHaveCount(1)
  await expect(sectionRows(page, 'hop_brew_day').first()).toHaveAttribute('data-muted', 'true')
  await expect(page.getByTestId('own-line-note')).toHaveText(/Skipped on this batch\./)
  expect((await needBy(s.batch.id))[hopName(s.hop)]).toBeUndefined()

  await page.getByTestId('own-line-put-back').click()
  await saved(page)
  await expect(sectionRows(page, 'hop_brew_day').first()).not.toHaveAttribute('data-muted', 'true')
  expect((await needBy(s.batch.id))[hopName(s.hop)]).toBe(4)

  // Split the grain: 20 lb to a new line, then that line's product is the other malt.
  const g = sectionRows(page, 'grist').first()
  await g.locator('[data-testid^="own-line-menu-"]').click()
  await page.getByTestId('own-line-split').click()
  await page.getByTestId('own-split-amount').fill('20')
  await page.getByTestId('own-split-save').click()
  await expect(page.getByTestId('own-split-dialog')).toBeHidden()
  await saved(page)
  await expect(sectionRows(page, 'grist')).toHaveCount(2)

  const api = await apiAs('brewer1')
  const view = (await (await api.get(`/api/production/batches/${s.batch.id}/recipe`)).json()) as { data: { lines: { id: number; section: string; amount: string }[] }; batch: { lock_version: number } }
  const second = view.data.lines.filter((l) => l.section === 'grist')[1]
  expect(second.amount).toBe('20')
  const res = await api.patch(`/api/batches/${s.batch.id}/recipe/lines/${second.id}`, { data: { product_id: other.id, lock_version: view.batch.lock_version } })
  expect(res.status(), await res.text()).toBe(200)

  const need = await needBy(s.batch.id)
  expect(need[s.grain.display_name]).toBe(60)
  expect(need[other.display_name]).toBe(40)
})

test('turn 2 on 1.1 from the Turns list: Mixed recipes, Need per turn; Make a draft from turn 2 opens it', async ({ page }) => {
  const s = await setup('D66 Turns', 'FV66T')
  const v11 = await publishFrom(s.v10, '3')

  await page.goto(`/batches/${s.batch.id}`)
  await expect(page.getByTestId('batch-page-turns')).toBeVisible()
  await page.getByTestId('batch-page-turn-pick-2').click()
  await page.getByRole('option', { name: `${s.name} 1.1` }).click()
  await expect(page.getByTestId('batch-page-recipe-mixed')).toHaveText(`Mixed recipes: turn 1 ${s.name} 1.0, turn 2 ${s.name} 1.1 · More hop`)
  // 2 lb on 1.0 + 3 lb on 1.1.
  expect((await needBy(s.batch.id))[hopName(s.hop)]).toBe(5)

  await page.getByTestId('batch-page-recipe-menu').click()
  await page.getByTestId('batch-make-draft').click()
  const dialog = page.getByTestId('batch-make-draft-dialog')
  await expect(dialog).toBeVisible()
  await page.getByTestId('batch-make-draft-name').fill('From the batch')
  await page.getByTestId('batch-make-draft-save').click()
  await expect(page).toHaveURL(/\/recipes\/\d+\/versions\/\d+$/)
  await expect(page.getByTestId('recipe-version-label')).toHaveText(/^From the batch/)
  const draftId = Number(/versions\/(\d+)$/.exec(page.url())![1])
  const draft = (await (await (await apiAs('brewer1')).get(`/api/recipe_versions/${draftId}`)).json()).data as { status: string; lines: { section: string; amount: string }[] }
  expect(draft.status).toBe('draft')
  expect(draft.lines.find((l) => l.section === 'hop_brew_day')!.amount).toBe('3')
  expect(v11.id).toBeGreaterThan(s.v10)
})
