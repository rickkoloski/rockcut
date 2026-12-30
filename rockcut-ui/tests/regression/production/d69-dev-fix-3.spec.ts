import { test, expect, type Page } from '@playwright/test'
import { authFile } from '../../config/test-env'
import { apiAs } from './helpers'
import { Made, addDays, batchOf, stepOf, templateId, today, type SBatch } from './schedule'
import { NeedRecipes } from './need'
import { categoryId, cleanupIngredients, makeD65Ingredient, makeD65Lot, makeD65Product, makeHopLot, makeHopProduct } from '../ingredients/helpers'

// D69 DEV fix 3 (DEV QA gaps on e698992):
//   * gap 1: a sugar with no extract set leaves the eOG alone and says so (the
//     line with a way to the product, Targets, the Log); the Add product
//     dialog has Extract (% FGDB) for a sugar and the Brix range for a fruit;
//   * gap 6: the phone's today and Next boxes keep their words inside (360,
//     390, 412);
//   * gap 7: the phone's Set FG readings table fits its dialog;
//   * gap 8: Saving… then Saved for Save reading, Set FG and Add note on a
//     slow network;
//   * gap 9: "Not saved" with a real Retry button that saves it once;
//   * gap 11: a sugar checked, then corrected 4 → 40 lb, past Set FG: the FG
//     box says "ABV now", and Targets' ABV says "now".
// Worker-safe (D71): each test's own [TEST-TEMP] products, lots, brand,
// recipe and batch; clean-up by exact id (as d69-readings).

const P = '/api/production'
const ALE = '[SEED] Standard ale'
const recipes = new NeedRecipes()
const made = new Made()

interface Line {
  key: string
  kind: string
  group: string
  check: { id: number; lock_version: number } | null
  no_extract?: { product_id: number; kind: string } | null
}
interface Screen {
  lines: Line[]
  readings: { id: number; gravity_plato: string | null }[]
  eog: number | null
  targets: { batch: { og: number | null; eog: number | null; eog_no_extract?: { product_id: number }[] } }
  fg: { abv: string | null; abv_now?: number | null } | null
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
      // Brew day last: nothing after it may stay done (done_after_brew).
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

const url = (id: number) => `/brewery/batches/${id}/fermentation`
const screenOf = async (id: number) => (await ok(await (await apiAs('brewer1')).get(`${P}/batches/${id}/fermentation`))).data as Screen
const stage = (page: Page, id: string) => page.getByTestId(`ferm-stage-${id}`)

async function openStage(page: Page, id: string) {
  if ((await stage(page, id).getAttribute('data-open')) !== 'true') await page.getByTestId(`ferm-stage-${id}-toggle`).click()
  await expect(stage(page, id)).toHaveAttribute('data-open', 'true')
}

async function stepType(behavior: string): Promise<number> {
  const types = (await ok(await (await apiAs('brewer1')).get(`${P}/step_types`))).data as { id: number; behavior: string; retired_at?: string | null }[]
  return types.find((t) => t.behavior === behavior && !t.retired_at)!.id
}

/**
 * One turn (7 bbl, OG 1.059) brewed today by API on a recipe with one dry hop
 * on day 7, Brew day checked off; a [TEST-TEMP] sugar with a lot, its extract
 * 91.3 % unless `extract` is null (none set).
 */
async function brewed(label: string, extract: string | null = '91.3'): Promise<{ batch: SBatch; sugarId: number; sugarName: string }> {
  const hop = await makeHopProduct(`${label} hop`)
  await makeHopLot(hop, '30', 30, '12')
  const sugar = await makeD65Ingredient(`${label} sugar`, 'sugars')
  const product = await makeD65Product(sugar.id, 'Dry', 'lb', extract ? { features: { extract_fgdb: { value: extract } } } : {})
  await makeD65Lot(product, '100')
  const brand = await recipes.brand(label)
  const r = await recipes.recipe(brand.id, `${label} recipe`, [{ section: 'hop_dry', ingredient_id: hop.ingredient_id!, form: 'T90 Pellet', amount: 2, day: 7 }])
  const res = await ok(
    await (await apiAs('brewer1')).post(`${P}/batches`, {
      data: { brand_id: brand.id, template_id: await templateId(ALE), brew_on: today(), volume_bbl: 7, tank_ids: [], recipe_version_id: r.v10, turns: 1 },
    }),
    201,
  )
  const planned = (res.data as { batches: SBatch[] }).batches[0]
  made.batches.push(planned.id)
  const api = await apiAs('brewer1')
  const base = `${P}/batches/${planned.id}/turns/1`
  await ok(await api.post(`${base}/start`, { data: {} }))
  for (const x of [
    { key: 'og', value: '1.059' },
    { key: 'knockout_volume', value: '7' },
  ])
    expect([200, 201]).toContain((await api.post(`${base}/readings`, { data: x })).status())
  await ok(await api.post(`${base}/finish`, { data: {} }))
  await made.checkOff(stepOf(planned, 'Brew day'), `69${Math.floor(Math.random() * 1e6)}`)
  return { batch: await batchOf(planned.id), sugarId: product.id, sugarName: sugar.name }
}

/** + Add addition by API: `amount` lb of the sugar on day 0 (not checked). */
async function addSugar(batchId: number, productId: number, amount: string): Promise<string> {
  const added = (await ok(await (await apiAs('brewer1')).post(`${P}/batches/${batchId}/fermentation/added_lines`, { data: { day: 0, section: 'sugar', product_id: productId, amount_text: amount } }))) as unknown as { key: string }
  return added.key
}

async function reading(batchId: number, gravity: string) {
  await ok(await (await apiAs('brewer1')).post(`${P}/batches/${batchId}/fermentation/readings`, { data: { gravity, gravity_unit: 'plato', client_id: `d69-df3-${Date.now()}-${gravity}` } }))
}

/** Holds each write to `path` (a regex on the URL) `ms` before it goes, like a slow network. */
async function slowWrites(page: Page, path: RegExp, ms = 1500) {
  await page.route(path, async (route) => {
    if (route.request().method() !== 'GET') await new Promise((r) => setTimeout(r, ms))
    await route.continue()
  })
}

test.describe('desktop (1440 × 900, brewer1)', () => {
  test.use({ storageState: authFile('brewer1'), viewport: { width: 1440, height: 900 } })

  test('gap 1: a sugar with no extract set leaves the eOG alone and says so: the line (with its product), Targets and the Log', async ({ page }) => {
    const s = await brewed('D69 DF3 no extract', null)
    const key = await addSugar(s.batch.id, s.sugarId, '10')
    const before = await screenOf(s.batch.id)
    await page.goto(url(s.batch.id))
    await openStage(page, 'day-0')
    // Before the check, the open line already says so, with the way to its product.
    await expect(page.getByTestId(`ferm-line-${key}-no-extract`)).toHaveText('No extract set, so eOG is unchanged · Set it on the product')
    await expect(page.getByTestId(`ferm-line-${key}-no-extract-link`)).toHaveAttribute('href', `/ingredients/products/${s.sugarId}`)
    await page.getByTestId('ferm-group-0-fermentables-check').click()
    await expect(page.getByTestId(`ferm-line-${key}-done`)).toBeVisible()
    await expect(page.getByTestId(`ferm-line-${key}-no-extract`)).toBeVisible()

    const after = await screenOf(s.batch.id)
    expect(after.eog).toBeCloseTo(before.eog!, 9)
    expect(after.targets.batch.eog_no_extract?.map((a) => a.product_id)).toEqual([s.sugarId])
    await expect(page.getByTestId('ferm-targets-batch-eog')).toContainText('not counted: no extract set')
    await openStage(page, 'log')
    await expect(stage(page, 'log')).toContainText(`eOG unchanged · ${s.sugarName}`)
    await expect(stage(page, 'log')).toContainText("no extract set, so it isn't counted")

    // Setting the extract on the product counts it from its Added at.
    const api = await apiAs('brewer1')
    const product = (await ok(await api.get(`/api/ingredient_products/${s.sugarId}`))).data as { lock_version: number }
    await ok(await api.put(`/api/ingredient_products/${s.sugarId}`, { data: { lock_version: product.lock_version, features: { extract_fgdb: { value: '91.3' } } } }))
    const set = await screenOf(s.batch.id)
    expect(set.eog!).toBeGreaterThan(before.eog!)
    expect(set.targets.batch.eog_no_extract ?? []).toEqual([])
  })

  test('gap 11: a sugar checked, then corrected 4 → 40 lb past Set FG: the FG box says ABV now, and Targets’ ABV says now', async ({ page }) => {
    const s = await brewed('D69 DF3 abv now')
    await ok(await (await apiAs('brewer1')).post(`${P}/batches/${s.batch.id}/fermentation/fg`, { data: { gravity: '3.1', gravity_unit: 'plato' } }))
    const key = await addSugar(s.batch.id, s.sugarId, '4')
    const stored = (await screenOf(s.batch.id)).fg!.abv
    await page.goto(url(s.batch.id))
    await expect(page.getByTestId('ferm-fg-abv-now')).toHaveCount(0)
    await openStage(page, 'day-0')
    await page.getByTestId('ferm-group-0-fermentables-check').click()
    await expect(page.getByTestId(`ferm-line-${key}-done`)).toBeVisible()

    // The correction (QA's path): ⋮ → Correct… → 40 lb.
    await page.getByTestId(`ferm-line-${key}-menu`).click()
    await page.getByTestId(`ferm-line-${key}-menu-list`).getByRole('menuitem').filter({ hasText: 'Correct' }).click()
    await page.getByTestId('turn-correct-amount').fill('40')
    await page.getByTestId('turn-correct-save').click()
    await expect(page.getByTestId('turn-correct-dialog')).toBeHidden()
    await expect(page.getByTestId(`ferm-line-${key}-amount-cell`)).toHaveText('40 lb')

    const after = await screenOf(s.batch.id)
    expect(after.fg!.abv).toBe(stored)
    const now = after.fg!.abv_now!
    expect(now).toBeGreaterThan(Number(stored))
    await expect(page.getByTestId('ferm-fg-abv-now')).toHaveText(`ABV now ${now.toFixed(1)} % · Change… to update`)
    await expect(page.getByTestId('ferm-targets-batch-abv')).toContainText(`now ${now.toFixed(1)} %`)
    // After a reload too (no cached screen).
    await page.reload()
    await expect(page.getByTestId('ferm-fg-abv-now')).toHaveText(`ABV now ${now.toFixed(1)} % · Change… to update`)
  })

  test('gap 8: on a slow network Save reading, Set FG and Add note say Saving…, then Saved', async ({ page }) => {
    const s = await brewed('D69 DF3 slow')
    await reading(s.batch.id, '3.4')
    await page.goto(url(s.batch.id))
    await slowWrites(page, /\/fermentation\/(readings|fg)$|\/notes$/)

    await page.getByTestId('ferm-add-reading').click()
    const d = page.getByTestId('ferm-reading-dialog')
    await d.getByTestId('ferm-reading-gravity').fill('3.2')
    await d.getByTestId('ferm-reading-save').click()
    await expect(d.getByTestId('ferm-reading-saving')).toHaveText('Saving…')
    await expect(d).toBeHidden()
    await expect(page.getByTestId('ferm-reading-save')).toHaveText('Saved')

    await page.getByTestId('ferm-set-fg').click()
    const f = page.getByTestId('ferm-set-fg-dialog')
    await f.getByTestId('ferm-set-fg-save').click()
    await expect(f.getByTestId('ferm-set-fg-saving')).toHaveText('Saving…')
    await expect(f).toBeHidden()
    await expect(page.getByTestId('ferm-fg-save')).toHaveText('Saved')

    await openStage(page, 'log')
    await page.getByTestId('ferm-add-note').click()
    const n = page.getByTestId('ferm-note-dialog')
    await n.getByTestId('ferm-note-text').fill('[TEST-TEMP] slow note')
    await n.getByRole('button', { name: 'Add note' }).click()
    await expect(n.getByTestId('ferm-note-saving')).toHaveText('Saving…')
    await expect(n).toBeHidden()
    await expect(page.getByTestId('ferm-note-save')).toHaveText('Saved')
    expect((await screenOf(s.batch.id)).readings.filter((r) => r.gravity_plato != null)).toHaveLength(2)
  })

  test('gap 9: offline, Save reading says Not saved with a Retry button; Retry back online saves it once', async ({ page }) => {
    const s = await brewed('D69 DF3 retry')
    await page.goto(url(s.batch.id))
    await page.getByTestId('ferm-add-reading').click()
    const d = page.getByTestId('ferm-reading-dialog')
    await d.getByTestId('ferm-reading-gravity').fill('4.4')
    await page.context().setOffline(true)
    await d.getByTestId('ferm-reading-save').click()
    await expect(d.getByTestId('ferm-reading-error')).toContainText('Not saved')
    const retry = d.getByRole('button', { name: 'Retry' })
    await expect(retry).toBeVisible()
    await page.context().setOffline(false)
    await retry.click()
    await expect(d).toBeHidden()
    const rs = (await screenOf(s.batch.id)).readings.filter((r) => r.gravity_plato != null)
    expect(rs.map((r) => Number(r.gravity_plato))).toEqual([4.4])
  })

  test('gap 1: Add product has Extract (% FGDB) for a sugar and the Brix range for a fruit, from the ingredient and from the Library', async ({ page }) => {
    for (const [key, field] of [
      ['sugars', 'Extract (% FGDB)'],
      ['fruits', 'Brix low (°Bx)'],
    ] as const) {
      const ing = await makeD65Ingredient(`D69 DF3 add ${key}`, key)
      await page.goto(`/ingredients/${ing.id}`)
      await page.getByTestId('grain-add-product').click()
      const d = page.getByTestId('product-dialog')
      await expect(d.getByLabel(field)).toBeVisible()
      await d.getByRole('button', { name: 'Cancel' }).click()

      await page.goto(`/ingredients?category=${await categoryId(key)}`)
      await page.getByTestId('ingredients-add-button').click()
      await page.getByTestId('add-d65-product').click()
      await d.getByLabel('Ingredient').first().click()
      await page.getByRole('option', { name: ing.name }).click()
      await expect(d.getByLabel(field)).toBeVisible()
      await d.getByRole('button', { name: 'Cancel' }).click()
    }
  })
})

test.describe('phone, brewer1', () => {
  test.use({ storageState: authFile('brewer1') })

  for (const width of [360, 390, 412]) {
    test(`gap 6: at ${width} px the today and Next boxes keep their words inside their own box`, async ({ page }) => {
      await page.setViewportSize({ width, height: 780 })
      const s = await brewed(`D69 DF3 boxes ${width}`)
      const api = await apiAs('brewer1')
      // A long today (two steps due today) and a long Next.
      for (const [behavior, day] of [
        ['set_temp', 0],
        ['plain', 0],
        ['set_temp', 1],
      ] as const)
        await ok(await api.post(`${P}/batches/${s.batch.id}/steps`, { data: { step_type_id: await stepType(behavior), due_on: addDays(today(), day), ...(behavior === 'set_temp' ? { temperature: 48 - day * 10 } : {}) } }), 201)
      await page.goto(url(s.batch.id))
      await expect(page.getByTestId('ferm-header')).toHaveAttribute('data-layout', 'phone')
      const rect = async (id: string) => (await page.getByTestId(id).boundingBox())!
      const boxes = [await rect('ferm-box-today'), await rect('ferm-box-next')]
      expect(boxes[0].x + boxes[0].width).toBeLessThanOrEqual(boxes[1].x + 0.5)
      for (const id of ['ferm-box-today', 'ferm-box-next']) {
        const box = await rect(id)
        for (const part of ['label', 'value', 'sub']) {
          const el = page.getByTestId(`${id}-${part}`)
          const r = await rect(`${id}-${part}`)
          expect(r.x, `${id}-${part} left`).toBeGreaterThanOrEqual(box.x - 0.5)
          expect(r.x + r.width, `${id}-${part} right`).toBeLessThanOrEqual(box.x + box.width + 0.5)
          // Nothing cut off without an ellipsis: the value wraps, the label and sub end in "…".
          const spill = await el.evaluate((e) => e.scrollWidth - e.clientWidth)
          if (part === 'value') expect(spill, `${id} value spills`).toBeLessThanOrEqual(1)
        }
      }
      await expect(page.getByTestId('ferm-box-today-value')).toContainText('due today')
    })
  }

  test('gap 7: Set FG’s Last readings table fits the dialog at 360 px', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 })
    const s = await brewed('D69 DF3 fg phone')
    await reading(s.batch.id, '3.2')
    await reading(s.batch.id, '3.1')
    await page.goto(url(s.batch.id))
    await openStage(page, 'readings')
    await page.getByTestId('ferm-set-fg').click()
    const d = page.getByTestId('ferm-set-fg-dialog')
    const table = d.getByTestId('ferm-set-fg-readings')
    await expect(table).toBeVisible()
    const fits = await table.evaluate((t) => ({ table: t.getBoundingClientRect().right, box: t.parentElement!.getBoundingClientRect().right, scroll: t.parentElement!.scrollWidth - t.parentElement!.clientWidth }))
    expect(fits.scroll, JSON.stringify(fits)).toBeLessThanOrEqual(1)
    expect(fits.table).toBeLessThanOrEqual(fits.box + 0.5)
    await expect(table).toContainText('ABV')
    await expect(d.getByTestId('ferm-set-fg-differ')).toHaveText('The last two readings differ by 0.1 °P. Use the latest, or type your own.')
  })
})

// D69 DEV fix 4 (DEV QA recheck 1, gap 13): a crash, readings 36–66 °F: the
// chart's °F labels (and the gravity axis's) never overlap.
for (const [label, viewport] of [
  ['1440 × 900', { width: 1440, height: 900 }],
  ['360 × 780', { width: 360, height: 780 }],
] as const) {
  test.describe(`DEV fix 4 (${label})`, () => {
    test.use({ storageState: authFile('brewer1'), viewport })

    test(`gap 13: readings 36–66 °F: no two °F labels overlap, nor two gravity labels (${label})`, async ({ page }) => {
      const s = await brewed(`D69 DF4 crash ${viewport.width}`)
      const api = await apiAs('brewer1')
      for (const [i, [gravity, temp]] of ([['8.0', '66'], ['5.0', '62'], ['3.4', '50'], ['3.2', '36']] as const).entries())
        await ok(await api.post(`${P}/batches/${s.batch.id}/fermentation/readings`, { data: { gravity, gravity_unit: 'plato', temp_f: temp, client_id: `d69-df4-${Date.now()}-${i}` } }))
      await page.goto(url(s.batch.id))
      await openStage(page, 'readings')
      const chart = page.getByTestId('ferm-chart')
      await expect(chart.getByTestId('ferm-chart-temp')).toBeVisible()
      // The °F axis's labels end in "°" (the panel's own "°F" title is apart from them).
      const boxes = async (texts: ReturnType<Page['locator']>, keep: (t: string) => boolean) =>
        (await texts.evaluateAll((els) => els.map((e) => ({ t: e.textContent ?? '', ...e.getBoundingClientRect().toJSON() })))).filter((b) => keep(b.t)) as { t: string; top: number; bottom: number }[]
      const temps = await boxes(chart.getByTestId('ferm-chart-temp').locator('text'), (t) => /^\d+°$/.test(t))
      expect(temps.length).toBeGreaterThanOrEqual(3)
      const overlaps = (list: { t: string; top: number; bottom: number }[]) =>
        list.flatMap((a, i) => list.slice(i + 1).filter((b) => a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5).map((b) => `${a.t} / ${b.t}`))
      expect(overlaps(temps), JSON.stringify(temps)).toEqual([])
      // The gravity axis (right): its labels are numbers alone, in °P here.
      const right = (await chart.locator('svg > g > text').evaluateAll((els) => els.map((e) => ({ t: e.textContent ?? '', x: Number(e.getAttribute('x')), ...e.getBoundingClientRect().toJSON() })))) as { t: string; x: number; top: number; bottom: number }[]
      const maxX = Math.max(...right.map((b) => b.x))
      const gravity = right.filter((b) => b.x === maxX && /^-?\d+(\.\d+)?$/.test(b.t))
      expect(gravity.length).toBeGreaterThanOrEqual(3)
      expect(overlaps(gravity), JSON.stringify(gravity)).toEqual([])
    })
  })
}
