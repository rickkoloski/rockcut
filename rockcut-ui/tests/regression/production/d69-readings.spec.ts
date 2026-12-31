import { test, expect, type Page } from '@playwright/test'
import { authFile } from '../../config/test-env'
import { apiAs } from './helpers'
import { Made, addDays, batchOf, stepOf, templateId, today, type SBatch } from './schedule'
import { NeedRecipes } from './need'
import { cleanupIngredients, expectNoSidewaysScroll, makeD65Ingredient, makeD65Lot, makeD65Product, makeHopLot, makeHopProduct } from '../ingredients/helpers'
import { enterCode, firstName, retireCoded, staffWithCode, type Coded } from './device'

// D69 Stop 3 (spec §6, §14 "Readings and FG"; decisions 9–19, 41, 43; lead
// decisions 2_1 #2 and 3_1): the Readings stage and the FG.
//   * + Add reading (header): gravity in the viewer's unit, the live ABV and
//     attenuation line, the summary, the table (knockouts from the turns, not
//     editable), ⋮ Change and Remove (logged), the chart;
//   * Set FG… and the FG box ("FG 2.5 °P · … % ABV · <name> m/d"), Change…
//     and History;
//   * a Gravity check's check-off takes a reading; an FG check Pass with no
//     new reading ("FG check · Pass · no new reading (latest …)") offers
//     Set FG… or Not now;
//   * the Crash reminder (Set FG… / Check off anyway, never a block), the
//     Crash stage's "No FG yet · Set it", and the step check-off in the Log;
//   * + Add addition: the same hop on its day adds to the recipe line
//     ("+ 1 lb added"), Remove takes only that; a new item joins its day;
//   * the brewhouse device (staff code on Save) and the phone (cards, no
//     sideways scroll).
// Worker-safe (D71): each test's own [TEST-TEMP] products, lots, brand,
// recipe, batch and staff; clean-up by exact id (checks un-checked, then
// `Made.cleanup` un-checks the steps and deletes the batch with its readings).

const P = '/api/production'
const ALE = '[SEED] Standard ale'
const recipes = new NeedRecipes()
const made = new Made()
const coded: Coded[] = []

interface Line {
  key: string
  kind: string
  name: string
  day: number
  amount: string | null
  added: { id: number; amount: string } | null
  check: { id: number; lock_version: number } | null
}
interface Reading {
  id: number
  gravity_plato: string | null
  abv: number | null
  attenuation: number | null
  step: { id: number; name: string } | null
}
interface Screen {
  lines: Line[]
  steps: { id: number; name: string; day: number; state: string; starts_crash?: boolean }[]
  readings: Reading[]
  eog: number | null
  fg: { plato: string; abv: string | null } | null
  log: { kind: string; text: string | null }[]
}

test.beforeEach(() => test.slow())
test.afterEach(async () => {
  // D74 (Stop 6c): a network error here (DEV gate 2: read ETIMEDOUT, ECONNRESET) skipped the cleanup
  // below, and the worker restarted without the ids, so the batch's steps stayed on the Brewery board
  // (Unfinished). The undo reads everything again, so it can run twice; the cleanup runs either way.
  const undo = async () => {
    const api = await apiAs('brewer1')
    for (const id of made.batches) {
      const res = await api.get(`${P}/batches/${id}/fermentation`)
      if (res.status() !== 200) continue
      for (const l of ((await res.json()).data as Screen).lines ?? []) {
        if (!l.check) continue
        const del = await api.delete(`${P}/fermentation_checks/${l.check.id}`, { data: { lock_version: l.check.lock_version } })
        expect(del.status(), await del.text()).toBe(200)
      }
      // The turns brewed by API: Brew day not done, each turn's readings cleared, its start undone (D66).
      // Brew day last: nothing after it may stay done (done_after_brew).
      const steps = (await batchOf(id)).steps.filter((x) => x.done_on).sort((a, b) => (a.name === 'Brew day' ? 1 : b.name === 'Brew day' ? -1 : b.due_on.localeCompare(a.due_on)))
      for (const x of steps) await ok(await api.post(`${P}/steps/${x.id}/uncomplete`, { data: {} }))
      for (const n of [2, 1]) {
        const t = await api.get(`${P}/batches/${id}/turns/${n}`)
        if (t.status() !== 200) continue
        const turn = (await t.json()).data as { turn: { status: string }; readings?: Record<string, { lock_version: number }> }
        for (const [key, r] of Object.entries(turn.readings ?? {})) await ok(await api.delete(`${P}/batches/${id}/turns/${n}/readings/${key}`, { data: { lock_version: r.lock_version } }))
        if (turn.turn.status === 'not_started') continue
        const again = ((await (await api.get(`${P}/batches/${id}/turns/${n}`)).json()).data as { turn: { lock_version: number } }).turn
        await ok(await (await apiAs('breweryMgr')).post(`${P}/batches/${id}/turns/${n}/undo_start`, { data: { lock_version: again.lock_version } }))
      }
    }
  }
  try {
    await undo().catch(undo)
  } finally {
    await made.cleanup()
    await recipes.cleanup()
    await cleanupIngredients()
    await retireCoded(coded.splice(0))
  }
})

const ok = async (res: Awaited<ReturnType<Awaited<ReturnType<typeof apiAs>>['get']>>, status = 200) => {
  expect(res.status(), await res.text()).toBe(status)
  return (await res.json()) as { data: unknown }
}

const url = (id: number) => `/brewery/batches/${id}/fermentation`
const screenOf = async (id: number) => (await ok(await (await apiAs('brewer1')).get(`${P}/batches/${id}/fermentation`))).data as Screen
const stage = (page: Page, id: string) => page.getByTestId(`ferm-stage-${id}`)
const shot = (page: Page, name: string) => page.screenshot({ path: test.info().outputPath(`${name}.png`), fullPage: true })

async function openStage(page: Page, id: string) {
  if ((await stage(page, id).getAttribute('data-open')) !== 'true') await page.getByTestId(`ferm-stage-${id}-toggle`).click()
  await expect(stage(page, id)).toHaveAttribute('data-open', 'true')
}

async function stepType(behavior: string): Promise<number> {
  const types = (await ok(await (await apiAs('brewer1')).get(`${P}/step_types`))).data as { id: number; behavior: string; retired_at?: string | null }[]
  return types.find((t) => t.behavior === behavior && !t.retired_at)!.id
}

/** A step of `behavior` on the batch, due `day` days from today. */
async function addStep(batchId: number, behavior: string, day = 0): Promise<number> {
  const before = new Set((await screenOf(batchId)).steps.map((s) => s.id))
  await ok(await (await apiAs('brewer1')).post(`${P}/batches/${batchId}/steps`, { data: { step_type_id: await stepType(behavior), due_on: addDays(today(), day) } }), 201)
  return (await screenOf(batchId)).steps.find((s) => !before.has(s.id))!.id
}

/**
 * A recipe with one dry hop on day 7 (2 lb a turn), a batch on it in 2 turns
 * brewed today by API (each turn started, OG 1.059 and 7 bbl knocked out,
 * finished; then Brew day checked off), so the knockouts give the OG the
 * readings' ABV is on; and a dextrose product with a lot for + Add
 * addition. The seed ale's PDH is day 7, its Crash (Set temp) day 18.
 */
async function brewed(label: string): Promise<{ batch: SBatch; hop: Line; hopName: string; sugarName: string; pdh: number }> {
  const hop = await makeHopProduct(`${label} hop`)
  await makeHopLot(hop, '30', 30, '12')
  const sugar = await makeD65Ingredient(`${label} dextrose`, 'sugars')
  await makeD65Lot(await makeD65Product(sugar.id, 'Dry', 'lb'), '50')
  const brand = await recipes.brand(label)
  const r = await recipes.recipe(brand.id, `${label} recipe`, [{ section: 'hop_dry', ingredient_id: hop.ingredient_id!, form: 'T90 Pellet', amount: 2, day: 7 }])
  const res = await ok(
    await (await apiAs('brewer1')).post(`${P}/batches`, {
      data: { brand_id: brand.id, template_id: await templateId(ALE), brew_on: today(), volume_bbl: 14, tank_ids: [], recipe_version_id: r.v10, turns: 2 },
    }),
    201,
  )
  const planned = (res.data as { batches: SBatch[] }).batches[0]
  made.batches.push(planned.id)
  const api = await apiAs('brewer1')
  for (const n of [1, 2]) {
    const base = `${P}/batches/${planned.id}/turns/${n}`
    await ok(await api.post(`${base}/start`, { data: {} }))
    for (const r of [
      { key: 'og', value: '1.059' },
      { key: 'knockout_volume', value: '7' },
    ])
      expect([200, 201]).toContain((await api.post(`${base}/readings`, { data: r })).status())
    await ok(await api.post(`${base}/finish`, { data: {} }))
  }
  await made.checkOff(stepOf(planned, 'Brew day'), `69${Math.floor(Math.random() * 1e6)}`)
  const batch = await batchOf(planned.id)
  const s = await screenOf(batch.id)
  // The tagged names (unique per run): an older run's [TEST-TEMP] hop shares the label.
  return { batch, hop: s.lines.find((l) => l.kind === 'dry_hop')!, hopName: hop.ingredient!.name, sugarName: sugar.name, pdh: stepOf(batch, 'PDH').id }
}

/** Fills the reading form and saves it. */
async function fillReading(page: Page, r: { gravity?: string; temp?: string; ph?: string; note?: string }, save = true) {
  const d = page.getByTestId('ferm-reading-dialog')
  if (r.gravity != null) await d.getByTestId('ferm-reading-gravity').fill(r.gravity)
  if (r.temp != null) await d.getByTestId('ferm-reading-temp').fill(r.temp)
  if (r.ph != null) await d.getByTestId('ferm-reading-ph').fill(r.ph)
  if (r.note != null) await d.getByTestId('ferm-reading-note').fill(r.note)
  if (save) await d.getByTestId('ferm-reading-save').click()
}

test.describe('desktop (1440 × 900, brewer1)', () => {
  test.use({ storageState: authFile('brewer1'), viewport: { width: 1440, height: 900 } })

  test('readings: + Add reading with the live line; the summary, table and chart; ⋮ Change and Remove, logged; Set FG… and the FG box', async ({ page }) => {
    const s = await brewed('D69 Readings')
    await page.goto(url(s.batch.id))
    await expect(stage(page, 'readings')).toHaveAttribute('data-open', 'true')
    await expect(page.getByTestId('ferm-stage-readings-summary')).toContainText('FG not set')
    await expect(page.getByTestId('ferm-fg-box')).toHaveAttribute('data-set', 'no')
    await expect(page.getByTestId('ferm-fg-text')).toHaveText(/^FG not set/)
    // Knockouts from the turns: rows with no ⋮.
    const knockouts = page.getByTestId(/^ferm-knockout-\d+$/)
    await expect(knockouts).toHaveCount(2)
    await expect(knockouts).toContainText(['from the turns', 'from the turns'])
    const kos = 2

    // + Add reading from the header: refused empty; the live line once a gravity is typed.
    await page.getByTestId('ferm-add-reading').click()
    const d = page.getByTestId('ferm-reading-dialog')
    await expect(d).toHaveAttribute('data-mode', 'add')
    await expect(d.getByTestId('ferm-reading-at')).toHaveValue(new RegExp(`^${today()} \\d\\d:\\d\\d$`))
    await fillReading(page, { ph: '4.4' })
    await expect(d.getByTestId('ferm-reading-error')).toHaveText("Enter a gravity or a temperature. pH alone isn't a reading; add a note instead.")
    await d.getByTestId('ferm-reading-gravity').fill('3.05')
    expect((await screenOf(s.batch.id)).eog).toBeGreaterThan(14)
    await expect(d.getByTestId('ferm-reading-live')).toContainText(/^ABV \d+\.\d % · attenuation \d+ %/)
    await fillReading(page, { temp: '70', note: '[TEST-TEMP] first' })
    await expect(d).toBeHidden()

    const first = (await screenOf(s.batch.id)).readings[0]
    const row = page.getByTestId(`ferm-reading-${first.id}`)
    await expect(page.getByTestId(`ferm-reading-${first.id}-gravity`)).toHaveText('3.05 °P')
    await expect(row).toContainText('70°F')
    await expect(row).toContainText('4.4')
    expect(first.abv).not.toBeNull()
    await expect(row).toContainText(`${first.abv!.toFixed(1)} %`)
    await expect(row).toContainText(`${first.attenuation} %`)
    await expect(page.getByTestId('ferm-stage-readings-summary')).toHaveText(new RegExp(`^1 reading \\+ 2 knockouts · latest 3\\.05 °P, \\d+\\.\\d % ABV, \\d+ % attenuation, 70°F, today \\d\\d:\\d\\d · FG not set$`))
    await expect(page.getByTestId('ferm-chart')).toBeVisible()
    await expect(page.getByTestId('ferm-chart-point')).toHaveCount(kos + 1)
    await expect(page.getByTestId('ferm-chart-today')).toBeVisible()

    // ⋮ Change…: 2.6 °P; ⋮ Remove… on a second one.
    await page.getByTestId(`ferm-reading-${first.id}-menu`).click()
    await page.getByTestId('ferm-reading-change').click()
    await expect(d).toHaveAttribute('data-mode', 'change')
    await expect(d.getByTestId('ferm-reading-gravity')).toHaveValue('3.05')
    await fillReading(page, { gravity: '2.6' })
    await expect(d).toBeHidden()
    await expect(page.getByTestId(`ferm-reading-${first.id}-gravity`)).toHaveText('2.6 °P')
    await page.getByTestId('ferm-readings-add').click()
    await fillReading(page, { temp: '68' })
    await expect(d).toBeHidden()
    const second = (await screenOf(s.batch.id)).readings.find((r) => r.id !== first.id)!
    await page.getByTestId(`ferm-reading-${second.id}-menu`).click()
    await page.getByTestId('ferm-reading-remove').click()
    await page.getByTestId('ferm-reading-remove-confirm').getByRole('button', { name: 'Remove' }).click()
    await expect(page.getByTestId(`ferm-reading-${second.id}`)).toHaveCount(0)

    // Set FG…: the latest reading filled in, the ABV it will save; the box after; History.
    await page.getByTestId('ferm-set-fg').click()
    const f = page.getByTestId('ferm-set-fg-dialog')
    await expect(f.getByTestId('ferm-set-fg-value')).toHaveValue('2.6')
    await expect(f.getByTestId('ferm-set-fg-from')).toContainText('From the reading of')
    await f.getByTestId('ferm-set-fg-value').fill('2.5')
    await expect(f.getByTestId('ferm-set-fg-from')).toContainText('Typed by you.')
    await f.getByTestId('ferm-set-fg-note').fill('[TEST-TEMP] calling it 2.5')
    await f.getByTestId('ferm-set-fg-save').click()
    await expect(f).toBeHidden()
    await expect(page.getByTestId('ferm-fg-box')).toHaveAttribute('data-set', 'yes')
    await expect(page.getByTestId('ferm-fg-text')).toHaveText(/^FG 2\.5 °P · \d+\.\d % ABV · .+ \d+\/\d+$/)
    await expect(page.getByTestId('ferm-set-fg')).toHaveText('Change…')
    await expect(page.getByTestId('ferm-stage-readings-summary')).toContainText('FG 2.5 °P')
    await page.getByTestId('ferm-fg-history-toggle').click()
    await expect(page.getByTestId('ferm-fg-box').getByTestId('ferm-log')).toContainText('Set FG 2.5 °P')

    // The Log says each, newest first.
    await openStage(page, 'log')
    await expect(stage(page, 'log').getByTestId('ferm-log-entry')).toContainText([
      'Set FG 2.5 °P',
      'Removed the reading of',
      'Reading: 68°F',
      'Changed the reading of',
      'Reading: 3.05 °P, 70°F, pH 4.4',
    ])
    await shot(page, 'readings-desktop')
  })

  test('Gravity check takes a reading and checks off; FG check Pass with no new reading offers Set FG…; the Log', async ({ page }) => {
    const s = await brewed('D69 Checks')
    const gc = await addStep(s.batch.id, 'gravity_check')
    const fc = await addStep(s.batch.id, 'fg_check')
    await page.goto(url(s.batch.id))
    await openStage(page, 'day-0')

    await page.getByTestId(`ferm-step-${gc}-check-off`).click()
    const d = page.getByTestId('ferm-reading-dialog')
    await expect(d).toHaveAttribute('data-mode', 'gravity_check')
    await expect(d.getByTestId('ferm-reading-checks-off')).toHaveText("Saves the reading to the batch's Readings and checks off the step.")
    await d.getByTestId('ferm-reading-save').click()
    await expect(d.getByTestId('ferm-reading-error')).toHaveText('Enter a gravity or a temperature.')
    await fillReading(page, { gravity: '6.0', temp: '66' })
    await expect(d).toBeHidden()
    await expect(page.getByTestId(`ferm-step-${gc}`)).toHaveAttribute('data-state', 'done')
    const gr = (await screenOf(s.batch.id)).readings.find((r) => r.step?.id === gc)!
    await expect(page.getByTestId(`ferm-reading-${gr.id}`)).toContainText('Gravity check')

    // FG check: Pass / Fail required; no new reading; the latest shown.
    await page.getByTestId(`ferm-step-${fc}-check-off`).click()
    await expect(d).toHaveAttribute('data-mode', 'fg_check')
    await expect(d.getByTestId('ferm-reading-latest')).toContainText('Latest: 6.0 °P')
    await d.getByTestId('ferm-reading-save').click()
    await expect(d.getByTestId('ferm-reading-error')).toHaveText('Record Pass or Fail.')
    await d.getByTestId('ferm-reading-pass').check()
    await d.getByTestId('ferm-reading-save').click()
    const offer = page.getByTestId('ferm-fg-offer')
    await expect(offer).toBeVisible()
    await offer.getByRole('button', { name: 'Not now' }).click()
    await expect(offer).toBeHidden()
    await expect(page.getByTestId(`ferm-step-${fc}`)).toHaveAttribute('data-state', 'done')
    expect((await screenOf(s.batch.id)).fg).toBeNull()

    await openStage(page, 'log')
    await expect(stage(page, 'log')).toContainText(/FG check · Pass · no new reading \(latest 6\.0 °P, \d+\/\d+\)/)
    await expect(stage(page, 'log')).toContainText('Gravity check: 6.0 °P, 66°F')
  })

  test('Crash: "No FG yet · Set it" on its stage; the check-off reminds (Check off anyway); the Log shows the check-off', async ({ page }) => {
    const s = await brewed('D69 Crash')
    const crash = (await screenOf(s.batch.id)).steps.find((x) => x.starts_crash)!
    await ok(await (await apiAs('brewer1')).post(`${P}/steps/move`, { data: { ids: [crash.id], days: -crash.day, answer: 'move_only' } }))
    await page.goto(url(s.batch.id))
    await openStage(page, 'day-0')
    await expect(page.getByTestId('ferm-stage-day-0-tag')).toHaveText('No FG yet · Set it')
    await expect(stage(page, 'day-0').getByTestId('ferm-crash-no-fg')).toContainText('No FG yet.')

    await page.getByTestId(`ferm-step-${crash.id}-check-off`).click()
    const prompt = page.getByTestId('ferm-crash-prompt')
    await expect(prompt.getByTestId('ferm-crash-no-fg')).toContainText('No FG yet.')
    await prompt.getByTestId('ferm-crash-anyway').click()
    await expect(prompt).toBeHidden()
    await expect(page.getByTestId(`ferm-step-${crash.id}`)).toHaveAttribute('data-state', 'done')
    await expect(page.getByTestId('ferm-stage-day-0-tag')).toHaveCount(0)
    // Lead decision 2_1 #2: the Gantt step's check-off is in the Log.
    await openStage(page, 'log')
    await expect(stage(page, 'log').getByTestId('ferm-log')).toContainText('Checked off Set temp')
  })

  test('+ Add addition: the same hop adds to its line ("+ 1 lb added"), Remove takes only that; a sugar joins its day', async ({ page }) => {
    const s = await brewed('D69 Added')
    await page.goto(url(s.batch.id))
    await openStage(page, 'day-7')
    await page.getByTestId('ferm-add-line-7').click()
    const dialog = page.getByTestId('turn-add-line-dialog')
    await expect(dialog).toContainText('Add an addition · Day 7')
    await expect(dialog.getByTestId('turn-add-line-section')).toHaveText('Dry hop')
    await dialog.getByTestId('turn-add-line-product').fill(s.hopName)
    await page.getByRole('option').filter({ hasText: s.hopName }).click()
    await dialog.getByTestId('turn-add-line-amount').fill('1')
    await dialog.getByTestId('turn-add-line-save').click()
    await expect(dialog).toHaveCount(0)
    await expect(page.getByTestId(`ferm-line-${s.hop.key}-detail`)).toHaveText('2 turns × 2 lb + 1 lb added')
    await expect(page.getByTestId(`ferm-line-${s.hop.key}-amount-cell`)).toHaveText('5 lb')

    // ⋮ Remove takes only the added part.
    await page.getByTestId(`ferm-line-${s.hop.key}-menu`).click()
    await page.getByTestId(`ferm-line-remove-${s.hop.key}`).click()
    await expect(page.getByTestId('ferm-remove-confirm')).toContainText('Takes off only the 1 lb added')
    await page.getByTestId('ferm-remove-confirm').getByRole('button', { name: 'Remove' }).click()
    await expect(page.getByTestId(`ferm-line-${s.hop.key}-detail`)).toHaveText('2 turns × 2 lb')
    await expect(page.getByTestId(`ferm-line-${s.hop.key}-amount-cell`)).toHaveText('4 lb')

    // A sugar on day 7: its own line, the batch's total, counted as need until checked.
    await page.getByTestId('ferm-add-line-7').click()
    await dialog.getByTestId('turn-add-line-section').click()
    await page.getByRole('option', { name: 'Sugar or fruit' }).click()
    await dialog.getByTestId('turn-add-line-product').fill(s.sugarName)
    await page.getByRole('option').filter({ hasText: s.sugarName }).click()
    await dialog.getByTestId('turn-add-line-amount').fill('40')
    await dialog.getByTestId('turn-add-line-save').click()
    await expect(dialog).toHaveCount(0)
    const sugar = (await screenOf(s.batch.id)).lines.find((l) => l.kind === 'other')!
    expect([sugar.day, sugar.amount, sugar.added?.amount]).toEqual([7, '40', '40'])
    await expect(page.getByTestId(`ferm-line-${sugar.key}-detail`)).toHaveText('Added to this batch')
    await openStage(page, 'log')
    await expect(stage(page, 'log')).toContainText(/Added .*dextrose.* 40 lb to this batch \(day 7/)
  })
})

// D69 Stop 8 (lead decisions 3_2 #5): the three Stop 3 browser GAPs.
test.describe('desktop (1440 × 900, brewer1): Set FG and the FG check (Stop 8)', () => {
  test.use({ storageState: authFile('brewer1'), viewport: { width: 1440, height: 900 } })

  test('Set FG… with the last two readings 2.6 and 2.4 notes they differ; 2.5 with a note in the box and the batch Summary; Change… to 2.4 keeps both in History and the Log', async ({ page }) => {
    const s = await brewed('D69 FG differ')
    const api = await apiAs('brewer1')
    for (const g of ['2.6', '2.4']) {
      await ok(await api.post(`${P}/batches/${s.batch.id}/fermentation/readings`, { data: { gravity: g, gravity_unit: 'plato', client_id: `d69-differ-${g}-${Date.now()}` } }))
    }
    await page.goto(url(s.batch.id))
    await page.getByTestId('ferm-set-fg').click()
    const f = page.getByTestId('ferm-set-fg-dialog')
    await expect(f.getByTestId('ferm-set-fg-differ')).toHaveText('The last two readings differ by 0.2 °P. Use the latest, or type your own.')
    await expect(f.getByTestId('ferm-set-fg-value')).toHaveValue('2.4')
    await f.getByTestId('ferm-set-fg-value').fill('2.5')
    await f.getByTestId('ferm-set-fg-note').fill('[TEST-TEMP] between the two')
    await f.getByTestId('ferm-set-fg-save').click()
    await expect(f).toBeHidden()
    const box = page.getByTestId('ferm-fg-text')
    await expect(box).toHaveText(/^FG 2\.5 °P · \d+\.\d % ABV · .+ \d+\/\d+$/)
    const abv = (await box.textContent())!.match(/(\d+\.\d) % ABV/)![1]

    // The batch page's Summary says the same.
    await page.goto(`/batches/${s.batch.id}`)
    await expect(page.getByTestId('batch-summary-fg')).toContainText('2.5 °P')
    await expect(page.getByTestId('batch-summary-abv')).toContainText(`${abv} %`)

    // Change… to 2.4 (the latest reading's row): History and the Log keep both.
    await page.goto(url(s.batch.id))
    await page.getByTestId('ferm-set-fg').click()
    await f.getByTestId('ferm-set-fg-value').fill('2.4')
    await f.getByTestId('ferm-set-fg-save').click()
    await expect(f).toBeHidden()
    await expect(box).toHaveText(/^FG 2\.4 °P · /)
    await page.getByTestId('ferm-fg-history-toggle').click()
    const history = page.getByTestId('ferm-fg-box').getByTestId('ferm-log')
    await expect(history).toContainText('2.4 °P')
    await expect(history).toContainText('2.5 °P')
    await openStage(page, 'log')
    await expect(stage(page, 'log').getByTestId('ferm-log')).toContainText('Set FG 2.5 °P')
    await expect(stage(page, 'log').getByTestId('ferm-log')).toContainText(/FG.*2\.5 °P.*2\.4 °P|FG.*2\.4 °P/)
  })

  test('FG check Fail with Retest after 2 days adds a retest FG check 2 days on; an FG check Pass with a reading offers Set FG… with it filled in', async ({ page }) => {
    const s = await brewed('D69 FG retest')
    const first = await addStep(s.batch.id, 'fg_check')
    await page.goto(url(s.batch.id))
    await openStage(page, 'day-0')

    // Fail, Retest after 2 days: a retest FG check on day 2.
    await page.getByTestId(`ferm-step-${first}-check-off`).click()
    const d = page.getByTestId('ferm-reading-dialog')
    await expect(d).toHaveAttribute('data-mode', 'fg_check')
    await d.getByTestId('ferm-reading-gravity').fill('3.4')
    await d.getByTestId('ferm-reading-fail').check()
    await d.getByTestId('ferm-reading-retest').check()
    await d.getByTestId('ferm-reading-retest-days').fill('2')
    await d.getByTestId('ferm-reading-save').click()
    await expect(d).toBeHidden()
    await expect(page.getByTestId(`ferm-step-${first}`)).toHaveAttribute('data-state', 'done')
    const after = await screenOf(s.batch.id)
    const retest = after.steps.find((x) => (x as { behavior?: string }).behavior === 'fg_check' && x.id !== first && x.day === 2)
    expect(retest, JSON.stringify(after.steps)).toBeTruthy()
    expect([retest!.name, retest!.state]).toEqual(['FG check - retest', 'later'])
    await openStage(page, 'day-2')
    await expect(page.getByTestId(`ferm-step-${retest!.id}`)).toBeVisible()
    expect(after.fg).toBeNull()

    // Pass with a reading: Set FG… opens with that reading filled in.
    const second = await addStep(s.batch.id, 'fg_check')
    await page.reload()
    await openStage(page, 'day-0')
    await page.getByTestId(`ferm-step-${second}-check-off`).click()
    await d.getByTestId('ferm-reading-gravity').fill('2.7')
    await d.getByTestId('ferm-reading-pass').check()
    await d.getByTestId('ferm-reading-save').click()
    const offer = page.getByTestId('ferm-fg-offer')
    await expect(offer).toBeVisible()
    await offer.getByRole('button', { name: 'Set FG…' }).click()
    const f = page.getByTestId('ferm-set-fg-dialog')
    await expect(f.getByTestId('ferm-set-fg-value')).toHaveValue('2.7')
    await expect(f.getByTestId('ferm-set-fg-from')).toContainText('From the reading of')
    await f.getByTestId('ferm-set-fg-save').click()
    await expect(f).toBeHidden()
    await expect(page.getByTestId('ferm-fg-text')).toHaveText(/^FG 2\.7 °P · /)
    const passed = (await screenOf(s.batch.id)).readings.find((r) => r.step?.id === second)!
    await expect(page.getByTestId(`ferm-reading-${passed.id}`)).toContainText('FG check · Pass')
  })
})

test.describe('desktop (1440 × 900, brewer2 in SG): Stop 8', () => {
  test.use({ storageState: authFile('brewer2'), viewport: { width: 1440, height: 900 } })

  test('a person whose unit is SG sees every gravity in SG only: the table, the summary, the FG box and the Log', async ({ page }) => {
    const s = await brewed('D69 SG viewer')
    const api = await apiAs('brewer1')
    await ok(await api.post(`${P}/batches/${s.batch.id}/fermentation/readings`, { data: { gravity: '3.0', gravity_unit: 'plato', temp_f: '70', client_id: `d69-sg-${Date.now()}` } }))
    const r = (await screenOf(s.batch.id)).readings[0]
    await ok(await api.post(`${P}/batches/${s.batch.id}/fermentation/fg`, { data: { reading_id: r.id } }))

    // brewer2's (this worker's copy's) gravity unit to SG, back as it was after.
    const me = await apiAs('brewer2')
    const before = (((await (await me.get('/api/me')).json()) as { board_settings?: Record<string, Record<string, unknown>> }).board_settings ?? {}).ingredients ?? {}
    expect((await me.put('/api/me/board_settings/ingredients', { data: { ...before, gravity_unit: 'sg' } })).ok()).toBe(true)
    try {
      await page.goto(url(s.batch.id))
      await expect(page.getByTestId(`ferm-reading-${r.id}-gravity`)).toHaveText(/^1\.01\d SG$/)
      await expect(page.getByTestId('ferm-fg-text')).toHaveText(/^FG 1\.01\d SG · /)
      await expect(page.getByTestId('ferm-stage-readings-summary')).toContainText(/latest 1\.01\d SG/)
      await expect(page.getByTestId('ferm-knockout-1')).toContainText(/1\.0\d\d SG/)
      await openStage(page, 'log')
      await expect(stage(page, 'log').getByTestId('ferm-log')).toContainText(/Reading: 1\.01\d SG/)
      for (const id of ['readings', 'log']) await expect(stage(page, id)).not.toContainText('°P')
      await expect(page.getByTestId('ferm-fg-box')).not.toContainText('°P')
    } finally {
      await me.put('/api/me/board_settings/ingredients', { data: { ...before, gravity_unit: before.gravity_unit ?? 'plato' } })
    }
  })
})

test.describe('tablet (800 × 1154, the brewhouse device)', () => {
  test.use({ storageState: authFile('breweryDevice'), viewport: { width: 800, height: 1154 } })

  test('+ Add reading asks for a staff code on Save; the reading is the staff member’s, on the device; 48 px', async ({ page }) => {
    const s = await brewed('D69 Device reading')
    const staff = await staffWithCode('D69 Reading')
    coded.push(staff)
    await page.goto(url(s.batch.id))
    await expect(page.getByTestId('ferm-header')).toHaveAttribute('data-layout', 'tablet')
    const add = page.getByTestId('ferm-add-reading')
    expect((await add.boundingBox())!.height).toBeGreaterThanOrEqual(48)
    await add.click()
    await fillReading(page, { gravity: '4.2', temp: '68', ph: '4.45', note: 'From the side port after a long rouse, a little hazy' })
    await enterCode(page, staff.code)
    await expect(page.getByTestId('ferm-reading-dialog')).toBeHidden()
    await expect(page.getByTestId('acting-banner')).toContainText(firstName(staff))
    const r = (await screenOf(s.batch.id)).readings[0] as Reading & { by: { name: string } | null; device: string | null }
    expect([r.by?.name, r.device != null]).toEqual([staff.person.name, true])
    await expect(page.getByTestId(`ferm-reading-${r.id}`)).toContainText('4.2 °P')
    // The table fits the stage (lead decisions 3_2 #1): By short, the knockout note on one line, no sideways scroll.
    await expect(page.getByTestId(`ferm-reading-${r.id}`)).toContainText(' · Brewhouse')
    const table = page.getByTestId('ferm-readings-table')
    const [tb, sb] = [(await table.boundingBox())!, (await stage(page, 'readings').boundingBox())!]
    expect(tb.x + tb.width).toBeLessThanOrEqual(sb.x + sb.width + 0.5)
    expect(await table.evaluate((t) => t.parentElement!.scrollWidth - t.parentElement!.clientWidth)).toBeLessThanOrEqual(0)
    const ko = page.getByTestId('ferm-knockout-1-note')
    await expect(ko).toHaveText('Turn 1 knockout')
    expect(await ko.evaluate((el) => getComputedStyle(el).whiteSpace)).toBe('nowrap')
    await shot(page, 'readings-tablet')
  })
})

test.describe('phone (360 × 780)', () => {
  test.use({ storageState: authFile('brewer1'), viewport: { width: 360, height: 780 } })

  test('the phone: + Reading in the header, readings as cards, the chart fits, no sideways scroll', async ({ page }) => {
    const s = await brewed('D69 Phone reading')
    await ok(await (await apiAs('brewer1')).post(`${P}/batches/${s.batch.id}/fermentation/readings`, { data: { gravity: '1.012', gravity_unit: 'sg', temp_f: '69', client_id: `d69-phone-${Date.now()}` } }))
    await page.goto(url(s.batch.id))
    await expect(page.getByTestId('ferm-header')).toHaveAttribute('data-layout', 'phone')
    await expect(page.getByTestId('ferm-add-reading')).toHaveText('+ Reading')
    await expect(page.getByTestId('ferm-readings-cards')).toBeVisible()
    const r = (await screenOf(s.batch.id)).readings[0]
    // brewer1's unit is °P: the SG reading shows converted.
    await expect(page.getByTestId(`ferm-reading-${r.id}`)).toContainText(/3\.1 °P|1\.012 SG/)
    const chart = await page.getByTestId('ferm-chart').boundingBox()
    expect(chart!.width).toBeLessThanOrEqual(360)
    // Step labels never overlap (lead decisions 3_2 #2); the dashed marks all stay.
    const labels = await page.getByTestId('ferm-chart-step-label').evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((b) => ({ l: b.left, r: b.right, t: b.top, b: b.bottom })))
    for (const [i, a] of labels.entries()) for (const b of labels.slice(i + 1)) expect(a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t, JSON.stringify([a, b])).toBe(false)
    expect(await page.getByTestId('ferm-chart-step').count()).toBeGreaterThanOrEqual(labels.length)
    await expectNoSidewaysScroll(page)
    await shot(page, 'readings-phone')
  })
})
