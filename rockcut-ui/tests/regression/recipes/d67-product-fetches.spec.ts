import { test, expect, type Page } from '@playwright/test'
import { authFile } from '../../config/test-env'
import { A, retire, row, saved, tempCopy, typeAmount } from './helpers'

// D67 Stop 3 item 0 (lead decisions 1 item 4): the recipe editor fetched the
// ingredient product list 634 times in one 7-minute DEV run, eight requests
// (a list per category) on every open. This counts the editor's product-list
// requests (`GET /api/ingredient_products`, any query) while it opens, edits
// amounts, adds lines, removes one and puts it back, and reloads: one per
// open, none for line writes (no line write changes the product list). As
// brewer1 on a [TEST-TEMP] copy of [SEED] A, retired after.

test.use({ storageState: authFile('brewer1') })
test.beforeEach(() => test.slow())

const made: number[] = []
test.afterAll(async () => {
  for (const id of made.splice(0)) await retire(id)
})

const GRAIN = '[SEED] Sample 2-Row'
const CRYSTAL = '[SEED] Sample Crystal 40'

function counter(page: Page) {
  const urls: string[] = []
  page.on('request', (r) => {
    if (r.method() === 'GET' && new URL(r.url()).pathname === '/api/ingredient_products') urls.push(r.url())
  })
  return urls
}

/** The editor is open with its pull-downs filled (a grain is offered). */
async function catalogIn(page: Page) {
  await expect(page.getByTestId('recipe-summary')).toBeVisible()
  await page.getByTestId('grist-new-name').click()
  await page.getByTestId('grist-new-name').fill('Sample Crystal')
  await expect(page.getByRole('option', { name: /\[SEED\] Sample Crystal 40/ })).toBeVisible()
  await page.getByTestId('grist-new-name').press('Escape')
}

test('the editor asks for the product list once per open: not again for edits, adds, a removal and its Undo', { tag: '@smoke' }, async ({ page }) => {
  const c = await tempCopy(page, A, 'F1 fetches')
  made.push(c.id)
  // Count from a fresh open of the editor (a reload: a new page, an empty cache).
  const urls = counter(page)
  await page.reload()
  await catalogIn(page)
  await expect.poll(() => urls.length).toBe(1)

  // Edits: amounts typed and saved.
  for (const v of ['300', '310', '320']) {
    await typeAmount(page, 'grist', GRAIN, v, 'Tab')
    await saved(page)
  }
  // Adds: two grain lines from the empty line ([SEED] A has one Crystal 40).
  const crystal = row(page, 'grist', CRYSTAL)
  const before = await crystal.count()
  for (let i = 0; i < 2; i++) {
    await page.getByTestId('grist-new-name').click()
    await page.getByTestId('grist-new-name').fill('Sample Crystal')
    await page.getByRole('option', { name: /\[SEED\] Sample Crystal 40/ }).click()
    await saved(page)
  }
  await expect(crystal).toHaveCount(before + 2)
  // A removal and its Undo.
  const ids = await crystal.evaluateAll((rows) => rows.map((r) => Number(r.getAttribute('data-testid')!.split('-').pop())))
  const lineId = Math.max(...ids)
  await page.getByTestId(`grid-grist-remove-${lineId}`).click()
  await saved(page)
  await expect(crystal).toHaveCount(before + 1)
  await page.getByTestId('recipe-undo').click()
  await saved(page)
  await expect(crystal).toHaveCount(before + 2)
  expect(urls, urls.join('\n')).toHaveLength(1)

  // A second open: one more.
  await page.reload()
  await catalogIn(page)
  await expect.poll(() => urls.length).toBe(2)
  await typeAmount(page, 'grist', GRAIN, '330', 'Tab')
  await saved(page)
  expect(urls, urls.join('\n')).toHaveLength(2)
})
