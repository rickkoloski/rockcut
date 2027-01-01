import { test, expect, type Page } from '@playwright/test'
import { authFile } from '../../config/test-env'
import { apiAs, tempTag } from './helpers'
import { addDays, batchOf, Made, openGantt, stepOf, today, templateId } from './schedule'
import { NeedRecipes } from './need'
import { Yeast } from './yeast'
import { retireCoded, staffWithCode, type Coded } from './device'
import { adoptParty, adoptProduct, cleanupIngredients, makeD65Ingredient, makeLot, makeProduct } from '../ingredients/helpers'
import { openTurnStages } from './turn'

// D72 Stop 4, spec §7 and §10 (decisions 22–24, 31, 32, 36; L9, L15, L16):
//   * the batch page's Yeast section → Planned source → a brink with a count:
//     the turn header's targets, the Post Boil line and the Brew Log say one
//     weight, and Pitch opens with that brink and weight;
//   * the brewhouse device changes it on the Post Boil line with a staff code
//     to a lab lot of pitchables ("2 pitchables"; LEAD: a bricks lot has no
//     pitch size in D64, so "3 bricks" can't be shown); Pitch opens on the lot;
//   * a brink with no count: Count needed; none: Selection needed;
//   * one person pitches No record, another links the source: the row says
//     pitched by the first, linked by the second (turn screen, batch page);
//   * the recipe editor's "Est. slurry lb" and its tooltip;
//   * Finish the day's last turn → Check off now → the step is checked and the
//     batch is Fermenting; another batch: Not now → "Brew day not checked off"
//     on the header and the batch page, checked off from the batch page;
//   * No brew record approved → Start turn 1 → the marks go, the Log keeps it;
//   * a brew-day salt removed from its ⋮ menu;
//   * tablet (800 × 1154) and phone (360 × 780): the Post Boil line and the
//     header's pitch line, no sideways scroll.
// Worker-safe (D71): every strain, lot, brink, brand, recipe and batch is the
// test's own [TEST-TEMP] one. Clean-up by exact id, as d66-yeast.

const P = '/api/production'
const ALE = '[SEED] Standard ale'
const recipes = new NeedRecipes()
const yeast = new Yeast({ lean: true })
const batches: number[] = []
const made = new Made()

interface Pitch {
  id: number
  turn: number | null
  source: string
  lock_version: number
  by: { name: string } | null
  linked_by?: { name: string } | null
}
interface Planned {
  state: string
  text: string
  key: string | null
  name: string | null
  detail: string
}
interface Screen {
  batch: { lock_version: number; label: string }
  turn: { status: string; lock_version: number }
  brew_day_step: { id: number; checked: boolean; day_finished: boolean } | null
  undo_start_refused?: string | null
  salts: { check: { id: number; lock_version: number } | null }[]
  yeast: { pitches: Pitch[]; planned: Planned; planned_source: Planned; pitched_text: string | null }
}

test.beforeEach(() => test.slow())
test.afterEach(async () => {
  const api = await apiAs('brewer1')
  const mgr = await apiAs('breweryMgr')
  for (const id of batches) {
    // A checked Brew day is un-checked first, then the starts are undone: since Stop 6f (gap 37) a
    // start can't be undone while its Brew day is checked off (but for a start that cleared a No
    // brew record approval, whose Undo start puts it back).
    const day = stepOf(await batchOf(id), 'Brew day')
    if (day?.done_on) {
      const un = await mgr.post(`${P}/steps/${day.id}/uncomplete`, { data: {} })
      expect(un.status(), await un.text()).toBe(200)
    }
    for (const n of [2, 1]) {
      const res = await api.get(`${P}/batches/${id}/turns/${n}`)
      if (res.status() !== 200) continue
      const screen = (await res.json()).data as Screen
      for (const p of screen.yeast.pitches.filter((x) => x.turn === n)) {
        const del = await mgr.delete(`${P}/turn_pitches/${p.id}`, { data: { lock_version: p.lock_version } })
        expect(del.status(), await del.text()).toBe(200)
      }
      for (const s of screen.salts.filter((x) => x.check)) {
        const del = await api.delete(`${P}/turn_checks/${s.check!.id}`, { data: { lock_version: s.check!.lock_version } })
        expect(del.status(), await del.text()).toBe(200)
      }
      if (screen.turn.status === 'not_started') continue
      const again = ((await (await api.get(`${P}/batches/${id}/turns/${n}`)).json()).data as Screen).turn
      const undo = await mgr.post(`${P}/batches/${id}/turns/${n}/undo_start`, { data: { lock_version: again.lock_version } })
      expect(undo.status(), await undo.text()).toBe(200)
    }
  }
  await yeast.cleanup()
  for (const id of batches.splice(0)) {
    const del = await api.delete(`${P}/batches/${id}`)
    expect(del.ok(), await del.text()).toBe(true)
  }
  await recipes.cleanup()
  await cleanupIngredients()
  await made.cleanup()
})

/** A [TEST-TEMP] strain of its own lab: Dry, or Liquid with a 7 bbl pitch size and, with `pitchables`, a lot of that many. */
async function strain(label: string, opts: { liquid?: boolean; pitchables?: number } = {}) {
  const owner = await apiAs('owner')
  const api = await apiAs('brewer1')
  const lab = await owner.post('/api/parties', { data: { name: tempTag(`${label} Labs`), roles: ['manufacturer', 'supplier'] } })
  expect(lab.status(), await lab.text()).toBe(201)
  const labId = ((await lab.json()).data as { id: number }).id
  adoptParty(labId)
  const ing = await makeD65Ingredient(`${label} Ale`, 'yeast')
  const form = opts.liquid ? 'Liquid' : 'Dry'
  const made = await api.post('/api/ingredient_products', {
    data: { ingredient_id: ing.id, manufacturer_party_id: labId, name: `TT-${label.slice(4, 9).toUpperCase()}`, form, unit: 'each', ...(opts.liquid ? { features: { pitch_bbl: '7' } } : {}) },
  })
  expect(made.status(), await made.text()).toBe(201)
  const product = (await made.json()).data as { id: number; name: string }
  adoptProduct(product.id)
  let lot: { id: number; lot_number: string } | null = null
  if (opts.pitchables) {
    const res = await api.post('/api/ingredient_lots', {
      data: { product_id: product.id, supplier_party_id: labId, pack_name: 'pitchable', pack_size: '1', lot_number: tempTag('Y'), received_date: today(), initial_kind: 'opening', initial_quantity: String(opts.pitchables) },
    })
    expect(res.status(), await res.text()).toBe(201)
    lot = (await res.json()).data as { id: number; lot_number: string }
  }
  return { product, lot }
}

/** A recipe with the strain (and its own grain), a batch on it today in `turns` turns. */
async function batchWith(label: string, productId: number, turns = 1, tankIds: number[] = []) {
  const grain = await makeProduct(`${label} malt`)
  await makeLot(grain, 12, 30)
  const brand = await recipes.brand(label)
  const r = await recipes.recipe(brand.id, `${label} recipe`, [
    { section: 'grist', product_id: grain.id, amount: 300 },
    { section: 'yeast', product_id: productId },
  ])
  const res = await (await apiAs('brewer1')).post(`${P}/batches`, {
    data: { brand_id: brand.id, template_id: await templateId(ALE), brew_on: today(), volume_bbl: 14, tank_ids: tankIds, recipe_version_id: r.v10, turns },
  })
  expect(res.status(), await res.text()).toBe(201)
  const id = ((await res.json()).data.batches[0] as { id: number }).id
  batches.push(id)
  return { id, recipe: r.name }
}

/** Yeast in a brink by hand (a starter of `productId`), and a count when given. */
async function fill(brinkId: number, productId: number, lb: string, count?: string) {
  const api = await apiAs('brewer1')
  const res = await api.post(`${P}/yeast/add`, { data: { brink_id: brinkId, occurred_on: addDays(today(), -3), lb, source_kind: 'starter', product_ids: [productId] } })
  expect(res.status(), await res.text()).toBe(200)
  if (count) {
    const c = await api.post('/api/yeast/counts', { data: { brink_id: brinkId, counted_on: addDays(today(), -1), viable_millions_per_ml: count, viability_pct: '95' } })
    expect(c.status(), await c.text()).toBe(201)
  }
}

async function screenOf(batchId: number, n = 1): Promise<Screen> {
  const res = await (await apiAs('brewer1')).get(`${P}/batches/${batchId}/turns/${n}`)
  expect(res.status(), await res.text()).toBe(200)
  return (await res.json()).data as Screen
}

async function start(batchId: number, n = 1) {
  const res = await (await apiAs('brewer1')).post(`${P}/batches/${batchId}/turns/${n}/start`, { data: {} })
  expect(res.status(), await res.text()).toBe(200)
}

/** Start and finish turn `n` as brewer1 (nothing checked: Finish anyway). */
async function brewed(batchId: number, n = 1) {
  await start(batchId, n)
  const res = await (await apiAs('brewer1')).post(`${P}/batches/${batchId}/turns/${n}/finish`, { data: {} })
  expect(res.status(), await res.text()).toBe(200)
}

/** Check the batch's Brew day off as done today; its step id. */
async function checkOff(batchId: number) {
  const step = (await screenOf(batchId)).brew_day_step!
  const res = await (await apiAs('brewer1')).post(`${P}/steps/${step.id}/complete`, { data: { done_on: today() } })
  expect(res.status(), await res.text()).toBe(200)
  return step.id
}

/** D72 Stop 6f gap 37: Undo start's refusal once Brew day is checked off. */
const refused = (n: number) => `Brew day is checked off, so turn ${n}'s start can't be undone. Mark Brew day not done on Brewery → Production first.`

/** Plan the source through the batch update (Edit Batch's route). */
async function plan(batchId: number, key: string) {
  const api = await apiAs('brewer1')
  const b = (await (await api.get(`/api/batches/${batchId}`)).json()).data as { lock_version: number }
  const res = await api.patch(`${P}/batches/${batchId}`, { data: { planned_pitch_source: key, lock_version: b.lock_version } })
  expect(res.status(), await res.text()).toBe(200)
}

async function openTargets(page: Page) {
  // The phone draws the table only while open (its header button is the toggle).
  await expect(page.getByTestId('turn-targets-toggle').first()).toBeVisible()
  if (!(await page.getByTestId('turn-targets-pitch').isVisible())) await page.getByTestId('turn-targets-toggle').first().click()
  await expect(page.getByTestId('turn-targets-pitch')).toBeVisible()
}

const noSideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
const shot = (page: Page, name: string) => page.screenshot({ path: test.info().outputPath(`${name}.png`), fullPage: false })

test.describe('desktop (brewer1)', () => {
  test.use({ storageState: authFile('brewer1'), viewport: { width: 1440, height: 1100 } })

  test('Planned source on the batch page: a counted brink gives one weight on the header, Post Boil, Pitch and the Brew Log', async ({ page }) => {
    const { product } = await strain('D72 Plan')
    const b = await yeast.brink('YB-plan')
    await fill(b.id, product.id, '60', '1410')
    const { id } = await batchWith('D72 Plan', product.id)

    await page.goto(`/batches/${id}`)
    await expect(page.getByTestId('batch-yeast-planned-source')).toHaveText('Planned source: none · Pick')
    await page.getByTestId('batch-yeast-planned-source-change').click()
    const dialog = page.getByTestId('planned-source-dialog')
    await expect(dialog.getByTestId(`planned-source-option-brink-${b.id}`)).toContainText('1,410 M/mL')
    await dialog.getByTestId(`planned-source-option-brink-${b.id}`).click()
    await dialog.getByRole('button', { name: 'Save' }).click()
    await expect(dialog).toHaveCount(0)
    await expect(page.getByTestId('batch-yeast-planned-source')).toHaveText(`Planned source: ${b.name} · Change`)

    await start(id)
    const s = await screenOf(id)
    expect(s.yeast.planned.state).toBe('weight')
    const w = s.yeast.planned.text
    expect(w).toMatch(/^\d+\.\d lb$/)
    await expect(page.getByTestId('batch-yeast-planned-detail')).toContainText(w.replace(/\.0 lb$/, ' lb').replace(/ lb$/, ''))

    await page.goto(`/batches/${id}/turns/1`)
    await openTurnStages(page)
    await openTargets(page)
    await expect(page.getByTestId('turn-targets-pitch')).toHaveText(`To pitch: ${w} from ${b.name}`)
    const section = page.getByTestId('turn-section-pitch')
    await expect(section.getByTestId('turn-pitch-planned-source')).toContainText(`Planned source: ${b.name}`)
    // Pitch opens with the planned brink chosen and its weight filled in.
    await expect(section.getByTestId(`turn-pitch-brink-${b.id}`).getByRole('radio')).toBeChecked()
    await expect(section.getByTestId('turn-pitch-amount')).toHaveValue(String(Number(w.replace(' lb', ''))))
    await shot(page, 'desktop-post-boil')

    // L16: the Brew Log says the same, on one page.
    await page.goto(`/batches/${id}/turns/1/brew-log`)
    const row = page.getByTestId('brew-log-steps').locator('tr', { hasText: /^Pitch / })
    await expect(row).toContainText(w)
    await expect(page.getByTestId('brew-log-sheet')).toHaveAttribute('data-fits', 'true')
  })

  test('the Gantt batch dialog: nothing moves when the planned source loads (Stop 5, lead decision 4)', async ({ page }) => {
    const { product } = await strain('D72 Still')
    const b = await yeast.brink('YB-still')
    await fill(b.id, product.id, '60', '1410')
    const tank = await made.tank('FV')
    const { id } = await batchWith('D72 Still', product.id, 1, [tank.id])
    await plan(id, `brink:${b.id}`)
    const fdh = stepOf(await batchOf(id), 'FDH')

    // The sources answer late, so the first read is taken while the field is loading.
    let release: () => void = () => {}
    const held = new Promise<void>((r) => (release = r))
    await page.route(`**${P}/batches/${id}/pitch_sources*`, async (route) => {
      await held
      await route.continue()
    })
    await openGantt(page)
    await page.getByTestId(`gantt-bar-${id}-0`).click()
    await expect(page.getByTestId('batch-dialog-planned-loading')).toBeVisible()
    const date = page.getByTestId(`batch-step-date-${fdh.id}`)
    const before = (await date.boundingBox())!
    release()
    await expect(page.getByTestId('batch-dialog-planned-source')).toContainText('YB-still')
    await expect(page.getByTestId('batch-dialog-planned-detail')).toContainText('1,410 M/mL')
    const after = (await date.boundingBox())!
    expect(after.y).toBe(before.y)
    await shot(page, 'gantt-batch-dialog-loaded')
  })

  // D72 Stop 6a gap 7: a lot of another strain (picked from "Other strains…") is planned:
  // the Pitch form opens on it, as it does for the recipe strain's lot.
  test('a planned lot of another strain: the Pitch form opens on it', async ({ page }) => {
    const { product: recipeStrain } = await strain('D72 OtherRec')
    const { lot } = await strain('D72 OtherLot', { liquid: true, pitchables: 6 })
    const { id } = await batchWith('D72 OtherPlan', recipeStrain.id)
    await plan(id, `lot:${lot!.id}`)
    await start(id)
    await page.goto(`/batches/${id}/turns/1`)
    await openTurnStages(page)
    const section = page.getByTestId('turn-section-pitch')
    await expect(section.getByTestId('turn-pitch-planned-source')).toContainText(lot!.lot_number)
    await expect(section.getByTestId(`turn-pitch-lot-${lot!.id}`).getByRole('radio')).toBeChecked()
  })

  test('a brink with no count: Count needed; none: Selection needed', async ({ page }) => {
    const { product } = await strain('D72 Nocount')
    const b = await yeast.brink('YB-nocount')
    await fill(b.id, product.id, '30')
    const { id } = await batchWith('D72 Nocount', product.id)
    await plan(id, `brink:${b.id}`)
    await start(id)

    await page.goto(`/batches/${id}/turns/1`)
    await openTurnStages(page)
    await openTargets(page)
    await expect(page.getByTestId('turn-targets-pitch')).toHaveText('To pitch: Count needed')
    await expect(page.getByTestId('turn-pitch-planned')).toContainText('Count needed')

    await plan(id, '')
    await page.reload()
    await openTurnStages(page)
    await openTargets(page)
    await expect(page.getByTestId('turn-targets-pitch')).toHaveText('To pitch: Selection needed')
    await expect(page.getByTestId('turn-pitch-planned')).toContainText('Pick a brink or a lab lot.')
    await expect(page.getByTestId('turn-pitch-planned-source')).toHaveText('Planned source: none · Pick')
  })

  test('one person pitches No record, another links the source: pitched by, linked by', async ({ page }) => {
    const { product, lot } = await strain('D72 Linked', { liquid: true, pitchables: 6 })
    const { id } = await batchWith('D72 Linked', product.id)
    await start(id)
    const made = await (await apiAs('brewer1')).post(`${P}/batches/${id}/turns/1/pitches`, { data: { source: 'none', product_id: product.id, lb: '3' } })
    expect([200, 201], await made.text()).toContain(made.status())
    const pitch = (await screenOf(id)).yeast.pitches[0]
    const link = await (await apiAs('brewer2')).post(`${P}/turn_pitches/${pitch.id}/link`, { data: { source: 'lot', lot_id: lot!.id, quantity: '1', lock_version: pitch.lock_version } })
    expect(link.status(), await link.text()).toBe(200)
    const after = (await screenOf(id)).yeast.pitches[0]
    expect(after.linked_by?.name).toBeTruthy()
    expect(after.linked_by?.name).not.toBe(after.by?.name)

    await page.goto(`/batches/${id}/turns/1`)
    await openTurnStages(page)
    await expect(page.getByTestId(`turn-pitch-${pitch.id}`)).toContainText(after.by!.name)
    await expect(page.getByTestId(`turn-pitch-linked-by-${pitch.id}`)).toContainText(`linked by ${after.linked_by!.name}`)
    await page.goto(`/batches/${id}`)
    await expect(page.getByTestId(`batch-yeast-linked-by-${pitch.id}`)).toContainText(`linked by ${after.linked_by!.name}`)
  })

  test('the recipe editor: "Est. slurry lb" with the settings tooltip', async ({ page }) => {
    const { product } = await strain('D72 Slurry')
    const { recipe } = await batchWith('D72 Slurry', product.id)
    const list = (await (await (await apiAs('brewer1')).get('/api/recipes')).json()).data as { id: number; name: string }[]
    await page.goto(`/recipes/${list.find((r) => r.name === recipe)!.id}`)
    const header = page.getByTestId('grid-yeast-header-slurry')
    await expect(header).toHaveText('Est. slurry lb')
    await header.hover()
    await expect(page.getByRole('tooltip')).toHaveText(/^At \d+\.\d+ billion cells\/mL \(Brewery settings\)$/)
  })

  test('Finish the last turn → Check off now; another batch: Not now leaves the line on the header and batch page', async ({ page }) => {
    const { product } = await strain('D72 Checkoff')
    const one = await batchWith('D72 Checkoff', product.id)
    await start(one.id)
    await page.goto(`/batches/${one.id}/turns/1`)
    await page.getByTestId('turn-finish').click()
    await page.getByTestId('turn-finish-save').click()
    const ask = page.getByTestId('turn-check-off')
    await expect(ask).toContainText('as done today')
    await ask.getByRole('button', { name: 'Check off now' }).click()
    await expect(ask).toHaveCount(0)
    await expect.poll(async () => (await screenOf(one.id)).brew_day_step?.checked).toBe(true)
    const batch = (await (await (await apiAs('brewer1')).get(`/api/batches/${one.id}`)).json()).data as { status: string }
    expect(batch.status).toBe('fermenting')
    await expect(page.getByTestId('turn-brew-day-unchecked')).toHaveCount(0)

    const two = await batchWith('D72 Notnow', product.id)
    await start(two.id)
    await page.goto(`/batches/${two.id}/turns/1`)
    await page.getByTestId('turn-finish').click()
    await page.getByTestId('turn-finish-save').click()
    await page.getByTestId('turn-check-off').getByRole('button', { name: 'Not now' }).click()
    await expect(page.getByTestId('turn-brew-day-unchecked')).toHaveText('Brew day not checked off · Check off')
    await shot(page, 'desktop-not-checked-off')
    await page.goto(`/batches/${two.id}`)
    await expect(page.getByTestId('batch-brew-day-unchecked')).toHaveText('Brew day not checked off · Check off')
    await page.getByTestId('batch-brew-day-check-off').click()
    await expect(page.getByTestId('batch-brew-day-unchecked')).toHaveCount(0)
    expect((await screenOf(two.id)).brew_day_step?.checked).toBe(true)
  })

  test('No brew record approved → Start turn 1: the marks go, the Log keeps the approval', async ({ page }) => {
    const { product } = await strain('D72 NoRec')
    const { id } = await batchWith('D72 NoRec', product.id)
    const mgr = await apiAs('breweryMgr')
    const brew = stepOf(await batchOf(id), 'Brew day')
    const done = await mgr.post(`${P}/steps/${brew.id}/complete`, { data: { no_brew_record: true, batch_number: `9${Math.floor(Math.random() * 1e6)}`, done_on: today() } })
    expect(done.status(), await done.text()).toBe(200)
    await page.goto(`/batches/${id}`)
    await expect(page.getByTestId('batch-flag-no-record')).toBeVisible()

    await start(id)
    await page.reload()
    await expect(page.getByTestId('batch-flag-no-record')).toHaveCount(0)
    await expect(page.getByTestId('batch-log-text').filter({ hasText: 'No brew record approved by' }).first()).toContainText('later brewed turn 1')
  })

  test('a brew-day salt is removed from its ⋮ menu', async ({ page }) => {
    const { product } = await strain('D72 Salt')
    const { id } = await batchWith('D72 Salt', product.id)
    await start(id)
    await page.goto(`/batches/${id}/turns/1`)
    const lauter = page.getByTestId('turn-stage-lauter')
    if ((await lauter.getAttribute('data-open')) !== 'true') await page.getByTestId('turn-stage-lauter-toggle').click()
    await page.getByTestId('turn-add-addition-lauter').click()
    const dialog = page.getByTestId('turn-add-line-dialog')
    await dialog.getByTestId('turn-add-line-product').fill('Calcium Sulfate')
    await page.getByRole('option', { name: /Calcium Sulfate \(Gypsum\)/ }).first().click()
    await dialog.getByTestId('turn-add-line-amount').fill('2')
    await dialog.getByTestId('turn-add-line-save').click()
    await expect(dialog).toHaveCount(0)
    const row = lauter.locator('[data-testid^="turn-salt-"][data-testid$="-kettle"]')
    await expect(row).toHaveCount(1)
    const rowId = (await row.getAttribute('data-testid'))!
    await page.getByTestId(`${rowId}-menu`).click()
    await page.getByTestId(`${rowId}-remove`).click()
    await page.getByTestId(`${rowId}-remove-confirm`).getByRole('button', { name: 'Remove' }).click()
    await expect(row).toHaveCount(0)
    await expect.poll(async () => ((await screenOf(id)) as unknown as { salts: unknown[] }).salts.length).toBe(0)
  })
})

// D72 Stop 6f gap 37: once Brew day is checked off, no Undo start (menu and API); before the
// check-off, and after Mark not done, a Brewery manager still has it.
test.describe('Undo start after Brew day is checked off (breweryMgr)', () => {
  test.use({ storageState: authFile('breweryMgr'), viewport: { width: 1440, height: 1100 } })

  test("2 turns: Undo start before the check-off; none after it, the API's refusal a sentence; back after Mark not done", async ({ page }) => {
    const { product } = await strain('D72 Undoday')
    const { id } = await batchWith('D72 Undoday', product.id, 2)
    await brewed(id, 1)
    await brewed(id, 2)
    await page.goto(`/batches/${id}/turns/2`)
    await expect(page.getByTestId('turn-status')).toHaveText('Finished')
    await page.getByTestId('turn-menu').click()
    await expect(page.getByTestId('turn-undo-start')).toBeVisible()
    await page.keyboard.press('Escape')

    const stepId = await checkOff(id)
    await page.reload()
    await page.getByTestId('turn-menu').click()
    await expect(page.getByTestId('turn-history-open')).toBeVisible()
    await expect(page.getByTestId('turn-undo-start')).toHaveCount(0)
    await page.keyboard.press('Escape')
    const mgr = await apiAs('breweryMgr')
    for (const n of [2, 1]) {
      const lock = (await screenOf(id, n)).turn.lock_version
      const res = await mgr.post(`${P}/batches/${id}/turns/${n}/undo_start`, { data: { lock_version: lock } })
      expect(res.status()).toBe(422)
      expect(await res.text()).toContain(refused(n))
    }
    const b = (await (await mgr.get(`/api/batches/${id}`)).json()).data as { status: string }
    expect(b.status).toBe('fermenting')

    const un = await mgr.post(`${P}/steps/${stepId}/uncomplete`, { data: {} })
    expect(un.status(), await un.text()).toBe(200)
    await page.reload()
    await page.getByTestId('turn-menu').click()
    await expect(page.getByTestId('turn-undo-start')).toBeVisible()
  })
})

// D73 Stop 7c: the menu follows the API's yeast rule too: this turn's own pitch (a Yeast source needed one counts),
// or yeast pitched into the batch outside its turns; another turn's pitch doesn't count.
test.describe('Undo start after a pitch (breweryMgr)', () => {
  test.use({ storageState: authFile('breweryMgr'), viewport: { width: 1440, height: 1100 } })

  test('2 turns: not offered on the turn with the pitch, nor on either with yeast pitched from the brink; back once each is removed', async ({ page }) => {
    const { product } = await strain('D72 Undopitch')
    const brink = await yeast.brink('YB-undopitch')
    await fill(brink.id, product.id, '40')
    const { id } = await batchWith('D72 Undopitch', product.id, 2)
    await start(id, 1)
    await start(id, 2)
    const mgr = await apiAs('breweryMgr')
    const offered = async (n: number, yes: boolean) => {
      await page.goto(`/batches/${id}/turns/${n}`)
      await page.getByTestId('turn-menu').click()
      await expect(page.getByTestId('turn-history-open')).toBeVisible()
      await expect(page.getByTestId('turn-undo-start')).toHaveCount(yes ? 1 : 0)
      await page.keyboard.press('Escape')
      if (yes) return
      const res = await mgr.post(`${P}/batches/${id}/turns/${n}/undo_start`, { data: { lock_version: (await screenOf(id, n)).turn.lock_version } })
      expect(res.status()).toBe(422)
    }
    await offered(1, true)

    const pitched = await mgr.post(`${P}/batches/${id}/turns/1/pitches`, { data: { source: 'none', product_id: product.id, lb: '3' } })
    expect(pitched.ok(), await pitched.text()).toBe(true)
    await offered(1, false)
    await offered(2, true)
    const own = (await screenOf(id)).yeast.pitches[0]
    const gone = await mgr.delete(`${P}/turn_pitches/${own.id}`, { data: { lock_version: own.lock_version } })
    expect(gone.ok(), await gone.text()).toBe(true)
    await offered(1, true)

    const poured = await mgr.post(`/api/yeast/brinks/${brink.id}/pitch`, { data: { lb: '2', batch_id: id, occurred_on: today() } })
    expect(poured.ok(), await poured.text()).toBe(true)
    await offered(1, false)
    await offered(2, false)
    const records = (await (await mgr.get(`/api/yeast/brinks/${brink.id}/history`)).json()).data as { entries: { id: number; kind: string }[] }[]
    const entry = records.flatMap((r) => r.entries).find((e) => e.kind === 'pitched')!
    const back = await mgr.delete(`/api/yeast/entries/${entry.id}`)
    expect(back.ok(), await back.text()).toBe(true)
    await offered(1, true)
    await offered(2, true)
  })
})

test.describe('the brewhouse device, with a staff code', () => {
  test.use({ storageState: authFile('breweryDevice'), viewport: { width: 1280, height: 800 } })
  let ana: Coded | null = null
  test.beforeAll(async () => {
    ana = await staffWithCode('D72 Plan Ana')
  })
  test.afterAll(async () => retireCoded([ana]))

  test('changes the planned source on the Post Boil line to a lab lot; Pitch opens on it', async ({ page }) => {
    const { product, lot } = await strain('D72 DevPlan', { liquid: true, pitchables: 6 })
    const { id } = await batchWith('D72 DevPlan', product.id)
    await start(id)

    await page.goto(`/batches/${id}/turns/1`)
    await openTurnStages(page)
    const section = page.getByTestId('turn-section-pitch')
    await section.getByTestId('turn-pitch-planned-source-change').click()
    const dialog = page.getByTestId('planned-source-dialog')
    await dialog.getByTestId(`planned-source-option-lot-${lot!.id}`).click()
    await dialog.getByRole('button', { name: 'Save' }).click()
    await page.getByTestId('turn-staff-code').fill(ana!.code)
    await page.getByTestId('turn-code-submit').click()
    await expect(dialog).toHaveCount(0)

    const s = await screenOf(id)
    expect(s.yeast.planned.state).toBe('units')
    expect(s.yeast.planned.text).toMatch(/^\d+ /)
    await expect(section.getByTestId('turn-pitch-planned')).toContainText(s.yeast.planned.text)
    await expect(section.getByTestId('turn-pitch-planned-source')).toContainText(lot!.lot_number)
    await expect(section.getByTestId(`turn-pitch-lot-${lot!.id}`).getByRole('radio')).toBeChecked()
    // The change is the person's, on the device, in the turn's History.
    const hist = ((await (await (await apiAs('brewer1')).get(`${P}/batches/${id}/turns/1`)).json()).data as { history: { text: string }[] }).history
    expect(hist.map((h) => h.text)).toContainEqual(expect.stringContaining(`${ana!.person.name} changed the planned pitch source: none → `))
  })

  // D72 Stop 6f gap 37: the device's menu has no Undo start once Brew day is checked off (1 turn).
  test('1 turn, Brew day checked off: no Undo start in the menu', async ({ page }) => {
    const { product } = await strain('D72 DevUndo')
    const { id } = await batchWith('D72 DevUndo', product.id)
    await brewed(id)
    await page.goto(`/batches/${id}/turns/1`)
    await expect(page.getByTestId('turn-status')).toHaveText('Finished')
    await page.getByTestId('turn-menu').click()
    await expect(page.getByTestId('turn-undo-start')).toBeVisible()
    await page.keyboard.press('Escape')

    await checkOff(id)
    await page.reload()
    await page.getByTestId('turn-menu').click()
    await expect(page.getByTestId('turn-history-open')).toBeVisible()
    await expect(page.getByTestId('turn-undo-start')).toHaveCount(0)
    expect((await screenOf(id)).undo_start_refused).toBe(refused(1))
  })
})

for (const [name, viewport] of [
  ['tablet', { width: 800, height: 1154 }],
  ['phone', { width: 360, height: 780 }],
] as const) {
  test.describe(`${name} (${viewport.width} px)`, () => {
    test.use({ storageState: authFile('brewer1'), viewport, ...(name === 'phone' ? { isMobile: true, hasTouch: true } : {}) })

    test('the Post Boil line and the header pitch line fit', async ({ page }) => {
      const { product } = await strain(`D72 ${name}`)
      const b = await yeast.brink(`YB-${name}`)
      await fill(b.id, product.id, '60', '1410')
      const { id } = await batchWith(`D72 ${name}`, product.id)
      await plan(id, `brink:${b.id}`)
      await start(id)
      const w = (await screenOf(id)).yeast.planned.text

      await page.goto(`/batches/${id}/turns/1`)
      await openTargets(page)
      await expect(page.getByTestId('turn-targets-pitch')).toHaveText(`To pitch: ${w} from ${b.name}`)
      expect(await noSideways(page)).toBe(true)
      await shot(page, `${name}-header`)
      await openTurnStages(page)
      const line = page.getByTestId('turn-pitch-planned-line')
      await line.scrollIntoViewIfNeeded()
      await expect(page.getByTestId('turn-pitch-planned-source')).toContainText(`Planned source: ${b.name}`)
      expect(await noSideways(page)).toBe(true)
      await shot(page, `${name}-post-boil`)
    })
  })
}
