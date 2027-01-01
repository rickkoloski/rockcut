import { test, expect, type Page } from '@playwright/test'
import { authFile } from '../../config/test-env'
import { apiAs } from './helpers'
import { today, templateId } from './schedule'
import { NeedRecipes } from './need'
import { cleanupIngredients, expectNoSidewaysScroll, makeHopLot, makeHopProduct, makeLot, makeProduct } from '../ingredients/helpers'
import { retireCoded, staffWithCode, type Coded } from './device'
import { lineAction, stage, waitOutMidnight } from './turn'

// D72 Stop 2 (spec §4.4, §5, decisions 10–12, 37; L4, L5): the turn's lines.
//   * the shared line row in its three forms: one row (desktop 1440 × 900),
//     the row with the lot under the name (tablet 800 × 1154), and a card
//     (phone 360 × 780);
//   * the ⋮ items for an unchecked line, a checked line and a line added on
//     brew day (Remove); "Asks for a staff code" on the brewhouse device;
//   * the lot link opens the lot picker; "+ Add addition" opens Add line with
//     the stage's section and use;
//   * before Start: a change saves and Check is disabled with its reason;
//   * Check with an Added at a few minutes back: "Added 09:50 · 58 min to
//     flame out · … IBU (plan …)"; Correct Added at, then the Turn log's
//     sentence;
//   * D69 Stop 0 (option B): a boil hop checked before the boil starts shows
//     "Boil · 60 min · … IBU (plan …)"; once the boil has a time, the full form.
// Worker-safe (D71): the test's own [TEST-TEMP] products, lots, brands,
// recipes, batches and staff (codes); clean-up by exact id (checks
// un-checked, readings cleared, starts undone by a Brewery manager, then the
// batches deleted).

const P = '/api/production'
const ALE = '[SEED] Standard ale'
const recipes = new NeedRecipes()
const batches: number[] = []

interface Check {
  id: number
  lock_version: number
}
interface Line {
  id: number | null
  version_line_id: number | null
  use: string | null
  section: string
  check: Check | null
}
interface Screen {
  turn: { status: string; lock_version: number }
  lines: Line[]
  salts: { check: Check | null }[]
  readings: Record<string, { lock_version: number }>
  history: { kind: string; text?: string | null }[]
}

test.beforeEach(() => test.slow())
test.afterEach(async () => {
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
      for (const [key, r] of Object.entries(screen.readings)) {
        const del = await api.delete(`${P}/batches/${id}/turns/${n}/readings/${key}`, { data: { lock_version: r.lock_version } })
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

const ok = async (res: Awaited<ReturnType<Awaited<ReturnType<typeof apiAs>>['get']>>, status = 200) => {
  expect(res.status(), await res.text()).toBe(status)
  return (await res.json()) as { data: unknown }
}

const base = (batchId: number, n = 1) => `${P}/batches/${batchId}/turns/${n}`
const turnUrl = (batchId: number, n = 1) => `/batches/${batchId}/turns/${n}`
const screenOf = async (batchId: number) => (await ok(await (await apiAs('brewer1')).get(base(batchId)))).data as Screen

/** A recipe (200 lb grain, a 2 lb boil hop, a 1 lb whirlpool hop), a batch on it today in 2 turns. */
async function setup(label: string) {
  const grain = await makeProduct(`${label} malt`)
  await makeLot(grain, 8, 30)
  const hop = await makeHopProduct(`${label} hop`)
  await makeHopLot(hop, '10', 30, '12')
  await makeHopLot(hop, '10', 20, '14')
  const brand = await recipes.brand(label)
  const r = await recipes.recipe(brand.id, `${label} recipe`, [
    { section: 'grist', product_id: grain.id, amount: 200 },
    { section: 'hop_brew_day', ingredient_id: hop.ingredient_id!, form: 'T90 Pellet', amount: 2 },
    { section: 'hop_brew_day', ingredient_id: hop.ingredient_id!, form: 'T90 Pellet', amount: 1, use: 'whirlpool' },
  ])
  const made = await ok(
    await (await apiAs('brewer1')).post(`${P}/batches`, {
      data: { brand_id: brand.id, template_id: await templateId(ALE), brew_on: today(), volume_bbl: 14, tank_ids: [], recipe_version_id: r.v10, turns: 2 },
    }),
    201,
  )
  const batchId = (made.data as { batches: { id: number }[] }).batches[0].id
  batches.push(batchId)
  return { batchId, hop }
}

async function start(batchId: number) {
  await ok(await (await apiAs('brewer1')).post(`${base(batchId)}/start`, { data: {} }))
}

/** The row's test id of the line with `use` (the screen's own id: a copy line's, else the version's). */
async function rowOf(batchId: number, use: string) {
  const l = (await screenOf(batchId)).lines.find((x) => x.use === use && x.section === 'hop_brew_day')!
  return `turn-line-${l.id ?? l.version_line_id}`
}

/** Denver's wall clock at `ms`, "HH:MM" (the API reads HH:MM on the turn's day in Denver). */
function denver(ms: number) {
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Denver', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(ms))
}

async function openStage(page: Page, id: string) {
  const s = stage(page, id)
  if ((await s.getAttribute('data-open')) !== 'true') await page.getByTestId(`turn-stage-${id}-toggle`).click()
  await expect(s).toHaveAttribute('data-open', 'true')
}

const menuItems = async (page: Page, row: string) => {
  await page.getByTestId(`${row}-menu`).click()
  const list = page.getByTestId(`${row}-menu-list`).getByRole('menuitem')
  const items = await list.allTextContents()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId(`${row}-menu-list`).getByRole('menuitem')).toHaveCount(0)
  return items
}

async function shotStage(page: Page, id: string, name: string) {
  await stage(page, id).screenshot({ path: test.info().outputPath(`${name}.png`) })
}

test.describe('desktop (1440 × 900, brewer1)', () => {
  test.use({ storageState: authFile('brewer1'), viewport: { width: 1440, height: 900 } })

  test('before Start: ⋮ Change amount or time… saves; Check is disabled with its reason', async ({ page }) => {
    const s = await setup('D72 Lines before')
    await page.goto(turnUrl(s.batchId))
    await expect(page.getByTestId('turn-status')).toHaveText('Not started')
    await openStage(page, 'boil')
    const row = await rowOf(s.batchId, 'boil')
    await expect(page.getByTestId(row)).toHaveAttribute('data-form', 'row')
    await expect(page.getByTestId(`${row}-check`)).toBeDisabled()
    await expect(page.getByTestId(`${row}-check-why`)).toHaveAttribute('aria-label', 'Start the turn to check lines off.')
    expect(await menuItems(page, row)).toEqual(['Change amount or time…', 'Change lot or split lots…'])

    await lineAction(page, row, 'change')
    await page.getByTestId('turn-change-amount').fill('2.5')
    await page.getByTestId('turn-change-minutes').fill('55')
    await page.getByTestId('turn-change-save').click()
    await expect(page.getByTestId('turn-change-dialog')).toBeHidden()
    const after = await rowOf(s.batchId, 'boil')
    await expect(page.getByTestId(`${after}-detail`)).toContainText('planned 2.5 lb')
    await expect(page.getByTestId(`${after}-when`)).toHaveText('55 min')
    expect((await screenOf(s.batchId)).turn.status).toBe('not_started')
    expect((await screenOf(s.batchId)).history.some((e) => e.kind === 'changed' && /2 → 2\.5 lb/.test(e.text ?? ''))).toBe(true)
    await expect(page.getByTestId(`${after}-check`)).toBeDisabled()
  })

  // D72 Stop 6c gap 22: after a Change the check field shows the new planned amount, so Check draws it;
  // another person's Change arrives by the live refresh; text the person typed stays.
  test('gap 22: after a Change, own or by refresh, the check field shows the new amount and Check draws it; typed text stays', async ({ page }) => {
    const s = await setup('D72 Lines gap22')
    await start(s.batchId)
    await page.goto(turnUrl(s.batchId))
    await expect(page.getByTestId('turn-status')).not.toHaveText('Not started')
    for (const id of ['mash', 'boil', 'post_boil']) await openStage(page, id)
    const boil = await rowOf(s.batchId, 'boil')
    const whirl = await rowOf(s.batchId, 'whirlpool')
    const grainLine = (await screenOf(s.batchId)).lines.find((l) => l.section === 'grist')!
    const grain = `turn-line-${grainLine.id}`
    await expect(page.getByTestId(`${boil}-amount`)).toHaveValue('2')

    // Own Change 2 → 2.5 lb, this turn: the field follows without a reload.
    await lineAction(page, boil, 'change')
    await page.getByTestId('turn-change-amount').fill('2.5')
    await page.getByTestId('turn-change-save').click()
    await expect(page.getByTestId('turn-change-dialog')).toBeHidden()
    await expect(page.getByTestId(`${boil}-detail`)).toContainText('planned 2.5 lb')
    await expect(page.getByTestId(`${boil}-amount`)).toHaveValue('2.5')

    // The person types in the grain's loose lb; then brewer2 changes the grain and the whirlpool hop.
    await page.getByTestId(`${grain}-loose`).fill('7')
    const other = await apiAs('brewer2')
    const w = (await screenOf(s.batchId)).lines.find((l) => l.use === 'whirlpool' && l.section === 'hop_brew_day')!
    await ok(await other.patch(`${base(s.batchId)}/lines/${w.id}`, { data: { scope: 'turn', amount_text: '1.25' } }))
    await ok(await other.patch(`${base(s.batchId)}/lines/${grainLine.id}`, { data: { scope: 'turn', amount_text: '1250' } }))
    await expect(page.getByTestId(`${whirl}-detail`)).toContainText('planned 1.25 lb', { timeout: 30_000 })
    await expect(page.getByTestId(`${whirl}-amount`)).toHaveValue('1.25')
    await expect(page.getByTestId(`${grain}-detail`)).toContainText('planned 1,250 lb', { timeout: 30_000 })
    await expect(page.getByTestId(`${grain}-loose`)).toHaveValue('7')
    // Gap 21: the Turn log says 1,250, not "1".
    await openStage(page, 'log')
    await expect(page.getByTestId('turn-log')).toContainText(/: 200 → 1,250 lb \(this turn\)/)

    // Check posts the new amounts.
    await page.getByTestId(`${boil}-check`).click()
    await expect(page.getByTestId(`${boil}-amount-text`)).toHaveText('2.5 lb')
    await page.getByTestId(`${whirl}-check`).click()
    await expect(page.getByTestId(`${whirl}-amount-text`)).toHaveText('1.25 lb')
    const checked = (await screenOf(s.batchId)).lines.filter((l) => l.section === 'hop_brew_day').map((l) => Number((l.check as unknown as { amount: string }).amount))
    expect(checked.sort()).toEqual([1.25, 2.5])
  })

  // D72 Stop 6c gap 25: Correct… with only a new amount, on a check split over two lots, keeps the split,
  // scaled; the dialog shows the lots it will draw; a lot short of its share asks for a pick.
  test('gap 25: correcting only the amount of a split check keeps the split, scaled; the dialog says so first', async ({ page }) => {
    const s = await setup('D72 Lines gap25')
    await start(s.batchId)
    const api = await apiAs('brewer1')
    const raw = (await ok(await api.get(base(s.batchId)))).data as { lines: (Line & { item: string; name: string })[]; lots: Record<string, { id: number; lot_number: string }[]> }
    const hopLine = raw.lines.find((l) => l.use === 'boil' && l.section === 'hop_brew_day')!
    const [a, b] = raw.lots[hopLine.item]
    await ok(await api.post(`${base(s.batchId)}/checks`, { data: { line_id: hopLine.id, amount: '1', lots: [{ lot_id: a.id, amount: '0.3' }, { lot_id: b.id, amount: '0.7' }] } }))

    await page.goto(turnUrl(s.batchId))
    await openStage(page, 'boil')
    const row = `turn-line-${hopLine.id}`
    await lineAction(page, row, 'correct')
    await page.getByTestId('turn-correct-amount').fill('1.1')
    await expect(page.getByTestId('turn-correct-draws')).toHaveText(`Draws ${a.lot_number} 0.33 lb + ${b.lot_number} 0.77 lb: the same split, scaled.`)
    await page.getByTestId('turn-correct-save').click()
    await expect(page.getByTestId('turn-correct-dialog')).toHaveCount(0)
    await expect(page.getByTestId(`${row}-amount-text`)).toHaveText('1.1 lb')
    const lotsOf = async () => {
      const c = (await screenOf(s.batchId)).lines.find((l) => l.id === hopLine.id)!.check as unknown as { lots: { lot_id: number; amount: string }[] }
      return c.lots.map((l) => [l.lot_id, Number(l.amount)]).sort()
    }
    expect(await lotsOf()).toEqual([[a.id, 0.33], [b.id, 0.77]].sort())
    const history = (await screenOf(s.batchId)).history.filter((e) => e.kind === 'corrected').map((e) => e.text)
    expect(history).toContain(`Changed ${hopLine.name}: 1 lb ${a.lot_number} + ${b.lot_number} → 1.1 lb ${a.lot_number} + ${b.lot_number}`)

    // 40 lb: the first lot's share (12 lb) is more than its 10 lb. Save waits for a pick.
    await lineAction(page, row, 'correct')
    await page.getByTestId('turn-correct-amount').fill('40')
    await expect(page.getByTestId('turn-correct-short')).toContainText(`Lot ${a.lot_number} has 10 lb, less than its share of the new amount (12 lb). Pick the lot to draw from.`)
    await expect(page.getByTestId('turn-correct-save')).toBeDisabled()
    await page.getByTestId('turn-correct-cancel').click()
    expect(await lotsOf()).toEqual([[a.id, 0.33], [b.id, 0.77]].sort())
  })

  // D72 Stop 6d gap 28: the split check's Correct dialog shows its Lot field's choice, "Same lots, scaled"
  // (not a blank field); Change… shows "Use order" the same way.
  test('gap 28: the Lot field shows "Same lots, scaled" on a split check, "Use order" in Change…', async ({ page }) => {
    const s = await setup('D72 Lines gap28')
    await start(s.batchId)
    const api = await apiAs('brewer1')
    const raw = (await ok(await api.get(base(s.batchId)))).data as { lines: (Line & { item: string })[]; lots: Record<string, { id: number }[]> }
    const hopLine = raw.lines.find((l) => l.use === 'boil' && l.section === 'hop_brew_day')!
    const [a, b] = raw.lots[hopLine.item]
    await ok(await api.post(`${base(s.batchId)}/checks`, { data: { line_id: hopLine.id, amount: '1', lots: [{ lot_id: a.id, amount: '0.3' }, { lot_id: b.id, amount: '0.7' }] } }))

    await page.goto(turnUrl(s.batchId))
    for (const id of ['boil', 'post_boil']) await openStage(page, id)
    await lineAction(page, `turn-line-${hopLine.id}`, 'correct')
    await expect(page.getByTestId('turn-correct-lot')).toHaveText('Same lots, scaled')
    await page.getByTestId('turn-correct-cancel').click()

    await lineAction(page, await rowOf(s.batchId, 'whirlpool'), 'change')
    await expect(page.getByTestId('turn-change-lot')).toHaveText('Use order')
  })

  // D72 Stop 6d gap 31: typing in Change…'s Hop field searches the list (it snapped back to the line's hop
  // and the list narrowed to it); picking from the filtered list swaps the hop.
  test('gap 31: the Hop field in Change… can be searched; picking a match swaps the hop', async ({ page }) => {
    const s = await setup('D72 Lines gap31')
    const other = await makeHopProduct('D72 Lines gap31 Zeta')
    await makeHopLot(other, '10', 10, '13')
    await start(s.batchId)
    await page.goto(turnUrl(s.batchId))
    await openStage(page, 'boil')
    const row = await rowOf(s.batchId, 'boil')
    await lineAction(page, row, 'change')
    const field = page.getByTestId('turn-change-product')
    await expect(field).toHaveValue(`${s.hop.ingredient!.name} T90 Pellet`)
    await field.click()
    await field.fill('')
    // It snapped back when the screen re-rendered: wait for the live refresh to come in, then a frame.
    const refreshed = page.waitForResponse((r) => r.request().method() === 'GET' && new URL(r.url()).pathname === base(s.batchId), { timeout: 30_000 })
    await field.pressSequentially('gap31 Zeta', { delay: 30 })
    await refreshed
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(null)))))
    await expect(field).toHaveValue('gap31 Zeta')
    const options = page.getByRole('listbox').getByRole('option')
    await expect(options).toHaveCount(1)
    await expect(options).toContainText(`${other.ingredient!.name} T90 Pellet`)
    await options.click()
    await expect(field).toHaveValue(`${other.ingredient!.name} T90 Pellet`)
    await page.getByTestId('turn-change-save').click()
    await expect(page.getByTestId('turn-change-dialog')).toBeHidden()
    const swapped = (await screenOf(s.batchId)).history.find((e) => e.kind === 'changed')
    expect(swapped?.text).toContain(`now ${other.ingredient!.name} T90 Pellet`)
  })

  test('the row; the ⋮ items; the lot link opens the picker; + Add addition presets the use; a brew-day line has Remove', async ({ page }) => {
    const s = await setup('D72 Lines row')
    await start(s.batchId)
    await page.goto(turnUrl(s.batchId))
    await openStage(page, 'boil')
    const row = await rowOf(s.batchId, 'boil')
    await expect(page.getByTestId(row)).toHaveAttribute('data-form', 'row')
    await expect(page.getByTestId(`${row}-when`)).toHaveText('60 min')
    await expect(page.getByTestId(`${row}-check`)).toBeEnabled()
    await expect(page.getByTestId(`${row}-added-at`)).toHaveAttribute('placeholder', 'Now')

    // Unchecked: Change and the lot picker (no Remove: it's the recipe's line); no staff-code line for a person.
    expect(await menuItems(page, row)).toEqual(['Change amount or time…', 'Change lot or split lots…'])
    await page.getByTestId(`${row}-menu`).click()
    await expect(page.getByTestId(`${row}-menu-note`)).toHaveCount(0)
    await page.keyboard.press('Escape')

    // The lot link opens the picker (the lot or Split lots).
    await page.getByTestId(`${row}-lot-link`).click()
    await expect(page.getByTestId('turn-lot-dialog')).toBeVisible()
    await expect(page.getByTestId(`${row}-lot`)).toBeVisible()
    await page.getByTestId(`${row}-split`).click()
    await expect(page.getByTestId(`${row}-split-lots`)).toBeVisible()
    await page.getByTestId('turn-lot-cancel').click()
    await expect(page.getByTestId('turn-lot-dialog')).toHaveCount(0)

    // Checked: Correct and Un-check.
    await page.getByTestId(`${row}-check`).click()
    await expect(page.getByTestId(`${row}-checked`)).toContainText('✓ Added')
    expect(await menuItems(page, row)).toEqual(['Correct amount, lot, or time added…', 'Un-check'])

    // + Add addition: each stage's section and use.
    const presets: [string, string, string | null][] = [
      ['boil', 'Hops', 'Boil'],
      ['post_boil', 'Hops', 'Whirlpool'],
      ['mash', 'Grist', null],
      ['lauter', 'Salt', null], // D72 Stop 3 (lead decision 4): a water salt at kettle fill (d72-timers)
    ]
    for (const [id, section, use] of presets) {
      await openStage(page, id)
      await page.getByTestId(`turn-add-addition-${id}`).click()
      const dialog = page.getByTestId('turn-add-line-dialog')
      await expect(dialog.getByTestId('turn-add-line-section'), id).toHaveText(section)
      if (use) await expect(dialog.getByTestId('turn-add-line-use'), id).toHaveText(use)
      else await expect(dialog.getByTestId('turn-add-line-use')).toHaveCount(0)
      await page.keyboard.press('Escape')
      await expect(dialog).toHaveCount(0)
    }

    // Add a boil hop on brew day: its ⋮ has Remove; Remove takes it off.
    await page.getByTestId('turn-add-addition-boil').click()
    const dialog = page.getByTestId('turn-add-line-dialog')
    await dialog.getByTestId('turn-add-line-product').fill('D72 Lines row hop')
    await page.getByRole('option', { name: /D72 Lines row hop/ }).first().click()
    await dialog.getByTestId('turn-add-line-amount').fill('0.5')
    await dialog.getByTestId('turn-add-line-minutes').fill('10')
    await dialog.getByTestId('turn-add-line-save').click()
    await expect(dialog).toHaveCount(0)
    const added = (await screenOf(s.batchId)).lines.find((l) => (l as unknown as { added_on_brew_day: boolean }).added_on_brew_day)!
    const addedRow = `turn-line-${added.id}`
    await expect(page.getByTestId(`${addedRow}-added`)).toBeVisible()
    expect(await menuItems(page, addedRow)).toEqual(['Change lot or split lots…', 'Remove'])
    await lineAction(page, addedRow, 'remove')
    await page.getByTestId(`${addedRow}-remove-confirm`).getByRole('button', { name: 'Remove' }).click()
    await expect(page.getByTestId(addedRow)).toHaveCount(0)
  })

  test('option B: a boil hop checked before the boil starts shows its plan; then the full form', async ({ page }) => {
    await waitOutMidnight()
    const s = await setup('D72 Lines plan')
    await start(s.batchId)
    await page.goto(turnUrl(s.batchId))
    await openStage(page, 'boil')
    const row = await rowOf(s.batchId, 'boil')
    await expect(page.getByTestId(`${row}-detail`)).toHaveText('Boil · 60 min · planned 2 lb')
    await page.getByTestId(`${row}-check`).click()
    await expect(page.getByTestId(`${row}-checked`)).toBeVisible()
    // No boil time yet: the scheduled minutes, the IBU and the plan.
    await expect(page.getByTestId(`${row}-detail`)).toHaveText(/^Boil · 60 min · \d+(\.\d)? IBU \(plan \d+(\.\d)?\)$/)
    // The boil a minute ago: Added, the minutes to flame out, the IBU and the plan.
    await ok(await (await apiAs('brewer1')).post(`${base(s.batchId)}/readings`, { data: { key: 'boil', at: denver(Date.now() - 60_000) } }))
    await page.reload()
    await openStage(page, 'boil')
    await expect(page.getByTestId(`${row}-detail`)).toHaveText(/^Added \d\d:\d\d · \d+(\.\d)? min to flame out · \d+(\.\d)? IBU \(plan \d+(\.\d)?\)$/)
  })

  test('Check with Added at a few minutes back: the minutes to flame out and the IBU; Correct Added at; the Turn log sentence', async ({ page }) => {
    await waitOutMidnight()
    const s = await setup('D72 Lines added')
    await start(s.batchId)
    // Start can't be backdated, and Added at can't be before the start or more than 2 minutes ahead (L4):
    // the hop at the first whole minute after Start, the boil (a reading, no bound) 2 minutes before it,
    // and the Correct a minute later.
    const MIN = 60_000
    const hopMs = Math.ceil(Date.now() / MIN) * MIN
    const boilAt = denver(hopMs - 2 * MIN)
    const addedAt = denver(hopMs)
    const corrected = denver(hopMs + MIN)
    await ok(await (await apiAs('brewer1')).post(`${base(s.batchId)}/readings`, { data: { key: 'boil', at: boilAt } }))
    await page.goto(turnUrl(s.batchId))
    await openStage(page, 'boil')
    const row = await rowOf(s.batchId, 'boil')
    await expect(page.getByTestId(`${row}-detail`)).toHaveText('Boil · 60 min · planned 2 lb')

    await page.getByTestId(`${row}-added-at`).fill(addedAt)
    await page.getByTestId(`${row}-check`).click()
    await expect(page.getByTestId(`${row}-checked`)).toContainText(`✓ Added ${addedAt}`)
    // Boil at HH:MM, the hop 2 minutes later: 58 minutes to the planned flame out.
    await expect(page.getByTestId(`${row}-detail`)).toHaveText(new RegExp(`^Added ${addedAt} · 58 min to flame out · \\d+(\\.\\d)? IBU \\(plan \\d+(\\.\\d)?\\)$`))
    const before = await page.getByTestId(`${row}-detail`).textContent()
    await shotStage(page, 'boil', 'lines-boil-desktop')

    // Correct Added at: 57 minutes now, a lower IBU; the Turn log says what changed.
    await lineAction(page, row, 'correct')
    await expect(page.getByTestId('turn-correct-added-at')).toHaveValue(addedAt)
    await page.getByTestId('turn-correct-added-at').fill(corrected)
    await page.getByTestId('turn-correct-save').click()
    await expect(page.getByTestId('turn-correct-dialog')).toHaveCount(0)
    await expect(page.getByTestId(`${row}-detail`)).toHaveText(new RegExp(`^Added ${corrected} · 57 min to flame out · `))
    const ibu = (t: string | null) => Number(/· ([\d.]+) IBU/.exec(t ?? '')![1])
    expect(ibu(await page.getByTestId(`${row}-detail`).textContent())).toBeLessThan(ibu(before))

    await openStage(page, 'log')
    await expect(page.getByTestId('turn-log-row').first()).toContainText(`added at: ${addedAt} → ${corrected}`)
  })
})

test.describe('tablet (800 × 1154, breweryDevice)', () => {
  test.use({ storageState: authFile('breweryDevice'), viewport: { width: 800, height: 1154 } })
  let ana: Coded | null = null
  test.beforeAll(async () => {
    ana = await staffWithCode('D72 Lines Ana')
  })
  test.afterAll(async () => retireCoded([ana]))

  test('the row with the lot under the name; ⋮ says "Asks for a staff code"; a change asks for one', async ({ page }) => {
    const s = await setup('D72 Lines tab')
    await start(s.batchId)
    await page.goto(turnUrl(s.batchId))
    await expect(page.getByTestId('turn-page')).toHaveAttribute('data-layout', 'tablet')
    await openStage(page, 'post_boil')
    const row = await rowOf(s.batchId, 'whirlpool')
    await expect(page.getByTestId(row)).toHaveAttribute('data-form', 'row-lot-under')
    // The lot link sits under the name, not in a column of its own.
    const [name, lot, when] = await Promise.all([`${row}-name`, `${row}-lot-link`, `${row}-when`].map(async (id) => (await page.getByTestId(id).boundingBox())!))
    expect(lot.y).toBeGreaterThan(name.y + name.height - 1)
    expect(Math.abs(lot.x - name.x)).toBeLessThan(2)
    expect(when.x).toBeLessThan(name.x)
    for (const id of [`${row}-menu`, `${row}-check`]) expect((await page.getByTestId(id).boundingBox())!.height, id).toBeGreaterThanOrEqual(47.5)

    await page.getByTestId(`${row}-menu`).click()
    await expect(page.getByTestId(`${row}-menu-note`)).toHaveText('Asks for a staff code')
    await page.getByTestId(`${row}-change`).click()
    await page.getByTestId('turn-change-amount').fill('1.5')
    await page.getByTestId('turn-change-save').click()
    await expect(page.getByTestId('turn-code-dialog')).toBeVisible()
    await page.getByTestId('turn-staff-code').fill(ana!.code)
    await page.getByTestId('turn-code-submit').click()
    await expect(page.getByTestId('turn-code-dialog')).toHaveCount(0)
    await expect(page.getByTestId('turn-change-dialog')).toBeHidden()
    const changed = (await screenOf(s.batchId)).history.find((e) => e.kind === 'changed')
    expect(changed?.text).toMatch(/1 → 1\.5 lb/)
    await expectNoSidewaysScroll(page)

    await openStage(page, 'boil')
    await shotStage(page, 'boil', 'lines-boil-tablet')
  })
})

test.describe('phone (360 × 780, brewer2)', () => {
  test.use({ storageState: authFile('brewer2'), viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true })

  test('lines as cards: when, name, ⋮; the detail; the lot and amount; Added at and a full-width Check', async ({ page }) => {
    const s = await setup('D72 Lines phone')
    await start(s.batchId)
    await page.goto(turnUrl(s.batchId))
    await openStage(page, 'boil')
    const row = await rowOf(s.batchId, 'boil')
    const card = page.getByTestId(row)
    await expect(card).toHaveAttribute('data-form', 'card')
    const [c, check, menu, name] = await Promise.all([card, page.getByTestId(`${row}-check`), page.getByTestId(`${row}-menu`), page.getByTestId(`${row}-name`)].map(async (l) => (await l.boundingBox())!))
    // Check fills the card's width (but Added at beside it) at 44 px.
    expect(check.height).toBeGreaterThanOrEqual(43.5)
    expect(check.x + check.width).toBeGreaterThan(c.x + c.width - 20)
    expect(check.width).toBeGreaterThan(c.width * 0.5)
    expect(Math.abs(menu.y + menu.height / 2 - (name.y + name.height / 2))).toBeLessThan(16)
    await expectNoSidewaysScroll(page)
    await shotStage(page, 'boil', 'lines-boil-phone')

    await page.getByTestId(`${row}-check`).tap()
    await expect(page.getByTestId(`${row}-checked`)).toContainText('✓ Added')
    await page.getByTestId(`${row}-menu`).tap()
    await expect(page.getByTestId(`${row}-correct`)).toBeVisible()
    await expect(page.getByTestId(`${row}-uncheck`)).toBeVisible()
    // Phone Back closes the menu and stays on the turn.
    await page.goBack()
    await expect(page.getByTestId(`${row}-menu-list`).getByRole('menuitem')).toHaveCount(0)
    await expect(page).toHaveURL(new RegExp(`${turnUrl(s.batchId)}$`))
  })
})
