import { test, expect, type Page } from '@playwright/test'
import { authFile } from '../../config/test-env'
import { apiAs } from './helpers'
import { today, templateId } from './schedule'
import { NeedRecipes } from './need'
import { retireCoded, staffWithCode, type Coded } from './device'
import { cleanupIngredients, makeHopLot, makeHopProduct, makeLot, makeProduct, movementsOf, type ApiLot, type ApiProduct } from '../ingredients/helpers'
import { lineAction, openTurnStages } from './turn'

// D66 Stop 2, spec §15 "Brewing a turn" and "Who and when" (§5.1–5.3, §5.8,
// §6.1–6.3), on the turn screen at /batches/:id/turns/:n:
//   * desktop (brewer1): batch page Turns → Brew → Start turn 1 (batch
//     number); grain by sacks + loose spills into the next lot; a boil hop
//     spills ("Switched to lot … for 0.6 lb"); "✓ 2 lb · … · Ana"; Change a
//     check and Un-check (stock goes back); Finish anyway lists what's left;
//     History names who did what;
//   * phone (360 px): one column, no sideways scroll, a check-off;
//   * the brewhouse device: Start asks a staff code, "Brewing: Ana", later
//     checks send it with no question, "Not Ana? Enter your code" once, Hand
//     over to Ben; 30 idle minutes (a fast-forwarded clock) ask again;
//   * a double tap on a slow network writes one movement.
// Worker-safe (D71): products, lots, brands, recipes and batches are the
// test's own [TEST-TEMP] ones. Cleanup un-checks every check by id (stock
// goes back), undoes each start (LEAD 4), deletes the batch and retires the
// recipes. Also: Undo start from the turn screen's menu.

const P = '/api/production'
const ALE = '[SEED] Standard ale'
const recipes = new NeedRecipes()
const batches: number[] = []

test.beforeEach(() => test.slow())
test.afterEach(async () => {
  // Un-check every check (the stock goes back), undo each started turn's
  // start as a Brewery manager (LEAD 4: the batch is Planned again), then
  // delete the batch, all by id. Every request has to succeed.
  const api = await apiAs('brewer1')
  const mgr = await apiAs('breweryMgr')
  for (const id of batches.splice(0)) {
    for (const n of [2, 1]) {
      const res = await api.get(`${P}/batches/${id}/turns/${n}`)
      if (res.status() !== 200) continue
      const screen = (await res.json()).data as Screen
      for (const l of [...screen.lines, ...screen.salts]) {
        if (!l.check) continue
        const del = await api.delete(`${P}/turn_checks/${l.check.id}`, { data: { lock_version: l.check.lock_version } })
        expect(del.status(), await del.text()).toBe(200)
      }
      if (screen.turn.status === 'not_started') continue
      const again = ((await (await api.get(`${P}/batches/${id}/turns/${n}`)).json()).data as Screen).turn
      const undo = await mgr.post(`${P}/batches/${id}/turns/${n}/undo_start`, { data: { lock_version: again.lock_version } })
      expect(undo.status(), await undo.text()).toBe(200)
    }
    const del = await api.delete(`${P}/batches/${id}`)
    expect(del.ok(), await del.text()).toBe(true)
  }
  await recipes.cleanup()
  await cleanupIngredients()
})

interface Check {
  id: number
  amount: string
  lock_version: number
  source_needed: string
  by: { name: string } | null
  lots: { lot_id: number; lot_number: string; amount: string }[]
}
interface Screen {
  turn: { status: string; holder: { name: string } | null; lock_version: number }
  batch: { status: string; number: string }
  lines: { id: number | null; name: string; group: string; product_id: number | null; ingredient_id: number | null; check: Check | null }[]
  salts: { key: string; check: Check | null }[]
  history: { kind: string; by: { name: string } | null }[]
}

interface Setup {
  batchId: number
  grain: ApiProduct
  hop: ApiProduct
  grainLots: [ApiLot, ApiLot]
  hopLots: [ApiLot, ApiLot]
}

/**
 * A recipe of 120 lb grain and a 2 lb boil hop a turn, on its own brand, and
 * a batch on it brewing today in 2 turns. The grain's older lot has 110 lb
 * (2 sacks), the hop's older lot 1.4 lb at 12% (the next has 20 lb at 14%).
 */
async function setup(label: string): Promise<Setup> {
  const grain = await makeProduct(`${label} malt`)
  const hop = await makeHopProduct(`${label} hop`)
  const grainLots: [ApiLot, ApiLot] = [await makeLot(grain, 2, 40), await makeLot(grain, 10, 5)]
  const hopLots: [ApiLot, ApiLot] = [await makeHopLot(hop, '1.4', 60, '12'), await makeHopLot(hop, '20', 10, '14')]
  const brand = await recipes.brand(label)
  const r = await recipes.recipe(brand.id, `${label} recipe`, [
    { section: 'grist', product_id: grain.id, amount: 120 },
    { section: 'hop_brew_day', ingredient_id: hop.ingredient_id!, form: 'T90 Pellet', amount: 2 },
  ])
  const res = await (await apiAs('brewer1')).post(`${P}/batches`, {
    data: { brand_id: brand.id, template_id: await templateId(ALE), brew_on: today(), volume_bbl: 14, tank_ids: [], recipe_version_id: r.v10, turns: 2 },
  })
  expect(res.status(), await res.text()).toBe(201)
  const batchId = ((await res.json()).data.batches[0] as { id: number }).id
  batches.push(batchId)
  return { batchId, grain, hop, grainLots, hopLots }
}

async function screenOf(batchId: number, n = 1): Promise<Screen> {
  const res = await (await apiAs('brewer1')).get(`${P}/batches/${batchId}/turns/${n}`)
  expect(res.status(), await res.text()).toBe(200)
  return (await res.json()).data as Screen
}

/** The screen's test id of `product`'s line ("turn-line-12"): a grain by product, a hop by variety. */
async function lineId(batchId: number, product: ApiProduct, n = 1) {
  const s = await screenOf(batchId, n)
  const line = s.lines.find((l) => l.product_id === product.id) ?? s.lines.find((l) => l.product_id == null && l.ingredient_id === product.ingredient_id)
  expect(line, `a line for product ${product.id} in ${s.lines.map((l) => l.name).join(', ')}`).toBeTruthy()
  return `turn-line-${line!.id}`
}

const used = async (productId: number) => (await movementsOf(productId)).filter((m) => m.kind === 'used')

/**
 * Start turn 1. The suggested batch number is filled in; the spec clears it,
 * so the API takes the next number inside its write: workers starting at the
 * same moment would otherwise all send the same suggestion.
 */
async function startTurn(page: Page) {
  await page.getByTestId('turn-start').click()
  await expect(page.getByTestId('turn-start-number')).not.toHaveValue('')
  await page.getByTestId('turn-start-number').fill('')
  await page.getByTestId('turn-start-save').click()
}

test.describe('desktop (brewer1)', () => {
  test.use({ storageState: authFile('brewer1'), viewport: { width: 1440, height: 1100 } })

  test('Brew from the batch page: start, grain and hop spill, Change, Un-check, Finish anyway, History', async ({ page }) => {
    const s = await setup('D66 Turn')
    await page.goto(`/batches/${s.batchId}`)
    await page.getByTestId('batch-page-turn-brew-1').click()
    await expect(page).toHaveURL(new RegExp(`/batches/${s.batchId}/turns/1$`))
    await expect(page.getByTestId('turn-status')).toHaveText('Not started')
    await startTurn(page)
    await expect(page.getByTestId('turn-status')).toHaveText('Brewing')
    expect((await screenOf(s.batchId)).batch.status).toBe('brewing')
    await openTurnStages(page)

    // Grain: 2 sacks + 10 lb = 120 lb, 110 from the older lot, 10 from the next.
    const g = await lineId(s.batchId, s.grain)
    await expect(page.getByTestId(`${g}-sacks`)).toHaveValue('2')
    await expect(page.getByTestId(`${g}-loose`)).toHaveValue('10')
    await page.getByTestId(`${g}-check`).click()
    // D72 Stop 2: the amount in its own cell, "✓ Added 09:50 · Ana" in Check's place.
    await expect(page.getByTestId(`${g}-amount-text`)).toHaveText('120 lb')
    await expect(page.getByTestId(`${g}-checked`)).toContainText('✓ Added')
    await expect(page.getByTestId(`${g}-switched`)).toHaveText(`Switched to lot ${s.grainLots[1].lot_number} for 10 lb`)
    await expect(page.getByTestId('line-saved')).toBeVisible()
    expect((await used(s.grain.id)).map((m) => [m.lot_id, Number(m.quantity)]).sort()).toEqual(
      [
        [s.grainLots[0].id, -110],
        [s.grainLots[1].id, -10],
      ].sort(),
    )

    // Hop: 1.4 lb from the 12% lot, 0.6 lb from the 14% one.
    const h = await lineId(s.batchId, s.hop)
    await page.getByTestId(`${h}-check`).click()
    await expect(page.getByTestId(`${h}-switched`)).toHaveText(`Switched to lot ${s.hopLots[1].lot_number} for 0.6 lb`)
    await expect(page.getByTestId(`${h}-amount-text`)).toHaveText('2 lb')
    await expect(page.getByTestId(`${h}-lot-link`)).toContainText('12.6% AA')

    // Change the hop check to 1.5 lb: the movements are rewritten (D72 Stop 6c gap 25: the split kept, scaled).
    await lineAction(page, h, 'correct')
    await page.getByTestId('turn-correct-amount').fill('1.5')
    await page.getByTestId('turn-correct-save').click()
    await expect(page.getByTestId('turn-correct-dialog')).toHaveCount(0)
    await expect(page.getByTestId(`${h}-amount-text`)).toHaveText('1.5 lb')
    await expect.poll(async () => (await used(s.hop.id)).reduce((t, m) => t + Number(m.quantity), 0)).toBe(-1.5)

    // Un-check it: the stock goes back.
    await lineAction(page, h, 'uncheck')
    await page.getByTestId(`${h}-uncheck-confirm`).getByRole('button', { name: 'Un-check' }).click()
    await expect(page.getByTestId(`${h}-check`)).toBeVisible()
    await expect.poll(async () => (await used(s.hop.id)).length).toBe(0)

    // Finish anyway: the hop isn't checked, and OG and knockout volume are empty.
    await page.getByTestId('turn-finish').click()
    await expect(page.getByTestId('turn-finish-missing-lines').getByRole('listitem')).toHaveCount(1)
    await expect(page.getByTestId('turn-finish-missing')).toHaveText('No reading yet: OG, Knockout volume.')
    await page.getByTestId('turn-finish-save').click()
    await expect(page.getByTestId('turn-status')).toHaveText('Finished')
    // Turn 1 of 2: not the day's last, so no "Check off Brew day?".
    await expect(page.getByTestId('turn-check-off')).toHaveCount(0)
    await expect(page.getByTestId('turn-edit')).toBeVisible()

    await page.getByTestId('turn-menu').click()
    await page.getByTestId('turn-history-open').click()
    const rows = page.getByTestId('turn-history-row')
    await expect(rows.filter({ hasText: 'Started turn' })).toHaveCount(1)
    await expect(rows.filter({ hasText: 'Un-checked' })).toHaveCount(1)
    await expect(rows.filter({ hasText: 'Finished the turn' })).toHaveCount(1)

    // §5.1 (at the gate): the header's batch number opens the batch page.
    await page.keyboard.press('Escape')
    await page.getByTestId('turn-batch-link').click()
    await expect(page).toHaveURL(new RegExp(`/batches/${s.batchId}$`))
  })

  // Local QA gap 6 (6896, spec §5.3 and §15 "two people"): brewer1 and
  // brewer2 on the same turn; brewer1 changes the hop 2 → 1.5; brewer2's
  // page still shows 2 and sends 1.0: the stale sentence names brewer1, the
  // dialog closes and the line reloads at 1.5.
  test('two people change the same line: the second gets the stale sentence and the line reloads', async ({ page, browser }) => {
    const s = await setup('D66 TwoChange')
    await page.goto(`/batches/${s.batchId}/turns/1`)
    await openTurnStages(page)
    await startTurn(page)
    await expect(page.getByTestId('turn-status')).toHaveText('Brewing') // D74 Stop 6d: started before the lines are read
    const hopLine = await lineId(s.batchId, s.hop)
    await expect(page.getByTestId(hopLine)).toBeVisible()

    const other = await browser.newContext({ storageState: authFile('brewer2'), viewport: { width: 1440, height: 1100 } })
    try {
      const page2 = await other.newPage()
      await page2.goto(`/batches/${s.batchId}/turns/1`)
      await openTurnStages(page2)
      await expect(page2.getByTestId(`${hopLine}-menu`)).toBeVisible()

      await lineAction(page, hopLine, 'change')
      await page.getByTestId('turn-change-amount').fill('1.5')
      await page.getByTestId('turn-change-save').click()
      await expect(page.getByTestId('turn-change-dialog')).toBeHidden()

      await lineAction(page2, hopLine, 'change')
      await expect(page2.getByTestId('turn-change-amount')).toHaveValue('2')
      await page2.getByTestId('turn-change-amount').fill('1.0')
      await page2.getByTestId('turn-change-save').click()
      await expect(page2.getByTestId('turn-change-dialog')).toBeHidden()
      await expect(page2.getByText(/changed this line at/)).toBeVisible()
      // The reload lands after the sentence; Change… opens with what the line holds then.
      await expect(page2.getByTestId(hopLine)).toContainText('1.5 lb')
      await lineAction(page2, hopLine, 'change')
      await expect(page2.getByTestId('turn-change-amount')).toHaveValue('1.5')
    } finally {
      await other.close()
    }
    const hop = (await screenOf(s.batchId)).lines.find((l) => `turn-line-${l.id}` === hopLine)!
    expect(Number((hop as unknown as { planned: string }).planned)).toBe(1.5)
  })

  // Local QA gap 3 (spec §4.2): Change… takes the Use and the product, this turn only.
  test('Change… swaps a hop to Whirlpool and the grain to another product for this turn', async ({ page }) => {
    const s = await setup('D66 ChangeUse')
    const other = await makeProduct('D66 ChangeUse other malt')
    await page.goto(`/batches/${s.batchId}/turns/1`)
    await openTurnStages(page)
    await startTurn(page)
    await expect(page.getByTestId('turn-status')).toHaveText('Brewing') // D74 Stop 6d: started before the lines are read
    const hopLine = await lineId(s.batchId, s.hop)
    await lineAction(page, hopLine, 'change')
    await page.getByTestId('turn-change-use').click()
    await page.getByRole('option', { name: 'Whirlpool' }).click()
    await page.getByTestId('turn-change-minutes').fill('20')
    await page.getByTestId('turn-change-save').click()
    await expect(page.getByTestId('turn-change-dialog')).toBeHidden()

    const grainLine = await lineId(s.batchId, s.grain)
    await lineAction(page, grainLine, 'change')
    await page.getByTestId('turn-change-product').fill('D66 ChangeUse other')
    await page.getByRole('option', { name: /D66 ChangeUse other malt/ }).click()
    await page.getByTestId('turn-change-save').click()
    await expect(page.getByTestId('turn-change-dialog')).toBeHidden()

    const t1 = await screenOf(s.batchId, 1)
    const t2 = await screenOf(s.batchId, 2)
    const use = (sc: Screen) => (sc.lines.find((l) => l.ingredient_id === s.hop.ingredient_id && l.product_id == null) as unknown as { use: string }).use
    expect(use(t1)).toBe('whirlpool')
    expect(use(t2)).toBe('boil')
    expect(t1.lines.some((l) => l.product_id === other.id)).toBe(true)
    expect(t2.lines.some((l) => l.product_id === other.id)).toBe(false)
  })

  test('a double tap on a slow network writes one check and one set of movements', async ({ page }) => {
    const s = await setup('D66 Double')
    await page.goto(`/batches/${s.batchId}/turns/1`)
    await openTurnStages(page)
    await startTurn(page)
    await expect(page.getByTestId('turn-status')).toHaveText('Brewing')
    const h = await lineId(s.batchId, s.hop)
    await page.route('**/turns/1/checks', async (route) => {
      await new Promise((r) => setTimeout(r, 1500))
      await route.continue()
    })
    await page.getByTestId(`${h}-check`).dblclick()
    await expect(page.getByTestId(`${h}-checked`)).toBeVisible()
    await expect.poll(async () => (await used(s.hop.id)).length).toBe(2)
    expect((await screenOf(s.batchId)).lines.filter((l) => l.check).length).toBe(1)
  })
})

test.describe('Undo start (LEAD 4)', () => {
  test.use({ storageState: authFile('brewer1'), viewport: { width: 1440, height: 1100 } })

  test('the holder undoes a start from the menu: Not started, the batch planned again; refused once a line is checked', async ({ page }) => {
    const s = await setup('D66 Undo')
    await page.goto(`/batches/${s.batchId}/turns/1`)
    await openTurnStages(page)
    await startTurn(page)
    await expect(page.getByTestId('turn-status')).toHaveText('Brewing')
    const numbered = (await screenOf(s.batchId)).batch.number
    expect(numbered).not.toMatch(/^[PX]\d+$/)

    await page.getByTestId('turn-menu').click()
    await page.getByTestId('turn-undo-start').click()
    await page.getByTestId('turn-undo-start-confirm').getByRole('button', { name: 'Undo start' }).click()
    await expect(page.getByTestId('turn-status')).toHaveText('Not started')
    await expect(page.getByTestId('turn-banner')).toHaveText("Turn 1's start is undone. The batch is planned again.")
    const after = await screenOf(s.batchId)
    expect(after.batch.status).toBe('planned')
    // The batch number is freed: the batch shows its P-number again.
    expect(after.batch.number).toMatch(/^P\d+$/)

    // Started again and a line checked: the menu offers no Undo start; the API refuses with the sentence.
    await startTurn(page)
    // D74 Stop 6: the start saved before the lines are read (a line has no id until then).
    await expect(page.getByTestId('turn-status')).toHaveText('Brewing')
    const h = await lineId(s.batchId, s.hop)
    await page.getByTestId(`${h}-check`).click()
    await expect(page.getByTestId(`${h}-checked`)).toBeVisible()
    await page.getByTestId('turn-menu').click()
    await expect(page.getByTestId('turn-history-open')).toBeVisible()
    await expect(page.getByTestId('turn-undo-start')).toHaveCount(0)
    await page.keyboard.press('Escape')
    const lock = (await screenOf(s.batchId)).turn.lock_version
    const res = await (await apiAs('brewer1')).post(`${P}/batches/${s.batchId}/turns/1/undo_start`, { data: { lock_version: lock } })
    expect(res.status()).toBe(422)
    expect(await res.text()).toContain("Turn 1 has lines checked off, so its start can't be undone. Un-check them first.")
  })

  // D72 Stop 6a gap 13: a turn someone else holds offers brewer1 no Undo start
  // (LEAD 4: the holder or a Brewery manager); the API refuses with a sentence.
  test("another member's turn: no Undo start in the menu; the API's refusal is a sentence", async ({ page }) => {
    const s = await setup('D66 Undo other')
    const other = await apiAs('brewer2')
    const started = await other.post(`${P}/batches/${s.batchId}/turns/1/start`, { data: {} })
    expect(started.status(), await started.text()).toBe(200)
    await page.goto(`/batches/${s.batchId}/turns/1`)
    await expect(page.getByTestId('turn-status')).toHaveText('Brewing')
    await page.getByTestId('turn-menu').click()
    await expect(page.getByTestId('turn-history-open')).toBeVisible()
    await expect(page.getByTestId('turn-undo-start')).toHaveCount(0)
    await page.keyboard.press('Escape')
    const lock = (await screenOf(s.batchId)).turn.lock_version
    const res = await (await apiAs('brewer1')).post(`${P}/batches/${s.batchId}/turns/1/undo_start`, { data: { lock_version: lock } })
    expect(res.status()).toBe(403)
    expect(await res.text()).toContain('who is brewing this turn, or a Brewery manager can undo its start.')
  })
})

test.describe('phone (360 px)', () => {
  test.use({ storageState: authFile('brewer1'), viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true })

  // D66 §5.1 (at the gate, LEAD 2): brew day's @smoke test.
  test('one column, no sideways scroll, a line checked off', { tag: '@smoke' }, async ({ page }) => {
    const s = await setup('D66 Phone')
    await page.goto(`/batches/${s.batchId}/turns/1`)
    await openTurnStages(page)
    await startTurn(page)
    await expect(page.getByTestId('turn-status')).toHaveText('Brewing') // D74 Stop 6d: started before the lines are read
    const h = await lineId(s.batchId, s.hop)
    await expect(page.getByTestId(h)).toBeVisible()
    const [grist, boil] = [await page.getByTestId('turn-section-grist').boundingBox(), await page.getByTestId('turn-section-boil').boundingBox()]
    expect(boil!.y).toBeGreaterThan(grist!.y + grist!.height - 1)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    await page.getByTestId(`${h}-check`).tap()
    await expect(page.getByTestId(`${h}-amount-text`)).toHaveText('2 lb')
  })
})

// D72 Stop 2 (decision 6): "Brewing: Ana on <the device>".
const DEVICE = 'Brewhouse tablet'

test.describe('the brewhouse device, with staff codes', () => {
  test.use({ storageState: authFile('breweryDevice'), viewport: { width: 1280, height: 800 } })
  let ana: Coded | null = null
  let ben: Coded | null = null
  test.beforeAll(async () => {
    ana = await staffWithCode('D66 Ana')
    ben = await staffWithCode('D66 Ben')
  })
  test.afterAll(async () => retireCoded([ana, ben]))

  const enter = async (page: Page, code: string) => {
    await expect(page.getByTestId('turn-code-dialog')).toBeVisible()
    await page.getByTestId('turn-staff-code').fill(code)
    await page.getByTestId('turn-code-submit').click()
    await expect(page.getByTestId('turn-code-dialog')).toHaveCount(0)
  }
  const first = (c: Coded | null) => c!.person.name.split(' ')[0]

  test('Start asks a code; checks send it; "Not Ana?" once; Hand over to Ben', async ({ page }) => {
    const s = await setup('D66 Device')
    await page.goto(`/batches/${s.batchId}/turns/1`)
    await openTurnStages(page)
    await startTurn(page)
    await enter(page, ana!.code)
    await expect(page.getByTestId('turn-brewer')).toHaveText(`Brewing: ${ana!.person.name} on ${DEVICE}`)

    // Ana's checks: no question.
    const g = await lineId(s.batchId, s.grain)
    await page.getByTestId(`${g}-check`).click()
    await expect(page.getByTestId(`${g}-checked`)).toContainText(`· ${first(ana)}`)
    await expect(page.getByTestId(`${g}-checked`)).toContainText('on ')
    await expect(page.getByTestId('turn-code-dialog')).toHaveCount(0)

    // Ben checks the hop once, with his code; the screen stays Ana's.
    const h = await lineId(s.batchId, s.hop)
    await page.getByTestId('turn-not-holder').click()
    await page.getByTestId(`${h}-check`).click()
    await enter(page, ben!.code)
    await expect(page.getByTestId(`${h}-checked`)).toContainText(`· ${first(ben)}`)
    await expect(page.getByTestId('turn-brewer')).toHaveText(`Brewing: ${ana!.person.name} on ${DEVICE}`)

    // Hand over: Ben's code; the screen is his.
    await page.getByTestId('turn-hand-over').click()
    await enter(page, ben!.code)
    await expect(page.getByTestId('turn-brewer')).toHaveText(`Brewing: ${ben!.person.name} on ${DEVICE}`)
    const screen = await screenOf(s.batchId)
    expect(screen.turn.holder?.name).toBe(ben!.person.name)
    expect(screen.history.filter((e) => e.kind === 'handed_over').length).toBe(1)

    // §5.1 (at the gate): on the device too, the batch number opens the batch page (view only).
    await page.getByTestId('turn-batch-link').click()
    await expect(page).toHaveURL(new RegExp(`/batches/${s.batchId}$`))
  })

  test('30 idle minutes: the next check asks for the code again', async ({ page }) => {
    await page.clock.install()
    const s = await setup('D66 Idle')
    await page.goto(`/batches/${s.batchId}/turns/1`)
    await openTurnStages(page)
    await startTurn(page)
    await enter(page, ana!.code)
    await expect(page.getByTestId('turn-brewer')).toHaveText(`Brewing: ${ana!.person.name} on ${DEVICE}`)
    await page.clock.fastForward('31:00')
    const g = await lineId(s.batchId, s.grain)
    await page.getByTestId(`${g}-check`).click()
    await enter(page, ana!.code)
    await expect(page.getByTestId(`${g}-checked`)).toContainText(`· ${first(ana)}`)
  })
})
