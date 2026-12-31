import { test, expect, type Page } from '@playwright/test'
import { authFile } from '../../config/test-env'
import { apiAs } from './helpers'
import { today, templateId } from './schedule'
import { NeedRecipes } from './need'
import { cleanupIngredients, expectNoSidewaysScroll, makeHopLot, makeHopProduct, makeLot, makeProduct } from '../ingredients/helpers'
import { retireCoded, staffWithCode, type Coded } from './device'
import { lineAction, openTurnStages } from './turn'

// D73 Stop 1 (spec §4.1–4.3, §11 "Turn times"): the day of a turn's times.
//   * desktop (1440 × 900, brewer1): On schedule saves the planned time and
//     marks it; an edit takes the mark off; a day pressed on a saved time
//     saves at once and History names both days; Added at past midnight, its
//     minutes to flame out, and the day in Correct; a time typed or a day
//     picked stays while the screen refreshes;
//   * two people: one changes Mash in, the other presses the old On schedule:
//     refused, the button takes the new time, and a second press saves it;
//   * the page's clock (`page.clock`, nothing saved): On schedule waits until
//     it's due, and the picker appears at midnight on an open page;
//   * tablet (800 × 1154, breweryDevice with a staff code): Boil 23:50, Flame
//     out 00:50 on the next day, 48 px, and the Brew Log's "+1";
//   * phone (360 × 780, brewer2): the time and its days on one line, the
//     buttons under them, nothing wider than the screen.
// Any hour: every turn that saves a typed time has a brew date two days ago
// (Start's own `brew_date`), so both its days have passed. Its `started_at`
// stays the real one (today), so Stop 2 counts it as entered later: a boil
// hop's Added at is in its Check off dialog (`d73-entered-later.spec.ts`),
// and the timers test reads the same turn as one that isn't.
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
  check: { id: number; lock_version: number; added_time: string; added_date: string } | null
}
interface Screen {
  turn: { status: string; lock_version: number; days: string[]; brew_date: string }
  lines: Line[]
  salts: { check: { id: number; lock_version: number } | null }[]
  readings: Record<string, Reading>
  planned_times: Record<string, string>
  history: { id: number; text?: string | null }[]
  hops: Record<string, { minutes_actual?: number | null }>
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

/** A recipe (200 lb grain, a 2 lb 60 min boil hop), its batch, and turn 1 started with a brew date `ago` days back. */
async function setup(label: string, ago = 2) {
  const grain = await makeProduct(`${label} malt`)
  await makeLot(grain, 8, 30)
  const hop = await makeHopProduct(`${label} hop`)
  await makeHopLot(hop, '10', 30, '12')
  const brand = await recipes.brand(label)
  const r = await recipes.recipe(brand.id, `${label} recipe`, [
    { section: 'grist', product_id: grain.id, amount: 200 },
    { section: 'hop_brew_day', ingredient_id: hop.ingredient_id!, form: 'T90 Pellet', amount: 2 },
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
  const row = (section: string) => `turn-line-${s.lines.find((l) => l.section === section)!.id}`
  return { batchId, days: s.turn.days, grain: row('grist'), hop: row('hop_brew_day'), hopId: s.lines.find((l) => l.section === 'hop_brew_day')!.id! }
}

/** A reading saved through the API, as `who`. */
async function record(batchId: number, key: string, at: string, who: 'brewer1' | 'brewer2' = 'brewer1') {
  const r = (await screenOf(batchId)).readings[key]
  await ok(await (await apiAs(who)).post(`${base(batchId)}/readings`, { data: { key, at, ...(r ? { lock_version: r.lock_version } : {}) } }))
}

const field = (page: Page, key: string) => page.getByTestId(`reading-${key}`)
const day = (page: Page, key: string, i: 0 | 1) => page.getByTestId(`reading-${key}-day-${i}`)
const onSchedule = (page: Page, key: string) => page.getByTestId(`reading-${key}-on-schedule`)
const picked = (page: Page, key: string, i: 0 | 1) => expect(day(page, key, i)).toHaveAttribute('aria-pressed', 'true')

async function type(page: Page, key: string, time: string) {
  await field(page, key).fill(time)
  await field(page, key).press('Enter')
  await expect(page.getByTestId(`reading-${key}-by`)).toBeVisible()
}

const shot = async (page: Page, id: string, name: string) => page.getByTestId(id).screenshot({ path: test.info().outputPath(`${name}.png`) })

const denver = (ms: number) => new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Denver', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(ms))

test.describe('desktop (1440 × 900, brewer1)', () => {
  test.use({ storageState: authFile('brewer1'), viewport: { width: 1440, height: 900 } })

  test('On schedule saves the planned time with its mark; an edit takes it off; Mash in has none; no Now on a past turn', async ({ page }) => {
    const s = await setup('D73 Times schedule')
    await page.goto(turnUrl(s.batchId))
    await openTurnStages(page)

    // Both days have passed: the picker on every time row, no Now; no step before, no On schedule.
    await expect(day(page, 'mash_in', 0)).toHaveText(dayText(s.days[0]))
    await expect(day(page, 'mash_in', 1)).toHaveText(dayText(s.days[1]))
    await picked(page, 'mash_in', 0)
    await expect(page.getByTestId('reading-mash_in-now')).toHaveCount(0)
    await expect(onSchedule(page, 'mash_in')).toHaveCount(0)
    await expect(onSchedule(page, 'lauter_end')).toHaveCount(0)

    await type(page, 'lauter_start', '08:05')
    const planned = (await screenOf(s.batchId)).planned_times.lauter_end
    const time = denver(Date.parse(planned))
    await expect(onSchedule(page, 'lauter_end')).toHaveText(`On schedule ${time}`)
    await onSchedule(page, 'lauter_end').click()
    await expect(field(page, 'lauter_end')).toHaveValue(time)
    await expect(page.getByTestId('reading-lauter_end-by')).toContainText('· on schedule')
    expect(await newest(s.batchId)).toBe(`Lauter end: ${time} · on schedule`)
    await shot(page, 'turn-stages', 'times-desktop')
    expect((await screenOf(s.batchId)).readings.lauter_end.at).toBe(planned)

    // It stays after a time is in; a typed time isn't on schedule.
    await expect(onSchedule(page, 'lauter_end')).toBeEnabled()
    await type(page, 'lauter_end', '11:11')
    await expect(page.getByTestId('reading-lauter_end-by')).not.toContainText('on schedule')
    expect(await newest(s.batchId)).toBe(`Lauter end: ${time} → 11:11`)
  })

  test("a day pressed on a saved time saves at once; a day picked first waits for the time; both days in History", async ({ page }) => {
    const s = await setup('D73 Times days')
    await record(s.batchId, 'boil', '23:50')
    await page.goto(turnUrl(s.batchId))
    await openTurnStages(page)
    await picked(page, 'boil', 0)

    // Typing moves the picker before anything is saved.
    await field(page, 'flame_out').fill('00:50')
    await picked(page, 'flame_out', 1)
    await field(page, 'flame_out').press('Enter')
    await expect(page.getByTestId('reading-flame_out-by')).toBeVisible()
    await expect.poll(() => newest(s.batchId)).toBe(`Flame out: ${dayText(s.days[1])} 00:50`)

    await day(page, 'flame_out', 0).click()
    await expect.poll(() => newest(s.batchId)).toBe(`Flame out: ${dayText(s.days[1])} 00:50 → ${dayText(s.days[0])} 00:50`)
    await picked(page, 'flame_out', 0)
    await day(page, 'flame_out', 1).click()
    await expect.poll(() => newest(s.batchId)).toBe(`Flame out: ${dayText(s.days[0])} 00:50 → ${dayText(s.days[1])} 00:50`)

    // An empty row: the day alone saves nothing, and wins over the guess.
    await day(page, 'whirlpool', 0).click()
    await picked(page, 'whirlpool', 0)
    await expect(field(page, 'whirlpool')).toBeFocused()
    await field(page, 'whirlpool').fill('00:55')
    await picked(page, 'whirlpool', 0)
    expect((await screenOf(s.batchId)).readings.whirlpool).toBeUndefined()
    // Then the other day, with the time typed: one save, on the day pressed.
    await day(page, 'whirlpool', 1).click()
    await expect.poll(async () => (await screenOf(s.batchId)).readings.whirlpool?.date).toBe(s.days[1])
    // Leaving the field after the press doesn't save it again.
    await field(page, 'mash_in').focus()
    expect((await screenOf(s.batchId)).readings.whirlpool.lock_version).toBe(1)

    // The Turn log and History name the day.
    await page.getByTestId('turn-menu').click()
    await page.getByTestId('turn-history-open').click()
    await expect(page.getByTestId('turn-history-row').filter({ hasText: `Whirlpool: ${dayText(s.days[1])} 00:55` })).toHaveCount(1)
  })

  test('Added at past midnight: the next day, its minutes to flame out, and the day in Correct', async ({ page }) => {
    const s = await setup('D73 Times added')
    await record(s.batchId, 'boil', '23:50')
    await record(s.batchId, 'flame_out', '00:50')
    await page.goto(turnUrl(s.batchId))
    await openTurnStages(page)

    await page.getByTestId(`${s.hop}-check`).click()
    await page.getByTestId('turn-check-added-at').fill('23:52')
    await expect(page.getByTestId('turn-check-added-day-0')).toHaveAttribute('aria-pressed', 'true')
    await page.getByTestId('turn-check-added-at').fill('00:20')
    await expect(page.getByTestId('turn-check-added-day-1')).toHaveAttribute('aria-pressed', 'true')
    await page.getByTestId('turn-check-save').click()
    await expect(page.getByTestId(`${s.hop}-checked`)).toContainText(`✓ Added ${dayText(s.days[1])} 00:20`)
    await expect(page.getByTestId(`${s.hop}-detail`)).toContainText('30 min to flame out')

    // Correct: the day follows the time typed; the day alone is a change too.
    await lineAction(page, s.hop, 'correct')
    await expect(page.getByTestId('turn-correct-added-day-1')).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByTestId('turn-correct-added-now')).toHaveCount(0)
    await page.getByTestId('turn-correct-added-at').fill('23:55')
    await expect(page.getByTestId('turn-correct-added-day-0')).toHaveAttribute('aria-pressed', 'true')
    await page.getByTestId('turn-correct-save').click()
    await expect(page.getByTestId('turn-correct-dialog')).toHaveCount(0)
    await expect(page.getByTestId(`${s.hop}-detail`)).toContainText('55 min to flame out')
    expect(await newest(s.batchId)).toContain(`added at: ${dayText(s.days[1])} 00:20 → ${dayText(s.days[0])} 23:55`)

    await lineAction(page, s.hop, 'correct')
    await page.getByTestId('turn-correct-added-day-1').click()
    await page.getByTestId('turn-correct-save').click()
    await expect(page.getByTestId('turn-correct-dialog')).toHaveCount(0)
    expect((await screenOf(s.batchId)).lines.find((l) => l.id === s.hopId)!.check).toMatchObject({ added_time: '23:55', added_date: s.days[1] })
  })

  test("two people: Mash in moved under an open On schedule is refused with the new time; a second press saves it", async ({ page }) => {
    const s = await setup('D73 Times two')
    await record(s.batchId, 'lauter_start', '08:05')
    await page.goto(turnUrl(s.batchId))
    await openTurnStages(page)
    const first = denver(Date.parse((await screenOf(s.batchId)).planned_times.lauter_end))
    await expect(onSchedule(page, 'lauter_end')).toHaveText(`On schedule ${first}`)

    // Hold the live refresh back, so the button is still the old one when it's pressed.
    let hold = true
    await page.route(`**${base(s.batchId)}*`, (route) => (hold && route.request().method() === 'GET' ? route.abort() : route.fallback()))
    await record(s.batchId, 'lauter_start', '08:15', 'brewer2')
    const second = denver(Date.parse((await screenOf(s.batchId)).planned_times.lauter_end))
    expect(second).not.toBe(first)
    await onSchedule(page, 'lauter_end').click()
    await expect(page.getByTestId('reading-lauter_end-note')).toHaveText(`Not saved: a step before Lauter end changed, so its planned time is now ${second}. Press On schedule again to save ${second}.`)
    await expect(onSchedule(page, 'lauter_end')).toHaveText(`On schedule ${second}`)
    await expect(field(page, 'lauter_end')).toHaveValue('')
    expect((await screenOf(s.batchId)).readings.lauter_end).toBeUndefined()

    hold = false
    await onSchedule(page, 'lauter_end').click()
    await expect(field(page, 'lauter_end')).toHaveValue(second)
    await expect(page.getByTestId('reading-lauter_end-note')).toHaveCount(0)
    expect((await screenOf(s.batchId)).readings.lauter_end.on_schedule).toBe(true)
  })

  test("a refresh keeps a time and day being entered, and brings in someone else's row", async ({ page }) => {
    const s = await setup('D73 Times refresh')
    await record(s.batchId, 'boil', '23:50')
    await page.goto(turnUrl(s.batchId))
    await openTurnStages(page)
    await day(page, 'flame_out', 0).click()
    await field(page, 'flame_out').fill('00:50')
    // Someone else records the same row and another one meanwhile.
    await record(s.batchId, 'flame_out', '00:40', 'brewer2')
    await record(s.batchId, 'lauter_end', '23:30', 'brewer2')
    await expect(field(page, 'lauter_end')).toHaveValue('23:30', { timeout: 30_000 })
    await expect(field(page, 'flame_out')).toHaveValue('00:50')
    await picked(page, 'flame_out', 0)
  })

  test('the clock (nothing saved): On schedule waits until it is due; the picker appears at midnight on an open page', async ({ page }) => {
    const s = await setup('D73 Times clock', 0)
    await record(s.batchId, 'lauter_start', 'now')
    const due = Date.parse((await screenOf(s.batchId)).planned_times.lauter_end)
    await page.clock.setFixedTime(due - 5 * 60_000)
    await page.goto(turnUrl(s.batchId))
    await openTurnStages(page)
    await expect(onSchedule(page, 'lauter_end')).toBeDisabled()
    await page.clock.setFixedTime(due + 1_000)
    await expect(onSchedule(page, 'lauter_end')).toBeEnabled()
    expect((await screenOf(s.batchId)).readings.lauter_end).toBeUndefined()

    const midnight = Date.parse(await midnightOf(page, s.days[1]))
    await page.clock.setFixedTime(midnight - 5_000)
    await expect(page.getByTestId('reading-boil-days')).toHaveCount(0)
    await expect(page.getByTestId(`${s.hop}-added-days`)).toHaveCount(0)
    await expect(page.getByTestId('reading-boil-now')).toBeVisible()
    await page.clock.setFixedTime(midnight + 1_000)
    // Today is the turn's second day: it's the one shown, and Now is still there.
    await picked(page, 'boil', 1)
    await expect(page.getByTestId(`${s.hop}-added-days`)).toBeVisible()
    await expect(page.getByTestId('reading-boil-now')).toBeVisible()
    // A day later, neither day is today: no Now.
    await page.clock.setFixedTime(midnight + 25 * 3_600_000)
    await expect(page.getByTestId('reading-boil-now')).toHaveCount(0)
    await expect(page.getByTestId('reading-boil-days')).toBeVisible()
  })

  test('the timers run past midnight on the turn\'s own days', async ({ page }) => {
    const s = await setup('D73 Times timers')
    await record(s.batchId, 'boil', '23:50')
    const boil = Date.parse((await screenOf(s.batchId)).readings.boil.at!)
    await page.clock.setFixedTime(boil + 30 * 60_000)
    // As a turn started on its brew date (a boil at 23:50 today can't be saved at every hour).
    await page.route(`**${base(s.batchId)}*`, async (route) => {
      const res = await route.fetch()
      const body = (await res.json()) as { data: { turn: object } }
      await route.fulfill({ response: res, json: { ...body, data: { ...body.data, turn: { ...body.data.turn, entered_later: false } } } })
    })
    await page.goto(turnUrl(s.batchId))
    await expect(page.getByTestId('turn-timer-step-value')).toContainText('00:50 · 30:00 left')
  })
})

/** Midnight at the start of `d` in Denver (its offset that day), ISO. */
async function midnightOf(page: Page, d: string): Promise<string> {
  return page.evaluate((date) => {
    for (const h of [6, 7]) {
      const at = new Date(`${date}T0${h}:00:00Z`)
      if (new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Denver', hour: '2-digit', hourCycle: 'h23' }).format(at) === '00') return at.toISOString()
    }
    throw new Error('no midnight')
  }, d)
}

test.describe('tablet (800 × 1154, breweryDevice)', () => {
  test.use({ storageState: authFile('breweryDevice'), viewport: { width: 800, height: 1154 } })
  let ana: Coded | null = null
  test.beforeAll(async () => {
    ana = await staffWithCode('D73 Times Ana')
  })
  test.afterAll(async () => retireCoded([ana]))

  test('a turn past midnight with a staff code: Boil, Flame out on the next day, 48 px, and "+1" on the Brew Log', async ({ page }) => {
    const s = await setup('D73 Times device')
    await page.goto(turnUrl(s.batchId))
    await openTurnStages(page)
    await field(page, 'boil').fill('23:50')
    await field(page, 'boil').press('Enter')
    await page.getByTestId('turn-staff-code').fill(ana!.code)
    await page.getByTestId('turn-code-submit').click()
    await expect(page.getByTestId('reading-boil-by')).toContainText(ana!.person.name)
    await picked(page, 'boil', 0)

    // One code for the turn: On schedule, then a typed time, both past midnight.
    await expect(onSchedule(page, 'flame_out')).toHaveText('On schedule 00:50')
    for (const el of [day(page, 'flame_out', 0), day(page, 'flame_out', 1), onSchedule(page, 'flame_out'), page.getByTestId(`${s.grain}-added-day-0`)]) {
      const b = (await el.boundingBox())!
      expect(b.height).toBeGreaterThanOrEqual(47.5)
      expect(b.width).toBeGreaterThanOrEqual(47.5)
    }
    await onSchedule(page, 'flame_out').click()
    await expect(field(page, 'flame_out')).toHaveValue('00:50')
    await picked(page, 'flame_out', 1)
    await expect(page.getByTestId('reading-flame_out-by')).toContainText('· on schedule')
    await type(page, 'knockout_start', '01:30')
    await picked(page, 'knockout_start', 1)
    await expectNoSidewaysScroll(page)
    await shot(page, 'turn-stages', 'times-tablet')
    // The turn stays on its brew date.
    expect((await screenOf(s.batchId)).turn.brew_date).toBe(s.days[0])

    await page.goto(`${turnUrl(s.batchId)}/brew-log`)
    const sheet = page.getByTestId('brew-log-sheet')
    await expect(sheet).toContainText('00:50 +1')
    await expect(sheet).toContainText('01:30 +1')
    await expect(sheet).toContainText('23:50')
    await expect(sheet).not.toContainText('23:50 +1')
    await expect(page.getByTestId('brew-log-overflow')).toHaveCount(0)
    await expect(page.getByTestId('brew-log-sheet-2')).toHaveCount(0)
  })
})

test.describe('phone (360 × 780, brewer2)', () => {
  test.use({ storageState: authFile('brewer2'), viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true })

  test('the time and its days on one line, the buttons under them; nothing wider than the screen', async ({ page }) => {
    const s = await setup('D73 Times phone')
    await record(s.batchId, 'boil', '23:50')
    // Its second day, so Now shows as well (a look only: nothing is saved with this clock).
    await page.clock.setFixedTime(Date.parse((await screenOf(s.batchId)).readings.boil.at!) + 65 * 60_000)
    await page.goto(turnUrl(s.batchId))
    await openTurnStages(page)
    await expect(onSchedule(page, 'flame_out')).toHaveText('On schedule 00:50')
    const box = async (id: string) => (await page.getByTestId(id).boundingBox())!
    const [time, d1, now, sched] = [await box('reading-flame_out'), await box('reading-flame_out-day-1'), await box('reading-flame_out-now'), await box('reading-flame_out-on-schedule')]
    const mid = (b: { y: number; height: number }) => b.y + b.height / 2
    expect(Math.abs(mid(time) - mid(d1))).toBeLessThan(6)
    expect(Math.abs(mid(now) - mid(sched))).toBeLessThan(6)
    expect(now.y).toBeGreaterThan(d1.y + d1.height - 1)
    for (const b of [d1, sched]) expect(b.x + b.width).toBeLessThanOrEqual(360)
    // A line's Added at: its field and days, then Check on a line of its own.
    const [added, a1, check] = [await box(`${s.grain}-added-at`), await box(`${s.grain}-added-day-1`), await box(`${s.grain}-check`)]
    expect(Math.abs(mid(added) - mid(a1))).toBeLessThan(8)
    expect(check.y).toBeGreaterThan(a1.y + a1.height - 1)
    expect(a1.x + a1.width).toBeLessThanOrEqual(360)
    await expectNoSidewaysScroll(page)
    await shot(page, 'turn-stages', 'times-phone')
  })
})
