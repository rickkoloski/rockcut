import { test, expect, type Page } from '@playwright/test'
import { authFile } from '../../config/test-env'
import { apiAs, tempTag } from './helpers'
import { today, templateId } from './schedule'
import { NeedRecipes, type NeedLine } from './need'
import { adoptParty, adoptProduct, cleanupIngredients, expectNoSidewaysScroll, expectPhoneDialogClosed, makeD65Ingredient, makeHopLot, makeHopProduct, makeLot, makeProduct } from '../ingredients/helpers'
import { openTurnStages } from './turn'

// D72 Stop 0, the D66 DEV QA carry-ins on screen (tasks 7092, 7096, 7099,
// 7100, and "Show Brew Log" clipped at 1366 px):
//   * 7092: a hop swapped on a turn shows the new hop on the turn screen and
//     on the batch page (its own row, with the turn's use), never the old one;
//   * 7096: Link a source asks how many were pitched and keeps the recorded
//     cells unless asked;
//   * 7099: the brewhouse device has no Recipe button on the batch page;
//   * 7100: Back closes Edit Batch and stays on the batch page (desktop, 360 px);
//   * the Turns table's Show Brew Log fits at 1366 px and is reachable at 360 px;
//   * D69 Stop 0 (D72 gap 13): Yes on the bittering prompt reads "Draft 1 made · Open"
//     (the draft's own label; never "Draft Draft 1"), also after a reload.
// Worker-safe (D71): the test's own [TEST-TEMP] products, lots, brands,
// recipes and batches; clean-up by exact id (checks un-checked, pitches
// removed and starts undone by a Brewery manager, then the batches deleted).

const P = '/api/production'
const ALE = '[SEED] Standard ale'
const recipes = new NeedRecipes()
const batches: number[] = []

interface Check {
  id: number
  lock_version: number
}
interface Screen {
  turn: { status: string; lock_version: number }
  lines: { id: number | null; name: string; section: string; planned: string | null; check: Check | null }[]
  yeast: { pitches: { id: number; turn: number; lock_version: number; source: string; cells_billions?: string | null }[] }
}

test.beforeEach(() => test.slow())
test.afterEach(async () => {
  const api = await apiAs('brewer1')
  const mgr = await apiAs('breweryMgr')
  for (const id of batches.splice(0)) {
    const res = await api.get(`${P}/batches/${id}/turns/1`)
    if (res.status() === 200) {
      const screen = (await res.json()).data as Screen
      for (const p of screen.yeast.pitches) {
        const del = await mgr.delete(`${P}/turn_pitches/${p.id}`, { data: { lock_version: p.lock_version } })
        expect(del.status(), await del.text()).toBe(200)
      }
      for (const l of screen.lines.filter((x) => x.check)) {
        const del = await api.delete(`${P}/turn_checks/${l.check!.id}`, { data: { lock_version: l.check!.lock_version } })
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
  await recipes.cleanup()
  await cleanupIngredients()
})

const ok = async (res: Awaited<ReturnType<Awaited<ReturnType<typeof apiAs>>['get']>>, status = 200) => {
  expect(res.status(), await res.text()).toBe(status)
  return (await res.json()) as { data: unknown }
}

const screenOf = async (batchId: number) => ((await ok(await (await apiAs('brewer1')).get(`${P}/batches/${batchId}/turns/1`))).data as Screen)

/** A recipe (300 lb grain, a 2 lb boil hop, `extra` lines), a batch on it today in 2 turns. */
async function setup(label: string, extra: NeedLine[] = []) {
  const api = await apiAs('brewer1')
  const grain = await makeProduct(`${label} malt`)
  await makeLot(grain, 12, 30)
  const hop = await makeHopProduct(`${label} hopB`)
  await makeHopLot(hop, '10', 30, '12')
  const brand = await recipes.brand(label)
  const r = await recipes.recipe(brand.id, `${label} recipe`, [
    { section: 'grist', product_id: grain.id, amount: 300 },
    { section: 'hop_brew_day', ingredient_id: hop.ingredient_id!, form: 'T90 Pellet', amount: 2 },
    ...extra,
  ])
  const made = await ok(
    await api.post(`${P}/batches`, { data: { brand_id: brand.id, template_id: await templateId(ALE), brew_on: today(), volume_bbl: 14, tank_ids: [], recipe_version_id: r.v10, turns: 2 } }),
    201,
  )
  const batchId = (made.data as { batches: { id: number }[] }).batches[0].id
  batches.push(batchId)
  return { batchId, hop }
}

async function startTurnOne(batchId: number) {
  await ok(await (await apiAs('brewer1')).post(`${P}/batches/${batchId}/turns/1/start`, { data: {} }))
}

/** A [TEST-TEMP] Dry strain of its own lab, with a lot of `pouches`. */
async function strainWithLot(label: string, pouches: number) {
  const owner = await apiAs('owner')
  const api = await apiAs('brewer1')
  const lab = await owner.post('/api/parties', { data: { name: tempTag(`${label} Labs`), roles: ['manufacturer', 'supplier'] } })
  expect(lab.status(), await lab.text()).toBe(201)
  const labId = ((await lab.json()).data as { id: number }).id
  adoptParty(labId)
  const ing = await makeD65Ingredient(`${label} Ale`, 'yeast')
  const product = (await ok(await api.post('/api/ingredient_products', { data: { ingredient_id: ing.id, manufacturer_party_id: labId, name: `TT-${label.slice(4, 9).toUpperCase()}`, form: 'Dry', unit: 'each' } }), 201)).data as { id: number }
  adoptProduct(product.id)
  const lot = (await ok(
    await api.post('/api/ingredient_lots', {
      data: { product_id: product.id, supplier_party_id: labId, pack_name: 'brick', pack_size: '1', lot_number: tempTag('Y'), received_date: today(), initial_kind: 'opening', initial_quantity: String(pouches) },
    }),
    201,
  )).data as { id: number; lot_number: string }
  return { product, lot }
}

const turnsPaper = (page: Page) => page.getByTestId('batch-page-turns').locator('xpath=..')

test.describe('desktop (brewer1)', () => {
  test.use({ storageState: authFile('brewer1'), viewport: { width: 1440, height: 1100 } })

  test('7092: a hop swapped on turn 1 shows the new hop on the turn screen and its own batch page row', async ({ page }) => {
    const s = await setup('D72 Swap')
    const hopA = await makeHopProduct('D72 Swap hopA')
    await makeHopLot(hopA, '10', 30, '12')
    await startTurnOne(s.batchId)
    const api = await apiAs('brewer1')
    const base = `${P}/batches/${s.batchId}/turns/1`
    const hopLine = (await screenOf(s.batchId)).lines.find((l) => l.section === 'hop_brew_day')!
    await ok(await api.patch(`${base}/lines/${hopLine.id}`, { data: { scope: 'turn', ingredient_id: hopA.ingredient_id, form: 'T90 Pellet', amount_text: '2' } }))
    await ok(await api.post(`${base}/checks`, { data: { line_id: hopLine.id, amount: '2' } }))

    const swapped = (await screenOf(s.batchId)).lines.find((l) => l.id === hopLine.id)!
    expect(swapped.name).toContain('D72 Swap hopA')

    await page.goto(`/batches/${s.batchId}/turns/1`)
    await openTurnStages(page)
    await expect(page.getByText(swapped.name, { exact: false }).first()).toBeVisible()
    // D72 Stop 1: the Turn log names Hop B in its "Changed …" sentence; no line does.
    await expect(page.locator('[data-testid^="turn-line-"]').filter({ hasText: /D72 Swap hopB/ })).toHaveCount(0)
    await expect(page.getByTestId('turn-stage-log').filter({ hasText: /D72 Swap hopB/ })).toHaveCount(1)

    await page.goto(`/batches/${s.batchId}`)
    const a = page.getByTestId('batch-page-line').filter({ hasText: 'D72 Swap hopA' })
    const b = page.getByTestId('batch-page-line').filter({ hasText: 'D72 Swap hopB' })
    await expect(a.getByTestId('batch-page-line-used')).toHaveText('2 lb')
    // Hop B: turn 2's plan only, nothing used.
    await expect(b.getByTestId('batch-page-line-planned')).toHaveText('2 lb')
    await expect(b.getByTestId('batch-page-line-used')).not.toContainText('2 lb')
    await expect(page.getByTestId('batch-log-text').filter({ hasText: 'Checked' }).first()).toContainText('D72 Swap hopA')
  })

  test('D72 gap 13: Yes on the bittering prompt reads "Draft n made · Open", also after a reload', async ({ page }) => {
    const api = await apiAs('brewer1')
    const label = 'D72 Bitter'
    const grain = await makeProduct(`${label} malt`)
    await makeLot(grain, 12, 30)
    const hop = await makeHopProduct(`${label} hop`)
    await makeHopLot(hop, '10', 30, '12')
    const high = await makeHopLot(hop, '10', 20, '20')
    const brand = await recipes.brand(label)
    const r = await recipes.recipe(brand.id, `${label} recipe`, [
      { section: 'grist', product_id: grain.id, amount: 300 },
      { section: 'hop_brew_day', ingredient_id: hop.ingredient_id!, form: 'T90 Pellet', amount: 1.5, bittering: true },
    ])
    // The brand's target is the recipe's own IBU at the expected 12 % lot: drawn at 20 % it misses it.
    const calc = ((await ok(await api.get(`/api/recipe_versions/${r.v10}`))).data as { calc: { ibu: { default: number } } }).calc
    await ok(await api.patch(`/api/brands/${brand.id}`, { data: { target_ibu: String(Math.round(calc.ibu.default)) } }))
    const made = await ok(
      await api.post(`${P}/batches`, { data: { brand_id: brand.id, template_id: await templateId(ALE), brew_on: today(), volume_bbl: 14, tank_ids: [], recipe_version_id: r.v10, turns: 2 } }),
      201,
    )
    const batchId = (made.data as { batches: { id: number }[] }).batches[0].id
    batches.push(batchId)
    await startTurnOne(batchId)
    const hopLine = (await screenOf(batchId)).lines.find((l) => l.section === 'hop_brew_day')!
    await ok(await api.post(`${P}/batches/${batchId}/turns/1/checks`, { data: { line_id: hopLine.id, amount: '1.5', lots: [{ lot_id: high.id, amount: '1.5' }] } }))

    await page.goto(`/batches/${batchId}/turns/1`)
    await openTurnStages(page)
    await expect(page.getByTestId('turn-bittering-default')).toBeVisible()
    await page.getByTestId('turn-bittering-yes').click()
    const madeLine = page.getByTestId('turn-bittering-made')
    await expect(madeLine).toHaveText(/^Draft \d+ made · Open$/)
    await expect(madeLine).not.toContainText('Draft Draft')
    const text = await madeLine.textContent()
    await page.reload()
    await openTurnStages(page)
    await expect(madeLine).toHaveText(text!)
    await expect(page.getByTestId('turn-bittering-open')).toHaveAttribute('href', /\/recipes\/\d+\/versions\/\d+$/)
  })

  test('7096: Link a source asks how many were pitched and keeps the recorded cells', async ({ page }) => {
    const { product, lot } = await strainWithLot('D72 Link', 6)
    const s = await setup('D72 Link', [{ section: 'yeast', product_id: product.id }])
    await startTurnOne(s.batchId)
    const api = await apiAs('brewer1')
    // A pitch with no source: 3 lb, its cells recorded from the weight.
    const made = await api.post(`${P}/batches/${s.batchId}/turns/1/pitches`, { data: { source: 'none', product_id: product.id, lb: '3' } })
    expect([200, 201], await made.text()).toContain(made.status())
    const pitch = (await screenOf(s.batchId)).yeast.pitches[0]

    await page.goto(`/batches/${s.batchId}/turns/1`)
    await openTurnStages(page)
    await page.getByTestId(`turn-pitch-link-${pitch.id}`).click()
    const link = page.getByTestId('turn-pitch-link-dialog')
    await link.getByTestId(`turn-pitch-link-lot-${lot.id}`).click()
    // No amount is assumed: Link without one says so and links nothing.
    await expect(link.getByTestId('turn-pitch-link-amount')).toHaveValue('')
    await expect(link.getByTestId('turn-pitch-link-records')).toBeVisible()
    await expect(link.getByTestId('turn-pitch-link-source-cells')).not.toBeChecked()
    await link.getByRole('button', { name: 'Link' }).click()
    await expect(link).toBeVisible()
    expect((await screenOf(s.batchId)).yeast.pitches[0].source).toBe('none')

    await link.getByTestId('turn-pitch-link-amount').fill('2')
    await link.getByRole('button', { name: 'Link' }).click()
    await expect(link).toHaveCount(0)
    await expect.poll(async () => (await screenOf(s.batchId)).yeast.pitches[0].source).toBe('lot')
    // L13: the cells recorded stay (the box wasn't ticked).
    expect(Number((await screenOf(s.batchId)).yeast.pitches[0].cells_billions)).toBe(Number(pitch.cells_billions))
    expect(Number(pitch.cells_billions)).toBeGreaterThan(0)
  })

  test('7100: Back closes Edit Batch and stays on the batch page', async ({ page }) => {
    const s = await setup('D72 EditBack')
    await page.goto(`/batches/${s.batchId}`)
    await page.getByTestId('batch-page-edit').click()
    const dialog = page.getByTestId('batch-form')
    await expect(dialog).toBeVisible()
    await page.goBack()
    await expectPhoneDialogClosed(page, dialog)
    await expect(page).toHaveURL(new RegExp(`/batches/${s.batchId}$`))
    await expect(page.getByTestId('batch-page-summary')).toBeVisible()
  })
})

test.describe('1366 px (brewer1)', () => {
  test.use({ storageState: authFile('brewer1'), viewport: { width: 1366, height: 768 } })

  test('Show Brew Log fits in the Turns table, not clipped', async ({ page }) => {
    const s = await setup('D72 Clip')
    await startTurnOne(s.batchId)
    await page.goto(`/batches/${s.batchId}`)
    const button = page.getByTestId('batch-page-turn-brew-log-1')
    await expect(button).toBeVisible()
    const fits = await turnsPaper(page).evaluate((el) => el.scrollWidth <= el.clientWidth)
    expect(fits, 'the Turns table scrolls sideways at 1366 px').toBe(true)
    const box = (await button.boundingBox())!
    const paper = (await turnsPaper(page).boundingBox())!
    expect(box.x + box.width).toBeLessThanOrEqual(paper.x + paper.width)
    await expectNoSidewaysScroll(page)
  })
})

test.describe('360 px (brewer1)', () => {
  test.use({ storageState: authFile('brewer1'), viewport: { width: 360, height: 780 }, hasTouch: true })

  test('Show Brew Log is reachable; phone Back closes Edit Batch', async ({ page }) => {
    const s = await setup('D72 Phone')
    await startTurnOne(s.batchId)
    await page.goto(`/batches/${s.batchId}`)
    await expectNoSidewaysScroll(page)
    const button = page.getByTestId('batch-page-turn-brew-log-1')
    await button.scrollIntoViewIfNeeded()
    await expect(button).toBeInViewport()
    await expect(button).toHaveText('Show Brew Log')

    await page.getByTestId('batch-page-edit').click()
    const dialog = page.getByTestId('batch-form')
    await expect(dialog).toBeVisible()
    await page.goBack()
    await expectPhoneDialogClosed(page, dialog)
    await expect(page).toHaveURL(new RegExp(`/batches/${s.batchId}$`))
  })
})

test.describe('the brewhouse device', () => {
  test.use({ storageState: authFile('breweryDevice'), viewport: { width: 1280, height: 800 } })

  test('7099: no Recipe button on the batch page', async ({ page }) => {
    const s = await setup('D72 Device')
    await page.goto(`/batches/${s.batchId}`)
    await expect(page.getByTestId('batch-page-recipe-chip')).toBeVisible()
    await expect(page.getByTestId('batch-page-recipe-open')).toHaveCount(0)
  })
})
