import { test, expect, type Page } from '@playwright/test'
import { authFile } from '../../config/test-env'
import { apiAs } from './helpers'
import { today, templateId } from './schedule'
import { NeedRecipes } from './need'
import { cleanupIngredients, expectNoSidewaysScroll, makeHopLot, makeHopProduct, makeLot, makeProduct } from '../ingredients/helpers'
import { retireCoded, staffWithCode, type Coded } from './device'
import { lineAction, openTurnStages } from './turn'

// D73 Stop 2 (spec §4.4, §11 "Entered later"): a turn whose Start was pressed
// on a day after its brew date.
//   * desktop (1440 × 900, brewer1): no timers, bell, countdowns, or wake
//     lock; the picker on every row and no Now; a 30 min hop's Check off
//     dialog starts from its planned time and its IBU equals the plan; grain
//     and First Wort check with no dialog and show the brew date with no
//     time; Boil with no time: the field is empty, and left empty the IBU
//     uses the recipe's minutes; Correct sets a time later; Edit on a
//     finished turn asks the same; yesterday's brew date keeps Now;
//   * two people: one has the dialog open while the other checks the line;
//     and a refresh doesn't change an open dialog;
//   * a day with no time, on a turn NOT entered later (`page.clock`);
//   * tablet (800 × 1154, breweryDevice with a staff code): the dialog, 48 px;
//   * phone (360 × 780, brewer2): the header and the dialog inside the
//     screen; Back closes the dialog.
// Any hour: typed times are on turns brewed two days ago, so both days have
// passed; the yesterday test types none. A flame out line can't be a hop:
// its rule is in ExUnit and vitest.
// Worker-safe (D71): the test's own [TEST-TEMP] products, lots, brands,
// recipes, batches and staff (codes); clean-up by exact id.

const P = '/api/production'
const ALE = '[SEED] Standard ale'
const recipes = new NeedRecipes()
const batches: number[] = []

interface Reading {
  at: string | null
  date: string | null
  time: string | null
  on_schedule: boolean
  lock_version: number
}
interface Line {
  id: number | null
  use: string | null
  section: string
  name: string
  planned_added_at: string | null
  check: { id: number; lock_version: number; added_at: string | null; added_time: string | null; added_date: string | null } | null
}
interface Screen {
  turn: { status: string; lock_version: number; entered_later: boolean; days: string[]; brew_date: string }
  lines: Line[]
  salts: { check: { id: number; lock_version: number } | null }[]
  readings: Record<string, Reading>
  history: { id: number; text?: string | null }[]
  hops: Record<string, { ibu: number; planned_ibu: number; minutes_actual?: number | null }>
}

test.beforeEach(() => test.slow())
test.afterEach(async () => {
  const api = await apiAs('brewer1')
  const mgr = await apiAs('breweryMgr')
  for (const id of batches.splice(0)) {
    const screen = await screenOf(id)
    for (const l of [...screen.lines, ...screen.salts]) {
      if (l.check) await ok(await api.delete(`${P}/turn_checks/${l.check.id}`, { data: { lock_version: l.check.lock_version } }))
    }
    for (const [key, r] of Object.entries(screen.readings)) await ok(await api.delete(`${base(id)}/readings/${key}`, { data: { lock_version: r.lock_version } }))
    if (screen.turn.status !== 'not_started') await ok(await mgr.post(`${base(id)}/undo_start`, { data: { lock_version: (await screenOf(id)).turn.lock_version } }))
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
const base = (batchId: number) => `${P}/batches/${batchId}/turns/1`
const turnUrl = (batchId: number) => `/batches/${batchId}/turns/1`
const screenOf = async (batchId: number) => (await ok(await (await apiAs('brewer1')).get(base(batchId)))).data as Screen
const newest = async (batchId: number) => (await screenOf(batchId)).history.reduce((a, b) => (b.id > a.id ? b : a)).text

/** "2026-12-29" → "Tue 12/29". */
const dayText = (d: string) => `${new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short' }).format(new Date(`${d}T12:00:00Z`))} ${Number(d.slice(5, 7))}/${Number(d.slice(8))}`
const daysBefore = (n: number) => {
  const d = new Date(`${today()}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() - n)
  return d.toISOString().slice(0, 10)
}

/** Turn 1 started now with a brew date `ago` days back: 200 lb grain and 2 lb of one hop at First Wort, 30 min, and whirlpool. */
async function setup(label: string, ago = 2) {
  const grain = await makeProduct(`${label} malt`)
  await makeLot(grain, 8, 30)
  const hop = await makeHopProduct(`${label} hop`)
  await makeHopLot(hop, '20', 30, '12')
  const brand = await recipes.brand(label)
  const h = { section: 'hop_brew_day' as const, ingredient_id: hop.ingredient_id!, form: 'T90 Pellet', amount: 2 }
  const r = await recipes.recipe(brand.id, `${label} recipe`, [
    { section: 'grist', product_id: grain.id, amount: 200 },
    { ...h, use: 'first_wort' },
    { ...h, minutes: 30 },
    { ...h, use: 'whirlpool', minutes: 20 },
  ])
  const api = await apiAs('brewer1')
  const made = await ok(
    await api.post(`${P}/batches`, { data: { brand_id: brand.id, template_id: await templateId(ALE), brew_on: today(), volume_bbl: 7, tank_ids: [], recipe_version_id: r.v10, turns: 1 } }),
    201,
  )
  const batchId = (made.data as { batches: { id: number }[] }).batches[0].id
  batches.push(batchId)
  await ok(await api.post(`${base(batchId)}/start`, { data: { brew_date: daysBefore(ago) } }))
  const s = await screenOf(batchId)
  // A grist line names no use.
  const id = (use: string) => s.lines.find((l) => (l.use ?? l.section) === use)!.id!
  return { batchId, days: s.turn.days, grain: `turn-line-${id('grist')}`, firstWort: `turn-line-${id('first_wort')}`, hop: `turn-line-${id('boil')}`, whirlpool: `turn-line-${id('whirlpool')}`, hopId: id('boil') }
}

async function record(batchId: number, key: string, at: string) {
  const r = (await screenOf(batchId)).readings[key]
  await ok(await (await apiAs('brewer1')).post(`${base(batchId)}/readings`, { data: { key, at, ...(r ? { lock_version: r.lock_version } : {}) } }))
}
const lineOf = async (batchId: number, id: number) => (await screenOf(batchId)).lines.find((l) => l.id === id)!
/** The hop's IBU on the turn is its planned IBU. */
async function expectIbuAsPlanned(s: { batchId: number; hopId: number }) {
  const h = (await screenOf(s.batchId)).hops[String(s.hopId)]
  expect(h.planned_ibu).toBeGreaterThan(0)
  expect(h.ibu).toBeCloseTo(h.planned_ibu, 6)
}

const dialog = (page: Page) => page.getByTestId('turn-check-dialog')
const addedAt = (page: Page) => page.getByTestId('turn-check-added-at')
const dialogDay = (page: Page, i: 0 | 1) => page.getByTestId(`turn-check-added-day-${i}`)
const pressed = (el: ReturnType<typeof dialogDay>, on = true) => expect(el).toHaveAttribute('aria-pressed', String(on))
const NO_TIME = 'Enter the time, or press the day again to clear it.'
const shot = async (page: Page, name: string) => page.screenshot({ path: test.info().outputPath(`${name}.png`) })

async function expectEnteredLater(page: Page, days: string[]) {
  await expect(page.getByTestId('turn-no-timers')).toHaveText('Entered later: no timers')
  await expect(page.getByTestId('turn-entered')).toHaveText(`Brew date ${dayText(days[0])} · entered ${dayText(today())}`)
  for (const id of ['turn-timer-step', 'turn-timer-next', 'turn-bell']) await expect(page.getByTestId(id)).toHaveCount(0)
}

test.describe('desktop (1440 × 900, brewer1)', () => {
  test.use({ storageState: authFile('brewer1'), viewport: { width: 1440, height: 900 } })

  test("no timers and no Now; a 30 min hop's dialog starts from its planned time, past midnight, and its IBU is the plan's", async ({ page }) => {
    const s = await setup('D73 Later hop')
    await record(s.batchId, 'boil', '23:50')
    await page.goto(turnUrl(s.batchId))
    await openTurnStages(page)
    await expectEnteredLater(page, s.days)
    for (const key of ['mash_in', 'boil', 'flame_out']) {
      await expect(page.getByTestId(`reading-${key}-days`)).toBeVisible()
      await expect(page.getByTestId(`reading-${key}-now`)).toHaveCount(0)
    }
    // Check alone on the hop's row; Added at, with no "Now", on the others.
    await expect(page.getByTestId(`${s.hop}-added-at`)).toHaveCount(0)
    await expect(page.getByTestId(`${s.grain}-added-at`)).not.toHaveAttribute('placeholder', 'Now')

    await page.getByTestId(`${s.hop}-check`).click()
    await expect(dialog(page)).toContainText(/Check off .*T90 Pellet, 2 lb/)
    await expect(page.getByTestId('turn-check-help')).toHaveText('Filled in with its planned time: 30 min left in the boil.')
    await expect(addedAt(page)).toHaveValue('00:20')
    await pressed(dialogDay(page, 1))
    await shot(page, 'later-dialog-desktop')

    // Cancel saves nothing.
    await page.getByTestId('turn-check-cancel').click()
    await expect(dialog(page)).toHaveCount(0)
    expect((await lineOf(s.batchId, s.hopId)).check).toBeNull()

    await page.getByTestId(`${s.hop}-check`).click()
    await page.getByTestId('turn-check-save').click()
    await expect(page.getByTestId(`${s.hop}-checked`)).toContainText(`✓ Added ${dayText(s.days[1])} 00:20`)
    await expect(page.getByTestId(`${s.hop}-detail`)).toContainText('30 min to flame out')
    expect((await lineOf(s.batchId, s.hopId)).check).toMatchObject({ added_time: '00:20', added_date: s.days[1] })
    await expectIbuAsPlanned(s)
  })

  test('grain, First Wort, and the whirlpool: no dialog, and the brew date with no time; a typed time is kept', async ({ page }) => {
    const s = await setup('D73 Later grain')
    await page.goto(turnUrl(s.batchId))
    await openTurnStages(page)
    for (const row of [s.grain, s.firstWort]) {
      await page.getByTestId(`${row}-check`).click()
      await expect(page.getByTestId(`${row}-checked`)).toContainText(`✓ ${dayText(s.days[0])} · `)
      await expect(page.getByTestId(`${row}-checked`)).not.toContainText(/\d\d:\d\d/)
      await expect(dialog(page)).toHaveCount(0)
    }
    await page.getByTestId(`${s.whirlpool}-added-at`).fill('13:05')
    await page.getByTestId(`${s.whirlpool}-check`).click()
    await expect(page.getByTestId(`${s.whirlpool}-checked`)).toContainText('✓ Added 13:05')
    const { lines } = await screenOf(s.batchId)
    expect(lines.filter((l) => l.check).map((l) => [l.use ?? l.section, l.check!.added_time])).toEqual(expect.arrayContaining([['grist', null], ['first_wort', null], ['whirlpool', '13:05']]))
  })

  test("Boil with no time: the field is empty; left empty, the recipe's minutes; Correct sets a time after", async ({ page }) => {
    const s = await setup('D73 Later empty')
    await page.goto(turnUrl(s.batchId))
    await openTurnStages(page)
    await page.getByTestId(`${s.hop}-check`).click()
    await expect(page.getByTestId('turn-check-help')).toHaveText("Boil has no time yet. Enter when it went in, or leave it empty to use the recipe's minutes.")
    await expect(addedAt(page)).toHaveValue('')

    // A day pressed with no time: asked for, nothing saved. Pressed again: cleared.
    await dialogDay(page, 1).click()
    await page.getByTestId('turn-check-save').click()
    await expect(page.getByTestId('turn-check-added-error')).toHaveText(NO_TIME)
    expect((await lineOf(s.batchId, s.hopId)).check).toBeNull()
    await dialogDay(page, 1).click()
    await expect(page.getByTestId('turn-check-added-error')).toHaveCount(0)
    // A refusal shows in the dialog and keeps what was typed.
    await addedAt(page).fill('25:99')
    await page.getByTestId('turn-check-save').click()
    await expect(page.getByTestId('turn-check-error')).toBeVisible()
    await expect(addedAt(page)).toHaveValue('25:99')
    await addedAt(page).fill('')
    await addedAt(page).press('Enter')
    await expect(page.getByTestId(`${s.hop}-checked`)).toContainText(`✓ ${dayText(s.days[0])} · `)
    expect((await lineOf(s.batchId, s.hopId)).check!.added_at).toBeNull()

    // Boil's time comes later: still the recipe's minutes.
    await record(s.batchId, 'boil', '10:00')
    await expectIbuAsPlanned(s)

    await lineAction(page, s.hop, 'correct')
    await expect(page.getByTestId('turn-correct-added-at')).toHaveValue('')
    await page.getByTestId('turn-correct-added-at').fill('10:20')
    await page.getByTestId('turn-correct-save').click()
    await expect(page.getByTestId('turn-correct-dialog')).toHaveCount(0)
    await expect(page.getByTestId(`${s.hop}-checked`)).toContainText('✓ Added 10:20')
    expect(await newest(s.batchId)).toMatch(/added at: no time → 10:20$/)
  })

  test("a time cleared from the dialog saves none", async ({ page }) => {
    const s = await setup('D73 Later cleared')
    await record(s.batchId, 'boil', '10:00')
    await page.goto(turnUrl(s.batchId))
    await openTurnStages(page)
    await page.getByTestId(`${s.hop}-check`).click()
    await expect(addedAt(page)).toHaveValue('10:30')
    await addedAt(page).fill('')
    await page.getByTestId('turn-check-save').click()
    await expect(page.getByTestId(`${s.hop}-checked`)).toContainText(`✓ ${dayText(s.days[0])} · `)
    expect((await lineOf(s.batchId, s.hopId)).check!.added_at).toBeNull()
    await expectIbuAsPlanned(s)
  })

  test('two people: a refresh leaves an open dialog as it is; the line checked by someone else meanwhile is refused with their name', async ({ page }) => {
    const s = await setup('D73 Later two')
    await record(s.batchId, 'boil', '10:00')
    await page.goto(turnUrl(s.batchId))
    await openTurnStages(page)
    await page.getByTestId(`${s.hop}-check`).click()
    await expect(addedAt(page)).toHaveValue('10:30')
    // The other brewer moves Boil, then checks the line. The dialog keeps its time across a refresh.
    await record(s.batchId, 'boil', '11:00')
    const ben = await apiAs('brewer2')
    await ok(await ben.post(`${base(s.batchId)}/checks`, { data: { line_id: s.hopId, amount: '2' } }))
    const name = ((await (await ben.get('/api/me')).json()) as { user: { name: string } }).user.name
    await page.waitForResponse((r) => r.request().method() === 'GET' && r.url().includes(base(s.batchId)), { timeout: 30_000 })
    await expect(addedAt(page)).toHaveValue('10:30')
    await page.getByTestId('turn-check-save').click()
    await expect(dialog(page)).toHaveCount(0)
    // Stop 7b (gap 7): said at the line, with what was typed, not at the top.
    await expect(page.getByTestId(`${s.hop}-note`)).toContainText(name)
    await expect(page.getByTestId(`${s.hop}-note`)).toContainText('added at 10:30')
    await expect(page.getByTestId('turn-banner')).toHaveCount(0)
    await expect(page.getByTestId(`${s.hop}-checked`)).toContainText(`✓ ${dayText(s.days[0])} · ${name.split(' ')[0]}`)
    expect((await lineOf(s.batchId, s.hopId)).check!.added_at).toBeNull()
  })

  test("yesterday's brew date: entered later, and Now is there", async ({ page }) => {
    const s = await setup('D73 Later yesterday', 1)
    await page.goto(turnUrl(s.batchId))
    await openTurnStages(page)
    await expectEnteredLater(page, s.days)
    await expect(page.getByTestId('reading-boil-days')).toBeVisible()
    await page.getByTestId('reading-boil-now').click()
    await expect(page.getByTestId('reading-boil-by')).toBeVisible()
    expect((await screenOf(s.batchId)).readings.boil.date).toBe(today())
    // A 30 min line's planned time is still ahead: an empty field.
    await page.getByTestId(`${s.hop}-check`).click()
    await expect(addedAt(page)).toHaveValue('')
    await expect(page.getByTestId('turn-check-help')).toHaveText('It has no planned time. Enter when it went in, or leave it empty to use the recipe\'s minutes.')
  })

  test('a day with no time on a turn that is not entered later: Check waits, and the day pressed again clears it', async ({ page }) => {
    const s = await setup('D73 Later live', 0)
    expect((await screenOf(s.batchId)).turn.entered_later).toBe(false)
    // The page's clock on the turn's second day, so the picker shows.
    await page.clock.setFixedTime(Date.now() + 24 * 3_600_000)
    await page.goto(turnUrl(s.batchId))
    await openTurnStages(page)
    await expect(page.getByTestId('turn-no-timers')).toHaveCount(0)
    await expect(page.getByTestId('turn-bell')).toBeVisible()
    await expect(page.getByTestId(`${s.hop}-added-at`)).toHaveAttribute('placeholder', 'Now')
    const day = page.getByTestId(`${s.hop}-added-day-0`)
    await day.click()
    await pressed(day)
    await page.getByTestId(`${s.hop}-check`).click()
    await expect(page.getByTestId(`${s.hop}-added-error`)).toHaveText(NO_TIME)
    expect((await lineOf(s.batchId, s.hopId)).check).toBeNull()
    await day.click()
    await pressed(day, false)
    await expect(page.getByTestId(`${s.hop}-added-error`)).toHaveCount(0)
    // The day shown by default doesn't count: Check saves the present, with no dialog.
    await page.getByTestId(`${s.hop}-check`).click()
    await expect(page.getByTestId(`${s.hop}-checked`)).toContainText('✓ Added')
    expect((await lineOf(s.batchId, s.hopId)).check!.added_at).not.toBeNull()
  })

  test('finished: no "no timers" chip; Edit asks for a hop the same way', async ({ page }) => {
    const s = await setup('D73 Later finished')
    await record(s.batchId, 'boil', '10:00')
    await ok(await (await apiAs('brewer1')).post(`${base(s.batchId)}/finish`, { data: { lock_version: (await screenOf(s.batchId)).turn.lock_version } }))
    await page.goto(turnUrl(s.batchId))
    // Stop 4: both days in place of "Brewed 14:02–14:20" (when it was typed in), inside the screen at every width.
    for (const [width, height] of [[1440, 900], [800, 1154], [360, 780]]) {
      await page.setViewportSize({ width, height })
      await expect(page.getByTestId('turn-brewed')).toHaveText(`Brewed ${dayText(s.days[0])} · entered ${dayText(today())}`)
      expect(await page.getByTestId('turn-brewed').evaluate((el) => el.scrollWidth <= el.clientWidth), `${width}`).toBe(true)
      await expectNoSidewaysScroll(page)
      await page.screenshot({ path: test.info().outputPath(`finished-header-${width}.png`) })
    }
    await page.setViewportSize({ width: 1440, height: 900 })
    await expect(page.getByTestId('turn-entered')).toHaveCount(0)
    await expect(page.getByTestId('turn-no-timers')).toHaveCount(0)
    await page.getByTestId('turn-edit').click()
    await openTurnStages(page)
    await page.getByTestId(`${s.hop}-check`).click()
    await expect(addedAt(page)).toHaveValue('10:30')
    await page.getByTestId('turn-check-save').click()
    await expect(page.getByTestId(`${s.hop}-checked`)).toContainText('✓ Added 10:30')
    await expectIbuAsPlanned(s)
  })
})

test.describe('tablet (800 × 1154, breweryDevice)', () => {
  test.use({ storageState: authFile('breweryDevice'), viewport: { width: 800, height: 1154 } })
  let ana: Coded | null = null
  test.beforeAll(async () => {
    ana = await staffWithCode('D73 Later Ana')
  })
  test.afterAll(async () => retireCoded([ana]))

  test('with a staff code: the dialog, 48 px, and the brewer on the line; grain with no time', async ({ page }) => {
    const s = await setup('D73 Later device')
    await record(s.batchId, 'boil', '10:00')
    await page.goto(turnUrl(s.batchId))
    await openTurnStages(page)
    await expectEnteredLater(page, s.days)
    await page.getByTestId(`${s.hop}-check`).click()
    await expect(addedAt(page)).toHaveValue('10:30')
    for (const el of [dialogDay(page, 0), dialogDay(page, 1), page.getByTestId('turn-check-cancel'), page.getByTestId('turn-check-save')]) {
      expect((await el.boundingBox())!.height).toBeGreaterThanOrEqual(47.5)
    }
    await shot(page, 'later-dialog-tablet')
    await page.getByTestId('turn-check-save').click()
    await page.getByTestId('turn-staff-code').fill(ana!.code)
    await page.getByTestId('turn-code-submit').click()
    const first = ana!.person.name.split(' ')[0]
    await expect(page.getByTestId(`${s.hop}-checked`)).toContainText('✓ Added 10:30')
    await expect(page.getByTestId(`${s.hop}-checked`)).toContainText(first)
    await expect(dialog(page)).toHaveCount(0)
    await page.getByTestId(`${s.grain}-check`).click()
    await expect(page.getByTestId(`${s.grain}-checked`)).toContainText(`✓ ${dayText(s.days[0])} · `)
    await expectNoSidewaysScroll(page)
    await shot(page, 'later-tablet')
  })
})

test.describe('phone (360 × 780, brewer2)', () => {
  test.use({ storageState: authFile('brewer2'), viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true })

  test('the header and the dialog fit; Back closes the dialog; the check saves', async ({ page }) => {
    const s = await setup('D73 Later phone')
    await record(s.batchId, 'boil', '23:50')
    await page.goto(turnUrl(s.batchId))
    await openTurnStages(page)
    await expectEnteredLater(page, s.days)
    await expectNoSidewaysScroll(page)
    // The entered day isn't cut off.
    expect(await page.getByTestId('turn-entered').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    await page.getByTestId('turn-header').screenshot({ path: test.info().outputPath('later-header-phone.png') })
    await page.getByTestId(`${s.hop}-check`).tap()
    await expect(addedAt(page)).toHaveValue('00:20')
    const box = (await dialogDay(page, 1).boundingBox())!
    expect(box.x + box.width).toBeLessThanOrEqual(360)
    await expectNoSidewaysScroll(page)
    await shot(page, 'later-dialog-phone')
    await page.goBack()
    await expect(dialog(page)).toHaveCount(0)
    await expect(page).toHaveURL(new RegExp(`${turnUrl(s.batchId)}$`))
    expect((await lineOf(s.batchId, s.hopId)).check).toBeNull()
    await page.getByTestId(`${s.hop}-check`).tap()
    await page.getByTestId('turn-check-save').tap()
    await expect(page.getByTestId(`${s.hop}-checked`)).toContainText(`✓ Added ${dayText(s.days[1])} 00:20`)
    await expectNoSidewaysScroll(page)
  })
})
