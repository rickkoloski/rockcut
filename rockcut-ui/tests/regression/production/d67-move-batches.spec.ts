import { test, expect } from '@playwright/test'
import { authFile } from '../../config/test-env'
import { tempTag } from '../scheduler/helpers'
import { apiAs } from './helpers'
import { addDays, batchOf, clearTooltips, Made, openGantt, today, type SBatch } from './schedule'

// D67 Stop 2, spec §15 "Publish → Move batches" (§4.3, decision 2) as
// brewer1: the recipe has planned #1, #2 and pencilled X1 on 1.0; publishing
// a draft as 1.1 lists #1 and #2 ticked and X1 unticked; untick #2, Move: #1
// on 1.1, #2 and X1 stay on 1.0, and #1's History says so. A recipe with no
// batches publishes without a question.
//
// Worker-safe (D71): the brands, recipes, tanks and batches are the test's
// own [TEST-TEMP] ones. Recipes are copies of [SEED] Sample Trail Pale made
// through the API, retired after; their brands stay for the reseed's cleanup
// (a brand with a recipe can't be deleted). Batches go in `Made.cleanup`.

test.use({ storageState: authFile('brewer1'), viewport: { width: 1440, height: 1100 } })
test.beforeEach(() => test.slow())

const ALE = '[SEED] Standard ale'
const SAMPLE = '[SEED] Sample Trail Pale'
const P = '/api/production'
const made = new Made()
const recipes: number[] = []
test.afterEach(async () => {
  await made.cleanup()
  const api = await apiAs('owner')
  for (const id of recipes.splice(0)) {
    const res = await api.patch(`/api/recipes/${id}`, { data: { status: 'retired' } })
    expect(res.status(), await res.text()).toBe(200)
  }
})

type RBatch = SBatch & { recipe_version_id: number | null }
const fresh = async (id: number) => (await batchOf(id)) as RBatch

async function brand(label: string) {
  const res = await (await apiAs('brewer1')).post('/api/brands', { data: { name: tempTag(label) } })
  expect(res.status(), await res.text()).toBe(201)
  return (await res.json()).data as { id: number; name: string }
}

/** A copy of the sample on `brandId`, published 1.0, and a draft "Citra short" from it. */
async function recipeWithDraft(brandId: number, label: string) {
  const api = await apiAs('brewer1')
  const list = (await (await api.get('/api/recipes')).json()).data as { name: string; in_use: { id: number } | null }[]
  const from = list.find((r) => r.name === SAMPLE)!.in_use!.id
  const res = await api.post('/api/recipes', { data: { brand_id: brandId, from_version_id: from, name: tempTag(label) } })
  expect(res.status(), await res.text()).toBe(201)
  const r = (await res.json()).data as { id: number; drafts: { id: number; lock_version: number }[] }
  recipes.push(r.id)
  const pub = await api.post(`/api/recipe_versions/${r.drafts[0].id}/publish`, { data: { kind: 'minor', lock_version: r.drafts[0].lock_version } })
  expect(pub.status(), await pub.text()).toBe(200)
  const v10 = (await pub.json()).data.id as number
  const d = await api.post(`/api/recipe_versions/${v10}/drafts`, { data: { name: 'Citra short' } })
  expect(d.status(), await d.text()).toBe(201)
  return { recipeId: r.id, v10, draftId: (await d.json()).data.id as number }
}

test('Publish 1.1: #1 and #2 ticked, X1 unticked; untick #2, Move: #1 on 1.1, the others on 1.0; History says so', async ({ page }) => {
  const b1 = await brand('D67 Move')
  const r = await recipeWithDraft(b1.id, 'D67 Move recipe')
  const tank = await made.tank('FV67M')
  const tank2 = await made.tank('FV67N')
  const p1 = await made.plan({ brand_id: b1.id, template: ALE, brew_on: addDays(today(), 22), volume: 14, tank_ids: [tank.id] })
  const p2 = await made.plan({ brand_id: b1.id, template: ALE, brew_on: addDays(today(), 50), volume: 14, tank_ids: [tank2.id] })
  const x1 = await made.plan({ brand_id: b1.id, template: ALE, brew_on: addDays(today(), 80), volume: 14, tank_ids: [null] })
  const pencil = await (await apiAs('brewer1')).post(`${P}/batches/${x1.id}/pencil`)
  expect(pencil.status()).toBe(200)
  for (const b of [p1, p2, x1]) expect((await fresh(b.id)).recipe_version_id).toBe(r.v10)

  await page.goto(`/recipes/${r.recipeId}/versions/${r.draftId}`)
  await page.getByTestId('recipe-publish').click()
  await page.getByTestId('recipe-publish-minor').click()

  const dialog = page.getByTestId('move-batches-dialog')
  await expect(dialog).toBeVisible()
  await expect(dialog).toContainText('Move batches to 1.1?')
  await expect(page.getByTestId(`move-batch-${p1.id}`)).toBeChecked()
  await expect(page.getByTestId(`move-batch-${p2.id}`)).toBeChecked()
  await expect(page.getByTestId(`move-batch-${x1.id}`)).not.toBeChecked()
  await expect(dialog).toContainText('pencilled in')
  await page.getByTestId(`move-batch-${p2.id}`).uncheck()
  await dialog.getByRole('button', { name: 'Move' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByTestId('move-batches-done')).toContainText('1 batch moved to 1.1.')

  expect((await fresh(p1.id)).recipe_version_id).toBe(r.draftId)
  expect((await fresh(p2.id)).recipe_version_id).toBe(r.v10)
  expect((await fresh(x1.id)).recipe_version_id).toBe(r.v10)

  // #1's History says so (the batch dialog's History list).
  await openGantt(page)
  await clearTooltips(page)
  await page.getByTestId(`gantt-bar-${p1.id}-0`).click()
  await page.getByTestId('batch-history-toggle').click()
  await expect(page.getByTestId('batch-history')).toContainText('1.0 → 1.1 · Citra short')
})

test('Not now moves none; a recipe with no batches publishes without a question', async ({ page }) => {
  const b1 = await brand('D67 Not now')
  const r = await recipeWithDraft(b1.id, 'D67 Not now recipe')
  const tank = await made.tank('FV67P')
  const p1 = await made.plan({ brand_id: b1.id, template: ALE, brew_on: addDays(today(), 24), volume: 14, tank_ids: [tank.id] })

  await page.goto(`/recipes/${r.recipeId}/versions/${r.draftId}`)
  await page.getByTestId('recipe-publish').click()
  await page.getByTestId('recipe-publish-minor').click()
  const dialog = page.getByTestId('move-batches-dialog')
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Not now' }).click()
  await expect(dialog).toBeHidden()
  expect((await fresh(p1.id)).recipe_version_id).toBe(r.v10)

  // Another recipe, no batches on it: publish asks nothing.
  const b2 = await brand('D67 No batches')
  const lone = await recipeWithDraft(b2.id, 'D67 No batches recipe')
  await page.goto(`/recipes/${lone.recipeId}/versions/${lone.draftId}`)
  await page.getByTestId('recipe-publish').click()
  await page.getByTestId('recipe-publish-minor').click()
  await expect(page.getByTestId('recipe-version-label')).toContainText('1.1')
  await expect(page.getByTestId('move-batches-dialog')).toHaveCount(0)
})
