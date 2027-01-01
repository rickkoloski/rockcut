import { test, expect, type Page } from '@playwright/test'
import { authFile } from '../../config/test-env'
import { apiAs } from './helpers'
import { addDays, templateId, today } from './schedule'
import { AbvBatches, abvOf, nameOf, ok, plus, putAbv } from './abv'
import { retireCoded, staffWithCode, type Coded } from './device'
import { openTurnStages } from './turn'
import { saveRoute } from './saving'

// D73 Stop 7d: the gaps from the local QA recheck.
//   * 12 and 13: a reading changed again while it saves: one save at a time,
//     and the last thing entered is what's stored (times, days, a clear, a
//     temperature, a gravity; lost saves; someone else's change in between);
//   * 17: a cancelled staff code leaves what was typed as "Not saved";
//   * 6: the Batches list reads the listed ABV each time it opens;
//   * 14: a turn opened again reads what's stored;
//   * 16: a row's reason is brought into view (1440 and 360 px).
// Any hour: the turns are brewed two days ago. Worker-safe (D71): the test's
// own [TEST-TEMP] rows (abv.ts); clean-up by exact id.

const P = '/api/production'
const batches = new AbvBatches()
const SAVES = /\/turns\/1\/readings/

interface Screen {
  turn: { days: string[] }
  readings: Record<string, { time: string | null; date: string | null; value: string | null; on_schedule: boolean; lock_version: number }>
  history: { kind: string; payload: { key?: string } }[]
  notes: string | null
}

test.beforeEach(() => test.slow())
test.afterEach(async () => {
  const api = await apiAs('brewer1')
  for (const id of batches.made.batches) {
    const notes = (await screenOf(id)).notes
    if (notes) await ok(await api.post(`${base(id)}/notes`, { data: { notes: '', previous: notes } }))
  }
  await batches.cleanup()
})

const base = (id: number) => `${P}/batches/${id}/turns/1`
const turnUrl = (id: number) => `/batches/${id}/turns/1`
const screenOf = async (id: number) => (await ok(await (await apiAs('brewer1')).get(base(id)))).data as Screen
const reading = async (id: number, key: string) => (await screenOf(id)).readings[key]
/** How many Log lines a reading has. */
const logged = async (id: number, key: string) => (await screenOf(id)).history.filter((e) => e.kind.startsWith('reading') && e.payload.key === key).length

/** Turn 1 of a new batch, brewed two days ago and started now. */
async function setup(label: string) {
  const brand = await batches.recipes.brand(label)
  const r = await batches.recipes.recipe(brand.id, `${label} recipe`, [])
  const api = await apiAs('brewer1')
  const made = await ok(
    await api.post(`${P}/batches`, { data: { brand_id: brand.id, template_id: await templateId('[SEED] Standard ale'), brew_on: today(), volume_bbl: 7, tank_ids: [], recipe_version_id: r.v10, turns: 1 } }),
    201,
  )
  const id = (made.data as { batches: { id: number }[] }).batches[0].id
  batches.made.batches.push(id)
  await ok(await api.post(`${base(id)}/start`, { data: { brew_date: addDays(today(), -2) } }))
  return { id, days: (await screenOf(id)).turn.days }
}

/** A reading saved by API, as `who`. */
async function record(id: number, body: { key: string; at?: string; day?: string; value?: string }, who: 'brewer1' | 'brewer2' = 'brewer1') {
  const r = await reading(id, body.key)
  await ok(await (await apiAs(who)).post(`${base(id)}/readings`, { data: { ...body, ...(r ? { lock_version: r.lock_version } : {}) } }))
}

const field = (page: Page, key: string) => page.getByTestId(`reading-${key}`)
const part = (page: Page, key: string, p: string) => page.getByTestId(`reading-${key}-${p}`)
const pressed = (page: Page, key: string, day: 0 | 1) => expect(part(page, key, `day-${day}`)).toHaveAttribute('aria-pressed', 'true')
async function enter(page: Page, key: string, text: string) {
  await field(page, key).fill(text)
  await field(page, key).press('Enter')
}
async function open(page: Page, id: number) {
  await page.goto(turnUrl(id))
  await openTurnStages(page)
}
/** Saved, and nothing else is said. */
async function done(page: Page, key: string) {
  await expect(part(page, key, 'saved')).toBeVisible()
  await expect(part(page, key, 'note')).toHaveCount(0)
  await expect(page.getByTestId('turn-banner')).toHaveCount(0)
}
/** The save reaches the API and its answer doesn't come back. */
const loseAnswer = (page: Page) =>
  page.route(SAVES, async (route) => {
    await route.fetch()
    await route.abort('connectionreset')
  })

test.describe('desktop (1440 × 900, brewer1)', () => {
  test.use({ storageState: authFile('brewer1'), viewport: { width: 1440, height: 900 } })

  test('gap 12: a time typed back, and the other day pressed back, while the first save is out: the last one is stored', async ({ page }) => {
    const s = await setup('D73 Last time')
    await record(s.id, { key: 'lauter_end', at: '22:30', day: s.days[0] })
    await open(page, s.id)
    let answer = await saveRoute(page, SAVES)
    await enter(page, 'lauter_end', '22:40')
    await expect(part(page, 'lauter_end', 'saving')).toBeVisible()
    await enter(page, 'lauter_end', '22:30')
    answer('pass')
    await done(page, 'lauter_end')
    await expect(field(page, 'lauter_end')).toHaveValue('22:30')
    expect(await reading(s.id, 'lauter_end')).toMatchObject({ time: '22:30', date: s.days[0] })
    expect(await logged(s.id, 'lauter_end')).toBe(3)

    await page.unroute(SAVES)
    answer = await saveRoute(page, SAVES)
    await part(page, 'lauter_end', 'day-1').click()
    await expect(part(page, 'lauter_end', 'saving')).toBeVisible()
    await part(page, 'lauter_end', 'day-0').click()
    await pressed(page, 'lauter_end', 0)
    answer('pass')
    await done(page, 'lauter_end')
    await pressed(page, 'lauter_end', 0)
    expect(await reading(s.id, 'lauter_end')).toMatchObject({ time: '22:30', date: s.days[0] })
    expect(await logged(s.id, 'lauter_end')).toBe(5)
  })

  test('gap 13: a second and a third change, a clear, and On schedule during a save go out after it, in no one else’s name', async ({ page }) => {
    const s = await setup('D73 Then')
    await record(s.id, { key: 'lauter_start', at: '10:00', day: s.days[0] })
    await open(page, s.id)
    let answer = await saveRoute(page, SAVES)
    // Typed, then its day, then another time: two writes, the first and the last.
    await enter(page, 'whirlpool', '00:55')
    await part(page, 'whirlpool', 'day-1').click()
    await enter(page, 'whirlpool', '01:05')
    await pressed(page, 'whirlpool', 1)
    answer('pass')
    await done(page, 'whirlpool')
    await expect(field(page, 'whirlpool')).toHaveValue('01:05')
    expect(await reading(s.id, 'whirlpool')).toMatchObject({ time: '01:05', date: s.days[1] })
    expect(await logged(s.id, 'whirlpool')).toBe(2)

    await page.unroute(SAVES)
    answer = await saveRoute(page, SAVES)
    await enter(page, 'whirlpool', '01:10')
    await enter(page, 'whirlpool', '')
    answer('pass')
    await expect(part(page, 'whirlpool', 'by')).toHaveCount(0)
    await done(page, 'whirlpool')
    expect(await reading(s.id, 'whirlpool')).toBeUndefined()

    // On schedule pressed twice after a typed time: once, and marked.
    await page.unroute(SAVES)
    answer = await saveRoute(page, SAVES)
    await enter(page, 'lauter_end', '11:00')
    await part(page, 'lauter_end', 'on-schedule').click()
    await part(page, 'lauter_end', 'on-schedule').click()
    answer('pass')
    await expect(part(page, 'lauter_end', 'by')).toContainText('on schedule')
    await done(page, 'lauter_end')
    expect((await reading(s.id, 'lauter_end')).on_schedule).toBe(true)
    expect(await logged(s.id, 'lauter_end')).toBe(2)
  })

  test('gaps 12 and 13: a temperature, a pH, and a gravity; the same value twice is saved once', async ({ page }) => {
    const s = await setup('D73 Values')
    await record(s.id, { key: 'strike_temp', value: '165' })
    await record(s.id, { key: 'og', value: '1.059' })
    await open(page, s.id)
    const answer = await saveRoute(page, SAVES)
    await enter(page, 'strike_temp', '166')
    await enter(page, 'strike_temp', '165')
    await enter(page, 'first_ph', '5.4')
    await enter(page, 'first_ph', '5.5')
    const unit = (await part(page, 'og', 'unit').textContent()) === 'SG' ? 'SG' : 'P'
    await enter(page, 'og', unit === 'SG' ? '1.061' : '15')
    await enter(page, 'og', unit === 'SG' ? '1.062' : '15.2')
    answer('pass')
    for (const key of ['strike_temp', 'first_ph', 'og']) await done(page, key)
    expect(Number((await reading(s.id, 'strike_temp')).value)).toBe(165)
    expect(Number((await reading(s.id, 'first_ph')).value)).toBe(5.5)
    expect(Number((await reading(s.id, 'og')).value)).toBeCloseTo(unit === 'SG' ? 1.062 : 1.0621, 3)
    expect(await logged(s.id, 'strike_temp')).toBe(3)
    expect(await logged(s.id, 'first_ph')).toBe(2)
    expect(await logged(s.id, 'og')).toBe(3)

    // Typed twice while it saves: one line.
    await page.unroute(SAVES)
    const again = await saveRoute(page, SAVES)
    await enter(page, 'strike_temp', '170')
    await enter(page, 'strike_temp', '170')
    again('pass')
    await done(page, 'strike_temp')
    expect(await logged(s.id, 'strike_temp')).toBe(4)
  })

  test('what is being typed when a save is answered stays, and saves on top of it', async ({ page }) => {
    const s = await setup('D73 Typing')
    await open(page, s.id)
    const answer = await saveRoute(page, SAVES)
    await enter(page, 'strike_temp', '166')
    await expect(part(page, 'strike_temp', 'saving')).toBeVisible()
    await field(page, 'strike_temp').fill('16')
    answer('pass')
    await expect(part(page, 'strike_temp', 'by')).toBeVisible()
    await expect(field(page, 'strike_temp')).toHaveValue('16')
    await expect(field(page, 'strike_temp')).toBeFocused()
    await field(page, 'strike_temp').pressSequentially('8')
    await field(page, 'strike_temp').press('Tab')
    await expect.poll(async () => Number((await reading(s.id, 'strike_temp')).value)).toBe(168)
    await done(page, 'strike_temp')
  })

  test('a first save lost: "Not saved", and Retry or another entry saves the newest, once; leaving asks first', async ({ page }) => {
    const s = await setup('D73 Lost')
    await record(s.id, { key: 'strike_temp', value: '165' })
    await open(page, s.id)
    // Never arrived.
    const answer = await saveRoute(page, SAVES)
    await enter(page, 'lauter_end', '22:40')
    await enter(page, 'lauter_end', '22:45')
    answer('cut')
    await expect(part(page, 'lauter_end', 'not-saved')).toHaveText('Not saved')
    await expect(field(page, 'lauter_end')).toHaveValue('22:45')
    await page.getByTestId('turn-back').click()
    await expect(page.getByTestId('unsaved-warning')).toBeVisible()
    await page.getByTestId('unsaved-warning').getByRole('button', { name: 'Stay' }).click()
    await expect(page.getByTestId('unsaved-warning')).toHaveCount(0)
    answer('pass')
    await part(page, 'lauter_end', 'retry').click()
    await done(page, 'lauter_end')
    expect(await reading(s.id, 'lauter_end')).toMatchObject({ time: '22:45' })
    expect(await logged(s.id, 'lauter_end')).toBe(1)

    // Arrived, and only its answer was lost: no one else changed it.
    await page.unroute(SAVES)
    await loseAnswer(page)
    await enter(page, 'strike_temp', '166')
    await expect(part(page, 'strike_temp', 'not-saved')).toHaveText('Not saved')
    await page.unroute(SAVES)
    await enter(page, 'strike_temp', '165')
    await done(page, 'strike_temp')
    await expect(field(page, 'strike_temp')).toHaveValue('165')
    expect(Number((await reading(s.id, 'strike_temp')).value)).toBe(165)
    expect(await logged(s.id, 'strike_temp')).toBe(3)
  })

  test('someone else’s change in between refuses the newest entry, with what was typed', async ({ page }) => {
    const s = await setup('D73 Between')
    const ben = await nameOf(await apiAs('brewer2'))
    await record(s.id, { key: 'strike_temp', value: '165' })
    await open(page, s.id)
    const answer = await saveRoute(page, SAVES)
    await enter(page, 'strike_temp', '166')
    await enter(page, 'strike_temp', '167')
    await record(s.id, { key: 'strike_temp', value: '150' }, 'brewer2')
    answer('pass')
    await expect(part(page, 'strike_temp', 'note')).toHaveText(new RegExp(`^${ben} changed this reading at .* You entered 167 °F\\.$`))
    await expect(field(page, 'strike_temp')).toHaveValue('150')
    expect(Number((await reading(s.id, 'strike_temp')).value)).toBe(150)
  })

  test('a first save refused for its own reason: the message shows, and the newer entry is saved', async ({ page }) => {
    const s = await setup('D73 Refused')
    await open(page, s.id)
    const answer = await saveRoute(page, SAVES)
    await enter(page, 'first_ph', '55')
    await enter(page, 'first_ph', '5.5')
    answer('pass')
    await expect(part(page, 'first_ph', 'saved')).toBeVisible()
    await expect(page.getByTestId('turn-banner')).toBeVisible()
    expect(Number((await reading(s.id, 'first_ph')).value)).toBe(5.5)
    expect(await logged(s.id, 'first_ph')).toBe(1)
  })

  test('gap 6: the Batches list opened again shows the listed ABV someone else changed', async ({ page }) => {
    const b = await batches.brewed('D73 List again', 0.5)
    const openList = async () => {
      await page.getByRole('link', { name: 'Batches', exact: true }).click()
      await page.getByPlaceholder('Search...').fill(b.brand.name)
    }
    const row = page.getByRole('row').filter({ hasText: b.brand.name })
    const cell = row.locator('[data-field="list_listed_abv"]')
    await page.goto('/batches')
    await page.getByPlaceholder('Search...').fill(b.brand.name)
    await expect(cell).toHaveText(`${plus(b.actual, -0.3).toFixed(1)} %`)
    await putAbv(b.id, 'listed_abv', { abv: '9.0', actual: b.actual, lock_version: (await abvOf(b.id)).lock_version }, await apiAs('breweryMgr'))
    await row.click()
    await expect(page.getByTestId('batch-summary-listed-abv')).toContainText('9.0 %')
    await openList()
    await expect(cell).toHaveText('9.0 %', { timeout: 5_000 })
  })

  test('gap 14: a turn opened again shows what is stored at once, and keeps what is typed meanwhile', async ({ page }) => {
    const s = await setup('D73 Again')
    await record(s.id, { key: 'whirlpool', at: '01:25', day: s.days[0] })
    await page.goto(`/batches/${s.id}`)
    await page.getByTestId('batch-page-turn-brew-1').click()
    await openTurnStages(page)
    await expect(field(page, 'whirlpool')).toHaveValue('01:25')
    await page.getByTestId('turn-back').click()
    await expect(page.getByTestId('batch-page-turn-brew-1')).toBeVisible()
    await record(s.id, { key: 'whirlpool', at: '01:31', day: s.days[0] }, 'brewer2')
    let release = () => {}
    const held = new Promise<void>((r) => (release = r))
    await page.route(`**${base(s.id)}*`, async (route) => {
      await held
      await route.fallback()
    })
    await page.getByTestId('batch-page-turn-brew-1').click()
    await field(page, 'strike_temp').fill('16')
    release()
    // Well before the screen's own 12 s refresh.
    await expect(field(page, 'whirlpool')).toHaveValue('01:31', { timeout: 5_000 })
    await expect(field(page, 'strike_temp')).toHaveValue('16')
    await field(page, 'strike_temp').press('End')
    await field(page, 'strike_temp').pressSequentially('5')
    await field(page, 'strike_temp').press('Enter')
    await done(page, 'strike_temp')
    expect(Number((await reading(s.id, 'strike_temp')).value)).toBe(165)
  })

  test('gap 16: at the bottom edge and under the header, the reason is brought into view; in view already, nothing moves', async ({ page }) => {
    const s = await setup('D73 Edge')
    await open(page, s.id)
    await edges(page, s.id)
  })
})

/** Someone else's change under an open row at each edge of the window: its reason is in view, clear of the header. */
async function edges(page: Page, id: number) {
  // The page keeps what it shows until its own save, as if the change came between two refreshes.
  let hold = true
  await page.route(`**${base(id)}*`, (route) => (hold && route.request().method() === 'GET' ? route.abort() : route.fallback()))
  await page.route(SAVES, (route) => {
    hold = false
    return route.fallback()
  })
  const conflict = async (key: string, value: string, at: 'bottom' | 'top' | 'middle') => {
    hold = true
    await record(id, { key, value }, 'brewer2')
    await field(page, key).fill(`${value}.5`)
    await part(page, key, 'row').evaluate((e, where) => {
      const r = e.getBoundingClientRect()
      const header = document.querySelector('[data-testid="turn-header"]')!.getBoundingClientRect().height
      window.scrollBy(0, where === 'bottom' ? r.bottom - window.innerHeight : where === 'top' ? r.bottom - header - 4 : r.top - window.innerHeight / 2)
    }, at)
    const before = (await field(page, key).boundingBox())!.y
    await field(page, key).press('Enter')
    const note = part(page, key, 'note')
    await expect(note).toContainText('changed this reading')
    await expect(field(page, key)).toHaveValue(value)
    await expect
      .poll(() =>
        note.evaluate((e) => {
          const r = e.getBoundingClientRect()
          const top = document.querySelector('[data-testid="turn-header"]')!.getBoundingClientRect().bottom
          return r.height > 0 && r.top >= top && r.bottom <= window.innerHeight
        }),
      )
      .toBe(true)
    return Math.abs((await field(page, key).boundingBox())!.y - before)
  }
  await conflict('strike_temp', '160', 'bottom')
  await page.screenshot({ path: test.info().outputPath('edge-bottom.png') })
  await conflict('preboil_volume', '8', 'bottom')
  await conflict('preboil_volume', '7', 'top')
  // A row in the middle stays about where it is: the reason's own lines are all that can move it.
  expect(await conflict('preboil_volume', '6', 'middle')).toBeLessThan(60)
}

test.describe('tablet (800 × 1154, breweryDevice)', () => {
  test.use({ storageState: authFile('breweryDevice'), viewport: { width: 800, height: 1154 } })
  let ana: Coded | null = null
  test.beforeAll(async () => {
    ana = await staffWithCode('D73 Last Ana')
  })
  test.afterAll(async () => retireCoded([ana]))

  const giveCode = async (page: Page) => {
    await page.getByTestId('turn-staff-code').fill(ana!.code)
    await page.getByTestId('turn-code-submit').click()
    await expect(page.getByTestId('turn-code-dialog')).toHaveCount(0)
  }

  test('gaps 12 and 13: with a staff code, the last of several quick entries is stored', async ({ page }) => {
    const s = await setup('D73 Last tablet')
    await open(page, s.id)
    await enter(page, 'flame_out', '22:30')
    await giveCode(page)
    await done(page, 'flame_out')
    const answer = await saveRoute(page, SAVES)
    await enter(page, 'flame_out', '22:40')
    await part(page, 'flame_out', 'day-1').click()
    await enter(page, 'flame_out', '22:30')
    await part(page, 'flame_out', 'day-0').click()
    answer('pass')
    await done(page, 'flame_out')
    expect(await reading(s.id, 'flame_out')).toMatchObject({ time: '22:30', date: s.days[0] })
    expect(await logged(s.id, 'flame_out')).toBe(3)
  })

  test('gap 17: a cancelled staff code: "Not saved" with Retry for a time, a temperature, and notes; Now just leaves the row', async ({ page }) => {
    const s = await setup('D73 Cancel')
    await page.goto(`/batches/${s.id}`)
    await page.getByTestId('batch-page-turn-brew-1').click()
    await openTurnStages(page)
    const cancel = async () => {
      await page.getByTestId('turn-code-cancel').click()
      await expect(page.getByTestId('turn-code-dialog')).toHaveCount(0)
    }
    await enter(page, 'flame_out', '22:30')
    await cancel()
    await expect(part(page, 'flame_out', 'not-saved')).toHaveText('Not saved')
    await expect(field(page, 'flame_out')).toHaveValue('22:30')
    await page.screenshot({ path: test.info().outputPath('cancelled.png') })
    // Leaving the field doesn't ask again; leaving the page does.
    await field(page, 'flame_out').blur()
    await expect(page.getByTestId('turn-code-dialog')).toHaveCount(0)
    await page.getByTestId('turn-back').click()
    await expect(page.getByTestId('unsaved-warning')).toBeVisible()
    await page.getByTestId('unsaved-warning').getByRole('button', { name: 'Stay' }).click()
    await expect(page.getByTestId('unsaved-warning')).toHaveCount(0)

    // Put back to what's stored (nothing): nothing is unsaved.
    await enter(page, 'flame_out', '')
    await expect(part(page, 'flame_out', 'not-saved')).toHaveCount(0)
    await expect(page.getByTestId('turn-code-dialog')).toHaveCount(0)

    await enter(page, 'strike_temp', '165')
    await cancel()
    await expect(part(page, 'strike_temp', 'not-saved')).toHaveText('Not saved')
    await part(page, 'lauter_end', 'row').scrollIntoViewIfNeeded()
    await page.getByTestId('turn-notes-text').fill('Stuck mash')
    await page.getByTestId('turn-notes-text').blur()
    await cancel()
    await expect(page.getByTestId('turn-section-notes').getByTestId('line-not-saved')).toHaveText('Not saved')
    await expect(page.getByTestId('turn-notes-text')).toHaveValue('Stuck mash')

    // Retry asks for the code again.
    await part(page, 'strike_temp', 'retry').click()
    await giveCode(page)
    await done(page, 'strike_temp')
    await page.getByTestId('turn-section-notes').getByTestId('line-retry').click()
    await expect(page.getByTestId('turn-section-notes').getByTestId('line-saved')).toBeVisible()
    const now = await screenOf(s.id)
    expect(Number(now.readings.strike_temp.value)).toBe(165)
    expect(now.notes).toBe('Stuck mash')
    expect(now.readings.flame_out).toBeUndefined()
  })

  test('gap 17: On schedule cancelled leaves the row as it was', async ({ page }) => {
    const s = await setup('D73 Cancel press')
    await record(s.id, { key: 'lauter_start', at: '10:00', day: s.days[0] })
    await open(page, s.id)
    await part(page, 'lauter_end', 'on-schedule').click()
    await page.getByTestId('turn-code-cancel').click()
    await expect(page.getByTestId('turn-code-dialog')).toHaveCount(0)
    await expect(field(page, 'lauter_end')).toHaveValue('')
    await expect(part(page, 'lauter_end', 'not-saved')).toHaveCount(0)
    await expect(part(page, 'lauter_end', 'saving')).toHaveCount(0)
    expect(await reading(s.id, 'lauter_end')).toBeUndefined()
  })
})

test.describe('phone (360 × 780, brewer1)', () => {
  test.use({ storageState: authFile('brewer1'), viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true })

  test('gap 16: the reason is brought into view at 360 px', async ({ page }) => {
    const s = await setup('D73 Edge phone')
    await open(page, s.id)
    await edges(page, s.id)
  })
})
