import { test, expect, type Page } from '@playwright/test'
import { authFile } from '../../config/test-env'
import { apiAs } from './helpers'
import { today, templateId } from './schedule'
import { NeedRecipes } from './need'
import { cleanupIngredients, expectNoSidewaysScroll, makeHopLot, makeHopProduct, makeLot, makeProduct } from '../ingredients/helpers'
import { retireCoded, staffWithCode, type Coded } from './device'
import { lineAction, openTurnStages } from './turn'
import { expectBackWaits, expectHeldOpen } from './saving'

// D73 Stop 7b: the turn screen's gaps from local QA.
//   * 2: a saved time retyped keeps the day a person picked, after a reload;
//   * 4: Correct doesn't save an emptied Added at;
//   * 7: someone else's change is said at the row, with what was typed
//     (desktop, the brewery tablet, and 360 px);
//   * 9: offline, a time row says "Not saved" once;
//   * 10: Check off and Correct stay open while they save;
//   * 11: no Undo start on a turn with readings or notes.
// Any hour: typed times are on turns brewed two days ago. Worker-safe (D71):
// the test's own [TEST-TEMP] rows; clean-up by exact id.

const P = '/api/production'
const ALE = '[SEED] Standard ale'
const recipes = new NeedRecipes()
const batches: number[] = []

interface Line {
  id: number | null
  use: string | null
  section: string
  check: { id: number; lock_version: number; amount: string; added_time: string | null; added_date: string | null } | null
}
interface Screen {
  turn: { status: string; lock_version: number; days: string[] }
  lines: Line[]
  salts: { check: { id: number; lock_version: number } | null }[]
  readings: Record<string, { time: string | null; date: string | null; value: string | null; lock_version: number }>
  notes: string | null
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
    if (screen.notes) await ok(await api.post(`${base(id)}/notes`, { data: { notes: '', previous: screen.notes } }))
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
const lineOf = async (batchId: number, id: number) => (await screenOf(batchId)).lines.find((l) => l.id === id)!

/** "2026-12-29" → "Tue 12/29". */
const dayText = (d: string) => `${new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short' }).format(new Date(`${d}T12:00:00Z`))} ${Number(d.slice(5, 7))}/${Number(d.slice(8))}`
const twoDaysAgo = () => {
  const d = new Date(`${today()}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() - 2)
  return d.toISOString().slice(0, 10)
}

/** Turn 1 started now with a brew date two days back: 200 lb grain and a 2 lb 30 min boil hop. */
async function setup(label: string) {
  const grain = await makeProduct(`${label} malt`)
  await makeLot(grain, 8, 30)
  const hop = await makeHopProduct(`${label} hop`)
  await makeHopLot(hop, '20', 30, '12')
  const brand = await recipes.brand(label)
  const r = await recipes.recipe(brand.id, `${label} recipe`, [
    { section: 'grist', product_id: grain.id, amount: 200 },
    { section: 'hop_brew_day', ingredient_id: hop.ingredient_id!, form: 'T90 Pellet', amount: 2, minutes: 30 },
  ])
  const api = await apiAs('brewer1')
  const made = await ok(
    await api.post(`${P}/batches`, { data: { brand_id: brand.id, template_id: await templateId(ALE), brew_on: today(), volume_bbl: 7, tank_ids: [], recipe_version_id: r.v10, turns: 1 } }),
    201,
  )
  const batchId = (made.data as { batches: { id: number }[] }).batches[0].id
  batches.push(batchId)
  await ok(await api.post(`${base(batchId)}/start`, { data: { brew_date: twoDaysAgo() } }))
  const s = await screenOf(batchId)
  const [grainId, hopId] = ['grist', 'hop_brew_day'].map((x) => s.lines.find((l) => l.section === x)!.id!)
  return { batchId, days: s.turn.days, grainId, hopId, grain: `turn-line-${grainId}`, hop: `turn-line-${hopId}` }
}

type Who = 'brewer1' | 'brewer2'
/** A reading saved by API, as `who`. */
async function record(batchId: number, body: { key: string; at?: string; day?: string; value?: string }, who: Who = 'brewer1') {
  const r = (await screenOf(batchId)).readings[body.key]
  await ok(await (await apiAs(who)).post(`${base(batchId)}/readings`, { data: { ...body, ...(r ? { lock_version: r.lock_version } : {}) } }))
}
const check = async (batchId: number, body: object, who: Who = 'brewer1') => ok(await (await apiAs(who)).post(`${base(batchId)}/checks`, { data: body }))
const nameOf = async (who: Who) => ((await (await (await apiAs(who)).get('/api/me')).json()) as { user: { name: string } }).user.name

const field = (page: Page, key: string) => page.getByTestId(`reading-${key}`)
const pressed = (page: Page, id: string) => expect(page.getByTestId(id)).toHaveAttribute('aria-pressed', 'true')
const correct = (page: Page, part: string) => page.getByTestId(`turn-correct-${part}`)
const shot = (page: Page, name: string) => page.screenshot({ path: test.info().outputPath(`${name}.png`) })

/** The page keeps what it shows now until its own next save, as if the other person's change came between two refreshes. */
async function holdRefresh(page: Page, batchId: number) {
  let hold = true
  await page.route(`**${base(batchId)}*`, (route) => (hold && route.request().method() === 'GET' ? route.abort() : route.fallback()))
  await page.route(/\/(readings|checks|turn_checks)(\/|$)/, (route) => {
    if (route.request().method() !== 'GET') hold = false
    return route.fallback()
  })
  return () => {
    hold = true
  }
}

/** The reason is at the row, in view, with no banner. */
async function saidAt(page: Page, id: string, text: RegExp) {
  await expect(page.getByTestId(id)).toHaveText(text)
  await expect(page.getByTestId(id)).toBeInViewport()
  await expect(page.getByTestId('turn-banner')).toHaveCount(0)
}

/** Opened from the batch page, so Back stays in the app. */
async function openFromBatch(page: Page, batchId: number) {
  await page.goto(`/batches/${batchId}`)
  await page.getByTestId('batch-page-turn-brew-1').click()
  await openTurnStages(page)
}

test.describe('desktop (1440 × 900, brewer1)', () => {
  test.use({ storageState: authFile('brewer1'), viewport: { width: 1440, height: 900 } })

  test('gap 2: a saved time retyped after a reload keeps the picked day; a guessed day is guessed again; the other day still wins', async ({ page }) => {
    const s = await setup('D73 Seven pick')
    await record(s.batchId, { key: 'mash_in', at: '12:00' })
    await page.goto(turnUrl(s.batchId))
    await openTurnStages(page)
    // Closer to noon than the next day's 00:10, so the guess is the brew date.
    await field(page, 'knockout_end').fill('00:10')
    await pressed(page, 'reading-knockout_end-day-0')
    await page.getByTestId('reading-knockout_end-day-1').click()
    await expect.poll(async () => (await screenOf(s.batchId)).readings.knockout_end?.date).toBe(s.days[1])

    await page.reload()
    await openTurnStages(page)
    await field(page, 'knockout_end').fill('00:20')
    await pressed(page, 'reading-knockout_end-day-1')
    await field(page, 'knockout_end').press('Enter')
    await expect.poll(async () => (await screenOf(s.batchId)).readings.knockout_end).toMatchObject({ time: '00:20', date: s.days[1] })
    await page.getByTestId('reading-knockout_end-day-0').click()
    await expect.poll(async () => (await screenOf(s.batchId)).readings.knockout_end.date).toBe(s.days[0])

    // Added at, in Correct.
    await check(s.batchId, { line_id: s.hopId, amount: '2', added_at: '00:10', added_day: s.days[1] })
    await page.reload()
    await openTurnStages(page)
    await lineAction(page, s.hop, 'correct')
    await correct(page, 'added-at').fill('00:20')
    await pressed(page, 'turn-correct-added-day-1')
    await correct(page, 'save').click()
    await expect(correct(page, 'dialog')).toHaveCount(0)
    expect((await lineOf(s.batchId, s.hopId)).check).toMatchObject({ added_time: '00:20', added_date: s.days[1] })

    // A day that was only the guess moves with the time.
    await record(s.batchId, { key: 'lauter_end', at: '22:50' })
    await record(s.batchId, { key: 'boil', at: '23:50' })
    await page.reload()
    await openTurnStages(page)
    await pressed(page, 'reading-boil-day-0')
    await field(page, 'boil').fill('00:10')
    await pressed(page, 'reading-boil-day-1')
  })

  test('gap 4: an emptied Added at is refused at the field and nothing is sent; with no saved time it can stay empty', async ({ page }) => {
    const s = await setup('D73 Seven empty')
    await check(s.batchId, { line_id: s.hopId, amount: '2', added_at: '10:30' })
    await check(s.batchId, { line_id: s.grainId, amount: '200' })
    expect((await lineOf(s.batchId, s.grainId)).check!.added_time).toBeNull()
    let sent = 0
    page.on('request', (r) => r.method() === 'PATCH' && r.url().includes('/turn_checks/') && sent++)
    await page.goto(turnUrl(s.batchId))
    await openTurnStages(page)
    await lineAction(page, s.hop, 'correct')
    await correct(page, 'amount').fill('1.5')
    await correct(page, 'added-at').fill('')
    await correct(page, 'save').click()
    const refusal = "Added at can't be cleared. Enter a time, or un-check the line and check it again."
    await expect(correct(page, 'dialog')).toContainText(refusal)
    await expect(correct(page, 'added-at')).toHaveAttribute('aria-invalid', 'true')
    await expect(correct(page, 'amount')).toHaveValue('1.5')
    await shot(page, 'correct-emptied')
    expect(sent).toBe(0)
    expect((await lineOf(s.batchId, s.hopId)).check).toMatchObject({ amount: '2', added_time: '10:30' })
    await correct(page, 'added-at').fill('10:35')
    await expect(correct(page, 'dialog')).not.toContainText(refusal)
    await correct(page, 'save').click()
    await expect(correct(page, 'dialog')).toHaveCount(0)
    expect((await lineOf(s.batchId, s.hopId)).check).toMatchObject({ amount: '1.5', added_time: '10:35' })

    await lineAction(page, s.grain, 'correct')
    await expect(correct(page, 'added-at')).toHaveValue('')
    await correct(page, 'amount').fill('190')
    await correct(page, 'save').click()
    await expect(correct(page, 'dialog')).toHaveCount(0)
    expect((await lineOf(s.batchId, s.grainId)).check).toMatchObject({ amount: '190', added_time: null })
  })

  test('gap 7: two people on a time, a reading, a check-off, and a correction: the reason and what was typed are at the row', async ({ page }) => {
    const s = await setup('D73 Seven two')
    const ben = await nameOf('brewer2')
    await record(s.batchId, { key: 'flame_out', at: '23:50' })
    await page.goto(turnUrl(s.batchId))
    await openTurnStages(page)
    const holdAgain = await holdRefresh(page, s.batchId)

    // A time, with Enter: the focus stays in the field, and the row still takes what is saved now.
    await record(s.batchId, { key: 'whirlpool', at: '00:03' }, 'brewer2')
    await field(page, 'whirlpool').fill('00:05')
    await field(page, 'whirlpool').press('Enter')
    await saidAt(page, 'reading-whirlpool-note', new RegExp(`^${ben} changed this reading at \\d\\d:\\d\\d\\. It shows what it is now\\. You entered ${dayText(s.days[1])} 00:05\\.$`))
    await expect(field(page, 'whirlpool')).toHaveValue('00:03')
    await shot(page, 'conflict-time')
    // Entered again, on top of it: saved, and the reason goes.
    await field(page, 'whirlpool').fill('00:05')
    await field(page, 'whirlpool').press('Enter')
    await expect(page.getByTestId('reading-whirlpool-note')).toHaveCount(0)
    await expect.poll(async () => (await screenOf(s.batchId)).readings.whirlpool.time).toBe('00:05')

    // Another reading, left with Tab.
    holdAgain()
    await record(s.batchId, { key: 'first_ph', value: '5.3' }, 'brewer2')
    await field(page, 'first_ph').fill('5.45')
    await field(page, 'first_ph').press('Tab')
    await saidAt(page, 'reading-first_ph-note', new RegExp(`^${ben} changed this reading at .* You entered 5\\.45\\.$`))
    await expect(field(page, 'first_ph')).toHaveValue('5.3')

    // A check-off.
    holdAgain()
    await check(s.batchId, { line_id: s.grainId, amount: '150' }, 'brewer2')
    // Clear of the sticky header and the bottom edge, as a person has it: a click by itself only brings the button to
    // the bottom edge, and the Turn log above then grows by a line.
    await page.getByTestId(`${s.grain}-loose`).evaluate((e) => window.scrollBy(0, e.getBoundingClientRect().top - 620))
    await page.getByTestId(`${s.grain}-loose`).fill('5')
    await page.getByTestId(`${s.grain}-added-at`).fill('10:20')
    await page.getByTestId(`${s.grain}-check`).click()
    await saidAt(page, `${s.grain}-note`, new RegExp(`^${ben} checked this line at .* You entered [\\d.]+ lb, added at 10:20\\.$`))
    await expect(page.getByTestId(`${s.grain}-amount-text`)).toHaveText('150 lb')
    await shot(page, 'conflict-check')

    // A correction of a line someone corrected, then of one someone un-checked.
    const api = await apiAs('brewer2')
    await lineAction(page, s.grain, 'correct')
    await correct(page, 'amount').fill('160')
    let c = (await lineOf(s.batchId, s.grainId)).check!
    await ok(await api.patch(`${P}/turn_checks/${c.id}`, { data: { amount: '155', lock_version: c.lock_version } }))
    await correct(page, 'save').click()
    await expect(correct(page, 'dialog')).toHaveCount(0)
    await saidAt(page, `${s.grain}-note`, new RegExp(`^${ben} changed this line at .* You entered 160 lb\\.$`))
    await expect(page.getByTestId(`${s.grain}-amount-text`)).toHaveText('155 lb')

    await lineAction(page, s.grain, 'correct')
    await correct(page, 'amount').fill('170')
    c = (await lineOf(s.batchId, s.grainId)).check!
    await ok(await api.delete(`${P}/turn_checks/${c.id}`, { data: { lock_version: c.lock_version } }))
    await correct(page, 'save').click()
    await expect(correct(page, 'dialog')).toHaveCount(0)
    await saidAt(page, `${s.grain}-note`, /^Someone un-checked this line since you opened it\. It shows what it is now\. You entered 170 lb\.$/)
    await expect(page.getByTestId(`${s.grain}-check`)).toBeVisible()
  })

  test('gap 9: offline, a time row says "Not saved" once, with one Retry', async ({ page }) => {
    const s = await setup('D73 Seven offline')
    await page.goto(turnUrl(s.batchId))
    await openTurnStages(page)
    await page.route('**/turns/1/readings', (route) => route.abort('internetdisconnected'))
    await field(page, 'whirlpool').fill('10:05')
    await field(page, 'whirlpool').press('Enter')
    await expect(page.getByTestId('reading-whirlpool-not-saved')).toHaveText('Not saved')
    await expect(page.getByTestId('reading-whirlpool-row').getByText(/Retry/)).toHaveCount(1)
    await page.unroute('**/turns/1/readings')
    await page.getByTestId('reading-whirlpool-retry').click()
    await expect.poll(async () => (await screenOf(s.batchId)).readings.whirlpool?.time).toBe('10:05')
  })

  test('gap 11: no Undo start with a reading or notes on the turn; a cleared reading gives it back', async ({ page }) => {
    const s = await setup('D73 Seven undo')
    await page.goto(turnUrl(s.batchId))
    await openTurnStages(page)
    const offered = async (n: 0 | 1) => {
      await page.getByTestId('turn-menu').click()
      await expect(page.getByTestId('turn-history-open')).toBeVisible()
      await expect(page.getByTestId('turn-undo-start')).toHaveCount(n)
      await page.keyboard.press('Escape')
      await expect(page.getByTestId('turn-history-open')).toHaveCount(0)
    }
    await offered(1)
    await field(page, 'mash_in').fill('10:00')
    await field(page, 'mash_in').press('Enter')
    await expect(page.getByTestId('reading-mash_in-by')).toBeVisible()
    await offered(0)
    await field(page, 'mash_in').fill('')
    await field(page, 'mash_in').press('Enter')
    await expect(page.getByTestId('reading-mash_in-by')).toHaveCount(0)
    await offered(1)
    await page.getByTestId('turn-notes-text').fill('Stuck mash')
    await page.getByTestId('turn-notes-text').blur()
    await expect.poll(async () => (await screenOf(s.batchId)).notes).toBe('Stuck mash')
    await offered(0)
  })

  test('gap 10: Check off stays open while it saves, when the save fails, and when it is never answered', async ({ page }) => {
    const s = await setup('D73 Seven check')
    await openFromBatch(page, s.batchId)
    await page.getByTestId(`${s.hop}-check`).click()
    await page.getByTestId('turn-check-added-at').fill('10:25')
    await expectHeldOpen(page, { dialog: page.getByTestId('turn-check-dialog'), save: page.getByTestId('turn-check-save'), cancel: page.getByTestId('turn-check-cancel'), prefix: 'turn-check', url: '**/turns/1/checks', typed: { field: page.getByTestId('turn-check-added-at'), value: '10:25' } })
    expect((await lineOf(s.batchId, s.hopId)).check).toMatchObject({ added_time: '10:25' })
  })

  test('gap 10: Correct stays open while it saves, when the save fails, and when it is never answered', async ({ page }) => {
    const s = await setup('D73 Seven correct')
    await check(s.batchId, { line_id: s.hopId, amount: '2', added_at: '10:30' })
    await openFromBatch(page, s.batchId)
    await lineAction(page, s.hop, 'correct')
    await correct(page, 'amount').fill('1.5')
    await expectHeldOpen(page, { dialog: correct(page, 'dialog'), save: correct(page, 'save'), cancel: correct(page, 'cancel'), prefix: 'turn-correct', url: '**/turn_checks/*', typed: { field: correct(page, 'amount'), value: '1.5' } })
    expect((await lineOf(s.batchId, s.hopId)).check).toMatchObject({ amount: '1.5' })
  })

  test('gaps 7 and 10: a correction refused while Back is asking keeps the page, with its reason at the row', async ({ page }) => {
    const s = await setup('D73 Seven asking')
    await check(s.batchId, { line_id: s.hopId, amount: '2', added_at: '10:30' })
    await openFromBatch(page, s.batchId)
    await lineAction(page, s.hop, 'correct')
    await correct(page, 'amount').fill('1.5')
    let release: () => void = () => {}
    const held = new Promise<void>((r) => (release = r))
    await page.route('**/turn_checks/*', async (route) => {
      await held
      await route.fallback()
    })
    await correct(page, 'save').click()
    await page.goBack()
    await expect(page.getByTestId('unsaved-warning')).toBeVisible()
    const c = (await lineOf(s.batchId, s.hopId)).check!
    await ok(await (await apiAs('brewer2')).patch(`${P}/turn_checks/${c.id}`, { data: { amount: '1.8', lock_version: c.lock_version } }))
    release()
    await expect(page.getByTestId('unsaved-warning')).toHaveCount(0)
    await expect(page.getByTestId(`${s.hop}-note`)).toContainText('You entered 1.5 lb')
    expect(page.url()).toContain(turnUrl(s.batchId))
  })
})

test.describe('tablet (800 × 1154, breweryDevice)', () => {
  test.use({ storageState: authFile('breweryDevice'), viewport: { width: 800, height: 1154 } })
  let ana: Coded | null = null
  test.beforeAll(async () => {
    ana = await staffWithCode('D73 Seven Ana')
  })
  test.afterAll(async () => retireCoded([ana]))

  test('gap 7: with a staff code, the reason is at the time and at the line', async ({ page }) => {
    const s = await setup('D73 Seven device')
    const ben = await nameOf('brewer2')
    await page.goto(turnUrl(s.batchId))
    await openTurnStages(page)
    const holdAgain = await holdRefresh(page, s.batchId)
    await record(s.batchId, { key: 'knockout_start', at: '14:03' }, 'brewer2')
    await field(page, 'knockout_start').fill('14:05')
    await field(page, 'knockout_start').press('Enter')
    await page.getByTestId('turn-staff-code').fill(ana!.code)
    await page.getByTestId('turn-code-submit').click()
    await saidAt(page, 'reading-knockout_start-note', new RegExp(`^${ben} changed this reading at .* You entered 14:05\\.$`))
    await expect(field(page, 'knockout_start')).toHaveValue('14:03')
    await shot(page, 'conflict-tablet')

    holdAgain()
    await check(s.batchId, { line_id: s.hopId, amount: '1' }, 'brewer2')
    await page.getByTestId(`${s.hop}-check`).click()
    await page.getByTestId('turn-check-added-at').fill('13:20')
    await page.getByTestId('turn-check-save').click()
    // A refused code isn't kept: it's asked for again.
    await page.getByTestId('turn-staff-code').fill(ana!.code)
    await page.getByTestId('turn-code-submit').click()
    await expect(page.getByTestId('turn-check-dialog')).toHaveCount(0)
    await saidAt(page, `${s.hop}-note`, new RegExp(`^${ben} checked this line at .* You entered 2 lb, added at 13:20\\.$`))
  })
})

test.describe('phone (360 × 780, brewer2)', () => {
  test.use({ storageState: authFile('brewer2'), viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true })

  test('gap 7: the reason is at the row and inside the screen', async ({ page }) => {
    const s = await setup('D73 Seven phone')
    const jake = await nameOf('brewer1')
    await page.goto(turnUrl(s.batchId))
    await openTurnStages(page)
    const holdAgain = await holdRefresh(page, s.batchId)
    await record(s.batchId, { key: 'whirlpool', at: '14:03' })
    await field(page, 'whirlpool').fill('14:05')
    await field(page, 'whirlpool').blur()
    await saidAt(page, 'reading-whirlpool-note', new RegExp(`^${jake} changed this reading at .* You entered 14:05\\.$`))
    await expect(field(page, 'whirlpool')).toHaveValue('14:03')
    holdAgain()
    await check(s.batchId, { line_id: s.grainId, amount: '150' })
    await page.getByTestId(`${s.grain}-check`).tap()
    await saidAt(page, `${s.grain}-note`, new RegExp(`^${jake} checked this line at .* You entered 200 lb\\.$`))
    await expectNoSidewaysScroll(page)
    await shot(page, 'conflict-phone')
  })

  test('gap 10: Back waits for Check off and Correct', async ({ page }) => {
    const s = await setup('D73 Seven back')
    await openFromBatch(page, s.batchId)
    await page.getByTestId(`${s.hop}-check`).tap()
    await expectBackWaits(page, { dialog: page.getByTestId('turn-check-dialog'), save: page.getByTestId('turn-check-save'), prefix: 'turn-check', url: '**/turns/1/checks' })
    await check(s.batchId, { line_id: s.hopId, amount: '2', added_at: '10:30' })
    await page.reload()
    await openTurnStages(page)
    await lineAction(page, s.hop, 'correct')
    await correct(page, 'amount').fill('1.5')
    await expectBackWaits(page, { dialog: correct(page, 'dialog'), save: correct(page, 'save'), prefix: 'turn-correct', url: '**/turn_checks/*' })
    expect((await lineOf(s.batchId, s.hopId)).check).toMatchObject({ amount: '2' })
  })
})
