import { test, expect, type Page } from '@playwright/test'
import { authFile } from '../../config/test-env'
import { apiAs } from './helpers'
import { Made, addDays, batchOf, stepOf, templateId, today, type SBatch } from './schedule'
import { NeedRecipes } from './need'
import { enterCode, firstName, retireCoded, staffWithCode, type Coded } from './device'
import { cleanupIngredients, expectNoSidewaysScroll, makeD65Ingredient, makeD65Lot, makeD65Product, makeHopLot, makeHopProduct } from '../ingredients/helpers'

// D69 Stop 6 (spec §9, §4.3, §14 "Batch page and Edit Batch" and "Notes";
// decisions 33, 34, 36, 42; L16, L19; lead decisions 5_2 #1):
//   * the batch page Summary: Phase, OG from the ledger (a tap opens it),
//     eOG "+ … day 0", FG "Not set · latest", ABV and Attenuation "on
//     latest", Next; the Fermentation section after Turns (phase, latest
//     reading, FG, Due, counts, Open Fermentation); Yeast and Log side by
//     side on a wide screen; the Log in the Fermentation screen's words;
//   * Edit Batch without the seven typed fields; an older batch's typed
//     values read-only ("Typed before D69"); a PUT with actual_fg: 422 with
//     a sentence; before Brew day: nothing fermenting yet;
//   * + Add note on the Log stage: the brewhouse device with a staff code,
//     the note on the Log stage and the batch page's Log, the readings
//     unchanged;
//   * at 1440, 800 × 1154 (the brewhouse device) and 360 × 780.
// Worker-safe (D71): each test's own [TEST-TEMP] products, lots, brand,
// recipe, batch and staff; clean-up by exact id (as d69-og).

const P = '/api/production'
const ALE = '[SEED] Standard ale'
const recipes = new NeedRecipes()
const made = new Made()
const coded: Coded[] = []

interface LogRow {
  source: string
  id: number
  kind: string
  text: string | null
  text_sg?: string | null
}
interface PageBody {
  summary: { og: number | null; eog: number | null; fg: number | null; abv: number | null; attenuation: number | null; fg_latest: boolean; phase: string | null; day: number | null; next: { name: string }[] }
  fermentation: { state: string; counts: { readings: number } }
  log: LogRow[]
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
      for (const l of ((await res.json()).data as { lines?: { check: { id: number; lock_version: number } | null }[] }).lines ?? []) {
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
    await retireCoded(coded.splice(0))
  }
})

const ok = async (res: Awaited<ReturnType<Awaited<ReturnType<typeof apiAs>>['get']>>, status = 200) => {
  expect(res.status(), await res.text()).toBe(status)
  return (await res.json()) as { data: unknown }
}

const fermUrl = (id: number) => `/brewery/batches/${id}/fermentation`
const pageOf = async (id: number) => (await ok(await (await apiAs('brewer1')).get(`${P}/batches/${id}/page`))).data as PageBody
const fermLogOf = async (id: number) => ((await ok(await (await apiAs('brewer1')).get(`${P}/batches/${id}/fermentation`))).data as { log: LogRow[] }).log
const shot = (page: Page, name: string) => page.screenshot({ path: test.info().outputPath(`${name}.png`), fullPage: true })

/** Denver wall clock `minutes` ago, "YYYY-MM-DD HH:MM". */
function denverAgo(minutes: number): string {
  const d = new Date(Date.now() - minutes * 60_000)
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Denver', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d)
  const p = Object.fromEntries(parts.map((x) => [x.type, x.value]))
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`
}
const isoAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString()

/**
 * A double batch brewed today by API: turns 1 and 2 knocked out 25 and 15
 * min ago (OG 1.062, 1.059; 7 bbl each), Brew day checked off, a reading of
 * 13.0 °P 10 min ago, 40 lb of a [TEST-TEMP] dextrose (91.3 %) added with +
 * Add addition and checked 8 min ago, and 12.0 °P at 68°F 4 min ago.
 */
async function fermenting(label: string, withHop = false): Promise<SBatch> {
  test.skip(denverAgo(30).slice(0, 10) !== today(), 'needs 30 minutes of today in Denver')
  const sugar = await makeD65Ingredient(`${label} dextrose`, 'sugars')
  const product = await makeD65Product(sugar.id, 'Dry', 'lb', { features: { extract_fgdb: { value: '91.3' } } })
  await makeD65Lot(product, '50')
  const brand = await recipes.brand(label)
  // QA fix 1 (GAP 7): a dry hop on day 7, 2 lb a turn, for the Recipe's Used.
  const hop = withHop ? await makeHopProduct(`${label} hop`) : null
  if (hop) await makeHopLot(hop, '30', 30, '12')
  const recipe = await recipes.recipe(brand.id, `${label} recipe`, hop ? [{ section: 'hop_dry', ingredient_id: hop.ingredient_id!, form: 'T90 Pellet', amount: 2, day: 7 }] : [])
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
  const reading = async (gravity: string, ago: number, temp?: string) =>
    ok(await api.post(`${P}/batches/${planned.id}/fermentation/readings`, { data: { gravity, gravity_unit: 'plato', temp_f: temp, at: denverAgo(ago), client_id: `d69-page-${Date.now()}-${ago}` } }))
  await reading('13.0', 10)
  const added = (await ok(await api.post(`${P}/batches/${planned.id}/fermentation/added_lines`, { data: { day: 0, section: 'sugar', product_id: product.id, amount_text: '40' } }))) as unknown as { key: string }
  await ok(await api.post(`${P}/batches/${planned.id}/fermentation/checks`, { data: { lines: [{ key: added.key }], added_at: denverAgo(8) } }))
  await reading('12.0', 4, '68')
  return batchOf(planned.id)
}

/** The batch page's Summary and section, in the API's numbers (°P viewer). */
async function expectSummary(page: Page, id: number) {
  const body = await pageOf(id)
  const s = body.summary
  expect(s.og).not.toBeNull()
  expect(s.eog!).toBeGreaterThan(s.og!)
  expect(s.fg_latest).toBe(true)
  const sum = page.getByTestId('batch-page-summary')
  await expect(sum.getByTestId('batch-summary-og')).toContainText('OG (2 turns blended)')
  await expect(sum.getByTestId('batch-summary-og')).toContainText(`${s.og!.toFixed(1)} °P`)
  await expect(sum.getByTestId('batch-summary-eog')).toContainText(`${s.eog!.toFixed(1)} °P`)
  await expect(sum.getByTestId('batch-summary-eog-note')).toContainText(/\+ .*dextrose.* day 0/)
  await expect(sum.getByTestId('batch-summary-volume')).toContainText('14 bbl')
  await expect(sum.getByTestId('batch-summary-fg')).toHaveText(/^FGNot set · latest 12\.0 °P$/)
  await expect(sum.getByTestId('batch-summary-abv')).toHaveText(new RegExp(`^Actual ABV${s.abv!.toFixed(1).replace('.', '\\.')} % on latest$`))
  await expect(sum.getByTestId('batch-summary-attenuation')).toHaveText(new RegExp(`^Attenuation${s.attenuation} % on latest$`))
  await expect(sum.getByTestId('batch-summary-phase')).toContainText('day 0')
  await expect(sum.getByTestId('batch-summary-next')).toContainText(s.next[0].name)

  const f = page.getByTestId('batch-page-ferm')
  await expect(f).toHaveAttribute('data-state', 'fermenting')
  await expect(f.getByTestId('batch-ferm-phase')).toContainText(/day 0 of \d+/)
  await expect(f.getByTestId('batch-ferm-latest')).toHaveText(/^Latest reading12\.0 °P · 68°F · today \d\d:\d\d$/)
  await expect(f.getByTestId('batch-ferm-fg')).toContainText('Not set')
  await expect(f.getByTestId('batch-ferm-counts')).toContainText('1 of 1 addition day done · 2 readings')
  await expect(f.getByTestId('batch-page-fermentation')).toHaveAttribute('href', fermUrl(id))
  return body
}

/** The Log in the Fermentation screen's words (L19): each of its entries, the same sentence on the batch page. */
async function expectOneLog(page: Page, id: number) {
  const stage = await fermLogOf(id)
  const log = (await pageOf(id)).log
  for (const e of stage) {
    const p = log.find((x) => x.source === e.source && x.id === e.id && x.kind === e.kind)
    expect(p, `${e.source} ${e.kind}`).toBeTruthy()
    expect(p!.text).toBe(e.text)
  }
  // Lead decisions 6_1 #3: the dextrose (no manufacturer) without the library's "· None".
  for (const e of [...stage, ...log]) expect(e.text ?? '', `${e.source} ${e.kind}`).not.toContain('· None')
  expect(stage.find((e) => e.kind === 'ferm_checked')?.text).toMatch(/^Checked .*dextrose \S+ Dry: 40 lb/)
  const eog = stage.find((e) => e.kind === 'eog_changed')!
  expect(eog.text).toMatch(/^eOG \d+\.\d → \d+\.\d °P · .*dextrose.* day 0$/i)
  await expect(page.getByTestId('batch-page-log').getByTestId('batch-log-text').filter({ hasText: eog.text! })).toHaveCount(1)
}

test.describe('desktop (1440 × 900, brewer1)', () => {
  test.use({ storageState: authFile('brewer1'), viewport: { width: 1440, height: 900 } })

  test('the Summary from the ledger, the Fermentation section after Turns, Yeast and Log side by side, one Log', async ({ page }) => {
    const b = await fermenting('D69 Page desk')
    await page.goto(`/batches/${b.id}`)
    await expectSummary(page, b.id)

    // The OG opens the ledger: each knockout, the dextrose, Blended and eOG.
    await page.getByTestId('batch-summary-og-open').click()
    const ledger = page.getByTestId('batch-og-ledger')
    for (const k of ['t1', 't2', 'blend', 'eog']) await expect(ledger.getByTestId(`batch-og-ledger-${k}`)).toBeVisible()
    await expect(ledger.getByTestId('batch-og-ledger-blend')).toContainText('14 bbl')
    await shot(page, 'batch-page-ledger-desktop')
    await page.keyboard.press('Escape')
    await expect(ledger).toBeHidden()

    // The section comes after Turns; Yeast and Log share a row.
    const turnsBox = (await page.getByTestId('batch-page-turns').boundingBox())!
    const fermBox = (await page.getByTestId('batch-page-ferm').boundingBox())!
    expect(fermBox.y).toBeGreaterThan(turnsBox.y)
    const logBox = (await page.getByTestId('batch-page-log').boundingBox())!
    const yeastBox = (await page.getByTestId('batch-yeast').boundingBox())!
    expect(Math.abs(logBox.y - yeastBox.y)).toBeLessThan(40)
    expect(logBox.x).toBeGreaterThan(yeastBox.x + yeastBox.width - 1)

    await expectOneLog(page, b.id)
    await page.getByTestId('batch-page-summary').scrollIntoViewIfNeeded()
    await shot(page, 'batch-page-desktop')

    // Open Fermentation; the Log stage has + Add note at the top.
    await page.getByTestId('batch-page-fermentation').click()
    await expect(page).toHaveURL(new RegExp(`${fermUrl(b.id)}$`))
    await page.getByTestId('ferm-stage-log-toggle').click()
    await expect(page.getByTestId('ferm-stage-log-content').getByTestId('ferm-add-note')).toBeVisible()
    await page.getByTestId('ferm-add-note').click()
    await page.getByTestId('ferm-note-text').fill('[TEST-TEMP] Krausen high')
    await page.getByTestId('ferm-note-dialog').getByRole('button', { name: 'Add note' }).click()
    await expect(page.getByTestId('ferm-note-dialog')).toBeHidden()
    await expect(page.getByTestId('ferm-log-entry').filter({ hasText: '[TEST-TEMP] Krausen high' })).toHaveCount(1)
    await shot(page, 'ferm-log-desktop')
  })

  test('QA fix 1 (GAP 7): Recipe Used shows a dry hop and an addition checked on the Fermentation screen', async ({ page }) => {
    const b = await fermenting('D69 Page used', true)
    const api = await apiAs('brewer1')
    const screen = (await ok(await api.get(`${P}/batches/${b.id}/fermentation`))).data as { lines: { key: string; kind: string; check: unknown }[] }
    const hop = screen.lines.find((l) => l.kind === 'dry_hop' && !l.check)!
    await ok(await api.post(`${P}/batches/${b.id}/fermentation/checks`, { data: { lines: [{ key: hop.key }] } }))
    await page.goto(`/batches/${b.id}`)
    const lines = page.getByTestId('batch-page-line')
    const hopRow = lines.filter({ has: page.getByTestId('batch-page-line-name').getByText(/D69 Page used hop/) })
    await expect(hopRow.getByTestId('batch-page-line-planned')).toHaveText('4 lb')
    await expect(hopRow.getByTestId('batch-page-line-used')).toHaveText('4 lb')
    const sugarRow = lines.filter({ has: page.getByTestId('batch-page-line-name').getByText(/D69 Page used dextrose/) })
    await expect(sugarRow.getByTestId('batch-page-line-added')).toBeVisible()
    await expect(sugarRow.getByTestId('batch-page-line-used')).toHaveText('40 lb')
  })

  test('QA fix 3 (GAP 24): a split parent’s Recipe table keeps a + Add addition checked before the split; its Fermentation screen shows it read-only', async ({ page }) => {
    const b = await fermenting('D69 Page split', true)
    const api = await apiAs('brewer1')
    const sugarKey = ((await ok(await api.get(`${P}/batches/${b.id}/fermentation`))).data as { lines: { key: string; kind: string; check: unknown }[] }).lines.find((l) => l.kind === 'other' && l.check)!.key
    const [t1, t2] = [await made.tank('FV69P'), await made.tank('Q69P')]
    const split = await api.post(`${P}/batches/${b.id}/split`, { data: { due_on: addDays(today(), 1), parts: [{ tank_id: t1.id, volume_bbl: 7 }, { tank_id: t2.id, volume_bbl: 7 }] } })
    expect(split.status(), await split.text()).toBe(201)

    await page.goto(`/batches/${b.id}`)
    const sugarRow = page.getByTestId('batch-page-line').filter({ has: page.getByTestId('batch-page-line-name').getByText(/D69 Page split dextrose/) })
    await expect(sugarRow.getByTestId('batch-page-line-added')).toBeVisible()
    await expect(sugarRow.getByTestId('batch-page-line-planned')).toHaveText('40 lb')
    await expect(sugarRow.getByTestId('batch-page-line-used')).toHaveText('40 lb')

    await page.goto(fermUrl(b.id))
    await expect(page.getByTestId(`ferm-line-${sugarKey}`)).toBeVisible()
    await expect(page.getByTestId(`ferm-line-${sugarKey}-menu`)).toHaveCount(0)
  })

  test('QA fix 4: split past an overdue dry hop: the part’s line says it’s before the split and offers no + Add to the Gantt', async ({ page }) => {
    // Brewed 9 days back with a day 7 dry hop (its FDH overdue), split today: the FDH stays on the parent (D48).
    const hop = await makeHopProduct('D69 Page overdue hop')
    await makeHopLot(hop, '30', 30, '12')
    const brand = await recipes.brand('D69 Page overdue')
    const recipe = await recipes.recipe(brand.id, 'D69 Page overdue recipe', [{ section: 'hop_dry', ingredient_id: hop.ingredient_id!, form: 'T90 Pellet', amount: 2, day: 7 }])
    const api = await apiAs('brewer1')
    const res = await ok(
      await api.post(`${P}/batches`, {
        data: { brand_id: brand.id, template_id: await templateId(ALE), brew_on: addDays(today(), -9), volume_bbl: 7, tank_ids: [], recipe_version_id: recipe.v10, turns: 1 },
      }),
      201,
    )
    const planned = (res.data as { batches: SBatch[] }).batches[0]
    made.batches.push(planned.id)
    const base = `${P}/batches/${planned.id}/turns/1`
    await ok(await api.post(`${base}/start`, { data: {} }))
    for (const r of [
      { key: 'og', value: '1.060' },
      { key: 'knockout_volume', value: '7' },
    ])
      expect([200, 201]).toContain((await api.post(`${base}/readings`, { data: r })).status())
    await ok(await api.post(`${base}/finish`, { data: {} }))
    await made.checkOff(stepOf(planned, 'Brew day'), `69${Math.floor(Math.random() * 1e6)}`)
    const [t1, t2] = [await made.tank('FV69O'), await made.tank('Q69O')]
    const split = await api.post(`${P}/batches/${planned.id}/split`, { data: { due_on: today(), parts: [{ tank_id: t1.id, volume_bbl: 3.5 }, { tank_id: t2.id, volume_bbl: 3.5 }] } })
    expect(split.status(), await split.text()).toBe(201)
    const part = ((await ok(await api.get(`${P}/batches/${planned.id}/fermentation`))).data as { batch: { parts: { id: number }[] } }).batch.parts[0]

    const screen = (await ok(await api.get(`${P}/batches/${part.id}/fermentation`))).data as { batch: { part: { parent_label: string } }; lines: { kind: string; step_id: number | null; before_split: { parent_step: string | null; parent_step_done: boolean } | null }[] }
    const hopLine = screen.lines.find((l) => l.kind === 'dry_hop')!
    expect(hopLine.step_id).toBeNull()
    expect(hopLine.before_split).toMatchObject({ parent_step_done: false })
    expect(hopLine.before_split!.parent_step).not.toBeNull()

    await page.goto(fermUrl(part.id))
    const group = page.getByTestId('ferm-group-7-dry_hop')
    const stage = page.getByTestId('ferm-stage-day-7')
    if ((await stage.getAttribute('data-open')) !== 'true') await page.getByTestId('ferm-stage-day-7-toggle').click()
    await expect(group.getByTestId('ferm-group-7-dry_hop-not-on-gantt')).toBeVisible()
    await expect(group.getByTestId('ferm-group-7-dry_hop-before-split')).toHaveText(`Before the split (${Number(today().slice(5, 7))}/${Number(today().slice(8, 10))}) · ${screen.batch.part.parent_label}'s ${hopLine.before_split!.parent_step} is still open`)
    // Failed before: + Add to the Gantt was offered, and the API refused it ("A step can't come before the split.").
    await expect(group.getByTestId('ferm-group-7-dry_hop-add-to-gantt')).toHaveCount(0)
  })

  test('6_1 #1: the Batches list and the Dashboard: OG from the ledger, FG and ABV once Set FG, Ferm Start day 0', async ({ page }) => {
    const b = await fermenting('D69 Page list')
    const api = await apiAs('brewer1')
    const label = ((await ok(await api.get('/api/batches'))).data as { id: number; label: string }[]).find((x) => x.id === b.id)!.label
    const og = (await pageOf(b.id)).summary.og!
    const row = page.getByRole('row').filter({ hasText: label })
    const cell = (f: string) => row.locator(`[data-field="${f}"]`)

    await page.goto('/batches')
    await page.getByPlaceholder('Search...').fill(label)
    await expect(cell('list_og')).toHaveText(`${og.toFixed(1)} °P`)
    await expect(cell('list_fg')).toHaveText('')
    await expect(cell('list_abv')).toHaveText('')
    await expect(cell('list_ferm_start')).toHaveText(today())
    for (const h of ['OG', 'FG', 'Actual ABV', 'Listed ABV', 'Ferm Start']) await expect(page.getByRole('columnheader', { name: h, exact: true })).toBeVisible()

    await ok(await api.post(`${P}/batches/${b.id}/fermentation/fg`, { data: { gravity: '3.0', gravity_unit: 'plato' } }))
    const abv = (await pageOf(b.id)).summary.abv!
    await page.reload()
    await page.getByPlaceholder('Search...').fill(label)
    await expect(cell('list_fg')).toHaveText('3.0 °P')
    await expect(cell('list_abv')).toHaveText(`${abv.toFixed(1)} %`)
    await shot(page, 'batches-list-desktop')

    await page.goto('/brewery')
    await expect(cell('list_og')).toHaveText(`${og.toFixed(1)} °P`)
    await expect(cell('list_ferm_start')).toHaveText(today())
    await row.scrollIntoViewIfNeeded()
    await shot(page, 'brewery-dashboard-desktop')
  })

  test('QA fix 3 (GAP 25): no knockout start typed: the list’s and Dashboard’s Ferm Start is the screen’s day 0', async ({ page }) => {
    // Brewed 7 days back with its knockout OG and volume typed today, Knockout start and end left empty.
    const brand = await recipes.brand('D69 Page gap25')
    const recipe = await recipes.recipe(brand.id, 'D69 Page gap25 recipe', [])
    const api = await apiAs('brewer1')
    const res = await ok(
      await api.post(`${P}/batches`, {
        data: { brand_id: brand.id, template_id: await templateId(ALE), brew_on: addDays(today(), -7), volume_bbl: 7, tank_ids: [], recipe_version_id: recipe.v10, turns: 1 },
      }),
      201,
    )
    const planned = (res.data as { batches: SBatch[] }).batches[0]
    made.batches.push(planned.id)
    const base = `${P}/batches/${planned.id}/turns/1`
    await ok(await api.post(`${base}/start`, { data: {} }))
    for (const r of [
      { key: 'og', value: '1.060' },
      { key: 'knockout_volume', value: '7' },
    ])
      expect([200, 201]).toContain((await api.post(`${base}/readings`, { data: r })).status())
    await ok(await api.post(`${base}/finish`, { data: {} }))
    await made.checkOff(stepOf(planned, 'Brew day'), `69${Math.floor(Math.random() * 1e6)}`)
    const label = ((await ok(await api.get('/api/batches'))).data as { id: number; label: string }[]).find((x) => x.id === planned.id)!.label

    await page.goto(fermUrl(planned.id))
    await expect(page.getByTestId('ferm-subtitle')).toContainText('Day 7 (')
    const day0 = addDays(today(), -7)

    // QA fix 4 (GAP 27): the knockout row is day 0 ("Brew"), dated the brew day with no time, and the
    // chart plots it at day 0 (it was dated, and plotted, when the OG was typed: today, day 7).
    const stage = page.getByTestId('ferm-stage-readings')
    if ((await stage.getAttribute('data-open')) !== 'true') await page.getByTestId('ferm-stage-readings-toggle').click()
    const ko = page.getByTestId('ferm-knockout-1')
    const [, m, d] = day0.split('-').map(Number)
    // The row's cells run together: "Brew", the date, then the OG (1.060 SG = 14.7 °P).
    await expect(ko).toContainText(new RegExp(`^Brew${m}/${d}(14\\.7 °P|1\\.060)`))
    await expect(ko).not.toContainText(/\d:\d\d/)
    await expect(page.getByTestId('ferm-chart-point')).toHaveCount(1)
    await page.getByTestId('ferm-chart-point').hover()
    await expect(page.getByTestId('ferm-chart-tooltip')).toContainText('Day 0 · Turn 1 knockout')

    const row = page.getByRole('row').filter({ hasText: label })
    const cell = (f: string) => row.locator(`[data-field="${f}"]`)
    await page.goto('/batches')
    await page.getByPlaceholder('Search...').fill(label)
    await expect(cell('list_ferm_start')).toHaveText(day0)
    await page.goto('/brewery')
    await expect(cell('list_ferm_start')).toHaveText(day0)
  })

  test('Edit Batch without the seven fields; an older batch’s typed values read-only; a PUT with actual_fg is refused; not fermenting yet', async ({ page }) => {
    const brand = await made.brand('D69 Edit Batch')
    const b = await made.plan({ brand_id: brand.id, template: ALE, brew_on: addDays(today(), 12) })

    // The API refuses a changed value with a sentence (an old cached dialog's echo of nulls passes).
    const api = await apiAs('brewer1')
    const refused = await api.put(`/api/batches/${b.id}`, { data: { actual_fg: '1.012' } })
    expect(refused.status()).toBe(422)
    expect(((await refused.json()) as { errors: { base: string[] } }).errors.base[0]).toBe("Actual FG comes from Set FG on the Fermentation screen now, so it can't be typed here.")
    await ok(await api.put(`/api/batches/${b.id}`, { data: { actual_fg: null, ferm_temp: null } }))

    // An older batch typed before D69 (prod's): its values come with the page.
    await page.route(`**${P}/batches/${b.id}/page`, async (route) => {
      const res = await route.fetch()
      const json = (await res.json()) as { data: { typed: Record<string, string> } }
      json.data.typed = { actual_fg: '1.012', ferm_temp: '66' }
      await route.fulfill({ response: res, json })
    })
    await page.goto(`/batches/${b.id}`)
    await expect(page.getByTestId('batch-typed-before')).toContainText('Typed before D69')
    await expect(page.getByTestId('batch-typed-before')).toContainText('Actual FG 1.012 · Ferm Temp 66°F')
    await expect(page.getByTestId('batch-page-ferm')).toHaveAttribute('data-state', 'not_yet')
    await expect(page.getByTestId('batch-ferm-not-yet')).toHaveText('Nothing is fermenting yet: the Fermentation screen opens once Brew day is checked off.')
    await expect(page.getByTestId('batch-page-fermentation')).toHaveCount(0)
    await expect(page.getByTestId('batch-summary-next')).toContainText(/Brew day \w{3} \d+\/\d+/)

    await page.getByTestId('batch-page-edit').click()
    const d = page.getByTestId('batch-form')
    await expect(d.getByRole('combobox', { name: 'Status' })).toBeVisible()
    for (const label of ['Actual OG', 'Actual FG', 'Actual ABV', 'Actual Volume', 'Ferm Start Date', 'Ferm End Date', 'Ferm Temp']) await expect(d.getByLabel(label, { exact: true })).toHaveCount(0)
    await expect(d.getByTestId('batch-form-from-elsewhere')).toContainText('FG and ABV from Set FG')
    await shot(page, 'edit-batch-desktop')
    // D74 (Stop 6c): no "route.fetch: Test ended" from a read still in flight.
    await page.unrouteAll({ behavior: 'ignoreErrors' })
  })
})

test.describe('tablet (800 × 1154, the brewhouse device)', () => {
  test.use({ storageState: authFile('breweryDevice'), viewport: { width: 800, height: 1154 } })

  test('§14 Notes: Log → + Add note with a staff code → on the Log stage and the batch page’s Log; the readings unchanged; 48 px', async ({ page }) => {
    const b = await fermenting('D69 Page device')
    const staff = await staffWithCode('D69 Note')
    coded.push(staff)
    const readings = (await pageOf(b.id)).fermentation.counts.readings
    await page.goto(fermUrl(b.id))
    await expect(page.getByTestId('ferm-header')).toHaveAttribute('data-layout', 'tablet')
    await page.getByTestId('ferm-stage-log-toggle').click()
    const add = page.getByTestId('ferm-add-note')
    expect((await add.boundingBox())!.height).toBeGreaterThanOrEqual(48)
    await add.click()
    await page.getByTestId('ferm-note-text').fill('[TEST-TEMP] Krausen fell, smells clean')
    await page.getByTestId('ferm-note-dialog').getByRole('button', { name: 'Add note' }).click()
    await enterCode(page, staff.code)
    await expect(page.getByTestId('ferm-note-dialog')).toBeHidden()
    await expect(page.getByTestId('acting-banner')).toContainText(firstName(staff))
    const entry = page.getByTestId('ferm-log-entry').filter({ hasText: '[TEST-TEMP] Krausen fell, smells clean' })
    await expect(entry).toHaveCount(1)
    // Saved at "now": the newest entry, above what was logged before it.
    expect((await page.getByTestId('ferm-log-entry').allTextContents())[0]).toContain('[TEST-TEMP] Krausen fell, smells clean')
    await expect(entry).toContainText(`${staff.person.name} on `)
    await page.getByTestId('ferm-stage-log').scrollIntoViewIfNeeded()
    await shot(page, 'ferm-log-tablet')

    // The same entry on the batch page's Log; never a reading.
    const body = await pageOf(b.id)
    expect(body.fermentation.counts.readings).toBe(readings)
    const note = body.log.filter((e) => e.source === 'note')
    expect(note.map((e) => e.text)).toEqual(['[TEST-TEMP] Krausen fell, smells clean'])
    await page.goto(`/batches/${b.id}`)
    await expectSummary(page, b.id)
    await expect(page.getByTestId('batch-page-log').getByTestId('batch-log-text').filter({ hasText: '[TEST-TEMP] Krausen fell, smells clean' })).toHaveCount(1)
    await expectNoSidewaysScroll(page)
    // Lead decisions 6_1 #2: the Turns table fits its card at 800 (no scroll inside it), its buttons whole.
    const turns = page.getByTestId('batch-page-turns')
    const fit = await turns.evaluate((t) => ({ scroll: t.parentElement!.scrollWidth, client: t.parentElement!.clientWidth }))
    expect(fit.scroll, 'Turns card scrollWidth vs clientWidth').toBeLessThanOrEqual(fit.client)
    for (const id of ['batch-page-turn-brew-1', 'batch-page-turn-brew-log-1']) {
      const box = (await page.getByTestId(id).boundingBox())!
      expect(box.x + box.width, id).toBeLessThanOrEqual(800)
    }
    await expect(page.getByTestId('batch-page-turn-brewer-1')).toBeHidden()
    await page.getByTestId('batch-page-turns').scrollIntoViewIfNeeded()
    await shot(page, 'batch-page-tablet')
  })
})

test.describe('phone (360 × 780)', () => {
  test.use({ storageState: authFile('brewer1'), viewport: { width: 360, height: 780 } })

  test('the Summary and section fit; the ledger opens on a tap and fits; + Add note on the Log stage', async ({ page }) => {
    const b = await fermenting('D69 Page phone')
    await page.goto(`/batches/${b.id}`)
    await expectSummary(page, b.id)
    await expectNoSidewaysScroll(page)
    await page.getByTestId('batch-page-ferm').scrollIntoViewIfNeeded()
    await shot(page, 'batch-page-phone')
    await page.getByTestId('batch-summary-og-open').click()
    const ledger = page.getByTestId('batch-og-ledger')
    await expect(ledger).toHaveAttribute('data-compact', 'true')
    const box = (await ledger.boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(360)
    await page.keyboard.press('Escape')

    await page.goto(fermUrl(b.id))
    await expect(page.getByTestId('ferm-header')).toHaveAttribute('data-layout', 'phone')
    await page.getByTestId('ferm-stage-log-toggle').click()
    await page.getByTestId('ferm-add-note').click()
    await page.getByTestId('ferm-note-text').fill('[TEST-TEMP] Smells of pear')
    await page.getByTestId('ferm-note-dialog').getByRole('button', { name: 'Add note' }).click()
    await expect(page.getByTestId('ferm-note-dialog')).toBeHidden()
    await expect(page.getByTestId('ferm-log-entry').filter({ hasText: '[TEST-TEMP] Smells of pear' })).toHaveCount(1)
    await expectNoSidewaysScroll(page)
    await page.getByTestId('ferm-stage-log').scrollIntoViewIfNeeded()
    await shot(page, 'ferm-log-phone')
  })
})
