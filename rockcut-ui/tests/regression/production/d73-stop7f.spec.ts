import { test, expect, type Page } from '@playwright/test'
import { authFile } from '../../config/test-env'
import { addDays, today } from './schedule'
import { AbvBatches } from './abv'
import { retireCoded, staffWithCode, type Coded } from './device'
import { saveRoute } from './saving'
import { lineAction, openTurnStages } from './turn'
import { cleanupIngredients, makeD65Ingredient, makeHopLot, makeHopProduct, makeLot, makeProduct } from '../ingredients/helpers'
import { NOTES, SAVES, checksLogged, cleanUp, done, expectInView, expectLeaveAsks, field, logged, notesLogged, open, part, pressed, reading, record, screenOf, setup as begin, turnUrl, writeNotes } from './readings'

// D73 Stop 7f:
//   * gap 18: a half-filled time (10:20 with no AM or PM) is never sent and
//     never clears anything: it stays, the row says so in view, and leaving
//     asks. Typed with real keys into Chromium's own 12-hour box;
//   * Added at is a text box: part of a time there is refused, not dropped;
//   * gap 19: a message taller than the window shows its start.
// Any hour: the turns are brewed a day or two ago.
// Worker-safe (D71): the test's own [TEST-TEMP] rows (abv.ts).

const batches = new AbvBatches()
const setup = (label: string, daysAgo?: number) => begin(batches, label, daysAgo)

test.use({ locale: 'en-US' })
test.beforeEach(() => test.slow())
test.afterEach(async () => {
  await cleanUp(batches)
  await cleanupIngredients()
})

const HALF = 'Not saved: Enter the whole time, or clear it.'

/** Keys typed from the box's first part (the hour). */
async function keys(page: Page, key: string, ...presses: string[]) {
  await field(page, key).blur()
  await field(page, key).focus()
  for (const k of presses) await page.keyboard.press(k)
}
const TEN_TWENTY = ['1', '0', '2', '0']
/** To AM or PM, past the hour and the minutes. */
const TO_AM_PM = ['ArrowRight', 'ArrowRight']
const CLEAR_ALL = ['Backspace', 'ArrowRight', 'Backspace', 'ArrowRight', 'Backspace']
/** A click on the row's own words: nothing there takes it. */
const clickAway = (page: Page, key: string) => part(page, key, 'row').click({ position: { x: 4, y: 4 } })

/** The box has part of a time in it. */
const isHalf = (page: Page, key: string, half = true) => expect.poll(() => field(page, key).evaluate((e) => (e as HTMLInputElement).validity.badInput)).toBe(half)
/** Kept as it is, said at its row, with no Retry, and nothing on top; in view too, unless another row has been worked on since. */
async function half(page: Page, key: string, since = false) {
  const said = part(page, key, 'not-saved')
  await expect(said).toHaveText(HALF)
  await isHalf(page, key)
  await expect(part(page, key, 'retry')).toHaveCount(0)
  await expect(part(page, key, 'saved')).toHaveCount(0)
  await expect(page.getByTestId('turn-banner')).toHaveCount(0)
  if (!since) await expectInView(said)
}
async function nothingSaid(page: Page, key: string) {
  await expect(part(page, key, 'not-saved')).toHaveCount(0)
  await isHalf(page, key, false)
}
/** The readings' saves sent so far. */
function sends(page: Page) {
  const sent: string[] = []
  page.on('request', (r) => void (SAVES.test(r.url()) && r.method() !== 'GET' && sent.push(r.method())))
  return sent
}
const leavesAtOnce = async (page: Page) => {
  await page.getByTestId('turn-back').click()
  await expect(page.getByTestId('batch-page-turn-brew-1')).toBeVisible()
}

test.describe('a half-filled time (1440 × 900, brewer1)', () => {
  test.use({ storageState: authFile('brewer1'), viewport: { width: 1440, height: 900 } })

  test('18: an empty row with no AM or PM: it stays, the row says so, leaving asks; completed, it saves; emptied, nothing is said', async ({ page }) => {
    const s = await setup('D73 Half empty')
    await open(page, s.id)
    const sent = sends(page)
    await part(page, 'lauter_end', 'row').evaluate((e) => window.scrollBy(0, e.getBoundingClientRect().bottom - window.innerHeight))
    await keys(page, 'lauter_end', ...TEN_TWENTY)
    await clickAway(page, 'lauter_end')
    await half(page, 'lauter_end')
    await page.screenshot({ path: test.info().outputPath('half-empty-1440.png') })
    await expectLeaveAsks(page)
    await half(page, 'lauter_end')
    // Enter says so too, on another row.
    await keys(page, 'boil', ...TEN_TWENTY, 'Enter')
    await half(page, 'boil')
    expect(sent).toEqual([])
    expect((await screenOf(s.id)).readings).toEqual({})

    await keys(page, 'lauter_end', ...TO_AM_PM, 'a')
    await clickAway(page, 'lauter_end')
    await done(page, 'lauter_end')
    expect(await reading(s.id, 'lauter_end')).toMatchObject({ time: '10:20' })
    expect(await logged(s.id, 'lauter_end')).toBe(1)
    // The other row is still half filled.
    await half(page, 'boil', true)
    await expectLeaveAsks(page)
    await keys(page, 'boil', ...CLEAR_ALL)
    await clickAway(page, 'boil')
    await nothingSaid(page, 'boil')
    expect(sent).toHaveLength(1)
    expect(await logged(s.id, 'boil')).toBe(0)
    await leavesAtOnce(page)
  })

  test('18: a saved row with its hour erased keeps its time; put back, nothing is sent; another hour saves; every part erased clears it', async ({ page }) => {
    const s = await setup('D73 Half saved')
    await record(s.id, { key: 'lauter_end', at: '22:20', day: s.days[0] })
    await open(page, s.id)
    const sent = sends(page)
    await keys(page, 'lauter_end', 'Backspace')
    await clickAway(page, 'lauter_end')
    await half(page, 'lauter_end')
    await page.screenshot({ path: test.info().outputPath('half-saved-1440.png') })
    await expectLeaveAsks(page)
    expect(await reading(s.id, 'lauter_end')).toMatchObject({ time: '22:20' })

    await keys(page, 'lauter_end', '1', '0', 'Enter')
    await nothingSaid(page, 'lauter_end')
    await expect(field(page, 'lauter_end')).toHaveValue('22:20')
    expect(sent).toEqual([])
    expect(await logged(s.id, 'lauter_end')).toBe(1)

    await keys(page, 'lauter_end', 'Backspace', 'Enter')
    await half(page, 'lauter_end')
    await keys(page, 'lauter_end', '0', '9', 'Enter')
    await done(page, 'lauter_end')
    expect(await reading(s.id, 'lauter_end')).toMatchObject({ time: '21:20' })
    expect(await logged(s.id, 'lauter_end')).toBe(2)

    await keys(page, 'lauter_end', ...CLEAR_ALL)
    await clickAway(page, 'lauter_end')
    await done(page, 'lauter_end')
    expect(await reading(s.id, 'lauter_end')).toBeUndefined()
    expect(await logged(s.id, 'lauter_end')).toBe(3)
    await leavesAtOnce(page)
  })

  test('18: Now and On schedule from a half-filled box save, and the box shows the stored time; Now refused puts back what was stored', async ({ page }) => {
    const s = await setup('D73 Half pressed', 1)
    await record(s.id, { key: 'lauter_end', at: '10:00', day: s.days[0] })
    await record(s.id, { key: 'whirlpool', at: '11:00', day: s.days[0] })
    await open(page, s.id)
    const stored = async (key: string, lines: number) => {
      await done(page, key)
      await nothingSaid(page, key)
      const { time } = await reading(s.id, key)
      await expect(field(page, key)).toHaveValue(time!)
      expect(await logged(s.id, key)).toBe(lines)
      return time
    }
    // An empty row, its message showing; then straight from the box, on a saved one.
    await keys(page, 'flame_out', ...TEN_TWENTY, 'Enter')
    await half(page, 'flame_out')
    await part(page, 'flame_out', 'now').click()
    await stored('flame_out', 1)
    await keys(page, 'whirlpool', 'Backspace')
    await part(page, 'whirlpool', 'now').click()
    expect(await stored('whirlpool', 2)).not.toBe('11:00')
    await keys(page, 'boil', ...TEN_TWENTY)
    await part(page, 'boil', 'on-schedule').click()
    expect(await stored('boil', 1)).toBe('10:00')
    expect((await reading(s.id, 'boil')).on_schedule).toBe(true)
    await leavesAtOnce(page)

    // A clock that is a day behind still offers Now; the API refuses it.
    const old = await setup('D73 Half behind')
    await record(old.id, { key: 'lauter_end', at: '22:30', day: old.days[0] })
    await page.clock.setFixedTime(new Date(`${addDays(today(), -1)}T12:00:00-07:00`))
    await open(page, old.id)
    for (const [key, was, ...typed] of [
      ['lauter_end', '22:30', 'Backspace'],
      ['whirlpool', '', ...TEN_TWENTY],
    ]) {
      await keys(page, key, ...typed)
      await part(page, key, 'now').click()
      await expect(part(page, key, 'note')).toContainText('Type the time instead.')
      await nothingSaid(page, key)
      await expect(field(page, key)).toHaveValue(was)
    }
    expect(await reading(old.id, 'lauter_end')).toMatchObject({ time: '22:30' })
    expect(await logged(old.id, 'lauter_end')).toBe(1)
  })

  test('18: a day pressed with a half-filled time waits for the time; the stored time typed again with another day saves that day', async ({ page }) => {
    const s = await setup('D73 Half day')
    await record(s.id, { key: 'lauter_end', at: '22:20', day: s.days[0] })
    await open(page, s.id)
    const sent = sends(page)
    await keys(page, 'boil', ...TEN_TWENTY)
    await part(page, 'boil', 'day-1').click()
    await pressed(page, 'boil', 1)
    await isHalf(page, 'boil')
    await clickAway(page, 'boil')
    await half(page, 'boil')
    expect(sent).toEqual([])
    await keys(page, 'boil', ...TO_AM_PM, 'p', 'Enter')
    await done(page, 'boil')
    expect(await reading(s.id, 'boil')).toMatchObject({ time: '22:20', date: s.days[1] })

    await keys(page, 'lauter_end', 'Backspace')
    await part(page, 'lauter_end', 'day-1').click()
    await pressed(page, 'lauter_end', 1)
    expect(await reading(s.id, 'lauter_end')).toMatchObject({ time: '22:20', date: s.days[0] })
    await keys(page, 'lauter_end', '1', '0', 'Enter')
    await done(page, 'lauter_end')
    expect(await reading(s.id, 'lauter_end')).toMatchObject({ time: '22:20', date: s.days[1] })
    expect(sent).toHaveLength(2)
  })

  test('18: someone else’s change and the live refresh leave what is half typed; completed, the row says who changed it', async ({ page }) => {
    const s = await setup('D73 Half between')
    await record(s.id, { key: 'whirlpool', at: '20:00', day: s.days[0] })
    await open(page, s.id)
    // One left, one still being typed in, and a saved one left.
    await keys(page, 'lauter_end', ...TEN_TWENTY, 'Enter')
    await half(page, 'lauter_end')
    await keys(page, 'whirlpool', 'Backspace', 'Enter')
    await keys(page, 'boil', ...TEN_TWENTY)
    await record(s.id, { key: 'lauter_end', at: '21:10', day: s.days[0] }, 'brewer2')
    await record(s.id, { key: 'boil', at: '21:20', day: s.days[0] }, 'brewer2')
    await record(s.id, { key: 'whirlpool', at: '20:30', day: s.days[0] }, 'brewer2')
    await record(s.id, { key: 'strike_temp', value: '160' }, 'brewer2')
    // The screen's own 12 s refresh.
    await expect(field(page, 'strike_temp')).toHaveValue('160', { timeout: 20_000 })
    for (const key of ['lauter_end', 'boil', 'whirlpool']) await isHalf(page, key)
    // A save of this screen's own is shown whole, with theirs.
    await field(page, 'strike_temp').fill('161')
    await field(page, 'strike_temp').press('Enter')
    await done(page, 'strike_temp')
    for (const key of ['lauter_end', 'boil', 'whirlpool']) await half(page, key, true)

    await keys(page, 'lauter_end', ...TO_AM_PM, 'a', 'Enter')
    await expect(part(page, 'lauter_end', 'note')).toContainText('You entered 10:20.')
    await expect(field(page, 'lauter_end')).toHaveValue('21:10')
    await nothingSaid(page, 'lauter_end')
    // Emptied, it had nothing of this person's to clear: theirs shows.
    await keys(page, 'boil', ...CLEAR_ALL, 'Enter')
    await nothingSaid(page, 'boil')
    await expect(field(page, 'boil')).toHaveValue('21:20')
    await expect(part(page, 'boil', 'note')).toHaveCount(0)
    await keys(page, 'whirlpool', '0', '8', 'Enter')
    await expect(field(page, 'whirlpool')).toHaveValue('20:30')
    for (const [key, time] of [
      ['lauter_end', '21:10'],
      ['boil', '21:20'],
      ['whirlpool', '20:30'],
    ])
      expect(await reading(s.id, key)).toMatchObject({ time })
  })

  test('18: half filled again while the first time saves: the answer leaves it, and completed it goes on top; a stage closed on one drops it', async ({ page }) => {
    const s = await setup('D73 Half slow')
    await open(page, s.id)
    const answer = await saveRoute(page, SAVES)
    await keys(page, 'lauter_end', ...TEN_TWENTY, 'a', 'Enter')
    await expect(part(page, 'lauter_end', 'saving')).toBeVisible()
    await keys(page, 'lauter_end', 'Backspace', 'Enter')
    answer('pass')
    await expect.poll(async () => (await reading(s.id, 'lauter_end'))?.time).toBe('10:20')
    await expect(part(page, 'lauter_end', 'by')).toBeVisible()
    await half(page, 'lauter_end')
    await keys(page, 'lauter_end', '0', '9', 'Enter')
    await done(page, 'lauter_end')
    expect(await reading(s.id, 'lauter_end')).toMatchObject({ time: '09:20' })
    expect(await logged(s.id, 'lauter_end')).toBe(2)

    await keys(page, 'lauter_end', 'Backspace', 'Enter')
    await half(page, 'lauter_end')
    const stage = page.getByTestId(/^turn-stage-/).filter({ has: field(page, 'lauter_end') })
    await stage.getByRole('button', { expanded: true }).click()
    await expect(field(page, 'lauter_end')).toHaveCount(0)
    await openTurnStages(page)
    await expect(field(page, 'lauter_end')).toHaveValue('09:20')
    await nothingSaid(page, 'lauter_end')
    await leavesAtOnce(page)
  })
})

/** A turn with 200 lb grain, a 30 min boil hop, and a mash salt. */
async function checkOffs(label: string, daysAgo: number) {
  const grain = await makeProduct(`${label} malt`)
  await makeLot(grain, 8, 30)
  const hop = await makeHopProduct(`${label} hop`)
  await makeHopLot(hop, '20', 30, '12')
  const gypsum = await makeD65Ingredient(`${label} gypsum`, 'Water Salts')
  const s = await begin(
    batches,
    label,
    daysAgo,
    [
      { section: 'grist', product_id: grain.id, amount: 200 },
      { section: 'hop_brew_day', ingredient_id: hop.ingredient_id!, form: 'T90 Pellet', amount: 2, minutes: 30 },
    ],
    [{ ingredient_id: gypsum.id, mash_oz: '2', lauter_oz: '', kettle_oz: '' }],
  )
  const { lines, salts } = await screenOf(s.id)
  const line = (section: string) => `turn-line-${lines.find((l) => l.section === section)!.id}`
  return { id: s.id, grain: line('grist'), hop: line('hop_brew_day'), salt: `turn-salt-${salts[0].salt_id}-${salts[0].salt_part}` }
}
/** Parts of a time, as they'd be left in a text box. */
const PARTS = ['10', '10:', '10:2', ':20', '1020']
const NOT_A_TIME = 'Enter the time as HH:MM.'

test.describe('Added at with part of a time (1440 × 900, brewer1)', () => {
  test.use({ storageState: authFile('brewer1'), viewport: { width: 1440, height: 900 } })

  test('Added at on a grain line, a hop, and a salt: refused at the line, nothing checked; the whole time checks it', async ({ page }) => {
    const s = await checkOffs('D73 Part added', 0)
    await open(page, s.id)
    for (const id of [s.grain, s.hop, s.salt]) {
      const at = page.getByTestId(`${id}-added-at`)
      const said = page.getByTestId(id).getByTestId('line-not-saved')
      for (const text of PARTS) {
        await at.fill(text)
        await page.getByTestId(`${id}-check`).click()
        await expect(said).toHaveText(`Not saved: ${NOT_A_TIME}`)
        await expect(at).toHaveValue(text)
      }
      await expectInView(said)
    }
    await expectLeaveAsks(page)
    expect(await checksLogged(s.id)).toBe(0)
    for (const id of [s.grain, s.hop, s.salt]) {
      await page.getByTestId(`${id}-added-at`).fill('00:00')
      await page.getByTestId(`${id}-check`).click()
      await expect(page.getByTestId(`${id}-checked`)).toContainText('✓ Added 00:00')
    }
    expect(await checksLogged(s.id)).toBe(3)
  })

  test('Added at in the Check off and Correct dialogs: refused there, nothing stored or changed', async ({ page }) => {
    const s = await checkOffs('D73 Part dialogs', 2)
    await record(s.id, { key: 'boil', at: '10:00' })
    await page.goto(turnUrl(s.id))
    await openTurnStages(page)
    const check = async () => (await screenOf(s.id)).lines.find((l) => l.section === 'hop_brew_day')!.check
    await page.getByTestId(`${s.hop}-check`).click()
    for (const text of PARTS) {
      await page.getByTestId('turn-check-added-at').fill(text)
      await page.getByTestId('turn-check-save').click()
      await expect(page.getByTestId('turn-check-error')).toContainText(NOT_A_TIME)
      await expect(page.getByTestId('turn-check-added-at')).toHaveValue(text)
    }
    expect(await check()).toBeNull()
    await page.getByTestId('turn-check-added-at').fill('10:20')
    await page.getByTestId('turn-check-save').click()
    await expect(page.getByTestId(`${s.hop}-checked`)).toContainText('✓ Added 10:20')

    await lineAction(page, s.hop, 'correct')
    for (const text of PARTS) {
      await page.getByTestId('turn-correct-added-at').fill(text)
      await page.getByTestId('turn-correct-save').click()
      await expect(page.getByTestId('turn-correct-error')).toContainText(NOT_A_TIME)
      await expect(page.getByTestId('turn-correct-added-at')).toHaveValue(text)
    }
    expect(await check()).toMatchObject({ added_time: '10:20' })
  })
})

test.describe('a half-filled time on the tablet (800 × 1154, breweryDevice)', () => {
  test.use({ storageState: authFile('breweryDevice'), viewport: { width: 800, height: 1154 } })
  let ana: Coded | null = null
  test.beforeAll(async () => {
    ana = await staffWithCode('D73 Half Ana')
  })
  test.afterAll(async () => retireCoded([ana]))

  test('18: no staff code is asked for a half-filled time; completed, it is', async ({ page }) => {
    const s = await setup('D73 Half tablet')
    await open(page, s.id)
    await keys(page, 'lauter_end', ...TEN_TWENTY)
    await clickAway(page, 'lauter_end')
    await half(page, 'lauter_end')
    await expect(page.getByTestId('turn-code-dialog')).toHaveCount(0)
    await page.screenshot({ path: test.info().outputPath('half-800.png') })
    await keys(page, 'lauter_end', ...TO_AM_PM, 'a')
    await clickAway(page, 'lauter_end')
    await page.getByTestId('turn-staff-code').fill(ana!.code)
    await page.getByTestId('turn-code-submit').click()
    await expect(page.getByTestId('turn-code-dialog')).toHaveCount(0)
    await done(page, 'lauter_end')
    expect(await reading(s.id, 'lauter_end')).toMatchObject({ time: '10:20' })
    expect(await logged(s.id, 'lauter_end')).toBe(1)
  })
})

test.describe('at 360 px (360 × 780, brewer1)', () => {
  test.use({ storageState: authFile('brewer1'), viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true })

  test('18: the day buttons appear at midnight beside a half-filled time: it stays', async ({ page }) => {
    const s = await setup('D73 Half midnight', 0)
    await open(page, s.id)
    await keys(page, 'lauter_end', ...TEN_TWENTY, 'Enter')
    await half(page, 'lauter_end')
    await expect(part(page, 'lauter_end', 'days')).toHaveCount(0)
    await page.clock.setFixedTime(Date.now() + 24 * 3_600_000)
    await expect(part(page, 'lauter_end', 'days')).toBeVisible()
    await half(page, 'lauter_end', true)
    await page.screenshot({ path: test.info().outputPath('half-360.png') })
  })

  /** brewer2 changes the notes while this screen's are on their way: the message repeats `mine`. */
  async function conflict(page: Page, id: number, mine: string, theirs: string) {
    const answer = await saveRoute(page, NOTES)
    await page.getByTestId('turn-notes-text').fill(mine)
    await page.getByTestId('turn-notes-text').blur()
    await writeNotes(id, theirs, 'brewer2')
    answer('pass')
    const said = page.getByTestId('turn-notes-note')
    await expect(said).toContainText(`You wrote: ${mine.slice(0, 20)}`)
    await expect(page.getByTestId('turn-notes-text')).toHaveValue(theirs)
    await page.unroute(NOTES)
    return said
  }

  test('19: 2,000 characters: the message shows its start, clear of the header; a short one is all in view, its end at the edge', async ({ page }) => {
    const s = await setup('D73 Long notes')
    await open(page, s.id)
    const long = 'Stuck mash, rice hulls added. '.repeat(67).slice(0, 2000).trim()
    const said = await conflict(page, s.id, long, 'Ben’s')
    /** The message's top under the header, and its bottom above the window's. */
    const gaps = () =>
      said.evaluate((e) => {
        const r = e.getBoundingClientRect()
        return { top: Math.round(r.top - document.querySelector('[data-testid="turn-header"]')!.getBoundingClientRect().bottom), bottom: Math.round(window.innerHeight - r.bottom), height: r.height }
      })
    await expect.poll(async () => (await gaps()).top).toBe(8)
    expect((await gaps()).bottom).toBeLessThan(0)
    await page.screenshot({ path: test.info().outputPath('notes-2000-360.png') })
    // It stays there as the page settles.
    await expect(page.getByTestId('turn-notes-text')).toHaveValue('Ben’s')
    expect((await gaps()).top).toBe(8)

    // A short one, its row below the window's edge: brought up just enough, as before.
    await page.evaluate(() => window.scrollTo(0, 0))
    const short = await conflict(page, s.id, 'Mine: stuck mash', 'Ben’s again')
    await expectInView(short)
    expect((await gaps()).top).toBeGreaterThan(8)
    expect(await notesLogged(s.id)).toBe(2)
  })
})
