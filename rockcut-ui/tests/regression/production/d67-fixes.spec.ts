import { test, expect, type Page } from '@playwright/test'
import { authFile } from '../../config/test-env'
import { addDays, clearTooltips, Made, openGantt, schedule, snack, today, type SFlag } from './schedule'
import { cleanupIngredients, getOrder, makeLot, makeOrder, makeProduct, makePurchasing, makeSupplier, receiveOrder } from '../ingredients/helpers'
import { apiAs } from './helpers'
import { NeedRecipes, needLine } from './need'

// D67 Stop 5, spec §15 "Shortages and fix buttons" (§6.1, §6.2, L7, L8, L10,
// L13): the shortage flag's four fix buttons, as brewer1 on the Gantt (and
// breweryMgr on a product page for the substitutes list; the brewhouse device
// for what it's offered).
//
//   * Add to an order: the supplier's single open order gets the shortage in
//     whole packs; the flag then says "on order" (it doesn't clear, L7);
//     receiving clears it.
//   * Use a substitute: breweryMgr lists one on the product page; brewer1
//     chooses it on the short batch: the flag clears, Need shows "A → B
//     (substitute)"; Undo puts it back.
//   * Pick another recipe or version: the batch dialog's Recipe picker.
//   * Move the batch: the date filled is the latest day before its brew day
//     that the stock covers (moving later never frees stock: on hand doesn't
//     change and on order doesn't count); moving there clears it.
//
// Worker-safe (D71): each test's brands, recipes, products, lots, supplier,
// orders, tanks and batches are its own [TEST-TEMP] ones (D71 persona copies
// through authFile/apiAs). Batches go in `Made.cleanup`, recipes are retired,
// products, lots and suppliers go in `cleanupIngredients`.

test.use({ storageState: authFile('brewer1'), viewport: { width: 1440, height: 1100 } })
test.beforeEach(() => test.slow())

const ALE = '[SEED] Standard ale'
const made = new Made()
const recipes = new NeedRecipes()
test.afterEach(async () => {
  await made.cleanup()
  await recipes.cleanup()
  await cleanupIngredients()
})

/** "Mar 3", as the flag writes a day. */
const shortDay = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** A planned 14 bbl batch (2 turns of the 7 bbl recipe) of `brandId`, brewed `offset` days from today. */
async function plan(brandId: number, offset: number, tankLabel: string) {
  const tank = await made.tank(tankLabel)
  return made.plan({ brand_id: brandId, template: ALE, brew_on: addDays(today(), offset), volume: 14, tank_ids: [tank.id] })
}

const shortKey = (batchId: number, productId: number) => `ingredient_short:${batchId}:p${productId}`
const flagOf = async (key: string): Promise<SFlag | undefined> => (await schedule()).flags.find((f) => f.key === key)

async function openBatch(page: Page, id: number) {
  await clearTooltips(page)
  await page.getByTestId(`gantt-bar-${id}-0`).click()
  await expect(page.getByTestId('batch-dialog')).toBeVisible()
}

test('Add to an order: the single open order gets the shortage in whole packs, the flag says “on order”, receiving clears it', async ({ page }) => {
  const { product, supplier, offer } = await makePurchasing('D67 fix order')
  // 2 sacks (110 lb) on hand; one sack already on an open order of the test's own supplier (its latest order's offer).
  await makeLot(product, 2, 30)
  const open = await makeOrder(supplier.id, [{ offerId: offer.id, packs: 1 }])
  const brand = await recipes.brand('D67 Fix order')
  await recipes.recipe(brand.id, 'D67 Fix order recipe', [{ section: 'grist', product_id: product.id, amount: 100 }])
  const b = await plan(brand.id, 10, 'FV67F1')
  const key = shortKey(b.id, product.id)
  const day = shortDay(addDays(today(), 10))

  // 200 lb a batch, 110 on hand: 90 short; the order never covers it (L7).
  const f = await flagOf(key)
  expect(f?.message).toMatch(new RegExp(`: ${esc(product.display_name)} short 90 lb on ${day} \\(1 pack on order\\)$`))

  await openGantt(page)
  await openBatch(page, b.id)
  const row = page.getByTestId(`flag-${key}`)
  await row.getByTestId('fix-add-to-order').click()
  const dialog = page.getByTestId('order-dialog')
  await expect(dialog).toBeVisible()
  // The open order, its line now 1 + 2 sacks (90 lb in 55 lb sacks: 2).
  await expect(dialog.getByTestId('order-line-0-packs')).toHaveValue('3')
  await expect(dialog.getByTestId('order-line-1-packs')).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(dialog).toBeHidden()
  await expect(row).toContainText('short 90 lb')
  await expect(row).toContainText('(3 packs on order)')
  expect((await getOrder(open.id)).lines.map((l) => l.packs_ordered)).toEqual([3])

  // Received: 110 + 165 lb covers the 200.
  await receiveOrder(await getOrder(open.id))
  await expect.poll(async () => (await flagOf(key)) ?? null).toBeNull()
  await page.reload()
  await openBatch(page, b.id)
  await expect(page.getByTestId(`flag-${key}`)).toHaveCount(0)
})

test('QA gap 4: an offer with no current price says why Save waits; the order reopened by a second Add to an order keeps its price', async ({ page }) => {
  const product = await makeProduct('D67 gap4')
  const supplier = await makeSupplier('D67 gap4 supplier')
  const api = await apiAs('brewer1')
  // Its only offer: the test's own supplier, no price (makeProduct's [SEED] BSG offer goes, so no
  // other test's open BSG order is reused).
  for (const o of product.offers) expect((await api.delete(`/api/supplier_offers/${o.id}`)).status()).toBe(204)
  const res = await api.post('/api/supplier_offers', { data: { product_id: product.id, supplier_party_id: supplier.id, pack_size: '55', form: 'whole' } })
  expect(res.status(), await res.text()).toBe(201)
  await makeLot(product, 2, 30)
  const brand = await recipes.brand('D67 Gap4')
  await recipes.recipe(brand.id, 'D67 Gap4 recipe', [{ section: 'grist', product_id: product.id, amount: 100 }])
  const b = await plan(brand.id, 10, 'FV67G4')
  const key = shortKey(b.id, product.id)

  await openGantt(page)
  await openBatch(page, b.id)
  await page.getByTestId(`flag-${key}`).getByTestId('fix-add-to-order').click()
  const dialog = page.getByTestId('order-dialog')
  await expect(dialog).toBeVisible()
  await expect(dialog.getByTestId('order-line-0-price')).toHaveValue('')
  await expect(dialog.getByTestId('order-line-0')).toContainText('No current price: enter a price for this line')
  await expect(dialog.getByRole('button', { name: 'Save' })).toBeDisabled()
  await dialog.getByTestId('order-line-0-price').fill('100')
  await expect(dialog.getByTestId('order-line-0')).toContainText('No current price')
  await expect(dialog.getByTestId('order-line-0')).not.toContainText('enter a price')
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(dialog).toBeHidden()

  // The second Add to an order opens that order: the same line, its packs added, its $100 kept.
  await page.getByTestId(`flag-${key}`).getByTestId('fix-add-to-order').click()
  await expect(dialog).toBeVisible()
  await expect(dialog.getByTestId('order-line-0-packs')).toHaveValue('4')
  await expect(dialog.getByTestId('order-line-0-price')).toHaveValue('100')
  await expect(dialog.getByTestId('order-line-1')).toHaveCount(0)
  await page.keyboard.press('Escape')

  // The test's open order goes (cancelled), so its supplier can be removed.
  const orderId = (await (await api.get(`/api/ingredient_reorder/target?product_id=${product.id}&quantity=1`)).json()).data.order_id as number
  expect((await (await apiAs('owner')).post(`/api/purchase_orders/${orderId}/cancel`)).status()).toBe(200)
})

test('Use a substitute: breweryMgr lists it on the product page; brewer1 chooses it: the flag clears, Need shows it; Undo puts it back', async ({ page, browser }) => {
  const grain = await makeProduct('D67 fix pils')
  const barke = await makeProduct('D67 fix barke')
  await makeLot(grain, 2, 30)
  await makeLot(barke, 10, 30)
  const brand = await recipes.brand('D67 Fix sub')
  await recipes.recipe(brand.id, 'D67 Fix sub recipe', [{ section: 'grist', product_id: grain.id, amount: 100 }])
  const b = await plan(brand.id, 10, 'FV67S1')
  const key = shortKey(b.id, grain.id)
  expect(await flagOf(key)).toBeDefined()

  // As breweryMgr, on the grain's product page.
  const mgr = await browser.newContext({ storageState: authFile('breweryMgr') })
  const mp = await mgr.newPage()
  await mp.goto(`/ingredients/products/${grain.id}`)
  const section = mp.getByTestId('product-substitutes')
  await expect(section.getByTestId('substitutes-empty')).toBeVisible()
  await expect(async () => {
    if ((await mp.getByRole('listbox').count()) > 0) await mp.keyboard.press('Escape')
    await section.getByTestId('substitute-add-pick').click()
    const item = mp.getByTestId(`substitute-add-option-${barke.id}`)
    await item.focus()
    await item.press('Enter')
    await expect(mp.getByRole('listbox')).toHaveCount(0, { timeout: 2000 })
    await expect(section.getByTestId('substitute-add')).toBeEnabled({ timeout: 2000 })
  }).toPass({ timeout: 15_000 })
  await section.getByTestId('substitute-add').click()
  await expect(section.getByTestId(`substitute-row-${barke.id}`)).toContainText(barke.display_name)
  await expect(section.getByTestId(`substitute-row-${barke.id}`)).toContainText('550 lb on hand')
  await mgr.close()

  // As brewer1, from the short batch's flag.
  await openGantt(page)
  await openBatch(page, b.id)
  await page.getByTestId(`flag-${key}`).getByTestId('fix-substitute').click()
  const d = page.getByTestId('substitute-dialog')
  await expect(d.getByTestId(`substitute-option-${barke.id}`)).toContainText('550 lb on hand')
  await d.getByTestId('substitute-save').click()
  await expect(d).toBeHidden()
  await expect(snack(page)).toContainText('(substitute).')
  await expect(page.getByTestId(`flag-${key}`)).toHaveCount(0)
  expect(await flagOf(key)).toBeUndefined()

  await page.getByTestId('batch-need-toggle').click()
  await expect(needLine(page, `${grain.display_name} → ${barke.display_name} (substitute)`)).toHaveCount(1)
  await page.getByTestId('batch-history-toggle').click()
  await expect(page.getByTestId('batch-history')).toContainText(`Substitute: ${grain.display_name} → ${barke.display_name}`)

  await page.getByTestId('gantt-undo').click()
  await expect(snack(page)).toHaveText('Undone.')
  await expect.poll(async () => (await flagOf(key))?.kind ?? null).toBe('ingredient_short')
  await expect(needLine(page, grain.display_name)).toHaveCount(1)
})

test('Pick another recipe or version: the Recipe picker, from the Flags list; the smaller recipe clears it', async ({ page }) => {
  const grain = await makeProduct('D67 fix recipe')
  await makeLot(grain, 2, 30)
  const brand = await recipes.brand('D67 Fix recipe')
  // The brand's first recipe in use is the default: the big one.
  await recipes.recipe(brand.id, 'D67 Fix big', [{ section: 'grist', product_id: grain.id, amount: 100 }])
  const small = await recipes.recipe(brand.id, 'D67 Fix small', [{ section: 'grist', product_id: grain.id, amount: 10 }])
  const b = await plan(brand.id, 10, 'FV67R1')
  const key = shortKey(b.id, grain.id)
  expect(await flagOf(key)).toBeDefined()

  await openGantt(page)
  await page.getByTestId('gantt-flags').click()
  await page.getByTestId(`flag-${key}`).getByTestId('fix-recipe').click()
  await expect(page.getByTestId('flags-dialog')).toBeHidden()
  await expect(page.getByTestId('batch-dialog')).toBeVisible()
  await expect(page.getByTestId('batch-recipe')).toBeFocused()
  await page.getByTestId('batch-recipe').click()
  await page.getByTestId(`batch-recipe-${small.v10}`).click()
  await page.getByTestId('batch-recipe-save').click()
  await expect(snack(page)).toContainText('recipe saved.')
  await expect.poll(async () => (await flagOf(key)) ?? null).toBeNull()
  await expect(page.getByTestId(`flag-${key}`)).toHaveCount(0)
})

test('Move the batch: filled with the latest day before its brew day that the stock covers; moving there clears it', async ({ page }) => {
  const grain = await makeProduct('D67 fix move')
  // 4 sacks (220 lb): the first batch's 200 lb only.
  await makeLot(grain, 4, 30)
  const brand = await recipes.brand('D67 Fix move')
  await recipes.recipe(brand.id, 'D67 Fix move recipe', [{ section: 'grist', product_id: grain.id, amount: 100 }])
  const first = await plan(brand.id, 10, 'FV67V1')
  const second = await plan(brand.id, 14, 'FV67V2')
  const key = shortKey(second.id, grain.id)
  expect(await flagOf(key)).toBeDefined()
  expect(await flagOf(shortKey(first.id, grain.id))).toBeUndefined()

  await openGantt(page)
  await openBatch(page, second.id)
  await page.getByTestId(`flag-${key}`).getByTestId('fix-move-batch').click()
  const d = page.getByTestId('move-batch-dialog')
  // Brewed the day before the first, it draws first.
  const covered = addDays(today(), 9)
  await expect(d.getByTestId('move-batch-hint')).toContainText('The stock covers it if it brews on')
  await expect(d.getByTestId('move-batch-day')).toHaveValue(covered)
  await d.getByTestId('move-batch-save').click()
  // D47's move prompt for the steps that follow brew day.
  await page.getByTestId('move-apply').click()
  await expect(d).toBeHidden()
  await expect.poll(async () => (await flagOf(key)) ?? null).toBeNull()
  // Now the first batch is the one short.
  await expect.poll(async () => (await flagOf(shortKey(first.id, grain.id)))?.kind ?? null).toBe('ingredient_short')
})

test.describe('the brewhouse device', () => {
  test.use({ storageState: authFile('breweryDevice') })

  test('sees the shortage flag with Use a substitute and Move the batch, never Add to an order (§11)', async ({ page }) => {
    const grain = await makeProduct('D67 fix device')
    await makeLot(grain, 1, 30)
    const brand = await recipes.brand('D67 Fix device')
    await recipes.recipe(brand.id, 'D67 Fix device recipe', [{ section: 'grist', product_id: grain.id, amount: 100 }])
    const b = await plan(brand.id, 10, 'FV67D1')
    const key = shortKey(b.id, grain.id)

    await openGantt(page)
    await page.getByTestId('gantt-flags').click()
    const row = page.getByTestId(`flag-${key}`)
    await expect(row).toContainText('short 145 lb')
    await expect(row.getByTestId('fix-substitute')).toBeVisible()
    await expect(row.getByTestId('fix-move-batch')).toBeVisible()
    await expect(row.getByTestId('fix-recipe')).toBeVisible()
    await expect(row.getByTestId('fix-add-to-order')).toHaveCount(0)
  })
})
