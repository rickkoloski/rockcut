import { test, expect, type Locator, type Page } from '@playwright/test'
import { authFile } from '../../config/test-env'
import { apiAs } from './helpers'
import { today, templateId } from './schedule'
import { NeedRecipes } from './need'
import { cleanupIngredients, makeD65Ingredient, makeD65Lot, makeD65Product, makeHopLot, makeHopProduct, makeLot, makeProduct } from '../ingredients/helpers'

// D72 Stop 6e (Matt, 2026-12-23; QA recheck 4 gap 33): a batch turn's Brew Log as checked.
//   * §1–2 the header: "Calc OG & Effective OG (°P)" on the brand's Effective OG target, no °P after the
//     numbers; "Calc Color (SRM)" without "calc" in the value;
//   * §4 the hops: IBU over Calc and Act, a Totals row (lb, the header's calc and actual); the form
//     short ("T90") and no "AA" in the lot (lead decisions 1);
//   * §5 a ✓ at the left of each amount that went in (grist, salts, additions, hops), the salt as checked
//     (gap 33), the sugar "22.0 (plan 20.0)", When "Kettle • 15 min";
//   * §6 no addition rows in the steps, one Temp / pH row per rest, gravity first in the kettle fill;
//   * §3 the brand's Effective OG target in the brand dialog and page, and the recipe summary's Brand
//     column on OG, flagged ± 1.0 °P.
// Worker-safe (D71): the test's own [TEST-TEMP] products, lots, brands, recipes and batches; clean-up by
// exact id (checks un-checked, the start undone by a Brewery manager, then the batch deleted).

const P = '/api/production'
const ALE = '[SEED] Standard ale'
const recipes = new NeedRecipes()
const batches: number[] = []
// Stop 8 (the D72 salt leak): each test's published 1.1, the one with the salt. Deleted once its
// batch is gone, so the salt is on no recipe and `cleanupIngredients` can delete it.
const published: number[] = []

interface Check {
  id: number
  lock_version: number
}
interface Screen {
  turn: { status: string; lock_version: number }
  lines: { id: number | null; name: string; section: string; check: Check | null }[]
  salts: { salt_id: number; salt_part: string; check: Check | null }[]
}

test.beforeEach(() => test.slow())
test.afterEach(async () => {
  const api = await apiAs('brewer1')
  const mgr = await apiAs('breweryMgr')
  for (const id of batches.splice(0)) {
    const res = await api.get(`${P}/batches/${id}/turns/1`)
    if (res.status() === 200) {
      const screen = (await res.json()).data as Screen
      for (const c of [...screen.lines.map((l) => l.check), ...screen.salts.map((s) => s.check)].filter((c): c is Check => c != null)) {
        const del = await api.delete(`${P}/turn_checks/${c.id}`, { data: { lock_version: c.lock_version } })
        expect(del.status(), await del.text()).toBe(200)
      }
      if (screen.turn.status !== 'not_started') {
        const again = ((await (await api.get(`${P}/batches/${id}/turns/1`)).json()).data as Screen).turn
        const undo = await mgr.post(`${P}/batches/${id}/turns/1/undo_start`, { data: { lock_version: again.lock_version } })
        expect(undo.status(), await undo.text()).toBe(200)
      }
    }
    const del = await api.delete(`${P}/batches/${id}`)
    expect(del.ok(), await del.text()).toBe(true)
  }
  for (const vid of published.splice(0)) {
    const del = await api.delete(`/api/recipe_versions/${vid}/published`)
    expect(del.ok(), await del.text()).toBe(true)
  }
  await recipes.cleanup()
  await cleanupIngredients()
})

const ok = async (res: Awaited<ReturnType<Awaited<ReturnType<typeof apiAs>>['get']>>, status = 200) => {
  expect(res.status(), await res.text()).toBe(status)
  return (await res.json()) as { data: unknown }
}

/** The brand's Effective OG target, as brewer1 saves it on the brand page. */
async function setEog(brandId: number, eog: string | null) {
  await ok(await (await apiAs('brewer1')).patch(`/api/brands/${brandId}`, { data: { target_eog: eog } }))
}

/** A recipe: 300 lb malt, a 1.0 lb boil hop, 20.0 lb sugar at 15 min, gypsum 2 oz (mash) + 1.35 oz (kettle). */
async function setup(label: string, hopLotNumber?: string) {
  const api = await apiAs('brewer1')
  const grain = await makeProduct(`${label} malt`)
  await makeLot(grain, 12, 30)
  const hop = await makeHopProduct(`${label} hop`)
  const hopLot = await makeHopLot(hop, '10', 30, '12', hopLotNumber)
  const sugar = await makeD65Product((await makeD65Ingredient(`${label} dextrose`, 'sugars')).id, 'Dry', 'lb')
  await makeD65Lot(sugar, '200')
  const salt = await makeD65Ingredient(`${label} gypsum`, 'Water Salts')
  const brand = await recipes.brand(label)
  await setEog(brand.id, '10.8')
  const r = await recipes.recipe(brand.id, `${label} recipe`, [
    { section: 'grist', product_id: grain.id, amount: 300 },
    { section: 'hop_brew_day', ingredient_id: hop.ingredient_id!, form: 'T90 Pellet', amount: 1 },
  ])
  // The sugar (kettle, 15 min) and the salts go on a draft of 1.0, published as 1.1.
  const draft = (await ok(await api.post(`/api/recipe_versions/${r.v10}/drafts`, { data: {} }), 201)).data as { id: number; recipe: { id: number } }
  const vid = draft.id
  const recipeId = draft.recipe.id
  const write = async (method: 'post' | 'put', path: string, body: Record<string, unknown>) => {
    const v = (await (await api.get(`/api/recipe_versions/${vid}`)).json()).data as { lock_version: number }
    await ok(await api[method](`/api/recipe_versions/${vid}${path}`, { data: { ...body, lock_version: v.lock_version } }))
  }
  await write('post', '/lines', { section: 'sugar', product_id: sugar.id, amount_text: '20.0', use: 'kettle', minutes: 15 })
  await write('put', '/salts', { salts: [{ ingredient_id: salt.id, mash_oz: '2', lauter_oz: '0', kettle_oz: '1.35' }] })
  const v = (await (await api.get(`/api/recipe_versions/${vid}`)).json()).data as { lock_version: number }
  const pub = (await ok(await api.post(`/api/recipe_versions/${vid}/publish`, { data: { kind: 'minor', lock_version: v.lock_version } }))).data as { id: number }
  published.push(pub.id)
  const made = await ok(
    await api.post(`${P}/batches`, { data: { brand_id: brand.id, template_id: await templateId(ALE), brew_on: today(), volume_bbl: 7, tank_ids: [], recipe_version_id: pub.id, turns: 1 } }),
    201,
  )
  const batchId = (made.data as { batches: { id: number }[] }).batches[0].id
  batches.push(batchId)
  return { batchId, brand, recipeId, hopLot, sugar, salt }
}

const screenOf = async (batchId: number) => (await ok(await (await apiAs('brewer1')).get(`${P}/batches/${batchId}/turns/1`))).data as Screen & { lines: { id: number; section: string }[] }

/** The ✓ sits at the left edge of its box and the number at the right. */
async function expectTickLeft(cell: Locator) {
  const tick = cell.getByTestId('brew-log-check')
  await expect(tick).toBeVisible()
  const [c, t] = await Promise.all([cell.boundingBox(), tick.boundingBox()])
  expect(t!.x - c!.x).toBeLessThan(8)
  expect(await cell.evaluate((el) => getComputedStyle(el).textAlign)).toBe('right')
}

const stepLabels = (page: Page) => page.getByTestId(/^brew-log-step-\d+-label$/).allTextContents()

test.describe('brewer1', () => {
  test.use({ storageState: authFile('brewer1'), viewport: { width: 1440, height: 1100 } })

  test('a turn part-way: the header on the Effective OG target, ✓ amounts, the salt as checked, hops Calc and Act, the steps', async ({ page }) => {
    const s = await setup('D72 6e log')
    const api = await apiAs('brewer1')
    const base = `${P}/batches/${s.batchId}/turns/1`
    await ok(await api.post(`${base}/start`, { data: {} }))
    let screen = await screenOf(s.batchId)
    const line = (section: string) => screen.lines.find((l) => l.section === section)!
    await ok(await api.post(`${base}/checks`, { data: { line_id: line('grist').id, amount: '300' } }))
    await ok(await api.post(`${base}/checks`, { data: { line_id: line('hop_brew_day').id, amount: '1.1', lots: [{ lot_id: s.hopLot.id, amount: '1.1' }] } }))
    await ok(await api.post(`${base}/checks`, { data: { line_id: line('sugar').id, amount: '22' } }))
    screen = await screenOf(s.batchId)
    const mash = screen.salts.find((x) => x.salt_part === 'mash')!
    await ok(await api.post(`${base}/checks`, { data: { salt_id: mash.salt_id, salt_part: 'mash', amount: '2.5' } }))

    await page.goto(`/batches/${s.batchId}/turns/1/brew-log`)
    await expect(page.getByTestId('brew-log-recorded-note')).toContainText('Filled in')

    // §2: the labels say °P and Calc; the values don't.
    await expect(page.getByTestId('brew-log-og')).toHaveText(/^\d+\.\d {2}• {2}\d+\.\d on 10\.8 brand target$/)
    await expect(page.getByTestId('brew-log-srm')).toHaveText(/^\d+\.\d, no brand target$/)
    await expect(page.getByTestId('brew-log-ibu')).toHaveText(/^\d+\.\d actual · \d+\.\d calc, no brand target$/)

    // §5 and gap 33: the salt checked at 2.5 oz (plan 2.0), the kettle salt not yet.
    await expect(page.getByTestId('brew-log-salt-0-mash')).toHaveText('✓2.5 (plan 2.0)')
    await expectTickLeft(page.getByTestId('brew-log-salt-0-mash'))
    await expect(page.getByTestId('brew-log-salt-0-kettle')).toHaveText('1.35')
    await expect(page.getByTestId('brew-log-salt-0-kettle').getByTestId('brew-log-check')).toHaveCount(0)
    await expect(page.getByTestId('brew-log-grist-0-lb')).toHaveText('✓300.0')
    await expectTickLeft(page.getByTestId('brew-log-grist-0-lb'))
    await expect(page.getByTestId('brew-log-total-grist').getByTestId('brew-log-check')).toHaveCount(0)
    await expect(page.getByTestId('brew-log-addition-0-amount')).toHaveText('✓22.0 (plan 20.0)')
    await expectTickLeft(page.getByTestId('brew-log-addition-0-amount'))
    await expect(page.getByTestId('brew-log-addition-0-when')).toHaveText('Kettle • 15 min')

    // §4: Calc is the plan (1.0 lb), Act what went in (1.1 lb); Totals match the header.
    await expect(page.getByTestId('brew-log-hop-0-lb')).toHaveText('✓1.1 (plan 1.0)')
    // Lead decisions 1 (Matt): the form short on the Brew Log ("T90"), no "AA" in the lot; the turn
    // screen keeps "T90 Pellet".
    await expect(page.getByTestId('brew-log-hop-0-hop')).toHaveText(/ T90$/)
    await expect(page.getByTestId('brew-log-hop-0-lot')).toHaveText(`${s.hopLot.lot_number} · 12.0%`)
    const calc = Number(await page.getByTestId('brew-log-hop-0-calc').textContent())
    const act = Number(await page.getByTestId('brew-log-hop-0-ibu').textContent())
    expect(act / calc).toBeGreaterThan(1.05)
    expect(act / calc).toBeLessThan(1.15)
    await expect(page.getByTestId('brew-log-hop-total-lb')).toHaveText('1.1')
    const ibu = (await page.getByTestId('brew-log-ibu').textContent())!
    await expect(page.getByTestId('brew-log-hop-total')).toHaveText(ibu.split(' ')[0])
    await expect(page.getByTestId('brew-log-hop-total-calc')).toHaveText(/^\d+\.\d$/)
    expect(ibu).toContain(`${await page.getByTestId('brew-log-hop-total-calc').textContent()} calc`)
    for (const id of ['brew-log-hop-total', 'brew-log-hop-total-calc', 'brew-log-hop-total-lb']) await expect(page.getByTestId(id).getByTestId('brew-log-check')).toHaveCount(0)

    // §6: process steps only; a Temp / pH split row per rest; gravity first in the kettle fill.
    const labels = await stepLabels(page)
    expect(labels.filter((l) => /dextrose|hop|gypsum/i.test(l))).toEqual([])
    expect(labels).not.toContain('Rest pH')
    const rests = page.getByTestId(/^brew-log-step-\d+$/).filter({ has: page.getByTestId(/-label$/).getByText('Temp / pH', { exact: true }) })
    expect(await rests.count()).toBeGreaterThanOrEqual(1)
    for (const split of await rests.evaluateAll((rows) => rows.map((r) => r.getAttribute('data-split')))) expect(split).toBe('true')
    await expect(page.getByTestId('brew-log-kettle-fill')).toContainText('bblG-gravG-pHK-gravK-pH3')

    // One Letter page.
    await expect(page.getByTestId('brew-log-sheet')).toHaveAttribute('data-fits', 'true')
  })

  test('the brand’s Effective OG target: brand dialog and page (0–40 °P), the recipe summary on OG, flagged past ± 1.0 °P', async ({ page }) => {
    const s = await setup('D72 6e eog')
    await page.goto(`/brands/${s.brand.id}`)
    await page.getByTestId('brand-edit-button').click()
    const field = page.getByTestId('brand-target-eog')
    await expect(field).toHaveValue('10.8')
    // Past 40 °P the field itself refuses (max 40, as the other targets' max); the API's own
    // refusal ("must be between 0 and 40") is ExUnit's (d72_stop6e_test).
    await field.fill('41')
    await page.getByRole('button', { name: 'Save' }).click()
    expect(await field.evaluate((el) => (el as HTMLInputElement).validity.rangeOverflow)).toBe(true)
    await expect(page.getByRole('dialog')).toBeVisible()
    await field.fill('12.5')
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByRole('dialog')).toBeHidden()
    await expect(page.getByText('Target Effective OG (°P)', { exact: true })).toBeVisible()
    await expect(page.getByText('12.5', { exact: true })).toBeVisible()

    // The recipe's summary: no fermenter sugar, so the target is on the OG row.
    await page.goto(`/recipes/${s.recipeId}`)
    await expect(page.getByTestId('summary-tile-eog')).toHaveCount(0)
    await expect(page.getByTestId('summary-brand-og')).toHaveText('12.5')
    const og = Number(await page.getByTestId('summary-recipe-og').textContent())
    const flagged = og > 13.5 || og < 11.5
    await expect(page.getByTestId('summary-recipe-og')).toHaveAttribute('data-off', String(flagged))
    // Within 1.0 °P of the target: not flagged; 1.5 °P off: flagged.
    await setEog(s.brand.id, (og + 0.9).toFixed(1))
    await page.reload()
    await expect(page.getByTestId('summary-recipe-og')).toHaveAttribute('data-off', 'false')
    await setEog(s.brand.id, (og + 1.5).toFixed(1))
    await page.reload()
    await expect(page.getByTestId('summary-recipe-og')).toHaveAttribute('data-off', 'true')
    expect(Number(await page.getByTestId('summary-brand-og').textContent())).toBe(Number((og + 1.5).toFixed(1)))
  })
  // Lead decisions 1: the longest real lot number on local (16 characters) fits the Lot / AA cell
  // (26 %) at the fit's 6 px floor or above. The font it needs goes in an annotation for the Runs.
  test('the longest real-style lot, "ERH.MAG.20241209 · 12.0%", is not cut off in the hops’ Lot / AA', async ({ page }) => {
    const s = await setup('D72 lot', 'ERH.MAG.20241209')
    const api = await apiAs('brewer1')
    const base = `${P}/batches/${s.batchId}/turns/1`
    await ok(await api.post(`${base}/start`, { data: {} }))
    const hopLine = (await screenOf(s.batchId)).lines.find((l) => l.section === 'hop_brew_day')!
    await ok(await api.post(`${base}/checks`, { data: { line_id: hopLine.id, amount: '1.0', lots: [{ lot_id: s.hopLot.id, amount: '1.0' }] } }))

    await page.goto(`/batches/${s.batchId}/turns/1/brew-log`)
    await expect(page.getByTestId('brew-log-sheet')).toHaveAttribute('data-fits', 'true')
    const lot = page.getByTestId('brew-log-hop-0-lot')
    await expect(lot).toHaveText('ERH.MAG.20241209 · 12.0%')
    const m = await lot.evaluate((el) => ({ over: el.scrollWidth - el.clientWidth, px: parseFloat(getComputedStyle(el).fontSize) }))
    expect(m.over).toBeLessThanOrEqual(0)
    expect(m.px).toBeGreaterThanOrEqual(6)
    test.info().annotations.push({ type: 'long-lot-font', description: `${m.px} px (cell ${await lot.evaluate((el) => el.clientWidth)} px)` })
  })
})
