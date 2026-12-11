import { test, expect } from '@playwright/test'
import { authFile } from '../../config/test-env'
import { apiAs } from './helpers'
import { addDays, Made, openGantt, schedule, today } from './schedule'
import { cleanupIngredients, makeHopLot, makeHopProduct, makeProduct, makeLot, type ApiProduct } from '../ingredients/helpers'
import { NeedRecipes, needLine, needOf, openNeed } from './need'

// D67 Stop 4, spec §15 "Planned need" (§5): as brewer1 on the Gantt, the
// batch dialog's Need (each line, its day, the lots it draws in use order
// with their location, Short): two batches on one hop where stock covers the
// first only; a day 7 dry hop of an earlier batch against a day 3 boil hop;
// a pencilled batch "not counted" and no change in To order; Turns 2 → 1
// clears a shortage. Stop 5: the shortage flag itself (no flag on the earlier
// brew day, the later one "short 3 lb"); the other tests read the Need
// section's Short.
//
// Worker-safe (D71): each test's brands, recipes, hop varieties, products,
// lots, tanks and batches are its own [TEST-TEMP] ones (tests/regression/
// production/need.ts). Batches go in `Made.cleanup`, recipes are retired,
// products and lots go in `cleanupIngredients`.

test.use({ storageState: authFile('brewer1'), viewport: { width: 1440, height: 1100 } })
test.beforeEach(() => test.slow())

const ALE = '[SEED] Standard ale'
const P = '/api/production'
const made = new Made()
const recipes = new NeedRecipes()
test.afterEach(async () => {
  await made.cleanup()
  await recipes.cleanup()
  await cleanupIngredients()
})

const hopName = (p: ApiProduct) => `${p.ingredient!.name} T90 Pellet`

/** A planned 14 bbl batch (2 turns of the 7 bbl recipe) of `brandId`, brewed `offset` days from today. */
async function plan(brandId: number, offset: number, tankLabel: string) {
  const tank = await made.tank(tankLabel)
  return made.plan({ brand_id: brandId, template: ALE, brew_on: addDays(today(), offset), volume: 14, tank_ids: [tank.id] })
}

test('two batches on one hop, stock for the first only: the earlier covered, the later short by the difference; lots in use-list order', async ({ page }) => {
  const hop = await makeHopProduct('D67 need hop')
  // Use list: the first lot made is first (5 lb), then the second (4 lb).
  const lotA = await makeHopLot(hop, '5', 30)
  const lotB = await makeHopLot(hop, '4', 10)
  const brand = await recipes.brand('D67 Need two')
  await recipes.recipe(brand.id, 'D67 Need two recipe', [{ section: 'hop_brew_day', ingredient_id: hop.ingredient_id, form: 'T90 Pellet', amount: 3 }])
  // 3 lb a turn × 2 turns = 6 lb each.
  const first = await plan(brand.id, 10, 'FV67N1')
  const second = await plan(brand.id, 12, 'FV67N2')

  await openGantt(page)
  await openNeed(page, first.id)
  const a = needLine(page, hopName(hop))
  await expect(a.getByTestId('batch-need-amount')).toHaveText('6 lb')
  await expect(a.getByTestId('batch-need-day')).toHaveText(/^Brew day · /)
  await expect(a.getByTestId('batch-need-draws')).toHaveText(`${lotA.lot_number} · Warehouse 5 lb, ${lotB.lot_number} · Warehouse 1 lb`)
  await expect(a.getByTestId('batch-need-short')).toHaveCount(0)
  await expect(page.getByTestId('batch-need-short-count')).toHaveCount(0)
  await page.getByTestId('batch-dialog-close').click()

  await openNeed(page, second.id)
  const b = needLine(page, hopName(hop))
  await expect(b.getByTestId('batch-need-draws')).toHaveText(`${lotB.lot_number} · Warehouse 3 lb`)
  // 9 lb on hand, 6 taken first: 3 short.
  await expect(b.getByTestId('batch-need-short')).toHaveText('Short 3 lb')
  await expect(page.getByTestId('batch-need-short-count')).toHaveText('1 line short')

  const need = await needOf(second.id)
  expect(need.lines_short).toBe(1)
})

test('the shortage flag (Stop 5): none on the earlier brew day; the later one flagged "short 3 lb" in its dialog and the Flags list', async ({ page }) => {
  const hop = await makeHopProduct('D67 need flag')
  await makeHopLot(hop, '9', 20)
  const brand = await recipes.brand('D67 Need flag')
  await recipes.recipe(brand.id, 'D67 Need flag recipe', [{ section: 'hop_brew_day', ingredient_id: hop.ingredient_id, form: 'T90 Pellet', amount: 3 }])
  const first = await plan(brand.id, 10, 'FV67G1')
  const second = await plan(brand.id, 12, 'FV67G2')
  const shortOf = async (id: number) => (await schedule()).flags.filter((f) => f.kind === 'ingredient_short' && f.batch_ids.includes(id))

  expect(await shortOf(first.id)).toEqual([])
  const [flag] = await shortOf(second.id)
  const day = new Date(`${addDays(today(), 12)}T12:00:00Z`).toLocaleString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
  // Per variety + form (the hop's), the short amount and the day.
  expect(flag.message.endsWith(`: ${hopName(hop)} short 3 lb on ${day}`)).toBe(true)

  await openGantt(page)
  await openNeed(page, second.id)
  await expect(page.getByTestId(`flag-${flag.key}`)).toContainText(`${hopName(hop)} short 3 lb on ${day}`)
  await page.getByTestId('batch-dialog-close').click()
  await openNeed(page, first.id)
  await expect(page.getByTestId('batch-flags')).toHaveCount(0)
  await page.getByTestId('batch-dialog-close').click()
  await page.getByTestId('gantt-flags').click()
  await expect(page.getByTestId(`flag-${flag.key}`)).toBeVisible()
})

test('a day 7 dry hop of an earlier batch and a day 3 boil hop: the boil hop gets the stock first', async ({ page }) => {
  const hop = await makeHopProduct('D67 need order')
  await makeHopLot(hop, '4', 20)
  const dryBrand = await recipes.brand('D67 Need dry')
  const boilBrand = await recipes.brand('D67 Need boil')
  await recipes.recipe(dryBrand.id, 'D67 Need dry recipe', [{ section: 'hop_dry', ingredient_id: hop.ingredient_id, form: 'T90 Pellet', amount: 2, day: 7 }])
  await recipes.recipe(boilBrand.id, 'D67 Need boil recipe', [{ section: 'hop_brew_day', ingredient_id: hop.ingredient_id, form: 'T90 Pellet', amount: 2 }])
  // Brewed on day 0, its dry hop on day 7; the other batch brews on day 3.
  const early = await plan(dryBrand.id, 8, 'FV67O1')
  const later = await plan(boilBrand.id, 11, 'FV67O2')

  await openGantt(page)
  await openNeed(page, later.id)
  await expect(needLine(page, hopName(hop)).getByTestId('batch-need-short')).toHaveCount(0)
  await page.getByTestId('batch-dialog-close').click()

  await openNeed(page, early.id)
  const dry = needLine(page, hopName(hop))
  await expect(dry.getByTestId('batch-need-day')).toHaveText(/^Dry hop · /)
  await expect(dry.getByTestId('batch-need-short')).toHaveText('Short 4 lb')
  const [entry] = (await needOf(early.id)).entries
  expect(entry.use_day).toBe(addDays(today(), 15))
})

test('a pencilled batch with a big need: "not counted", and no change in To order', async ({ page }) => {
  const grain = await makeProduct('D67 need pencil')
  await makeLot(grain, 2, 30)
  const brand = await recipes.brand('D67 Need pencil')
  await recipes.recipe(brand.id, 'D67 Need pencil recipe', [{ section: 'grist', product_id: grain.id, amount: 500 }])
  const x = await plan(brand.id, 10, 'FV67X1')
  const api = await apiAs('brewer1')
  const pencil = await api.post(`${P}/batches/${x.id}/pencil`)
  expect(pencil.status(), await pencil.text()).toBe(200)

  await openGantt(page)
  await openNeed(page, x.id)
  await expect(page.getByTestId('batch-need-not-counted')).toHaveText('Pencilled: this need is not counted.')
  // Its own need is still worked out: 1,000 lb, 110 on hand.
  const line = needLine(page, grain.display_name)
  await expect(line.getByTestId('batch-need-amount')).toHaveText('1,000 lb')
  await expect(line.getByTestId('batch-need-short')).toHaveText('Short 890 lb')

  // To order: the product isn't listed for planned need (it has no minimum).
  const rows = (await (await api.get('/api/ingredient_reorder')).json()).data as { product_id: number }[]
  expect(rows.find((r) => r.product_id === grain.id)).toBeUndefined()
  const product = (await (await api.get(`/api/ingredient_products/${grain.id}`)).json()).data as { planned_need: unknown }
  expect(product.planned_need).toBeNull()
})

test('QA gap 3: a pencilled batch’s Need previews its place in the order: Short 1 lb, as after Schedule this batch', async ({ page }) => {
  const hop = await makeHopProduct('D67 need gap3')
  // 33 lb: 22 + 11, in use order.
  await makeHopLot(hop, '22', 30)
  await makeHopLot(hop, '11', 10)
  const brandA = await recipes.brand('D67 Gap3 A')
  await recipes.recipe(brandA.id, 'D67 Gap3 A recipe', [{ section: 'hop_brew_day', ingredient_id: hop.ingredient_id, form: 'T90 Pellet', amount: 11 }])
  const brandB = await recipes.brand('D67 Gap3 B')
  await recipes.recipe(brandB.id, 'D67 Gap3 B recipe', [{ section: 'hop_brew_day', ingredient_id: hop.ingredient_id, form: 'T90 Pellet', amount: 1.5 }])
  const brandX = await recipes.brand('D67 Gap3 X')
  await recipes.recipe(brandX.id, 'D67 Gap3 X recipe', [
    { section: 'hop_brew_day', ingredient_id: hop.ingredient_id, form: 'T90 Pellet', amount: 1, use: 'first_wort' },
    { section: 'hop_brew_day', ingredient_id: hop.ingredient_id, form: 'T90 Pellet', amount: 2 },
  ])
  // 22 lb and 3 lb planned before; 9 lb (3 turns) pencilled after, with 8 lb left.
  await plan(brandA.id, 10, 'FV67Q1')
  await plan(brandB.id, 12, 'FV67Q2')
  const tank = await made.tank('FV67Q3')
  const x = await made.plan({ brand_id: brandX.id, template: ALE, brew_on: addDays(today(), 14), volume: 21, tank_ids: [tank.id] })
  const api = await apiAs('brewer1')
  expect((await api.post(`${P}/batches/${x.id}/pencil`)).status()).toBe(200)

  const shorts = async () => (await needOf(x.id)).entries.map((e) => Number(e.short))
  const pencilled = await needOf(x.id)
  expect(pencilled.counted).toBe(false)
  expect(await shorts()).toEqual([0, 1])
  expect(pencilled.lines_short).toBe(1)

  await openGantt(page)
  await openNeed(page, x.id)
  await expect(page.getByTestId('batch-need-not-counted')).toHaveText('Pencilled: this need is not counted.')
  await expect(page.getByTestId('batch-need-short')).toHaveCount(1)
  await expect(page.getByTestId('batch-need-short')).toHaveText('Short 1 lb')

  // Scheduled: the same answer, now counted.
  expect((await api.post(`${P}/batches/${x.id}/schedule`)).status()).toBe(200)
  const scheduled = await needOf(x.id)
  expect(scheduled.counted).toBe(true)
  expect(await shorts()).toEqual([0, 1])
  expect(scheduled.lines_short).toBe(1)
  expect(scheduled.entries.map((e) => e.draws)).toEqual(pencilled.entries.map((e) => e.draws))
})

test('Turns 2 → 1 clears the shortage', async ({ page }) => {
  const hop = await makeHopProduct('D67 need turns')
  await makeHopLot(hop, '9', 20)
  const brand = await recipes.brand('D67 Need turns')
  await recipes.recipe(brand.id, 'D67 Need turns recipe', [{ section: 'hop_brew_day', ingredient_id: hop.ingredient_id, form: 'T90 Pellet', amount: 3 }])
  await plan(brand.id, 10, 'FV67T1')
  const second = await plan(brand.id, 12, 'FV67T2')
  expect((await needOf(second.id)).lines_short).toBe(1)

  await openGantt(page)
  await openNeed(page, second.id)
  await expect(needLine(page, hopName(hop)).getByTestId('batch-need-short')).toHaveText('Short 3 lb')
  await page.getByTestId('batch-turns').click()
  await page.getByTestId('batch-turns-1').click()
  await page.getByTestId('batch-recipe-save').click()
  await expect.poll(async () => (await needOf(second.id)).lines_short).toBe(0)
  // The section reads it again after the save.
  await expect(needLine(page, hopName(hop)).getByTestId('batch-need-amount')).toHaveText('3 lb')
  await expect(needLine(page, hopName(hop)).getByTestId('batch-need-short')).toHaveCount(0)
})
