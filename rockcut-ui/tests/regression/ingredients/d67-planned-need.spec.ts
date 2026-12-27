import { test, expect } from '@playwright/test'
import { authFile } from '../../config/test-env'
import { cleanupIngredients, expectNoSidewaysScroll, makeHopLot, makeHopProduct, makeLot, makeProduct, saveProduct, setQuantityDisplay } from './helpers'
import { addDays, Made, today } from '../production/schedule'
import { NeedRecipes } from '../production/need'

// D67 Stop 4, spec §15 "To order" and §5.3 / §7: planned need on To order
// (the minimum-4 / 3 on hand / 2 packs of need case = 3; no minimum, need
// above and below stock), the Planned need cell opening the batches behind
// it, the product page's "Planned need: 110 lb over 2 batches", the Use
// order's per form, and Totals' column. As brewer1 on [TEST-TEMP] products,
// lots, brands, recipes and batches of its own (production/need.ts); batches
// go in `Made.cleanup`, recipes are retired, products in `cleanupIngredients`.

test.use({ storageState: authFile('brewer1') })
test.beforeEach(async () => {
  test.slow()
  // Packs on To order are the reorder offer's either way; the product page reads lb here.
  await setQuantityDisplay('brewer1', 'lb')
})
test.afterAll(async () => {
  await setQuantityDisplay('brewer1', 'packs')
})

const ALE = '[SEED] Standard ale'
const made = new Made()
const recipes = new NeedRecipes()
test.afterEach(async () => {
  await made.cleanup()
  await recipes.cleanup()
  await cleanupIngredients()
})

/** `n` planned 7 bbl batches (1 turn) of a brand whose recipe uses `lb` of `productId` a turn. */
async function batchesNeeding(productId: number, lb: number, n: number, label: string) {
  const brand = await recipes.brand(label)
  await recipes.recipe(brand.id, `${label} recipe`, [{ section: 'grist', product_id: productId, amount: lb }])
  const out = []
  for (let i = 0; i < n; i++) {
    const tank = await made.tank(`FV67${label.slice(-2)}${i}`)
    out.push(await made.plan({ brand_id: brand.id, template: ALE, brew_on: addDays(today(), 10 + 2 * i), volume: 7, tank_ids: [tank.id] }))
  }
  return out
}

test('minimum 4, 3 on hand, nothing on order, 2 sacks of planned need: To order 3; Planned need opens the two batches', async ({ page }) => {
  const grain = await makeProduct('D67 TO min')
  await makeLot(grain, 3, 20)
  expect((await saveProduct(grain.id, { min_on_hand_packs: 4 })).status()).toBe(200)
  const [b1, b2] = await batchesNeeding(grain.id, 55, 2, 'D67 TO mn')

  await page.goto('/ingredients/to-order')
  const row = page.getByTestId(`to-order-${grain.id}`)
  await expect(row.getByTestId(`to-order-${grain.id}-to-order`)).toHaveText('3')
  await expect(row.getByTestId(`to-order-${grain.id}-planned-need`)).toHaveText('110 lb · 2 sacks')
  await expect(page.getByTestId('to-order-table')).toContainText('Planned need')

  await row.getByTestId(`to-order-${grain.id}-planned-need-open`).click()
  const dialog = page.getByTestId('planned-need-dialog')
  await expect(dialog.getByTestId('planned-need-total')).toHaveText('Planned need: 110 lb over 2 batches')
  // In use order: the earlier batch first.
  await expect(dialog.getByTestId('planned-need-row')).toHaveCount(2)
  expect(await dialog.getByTestId('planned-need-row').evaluateAll((rows) => rows.map((r) => Number(r.getAttribute('data-batch-id'))))).toEqual([b1.id, b2.id])
  await expect(dialog.locator(`[data-testid="planned-need-row"][data-batch-id="${b1.id}"]`)).toContainText('55 lb')
  await dialog.getByTestId('planned-need-close').click()
  await expect(dialog).toHaveCount(0)

  // The product page says the same, and opens the same list.
  await page.goto(`/ingredients/products/${grain.id}`)
  await expect(page.getByTestId('product-planned-need')).toHaveText('Planned need: 110 lb over 2 batches')
  await page.getByTestId('product-planned-need').click()
  await expect(page.getByTestId('planned-need-row')).toHaveCount(2)
  await page.getByTestId('planned-need-close').click()

  // Totals (Inventory): today's planned need beside the stock.
  await page.goto('/ingredients/totals')
  await expect(page.getByTestId(`totals-inventory-${grain.id}-planned-need`)).toHaveText('110 lb')
})

test('no minimum: listed with planned need above stock (To order 1); with need below stock, To order is blank', async ({ page }) => {
  const grain = await makeProduct('D67 TO none')
  await makeLot(grain, 2, 20)
  // One batch: 55 lb of 110: listed, nothing to order.
  await batchesNeeding(grain.id, 55, 1, 'D67 TO n1')
  await page.goto('/ingredients/to-order')
  await expect(page.getByTestId(`to-order-${grain.id}-to-order`)).toHaveText('')
  await expect(page.getByTestId(`to-order-${grain.id}-planned-need`)).toHaveText('55 lb · 1 sack')

  // Two more: 165 lb of 110: one sack.
  await batchesNeeding(grain.id, 55, 2, 'D67 TO n2')
  await page.reload()
  await expect(page.getByTestId(`to-order-${grain.id}-to-order`)).toHaveText('1')
  await expect(page.getByTestId(`to-order-${grain.id}-planned-need`)).toHaveText('165 lb · 3 sacks')
})

test('a hop’s Use order shows the form’s planned need; To order at 360 px has no sideways scroll', async ({ page }) => {
  const hop = await makeHopProduct('D67 TO hop')
  await makeHopLot(hop, '11', 20)
  const brand = await recipes.brand('D67 TO hop')
  await recipes.recipe(brand.id, 'D67 TO hop recipe', [{ section: 'hop_brew_day', ingredient_id: hop.ingredient_id, form: 'T90 Pellet', amount: 4 }])
  const tank = await made.tank('FV67HP')
  await made.plan({ brand_id: brand.id, template: ALE, brew_on: addDays(today(), 12), volume: 7, tank_ids: [tank.id] })

  await page.goto(`/ingredients/${hop.ingredient_id}`)
  await expect(page.getByTestId('use-order-t90-pellet-planned-need')).toHaveText('Planned need: 4 lb over 1 batch')

  await page.setViewportSize({ width: 360, height: 800 })
  await page.goto('/ingredients/to-order')
  await expect(page.getByTestId(`to-order-${hop.id}-planned-need-phone`)).toHaveText('Planned need 4 lb · 0.36 boxes')
  await expectNoSidewaysScroll(page)
  await page.getByTestId(`to-order-${hop.id}-planned-need-phone`).click()
  await expect(page.getByTestId('planned-need-dialog')).toBeVisible()
  await page.goBack()
  await expect(page.getByTestId('planned-need-dialog')).toHaveCount(0)
})
