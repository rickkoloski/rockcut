import { test, expect, type Page } from '@playwright/test'
import { authFile } from '../../config/test-env'
import { tempTag } from '../scheduler/helpers'
import { apiAs } from './helpers'
import { addDays, batchOf, clearTooltips, Made, openGantt, said, snack, today, type SBatch } from './schedule'

// D66 Stop 0: the batch dialog's carry-ins from D67's DEV QA
// (~/src/rockcut-d67-devqa/results/d67_dev_qa_report.md). 6895: two saves in
// one dialog on a slow network both land (the dialog's writes are queued,
// each with the lock_version of the reply before). 6896: after a stale
// recipe save (409) the Recipe picker shows the stored version, not the
// rejected choice.
//
// Worker-safe (D71): brands, recipes, tanks and batches are the test's own
// [TEST-TEMP] ones; recipes are retired after, their brands stay for the
// reseed's cleanup (a brand with a recipe can't be deleted).

test.use({ storageState: authFile('brewer1'), viewport: { width: 1440, height: 1100 } })
test.beforeEach(() => test.slow())

const ALE = '[SEED] Standard ale'
const SAMPLE = '[SEED] Sample Trail Pale'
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

type RBatch = SBatch & { volume_bbl: number | null; recipe_version_id: number | null; turns: number | null }
const fresh = async (id: number) => (await batchOf(id)) as RBatch

async function brand(label: string) {
  const res = await (await apiAs('brewer1')).post('/api/brands', { data: { name: tempTag(label) } })
  expect(res.status(), await res.text()).toBe(201)
  return (await res.json()).data as { id: number; name: string }
}

/** A copy of the sample (yield 7 bbl) on the brand, published 1.0; answers the version's id. */
async function recipeOn(brandId: number, label: string) {
  const api = await apiAs('brewer1')
  const list = (await (await api.get('/api/recipes')).json()).data as { id: number; name: string; in_use: { id: number } | null }[]
  const from = list.find((r) => r.name === SAMPLE)!.in_use!.id
  const res = await api.post('/api/recipes', { data: { brand_id: brandId, from_version_id: from, name: tempTag(label) } })
  expect(res.status(), await res.text()).toBe(201)
  const r = (await res.json()).data as { id: number; name: string; drafts: { id: number; lock_version: number }[] }
  recipes.push(r.id)
  const pub = await api.post(`/api/recipe_versions/${r.drafts[0].id}/publish`, { data: { kind: 'minor', lock_version: r.drafts[0].lock_version } })
  expect(pub.status(), await pub.text()).toBe(200)
  return { name: r.name, v10: ((await pub.json()).data as { id: number }).id }
}

async function openBatch(page: Page, id: number) {
  await clearTooltips(page)
  await page.getByTestId(`gantt-bar-${id}-0`).click()
  await expect(page.getByTestId('batch-dialog')).toBeVisible()
}

async function pick(page: Page, select: string, option: string) {
  await page.getByTestId(select).click()
  await page.getByTestId(option).click()
}

test('6895: Save volume, then Save recipe before the first reply (3 s): both stored, no 409', async ({ page }) => {
  const b1 = await brand('D66 6895')
  await recipeOn(b1.id, 'D66 6895 recipe')
  const tank = await made.tank('FV66Q')
  const b = await made.plan({ brand_id: b1.id, template: ALE, brew_on: addDays(today(), 16), volume: 14, tank_ids: [tank.id] })
  expect((await fresh(b.id)).turns).toBe(2)

  const statuses: number[] = []
  page.on('response', (r) => {
    if (r.request().method() === 'PATCH' && r.url().endsWith(`/api/production/batches/${b.id}`)) statuses.push(r.status())
  })
  await openGantt(page)
  await openBatch(page, b.id)
  // The first PATCH waits 3 s (a slow network); the second goes as it comes.
  let first = true
  await page.route(`**/api/production/batches/${b.id}`, async (route) => {
    if (route.request().method() === 'PATCH' && first) {
      first = false
      await new Promise((z) => setTimeout(z, 3000))
    }
    await route.continue()
  })
  await page.getByTestId('batch-volume').fill('21')
  await page.getByTestId('batch-volume-save').click()
  await pick(page, 'batch-turns', 'batch-turns-3')
  await page.getByTestId('batch-recipe-save').click()

  await expect(snack(page)).toHaveText(said`${b}: recipe saved.`)
  await expect.poll(() => statuses.length).toBe(2)
  expect(statuses).toEqual([200, 200])
  await expect(page.getByTestId('batch-dialog-error')).toHaveCount(0)
  const now = await fresh(b.id)
  expect([now.volume_bbl, now.turns]).toEqual([21, 3])
  await expect(page.getByTestId('batch-turns')).toHaveText('3')
  await expect(page.getByTestId('batch-volume')).toHaveValue('21')
})

test('6896: two people; brewer2 saves the volume, brewer1’s Recipe change is stale: refused, the picker shows the stored recipe and Undo changes goes', async ({ page, browser }) => {
  const b1 = await brand('D66 6896')
  const r1 = await recipeOn(b1.id, 'D66 6896 one')
  const r2 = await recipeOn(b1.id, 'D66 6896 two')
  const tank = await made.tank('FV66R')
  const b = await made.plan({ brand_id: b1.id, template: ALE, brew_on: addDays(today(), 18), volume: 14, tank_ids: [tank.id] })
  const stored = (await fresh(b.id)).recipe_version_id
  const other = stored === r1.v10 ? r2 : r1
  const mine = stored === r1.v10 ? r1 : r2

  // brewer1 opens the batch first and keeps the dialog open.
  await openGantt(page)
  await openBatch(page, b.id)
  await expect(page.getByTestId('batch-recipe')).toContainText(`${mine.name} 1.0`)

  // brewer2 saves a new volume.
  const ctx = await browser.newContext({ storageState: authFile('brewer2'), viewport: { width: 1440, height: 1100 } })
  try {
    const op = await ctx.newPage()
    await openGantt(op)
    await openBatch(op, b.id)
    await op.getByTestId('batch-volume').fill('15')
    await op.getByTestId('batch-volume-save').click()
    await expect(snack(op)).toHaveText('Volume saved.')
  } finally {
    await ctx.close()
  }

  // brewer1 picks the other recipe and saves: stale.
  await pick(page, 'batch-recipe', `batch-recipe-${other.v10}`)
  await expect(page.getByTestId('batch-recipe-reset')).toBeVisible()
  await page.getByTestId('batch-recipe-save').click()
  await expect(page.getByTestId('batch-dialog-error')).toContainText('Someone changed this batch since you opened it.')
  // The stored recipe shows, nothing to undo, Save recipe has nothing to send.
  await expect(page.getByTestId('batch-recipe')).toContainText(`${mine.name} 1.0`)
  await expect(page.getByTestId('batch-recipe-reset')).toHaveCount(0)
  await expect(page.getByTestId('batch-recipe-save')).toBeDisabled()
  await expect(page.getByTestId('batch-volume')).toHaveValue('15')
  const now = await fresh(b.id)
  expect([now.recipe_version_id, now.volume_bbl]).toEqual([stored, 15])

  // Picked again on the current version, it saves.
  await pick(page, 'batch-recipe', `batch-recipe-${other.v10}`)
  await page.getByTestId('batch-recipe-save').click()
  await expect(snack(page)).toHaveText(said`${b}: recipe saved.`)
  await expect.poll(async () => (await fresh(b.id)).recipe_version_id).toBe(other.v10)
})

// D66 Stop 1 LEAD 3 (deferred to the local QA fixes): the Gantt batch dialog
// asks before a recipe change drops the batch's own recipe, as Edit Batch
// does (d66-own-recipe). Cancel keeps it; Replace saves the other recipe.
test("the Gantt batch dialog: Save recipe on a batch with its own recipe asks first; Cancel keeps it, Replace saves", async ({ page }) => {
  const b1 = await brand('D66 GanttReplace')
  const r1 = await recipeOn(b1.id, 'D66 GanttReplace A')
  const r2 = await recipeOn(b1.id, 'D66 GanttReplace B')
  const tank = await made.tank('FV66G')
  const b = await made.plan({ brand_id: b1.id, template: ALE, brew_on: addDays(today(), 19), volume: 14, tank_ids: [tank.id] })
  const stored = (await fresh(b.id)).recipe_version_id
  const other = stored === r1.v10 ? r2 : r1
  const mine = stored === r1.v10 ? r1 : r2

  // The batch's own recipe: one grain line changed on the batch.
  const api = await apiAs('brewer1')
  const view = (await (await api.get(`/api/production/batches/${b.id}/recipe`)).json()) as { data: { lines: { id: number; section: string }[] }; batch: { lock_version: number } }
  const grain = view.data.lines.find((l) => l.section === 'grist')!
  const res = await api.patch(`/api/batches/${b.id}/recipe/lines/${grain.id}`, { data: { of: 'version', amount_text: '45', lock_version: view.batch.lock_version } })
  expect(res.status(), await res.text()).toBe(200)

  await openGantt(page)
  await openBatch(page, b.id)
  await pick(page, 'batch-recipe', `batch-recipe-${other.v10}`)
  await page.getByTestId('batch-recipe-save').click()
  const ask = page.getByTestId('batch-replace-own-recipe')
  await expect(ask).toBeVisible()
  await expect(ask).toContainText("Replace this batch's own recipe? Its changes are lost.")
  await ask.getByRole('button', { name: 'Cancel' }).click()
  await expect(ask).toBeHidden()
  expect((await fresh(b.id)).recipe_version_id).toBe(stored)
  await expect(page.getByTestId('batch-dialog-error')).toHaveCount(0)

  await page.getByTestId('batch-recipe-save').click()
  await expect(ask).toBeVisible()
  await ask.getByRole('button', { name: 'Replace' }).click()
  await expect(snack(page)).toHaveText(said`${b}: recipe saved.`)
  await expect.poll(async () => (await fresh(b.id)).recipe_version_id).toBe(other.v10)
  expect(mine.v10).not.toBe(other.v10)
})
