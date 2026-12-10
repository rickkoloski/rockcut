import { test, expect, type Page } from '@playwright/test'
import { authFile } from '../../config/test-env'
import {
  apiAs,
  cleanupIngredients,
  denverToday,
  expectNoSidewaysScroll,
  expectPhoneDialogClosed,
  getProduct,
  lotsOf,
  makeHopLot,
  makeHopProduct,
  makeOrder,
  movementsOf,
  openDialog,
  pick,
  setQuantityDisplay,
  tempTag,
} from './helpers'

// D67 Stop 3, spec §15 "Locations" (all five) and the Ready to use settings
// (§8.3; the flag is Stop 5). As brewer1 on [TEST-TEMP] hop products of its
// own (moves, receiving, counts), breweryMgr for the Locations list and Ready
// to use. The [SEED] and reference lots are only read. The Locations list's
// [TEST-TEMP] location is deactivated after (it never holds stock); the next
// `mix rockcut.synthetic.setup` deletes it. Ready to use is the one shared
// settings row: the edit test puts it back in afterEach (tests/impact.ts
// SHARED_STATE).

test.use({ storageState: authFile('brewer1') })
test.beforeEach(async () => {
  test.slow()
  await setQuantityDisplay('brewer1', 'lb')
})
// brewer1 back on packs (the seed's default), as brewer.spec leaves it: other specs assume it.
test.afterAll(async () => {
  await setQuantityDisplay('brewer1', 'packs')
  await cleanupIngredients()
})

interface Loc {
  id: number
  name: string
  active: boolean
}

async function locations(): Promise<Loc[]> {
  return (await (await (await apiAs('brewer1')).get('/api/stock_locations')).json()).data
}

async function locationId(name: string) {
  return (await locations()).find((l) => l.name === name)!.id
}

type ByLocation = { location_id: number; name: string; on_hand: string }[]

/** A lot's on hand per location name (lb), from the API. */
async function lotAt(productId: number, lotId: number): Promise<Record<string, number>> {
  const lot = (await lotsOf(productId)).find((l) => l.id === lotId) as unknown as { on_hand_by_location: ByLocation }
  return Object.fromEntries(lot.on_hand_by_location.map((r) => [r.name, Number(r.on_hand)]))
}

async function hopLot(label: string, lb = '44') {
  const product = await makeHopProduct(label)
  const lot = await makeHopLot(product, lb, 10)
  return { product, lot }
}

async function openProduct(page: Page, id: number) {
  await page.goto(`/ingredients/products/${id}`)
  await expect(page.getByTestId('product-on-hand')).toBeVisible()
}

test.describe('§15 Locations', () => {
  test('L1: after the migration a grain lot is all in the Warehouse and a process aid On-site', async () => {
    const api = await apiAs('brewer1')
    const products = (await (await api.get('/api/ingredient_products')).json()).data as { id: number; display_name: string; category_key: string; category: { name: string } | null }[]
    const where = async (p: { id: number }) => {
      const lots = (await (await api.get(`/api/ingredient_lots?product_id=${p.id}`)).json()).data as { lot_number: string | null; on_hand: string; on_hand_by_location: ByLocation }[]
      return lots.filter((l) => Number(l.on_hand) > 0 && (l.lot_number ?? '').startsWith('[SEED]'))
    }
    // [SEED] Rahr 2-Row A (the seeded grain lot that isn't split).
    const rahr = products.find((p) => p.display_name === 'Rahr 2-Row')!
    const a = (await where(rahr)).find((l) => l.lot_number === '[SEED] Rahr 2-Row A')!
    expect(a.on_hand_by_location.map((r) => r.name)).toEqual(['Warehouse'])
    // A seeded process aid: all On-site.
    const aids = products.filter((p) => p.category_key === 'consumables' && p.category?.name === 'Process Aids')
    const aidLots = (await Promise.all(aids.map(where))).flat()
    expect(aidLots.length).toBeGreaterThan(0)
    for (const l of aidLots) expect(l.on_hand_by_location.map((r) => r.name), l.lot_number ?? '').toEqual(['On-site'])
  })

  test('L2: Move 4 lb of a hop lot Warehouse → On-site from the lot; both locations update, the total stays; more than is there is refused', async ({ page }) => {
    const { product, lot } = await hopLot('L2 move')
    await openProduct(page, product.id)
    await expect(page.getByTestId(`lot-locations-${lot.id}`)).toHaveText('Warehouse 44 lb')

    await page.getByTestId(`lot-row-${lot.id}`).click()
    const lotDialog = page.getByTestId('grain-lot-dialog')
    await expect(lotDialog.getByTestId('lot-dialog-locations')).toHaveText('Warehouse 44 lb')
    const d = await openDialog(page, lotDialog.getByTestId('lot-move'), 'move-dialog')
    await expect(lotDialog).toHaveCount(0)
    await expect(d.getByTestId('move-from')).toContainText('Warehouse')
    await expect(d.getByTestId('move-to')).toContainText('On-site')
    await d.getByTestId('move-quantity-lb').fill('4')
    await d.getByTestId('move-note').fill('For Friday')
    await d.getByRole('button', { name: 'Move' }).click()
    await expect(d).toHaveCount(0)

    await expect(page.getByTestId(`lot-locations-${lot.id}`)).toHaveText('Warehouse 40 lb · On-site 4 lb')
    await expect(page.getByTestId(`lot-on-hand-${lot.id}`)).toHaveText('44 lb')
    await expect(page.getByTestId('product-on-hand-by-location')).toHaveText('Warehouse 40 lb · On-site 4 lb')
    expect(await lotAt(product.id, lot.id)).toEqual({ Warehouse: 40, 'On-site': 4 })
    expect(Number((await getProduct(product.id)).on_hand)).toBe(44)
    const moved = (await movementsOf(product.id)).filter((m) => m.kind === 'moved')
    expect(moved.map((m) => Number(m.quantity)).sort((x, y) => x - y)).toEqual([-4, 4])
    await expect(page.getByTestId('product-movements')).toContainText('Moved')

    // More than On-site has: refused with a sentence, nothing written.
    const again = await openDialog(page, page.getByTestId('product-move'), 'move-dialog')
    await pick(page, again, 'From', /^On-site/)
    await again.getByTestId('move-quantity-lb').fill('5')
    await again.getByRole('button', { name: 'Move' }).click()
    await expect(again.getByRole('alert')).toContainText('more than lot')
    await expect(again.getByRole('alert')).toContainText('has in On-site (4 lb)')
    await again.getByRole('button', { name: 'Cancel' }).click()
    expect(await lotAt(product.id, lot.id)).toEqual({ Warehouse: 40, 'On-site': 4 })
  })

  test('L3: receiving an order of hops defaults to the Warehouse; one allocation changed to On-site goes there', async ({ page }) => {
    const product = await makeHopProduct('L3 receive')
    const priced = await (await apiAs('brewer1')).post(`/api/supplier_offers/${product.offers![0].id}/prices`, { data: { price_per_pack: '165.00', effective_on: '2000-01-01' } })
    expect(priced.status(), await priced.text()).toBe(201)
    const order = await makeOrder(product.company.id, [{ offerId: product.offers![0].id, packs: 3 }])
    await page.goto(`/ingredients/orders/${order.id}`)
    const r = await openDialog(page, page.getByTestId('order-receive'), 'receive-dialog')
    const line = r.getByTestId('receive-line-0')
    await pick(page, line, 'Goes to', 'New lot #')
    const first = tempTag('L3 W')
    await line.getByTestId('receive-line-0-row-0-number').fill(first)
    await line.getByTestId('receive-line-0-row-0-crop-year').fill('2025')
    await line.getByTestId('receive-line-0-row-0').getByTestId('feature-alpha_acid_pct').fill('12')
    await expect(line.getByTestId('receive-line-0-row-0-location')).toContainText('Warehouse')

    await line.getByTestId('receive-line-0-add-lot').click()
    const second = tempTag('L3 O')
    await line.getByTestId('receive-line-0-row-0-packs').fill('2')
    await line.getByTestId('receive-line-0-row-1-packs').fill('1')
    await line.getByTestId('receive-line-0-row-1-number').fill(second)
    await line.getByTestId('receive-line-0-row-1-crop-year').fill('2025')
    await line.getByTestId('receive-line-0-row-1').getByTestId('feature-alpha_acid_pct').fill('12')
    await expect(line.getByTestId('receive-line-0-row-1-location')).toContainText('Warehouse')
    await line.getByTestId('receive-line-0-row-1-location').click()
    await page.getByRole('option', { name: 'On-site', exact: true }).click()

    const received = page.waitForResponse((x) => x.request().method() === 'POST' && x.url().endsWith(`/api/purchase_orders/${order.id}/receive`))
    await r.getByRole('button', { name: 'Receive' }).click()
    expect((await received).status()).toBe(200)
    await expect(r).toHaveCount(0)

    const lots = await lotsOf(product.id)
    const w = lots.find((l) => l.lot_number === first)!
    const o = lots.find((l) => l.lot_number === second)!
    expect(await lotAt(product.id, w.id)).toEqual({ Warehouse: 22 })
    expect(await lotAt(product.id, o.id)).toEqual({ 'On-site': 11 })
  })

  test('L4: count On-site only: On-site changes, the Warehouse quantity is unchanged', async ({ page }) => {
    const { product, lot } = await hopLot('L4 count')
    const api = await apiAs('brewer1')
    const [warehouse, onSite] = [await locationId('Warehouse'), await locationId('On-site')]
    const moved = await api.post(`/api/ingredient_lots/${lot.id}/move`, { data: { from_location_id: warehouse, to_location_id: onSite, quantity: '10', occurred_on: denverToday() } })
    expect(moved.status(), await moved.text()).toBe(201)

    await openProduct(page, product.id)
    const c = await openDialog(page, page.getByTestId('product-count'), 'count-dialog')
    // The default is where most of it is (the Warehouse, 34 lb); pick On-site.
    await expect(c.getByTestId('count-location')).toContainText('Warehouse')
    await pick(page, c, 'Location', 'On-site')
    await expect(c.getByTestId('count-on-hand')).toHaveText('10 lb')
    await c.getByTestId('count-total-lb').fill('7')
    await c.getByRole('button', { name: 'Save count' }).click()
    await expect(c).toHaveCount(0)

    expect(await lotAt(product.id, lot.id)).toEqual({ Warehouse: 34, 'On-site': 7 })
    const counts = (await movementsOf(product.id)).filter((m) => m.kind === 'count') as unknown as { quantity: string; location_id: number }[]
    expect(counts.map((m) => [Number(m.quantity), m.location_id])).toEqual([[-3, onSite]])
    await expect(page.getByTestId(`lot-locations-${lot.id}`)).toHaveText('Warehouse 34 lb · On-site 7 lb')
  })

  test.describe('as breweryMgr', () => {
    test.use({ storageState: authFile('breweryMgr') })
    let made: number | null = null
    test.afterAll(async () => {
      if (made == null) return
      const res = await (await apiAs('breweryMgr')).patch(`/api/stock_locations/${made}`, { data: { active: false } })
      expect([200, 422]).toContain(res.status())
    })

    test('L5: add a location, rename it; a location with stock can\'t be deactivated (the lots named); a new location is unticked for every type', async ({ page }) => {
      await page.goto('/ingredients')
      await page.getByTestId('ingredients-settings').click()
      const s = await openDialog(page, page.getByTestId('ingredients-settings-locations'), 'locations-settings')
      await expect(s.getByTestId('locations-list')).toContainText('Warehouse')
      await expect(s.getByTestId('locations-list')).toContainText('On-site')

      const name = tempTag('Cold room')
      const add = await openDialog(page, s.getByTestId('location-add'), 'location-dialog')
      await add.getByTestId('location-name').fill(name)
      await add.getByRole('button', { name: 'Save' }).click()
      await expect(add).toHaveCount(0)
      await expect.poll(async () => (await locations()).find((l) => l.name === name)?.id ?? null).not.toBeNull()
      made = (await locations()).find((l) => l.name === name)!.id
      await expect(s.getByTestId(`location-${made}-name`)).toHaveText(name)

      const renamed = tempTag('Cold Room 2')
      const edit = await openDialog(page, s.getByTestId(`location-${made}-edit`), 'location-dialog')
      await edit.getByTestId('location-name').fill(renamed)
      await edit.getByRole('button', { name: 'Save' }).click()
      await expect(edit).toHaveCount(0)
      await expect(s.getByTestId(`location-${made}-name`)).toHaveText(renamed)

      // On-site holds stock: refused, the lots named.
      const onSite = await locationId('On-site')
      await s.getByTestId(`location-${onSite}-active`).click()
      await expect(s.getByTestId('locations-error')).toContainText('On-site still holds stock (lot ')
      await expect(s.getByTestId('locations-error')).toContainText('Move or use it before you deactivate the location.')
      expect((await locations()).find((l) => l.id === onSite)!.active).toBe(true)
      await s.getByTestId('locations-settings-close').click()

      // L12: unticked for every type in Ready to use.
      await page.goto('/brewery/settings')
      const table = page.getByTestId('ready-to-use')
      await expect(table.getByTestId(`ready-to-use-location-${made}`)).toHaveText(renamed)
      for (const key of ['grains', 'hops', 'sugars', 'fruits', 'spices', 'water_salts', 'process_aids'])
        await expect(table.getByTestId(`ready-to-use-${key}-${made}`)).toHaveAttribute('data-checked', 'false')

      // Deactivated (it holds nothing): gone from Ready to use.
      const off = await (await apiAs('breweryMgr')).patch(`/api/stock_locations/${made}`, { data: { active: false } })
      expect(off.status(), await off.text()).toBe(200)
      await page.reload()
      await expect(page.getByTestId('ready-to-use')).toBeVisible()
      await expect(page.getByTestId(`ready-to-use-location-${made}`)).toHaveCount(0)
    })
  })
})

test.describe('Ready to use (§8.3)', () => {
  type Reply = { data: { types: { key: string; lead_days: number; available: number[] }[] } }
  let saved: Reply['data']['types'] | null = null
  const read = async () => ((await (await (await apiAs('breweryMgr')).get('/api/location_readiness')).json()) as Reply).data.types

  test.describe('as breweryMgr', () => {
    test.use({ storageState: authFile('breweryMgr') })
    test.beforeEach(async () => {
      saved = await read()
    })
    test.afterEach(async () => {
      if (!saved) return
      const res = await (await apiAs('breweryMgr')).put('/api/location_readiness', { data: { types: saved } })
      expect(res.status(), await res.text()).toBe(200)
    })

    test('R1: the seeds; tick the Warehouse for Hops and set its lead time to 3; a lead time over 14 is refused', async ({ page }) => {
      const [warehouse, onSite] = [await locationId('Warehouse'), await locationId('On-site')]
      await page.goto('/brewery/settings')
      const table = page.getByTestId('ready-to-use')
      await expect(table.getByTestId(`ready-to-use-grains-${warehouse}`)).toHaveAttribute('data-checked', 'true')
      await expect(table.getByTestId(`ready-to-use-hops-${warehouse}`)).toHaveAttribute('data-checked', 'false')
      await expect(table.getByTestId(`ready-to-use-hops-${onSite}`)).toHaveAttribute('data-checked', 'true')
      await expect(table.getByTestId('ready-to-use-hops-lead')).toHaveText('1 day')

      await page.getByTestId('ready-to-use-edit').click()
      await table.getByTestId(`ready-to-use-hops-${warehouse}`).check()
      await table.getByTestId('ready-to-use-hops-lead').fill('3')
      await page.getByTestId('ready-to-use-save').click()
      await expect(page.getByTestId('ready-to-use-save')).toHaveCount(0)
      await expect(table.getByTestId(`ready-to-use-hops-${warehouse}`)).toHaveAttribute('data-checked', 'true')
      await expect(table.getByTestId('ready-to-use-hops-lead')).toHaveText('3 days')
      await page.reload()
      await expect(page.getByTestId('ready-to-use').getByTestId('ready-to-use-hops-lead')).toHaveText('3 days')
      const hops = (await read()).find((t) => t.key === 'hops')!
      expect([hops.lead_days, [...hops.available].sort()]).toEqual([3, [warehouse, onSite].sort()])

      await page.getByTestId('ready-to-use-edit').click()
      await page.getByTestId('ready-to-use').getByTestId('ready-to-use-fruits-lead').fill('15')
      await expect(page.getByTestId('ready-to-use-save')).toBeDisabled()
      await page.getByTestId('ready-to-use-cancel').click()
      expect((await read()).find((t) => t.key === 'fruits')!.lead_days).toBe(1)
    })

    test('R2: at 360 px the table scrolls in its box, not the page', async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 740 })
      await page.goto('/brewery/settings')
      await expect(page.getByTestId('ready-to-use')).toBeVisible()
      await expectNoSidewaysScroll(page)
      await page.getByTestId('ready-to-use-edit').click()
      await expectNoSidewaysScroll(page)
      await page.getByTestId('ready-to-use-cancel').click()
    })
  })

  test('R3: brewer1 sees it, view only (no Edit)', async ({ page }) => {
    await page.goto('/brewery/settings')
    await expect(page.getByTestId('ready-to-use')).toBeVisible()
    await expect(page.getByTestId('ready-to-use-hops-lead')).toHaveText(/day/)
    await expect(page.getByTestId('ready-to-use-edit')).toHaveCount(0)
  })

  test.describe('the brewhouse device', () => {
    test.use({ storageState: authFile('breweryDevice') })
    test('R4: sees it, view only (no Edit)', async ({ page }) => {
      await page.goto('/brewery/settings')
      await expect(page.getByTestId('ready-to-use')).toBeVisible()
      await expect(page.getByTestId('ready-to-use-edit')).toHaveCount(0)
    })
  })

  test.fixme('Stop 5: the "not ready to use" flag (hops in the Warehouse, a day inside the lead time) and its Move fix button', async () => {})
})

test.describe('phone (360 px)', () => {
  test.use({ viewport: { width: 360, height: 740 } })

  test('P1: Move is reachable without sideways scroll and phone Back closes it', async ({ page }) => {
    const { product } = await hopLot('P1 phone')
    await openProduct(page, product.id)
    await expectNoSidewaysScroll(page)
    const d = await openDialog(page, page.getByTestId('product-move'), 'move-dialog')
    await expectNoSidewaysScroll(page)
    await page.goBack()
    await expectPhoneDialogClosed(page, d)
    await expect(page).toHaveURL(new RegExp(`/ingredients/products/${product.id}$`))
  })
})
