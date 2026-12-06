import { test, expect, type Page } from '@playwright/test'
import { authFile } from '../../config/test-env'
import {
  SACK,
  adoptProduct,
  apiAs,
  cleanupIngredients,
  denverToday,
  expectLotOnHand,
  expectOnHand,
  getProduct,
  lotsOf,
  makeLot,
  makeProduct,
  movementsOf,
  pick,
  quantityDisplayOf,
  setQuantityDisplay,
  tempTag,
} from './helpers'

// D60 spec §9, as `brewer1` (Brewery employee): conversions on a new
// product, offers and prices, movements with the sacks/lb toggle, loans,
// over on-hand, oldest first (and expired lots). (D68 Stop 1: the old recipe lot picker is gone.)

test.use({ storageState: authFile('brewer1') })
test.beforeEach(async () => setQuantityDisplay('brewer1', 'packs'))
test.afterAll(async () => {
  await setQuantityDisplay('brewer1', 'packs')
  await cleanupIngredients()
})

const dialog = (page: Page, id: string) => page.getByTestId(id)

async function recordMovement(page: Page, opts: { kind?: string; lot?: RegExp; packs?: string; lb?: string; partner?: string }) {
  await page.getByTestId('product-record-movement').click()
  const d = dialog(page, 'movement-dialog')
  if (opts.kind) await pick(page, d, 'Kind', opts.kind)
  if (opts.lot) await pick(page, d, 'Lot', opts.lot)
  if (opts.partner) await pick(page, d, 'Partner brewery', opts.partner)
  if (opts.packs) await d.getByTestId('movement-quantity-packs').fill(opts.packs)
  if (opts.lb) await d.getByTestId('movement-quantity-lb').fill(opts.lb)
  return d
}

test('B1: a new maltster product with color entered as 3.0 SRM shows 2.78 °L "entered as 3.0 SRM"', async ({ page }) => {
  const name = tempTag('B1 SRM')
  await page.goto('/ingredients')
  await page.getByTestId('ingredients-add-button').click()
  await page.getByTestId('add-maltster-product').click()
  const d = dialog(page, 'product-dialog')
  await pick(page, d, 'Grain', /^2-Row$/)
  await pick(page, d, 'Maltster', /^Rahr$/)
  await d.getByTestId('product-name').fill(name)
  await d.getByTestId('convert-color_lovibond').click()
  const convert = page.getByTestId('convert-dialog-color_lovibond')
  await pick(page, convert, 'Unit', /^SRM$/)
  await convert.getByTestId('convert-value').fill('3.0')
  await expect(convert.getByTestId('convert-stored')).toHaveText('Stored as: 2.78 °L')
  await convert.getByTestId('convert-use').click()
  await expect(convert).toHaveCount(0)
  await expect(d.getByTestId('feature-color_lovibond')).toHaveValue('2.78')

  const created = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith('/api/ingredient_products'))
  await d.getByRole('button', { name: 'Save' }).click()
  const res = await created
  expect(res.status()).toBe(201)
  const id = (await res.json()).data.id as number
  adoptProduct(id)

  await expect(page).toHaveURL(new RegExp(`/ingredients/products/${id}$`))
  await expect(page.getByTestId('product-spec-color_lovibond')).toHaveText('2.78 °L')
  await expect(page.getByTestId('product-spec-color_lovibond-entered')).toHaveText('entered as 3.0 SRM')
  const color = (await getProduct(id)).features.color_lovibond
  expect(Number(color.value)).toBe(2.78)
  expect([Number(color.entered_value), color.entered_unit]).toEqual([3, 'srm'])
})

test('B2: a BSG offer at $48.50/sack; $51.00 from next month leaves today at $48.50, both in the history', async ({ page }) => {
  const product = await makeProduct('B2 offers')
  // makeProduct's offer is BSG already; this one is added on screen.
  await page.goto(`/ingredients/products/${product.id}`)
  await page.getByTestId('product-add-offer').click()
  const d = dialog(page, 'offer-dialog')
  await pick(page, d, 'Supplier', /^BSG$/)
  await d.getByLabel('Order name').fill('[TEST-TEMP] Rahr - Standard 2-row (milled)')
  await d.getByTestId('offer-pack-size').fill('55')
  await pick(page, d, 'We order it', /^Milled$/)
  const created = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith('/api/supplier_offers'))
  await d.getByRole('button', { name: 'Save' }).click()
  const offerId = (await (await created).json()).data.id as number
  await expect(d).toHaveCount(0)

  const addPrice = async (price: string, on: string) => {
    await page.getByTestId(`offer-add-price-${offerId}`).click()
    const p = dialog(page, 'price-dialog')
    await p.getByTestId('price-per-pack').fill(price)
    await p.getByTestId('price-effective-on').fill(on)
    await p.getByRole('button', { name: 'Save' }).click()
    await expect(p).toHaveCount(0)
  }
  const today = new Date()
  const nextMonth = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 1)).toISOString().slice(0, 10)
  await addPrice('48.50', '2026-01-01')
  await expect(page.getByTestId(`offer-price-${offerId}`)).toHaveText('$48.50')
  await addPrice('51.00', nextMonth)
  await expect(page.getByTestId(`offer-price-${offerId}`)).toHaveText('$48.50')

  await page.getByTestId(`offer-history-${offerId}`).click()
  const rows = page.getByTestId(`price-history-${offerId}`).getByTestId('price-history-row')
  await expect(rows).toHaveCount(2)
  await expect(rows.nth(0)).toContainText(`${nextMonth}: $51.00/sack`)
  await expect(rows.nth(1)).toContainText('2026-01-01: $48.50/sack')
  await expect(rows.nth(1)).toContainText('(current)')
  const offer = (await getProduct(product.id)).offers.find((o) => o.id === offerId)!
  expect(Number(offer.current_price?.price_per_pack)).toBe(48.5)
})

test('B3: "Used in brewing" 2 sacks 10 lb leaves 9 sacks 45 lb; total lb shows 540 lb; brewer2’s toggle is unchanged', async ({ page }) => {
  await setQuantityDisplay('brewer2', 'packs')
  const product = await makeProduct('B3 toggle')
  await makeLot(product, 12, 10)
  await page.goto(`/ingredients/products/${product.id}`)
  await expect(page.getByTestId('product-on-hand')).toHaveText('12 sacks')

  const d = await recordMovement(page, { packs: '2', lb: '10' })
  await d.getByRole('button', { name: 'Save' }).click()
  await expect(d).toHaveCount(0)
  await expect(page.getByTestId('product-on-hand')).toHaveText('9 sacks 45 lb')
  await expectOnHand(product.id, 540)

  await page.getByTestId('quantity-toggle-lb').click()
  await expect(page.getByTestId('product-on-hand')).toHaveText('540 lb')
  await expect.poll(() => quantityDisplayOf('brewer1')).toBe('lb')
  expect(await quantityDisplayOf('brewer2')).toBe('packs')
  // Saved on the account: a reload keeps it.
  await page.reload()
  await expect(page.getByTestId('product-on-hand')).toHaveText('540 lb')
})

test('B4: "Loaned out" needs a partner brewery; a use larger than on hand is refused with the on-hand', async ({ page }) => {
  const product = await makeProduct('B4 loan')
  await makeLot(product, 12, 10)
  await page.goto(`/ingredients/products/${product.id}`)

  const posts: string[] = []
  page.on('request', (r) => {
    if (r.method() === 'POST' && r.url().endsWith('/api/inventory_movements')) posts.push(r.url())
  })
  let d = await recordMovement(page, { kind: 'Loaned out', packs: '3' })
  await d.getByRole('button', { name: 'Save' }).click()
  await expect(d.getByRole('alert')).toHaveText('Pick the partner brewery for a trade or loan')
  await expect(d.getByText('Required for trades and loans')).toBeVisible()
  expect(posts).toHaveLength(0)
  await pick(page, d, 'Partner brewery', '[SEED] Mountain Brewing')
  await d.getByRole('button', { name: 'Save' }).click()
  await expect(d).toHaveCount(0)
  await expect(page.getByTestId('product-on-hand')).toHaveText('9 sacks')
  await expectOnHand(product.id, 9 * SACK)
  const loan = (await movementsOf(product.id)).find((m) => m.kind === 'loaned_out')
  expect(Number(loan?.quantity)).toBe(-3 * SACK)
  await expect(page.getByTestId('product-movements')).toContainText('[SEED] Mountain Brewing')

  d = await recordMovement(page, { packs: '20' })
  await expect(d.getByText('On hand: 9 sacks')).toBeVisible()
  await d.getByRole('button', { name: 'Save' }).click()
  // Gap 1: plain words in the person's sacks/lb, no field name.
  await expect(d.getByRole('alert')).toHaveText("That's more than the 9 sacks on hand")
  await d.getByRole('button', { name: 'Cancel' }).click()
  await expectOnHand(product.id, 9 * SACK)
})

test('B5: oldest first empties the older lot (Depleted) and takes the rest from the newer, as two movements; then 1 sack from the newer by choice', async ({ page }) => {
  const product = await makeProduct('B5 oldest')
  const older = await makeLot(product, 3, 30)
  const newer = await makeLot(product, 10, 7)
  await page.goto(`/ingredients/products/${product.id}`)

  let d = await recordMovement(page, { packs: '5' })
  await expect(d.getByLabel('Lot')).toHaveText('Oldest first')
  await d.getByRole('button', { name: 'Save' }).click()
  await expect(d).toHaveCount(0)
  await expect(page.getByTestId(`lot-status-${older.id}`)).toHaveText('Depleted')
  await expect(page.getByTestId(`lot-on-hand-${older.id}`)).toHaveText('0 lb')
  await expect(page.getByTestId(`lot-on-hand-${newer.id}`)).toHaveText('8 sacks')
  await expectLotOnHand(older.id, product.id, 0)
  await expectLotOnHand(newer.id, product.id, 8 * SACK)
  const used = (await movementsOf(product.id)).filter((m) => m.kind === 'used')
  expect(used.map((m) => [m.lot_id, Number(m.quantity)]).sort()).toEqual(
    [
      [older.id, -3 * SACK],
      [newer.id, -2 * SACK],
    ].sort(),
  )

  d = await recordMovement(page, { lot: new RegExp(escape(newer.lot_number!)), packs: '1' })
  await d.getByRole('button', { name: 'Save' }).click()
  await expect(d).toHaveCount(0)
  await expect(page.getByTestId(`lot-on-hand-${newer.id}`)).toHaveText('7 sacks')
  await expectLotOnHand(newer.id, product.id, 7 * SACK)
  await expectOnHand(product.id, 7 * SACK)
})

test('B6: oldest first skips an expired lot; the expired lot picked by hand works', async ({ page }) => {
  const product = await makeProduct('B6 expired')
  const older = await makeLot(product, 3, 30)
  const newer = await makeLot(product, 10, 7)
  await page.goto(`/ingredients/products/${product.id}`)

  // Mark the older lot Expired on its dialog.
  await page.getByTestId(`lot-row-${older.id}`).click()
  const lotDialog = dialog(page, 'grain-lot-dialog')
  await lotDialog.getByTestId('lot-expired').check()
  await lotDialog.getByRole('button', { name: 'Save' }).click()
  await expect(lotDialog).toHaveCount(0)
  await expect(page.getByTestId(`lot-status-${older.id}`)).toHaveText('Expired')
  // D61 carry-over 3: the header, Count, Record movement and the Grains list say it the same way.
  const onHand = '10 sacks usable · 3 sacks expired'
  await expect(page.getByTestId('product-on-hand')).toHaveText(onHand)
  await page.getByTestId('product-count').click()
  const count = dialog(page, 'count-dialog')
  await expect(count.getByTestId('count-on-hand')).toHaveText(onHand)
  await count.getByRole('button', { name: 'Cancel' }).click()
  await expect(count).toHaveCount(0)

  let d = await recordMovement(page, { packs: '2' })
  // Gap 1: Oldest first can take only what isn't expired; the expired stock is noted.
  await expect(d.getByText(`On hand: ${onHand} (pick that lot to use it)`)).toBeVisible()
  await d.getByRole('button', { name: 'Save' }).click()
  await expect(d).toHaveCount(0)
  await expectLotOnHand(older.id, product.id, 3 * SACK)
  await expectLotOnHand(newer.id, product.id, 8 * SACK)
  await expect(page.getByTestId(`lot-on-hand-${newer.id}`)).toHaveText('8 sacks')

  d = await recordMovement(page, { lot: new RegExp(`${escape(older.lot_number!)}.*Expired`), packs: '1' })
  await d.getByRole('button', { name: 'Save' }).click()
  await expect(d).toHaveCount(0)
  await expect(page.getByTestId(`lot-on-hand-${older.id}`)).toHaveText('2 sacks')
  await expectLotOnHand(older.id, product.id, 2 * SACK)
  expect((await getProduct(product.id)).expired).toBe(String(2 * SACK))

  await page.goto('/ingredients')
  await expect(page.getByTestId(`grain-on-hand-${product.id}`)).toHaveText('8 sacks usable · 2 sacks expired')
})

// B7 (the old Recipe Grain Bill's lot picker and Est. OG) went with the old
// recipe pages in D68 Stop 1. A lot preference picker comes with the new
// editor (Stop 3).

test('B8: Delete on a lot asks first, naming its stock; Cancel keeps it. The sack size is fixed after its first movement', async ({ page }) => {
  const product = await makeProduct('B8 delete')
  const keep = await makeLot(product, 4, 5)
  const gone = await makeLot(product, 2, 3)
  await page.goto(`/ingredients/products/${product.id}`)

  await page.getByTestId(`lot-row-${gone.id}`).click()
  const lotDialog = dialog(page, 'grain-lot-dialog')
  await expect(lotDialog.getByTestId('grain-lot-pack-size')).toBeEnabled()
  await lotDialog.getByTestId('lot-delete').click()
  const confirm = page.getByTestId('lot-delete-confirm')
  await expect(confirm).toContainText(`Delete lot ${gone.lot_number}? Its Opening amount 2 sacks (110 lb) goes too.`)
  await confirm.getByRole('button', { name: 'Cancel' }).click()
  await expect(confirm).toHaveCount(0)
  await expect(lotDialog).toBeVisible()
  expect((await lotsOf(product.id)).map((l) => l.id)).toContain(gone.id)
  await lotDialog.getByTestId('lot-delete').click()
  await confirm.getByRole('button', { name: 'Delete' }).click()
  await expect(lotDialog).toHaveCount(0)
  expect((await lotsOf(product.id)).map((l) => l.id)).toEqual([keep.id])
  await expectOnHand(product.id, 4 * SACK)

  // Gap 14: after a movement past its first, the sack size can't change.
  const d = await recordMovement(page, { packs: '1' })
  await d.getByRole('button', { name: 'Save' }).click()
  await expect(d).toHaveCount(0)
  // Lead decisions 4: the lot and its movements come from two queries. Wait for
  // both to show the movement (the row's on-hand, the history), then open; the
  // dialog reads the live lot and disables Delete from either one.
  await expect(page.getByTestId(`lot-on-hand-${keep.id}`)).toHaveText('3 sacks')
  await expect(page.getByTestId('product-movements')).toContainText('Used in brewing')
  await page.getByTestId(`lot-row-${keep.id}`).click()
  await expect(lotDialog.getByTestId('lot-delete')).toBeDisabled()
  await expect(lotDialog.getByTestId('grain-lot-pack-size')).toBeDisabled()
  await expect(lotDialog.getByText('Fixed: the lot has movements after its first')).toBeVisible()
  // Gap 15: nor can it be deleted; Delete is disabled with the reason.
  await expect(lotDialog.getByTestId('lot-delete-reason')).toHaveText('This lot has movements after its first; correct it with a movement or a count')
  await lotDialog.getByRole('button', { name: 'Cancel' }).click()
})

// D68 Stop 2: B10 is back on the new recipe lines: a lot a recipe line
// prefers (§14 A6) can't be deleted. The line is made through the API.
test('B10: a lot a recipe line prefers shows Delete disabled with the reason (gap 15)', async ({ page }) => {
  const api = await apiAs('brewer1')
  type Res = { status(): number; text(): Promise<string>; json(): Promise<{ data: Data }> }
  type Data = { id: number; lock_version: number; drafts: { id: number; lock_version: number }[]; lines: { id: number; preferred_lot_id: number | null }[] }
  const ok = async (res: Res, want: number): Promise<Data> => {
    expect(res.status(), await res.text()).toBe(want)
    return (await res.json()).data
  }
  const brand = await ok(await api.post('/api/brands', { data: { name: tempTag('B10 brand') } }), 201)
  const recipe = await ok(await api.post('/api/recipes', { data: { brand_id: brand.id } }), 201)
  const draft = recipe.drafts[0]
  const product = await makeProduct('B10 used')
  const lot = await makeLot(product, 2, 3)
  const v = await ok(
    await api.post(`/api/recipe_versions/${draft.id}/lines`, {
      data: { section: 'grist', product_id: product.id, amount_text: '100', preferred_lot_id: lot.id, lock_version: draft.lock_version },
    }),
    200,
  )
  const line = v.lines.find((l) => l.preferred_lot_id === lot.id)!
  try {
    await page.goto(`/ingredients/products/${product.id}`)
    await page.getByTestId(`lot-row-${lot.id}`).click()
    const lotDialog = dialog(page, 'grain-lot-dialog')
    await expect(lotDialog.getByTestId('lot-delete')).toBeDisabled()
    await expect(lotDialog.getByTestId('lot-delete-reason')).toHaveText("A recipe prefers this lot, so it can't be deleted")
    // Only its first movement: the sack size can still change.
    await expect(lotDialog.getByTestId('grain-lot-pack-size')).toBeEnabled()
    await lotDialog.getByRole('button', { name: 'Cancel' }).click()
  } finally {
    // The line goes (so the lot can go with its product); the draft is the
    // recipe's only version, so the recipe is retired and its [TEST-TEMP]
    // brand left for the synthetic clean-up.
    await ok(await api.delete(`/api/recipe_versions/${draft.id}/lines/${line.id}`, { data: { lock_version: v.lock_version } }), 200)
    await ok(await api.patch(`/api/recipes/${recipe.id}`, { data: { status: 'retired' } }), 200)
  }
})

test('B9: a count that matches on-hand is recorded as "Counted, no change"; dates stop at today', { tag: '@smoke' }, async ({ page }) => {
  const product = await makeProduct('B9 count')
  await makeLot(product, 3, 4)
  await page.goto(`/ingredients/products/${product.id}`)
  const today = denverToday()

  await page.getByTestId('product-count').click()
  const d = dialog(page, 'count-dialog')
  await expect(d.getByTestId('count-date')).toHaveAttribute('max', today)
  await d.getByTestId('count-total-packs').fill('3')
  await d.getByRole('button', { name: 'Save count' }).click()
  await expect(d).toHaveCount(0)
  const [count] = (await movementsOf(product.id)).filter((m) => m.kind === 'count')
  expect(Number(count.quantity)).toBe(0)
  await expect(page.getByTestId(`movement-kind-${count.id}`)).toHaveText('Counted, no change')
  await expect(page.getByTestId(`movement-row-${count.id}`)).toContainText('Jake Brewer')
  await expectOnHand(product.id, 3 * SACK)

  const m = await recordMovement(page, { packs: '1' })
  await expect(m.getByTestId('movement-date')).toHaveAttribute('max', today)
  await m.getByRole('button', { name: 'Cancel' }).click()
})

function escape(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

test('B11: more than 2 decimals of lb is refused under the box, in Record movement and Count; nothing is sent (gap 16, D61 carry-over 4)', async ({ page }) => {
  const product = await makeProduct('B11 tiny')
  await makeLot(product, 2, 3)
  await page.goto(`/ingredients/products/${product.id}`)
  let writes = 0
  page.on('request', (r) => {
    if (r.method() === 'POST' && /\/api\/(inventory_movements|ingredient_products\/\d+\/count)$/.test(r.url())) writes++
  })

  const d = await recordMovement(page, { lb: '1.555' })
  await expect(d.getByText('Use at most 2 decimals')).toBeVisible()
  await expect(d.getByRole('button', { name: 'Save' })).toBeDisabled()
  await d.getByTestId('movement-quantity-lb').fill('0.001')
  await expect(d.getByText('Use at most 2 decimals')).toBeVisible()
  await d.getByTestId('movement-quantity-lb').fill('0.01')
  await expect(d.getByText('Use at most 2 decimals')).toHaveCount(0)
  await expect(d.getByRole('button', { name: 'Save' })).toBeEnabled()
  await d.getByRole('button', { name: 'Cancel' }).click()

  await page.getByTestId('product-count').click()
  const c = dialog(page, 'count-dialog')
  await c.getByTestId('count-total-lb').fill('1.555')
  await expect(c.getByText('Use at most 2 decimals')).toBeVisible()
  await expect(c.getByRole('button', { name: 'Save count' })).toBeDisabled()
  await c.getByRole('button', { name: 'Cancel' }).click()

  expect(writes).toBe(0)
  await expectOnHand(product.id, 2 * SACK)
})
