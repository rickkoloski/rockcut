import { test, expect, type Page } from '@playwright/test'
import { authFile } from '../../config/test-env'
import { apiAs } from './helpers'
import { AbvBatches, fermUrl, md, nameOf, ok } from './abv'
import { enterCode, doneActing, retireCoded, staffWithCode, type Coded } from './device'
import { needOf } from './need'
import { addDays, batchOf, schedule, stepOf, templateId, today, type SBatch } from './schedule'
import { expectNoSidewaysScroll, makeD65Ingredient, makeD65Lot, makeD65Product, makeHopLot, makeHopProduct } from '../ingredients/helpers'
import { contrastOf } from '../ui/contrast'

// D73 Stop 5 (spec §6, §11 "Split parts"): Remove from this batch on a
// split's part and on an unsplit batch, and its Undo.
//   * desktop (1440 × 900, brewer1): part 1's hop comes off part 1 only (its
//     lines, its need by API and on its batch page; part 2's stay); the last
//     open line checks the step off and Undo opens it; an unsplit batch; two
//     people; a lost answer's Retry; dark mode;
//   * tablet (800 × 1154, breweryDevice with a staff code): 48 px;
//   * phone (360 × 780, brewer2): nothing wider than the screen.
// Worker-safe (D71): each test's own [TEST-TEMP] products, lots, brand,
// recipe, batch, tanks, and staff; clean-up by exact id.

const P = '/api/production'
const ALE = '[SEED] Standard ale'
const batches = new AbvBatches()
const people: Coded[] = []

interface Line {
  key: string
  kind: string
  amount: string
  step_id: number | null
  check: { id: number; lock_version: number } | null
}
interface Screen {
  lines: Line[]
  removed_lines: { key: string; amount: string }[]
}

const screenOf = async (id: number) => (await ok(await (await apiAs('brewer1')).get(`${P}/batches/${id}/fermentation`))).data as Screen

test.beforeEach(() => test.slow())
test.afterEach(async () => {
  // The checks first: a checked line holds its batch. It reads everything again, so it can run twice.
  const undo = async () => {
    const api = await apiAs('brewer1')
    const all = (await schedule()).batches
    for (const b of all.filter((x) => batches.made.batches.includes(x.id) || batches.made.batches.includes(x.split_parent_id ?? -1))) {
      const res = await api.get(`${P}/batches/${b.id}/fermentation`)
      if (res.status() !== 200) continue
      for (const l of ((await res.json()).data as Screen).lines ?? []) if (l.check) await ok(await api.delete(`${P}/fermentation_checks/${l.check.id}`, { data: { lock_version: l.check.lock_version } }))
    }
  }
  try {
    await undo().catch(undo)
  } finally {
    await batches.cleanup()
    await retireCoded(people.splice(0))
  }
})

/** Two turns brewed today with two dry hops on day 7 (4 lb and 2 lb in all): the seed ale's PDH is their step. */
async function brewed(label: string) {
  const hopA = await makeHopProduct(`${label} A`)
  await makeHopLot(hopA, '30', 30, '12')
  const hopB = await makeHopProduct(`${label} B`)
  await makeHopLot(hopB, '30', 30, '9')
  const dextrose = await makeD65Product((await makeD65Ingredient(`${label} dextrose`, 'sugars')).id, 'Dry', 'lb')
  await makeD65Lot(dextrose, '50')
  const brand = await batches.recipes.brand(label)
  const r = await batches.recipes.recipe(brand.id, `${label} recipe`, [
    { section: 'hop_dry', ingredient_id: hopA.ingredient_id!, form: 'T90 Pellet', amount: 2, day: 7 },
    { section: 'hop_dry', ingredient_id: hopB.ingredient_id!, form: 'T90 Pellet', amount: 1, day: 7 },
    { section: 'sugar', product_id: dextrose.id, amount: 5, use: 'fermenter', day: 3 },
  ])
  const tank = await batches.made.tank(`${label.slice(0, 6)} 1`)
  const res = await ok(
    await (await apiAs('brewer1')).post(`${P}/batches`, {
      data: { brand_id: brand.id, template_id: await templateId(ALE), brew_on: today(), volume_bbl: 14, tank_ids: [tank.id], recipe_version_id: r.v10, turns: 2 },
    }),
    201,
  )
  const planned = (res.data as { batches: SBatch[] }).batches[0]
  batches.made.batches.push(planned.id)
  await batches.made.checkOff(stepOf(planned, 'Brew day'), `75${Math.floor(Math.random() * 1e6)}`)
  const hops = (await screenOf(planned.id)).lines.filter((l) => l.kind === 'dry_hop')
  const a = hops.find((l) => l.amount === '4')!
  return { id: planned.id, a, b: hops.find((l) => l !== a)! }
}

/** The same batch split in half tomorrow: each part has 2 lb of A and 1 lb of B. */
async function halves(label: string) {
  const s = await brewed(label)
  const tank = await batches.made.tank(`${label.slice(0, 6)} 2`)
  await ok(await (await apiAs('brewer1')).post(`${P}/batches/${s.id}/split`, { data: { due_on: addDays(today(), 1), parts: [{ stays: true, volume_bbl: 7 }, { tank_id: tank.id, volume_bbl: 7 }] } }), 201)
  const [one, two] = (await schedule()).batches.filter((b) => b.split_parent_id === s.id).sort((x, y) => x.part_number! - y.part_number!)
  return { ...s, one: one.id, two: two.id }
}

const stage = (page: Page) => page.getByTestId('ferm-stage-day-7')
const row = (page: Page, l: Line) => page.getByTestId(`ferm-line-${l.key}`)
const gone = (page: Page, l: Line, part?: 'line' | 'what' | 'who' | 'undo') => page.getByTestId(`ferm-removed-${l.key}${part ? `-${part}` : ''}`)
const title = (page: Page) => page.getByTestId('ferm-group-7-dry_hop-count')

async function open(page: Page, id: number) {
  await page.goto(fermUrl(id))
  await expect(page.getByTestId('ferm-header')).toBeVisible()
  if ((await stage(page).getAttribute('data-open')) !== 'true') await page.getByTestId('ferm-stage-day-7-toggle').click()
  await expect(stage(page)).toHaveAttribute('data-open', 'true')
}

/** ⋮ → Remove from this `what` → Remove. */
async function remove(page: Page, l: Line, what: 'part' | 'batch') {
  await page.getByTestId(`ferm-line-${l.key}-menu`).click()
  const item = page.getByTestId(`ferm-line-remove-${l.key}`)
  await expect(item).toHaveText(`Remove from this ${what}`)
  await item.click()
  const confirm = page.getByTestId('ferm-remove-confirm')
  await expect(confirm).toContainText(what === 'part' ? "It comes off this part only. The other parts and the recipe don't change." : "It comes off this batch's own recipe")
  await confirm.getByRole('button', { name: 'Remove', exact: true }).click()
}

/** The batch's counted need of `l`, in lb (0: none). Its amount tells A (2 of a half) from B (1). */
const needOfDay7 = async (id: number) =>
  (await needOf(id)).entries
    .filter((e) => e.section === 'hop_dry' && e.counted && !e.on_parent)
    .map((e) => Number(e.amount))
    .sort()

const shot = (page: Page, name: string) => page.screenshot({ path: test.info().outputPath(`${name}.png`), fullPage: true, animations: 'disabled' })
const checkByApi = async (id: number, l: Line) => ok(await (await apiAs('brewer1')).post(`${P}/batches/${id}/fermentation/checks`, { data: { lines: [{ key: l.key }], client_id: `d73-5-${Date.now()}` } }))

test.describe('desktop (1440 × 900, brewer1)', () => {
  test.use({ storageState: authFile('brewer1'), viewport: { width: 1440, height: 900 } })

  test('part 1: the hop comes off part 1 only, struck through with Undo; part 1’s need drops and part 2’s stays; Undo brings it back', async ({ page }) => {
    const s = await halves('D73 Part')
    const me = await nameOf(await apiAs('brewer1'))
    expect([await needOfDay7(s.one), await needOfDay7(s.two)]).toEqual([[1, 2], [1, 2]])
    await open(page, s.one)
    await expect(title(page)).toHaveText('2 hops · 3 lb')
    await remove(page, s.a, 'part')
    await expect(gone(page, s.a, 'what')).toHaveText('Removed from this part ·')
    await expect(gone(page, s.a, 'line')).toHaveText(/ · 2 lb$/)
    await expect(gone(page, s.a, 'line')).toHaveCSS('text-decoration-line', 'line-through')
    for (const part of ['what', 'undo', 'who'] as const) await expect(gone(page, s.a, part)).toHaveCSS('text-decoration-line', 'none')
    await expect(gone(page, s.a, 'who')).toHaveText(new RegExp(`^${me} · ${md()} \\d\\d:\\d\\d$`))
    await expect(row(page, s.a)).toHaveCount(0)
    await expect(title(page)).toHaveText('1 hop · 1 lb')
    await expect(page.getByTestId('ferm-group-7-dry_hop-check')).toHaveText('Check 1 · 1 lb')
    // After the open lines.
    const [g, r] = [(await page.getByTestId('ferm-group-7-dry_hop').boundingBox())!, (await gone(page, s.a).boundingBox())!]
    expect(r.y).toBeGreaterThanOrEqual(g.y + g.height)
    for (const part of ['line', 'what', 'who', 'undo'] as const) expect(await contrastOf(gone(page, s.a, part)), part).toBeGreaterThanOrEqual(4.5)
    await shot(page, 'removed-desktop')

    expect([await needOfDay7(s.one), await needOfDay7(s.two)]).toEqual([[1], [1, 2]])
    // Part 1's batch page counts one hop; part 2's screen is whole.
    await page.goto(`/batches/${s.one}`)
    await page.getByTestId('batch-page-need-toggle').click()
    await expect(page.getByTestId('batch-page-need-line').filter({ hasText: 'T90' })).toHaveCount(1)
    await expect(page.getByTestId('batch-page-need-line').filter({ hasText: 'T90' })).toContainText('1 lb')
    await open(page, s.two)
    await expect(title(page)).toHaveText('2 hops · 3 lb')
    await expect(page.getByTestId('ferm-removed')).toHaveCount(0)

    await open(page, s.one)
    await gone(page, s.a, 'undo').click()
    await expect(row(page, s.a)).toBeVisible()
    await expect(page.getByTestId('ferm-removed')).toHaveCount(0)
    await expect(title(page)).toHaveText('2 hops · 3 lb')
    expect(await needOfDay7(s.one)).toEqual([1, 2])
    // Both are in the Log.
    await page.getByTestId('ferm-stage-log-toggle').click()
    await expect(page.getByTestId('ferm-stage-log')).toContainText(/Removed .* 2 lb from this part \(day 7\)/)
    await expect(page.getByTestId('ferm-stage-log')).toContainText(/Put back .* 2 lb \(day 7\)/)
  })

  test('the last open line: PDH checks itself off, and Undo opens it again', async ({ page }) => {
    const s = await halves('D73 Last')
    const pdh = async () => (await batchOf(s.one)).steps.find((x) => x.id === s1.step_id)!.done_on
    const s1 = (await screenOf(s.one)).lines.find((l) => l.key === s.a.key)!
    await checkByApi(s.one, s.b)
    await open(page, s.one)
    expect(await pdh()).toBeNull()
    await remove(page, s.a, 'part')
    await expect(page.getByTestId('ferm-banner')).toContainText('from this part. Its step checked itself off.')
    // The check-off moved PDH to today, so its stage is another day now.
    await expect(gone(page, s.a)).toBeVisible()
    expect(await pdh()).not.toBeNull()
    await gone(page, s.a, 'undo').click()
    await expect(page.getByTestId('ferm-banner')).toContainText('Its step is open again.')
    await expect(row(page, s.a)).toBeVisible()
    expect(await pdh()).toBeNull()
  })

  test('an unsplit batch: "this batch", and Undo', async ({ page }) => {
    const s = await brewed('D73 Whole')
    await open(page, s.id)
    await remove(page, s.a, 'batch')
    await expect(gone(page, s.a, 'what')).toHaveText('Removed from this batch ·')
    await expect(gone(page, s.a, 'line')).toHaveText(/ · 4 lb$/)
    expect(await needOfDay7(s.id)).toEqual([2])
    await gone(page, s.a, 'undo').click()
    await expect(row(page, s.a)).toContainText('4 lb')
    expect(await needOfDay7(s.id)).toEqual([2, 4])
  })

  test('two people: a removal and its Undo show on the other screen; checking a line just removed is refused with who', async ({ page }) => {
    const s = await halves('D73 Two')
    const other = await apiAs('brewer2')
    const name = await nameOf(other)
    const line = `${P}/batches/${s.one}/fermentation/lines/${encodeURIComponent(s.a.key)}`
    await open(page, s.one)
    await expect(row(page, s.a)).toBeVisible()
    await ok(await other.delete(line))
    // Before the live refresh: this page still has both ticked.
    await page.getByTestId('ferm-group-7-dry_hop-check').click()
    await expect(stage(page).getByText(new RegExp(`${name} removed .* from this part\\.`)).or(gone(page, s.a))).toBeVisible()
    await expect(gone(page, s.a, 'who')).toContainText(name, { timeout: 20_000 })
    expect((await screenOf(s.one)).lines.every((l) => !l.check)).toBe(true)
    await ok(await other.post(`${line}/put_back`))
    await expect(row(page, s.a)).toBeVisible({ timeout: 20_000 })
    await expect(page.getByTestId('ferm-removed')).toHaveCount(0)
    // A second Undo changes nothing.
    expect(((await ok(await other.post(`${line}/put_back`))) as unknown as { repeat: boolean }).repeat).toBe(true)
  })

  test('a lost answer: Not saved, then Retry', async ({ page }) => {
    const s = await halves('D73 Lost')
    await open(page, s.one)
    await remove(page, s.a, 'part')
    await page.route('**/put_back', (route) => route.abort('connectionreset'), { times: 1 })
    await gone(page, s.a, 'undo').click()
    await expect(gone(page, s.a).getByTestId('line-not-saved')).toHaveText('Not saved')
    await gone(page, s.a).getByTestId('line-retry').click()
    await expect(row(page, s.a)).toBeVisible()
  })

  test('dark mode: the removed line, its words, and Undo read at 4.5:1', async ({ page }) => {
    await page.route('**/api/me', async (route) => {
      const res = await route.fetch()
      await route.fulfill({ response: res, json: { ...(await res.json()), color_mode: 'dark' } })
    })
    const s = await halves('D73 Dark')
    await open(page, s.one)
    await remove(page, s.a, 'part')
    for (const part of ['line', 'what', 'who', 'undo'] as const) expect(await contrastOf(gone(page, s.a, part)), part).toBeGreaterThanOrEqual(4.5)
    await shot(page, 'removed-dark')
    await page.unrouteAll({ behavior: 'ignoreErrors' })
  })
})

test.describe('tablet (800 × 1154, breweryDevice)', () => {
  test.use({ storageState: authFile('breweryDevice'), viewport: { width: 800, height: 1154 } })

  test('a staff code removes and puts back; Undo is 48 px', async ({ page }) => {
    const who = await staffWithCode('D73 Remove')
    people.push(who)
    const s = await halves('D73 Tablet')
    await open(page, s.one)
    await remove(page, s.a, 'part')
    await enterCode(page, who.code)
    await expect(gone(page, s.a, 'who')).toContainText(`${who.person.name} on `)
    const box = (await gone(page, s.a, 'undo').boundingBox())!
    expect(Math.min(box.height, box.width)).toBeGreaterThanOrEqual(48)
    await expectNoSidewaysScroll(page)
    await shot(page, 'removed-tablet')
    // Undo asks again once "Acting as" is over.
    await doneActing(page)
    await gone(page, s.a, 'undo').click()
    await enterCode(page, who.code)
    await expect(row(page, s.a)).toBeVisible()
  })
})

test.describe('phone (360 × 780, brewer2)', () => {
  test.use({ storageState: authFile('brewer2'), viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true })

  test('the removed line fits, and Undo puts it back', async ({ page }) => {
    const s = await halves('D73 Phone')
    await open(page, s.one)
    await remove(page, s.a, 'part')
    await expect(gone(page, s.a)).toBeVisible()
    await expectNoSidewaysScroll(page)
    expect(await page.getByTestId('ferm-removed').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    expect((await gone(page, s.a, 'undo').boundingBox())!.height).toBeGreaterThanOrEqual(44)
    await shot(page, 'removed-phone')
    await gone(page, s.a, 'undo').tap()
    await expect(row(page, s.a)).toBeVisible()
  })
})
