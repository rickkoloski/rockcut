import { test, expect, type Locator, type Page } from '@playwright/test'
import { authFile } from '../../config/test-env'
import { apiAs } from './helpers'
import { Made, batchOf, stepOf, templateId, today, type SBatch } from './schedule'
import { NeedRecipes } from './need'
import { waitOutMidnight } from './turn'
import { cleanupIngredients, makeHopLot, makeHopProduct } from '../ingredients/helpers'

// D73 Stop 0, task 7248 (spec §3): the Readings chart's hover and tap.
//   * three readings on one day at different gravities and temperatures:
//     hovering each dot (gravity or temperature) shows that reading's own
//     time, gravity, temperature, and ABV, and marks the dot picked;
//   * 360 px with touch: a tap on a dot shows it, a tap on another moves
//     it, a tap elsewhere on the chart or off it closes it; the tooltip stays
//     inside the chart.
// Worker-safe (D71): the test's own [TEST-TEMP] hop, lot, brand, recipe, and
// batch; clean-up by exact id (`Made.cleanup` un-checks the steps and deletes
// the batch with its readings; each turn's readings cleared and start undone first).

const P = '/api/production'
const ALE = '[SEED] Standard ale'
const recipes = new NeedRecipes()
const made = new Made()

test.beforeEach(async () => {
  test.slow()
  // The chart says °P here; another spec may have left this worker's brewer1 on SG (the unit is kept on the account).
  await ok(await (await apiAs('brewer1')).put('/api/me/board_settings/ingredients', { data: { gravity_unit: 'plato' } }))
})
test.afterEach(async () => {
  const undo = async () => {
    const api = await apiAs('brewer1')
    for (const id of made.batches) {
      if ((await api.get(`${P}/batches/${id}/fermentation`)).status() !== 200) continue
      const steps = (await batchOf(id)).steps.filter((x) => x.done_on).sort((a, b) => (a.name === 'Brew day' ? 1 : b.name === 'Brew day' ? -1 : b.due_on.localeCompare(a.due_on)))
      for (const x of steps) await ok(await api.post(`${P}/steps/${x.id}/uncomplete`, { data: {} }))
      const t = await api.get(`${P}/batches/${id}/turns/1`)
      if (t.status() !== 200) continue
      const turn = (await t.json()).data as { turn: { status: string }; readings?: Record<string, { lock_version: number }> }
      for (const [key, r] of Object.entries(turn.readings ?? {})) await ok(await api.delete(`${P}/batches/${id}/turns/1/readings/${key}`, { data: { lock_version: r.lock_version } }))
      if (turn.turn.status === 'not_started') continue
      const again = ((await (await api.get(`${P}/batches/${id}/turns/1`)).json()).data as { turn: { lock_version: number } }).turn
      await ok(await (await apiAs('breweryMgr')).post(`${P}/batches/${id}/turns/1/undo_start`, { data: { lock_version: again.lock_version } }))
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

interface Reading {
  id: number
  time: string
  abv: number | null
}

/** "2026-12-31 09:12" in Denver, `minutes` ago. */
const denverAgo = (minutes: number) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Denver', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(Date.now() - minutes * 60_000))

/**
 * A batch on a one-dry-hop recipe in one turn, brewed today by API (OG 1.059,
 * 7 bbl, finished; Brew day checked off), with three readings a minute apart
 * today: 6.0 °P at 66°F, 5.0 at 68, 4.0 at 70 (oldest first).
 */
async function threeReadings(label: string): Promise<{ batch: SBatch; readings: Reading[] }> {
  await waitOutMidnight()
  const hop = await makeHopProduct(`${label} hop`)
  await makeHopLot(hop, '30', 30, '12')
  const brand = await recipes.brand(label)
  const r = await recipes.recipe(brand.id, `${label} recipe`, [{ section: 'hop_dry', ingredient_id: hop.ingredient_id!, form: 'T90 Pellet', amount: 2, day: 7 }])
  const api = await apiAs('brewer1')
  const res = await ok(await api.post(`${P}/batches`, { data: { brand_id: brand.id, template_id: await templateId(ALE), brew_on: today(), volume_bbl: 7, tank_ids: [], recipe_version_id: r.v10, turns: 1 } }), 201)
  const planned = (res.data as { batches: SBatch[] }).batches[0]
  made.batches.push(planned.id)
  const base = `${P}/batches/${planned.id}/turns/1`
  await ok(await api.post(`${base}/start`, { data: {} }))
  for (const x of [
    { key: 'og', value: '1.059' },
    { key: 'knockout_volume', value: '7' },
  ])
    expect([200, 201]).toContain((await api.post(`${base}/readings`, { data: x })).status())
  await ok(await api.post(`${base}/finish`, { data: {} }))
  await made.checkOff(stepOf(planned, 'Brew day'), `73${Math.floor(Math.random() * 1e6)}`)
  const ids: number[] = []
  for (const [i, x] of [
    { gravity: '6.0', temp_f: '66' },
    { gravity: '5.0', temp_f: '68' },
    { gravity: '4.0', temp_f: '70' },
  ].entries()) {
    const added = await ok(await api.post(`${P}/batches/${planned.id}/fermentation/readings`, { data: { ...x, gravity_unit: 'plato', at: denverAgo(3 - i), client_id: `d73-chart-${Date.now()}-${i}` } }))
    ids.push((added as { reading_id: number } & { data: unknown }).reading_id)
  }
  const all = ((await ok(await api.get(`${P}/batches/${planned.id}/fermentation`))).data as { readings: Reading[] }).readings
  return { batch: await batchOf(planned.id), readings: ids.map((id) => all.find((x) => x.id === id)!) }
}

const url = (id: number) => `/brewery/batches/${id}/fermentation`
const dot = (page: Page, kind: 'gravity' | 'temp', id: number) => page.getByTestId(`ferm-chart-${kind === 'gravity' ? 'g' : 't'}-r${id}`)
const tooltip = (page: Page) => page.getByTestId('ferm-chart-tooltip')

async function center(l: Locator) {
  const b = (await l.boundingBox())!
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
}

/** The tooltip names reading `i`'s own values (6.0 / 5.0 / 4.0 °P at 66 / 68 / 70°F). */
async function expectShows(page: Page, r: Reading, i: number) {
  await expect(tooltip(page)).toBeVisible()
  await expect(tooltip(page)).toHaveAttribute('data-reading', String(r.id))
  await expect(tooltip(page)).toContainText(r.time)
  const abv = r.abv != null ? ` · ${r.abv.toFixed(1)} % ABV` : ''
  await expect(tooltip(page).getByTestId('ferm-chart-tooltip-values')).toHaveText(`${['6.0', '5.0', '4.0'][i]} °P · ${66 + 2 * i}°F${abv}`)
  // The dot picked is marked (one ring for the reading's gravity dot, one for its temperature).
  // (Drawn in the same render as the tooltip's data-reading, checked above.)
  const picked = page.getByTestId('ferm-chart-picked')
  await expect(picked).toHaveCount(2)
  expect(await picked.evaluateAll((els) => els.map((e) => e.getAttribute('data-reading')))).toEqual([String(r.id), String(r.id)])
}

/** The tooltip lies inside the chart. */
async function expectInside(page: Page) {
  const c = (await page.getByTestId('ferm-chart').boundingBox())!
  const t = (await tooltip(page).boundingBox())!
  expect(t.x).toBeGreaterThanOrEqual(c.x - 0.5)
  expect(t.x + t.width).toBeLessThanOrEqual(c.x + c.width + 0.5)
  expect(t.y).toBeGreaterThanOrEqual(c.y - 0.5)
  expect(t.y + t.height).toBeLessThanOrEqual(c.y + c.height + 0.5)
}

test.describe('desktop (1440 × 900, brewer1)', () => {
  test.use({ storageState: authFile('brewer1'), viewport: { width: 1440, height: 900 } })

  test('7248: three readings on one day; hovering each gravity and temperature dot shows its own reading', async ({ page }) => {
    const s = await threeReadings('D73 Chart hover')
    await page.goto(url(s.batch.id))
    await expect(page.getByTestId('ferm-chart')).toBeVisible()
    for (const [i, r] of s.readings.entries()) {
      for (const kind of ['gravity', 'temp'] as const) {
        const at = await center(dot(page, kind, r.id))
        await page.mouse.move(at.x, at.y)
        await expectShows(page, r, i)
        await expectInside(page)
      }
    }
    // Away from every dot (the chart's top left): no tooltip.
    const c = (await page.getByTestId('ferm-chart').boundingBox())!
    await page.mouse.move(c.x + c.width - 60, c.y + 30)
    await expect(tooltip(page)).toBeHidden()
    await page.mouse.move(0, 0)
    await expect(tooltip(page)).toBeHidden()
  })
})

test.describe('phone (360 × 780, touch)', () => {
  test.use({ storageState: authFile('brewer1'), viewport: { width: 360, height: 780 }, hasTouch: true, isMobile: true })

  test('7248: a tap on a dot shows it, a tap on another moves it, a tap away closes it; inside the chart', async ({ page }) => {
    const s = await threeReadings('D73 Chart tap')
    await page.goto(url(s.batch.id))
    const chart = page.getByTestId('ferm-chart')
    await chart.scrollIntoViewIfNeeded()
    await expect(chart).toBeVisible()

    const tap = async (l: Locator) => {
      const at = await center(l)
      await page.touchscreen.tap(at.x, at.y)
    }
    await tap(dot(page, 'gravity', s.readings[0].id))
    await expectShows(page, s.readings[0], 0)
    await expectInside(page)
    await tap(dot(page, 'temp', s.readings[2].id))
    await expectShows(page, s.readings[2], 2)
    await expectInside(page)

    // A tap on the chart away from the dots closes it.
    const c = (await chart.boundingBox())!
    await page.touchscreen.tap(c.x + c.width - 40, c.y + 30)
    await expect(tooltip(page)).toBeHidden()

    // A tap off the chart (the page's margin beside it) closes it too.
    await tap(dot(page, 'gravity', s.readings[1].id))
    await expectShows(page, s.readings[1], 1)
    await page.touchscreen.tap(Math.max(2, c.x - 20), c.y + c.height / 2)
    await expect(tooltip(page)).toBeHidden()
  })
})

