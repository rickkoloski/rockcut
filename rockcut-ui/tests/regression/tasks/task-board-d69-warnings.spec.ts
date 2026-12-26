import { test, expect, type Page } from '@playwright/test'
import { authFile } from '../../config/test-env'
import { addDays, apiAs, card, getBoard, openBoard } from '../brewery/taskBoardHelpers'
import { Made, batchOf, schedule, stepOf, templateId, today, type SBatch } from '../production/schedule'
import { NeedRecipes } from '../production/need'
import { cleanupIngredients, expectNoSidewaysScroll, makeD65Ingredient, makeD65Product, makeHopLot, makeHopProduct, makeLot, makeProduct, type ApiProduct } from '../ingredients/helpers'
import { enterCode, retireCoded, staffWithCode, type Coded } from '../production/device'
import { putBoardSettings, resetBoardSettingsAroundEach } from '../boardSettings'
import { BREWERY_DEVICE, lockBeforeEach, unlockAfterEach } from '../workerLock'
import { setSetting } from '../settingsMenu'

// D69 Stop 7 (spec §10, §14 "Task board", decisions 31–32, L17, L18): D67's
// Short and Not ready to use flags as amber warning cards on the Brewery
// board, at 1440 (brewer1), 800 × 1154 (the brewhouse device with a staff
// code) and 360 × 780 (brewer2, the one-day and the vertical views).
//   * a dry hop today with its hops in the Warehouse: "⚠ #N dry hop today" /
//     "<hop> not On-site", "Showing since <yesterday>", not on yesterday; the
//     hover note is the flag's sentence; Move… the lot On-site: the card goes;
//   * a grain short for tomorrow's brew day: on today, "brews tomorrow", Order…
//     and Substitute…; a batch brewing in 3 days: on the day before, not today;
//     Show planned batches off hides them; Hide shifts doesn't; a tap on the
//     card opens the batch; the Taproom board has none;
//   * the device: Substitute… (never Order…) asks for a staff code; the
//     substitute clears it;
//   * carried from Stop 2: the linked board task's Open Fermentation.
// The server's today is the real Colorado day, so batches are dated from it
// (no page clock: the cards' days come from the server).
// Worker-safe (D71): each test's own [TEST-TEMP] products, lots, brands,
// recipes, batches and staff; cards found by their flag's key. Clean-up by
// exact id.

const P = '/api/production'
const ALE = '[SEED] Standard ale'
const made = new Made()
const recipes = new NeedRecipes()
const coded: Coded[] = []
/** Grain products given a substitute (cleared before the products go). */
const withSubs: number[] = []

test.beforeEach(() => test.slow())
test.afterEach(async () => {
  const mgr = await apiAs('breweryMgr')
  for (const id of withSubs.splice(0)) expect((await mgr.put(`/api/ingredient_products/${id}/substitutes`, { data: { ids: [] } })).status()).toBe(200)
  for (const who of ['brewer1', 'brewer2'] as const)
    await (await apiAs(who)).put('/api/me/show_planned_batches', { data: { show_planned_batches: true } })
  await made.cleanup()
  await recipes.cleanup()
  await cleanupIngredients()
  await retireCoded(coded.splice(0))
})
resetBoardSettingsAroundEach(['brewer2'])

const shortKey = (batchId: number, productId: number) => `ingredient_short:${batchId}:p${productId}`
const warning = (page: Page, key: string) => page.getByTestId(`board-warning-${key}`)
const dayWarnings = (page: Page, day: string) => page.getByTestId(`day-warnings-${day}`)
const shots = (page: Page, name: string) => page.screenshot({ path: test.info().outputPath(`${name}.png`), fullPage: true, animations: 'disabled' })
const range = (from = addDays(today(), -1), to = addDays(today(), 5)) => ({ from, to })

/**
 * A grain 90 lb short: 2 sacks (110 lb) on hand, 100 lb a turn, a planned
 * 14 bbl batch (2 turns) brewed `offset` days from today.
 */
async function grainShort(label: string, offset: number): Promise<{ grain: ApiProduct; batch: SBatch; key: string }> {
  const grain = await makeProduct(`${label} grain`)
  await makeLot(grain, 2, 30)
  const brand = await recipes.brand(label)
  await recipes.recipe(brand.id, `${label} recipe`, [{ section: 'grist', product_id: grain.id, amount: 100 }])
  const tank = await made.tank(label.replace(/\W/g, '').slice(0, 6))
  const batch = await made.plan({ brand_id: brand.id, template: ALE, brew_on: addDays(today(), offset), volume: 14, tank_ids: [tank.id] })
  return { grain, batch, key: shortKey(batch.id, grain.id) }
}

/**
 * A batch brewed 7 days ago in 2 turns (Brew day checked off, No brew
 * record), with a 2 lb a turn dry hop on day 7 (today, the seed ale's PDH),
 * its 30 lb lot in the Warehouse: Not ready to use today.
 */
async function dryHopToday(label: string) {
  const hop = await makeHopProduct(label)
  const lot = await makeHopLot(hop, '30', 30, '12')
  const brand = await recipes.brand(label)
  const r = await recipes.recipe(brand.id, `${label} recipe`, [{ section: 'hop_dry', ingredient_id: hop.ingredient_id!, form: 'T90 Pellet', amount: 2, day: 7 }])
  const res = await (await apiAs('brewer1')).post(`${P}/batches`, {
    data: { brand_id: brand.id, template_id: await templateId(ALE), brew_on: addDays(today(), -7), volume_bbl: 14, tank_ids: [], recipe_version_id: r.v10, turns: 2 },
  })
  expect(res.status(), await res.text()).toBe(201)
  const planned = ((await res.json()).data as { batches: SBatch[] }).batches[0]
  made.batches.push(planned.id)
  const number = `69${Math.floor(Math.random() * 1e6)}`
  await made.checkOff(stepOf(planned, 'Brew day'), number)
  const batch = await batchOf(planned.id)
  return { hop, lot, batch, number, key: `not_ready_to_use:${batch.id}:hops:${today()}` }
}

test.describe('desktop (1440, brewer1)', () => {
  test.use({ storageState: authFile('brewer1'), viewport: { width: 1440, height: 1100 } })

  test('Not ready to use: "dry hop today" on today since yesterday, not on yesterday; the hover note; Move… On-site clears it', async ({ page }) => {
    const s = await dryHopToday('D69W dry')
    await openBoard(page, range())
    const w = warning(page, s.key)
    await expect(dayWarnings(page, today()).getByTestId(`board-warning-${s.key}`)).toBeVisible()
    await expect(dayWarnings(page, addDays(today(), -1))).toHaveCount(0)
    await expect(w.getByTestId('warning-headline')).toHaveText(`⚠ #${s.number} dry hop today`)
    await expect(w.getByTestId('warning-text')).toHaveText(`${s.hop.ingredient!.name} T90 Pellet not On-site`)
    await expect(w.getByTestId('warning-since')).toHaveText(/^Showing since [A-Z][a-z]{2} \d+\/\d+$/)
    // Not a task: no checkbox, no menu.
    await expect(w.getByRole('checkbox')).toHaveCount(0)

    await w.getByTestId('warning-headline').hover()
    const note = page.getByRole('tooltip').getByTestId('warning-note')
    await expect(note).toContainText('Not ready to use')
    await expect(note).toContainText(`dry hop day`)
    await expect(note).toContainText(`in the Warehouse, not ready to use (lot ${s.lot.lot_number})`)
    await expect(note).toContainText('Showing since')
    await shots(page, 'd69s7-1440')

    await w.getByTestId(`warning-fix-move-${s.lot.id}`).click()
    const d = page.getByTestId('move-dialog')
    await expect(d.getByTestId('move-to')).toContainText('On-site')
    await expect(d.getByTestId('move-quantity-lb')).toHaveValue('4')
    await d.getByRole('button', { name: 'Move' }).click()
    await expect(d).toBeHidden()
    // The board refreshes at once: the card goes.
    await expect(w).toHaveCount(0)
  })

  // QA fix 3 (GAP 26, L17): an overdue + Add addition whose lot isn't On-site keeps its card on today, with Move….
  test('QA fix 3: an overdue added dry hop in the Warehouse: a card on today with Move…, and the Gantt flag', async ({ page }) => {
    const s = await dryHopToday('D69W overdue')
    const api = await apiAs('brewer1')
    // + Add addition: 3 lb of the same hop on day 4 (3 days ago), never checked.
    const add = await api.post(`${P}/batches/${s.batch.id}/fermentation/added_lines`, {
      data: { day: 4, section: 'hop_dry', ingredient_id: s.hop.ingredient_id, form: 'T90 Pellet', amount_text: '3', client_id: `d69-overdue-${Date.now()}` },
    })
    expect(add.status(), await add.text()).toBe(200)
    const key = `not_ready_to_use:${s.batch.id}:hops:${addDays(today(), -3)}`

    await openBoard(page, range())
    const w = warning(page, key)
    await expect(dayWarnings(page, today()).getByTestId(`board-warning-${key}`)).toBeVisible()
    await expect(w.getByTestId('warning-text')).toHaveText(`${s.hop.ingredient!.name} T90 Pellet not On-site`)
    await expect(w.getByTestId('warning-since')).toHaveText(/^Showing since [A-Z][a-z]{2} \d+\/\d+$/)
    await w.getByTestId(`warning-fix-move-${s.lot.id}`).click()
    const d = page.getByTestId('move-dialog')
    await expect(d.getByTestId('move-quantity-lb')).toHaveValue('3')
    await d.getByRole('button', { name: 'Cancel' }).click()
    await expect(d).toBeHidden()

    // The same flag on the Gantt's schedule read.
    const res = await api.get(`${P}/schedule?from=${addDays(today(), -1)}&to=${addDays(today(), 5)}`)
    expect(res.status()).toBe(200)
    const flags = (await res.json()).data.flags as { key: string }[]
    expect(flags.map((f) => f.key)).toContain(key)
  })

  // QA fix 2 (GAP 19): a split takes the batch's + Add addition lines onto its parts at their shares.
  test('QA fix 2: split a batch with an added dry hop: both parts’ screens and board cards show the halves', async ({ page }) => {
    const label = 'D69W split'
    const hop = await makeHopProduct(`${label} recipe hop`)
    await makeHopLot(hop, '30', 30, '12')
    const extra = await makeHopProduct(`${label} added hop`)
    const extraLot = await makeHopLot(extra, '30', 30, '12')
    const brand = await recipes.brand(label)
    const r = await recipes.recipe(brand.id, `${label} recipe`, [{ section: 'hop_dry', ingredient_id: hop.ingredient_id!, form: 'T90 Pellet', amount: 2, day: 7 }])
    const tank = await made.tank('FV69S')
    const other = await made.tank('Q69S')
    const api = await apiAs('brewer1')
    const res = await api.post(`${P}/batches`, {
      data: { brand_id: brand.id, template_id: await templateId(ALE), brew_on: addDays(today(), -7), volume_bbl: 14, tank_ids: [tank.id], recipe_version_id: r.v10, turns: 2 },
    })
    expect(res.status(), await res.text()).toBe(201)
    const planned = ((await res.json()).data as { batches: SBatch[] }).batches[0]
    made.batches.push(planned.id)
    await made.checkOff(stepOf(planned, 'Brew day'), `69${Math.floor(Math.random() * 1e6)}`)

    // + Add addition: 9 lb of the other hop today (day 7), then split 7 / 7 today.
    const add = await api.post(`${P}/batches/${planned.id}/fermentation/added_lines`, {
      data: { day: 7, section: 'hop_dry', ingredient_id: extra.ingredient_id, form: 'T90 Pellet', amount_text: '9', client_id: `d69-split-${Date.now()}` },
    })
    expect(add.status(), await add.text()).toBe(200)
    const key = ((await add.json()) as { key: string }).key
    const split = await api.post(`${P}/batches/${planned.id}/split`, {
      data: { due_on: today(), parts: [{ stays: true, volume_bbl: 7 }, { tank_id: other.id, volume_bbl: 7 }] },
    })
    expect(split.status(), await split.text()).toBe(201)
    const parts = (await schedule()).batches.filter((b) => b.split_parent_id === planned.id)
    expect(parts).toHaveLength(2)

    for (const part of parts) {
      await page.goto(`/brewery/batches/${part.id}/fermentation`)
      await expect(page.getByTestId(`ferm-line-${key}-amount-cell`)).toHaveText('4.5 lb')
    }

    await openBoard(page, range())
    for (const part of parts) {
      const w = warning(page, `not_ready_to_use:${part.id}:hops:${today()}`)
      await expect(w.getByTestId('warning-headline')).toHaveText(/dry hop today$/)
      await w.getByTestId(`warning-fix-move-${extraLot.id}`).click()
      const d = page.getByTestId('move-dialog')
      await expect(d.getByTestId('move-quantity-lb')).toHaveValue('4.5')
      await d.getByRole('button', { name: 'Cancel' }).click()
      await expect(d).toBeHidden()
    }
  })

  test('Short: "brews tomorrow" on today with Order… and Substitute…; a later brew on its day before; Show planned batches off hides them, Hide shifts doesn’t; tap opens the batch', async ({ page }) => {
    const a = await grainShort('D69W short', 1)
    const later = await grainShort('D69W later', 3)
    await openBoard(page, range())
    const w = warning(page, a.key)
    await expect(dayWarnings(page, today()).getByTestId(`board-warning-${a.key}`)).toBeVisible()
    await expect(w.getByTestId('warning-headline')).toHaveText(new RegExp(`^⚠ P\\d+ brews tomorrow$`))
    await expect(w.getByTestId('warning-text')).toHaveText(`${a.grain.display_name} short 90 lb`)
    await expect(w.getByTestId('warning-since')).toHaveCount(0)
    await expect(w.getByTestId('warning-fix-order')).toBeVisible()
    await expect(w.getByTestId('warning-fix-substitute')).toBeVisible()
    await expect(dayWarnings(page, addDays(today(), 2)).getByTestId(`board-warning-${later.key}`)).toBeVisible()
    await expect(dayWarnings(page, today()).getByTestId(`board-warning-${later.key}`)).toHaveCount(0)

    // Order… opens the Gantt's Add to an order with the shortage (not saved here).
    await w.getByTestId('warning-fix-order').click()
    await expect(page.getByTestId('order-dialog')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('order-dialog')).toBeHidden()

    // Hide shifts doesn't hide them; Show planned batches off does ("Hide planned batches" on).
    await setSetting(page, 'board-settings', 'board-hide-shifts', true)
    await expect(w).toBeVisible()
    await setSetting(page, 'board-settings', 'board-hide-planned', true)
    await expect(w).toHaveCount(0)
    await setSetting(page, 'board-settings', 'board-hide-planned', false)
    await setSetting(page, 'board-settings', 'board-hide-shifts', false)
    await expect(w).toBeVisible()

    await w.getByTestId('warning-text').click()
    await expect(page).toHaveURL(new RegExp(`/batches/${a.batch.id}$`))
  })

  test('lead decisions 7_1 #3: a product with no manufacturer is named without "· None" on the card, in its note and in the Gantt flag', async ({ page }) => {
    const sugar = await makeD65Product((await makeD65Ingredient('D69W none dextrose', 'sugars')).id, 'Dry', 'lb')
    expect(sugar.display_name).toMatch(/ · None$/)
    const name = sugar.display_name.replace(/ · None$/, '')
    const brand = await recipes.brand('D69W none')
    await recipes.recipe(brand.id, 'D69W none recipe', [{ section: 'sugar', product_id: sugar.id, amount: 5 }])
    const batch = await made.plan({ brand_id: brand.id, template: ALE, brew_on: addDays(today(), 1), volume: 14, tank_ids: [] })
    const key = shortKey(batch.id, sugar.id)

    await openBoard(page, range())
    const w = warning(page, key)
    await expect(w.getByTestId('warning-text')).toHaveText(`${name} short 10 lb`)
    await w.getByTestId('warning-headline').hover()
    const note = page.getByRole('tooltip').getByTestId('warning-note')
    await expect(note).toContainText(`${name} short 10 lb`)
    await expect(note).not.toContainText('· None')
    // No card on the board says it, the seed's included.
    await expect(page.getByTestId('warning-text').filter({ hasText: '· None' })).toHaveCount(0)
    // The Gantt's flag: the same sentence, and the fix's name.
    const res = await (await apiAs('brewer1')).get(`${P}/schedule?from=${addDays(today(), -1)}&to=${addDays(today(), 5)}`)
    expect(res.status()).toBe(200)
    const flag = ((await res.json()).data.flags as { key: string; message: string; fix?: { name?: string } }[]).find((f) => f.key === key)
    expect(flag?.message).toContain(`${name} short 10 lb`)
    expect(flag?.message).not.toContain('· None')
    expect(flag?.fix?.name).toBe(name)
  })

  test('the Taproom board has none (its people, through the API)', async () => {
    const a = await grainShort('D69W taproom', 1)
    const brewery = (await (await (await apiAs('brewer1')).get('/api/boards/brewery/tasks', { params: { from: today(), to: addDays(today(), 6) } })).json()).data
    expect((brewery.warnings as { key: string }[]).map((w) => w.key)).toContain(a.key)
    const bar = await (await apiAs('bartender1')).get('/api/boards/bar/tasks', { params: { from: today(), to: addDays(today(), 6) } })
    expect(bar.status()).toBe(200)
    expect((await bar.json()).data.warnings).toEqual([])
  })

  test('Stop 2 carry-in: the linked PDH task’s Open Fermentation opens the Fermentation screen', async ({ page }) => {
    const s = await dryHopToday('D69W open')
    const pdh = stepOf(s.batch, 'PDH')
    const board = await getBoard(await apiAs('brewer1'), addDays(today(), -1), addDays(today(), 5))
    const c = [...board.unfinished, ...board.days.flatMap((d) => d.cards)].find((x) => x.production?.step_id === pdh.id)!
    expect(c, 'the PDH task on the board').toBeTruthy()
    await openBoard(page, range())
    await card(page, c.id, c.due_on!).click()
    await page.getByTestId('task-menu').getByTestId('task-menu-open-fermentation').click()
    await expect(page).toHaveURL(new RegExp(`/brewery/batches/${s.batch.id}/fermentation$`))
    await expect(page.getByTestId('ferm-header')).toBeVisible()
  })
})

test.describe('the brewhouse device (800 × 1154)', () => {
  test.use({ storageState: authFile('breweryDevice'), viewport: { width: 800, height: 1154 }, hasTouch: true, isMobile: true })
  // D71: the brewhouse tablet is one shared device: its tests take turns across workers.
  lockBeforeEach(BREWERY_DEVICE)
  unlockAfterEach(BREWERY_DEVICE)

  test('sees the card with Substitute… (never Order…); a tap shows the note, the next the batch; Substitute… asks for a staff code and clears it', async ({ page }) => {
    const a = await grainShort('D69W device', 1)
    const barke = await makeProduct('D69W device barke')
    await makeLot(barke, 10, 30)
    withSubs.push(a.grain.id)
    const put = await (await apiAs('breweryMgr')).put(`/api/ingredient_products/${a.grain.id}/substitutes`, { data: { ids: [barke.id] } })
    expect(put.status(), await put.text()).toBe(200)
    const staff = await staffWithCode('D69W device staff')
    coded.push(staff)

    await page.goto(`/tasks/brewery?from=${today()}&to=${addDays(today(), 6)}`)
    const w = warning(page, a.key)
    await expect(w).toBeVisible({ timeout: 20_000 })
    await expect(w.getByTestId('warning-fix-order')).toHaveCount(0)
    await expect(w.getByTestId('warning-fix-substitute')).toBeVisible()
    await expect(w.getByTestId('warning-fix-elsewhere')).toHaveCount(0)
    expect((await w.getByTestId('warning-fix-substitute').boundingBox())!.height).toBeGreaterThanOrEqual(48)
    await expectNoSidewaysScroll(page)

    await w.getByTestId('warning-text').tap()
    await expect(page.getByRole('tooltip').getByTestId('warning-note')).toContainText('short 90 lb')
    await shots(page, 'd69s7-800')

    await w.getByTestId('warning-fix-substitute').tap()
    const d = page.getByTestId('substitute-dialog')
    await expect(d.getByTestId(`substitute-option-${barke.id}`)).toBeVisible()
    await d.getByTestId('substitute-save').tap()
    await enterCode(page, staff.code, 'tap')
    await expect(d).toBeHidden()
    await expect(w).toHaveCount(0)
  })

  // QA fix 1 (GAP 12): no Move… on the device (D67 §11): one muted line instead of no buttons.
  test('QA fix 1: a Not ready card has no Move… and says "Fix it on a computer"', async ({ page }) => {
    const s = await dryHopToday('D69W device move')
    await page.goto(`/tasks/brewery?from=${today()}&to=${addDays(today(), 6)}`)
    const w = warning(page, s.key)
    await expect(w).toBeVisible({ timeout: 20_000 })
    await expect(w.getByTestId(`warning-fix-move-${s.lot.id}`)).toHaveCount(0)
    await expect(w.getByTestId('warning-fix-elsewhere')).toHaveText('Fix it on a computer')
  })

  test('a tap on the card, then another, opens the batch', async ({ page }) => {
    const a = await grainShort('D69W device tap', 1)
    await page.goto(`/tasks/brewery?from=${today()}&to=${addDays(today(), 6)}`)
    const w = warning(page, a.key)
    await expect(w).toBeVisible({ timeout: 20_000 })
    await w.getByTestId('warning-headline').tap()
    await expect(page.getByRole('tooltip').getByTestId('warning-note')).toContainText('Tap the card again for the batch.')
    await w.getByTestId('warning-headline').tap()
    await expect(page).toHaveURL(new RegExp(`/batches/${a.batch.id}$`))
  })
})

test.describe('phone (360 × 780, brewer2)', () => {
  test.use({ storageState: authFile('brewer2'), viewport: { width: 360, height: 780 }, hasTouch: true, isMobile: true })

  test('the one-day view and the vertical view show the card on today, nothing wider than the screen', async ({ page }) => {
    const a = await grainShort('D69W phone', 1)
    expect((await putBoardSettings('brewer2', 'brewery', { phone_view: 'day' })).status).toBe(200)
    await openBoard(page, { from: today(), to: addDays(today(), 6) })
    await expect(page.getByTestId('board-grid')).toHaveAttribute('data-layout', 'phone')
    const w = warning(page, a.key)
    await expect(w).toBeVisible()
    await expect(w.getByTestId('warning-headline')).toHaveText(/brews tomorrow$/)
    await expectNoSidewaysScroll(page)
    await shots(page, 'd69s7-360')

    expect((await putBoardSettings('brewer2', 'brewery', { phone_view: 'vertical' })).status).toBe(200)
    await page.reload()
    await expect(page.getByTestId('board-grid')).toHaveAttribute('data-layout', 'vertical')
    await expect(dayWarnings(page, today()).getByTestId(`board-warning-${a.key}`)).toBeVisible()
    await expectNoSidewaysScroll(page)
  })
})
