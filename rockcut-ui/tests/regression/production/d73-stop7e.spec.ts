import { test, expect, type Page } from '@playwright/test'
import { authFile } from '../../config/test-env'
import { apiAs } from './helpers'
import { addDays, today } from './schedule'
import { AbvBatches, ok } from './abv'
import { retireCoded, staffWithCode, type Coded } from './device'
import { saveRoute } from './saving'
import { NOTES, SAVES, base, cleanUp, done, enter, expectInView, expectLeaveAsks, field, logged, loseAnswer, notesLogged, open, part, reading, record, screenOf, setup as begin, writeNotes } from './readings'

// D73 Stop 7e:
//   * A: a refused reading keeps what was typed, with "Not saved" and the
//     API's reason at its row, in view, and no Retry; a new value tries again,
//     and the stored one put back clears it;
//   * B: the turn's notes save one at a time, and the last text is stored.
// Any hour: the turns are brewed two days ago (or today, for a future time).
// Worker-safe (D71): the test's own [TEST-TEMP] rows (abv.ts).

const batches = new AbvBatches()
const setup = (label: string, daysAgo?: number) => begin(batches, label, daysAgo)

test.beforeEach(() => test.slow())
test.afterEach(() => cleanUp(batches))

const PH = 'Not saved: Enter a pH from 0 to 14.'
/** Refused: the value stays, the row says why, in view, with no Retry, and nothing on top. */
async function refused(page: Page, key: string, value: string, reason: string | RegExp) {
  const said = part(page, key, 'not-saved')
  await expect(said).toHaveText(reason)
  await expect(field(page, key)).toHaveValue(value)
  await expect(part(page, key, 'retry')).toHaveCount(0)
  await expect(part(page, key, 'saved')).toHaveCount(0)
  await expect(page.getByTestId('turn-banner')).toHaveCount(0)
  await expectInView(said)
}

const notes = (page: Page) => page.getByTestId('turn-notes-text')
const notesPart = (page: Page, p: string) => page.getByTestId('turn-section-notes').getByTestId(p)
async function writeIn(page: Page, text: string) {
  await notes(page).fill(text)
  await notes(page).blur()
}
async function notesDone(page: Page) {
  await expect(notesPart(page, 'line-saved')).toBeVisible()
  await expect(notesPart(page, 'turn-notes-note')).toHaveCount(0)
  await expect(page.getByTestId('turn-banner')).toHaveCount(0)
}

/** A field at the bottom edge of the window, where its reason would be out of view. */
const toBottomEdge = (page: Page, key: string) => part(page, key, 'row').evaluate((e) => window.scrollBy(0, e.getBoundingClientRect().bottom - window.innerHeight))

test.describe('desktop (1440 × 900, brewer1)', () => {
  test.use({ storageState: authFile('brewer1'), viewport: { width: 1440, height: 900 } })

  test('A: pH 55 stays, "Not saved" with the reason; leaving asks; a good value saves, and the stored one put back clears it', async ({ page }) => {
    const s = await setup('D73 pH')
    await record(s.id, { key: 'first_ph', value: '5.4' })
    await open(page, s.id)
    await toBottomEdge(page, 'first_ph')
    await enter(page, 'first_ph', '55')
    await refused(page, 'first_ph', '55', PH)
    await page.screenshot({ path: test.info().outputPath('refused-1440.png') })
    await expectLeaveAsks(page)
    await refused(page, 'first_ph', '55', PH)

    let sent = 0
    page.on('request', (r) => void (SAVES.test(r.url()) && r.method() !== 'GET' && sent++))
    await enter(page, 'first_ph', '5.4')
    await expect(part(page, 'first_ph', 'not-saved')).toHaveCount(0)
    await expect(field(page, 'first_ph')).toHaveValue('5.4')
    expect(sent).toBe(0)

    await enter(page, 'first_ph', '55')
    await refused(page, 'first_ph', '55', PH)
    await enter(page, 'first_ph', '5.5')
    await done(page, 'first_ph')
    expect(Number((await reading(s.id, 'first_ph')).value)).toBe(5.5)
    expect(await logged(s.id, 'first_ph')).toBe(2)
    // Nothing unsaved: leaving doesn't ask.
    await page.getByTestId('turn-back').click()
    await expect(page.getByTestId('batch-page-turn-brew-1')).toBeVisible()
  })

  test('A: a temperature, a volume, and a gravity in each unit; switching the unit tries the gravity again', async ({ page }) => {
    const s = await setup('D73 Ranges')
    await open(page, s.id)
    await enter(page, 'strike_temp', '900')
    await refused(page, 'strike_temp', '900', 'Not saved: Enter a temperature from 0 to 250 °F.')
    await enter(page, 'preboil_volume', '700')
    await refused(page, 'preboil_volume', '700', 'Not saved: Enter a volume from 0 to 100 bbl.')
    const unit = part(page, 'og', 'unit')
    if ((await unit.textContent()) === 'SG') await unit.click()
    await enter(page, 'og', '1.059')
    await refused(page, 'og', '1.059', /^Not saved: Enter °P from .* switch to SG\.$/)
    await expectLeaveAsks(page)
    await unit.click()
    await done(page, 'og')
    await expect(field(page, 'og')).toHaveValue('1.059')
    await enter(page, 'og', '15.2')
    await refused(page, 'og', '15.2', /^Not saved: Enter SG from .* switch to °P\.$/)
    const now = (await screenOf(s.id)).readings
    expect(Object.keys(now)).toEqual(['og'])
    expect(Number(now.og.value)).toBe(1.059)
    await unit.click()
    await done(page, 'og')
    expect(await logged(s.id, 'og')).toBe(2)
  })

  test('A: a time still to come, then one that has; Now refused leaves the row as it was, with the reason', async ({ page }) => {
    const ahead = await setup('D73 Ahead', 0)
    await open(page, ahead.id)
    // 23:59 today: to come, unless it's 23:57 or later (the API's 2 minutes' grace).
    await enter(page, 'whirlpool', '23:59')
    await refused(page, 'whirlpool', '23:59', /^Not saved: Whirlpool.* can't be in the future\. It's \d\d:\d\d now\.$/)
    await enter(page, 'whirlpool', '00:00')
    await done(page, 'whirlpool')
    expect(await reading(ahead.id, 'whirlpool')).toMatchObject({ time: '00:00' })
    expect(await logged(ahead.id, 'whirlpool')).toBe(1)

    // A clock that is a day behind still offers Now; the API knows better.
    const s = await setup('D73 Behind')
    await record(s.id, { key: 'lauter_end', at: '22:30', day: s.days[0] })
    await page.clock.setFixedTime(new Date(`${addDays(today(), -1)}T12:00:00-07:00`))
    await open(page, s.id)
    for (const [key, was] of [
      ['lauter_end', '22:30'],
      ['whirlpool', ''],
    ]) {
      await part(page, key, 'now').click()
      await expect(part(page, key, 'note')).toContainText('Type the time instead.')
      await expectInView(part(page, key, 'note'))
      await expect(field(page, key)).toHaveValue(was)
      await expect(part(page, key, 'not-saved')).toHaveCount(0)
      await expect(page.getByTestId('turn-banner')).toHaveCount(0)
    }
    await enter(page, 'whirlpool', '01:05')
    await done(page, 'whirlpool')
    expect(await logged(s.id, 'lauter_end')).toBe(1)
  })

  test('A: a good value entered while the refused one saves; the stored one put back meanwhile sends nothing more', async ({ page }) => {
    const s = await setup('D73 Newer')
    await record(s.id, { key: 'strike_temp', value: '165' })
    await open(page, s.id)
    const answer = await saveRoute(page, SAVES)
    await enter(page, 'first_ph', '55')
    await enter(page, 'first_ph', '5.5')
    await enter(page, 'strike_temp', '900')
    await enter(page, 'strike_temp', '165')
    answer('pass')
    await done(page, 'first_ph')
    await expect(part(page, 'strike_temp', 'saving')).toHaveCount(0)
    await expect(part(page, 'strike_temp', 'not-saved')).toHaveCount(0)
    await expect(field(page, 'strike_temp')).toHaveValue('165')
    expect(Number((await reading(s.id, 'first_ph')).value)).toBe(5.5)
    expect(await logged(s.id, 'first_ph')).toBe(1)
    expect(await logged(s.id, 'strike_temp')).toBe(1)
  })

  test('A: refused because the turn is no longer started: the reason is on top, and the box does not look saved', async ({ page }) => {
    const s = await setup('D73 Undone')
    await open(page, s.id)
    await ok(await (await apiAs('brewer1')).post(`${base(s.id)}/undo_start`, { data: {} }))
    await enter(page, 'first_ph', '5.5')
    await expect(page.getByTestId('turn-banner')).toHaveText('Start turn 1 first.')
    await expect(part(page, 'first_ph', 'saved')).toHaveCount(0)
    await expect(part(page, 'first_ph', 'not-saved')).toHaveText('Not saved')
    await expect(field(page, 'first_ph')).toHaveValue('5.5')
  })

  test('A: the turn is gone: the page says so, and leaving still asks and goes', async ({ page }) => {
    const s = await setup('D73 Gone')
    await open(page, s.id)
    await page.route(`**${base(s.id)}**`, (route) => route.fulfill({ status: 404, json: { error: 'not_found', message: 'Turn not found.' } }))
    await enter(page, 'first_ph', '5.5')
    await expect(page.getByTestId('turn-load-error')).toHaveText('Turn not found.')
    await page.getByRole('link', { name: 'Back to the batch' }).click()
    await page.getByTestId('unsaved-warning').getByRole('button', { name: 'Leave anyway' }).click()
    await expect(page.getByTestId('batch-page-turn-brew-1')).toBeVisible()
  })

  test('B: notes changed again during a slow save, a third time, back to the old text, and cleared: the last one is stored', async ({ page }) => {
    const s = await setup('D73 Notes')
    await writeNotes(s.id, 'Old')
    await open(page, s.id)
    const slow = async (...texts: string[]) => {
      const answer = await saveRoute(page, NOTES)
      for (const t of texts) await writeIn(page, t)
      await expect(notesPart(page, 'line-saving')).toBeVisible()
      answer('pass')
      await notesDone(page)
      await expect(notes(page)).toHaveValue(texts.at(-1)!)
      expect((await screenOf(s.id)).notes ?? '').toBe(texts.at(-1))
      await page.unroute(NOTES)
    }
    await slow('First', 'First and second')
    expect(await notesLogged(s.id)).toBe(3)
    // Only the newest waits: two writes.
    await slow('One', 'Two', 'Three')
    expect(await notesLogged(s.id)).toBe(5)
    await slow('Changed', 'Three')
    expect(await notesLogged(s.id)).toBe(7)
    await slow('Changed again', '')
    expect(await notesLogged(s.id)).toBe(9)
  })

  test('B: what is being typed when the first save is answered stays, and leaving asks while an edit waits', async ({ page }) => {
    const s = await setup('D73 Notes typing')
    await open(page, s.id)
    const answer = await saveRoute(page, NOTES)
    await writeIn(page, 'First')
    await writeIn(page, 'Second')
    await expectLeaveAsks(page)
    await notes(page).fill('Second, and')
    answer('pass')
    await expect(notesPart(page, 'line-saved')).toBeVisible()
    await expect(notes(page)).toHaveValue('Second, and')
    await expect(notes(page)).toBeFocused()
    await notes(page).press('End')
    await notes(page).pressSequentially(' third')
    await notes(page).blur()
    await expect.poll(async () => (await screenOf(s.id)).notes).toBe('Second, and third')
    await notesDone(page)
    expect(await notesLogged(s.id)).toBe(3)
  })

  test('B: a first save lost, before or after it reached the API: "Not saved", and Retry sends the newest', async ({ page }) => {
    const s = await setup('D73 Notes lost')
    await writeNotes(s.id, 'Old')
    await open(page, s.id)
    const answer = await saveRoute(page, NOTES)
    await writeIn(page, 'First')
    await writeIn(page, 'Second')
    answer('cut')
    await expect(notesPart(page, 'line-not-saved')).toHaveText('Not saved')
    await expect(notes(page)).toHaveValue('Second')
    await expectLeaveAsks(page)
    answer('pass')
    await notesPart(page, 'line-retry').click()
    await notesDone(page)
    expect((await screenOf(s.id)).notes).toBe('Second')
    expect(await notesLogged(s.id)).toBe(2)

    await page.unroute(NOTES)
    await loseAnswer(page, NOTES)
    await writeIn(page, 'Third')
    await expect(notesPart(page, 'line-not-saved')).toHaveText('Not saved')
    await page.unroute(NOTES)
    await writeIn(page, 'Fourth')
    await notesDone(page)
    await expect(notes(page)).toHaveValue('Fourth')
    expect((await screenOf(s.id)).notes).toBe('Fourth')
    expect(await notesLogged(s.id)).toBe(4)
  })

  test('B: someone else’s change in between: said at the box, in view, with what was typed', async ({ page }) => {
    const s = await setup('D73 Notes between')
    await open(page, s.id)
    await othersNotes(page, s.id)
    await page.screenshot({ path: test.info().outputPath('notes-1440.png') })
    // Entered again: it goes on top, and the reason goes.
    await writeIn(page, 'Ben’s, and mine')
    await notesDone(page)
    expect((await screenOf(s.id)).notes).toBe('Ben’s, and mine')
  })

  test('someone else’s notes arrive before the refusal: after Retry, in a stage opened again, and during a slow save, the box shows them', async ({ page }) => {
    const s = await setup('D73 Notes arrived')
    await open(page, s.id)
    const stage = page.getByTestId('turn-stage-notes')
    const said = notesPart(page, 'turn-notes-note')
    /** brewer2's notes, brought by the screen's own 12 s refresh: the stage's summary names them. */
    const theirs = async (text: string) => {
      await writeNotes(s.id, text, 'brewer2')
      await expect(stage).toContainText(text, { timeout: 20_000 })
    }
    const told = async (mine: string, text: string) => {
      await expect(said).toContainText(`You wrote: ${mine}`)
      await expect(notes(page)).toHaveValue(text)
      expect((await screenOf(s.id)).notes).toBe(text)
    }
    let answer = await saveRoute(page, NOTES)
    answer('cut')
    await writeIn(page, 'Mine')
    await expect(notesPart(page, 'line-not-saved')).toBeVisible()
    await theirs('Theirs')
    await expect(notes(page)).toHaveValue('Mine')
    answer('pass')
    await notesPart(page, 'line-retry').click()
    await told('Mine', 'Theirs')

    answer('cut')
    await writeIn(page, 'Mine again')
    await expect(notesPart(page, 'line-not-saved')).toBeVisible()
    await stage.getByRole('button', { expanded: true }).click()
    await expect(notes(page)).toHaveCount(0)
    await theirs('Theirs again')
    await stage.getByRole('button', { expanded: false }).click()
    await expect(notes(page)).toHaveValue('Mine again')
    answer('pass')
    await notesPart(page, 'line-retry').click()
    await told('Mine again', 'Theirs again')

    await page.unroute(NOTES)
    answer = await saveRoute(page, NOTES)
    await writeIn(page, 'Slow')
    await theirs('Theirs first')
    answer('pass')
    await told('Slow', 'Theirs first')

    // Typing when it's refused: that stays, and is refused in turn, since it was typed over the old notes.
    await page.unroute(NOTES)
    answer = await saveRoute(page, NOTES)
    await writeIn(page, 'Slow again')
    await theirs('Theirs last')
    await notes(page).fill('Still typing')
    answer('pass')
    await expect(said).toContainText('You wrote: Slow again')
    await expect(notes(page)).toHaveValue('Still typing')
    await notes(page).blur()
    await told('Still typing', 'Theirs last')
  })

  test('a reading changed by someone else, brought by another reading’s save before its own refusal: the field shows theirs', async ({ page }) => {
    const s = await setup('D73 Readings arrived')
    await open(page, s.id)
    if ((await part(page, 'og', 'unit').textContent()) !== 'SG') await part(page, 'og', 'unit').click()
    const rows = [
      { key: 'strike_temp', mine: '166', theirs: '150' },
      { key: 'lauter_end', mine: '22:40', theirs: '21:10' },
      { key: 'og', mine: '1.061', theirs: '1.052' },
    ]
    const hold = /"key":"(strike_temp|lauter_end|og)"/
    let mode: 'cut' | 'hold' | 'pass' = 'cut'
    let waiting: (() => void)[] = []
    await page.route(SAVES, async (route) => {
      if (!hold.test(route.request().postData() ?? '')) return route.fallback()
      if (mode === 'hold') await new Promise<void>((r) => waiting.push(r))
      return mode === 'cut' ? route.abort('connectionreset') : route.fallback()
    })
    const others = async (ph: string) => {
      for (const r of rows) await record(s.id, r.key === 'lauter_end' ? { key: r.key, at: r.theirs, day: s.days[0] } : { key: r.key, value: r.theirs }, 'brewer2')
      // The answer to a save of this screen's own is shown whole.
      await enter(page, 'first_ph', ph)
      await expect(part(page, 'first_ph', 'saved')).toBeVisible()
      await expect(part(page, 'strike_temp', 'by')).toBeVisible()
    }
    const told = async () => {
      for (const r of rows) {
        await expect(part(page, r.key, 'note')).toContainText(`You entered ${r.mine}`)
        await expect(field(page, r.key)).toHaveValue(r.theirs)
      }
    }
    for (const r of rows) {
      await enter(page, r.key, r.mine)
      await expect(part(page, r.key, 'not-saved')).toBeVisible()
    }
    await others('5.4')
    mode = 'pass'
    for (const r of rows) {
      await expect(field(page, r.key)).toHaveValue(r.mine)
      await part(page, r.key, 'retry').click()
    }
    await told()

    mode = 'hold'
    for (const [i, r] of rows.entries()) {
      r.mine = ['170', '22:50', '1.065'][i]
      await enter(page, r.key, r.mine)
      r.theirs = ['155', '21:20', '1.055'][i]
    }
    await expect(part(page, 'og', 'saving')).toBeVisible()
    await others('5.5')
    mode = 'pass'
    for (const go of waiting) go()
    waiting = []
    await told()
  })

  test('a normal save, and two in a row: the old text never comes back on the way', async ({ page }) => {
    const s = await setup('D73 No flash')
    await record(s.id, { key: 'strike_temp', value: '165' })
    await writeNotes(s.id, 'Old')
    await open(page, s.id)
    /** Every value the box has, frame by frame. */
    const watch = (id: string) =>
      page.getByTestId(id).evaluate((e) => {
        const seen: string[] = []
        Object.assign(window, { seen })
        const look = () => {
          const v = (e as HTMLInputElement).value
          if (seen.at(-1) !== v) seen.push(v)
          requestAnimationFrame(look)
        }
        look()
      })
    const seen = () => page.evaluate(() => (window as unknown as { seen: string[] }).seen)
    await watch('reading-strike_temp')
    await enter(page, 'strike_temp', '166')
    await done(page, 'strike_temp')
    let answer = await saveRoute(page, SAVES)
    await enter(page, 'strike_temp', '167')
    await enter(page, 'strike_temp', '168')
    answer('pass')
    await done(page, 'strike_temp')
    await expect.poll(async () => Number((await reading(s.id, 'strike_temp')).value)).toBe(168)
    expect((await seen()).join()).toMatch(/^165,166,(167,)?168$/)

    await watch('turn-notes-text')
    answer = await saveRoute(page, NOTES)
    await writeIn(page, 'One')
    await writeIn(page, 'Two')
    answer('pass')
    await notesDone(page)
    expect((await seen()).join()).toMatch(/^Old,(One,)?Two$/)
  })
})

/** Two quick edits, with brewer2's notes saved before the first one arrives. */
async function othersNotes(page: Page, id: number) {
  const answer = await saveRoute(page, NOTES)
  await writeIn(page, 'First')
  await writeIn(page, 'Mine: stuck mash,\nrice hulls added')
  await writeNotes(id, 'Ben’s', 'brewer2')
  answer('pass')
  const said = notesPart(page, 'turn-notes-note')
  await expect(said).toContainText('Someone changed the notes since you opened them.')
  await expect(said).toContainText('You wrote: Mine: stuck mash, rice hulls added')
  await expectInView(said)
  await expect(notes(page)).toHaveValue('Ben’s')
  await expect(page.getByTestId('turn-banner')).toHaveCount(0)
  expect((await screenOf(id)).notes).toBe('Ben’s')
}

test.describe('tablet (800 × 1154, breweryDevice)', () => {
  test.use({ storageState: authFile('breweryDevice'), viewport: { width: 800, height: 1154 } })
  let ana: Coded | null = null
  test.beforeAll(async () => {
    ana = await staffWithCode('D73 Refused Ana')
  })
  test.afterAll(async () => retireCoded([ana]))

  const giveCode = async (page: Page) => {
    await page.getByTestId('turn-staff-code').fill(ana!.code)
    await page.getByTestId('turn-code-submit').click()
    await expect(page.getByTestId('turn-code-dialog')).toHaveCount(0)
  }

  test('A and B: with a staff code: a refused pH, a good value after, and notes changed twice', async ({ page }) => {
    const s = await setup('D73 Refused tablet')
    await open(page, s.id)
    await enter(page, 'first_ph', '55')
    await giveCode(page)
    await refused(page, 'first_ph', '55', PH)
    await page.screenshot({ path: test.info().outputPath('refused-800.png') })
    await enter(page, 'first_ph', '5.5')
    await giveCode(page)
    await done(page, 'first_ph')

    const answer = await saveRoute(page, NOTES)
    await writeIn(page, 'First')
    await writeIn(page, 'Second')
    answer('pass')
    await notesDone(page)
    const now = await screenOf(s.id)
    expect(now.notes).toBe('Second')
    expect(Number(now.readings.first_ph.value)).toBe(5.5)
    expect(await logged(s.id, 'first_ph')).toBe(1)
    expect(await notesLogged(s.id)).toBe(2)
  })
})

test.describe('phone (360 × 780, brewer1)', () => {
  test.use({ storageState: authFile('brewer1'), viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true })

  test('A and B at 360 px: the reasons are in view at the row and at the notes box', async ({ page }) => {
    const s = await setup('D73 Refused phone')
    await open(page, s.id)
    await toBottomEdge(page, 'first_ph')
    await enter(page, 'first_ph', '55')
    await refused(page, 'first_ph', '55', PH)
    await page.screenshot({ path: test.info().outputPath('refused-360.png') })
    await othersNotes(page, s.id)
    await page.screenshot({ path: test.info().outputPath('notes-360.png') })
  })
})
