import { test, expect, type Page } from '@playwright/test'
import { authFile } from '../../config/test-env'
import { apiAs, tempTag } from './helpers'
import { addDays, Made, today } from './schedule'
import { NeedRecipes } from './need'
import { cleanupIngredients, makeProduct } from '../ingredients/helpers'

// D66 Stop 1, task 6503 (spec §4.2): leaving a recipe editor with a save
// still out asks first. On a recipe draft and on a batch's own recipe: a
// slow save (held here), then a link inside the app: "Not saved"; Stay keeps
// the page; once saved, the link goes without a question. Reload or close
// gets the browser's own question (beforeunload). As brewer1 on [TEST-TEMP]
// copies (retired after) and the test's own batch (Made.cleanup).

test.use({ storageState: authFile('brewer1'), viewport: { width: 1440, height: 1000 } })
test.beforeEach(() => test.slow())

const SAMPLE = '[SEED] Sample Trail Pale'
const ALE = '[SEED] Standard ale'
const made = new Made()
const recipes = new NeedRecipes()
const copies: number[] = []
test.afterEach(async () => {
  await made.cleanup()
  await recipes.cleanup()
  await cleanupIngredients()
  const api = await apiAs('owner')
  for (const id of copies.splice(0)) await api.patch(`/api/recipes/${id}`, { data: { status: 'retired' } })
})

/** Hold every line save until `release()`: the editor shows Saving… meanwhile. */
async function holdSaves(page: Page, url: RegExp) {
  let release: () => void = () => {}
  const held = new Promise<void>((r) => (release = r))
  await page.route(url, async (route) => {
    if (route.request().method() !== 'PATCH') return route.continue()
    await held
    await route.continue()
  })
  return () => release()
}

async function typeFirstAmount(page: Page, section: string, text: string) {
  const r = page.locator(`[data-testid^="grid-${section}-row-"]`).first()
  await r.locator('[data-testid$="-amount"]').first().click()
  const input = r.locator('input[data-testid$="-amount"]')
  await input.fill(text)
  await input.press('Tab')
}

async function leaveAsks(page: Page, link: string, url: RegExp) {
  await page.getByRole('link', { name: link, exact: true }).first().click()
  const ask = page.getByTestId('unsaved-warning')
  await expect(ask).toBeVisible()
  await expect(ask).toContainText('Not saved')
  await ask.getByRole('button', { name: 'Stay' }).click()
  await expect(ask).toBeHidden()
  await expect(page).toHaveURL(url)
}

test('a recipe draft with a save out: Not saved on a link and on close; saved, the link just goes', async ({ page }) => {
  const api = await apiAs('brewer1')
  const list = (await (await api.get('/api/recipes')).json()).data as { name: string; brand: { id: number }; in_use: { id: number } | null }[]
  const sample = list.find((r) => r.name === SAMPLE)!
  const res = await api.post('/api/recipes', { data: { brand_id: sample.brand.id, from_version_id: sample.in_use!.id, name: tempTag('D66 6503') } })
  expect(res.status(), await res.text()).toBe(201)
  const recipe = (await res.json()).data as { id: number }
  copies.push(recipe.id)

  await page.goto(`/recipes/${recipe.id}`)
  await expect(page.getByTestId('recipe-version-label')).toHaveText(/^Draft 1/)
  const release = await holdSaves(page, /\/api\/recipe_versions\/\d+\/lines\/\d+$/)
  await typeFirstAmount(page, 'grist', '9.5')
  await expect(page.getByTestId('recipe-save-state')).toHaveText('Saving…')

  await leaveAsks(page, 'Recipes', new RegExp(`/recipes/${recipe.id}$`))

  // Close: the browser asks (beforeunload); dismissed, the page stays.
  const question = page.waitForEvent('dialog')
  void page.close({ runBeforeUnload: true })
  const dialog = await question
  expect(dialog.type()).toBe('beforeunload')
  await dialog.dismiss()
  expect(page.isClosed()).toBe(false)

  release()
  await expect(page.getByTestId('recipe-save-state')).toHaveText('Saved')
  await page.getByRole('link', { name: 'Recipes', exact: true }).first().click()
  await expect(page).toHaveURL(/\/recipes$/)
  await expect(page.getByTestId('unsaved-warning')).toHaveCount(0)
})

test("a batch's own recipe with a save out: Not saved on Back to the batch; saved, it goes", async ({ page }) => {
  const grain = await makeProduct('D66 6503 malt')
  const brand = await recipes.brand('D66 6503 batch')
  await recipes.recipe(brand.id, 'D66 6503 recipe', [{ section: 'grist', product_id: grain.id, amount: 50 }])
  const tank = await made.tank('FV66U')
  const batch = await made.plan({ brand_id: brand.id, template: ALE, brew_on: addDays(today(), 20), volume: 14, tank_ids: [tank.id] })

  await page.goto(`/batches/${batch.id}/recipe`)
  await expect(page.getByTestId('batch-editor-title')).toBeVisible()
  const release = await holdSaves(page, new RegExp(`/api/batches/${batch.id}/recipe/lines/\\d+$`))
  await typeFirstAmount(page, 'grist', '45')
  await expect(page.getByTestId('recipe-save-state')).toHaveText('Saving…')

  await leaveAsks(page, 'Back to the batch', new RegExp(`/batches/${batch.id}/recipe$`))

  release()
  await expect(page.getByTestId('recipe-save-state')).toHaveText('Saved')
  await page.getByRole('link', { name: 'Back to the batch' }).click()
  await expect(page).toHaveURL(new RegExp(`/batches/${batch.id}$`))
  await expect(page.getByTestId('batch-page-recipe-chip')).toContainText('Own recipe · from')
})
