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
  makeD65Ingredient,
  makeD65Product,
  makeHopLot,
  makeHopProduct,
  makeLot,
  makeOrder,
  makeProduct,
  movementsOf,
  openDialog,
  pick,
  setQuantityDisplay,
  tempTag,
} from '../ingredients/helpers'
import { addDays, Made, schedule, type SFlag } from '../production/schedule'
import { NeedRecipes, needOf } from '../production/need'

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

})

// D67 Stop 5, spec §15 "Ready to use" (§8.3): the not_ready_to_use flag. Each
// test changes the one shared Ready to use set and puts it back in afterEach
// (tests/impact.ts SHARED_STATE); `ingredients` runs on one worker after
// `production`, so no production worker sees the change. Batches, recipes,
// products, lots and the [TEST-TEMP] location are the test's own.
test.describe('Ready to use: the flag (Stop 5)', () => {
  type Types = { key: string; lead_days: number; available: number[] }[]
  let saved: Types | null = null
  const read = async (): Promise<Types> => (await (await (await apiAs('breweryMgr')).get('/api/location_readiness')).json()).data.types
  const write = async (change: (t: Types) => Types) => {
    const res = await (await apiAs('breweryMgr')).put('/api/location_readiness', { data: { types: change(await read()) } })
    expect(res.status(), await res.text()).toBe(200)
  }
  const made = new Made()
  const recipes = new NeedRecipes()
  let location: number | null = null
  test.beforeEach(async () => {
    saved = await read()
  })
  test.afterEach(async () => {
    await made.cleanup()
    await recipes.cleanup()
    if (saved) {
      const res = await (await apiAs('breweryMgr')).put('/api/location_readiness', { data: { types: saved } })
      expect(res.status(), await res.text()).toBe(200)
    }
    if (location != null) {
      const off = await (await apiAs('breweryMgr')).patch(`/api/stock_locations/${location}`, { data: { active: false } })
      expect(off.status(), await off.text()).toBe(200)
      location = null
    }
  })

  const tomorrow = () => addDays(denverToday(), 1)
  const flagsOf = async (batchId: number) =>
    (await schedule()).flags.filter((f) => f.kind === 'not_ready_to_use' && f.batch_ids.includes(batchId)) as (SFlag & { fix: { moves: { lot_id: number }[] } })[]
  const keyOf = (batchId: number, type: string, day: string) => `not_ready_to_use:${batchId}:${type}:${day}`
  const moveApi = async (lotId: number, from: number, to: number, qty: string) => {
    const res = await (await apiAs('brewer1')).post(`/api/ingredient_lots/${lotId}/move`, { data: { from_location_id: from, to_location_id: to, quantity: qty, occurred_on: denverToday() } })
    expect(res.status(), await res.text()).toBe(201)
  }
  async function plan(brandId: number, label: string) {
    const tank = await made.tank(label)
    return made.plan({ brand_id: brandId, template: '[SEED] Standard ale', brew_on: tomorrow(), volume: 14, tank_ids: [tank.id] })
  }

  test('RF1: hops in the Warehouse brewing tomorrow: a flag for brew day only (grain is ready from the Warehouse); Move clears it; Hops lead time 8 brings the dry hop day', async ({ page }) => {
    const [warehouse, onSite] = [await locationId('Warehouse'), await locationId('On-site')]
    const grain = await makeProduct('RF1 grain')
    await makeLot(grain, 10, 20)
    const { product: hop, lot } = await hopLot('RF1 hop', '6')
    const brand = await recipes.brand('RF1 brand')
    // 2 turns: 4 lb boil hops on brew day, 2 lb dry hops on day 7.
    await recipes.recipe(brand.id, 'RF1 recipe', [
      { section: 'grist', product_id: grain.id, amount: 100 },
      { section: 'hop_brew_day', ingredient_id: hop.ingredient_id, form: 'T90 Pellet', amount: 2 },
      { section: 'hop_dry', ingredient_id: hop.ingredient_id, form: 'T90 Pellet', amount: 1, day: 7 },
    ])
    const b = await plan(brand.id, 'FV67RF1')
    const brewKey = keyOf(b.id, 'hops', tomorrow())
    expect((await flagsOf(b.id)).map((f) => f.key)).toEqual([brewKey])
    const [flag] = await flagsOf(b.id)
    expect(flag.message).toMatch(/: brew day [A-Z][a-z]{2} \d+ — 4 lb /)
    expect(flag.message.endsWith(`4 lb ${hop.ingredient!.name} T90 Pellet in the Warehouse, not ready to use (lot ${lot.lot_number})`)).toBe(true)

    // The flag's Move, on the Gantt: from the Warehouse to On-site, 4 lb filled in.
    await page.goto('/brewery/production')
    await page.getByTestId('gantt-flags').click()
    await page.getByTestId(`flag-${brewKey}`).getByTestId(`fix-lot-move-${lot.id}`).click()
    const d = page.getByTestId('move-dialog')
    await expect(d.getByTestId('move-from')).toContainText('Warehouse')
    await expect(d.getByTestId('move-to')).toContainText('On-site')
    await expect(d.getByTestId('move-quantity-lb')).toHaveValue('4')
    await d.getByRole('button', { name: 'Move' }).click()
    await expect(d).toBeHidden()
    await expect(page.getByTestId(`flag-${brewKey}`)).toHaveCount(0)
    expect(await lotAt(hop.id, lot.id)).toEqual({ Warehouse: 2, 'On-site': 4 })
    expect(await flagsOf(b.id)).toEqual([])

    // Hops lead time 8: the dry hop day (8 days out) is inside it; its 2 lb are in the Warehouse.
    await write((t) => t.map((x) => (x.key === 'hops' ? { ...x, lead_days: 8 } : x)))
    const dryKey = keyOf(b.id, 'hops', addDays(tomorrow(), 7))
    expect((await flagsOf(b.id)).map((f) => f.key)).toEqual([dryKey])
    expect((await flagsOf(b.id))[0].message).toContain('dry hop day')
    expect([warehouse, onSite].every((id) => id > 0)).toBe(true)
  })

  test('RF2: unticking the Warehouse for Grains flags the grain; a new location starts unticked, ticked for Hops it clears', async () => {
    const [warehouse, onSite] = [await locationId('Warehouse'), await locationId('On-site')]
    const grain = await makeProduct('RF2 grain')
    await makeLot(grain, 10, 20)
    const { product: hop, lot } = await hopLot('RF2 hop', '6')
    const brand = await recipes.brand('RF2 brand')
    await recipes.recipe(brand.id, 'RF2 recipe', [
      { section: 'grist', product_id: grain.id, amount: 100 },
      { section: 'hop_brew_day', ingredient_id: hop.ingredient_id, form: 'T90 Pellet', amount: 2 },
    ])
    const b = await plan(brand.id, 'FV67RF2')
    const [grainKey, hopKey] = [keyOf(b.id, 'grains', tomorrow()), keyOf(b.id, 'hops', tomorrow())]
    expect((await flagsOf(b.id)).map((f) => f.key)).toEqual([hopKey])

    await write((t) => t.map((x) => (x.key === 'grains' ? { ...x, available: x.available.filter((id) => id !== warehouse) } : x)))
    expect((await flagsOf(b.id)).map((f) => f.key).sort()).toEqual([grainKey, hopKey].sort())
    expect((await flagsOf(b.id)).find((f) => f.key === grainKey)!.message).toContain(`200 lb ${grain.display_name} in the Warehouse, not ready to use`)

    // A new location: unticked for every type (L12).
    const res = await (await apiAs('breweryMgr')).post('/api/stock_locations', { data: { name: tempTag('Cold room') } })
    expect(res.status(), await res.text()).toBe(201)
    const cold = (await res.json()).data as { id: number; name: string }
    location = cold.id
    await moveApi(lot.id, warehouse, location, '6')
    const there = (await flagsOf(b.id)).find((f) => f.key === hopKey)!
    expect(there.message).toContain(`in the ${cold.name}, not ready to use`)
    expect((await read()).every((t) => !t.available.includes(location!))).toBe(true)

    await write((t) => t.map((x) => (x.key === 'hops' ? { ...x, available: [...x.available, location!] } : x)))
    expect((await flagsOf(b.id)).map((f) => f.key)).toEqual([grainKey])
    // Out again, so the location can be deactivated after.
    await moveApi(lot.id, location, onSite, '6')
  })

  test('RF4 (QA gap 5): the Move fix clears the flag though more of the lot stays in the Warehouse; need draws the On-site share', async ({ page }) => {
    const { product: hop, lot } = await hopLot('RF4 hop', '19')
    const brand = await recipes.brand('RF4 brand')
    // 2 turns × 1 lb boil hops = 2 lb on brew day.
    await recipes.recipe(brand.id, 'RF4 recipe', [{ section: 'hop_brew_day', ingredient_id: hop.ingredient_id, form: 'T90 Pellet', amount: 1 }])
    const b = await plan(brand.id, 'FV67RF4')
    const brewKey = keyOf(b.id, 'hops', tomorrow())
    const [flag] = await flagsOf(b.id)
    expect(flag.key).toBe(brewKey)
    expect(flag.message).toContain('— 2 lb ')

    await page.goto('/brewery/production')
    await page.getByTestId('gantt-flags').click()
    await page.getByTestId(`flag-${brewKey}`).getByTestId(`fix-lot-move-${lot.id}`).click()
    const d = page.getByTestId('move-dialog')
    await expect(d.getByTestId('move-quantity-lb')).toHaveValue('2')
    await d.getByRole('button', { name: 'Move' }).click()
    await expect(d).toBeHidden()
    expect(await lotAt(hop.id, lot.id)).toEqual({ Warehouse: 17, 'On-site': 2 })
    // Cleared at once: the boil line draws the 2 lb On-site, nothing from the Warehouse.
    await expect(page.getByTestId(`flag-${brewKey}`)).toHaveCount(0)
    expect(await flagsOf(b.id)).toEqual([])
    const [entry] = (await needOf(b.id)).entries
    expect(entry.draws.map((x) => [x.location, Number(x.amount)])).toEqual([['On-site', 2]])
  })

  test('RF3: a sugar received into the Warehouse, used tomorrow: flagged', async () => {
    const warehouse = await locationId('Warehouse')
    const sugar = await makeD65Product((await makeD65Ingredient('RF3 dextrose', 'sugars')).id, 'Dry', 'lb')
    const res = await (await apiAs('brewer1')).post('/api/ingredient_lots', {
      data: { product_id: sugar.id, lot_number: tempTag('RF3 lot'), received_date: denverToday(), initial_kind: 'received', initial_quantity: '50', initial_location_id: warehouse },
    })
    expect(res.status(), await res.text()).toBe(201)
    const brand = await recipes.brand('RF3 brand')
    await recipes.recipe(brand.id, 'RF3 recipe', [{ section: 'sugar', product_id: sugar.id, amount: 5 }])
    const b = await plan(brand.id, 'FV67RF3')
    const [flag] = await flagsOf(b.id)
    expect(flag.key).toBe(keyOf(b.id, 'sugars', tomorrow()))
    expect(flag.message).toContain('— 10 lb')
    expect(flag.message).toContain('in the Warehouse, not ready to use')
  })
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
