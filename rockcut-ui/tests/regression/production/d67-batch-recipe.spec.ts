import { test, expect, type Page } from '@playwright/test'
import { authFile } from '../../config/test-env'
import { tempTag } from '../scheduler/helpers'
import { apiAs } from './helpers'
import { addDays, addProcess, batchOf, clearTooltips, Made, openGantt, pickBrand, said, schedule, snack, today, type SBatch } from './schedule'
import { needOf, openNeed } from './need'

// D67 Stop 2, spec §15 "Recipe on the batch" (§4.1–4.2, L3, L4) as brewer1 on
// the Gantt and breweryMgr on the old Edit Batch: the Recipe picker's default
// and Turns, the turns-by-day split, the volume sentence before saving, a
// brand change, a brand with no recipe, a split part's share, 360 px. The
// volume-mismatch flag and its fix buttons (Stop 5); Need (Stop 4) by day
// and a part's share are tested here.
//
// Worker-safe (D71): every brand, recipe, tank and batch is the test's own
// [TEST-TEMP] one. Recipes are copies of [SEED] Sample Trail Pale (target
// yield 7 bbl) made through the API, retired after; their brands stay for the
// reseed's cleanup (a brand with a recipe can't be deleted). Batches go in
// `Made.cleanup`.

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

type RBatch = SBatch & {
  volume_bbl: number | null
  recipe_version_id: number | null
  recipe_label: string | null
  turns: number | null
  day_one_turns: number | null
  turns_by_day: [number, number] | null
  share: number | null
  recipe_from_parent: boolean
}

const fresh = async (id: number) => (await batchOf(id)) as RBatch

/** A [TEST-TEMP] brand of the test's own (not `Made.brand`: it gets a recipe, so it can't be deleted). */
async function brand(label: string) {
  const res = await (await apiAs('brewer1')).post('/api/brands', { data: { name: tempTag(label) } })
  expect(res.status(), await res.text()).toBe(201)
  return (await res.json()).data as { id: number; name: string }
}

/** A recipe on `brandId`, a copy of the sample (yield 7 bbl), published 1.0; answers its ids. */
async function recipeOn(brandId: number, label: string) {
  const api = await apiAs('brewer1')
  const list = (await (await api.get('/api/recipes')).json()).data as { id: number; name: string; in_use: { id: number } | null }[]
  const from = list.find((r) => r.name === SAMPLE)!.in_use!.id
  const made = await api.post('/api/recipes', { data: { brand_id: brandId, from_version_id: from, name: tempTag(label) } })
  expect(made.status(), await made.text()).toBe(201)
  const r = (await made.json()).data as { id: number; name: string; drafts: { id: number; lock_version: number }[] }
  recipes.push(r.id)
  const v = await publish(r.drafts[0].id, r.drafts[0].lock_version)
  return { recipeId: r.id, name: r.name, v10: v.id }
}

async function publish(id: number, lock: number) {
  const res = await (await apiAs('brewer1')).post(`/api/recipe_versions/${id}/publish`, { data: { kind: 'minor', lock_version: lock } })
  expect(res.status(), await res.text()).toBe(200)
  return (await res.json()).data as { id: number; label: string }
}

async function pick(page: Page, select: string, option: string) {
  await page.getByTestId(select).click()
  await page.getByTestId(option).click()
}

async function openPlan(page: Page, brand: { id: number; name: string }, volume: string, tankId: number) {
  await openGantt(page)
  await addProcess(page, 'plan')
  await pickBrand(page, 'plan-brand', brand)
  await page.getByTestId('plan-template').click()
  await page.getByRole('option', { name: ALE, exact: true }).click()
  await page.getByTestId('plan-brew-on').fill(addDays(today(), 12))
  await page.getByTestId('plan-volume').fill(volume)
  await pick(page, 'plan-tank-0', `plan-tank-0-${tankId}`)
}

async function savePlan(page: Page, brandId: number): Promise<RBatch> {
  await page.getByTestId('plan-dialog').getByRole('button', { name: 'Save' }).click()
  await expect(page.getByTestId('plan-dialog')).toBeHidden()
  const b = (await schedule()).batches.find((x) => x.brand_id === brandId) as RBatch
  made.batches.push(b.id)
  return b
}

async function openBatch(page: Page, id: number) {
  await clearTooltips(page)
  await page.getByTestId(`gantt-bar-${id}-0`).click()
  await expect(page.getByTestId('batch-dialog')).toBeVisible()
}

test('Plan batch at 14 bbl: Recipe defaults to the brand’s, Turns 2; the batch dialog shows it; reload: same', async ({ page }) => {
  const b1 = await brand('D67 Plan')
  const r = await recipeOn(b1.id, 'D67 Plan recipe')
  const tank = await made.tank('FV67A')

  await openPlan(page, b1, '14', tank.id)
  await expect(page.getByTestId('plan-recipe')).toHaveText(`${r.name} 1.0`)
  await expect(page.getByTestId('plan-turns')).toHaveText('2')
  await expect(page.getByTestId('plan-turns-text')).toHaveText('2 turns × 7 bbl = 14 bbl')
  await expect(page.getByTestId('plan-mismatch')).toHaveCount(0)
  // Turns follow the volume until picked: 21 bbl → 3.
  await page.getByTestId('plan-volume').fill('21')
  await expect(page.getByTestId('plan-turns')).toHaveText('3')
  await page.getByTestId('plan-volume').fill('14')
  await expect(page.getByTestId('plan-turns')).toHaveText('2')
  const b = await savePlan(page, b1.id)
  expect(b.recipe_version_id).toBe(r.v10)
  expect(b.turns).toBe(2)

  await openBatch(page, b.id)
  await expect(page.getByTestId('batch-recipe')).toBeVisible()
  await expect(page.getByTestId('batch-recipe')).toContainText(`${r.name} 1.0`)
  await expect(page.getByTestId('batch-turns')).toHaveText('2')
  await page.reload()
  await openBatch(page, b.id)
  await expect(page.getByTestId('batch-recipe')).toContainText(`${r.name} 1.0`)
  await expect(page.getByTestId('batch-turns')).toHaveText('2')
})

test('Turns 3 on 14 bbl: the dialog says so before saving; Save is allowed; History and Undo', async ({ page }) => {
  const b1 = await brand('D67 Turns')
  const r = await recipeOn(b1.id, 'D67 Turns recipe')
  const tank = await made.tank('FV67B')
  const b = await made.plan({ brand_id: b1.id, template: ALE, brew_on: addDays(today(), 14), volume: 14, tank_ids: [tank.id] })
  expect((await fresh(b.id)).turns).toBe(2)

  await openGantt(page)
  await openBatch(page, b.id)
  await expect(page.getByTestId('batch-recipe-save')).toBeDisabled()
  await pick(page, 'batch-turns', 'batch-turns-3')
  await expect(page.getByTestId('batch-mismatch')).toHaveText('The batch is 14 bbl, 3 turns × 7 bbl = 21 bbl.')
  await page.getByTestId('batch-recipe-save').click()
  await expect(snack(page)).toHaveText(said`${b}: recipe saved.`)
  expect((await fresh(b.id)).turns).toBe(3)

  await page.getByTestId('batch-history-toggle').click()
  await expect(page.getByTestId('batch-history')).toContainText('Turns 2 → 3')

  await page.getByTestId('gantt-undo').click()
  await expect(snack(page)).toHaveText('Undone.')
  await expect.poll(async () => (await fresh(b.id)).turns).toBe(2)
  await expect(page.getByTestId('batch-history-empty')).toBeVisible()
  expect(r.v10).toBeGreaterThan(0)
})

test('the volume mismatch flag (Stop 5): Turns 3 on 14 bbl flags it, Set volume to 21 bbl clears it; a 15 bbl batch at 2 turns signed off reopens at 16', async ({ page }) => {
  const b1 = await brand('D67 Mismatch')
  await recipeOn(b1.id, 'D67 Mismatch recipe')
  const tank = await made.tank('FV67M')
  const b = await made.plan({ brand_id: b1.id, template: ALE, brew_on: addDays(today(), 18), volume: 14, tank_ids: [tank.id] })
  const key = `volume_mismatch:${b.id}`
  const mismatch = async (id: number) => (await schedule()).flags.find((f) => f.kind === 'volume_mismatch' && f.batch_ids.includes(id))
  expect(await mismatch(b.id)).toBeUndefined()

  await openGantt(page)
  await openBatch(page, b.id)
  await pick(page, 'batch-turns', 'batch-turns-3')
  await page.getByTestId('batch-recipe-save').click()
  await expect(snack(page)).toHaveText(said`${b}: recipe saved.`)
  const row = page.getByTestId(`flag-${key}`)
  await expect(row).toContainText(': batch is 14 bbl, 3 turns × 7 bbl = 21 bbl')
  expect((await mismatch(b.id))?.message).toMatch(/: batch is 14 bbl, 3 turns × 7 bbl = 21 bbl$/)
  await row.getByTestId('fix-set-volume').click()
  await expect(snack(page)).toContainText('volume is now 21 bbl.')
  await expect(row).toHaveCount(0)
  expect((await fresh(b.id)).volume_bbl).toBe(21)
  await page.getByTestId('batch-dialog-close').click()

  // 15 bbl: Turns 2 (round(15 ÷ 7)), the flag shows; signed off; 16 bbl reopens it.
  const tank2 = await made.tank('FV67M2')
  const c = await made.plan({ brand_id: b1.id, template: ALE, brew_on: addDays(today(), 20), volume: 15, tank_ids: [tank2.id] })
  expect((await fresh(c.id)).turns).toBe(2)
  await page.reload()
  await openBatch(page, c.id)
  const row2 = page.getByTestId(`flag-volume_mismatch:${c.id}`)
  await expect(row2).toContainText(': batch is 15 bbl, 2 turns × 7 bbl = 14 bbl')
  await expect(row2.getByTestId('fix-set-volume')).toHaveText('Set volume to 14 bbl')
  await row2.getByTestId('flag-ok').click()
  await expect(row2).toHaveAttribute('data-signed', 'true')
  await expect(row2.getByTestId('fix-set-volume')).toHaveCount(0)
  await page.getByTestId('batch-volume').fill('16')
  await page.getByTestId('batch-volume-save').click()
  await expect(row2.getByTestId('flag-was-signed')).toBeVisible()
  await expect(row2).toContainText(': batch is 16 bbl, 2 turns × 7 bbl = 14 bbl')
  expect((await mismatch(c.id))?.was_signed_off).toBe(true)

  // Change turns: the batch dialog's Turns, focused.
  await row2.getByTestId('fix-change-turns').click()
  await expect(page.getByTestId('batch-turns')).toBeFocused()
})

test('changing the brand clears the recipe and takes the new brand’s default; a brand with none: “No recipe”', async ({ page }) => {
  const b1 = await brand('D67 Brand one')
  const b2 = await brand('D67 Brand two')
  const none = await brand('D67 Brand none')
  await recipeOn(b1.id, 'D67 One recipe')
  const r2 = await recipeOn(b2.id, 'D67 Two recipe')
  const tank = await made.tank('FV67C')
  const b = await made.plan({ brand_id: b1.id, template: ALE, brew_on: addDays(today(), 16), volume: 14, tank_ids: [tank.id] })

  await openGantt(page)
  await openBatch(page, b.id)
  await pickBrand(page, 'batch-brand', b2)
  await expect(page.getByTestId('batch-recipe')).toContainText(`${r2.name} 1.0`)
  expect((await fresh(b.id)).recipe_version_id).toBe(r2.v10)

  await pickBrand(page, 'batch-brand', none)
  await expect(page.getByTestId('batch-no-recipe')).toContainText('No recipe: planned need not counted')
  expect((await fresh(b.id)).recipe_version_id).toBeNull()
  await page.getByTestId('batch-dialog-close').click()

  // The bar's tooltip says so too.
  await clearTooltips(page)
  await page.getByTestId(`gantt-bar-${b.id}-0`).hover()
  await expect(page.getByRole('tooltip')).toContainText('No recipe: planned need not counted')
})

test('QA gap 1: a brand change says what it took, History has the turns reset, and Undo puts brand, recipe and turns back', async ({ page }) => {
  const b1 = await brand('D67 Gap1 one')
  const none = await brand('D67 Gap1 none')
  const r1 = await recipeOn(b1.id, 'D67 Gap1 recipe')
  const tank = await made.tank('FV67G1')
  const b = await made.plan({ brand_id: b1.id, template: ALE, brew_on: addDays(today(), 17), volume: 14, tank_ids: [tank.id] })
  const api = await apiAs('brewer1')
  expect((await api.patch(`${P}/batches/${b.id}`, { data: { turns: 3 } })).status()).toBe(200)

  await openGantt(page)
  await openBatch(page, b.id)
  await pickBrand(page, 'batch-brand', none)
  await expect(snack(page)).toHaveText(said`${b} is now ${none.name}: no recipe.`)
  await page.getByTestId('batch-history-toggle').click()
  await expect(page.getByTestId('batch-history')).toContainText('Turns 3 → none')
  await expect(page.getByTestId('batch-history')).toContainText(`Recipe: ${r1.name} 1.0 → none`)

  await page.getByTestId('gantt-undo').click()
  await expect(snack(page)).toHaveText('Undone.')
  await expect.poll(async () => {
    const x = await fresh(b.id)
    return [x.brand_id, x.recipe_version_id, x.turns]
  }).toEqual([b1.id, r1.v10, 3])
  await expect(page.getByTestId('batch-brand')).toHaveText(b1.name)
  await expect(page.getByTestId('batch-turns')).toHaveText('3')

  // To a brand with a recipe: its default and default turns at once, both lines.
  await pickBrand(page, 'batch-brand', none)
  await pickBrand(page, 'batch-brand', b1)
  await expect(snack(page)).toHaveText(said`${{ label: (await fresh(b.id)).label.replace(b1.name, none.name) }} is now ${b1.name}: ${r1.name} 1.0, 2 turns.`)
  await expect(page.getByTestId('batch-history')).toContainText('Turns none → 2')
})

test('QA gap 9 (slow network): Save recipe sends one PATCH on a double tap; History says Loading until it has loaded', async ({ page }) => {
  const b1 = await brand('D67 Gap9')
  await recipeOn(b1.id, 'D67 Gap9 recipe')
  const tank = await made.tank('FV67G9')
  const b = await made.plan({ brand_id: b1.id, template: ALE, brew_on: addDays(today(), 18), volume: 14, tank_ids: [tank.id] })

  let patches = 0
  await page.route(`**${P}/batches/${b.id}`, async (route) => {
    if (route.request().method() === 'PATCH') {
      patches++
      await new Promise((r) => setTimeout(r, 1500))
    }
    await route.continue()
  })
  let releaseHistory: () => void = () => {}
  const historyHeld = new Promise<void>((r) => (releaseHistory = r))
  await page.route(`**${P}/batches/${b.id}/history`, async (route) => {
    await historyHeld
    await route.continue()
  })

  await openGantt(page)
  await openBatch(page, b.id)
  await pick(page, 'batch-turns', 'batch-turns-3')
  await page.getByTestId('batch-recipe-save').dblclick()
  await expect(page.getByTestId('batch-recipe-save')).toBeDisabled()
  await expect(snack(page)).toHaveText(said`${b}: recipe saved.`)
  expect(patches).toBe(1)

  await page.getByTestId('batch-history-toggle').click()
  await expect(page.getByTestId('batch-history-loading')).toHaveText('Loading…')
  await expect(page.getByTestId('batch-history-empty')).toHaveCount(0)
  releaseHistory()
  await expect(page.getByTestId('batch-history')).toContainText('Turns 2 → 3')
  await expect(page.getByTestId('batch-history-loading')).toHaveCount(0)
})

test('QA gap 10: Retire names the planned batches first; a batch on the retired recipe shows it “(retired)” with its turns', async ({ page }) => {
  const b1 = await brand('D67 Gap10')
  const r = await recipeOn(b1.id, 'D67 Gap10 recipe')
  const tank = await made.tank('FV67GA')
  const tank2 = await made.tank('FV67GB')
  const p = await made.plan({ brand_id: b1.id, template: ALE, brew_on: addDays(today(), 19), volume: 14, tank_ids: [tank.id] })
  const x = await made.plan({ brand_id: b1.id, template: ALE, brew_on: addDays(today(), 26), volume: 14, tank_ids: [tank2.id], pencilled: true })

  await page.goto(`/recipes/${r.recipeId}`)
  await page.getByTestId('recipe-retire').click()
  // P- and X-numbers move while other workers plan batches: their shape, not the number.
  await expect(page.getByTestId('recipe-retire-used')).toHaveText(/^Used by P\d+ and X\d+: they keep this recipe until you change them\.$/)
  expect(x.id).toBeGreaterThan(p.id)
  await page.getByTestId('recipe-retire-confirm').click()
  await expect(page.getByTestId('recipe-retired')).toBeVisible()
  // Retired here: the afterEach doesn't retire it again.
  recipes.splice(recipes.indexOf(r.recipeId), 1)

  await openGantt(page)
  await openBatch(page, p.id)
  await expect(page.getByTestId('batch-recipe')).toHaveText(`${r.name} 1.0 (retired)`)
  await expect(page.getByTestId('batch-turns')).toHaveText('2')
  await expect(page.getByTestId('batch-turns-text')).toHaveText('2 turns × 7 bbl = 14 bbl')
  // Offered as the current value only: not a new choice in the list beyond it.
  await page.getByTestId('batch-recipe').click()
  await expect(page.getByTestId('batch-recipe-current')).toHaveText(`${r.name} 1.0 (retired)`)
  await expect(page.getByTestId(`batch-recipe-${r.v10}`)).toHaveCount(0)
  await page.getByTestId('batch-recipe-current').click()
  // Saving Turns keeps the retired version.
  await pick(page, 'batch-turns', 'batch-turns-3')
  await page.getByTestId('batch-recipe-save').click()
  await expect(snack(page)).toHaveText(said`${p}: recipe saved.`)
  expect((await fresh(p.id)).recipe_version_id).toBe(r.v10)
})

test('QA gap 8: two people on one batch: the stale save is refused with a sentence, shows the current values, and loses nothing', async ({ page, browser }) => {
  const b1 = await brand('D67 Gap8')
  await recipeOn(b1.id, 'D67 Gap8 recipe')
  const tank = await made.tank('FV67G8')
  const b = await made.plan({ brand_id: b1.id, template: ALE, brew_on: addDays(today(), 20), volume: 14, tank_ids: [tank.id] })

  // brewer2 opens the batch first (Turns 2) and keeps the dialog open.
  const other = await browser.newContext({ storageState: authFile('brewer2'), viewport: { width: 1440, height: 1100 } })
  const op = await other.newPage()
  await openGantt(op)
  await openBatch(op, b.id)
  await expect(op.getByTestId('batch-turns')).toHaveText('2')

  // brewer1 saves Turns 3.
  await openGantt(page)
  await openBatch(page, b.id)
  await pick(page, 'batch-turns', 'batch-turns-3')
  await page.getByTestId('batch-recipe-save').click()
  await expect(snack(page)).toHaveText(said`${b}: recipe saved.`)

  // brewer2's stale Turns 1 is refused, nothing lost, and the dialog shows Turns 3.
  await pick(op, 'batch-turns', 'batch-turns-1')
  await op.getByTestId('batch-recipe-save').click()
  await expect(op.getByTestId('batch-dialog-error')).toContainText('Someone changed this batch since you opened it.')
  await expect(op.getByTestId('batch-turns')).toHaveText('3')
  expect((await fresh(b.id)).turns).toBe(3)

  // Now on the current version, brewer2's change saves.
  await pick(op, 'batch-turns', 'batch-turns-1')
  await op.getByTestId('batch-recipe-save').click()
  await expect.poll(async () => (await fresh(b.id)).turns).toBe(1)
  await other.close()
})

test('QA gap 12: a stale Set volume is refused with the sentence in the batch dialog and the Flags list, then shows the batch as it is', async ({ page }) => {
  const b1 = await brand('D67 Gap12')
  await recipeOn(b1.id, 'D67 Gap12 recipe')
  const tank = await made.tank('FV67G12')
  const b = await made.plan({ brand_id: b1.id, template: ALE, brew_on: addDays(today(), 22), volume: 14, tank_ids: [tank.id] })
  const key = `volume_mismatch:${b.id}`
  const api = await apiAs('brewer2')
  const turns = async (n: number) => {
    const res = await api.patch(`${P}/batches/${b.id}`, { data: { turns: n } })
    expect(res.status(), await res.text()).toBe(200)
  }
  await turns(3)

  // The batch dialog: brewer2 sets Turns 2 meanwhile (the flag goes); brewer1's Set volume to 21 is stale.
  await openGantt(page)
  await openBatch(page, b.id)
  const row = page.getByTestId(`flag-${key}`)
  await expect(row.getByTestId('fix-set-volume')).toHaveText('Set volume to 21 bbl')
  await turns(2)
  await row.getByTestId('fix-set-volume').click()
  await expect(page.getByTestId('batch-dialog-error')).toContainText('Someone changed this batch since you opened it.')
  await expect(row).toHaveCount(0)
  await expect(page.getByTestId('batch-turns')).toHaveText('2')
  expect((await fresh(b.id)).volume_bbl).toBe(14)
  await page.getByTestId('batch-dialog-close').click()

  // The Flags list: Turns 3 again, then 1 meanwhile; the stale 21 is refused and the row offers 7.
  await turns(3)
  await page.reload()
  await page.getByTestId('gantt-flags').click()
  const listed = page.getByTestId('flags-dialog').getByTestId(`flag-${key}`)
  await expect(listed.getByTestId('fix-set-volume')).toHaveText('Set volume to 21 bbl')
  await turns(1)
  await listed.getByTestId('fix-set-volume').click()
  await expect(page.getByTestId('flags-dialog-error')).toContainText('Someone changed this batch since you opened it.')
  await expect(listed.getByTestId('fix-set-volume')).toHaveText('Set volume to 7 bbl')
  expect((await fresh(b.id)).volume_bbl).toBe(14)

  // On the current version it saves, and the sentence goes.
  await listed.getByTestId('fix-set-volume').click()
  await expect(snack(page)).toContainText('volume is now 7 bbl.')
  await expect(page.getByTestId('flags-dialog-error')).toHaveCount(0)
  expect((await fresh(b.id)).volume_bbl).toBe(7)
})

test('a brand with no recipe plans without one', async ({ page }) => {
  const none = await brand('D67 Plan none')
  const tank = await made.tank('FV67D')
  await openPlan(page, none, '14', tank.id)
  await expect(page.getByTestId('plan-recipe')).toHaveText('No recipe')
  await expect(page.getByTestId('plan-no-recipe')).toContainText('No recipe: planned need not counted')
  await expect(page.getByTestId('plan-turns')).toHaveCount(0)
  const b = await savePlan(page, none.id)
  expect(b.recipe_version_id).toBeNull()
})

test('over two days at 21 bbl: Turns 3, Day 1: 2 · Day 2: 1; change to 1 + 2, reload: kept; unticking in Plan puts all on day 1', async ({ page }) => {
  const b1 = await brand('D67 Two days')
  await recipeOn(b1.id, 'D67 Two-day recipe')
  const tank = await made.tank('FV67E')

  await openPlan(page, b1, '21', tank.id)
  await page.getByTestId('plan-two-days').check()
  await expect(page.getByTestId('plan-turns')).toHaveText('3')
  await expect(page.getByTestId('plan-day-split')).toHaveText('Day 1: 2 turns · Day 2: 1 turn')
  await page.getByTestId('plan-two-days').uncheck()
  await expect(page.getByTestId('plan-day-split')).toHaveCount(0)
  await page.getByTestId('plan-two-days').check()
  const b = await savePlan(page, b1.id)
  expect(b.turns_by_day).toEqual([2, 1])

  await openBatch(page, b.id)
  await expect(page.getByTestId('batch-day-split')).toHaveText('Day 1: 2 turns · Day 2: 1 turn')
  await pick(page, 'batch-day-one', 'batch-day-one-1')
  await expect(page.getByTestId('batch-day-split')).toHaveText('Day 1: 1 turn · Day 2: 2 turns')
  await page.getByTestId('batch-recipe-save').click()
  await expect.poll(async () => (await fresh(b.id)).day_one_turns).toBe(1)
  await page.reload()
  await openBatch(page, b.id)
  await expect(page.getByTestId('batch-day-split')).toHaveText('Day 1: 1 turn · Day 2: 2 turns')
})

test('Need follows the turns by day (2 + 1, then 1 + 2, kept after reload) and a split part’s Need is its share', async ({ page }) => {
  // D67 Stop 4 (was a Stop 2 fixme). Amounts only, never Short: the sample's
  // lines are [SEED] products other tests draw on too.
  const b1 = await brand('D67 Need days')
  await recipeOn(b1.id, 'D67 Need days recipe')
  const tank = await made.tank('FV67G')
  const b = await made.plan({ brand_id: b1.id, template: ALE, brew_on: addDays(today(), 14), volume: 21, tank_ids: [tank.id], two_days: true })
  const grist = async () => (await needOf(b.id)).entries.filter((e) => e.section === 'grist')
  const days = (list: Awaited<ReturnType<typeof grist>>, line: number) => [1, 2].map((d) => Number(list.find((e) => e.line_id === line && e.turn_day === d)?.amount ?? 0))

  let list = await grist()
  const line = list[0].line_id
  const [d1, d2] = days(list, line)
  // Two thirds on day 1, a third on day 2 (to the 2 places shown).
  expect(Math.abs(d1 - 2 * d2)).toBeLessThan(0.02)

  await openGantt(page)
  await openNeed(page, b.id)
  await expect(page.locator(`[data-testid="batch-need-line"][data-line-id="${line}"]`)).toHaveCount(2)
  await expect(page.locator(`[data-testid="batch-need-line"][data-line-id="${line}"][data-turn-day="2"]`).getByTestId('batch-need-day')).toHaveText(/^Brew day 2 of 2 · /)
  await pick(page, 'batch-day-one', 'batch-day-one-1')
  await page.getByTestId('batch-recipe-save').click()
  await expect.poll(async () => (await fresh(b.id)).day_one_turns).toBe(1)
  list = await grist()
  expect(days(list, line)).toEqual([d2, d1])

  await page.reload()
  await openNeed(page, b.id)
  const shown = (d: number) => page.locator(`[data-testid="batch-need-line"][data-line-id="${line}"][data-turn-day="${d}"]`).getByTestId('batch-need-amount')
  await expect(shown(1)).toContainText(String(d2).replace(/\B(?=(\d{3})+(?!\d))/g, ','))
  await expect(shown(2)).toContainText(String(d1).replace(/\B(?=(\d{3})+(?!\d))/g, ','))
  await page.getByTestId('batch-dialog-close').click()

  // A split 7 / 7 of a 14 bbl batch: each part's Need is half the parent's.
  const b2 = await brand('D67 Need split')
  await recipeOn(b2.id, 'D67 Need split recipe')
  const fv = await made.tank('FV67H')
  const other = await made.tank('Q67H')
  const parent = await made.plan({ brand_id: b2.id, template: ALE, brew_on: addDays(today(), -3), volume: 14, tank_ids: [fv.id] })
  await made.checkOff(parent.steps.find((s) => s.first_brew)!, `D67N${Date.now() % 1_000_000}`)
  const split = await (await apiAs('brewer1')).post(`${P}/batches/${parent.id}/split`, {
    data: { due_on: addDays(today(), 1), parts: [{ stays: true, volume_bbl: 7 }, { tank_id: other.id, volume_bbl: 7 }] },
  })
  expect(split.status(), await split.text()).toBe(201)
  const parts = (await schedule()).batches.filter((x) => x.split_parent_id === parent.id)
  const whole = (await needOf(parent.id)).entries.filter((e) => e.section === 'grist')
  // Brew day checked off with no turn brewed: a No brew record batch, its brew-day lines not counted (D66 Stop 2).
  expect(whole.every((e) => !e.counted && e.reason === 'no_record')).toBe(true)
  for (const part of parts) {
    const mine = (await needOf(part.id)).entries.filter((e) => e.section === 'grist')
    expect(mine.map((e) => [e.line_id, Number(e.amount)])).toEqual(whole.map((e) => [e.line_id, Math.round((Number(e.amount) / 2) * 100) / 100]))
    expect(mine.every((e) => e.on_parent && !e.counted)).toBe(true)
  }
  await page.reload()
  await openNeed(page, parts[1].id)
  await expect(page.getByTestId('batch-need-share')).toHaveText('This part’s share: 50 % of the parent’s recipe.')
  await expect(page.getByTestId('batch-need-why').filter({ hasText: 'counted on the parent (brewed before the split)' })).not.toHaveCount(0)
})

test('a split part shows its parent’s recipe and its share, read-only (Gantt and old Edit Batch)', async ({ page }) => {
  const b1 = await brand('D67 Split')
  const r = await recipeOn(b1.id, 'D67 Split recipe')
  const tank = await made.tank('FV67F')
  const other = await made.tank('Q67F')
  const b = await made.plan({ brand_id: b1.id, template: ALE, brew_on: addDays(today(), -3), volume: 14, tank_ids: [tank.id] })
  // Brewed (the split comes after brew day), then split 7 / 7.
  await made.checkOff(b.steps.find((s) => s.first_brew)!, `D67${Date.now() % 1_000_000}`)
  const api = await apiAs('brewer1')
  const split = await api.post(`${P}/batches/${b.id}/split`, {
    data: { due_on: addDays(today(), 1), parts: [{ stays: true, volume_bbl: 7 }, { tank_id: other.id, volume_bbl: 7 }] },
  })
  expect(split.status(), await split.text()).toBe(201)
  const part = (await schedule()).batches.find((x) => x.split_parent_id === b.id && x.part_number === 2) as RBatch
  expect(part.recipe_from_parent).toBe(true)
  expect(part.recipe_version_id).toBe(r.v10)
  expect(part.share).toBe(0.5)

  await openGantt(page)
  await openBatch(page, part.id)
  await expect(page.getByTestId('batch-recipe-text')).toContainText(`${r.name} 1.0 · 2 turns · this part’s share 50 %`)
  await expect(page.getByTestId('batch-recipe-save')).toHaveCount(0)

  await page.goto(`/batches/${part.id}`)
  await page.getByTestId('batch-page-edit').click()
  await expect(page.getByTestId('batch-form-recipe-text')).toContainText(`${r.name} 1.0`)
  await expect(page.getByTestId('batch-form-recipe')).toHaveCount(0)
})

test('as breweryMgr, the old Edit Batch sets a planned batch’s recipe and turns', async ({ browser }) => {
  const ctx = await browser.newContext({ storageState: authFile('breweryMgr') })
  const page = await ctx.newPage()
  try {
    const b1 = await brand('D67 Old edit')
    const r = await recipeOn(b1.id, 'D67 Old edit recipe')
    const tank = await made.tank('FV67G')
    const b = await made.plan({ brand_id: b1.id, template: ALE, brew_on: addDays(today(), 18), volume: 14, tank_ids: [tank.id] })

    await page.goto(`/batches/${b.id}`)
    await page.getByTestId('batch-page-edit').click()
    await expect(page.getByTestId('batch-form-recipe')).toHaveText(`${r.name} 1.0`)
    await pick(page, 'batch-form-turns', 'batch-form-turns-1')
    await expect(page.getByTestId('batch-form-mismatch')).toHaveText('The batch is 14 bbl, 1 turn × 7 bbl = 7 bbl.')
    await page.getByTestId('batch-form').getByRole('button', { name: 'Save' }).click()
    await expect(page.getByTestId('batch-form')).toBeHidden()
    expect((await fresh(b.id)).turns).toBe(1)
  } finally {
    await ctx.close()
  }
})

test('360 px: the Plan dialog’s and the batch dialog’s recipe fields fit without sideways scroll', async ({ page }) => {
  const b1 = await brand('D67 Phone')
  await recipeOn(b1.id, 'D67 Phone recipe')
  const tank = await made.tank('FV67H')
  const b = await made.plan({ brand_id: b1.id, template: ALE, brew_on: addDays(today(), 20), volume: 21, two_days: true, tank_ids: [tank.id] })
  await page.setViewportSize({ width: 360, height: 780 })

  const noSideways = async (testId: string) => {
    const el = page.getByTestId(testId)
    await el.scrollIntoViewIfNeeded()
    await expect(el).toBeInViewport()
    const box = (await el.boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(360)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
  }

  await openGantt(page)
  await addProcess(page, 'plan')
  await pickBrand(page, 'plan-brand', b1)
  await page.getByTestId('plan-volume').fill('21')
  await page.getByTestId('plan-two-days').check()
  await noSideways('plan-recipe-fields')
  await noSideways('plan-day-split')
  await page.getByTestId('plan-dialog').getByRole('button', { name: 'Cancel' }).click()

  await openBatch(page, b.id)
  await noSideways('batch-recipe-fields')
  await noSideways('batch-day-split')
  await noSideways('batch-recipe-save')
})
