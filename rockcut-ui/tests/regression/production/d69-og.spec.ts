import { test, expect, type Page } from '@playwright/test'
import { authFile } from '../../config/test-env'
import { apiAs } from './helpers'
import { Made, batchOf, stepOf, templateId, today, type SBatch } from './schedule'
import { NeedRecipes } from './need'
import { cleanupIngredients, expectNoSidewaysScroll, makeD65Ingredient, makeD65Lot, makeD65Product, makeHopLot, makeHopProduct } from '../ingredients/helpers'

// D69 Stop 5 (spec §7, §14 "OG and eOG"; decisions 19–20; Dialogs panel 9):
// a double batch, turn 2 knocked out after the first reading, then 40 lb of
// dextrose checked off, then another reading:
//   * Targets "This batch": OG with "turns 1–2", eOG with "+ … day 0", the
//     volume from the ledger; the ledger as the OG cell's hover / tap note
//     (each knockout, the addition, Blended, eOG);
//   * each reading's ABV on the eOG in force when it was taken: the ABV dips
//     after turn 2, readings before the dextrose keep theirs;
//   * at 1440, 800 × 1154 (the brewhouse device) and 360 × 780.
// Worker-safe (D71): each test's own [TEST-TEMP] products, lots, brand,
// recipe and batch; clean-up by exact id (as d69-readings).

const P = '/api/production'
const ALE = '[SEED] Standard ale'
const recipes = new NeedRecipes()
const made = new Made()

interface Line {
  key: string
  check: { id: number; lock_version: number } | null
}
interface Reading {
  id: number
  at: string
  gravity_plato: string | null
  eog: number | null
  abv: number | null
  attenuation: number | null
}
interface Ledger {
  og: number | null
  eog: number | null
  volume: number | null
  turns: number[]
  rows: { kind: string; turn?: number; check_id?: number; extract: number | null }[]
  timeline: { at: string; og: number | null; eog: number | null; cause: { kind: string } }[]
}
interface Screen {
  lines: Line[]
  readings: Reading[]
  eog: number | null
  og_ledger: Ledger
  targets: { batch: { og: number | null; eog: number | null; volume: number | null; og_turns: number[]; eog_additions: { name: string; day: number }[] } }
  fg?: { abv: string | null; abv_now?: number | null } | null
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
  }
})

const ok = async (res: Awaited<ReturnType<Awaited<ReturnType<typeof apiAs>>['get']>>, status = 200) => {
  expect(res.status(), await res.text()).toBe(status)
  return (await res.json()) as { data: unknown }
}

const url = (id: number) => `/brewery/batches/${id}/fermentation`
const screenOf = async (id: number) => (await ok(await (await apiAs('brewer1')).get(`${P}/batches/${id}/fermentation`))).data as Screen
const shot = (page: Page, name: string) => page.screenshot({ path: test.info().outputPath(`${name}.png`), fullPage: true })

/** Denver wall clock `minutes` ago, "YYYY-MM-DD HH:MM" (what readings and Added at take). */
function denverAgo(minutes: number): string {
  const d = new Date(Date.now() - minutes * 60_000)
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Denver', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d)
  const p = Object.fromEntries(parts.map((x) => [x.type, x.value]))
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`
}
const isoAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString()

/**
 * A double batch (2 turns, 7 bbl each) brewed today by API on a recipe with
 * one dry hop: turn 1 knocked out 25 min ago (OG 1.062), a reading of
 * 13.0 °P 20 min ago, turn 2 knocked out 15 min ago (OG 1.059), a reading of
 * 13.2 °P 12 min ago, 40 lb of a [TEST-TEMP] dextrose (91.3 % extract) added
 * with + Add addition and checked off 8 min ago, and 12.0 °P 4 min ago.
 */
async function doubleWithSugar(label: string): Promise<{ batch: SBatch; r: Reading[]; sugarName: string; checkId: number }> {
  test.skip(denverAgo(30).slice(0, 10) !== today(), 'needs 30 minutes of today in Denver')
  const hop = await makeHopProduct(`${label} hop`)
  await makeHopLot(hop, '30', 30, '12')
  const sugar = await makeD65Ingredient(`${label} dextrose`, 'sugars')
  const product = await makeD65Product(sugar.id, 'Dry', 'lb', { features: { extract_fgdb: { value: '91.3' } } })
  await makeD65Lot(product, '50')
  const brand = await recipes.brand(label)
  const recipe = await recipes.recipe(brand.id, `${label} recipe`, [{ section: 'hop_dry', ingredient_id: hop.ingredient_id!, form: 'T90 Pellet', amount: 2, day: 7 }])
  const res = await ok(
    await (await apiAs('brewer1')).post(`${P}/batches`, {
      data: { brand_id: brand.id, template_id: await templateId(ALE), brew_on: today(), volume_bbl: 14, tank_ids: [], recipe_version_id: recipe.v10, turns: 2 },
    }),
    201,
  )
  const planned = (res.data as { batches: SBatch[] }).batches[0]
  made.batches.push(planned.id)
  const api = await apiAs('brewer1')
  for (const [n, og, ago] of [
    [1, '1.062', 25],
    [2, '1.059', 15],
  ] as const) {
    const base = `${P}/batches/${planned.id}/turns/${n}`
    await ok(await api.post(`${base}/start`, { data: {} }))
    for (const r of [
      { key: 'og', value: og },
      { key: 'knockout_volume', value: '7' },
      { key: 'knockout_end', at: isoAgo(ago) },
    ])
      expect([200, 201]).toContain((await api.post(`${base}/readings`, { data: r })).status())
    await ok(await api.post(`${base}/finish`, { data: {} }))
  }
  await made.checkOff(stepOf(planned, 'Brew day'), `69${Math.floor(Math.random() * 1e6)}`)
  const reading = async (gravity: string, ago: number) =>
    ok(await api.post(`${P}/batches/${planned.id}/fermentation/readings`, { data: { gravity, gravity_unit: 'plato', at: denverAgo(ago), client_id: `d69-og-${Date.now()}-${ago}` } }))
  await reading('13.0', 20)
  await reading('13.2', 12)
  const added = (await ok(await api.post(`${P}/batches/${planned.id}/fermentation/added_lines`, { data: { day: 0, section: 'sugar', product_id: product.id, amount_text: '40' } }))) as unknown as { key: string }
  await ok(await api.post(`${P}/batches/${planned.id}/fermentation/checks`, { data: { lines: [{ key: added.key }], added_at: denverAgo(8) } }))
  await reading('12.0', 4)
  const s = await screenOf(planned.id)
  const check = s.lines.find((l) => l.key === added.key)!.check!
  return { batch: await batchOf(planned.id), r: [...s.readings].sort((a, b) => a.at.localeCompare(b.at)), sugarName: sugar.name, checkId: check.id }
}

/**
 * QA fix 1 (GAP 6): one turn knocked out 25 min ago (OG 1.060), FG typed
 * 3.0 °P by API, then 40 lb of a [TEST-TEMP] dextrose added with + Add
 * addition, not checked yet (the test checks it on the screen).
 */
async function fgThenSugar(label: string): Promise<{ batch: SBatch; key: string }> {
  test.skip(denverAgo(30).slice(0, 10) !== today(), 'needs 30 minutes of today in Denver')
  const hop = await makeHopProduct(`${label} hop`)
  await makeHopLot(hop, '30', 30, '12')
  const sugar = await makeD65Ingredient(`${label} dextrose`, 'sugars')
  const product = await makeD65Product(sugar.id, 'Dry', 'lb', { features: { extract_fgdb: { value: '91.3' } } })
  await makeD65Lot(product, '50')
  const brand = await recipes.brand(label)
  const recipe = await recipes.recipe(brand.id, `${label} recipe`, [{ section: 'hop_dry', ingredient_id: hop.ingredient_id!, form: 'T90 Pellet', amount: 2, day: 7 }])
  const res = await ok(
    await (await apiAs('brewer1')).post(`${P}/batches`, {
      data: { brand_id: brand.id, template_id: await templateId(ALE), brew_on: today(), volume_bbl: 7, tank_ids: [], recipe_version_id: recipe.v10, turns: 1 },
    }),
    201,
  )
  const planned = (res.data as { batches: SBatch[] }).batches[0]
  made.batches.push(planned.id)
  const api = await apiAs('brewer1')
  const base = `${P}/batches/${planned.id}/turns/1`
  await ok(await api.post(`${base}/start`, { data: {} }))
  for (const r of [
    { key: 'og', value: '1.060' },
    { key: 'knockout_volume', value: '7' },
    { key: 'knockout_end', at: isoAgo(25) },
  ])
    expect([200, 201]).toContain((await api.post(`${base}/readings`, { data: r })).status())
  await ok(await api.post(`${base}/finish`, { data: {} }))
  await made.checkOff(stepOf(planned, 'Brew day'), `69${Math.floor(Math.random() * 1e6)}`)
  await ok(await api.post(`${P}/batches/${planned.id}/fermentation/fg`, { data: { gravity: '3.0', gravity_unit: 'plato' } }))
  const added = (await ok(await api.post(`${P}/batches/${planned.id}/fermentation/added_lines`, { data: { day: 0, section: 'sugar', product_id: product.id, amount_text: '40' } }))) as unknown as { key: string }
  return { batch: await batchOf(planned.id), key: added.key }
}

/** The API's story: ABV dips after turn 2; readings before the dextrose keep theirs; the eOG rises after it. */
function expectTheStory(s: Screen, r: Reading[]) {
  const [r1, r2, r3] = r
  const l = s.og_ledger
  expect(l.turns).toEqual([1, 2])
  expect(l.rows.map((x) => x.kind)).toEqual(['turn', 'turn', 'addition'])
  expect(l.timeline.map((x) => x.cause.kind)).toEqual(['turn', 'turn', 'addition'])
  const [afterT1, afterT2, afterSugar] = l.timeline
  expect(r1.eog).toBeCloseTo(afterT1.eog!, 6)
  expect(r2.eog).toBeCloseTo(afterT2.eog!, 6)
  expect(r3.eog).toBeCloseTo(afterSugar.eog!, 6)
  expect(afterT2.og!).toBeLessThan(afterT1.og!)
  expect(r2.abv!).toBeLessThan(r1.abv!)
  expect(afterSugar.eog!).toBeGreaterThan(afterSugar.og!)
  expect(s.targets.batch.og).toBeCloseTo(afterSugar.og!, 6)
  expect(s.targets.batch.eog).toBeCloseTo(afterSugar.eog!, 6)
  expect(s.targets.batch.volume).toBeCloseTo(14, 6)
}

async function openLedger(page: Page) {
  const tip = page.getByTestId('ferm-targets-tip')
  await tip.click()
  await expect(page.getByTestId('og-ledger')).toBeVisible()
}

async function expectLedger(page: Page, checkId: number) {
  const ledger = page.getByTestId('og-ledger')
  for (const k of ['t1', 't2', `a${checkId}`, 'blend', 'eog']) await expect(ledger.getByTestId(`og-ledger-${k}`)).toBeVisible()
  await expect(ledger.getByTestId('og-ledger-t1')).toContainText('Turn 1 knockout')
  await expect(ledger.getByTestId(`og-ledger-a${checkId}`)).toContainText('40 lb')
  await expect(ledger.getByTestId('og-ledger-blend')).toContainText('14 bbl')
}

test.describe('desktop (1440 × 900, brewer1)', () => {
  test.use({ storageState: authFile('brewer1'), viewport: { width: 1440, height: 900 } })

  test('QA fix 1: Set FG, then check a dextrose: the stored ABV stays; the FG box and the Summary say ABV now', async ({ page }) => {
    const { batch, key } = await fgThenSugar('D69 OG fg first')
    const before = await screenOf(batch.id)
    expect(before.fg!.abv_now ?? null).toBeNull()
    await page.goto(url(batch.id))
    await expect(page.getByTestId('ferm-fg-abv-now')).toHaveCount(0)
    const stage = page.getByTestId('ferm-stage-day-0')
    if ((await stage.getAttribute('data-open')) !== 'true') await page.getByTestId('ferm-stage-day-0-toggle').click()
    await page.getByTestId(`ferm-line-${key}-tick`).waitFor()
    await page.getByTestId('ferm-group-0-fermentables-check').click()
    await expect(page.getByTestId(`ferm-line-${key}-done`)).toBeVisible()
    const after = await screenOf(batch.id)
    expect(after.fg!.abv).toBe(before.fg!.abv)
    expect(after.fg!.abv_now!).toBeGreaterThan(Number(before.fg!.abv))
    await expect(page.getByTestId('ferm-fg-abv-now')).toHaveText(`ABV now ${after.fg!.abv_now!.toFixed(1)} % · Change… to update`)
    await page.goto(`/batches/${batch.id}`)
    await expect(page.getByTestId('batch-summary-abv-now')).toHaveText(`ABV now ${after.fg!.abv_now!.toFixed(1)} %`)
  })

  test('This batch: OG "turns 1–2", eOG "+ … day 0", the ledger on hover; each reading on the eOG then', async ({ page }) => {
    const { batch, r, checkId } = await doubleWithSugar('D69 OG desk')
    const s = await screenOf(batch.id)
    expectTheStory(s, r)

    await page.goto(url(batch.id))
    await expect(page.getByTestId('ferm-targets')).toHaveAttribute('data-open', 'true')
    const og = page.getByTestId('ferm-targets-batch-og')
    await expect(og).toContainText(`${s.targets.batch.og!.toFixed(1)} °P`)
    await expect(og).toContainText('turns 1–2')
    const eog = page.getByTestId('ferm-targets-batch-eog')
    await expect(eog).toContainText(`${s.targets.batch.eog!.toFixed(1)} °P`)
    await expect(eog).toContainText(/\+ .*dextrose.* day 0/)
    await expect(page.getByTestId('ferm-targets-batch-volume')).toHaveText('14 bbl')

    await page.getByTestId('ferm-targets-tip').hover()
    await expect(page.getByTestId('og-ledger')).toBeVisible()
    await expectLedger(page, checkId)
    await shot(page, 'og-targets-desktop')
    await page.mouse.move(0, 0)

    // Each reading's ABV on the eOG in force then (the dip after turn 2); turn 2's knockout sits at its time, between the readings.
    for (const x of r) await expect(page.getByTestId(`ferm-reading-${x.id}`)).toContainText(`${x.abv!.toFixed(1)} %`)
    const order = await page.getByTestId(/^ferm-(reading|knockout)-\d+$/).evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')))
    expect(order).toEqual([`ferm-reading-${r[2].id}`, `ferm-reading-${r[1].id}`, 'ferm-knockout-2', `ferm-reading-${r[0].id}`, 'ferm-knockout-1'])
    await expect(page.getByTestId('ferm-knockout-2')).toContainText(/\d+\/\d+ \d\d:\d\d/)
    await page.getByTestId('ferm-stage-readings').scrollIntoViewIfNeeded()
    await shot(page, 'og-readings-desktop')
  })
})

test.describe('tablet (800 × 1154, the brewhouse device)', () => {
  test.use({ storageState: authFile('breweryDevice'), viewport: { width: 800, height: 1154 } })

  test('Targets minimized: the line names the dextrose; open, tap the OG for the ledger; readings on the eOG then', async ({ page }) => {
    const { batch, r, checkId, sugarName } = await doubleWithSugar('D69 OG tablet')
    const s = await screenOf(batch.id)
    expectTheStory(s, r)
    await page.goto(url(batch.id))
    await expect(page.getByTestId('ferm-header')).toHaveAttribute('data-layout', 'tablet')
    await expect(page.getByTestId('ferm-targets')).toHaveAttribute('data-open', 'false')
    await expect(page.getByTestId('ferm-targets-line')).toContainText(`(with 40 lb ${sugarName.charAt(0).toLowerCase()}${sugarName.slice(1)})`)
    await page.getByTestId('ferm-targets-toggle').click()
    await expect(page.getByTestId('ferm-targets-batch-og')).toContainText('turns 1–2')
    await openLedger(page)
    await expectLedger(page, checkId)
    await shot(page, 'og-targets-tablet')
    await page.keyboard.press('Escape')
    for (const x of r) await expect(page.getByTestId(`ferm-reading-${x.id}`)).toContainText(`${x.abv!.toFixed(1)} %`)
    await page.getByTestId('ferm-stage-readings').scrollIntoViewIfNeeded()
    await shot(page, 'og-readings-tablet')
  })
})

test.describe('phone (360 × 780)', () => {
  test.use({ storageState: authFile('brewer1'), viewport: { width: 360, height: 780 } })

  test('Targets sideways: This batch OG and eOG notes; tap the OG for the ledger; reading cards; no sideways scroll', async ({ page }) => {
    const { batch, r, checkId } = await doubleWithSugar('D69 OG phone')
    const s = await screenOf(batch.id)
    expectTheStory(s, r)
    await page.goto(url(batch.id))
    await expect(page.getByTestId('ferm-header')).toHaveAttribute('data-layout', 'phone')
    await page.getByTestId('ferm-targets-toggle').click()
    await expect(page.getByTestId('ferm-targets-batch-og')).toContainText('turns 1–2')
    await expect(page.getByTestId('ferm-targets-batch-eog')).toContainText('day 0')
    await openLedger(page)
    await expectLedger(page, checkId)
    // Lead decisions 5.1, item 1: the open note fits the screen (no sideways scroll).
    await expect(page.getByTestId('og-ledger')).toHaveAttribute('data-compact', 'true')
    await expectNoSidewaysScroll(page)
    const box = (await page.getByTestId('og-ledger').boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(360)
    await shot(page, 'og-targets-phone')
    await page.getByTestId('ferm-targets-toggle').click()
    await expect(page.getByTestId('ferm-readings-cards')).toBeVisible()
    for (const x of r) await expect(page.getByTestId(`ferm-reading-${x.id}`)).toContainText(`${x.abv!.toFixed(1)} %`)
    await expectNoSidewaysScroll(page)
    await page.getByTestId('ferm-stage-readings').scrollIntoViewIfNeeded()
    await shot(page, 'og-readings-phone')
  })
})
