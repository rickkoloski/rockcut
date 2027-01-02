import { test, expect, type Page } from '@playwright/test'
import { authFile } from '../../config/test-env'
import { apiAs } from './helpers'
import { addDays, batchOf, snack, stepOf, templateId, today, undo, type SBatch, type SStep } from './schedule'
import { AbvBatches, ok } from './abv'
import { Setup } from './d56'
import { enterCode, retireCoded, staffWithCode, type Coded } from './device'
import { base, turnUrl } from './readings'
import { waitOutMidnight } from './turn'

// D73 Stop 7g (gap 20, spec §2 decision 3): Brew day checked off from the
// turn screen (after Finish, and the header's link) and from the batch page is
// done on its turn's brew date, not on the day someone presses it:
//   * brewed as planned and finished a day later: no late question, and
//     Brew day and every later step keep their dates;
//   * brewed on another day than planned: the early or late question, worked
//     out from the brew date;
//   * brewed today: as before ("as done today?");
//   * the brewhouse device with a staff code.
// Any hour: the turns are brewed yesterday, by date (the same-day test waits
// out midnight). Two turns and a two-day brew are in ExUnit.
// Worker-safe (D71): the test's own [TEST-TEMP] rows (abv.ts).

const P = '/api/production'
const ALE = '[SEED] Standard ale'
const batches = new AbvBatches()
const setup = new Setup()

test.beforeEach(() => test.slow())
test.afterEach(() => batches.cleanup())
test.afterAll(() => setup.cleanup())

/** "2027-01-01" → "Fri 1/1". */
const dayText = (d: string) => `${new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short' }).format(new Date(`${d}T12:00:00Z`))} ${Number(d.slice(5, 7))}/${Number(d.slice(8))}`

/** Each step's planned day, by id. */
const dates = (b: SBatch) => Object.fromEntries(b.steps.map((s) => [s.id, s.due_on]))

interface Brewed {
  id: number
  brand: string
  planned: string
  brewed: string
  before: Record<number, string>
}

/** One turn planned and brewed those days ago, started now; `finished` by API too. */
async function brew(label: string, plannedAgo: number, brewedAgo: number, finished = false, template = ALE): Promise<Brewed> {
  const now = today()
  const [planned, brewed] = [addDays(now, -plannedAgo), addDays(now, -brewedAgo)]
  const brand = await batches.recipes.brand(label)
  const r = await batches.recipes.recipe(brand.id, `${label} recipe`, [])
  const api = await apiAs('brewer1')
  const made = await ok(
    await api.post(`${P}/batches`, { data: { brand_id: brand.id, template_id: await templateId(template), brew_on: planned, volume_bbl: 7, tank_ids: [], recipe_version_id: r.v10, turns: 1 } }),
    201,
  )
  const id = (made.data as { batches: SBatch[] }).batches[0].id
  batches.made.batches.push(id)
  await ok(await api.post(`${base(id)}/start`, { data: { brew_date: brewed } }))
  if (finished) await ok(await api.post(`${base(id)}/finish`, { data: {} }))
  return { id, brand: brand.name, planned, brewed, before: dates(await batchOf(id)) }
}

const ask = (page: Page) => page.getByTestId('turn-check-off')
const headerLine = (page: Page) => page.getByTestId('turn-brew-day-unchecked')

async function finish(page: Page) {
  await page.getByTestId('turn-finish').click()
  await page.getByTestId('turn-finish-save').click()
}

/** Brew day is done on `on`, every step is `days` from where it was, and the batch is Fermenting. */
async function expectDone(b: Brewed, on: string, days = 0) {
  await expect.poll(async () => stepOf(await batchOf(b.id), 'Brew day').done_on).toBe(on)
  const now = await batchOf(b.id)
  expect(now.status).toBe('fermenting')
  expect(Object.keys(b.before).length).toBeGreaterThan(5)
  expect(dates(now)).toEqual(Object.fromEntries(Object.entries(b.before).map(([id, d]) => [id, addDays(d, days)])))
}

/** Who checked Brew day off. */
const doneBy = async (id: number) => (stepOf(await batchOf(id), 'Brew day') as SStep & { done_by: { id: number } | null }).done_by?.id

/** No early or late question came: the check-off's own message is up. */
async function expectNoQuestion(page: Page) {
  await expect(snack(page)).toHaveText('Brew day done.')
  await expect(page.getByTestId('move-prompt')).toHaveCount(0)
}

/** The Batches list's Ferm Start. */
async function expectListed(page: Page, b: Brewed, on: string) {
  await page.goto('/batches')
  await page.getByPlaceholder('Search...').fill(b.brand)
  await expect(page.locator(`[role="row"][data-id="${b.id}"]`).locator('[data-field="list_ferm_start"]')).toHaveText(on)
}

test.describe('desktop (1440 × 900, brewer1)', () => {
  test.use({ storageState: authFile('brewer1'), viewport: { width: 1440, height: 900 } })

  test('Finish → Check off now, the day after: done on the brew date, no question, nothing moves; Undo takes it back', async ({ page }) => {
    const b = await brew('D73 Night finish', 1, 1)
    await page.goto(turnUrl(b.id))
    await finish(page)
    await expect(ask(page)).toContainText(`Check off Brew day as done ${dayText(b.brewed)}?`)
    await expect(ask(page)).not.toContainText('today')
    await page.screenshot({ path: test.info().outputPath('ask-1440.png') })
    await ask(page).getByRole('button', { name: 'Check off now' }).click()
    await expectNoQuestion(page)
    await expectDone(b, b.brewed)
    await expect(headerLine(page)).toHaveCount(0)

    await undo(page)
    const back = await batchOf(b.id)
    expect(stepOf(back, 'Brew day').done_on).toBeNull()
    expect(back.status).toBe('brewing')
    expect(dates(back)).toEqual(b.before)
  })

  test("the header's Check off, the day after: the same, and the Batches list shows the brew date", async ({ page }) => {
    const b = await brew('D73 Night header', 1, 1)
    await page.goto(turnUrl(b.id))
    await finish(page)
    await ask(page).getByRole('button', { name: 'Not now' }).click()
    await page.getByTestId('turn-brew-day-check-off').click()
    await expectNoQuestion(page)
    await expectDone(b, b.brewed)
    await expect(headerLine(page)).toHaveCount(0)
    await expectListed(page, b, b.brewed)
    // The Fermentation screen's day 0.
    const ferm = (await ok(await (await apiAs('brewer1')).get(`${P}/batches/${b.id}/fermentation`))).data as { batch: { brewed_on: string } }
    expect(ferm.batch.brewed_on).toBe(b.brewed)
  })

  test("the batch page's Check off, the day after: the same", async ({ page }) => {
    const b = await brew('D73 Night page', 1, 1, true)
    await page.goto(`/batches/${b.id}`)
    await page.getByTestId('batch-brew-day-check-off').click()
    await expectNoQuestion(page)
    await expectDone(b, b.brewed)
    await expect(page.getByTestId('batch-brew-day-unchecked')).toHaveCount(0)
  })

  test('planned two days ago and brewed yesterday: 1 day late, and the later steps move that day', async ({ page }) => {
    const b = await brew('D73 Night late', 2, 1)
    await page.goto(turnUrl(b.id))
    await finish(page)
    await expect(ask(page)).toContainText(`as done ${dayText(b.brewed)}?`)
    await ask(page).getByRole('button', { name: 'Check off now' }).click()
    const move = page.getByTestId('move-prompt')
    await expect(move).toContainText('Brew day done 1 day late')
    await page.screenshot({ path: test.info().outputPath('late-1440.png') })
    await page.getByTestId('move-apply').click()
    await expect(move).toHaveCount(0)
    await expectDone(b, b.brewed, 1)
    await expectListed(page, b, b.brewed)
  })

  test('planned today and brewed yesterday, from the batch page: 1 day early', async ({ page }) => {
    const b = await brew('D73 Night early', 0, 1, true)
    await page.goto(`/batches/${b.id}`)
    await page.getByTestId('batch-brew-day-check-off').click()
    const move = page.getByTestId('move-prompt')
    await expect(move).toContainText('Brew day done 1 day early')
    await page.getByTestId('move-all').check()
    await page.getByTestId('move-apply').click()
    await expect(move).toHaveCount(0)
    await expectDone(b, b.brewed, -1)
  })

  test('refused (a step before brew day was done after the brew date): the turn screen and the batch page say why', async ({ page }) => {
    const prep = await setup.stepType('Prep grain')
    const t = await setup.copy(ALE, 'Night pre-brew ale')
    await setup.addStep(t.id, { step_type_id: prep.id, day_offset: -1, vessel_index: 0 })
    const b = await brew('D73 Night refused', 0, 1, true, t.name)
    const done = today()
    await ok(await (await apiAs('brewer1')).post(`${P}/steps/${stepOf(await batchOf(b.id), prep.name).id}/complete`, { data: { done_on: done } }))
    const why = new RegExp(`was done .* ${Number(done.slice(8))}; brew day can't be before it\\.`)
    await page.goto(turnUrl(b.id))
    await page.getByTestId('turn-brew-day-check-off').click()
    await expect(page.getByTestId('turn-banner')).toContainText(why)
    await page.goto(`/batches/${b.id}`)
    await page.getByTestId('batch-brew-day-check-off').click()
    await expect(page.getByTestId('batch-brew-day-error')).toContainText(why)
    expect(stepOf(await batchOf(b.id), 'Brew day').done_on).toBeNull()
  })

  test('planned and brewed today: as before', async ({ page }) => {
    await waitOutMidnight()
    const b = await brew('D73 Same day', 0, 0)
    await page.goto(turnUrl(b.id))
    await finish(page)
    await expect(ask(page)).toContainText('Check off Brew day as done today?')
    await ask(page).getByRole('button', { name: 'Check off now' }).click()
    await expectNoQuestion(page)
    await expectDone(b, b.brewed)
  })
})

test.describe('tablet (800 × 1154, breweryDevice)', () => {
  test.use({ storageState: authFile('breweryDevice'), viewport: { width: 800, height: 1154 } })
  let ana: Coded | null = null
  test.beforeAll(async () => {
    ana = await staffWithCode('D73 Night Ana')
  })
  test.afterAll(async () => retireCoded([ana]))

  /** The turn screen's own code dialog. */
  async function turnCode(page: Page) {
    await page.getByTestId('turn-staff-code').fill(ana!.code)
    await page.getByTestId('turn-code-submit').click()
    await expect(page.getByTestId('turn-code-dialog')).toHaveCount(0)
  }

  test('Finish → Check off now with a staff code, the day after: done on the brew date by that person', async ({ page }) => {
    const b = await brew('D73 Night tablet', 1, 1)
    await page.goto(turnUrl(b.id))
    await finish(page)
    await turnCode(page)
    await expect(ask(page)).toContainText(`as done ${dayText(b.brewed)}?`)
    await page.screenshot({ path: test.info().outputPath('ask-800.png') })
    await ask(page).getByRole('button', { name: 'Check off now' }).click()
    await turnCode(page)
    await expectNoQuestion(page)
    await expectDone(b, b.brewed)
    expect(await doneBy(b.id)).toBe(ana!.person.id)
  })

  test("the batch page's Check off with a staff code, the day after: the same", async ({ page }) => {
    const b = await brew('D73 Night tablet page', 1, 1, true)
    await page.goto(`/batches/${b.id}`)
    await page.getByTestId('batch-brew-day-check-off').click()
    await enterCode(page, ana!.code)
    await expectNoQuestion(page)
    await expectDone(b, b.brewed)
    expect(await doneBy(b.id)).toBe(ana!.person.id)
  })
})
