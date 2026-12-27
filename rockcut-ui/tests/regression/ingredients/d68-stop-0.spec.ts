import { test, expect, type Page } from '@playwright/test'
import { authFile } from '../../config/test-env'
import { adoptIngredient, adoptParty, adoptProduct, apiAs, categoryId, cleanupIngredients, makeHopProduct, makeProduct, pick, tempTag, type ApiProduct } from './helpers'

// D68 Stop 0, item 1 (spec §3, §13 "Stop 0"; Matt: first). A hop product's
// page has a Use order button that opens the hop's page at its Use order, and
// every product page's ingredient name opens the ingredient's page. Reached by
// tapping through from Home, never by URL. Reads the hop and grain reference
// seed only (Citra, Rahr 2-Row); writes nothing.

test.use({ storageState: authFile('brewer1') })

/** Home → Brewery → Ingredient Library → a Category, by tapping. */
async function library(page: Page, category: RegExp, phone = false) {
  await page.goto('/')
  if (phone) await page.getByRole('button', { name: 'Open navigation' }).click()
  const nav = page.locator('.MuiDrawer-paper:visible')
  const item = nav.getByText('Ingredient Library', { exact: true })
  if (!(await item.isVisible())) await nav.getByText('Brewery', { exact: true }).click()
  await item.click()
  await expect(page).toHaveURL(/\/ingredients(\?|$)/)
  await pick(page, page.locator('body'), 'Category', category)
}

/** The first product (row or card) of `ingredient`, by `maker` when given. */
async function openProduct(page: Page, item: 'hop' | 'grain', ingredient: string, phone = false, maker?: string) {
  // The reference seed's row, never a tagged one ([SEED] Sample Citra, D68 Stop 2's recipes).
  let rows = page
    .locator(`[data-testid^="${item}-${phone ? 'card' : 'row'}-"]`)
    .filter({ hasText: ingredient })
    .filter({ hasNotText: /\[(SEED|TEST|TEST-TEMP)\]/ })
  if (maker) rows = rows.filter({ hasText: maker })
  await rows.first().click()
  await expect(page).toHaveURL(/\/ingredients\/products\/\d+$/)
  await expect(page.getByTestId('product-ingredient-link')).toHaveText(ingredient)
}

async function expectUseOrderInView(page: Page) {
  await expect(page).toHaveURL(/\/ingredients\/\d+#use-order$/)
  const section = page.getByTestId('use-order')
  await expect(section.getByRole('heading', { name: 'Use order' })).toBeInViewport()
  // Scrolled to it: its top under the app bar, or the page as far down as it goes.
  // (Citra's page is short: at desktop width it doesn't scroll; at 360 px it does.)
  await expect
    .poll(() =>
      page.evaluate(() => {
        const top = document.getElementById('use-order')!.getBoundingClientRect().top
        const max = document.documentElement.scrollHeight - window.innerHeight
        return top <= 80 || window.scrollY >= max - 1
      }),
    )
    .toBe(true)
  // Citra's seeded lots: the use order list shows, not "No lots yet".
  await expect(section.locator('[data-testid^="use-order-place-"]').first()).toBeVisible()
}

for (const phone of [false, true]) {
  test.describe(phone ? 'at 360 px' : 'desktop', () => {
    if (phone) test.use({ viewport: { width: 360, height: 780 }, hasTouch: true, isMobile: true })

    test('Hops → Citra product → Use order opens the hop page at its use order; back, the ingredient name opens it too', async ({ page }) => {
      await library(page, /^Hops$/, phone)
      await openProduct(page, 'hop', 'Citra', phone)
      const productUrl = page.url()

      await page.getByTestId('product-use-order').click()
      await expectUseOrderInView(page)
      const hopUrl = page.url().replace(/#use-order$/, '')

      await page.goBack()
      await expect(page).toHaveURL(productUrl)
      const name = page.getByTestId('product-ingredient-link')
      await expect(name).toHaveText('Citra')
      await name.click()
      await expect(page).toHaveURL(hopUrl)
      await expect(page.getByRole('heading', { name: 'Citra' }).first()).toBeVisible()
      await expect(page.getByTestId('use-order')).toBeVisible()
    })

    test("a grain product's ingredient name opens the grain's page; no Use order button", async ({ page }) => {
      await library(page, /^Grains$/, phone)
      await openProduct(page, 'grain', '2-Row', phone, 'Rahr')
      await expect(page.getByTestId('product-use-order')).toHaveCount(0)
      const name = page.getByTestId('product-ingredient-link')
      const grain = (await name.textContent())!
      await name.click()
      await expect(page).toHaveURL(/\/ingredients\/\d+$/)
      await expect(page.getByRole('heading', { name: grain }).first()).toBeVisible()
      await expect(page.getByTestId('grain-add-product')).toBeVisible()
      await expect(page.getByTestId('use-order')).toHaveCount(0)
    })
  })
}

test('keyboard: Tab reaches Use order and the ingredient name; Enter follows each', async ({ page }) => {
  await library(page, /^Hops$/)
  await openProduct(page, 'hop', 'Citra')
  const productUrl = page.url()

  const useOrder = page.getByTestId('product-use-order')
  for (let i = 0; i < 40 && !(await useOrder.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press('Tab')
  await expect(useOrder).toBeFocused()
  await page.keyboard.press('Enter')
  await expectUseOrderInView(page)

  await page.goBack()
  await expect(page).toHaveURL(productUrl)
  const name = page.getByTestId('product-ingredient-link')
  for (let i = 0; i < 60 && !(await name.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press('Tab')
  await expect(name).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\/ingredients\/\d+$/)
})

// Item 6: a deleted product's page said "Maltster product not found" for every
// category. [TEST-TEMP] products, deleted by exact id.
test.describe('item 6: a deleted product', () => {
  test.afterAll(cleanupIngredients)

  async function remove(product: ApiProduct & { offers?: { id: number }[] }) {
    const owner = await apiAs('owner')
    for (const o of product.offers ?? []) expect((await owner.delete(`/api/supplier_offers/${o.id}`)).status()).toBe(204)
    expect((await owner.delete(`/api/ingredient_products/${product.id}`)).status()).toBe(204)
  }

  for (const kind of ['grain', 'hop'] as const) {
    test(`a ${kind} product's page says "Product not found"`, async ({ page }) => {
      const product = kind === 'grain' ? await makeProduct('D68 gone') : await makeHopProduct('D68 gone')
      await page.goto(`/ingredients/products/${product.id}`)
      await expect(page.getByTestId('product-on-hand')).toBeVisible()
      await remove(product)
      await page.reload()
      const missing = page.getByTestId('product-not-found')
      await expect(missing.getByRole('heading')).toHaveText('Product not found')
      await expect(missing).not.toContainText('Maltster')
    })
  }
})

// Item 5: Edit offer let Save go before its Pack list (the categories) was in,
// so the Pack select was empty under the button (the intermittent
// d63-fix-2 "an offer"). The categories are held until the test lets them go.
test.describe('item 5: Edit offer waits for its Pack list', () => {
  test.use({ storageState: authFile('breweryMgr') })
  test.afterEach(cleanupIngredients)

  async function post<T = { id: number }>(path: string, data: Record<string, unknown>, as: 'owner' | 'breweryMgr' = 'breweryMgr'): Promise<T> {
    const res = await (await apiAs(as)).post(path, { data })
    expect(res.status(), await res.text()).toBe(201)
    return (await res.json()).data
  }

  test('Save is disabled and the Pack empty until the categories arrive; then brick, and Save goes', async ({ page }) => {
    const ingredient = await post('/api/ingredients', { name: tempTag('D68 offer'), category_id: await categoryId('yeast') })
    adoptIngredient(ingredient.id)
    const lab = await post<{ id: number; name: string }>('/api/parties', { name: tempTag('D68 Labs'), roles: ['manufacturer', 'supplier'] }, 'owner')
    adoptParty(lab.id)
    const product = await post('/api/ingredient_products', { ingredient_id: ingredient.id, manufacturer_party_id: lab.id, name: tempTag('D68 offer'), form: 'Dry', unit: 'each' })
    adoptProduct(product.id)
    const offer = await post('/api/supplier_offers', { product_id: product.id, supplier_party_id: lab.id, pack_name: 'brick', pack_size: '1' })

    let release!: () => void
    const held = new Promise<void>((r) => (release = r))
    await page.route('**/api/ingredient_categories*', async (route) => {
      await held
      await route.continue()
    })
    await page.goto(`/ingredients/products/${product.id}`)
    await page.getByTestId(`offer-row-${offer.id}`).getByRole('button', { name: 'Edit offer' }).click()
    const d = page.getByTestId('offer-dialog')
    const save = d.getByRole('button', { name: /^(Save|Update)/ })
    await expect(d.getByTestId('offer-supplier')).toContainText(lab.name)
    await expect(save).toBeDisabled()
    await expect(d.getByTestId('offer-pack-name')).not.toContainText('brick')

    release()
    await expect(d.getByTestId('offer-pack-name')).toContainText('brick')
    await expect(save).toBeEnabled()
    const put = page.waitForResponse((r) => r.request().method() === 'PUT' && r.url().includes(`/api/supplier_offers/${offer.id}`))
    await save.click()
    expect((await put).status()).toBe(200)
    await expect(d).toHaveCount(0)
  })
})

// D68 Stop 0b (Matt): the brewhouse device sees the Ingredient Library, view
// only. Tapped through from its home screen; the hop reference seed (Citra)
// is read, nothing is written. No staff code is asked.
test.describe('Stop 0b: the brewhouse device', () => {
  test.use({ storageState: authFile('breweryDevice') })

  const absent = async (page: Page, testIds: string[], names: string[] = []) => {
    for (const id of testIds) await expect(page.getByTestId(id), id).toHaveCount(0)
    for (const name of names) await expect(page.getByRole('button', { name, exact: true }), name).toHaveCount(0)
  }

  test('Ingredient Library → Hops → a Citra product → Use order: the list shows with no handles or arrows; no Add or Edit anywhere', async ({ page }) => {
    await library(page, /^Hops$/)
    await expect(page.getByTestId('acting-code-dialog')).toHaveCount(0)
    await absent(page, ['ingredients-add-button'], ['Ingredient settings'])
    await expect(page.getByTestId('ingredients-purchasing')).toBeVisible()

    await openProduct(page, 'hop', 'Citra')
    await expect(page.getByTestId('product-lots')).toBeVisible()
    await absent(
      page,
      ['product-record-movement', 'product-count', 'product-pitch', 'product-add-lot', 'product-edit', 'product-minimum-edit', 'product-add-offer'],
      ['Edit hop product', 'Delete hop product', 'Edit offer', 'Edit'],
    )
    await expect(page.locator('[data-testid^="offer-add-price-"]')).toHaveCount(0)
    // A lot row opens no dialog.
    await page.locator('[data-testid^="lot-row-"]').first().click()
    await expect(page.getByRole('dialog')).toHaveCount(0)

    await page.getByTestId('product-use-order').click()
    await expect(page).toHaveURL(/\/ingredients\/\d+#use-order$/)
    const section = page.getByTestId('use-order')
    await expect(section.locator('[data-testid^="use-order-place-"]').first()).toBeVisible()
    await expect(section.locator('[data-testid*="-handle-"], [data-testid*="-up-"], [data-testid*="-down-"]')).toHaveCount(0)
    await absent(page, ['ingredient-delete', 'grain-add-product'], ['Edit Ingredient', 'Add Lot'])
  })

  test('Purchasing is view only: no New order, Start an order, New contract, Receive or Edit', async ({ page }) => {
    await library(page, /^Grains$/)
    await page.getByTestId('ingredients-purchasing').click()
    await expect(page).toHaveURL(/\/ingredients\/orders$/)
    await expect(page.getByTestId('purchasing-tabs')).toBeVisible()
    await absent(page, ['orders-new'])
    for (const [tab, url, gone] of [
      ['Contracts', /contracts/, 'contracts-new'],
      ['To order', /to-order/, 'to-order-start'],
      ['Totals', /totals/, 'orders-new'],
    ] as const) {
      await page.getByTestId('purchasing-tabs').getByRole('tab', { name: tab }).click()
      await expect(page).toHaveURL(url)
      await expect(page.getByTestId('device-not-available')).toHaveCount(0)
      await absent(page, [gone])
    }
    await expect(page.locator('[data-testid^="contract-"][data-testid$="-edit"]')).toHaveCount(0)
  })

  test('Brinks: each Actions menu has History and Add yeast (D66 Stop 4: with a staff code); no Yeast settings gear', async ({ page }) => {
    await library(page, /^Yeast Strains$/)
    await page.getByTestId('yeast-tab-brinks').click()
    await expect(page).toHaveURL(/\/ingredients\/brinks$/)
    const table = page.getByTestId('brinks-table')
    for (const name of ['YB1', 'YB2', 'YB3', 'YB4']) await expect(table).toContainText(name)
    await absent(page, ['brinks-settings', 'brinks-settings-yeast'], ['Yeast settings'])
    const menus = page.locator('[data-testid^="brink-actions-"]')
    const n = await menus.count()
    expect(n).toBeGreaterThanOrEqual(4)
    for (let i = 0; i < n; i++) {
      await menus.nth(i).click()
      const items = page.getByRole('menu').getByRole('menuitem')
      // D66 §11 (Stop 4): Add yeast on the device, with a staff code.
      await expect(items).toHaveText(['History', 'Add yeast'])
      await page.keyboard.press('Escape')
      await expect(page.getByRole('menu')).toHaveCount(0)
    }
    await menus.first().click()
    await page.getByTestId('brink-action-history').click()
    await expect(page.getByTestId('brink-history-dialog')).toBeVisible()
  })

  // Not reachable by tapping (the device's library has no settings menu, checked
  // above), so by URL: a person's setup page says so, not "not found".
  test('the categories and companies setup pages say "Not available on a shared device"', async ({ page }) => {
    for (const url of ['/ingredients/categories', `/ingredients/categories/${await categoryId('hops')}`, '/ingredients/companies']) {
      await page.goto(url)
      await expect(page.getByTestId('device-not-available'), url).toContainText('Not available on a shared device')
    }
  })
})
