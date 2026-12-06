import { test, expect, type Page } from '@playwright/test'
import { authFile } from '../../config/test-env'
import { A, B, apiAs, openRecipe, retire, saved, showBrewLog, summary, tempCopy } from './helpers'

// D68 §13 "Brands and settings" (Stop 3), as breweryMgr. Everything changed
// is put back through the API after, even when a test fails.

test.use({ storageState: authFile('breweryMgr') })
test.beforeEach(() => test.slow())

const made: number[] = []
const restores: (() => Promise<unknown>)[] = []
test.afterEach(async () => {
  for (const r of restores.splice(0).reverse()) await r()
})
test.afterAll(async () => {
  for (const id of made.splice(0)) await retire(id)
})

async function brandOf(name: string) {
  const res = await (await apiAs('owner')).get('/api/brands')
  return ((await res.json()).data as { id: number; name: string; [k: string]: unknown }[]).find((b) => b.name === name)!
}

async function openBrand(page: Page, name: string) {
  await page.goto('/')
  const nav = page.locator('.MuiDrawer-paper:visible')
  const item = nav.getByText('Brands', { exact: true })
  if (!(await item.isVisible())) await nav.getByText('Brewery', { exact: true }).click()
  await item.click()
  await expect(page).toHaveURL(/\/brands$/)
  await page.getByText(name, { exact: true }).first().click()
  await expect(page).toHaveURL(/\/brands\/\d+$/)
}

test('the brand page: attenuation 82 changes the recipe FG; knockout 66 then the recipe’s 64', async ({ page }) => {
  const brand = await brandOf(A)
  const keep = Object.fromEntries(['attenuation_low_pct', 'attenuation_typical_pct', 'attenuation_high_pct', 'knockout_temp_f'].map((k) => [k, brand[k] ?? null]))
  restores.push(async () => (await apiAs('owner')).patch(`/api/brands/${brand.id}`, { data: keep }))

  await openRecipe(page, A)
  const fg = (await summary(page, 'fg').textContent())!
  await openBrand(page, A)
  await expect(page.getByTestId('brand-recipe-' + (await recipeIdOf(A)))).toBeVisible()
  await page.getByTestId('brand-brewing-edit').click()
  const d = page.getByTestId('brand-brewing-dialog')
  await d.getByTestId('brand-brewing-input-attenuation_low_pct').fill('79')
  await d.getByTestId('brand-brewing-input-attenuation_typical_pct').fill('82')
  await d.getByTestId('brand-brewing-input-attenuation_high_pct').fill('85')
  await d.getByTestId('brand-brewing-input-knockout_temp_f').fill('66')
  await d.getByRole('button', { name: 'Save' }).click()
  await expect(d).toHaveCount(0)
  await expect(page.getByTestId('brand-brewing-attenuation')).toHaveText('79 / 82 / 85')
  await expect(page.getByTestId('brand-brewing-knockout')).toHaveText('66')

  await page.getByTestId('brand-recipe-' + (await recipeIdOf(A))).click()
  await expect(summary(page, 'fg')).not.toHaveText(fg)
  await expect(summary(page, 'att')).toHaveText('82')
  // Stop 4 carry-in a: the inherited value shows with where it comes from.
  await expect(page.getByTestId('value-knockout_temp_f-input')).toHaveText('66 · brand')
  // §13: the Brew Log's Ferm temp target is the brand's 66.
  const log66 = await showBrewLog(page)
  await expect(fermTemp(log66)).toContainText('66 °F')
  await log66.close()

  // The recipe's own knockout (a [TEST-TEMP] copy's draft) wins: 64.
  const c = await tempCopy(page, A, 'BS1 knockout')
  made.push(c.id)
  await expect(page.getByTestId('value-knockout_temp_f-input')).toHaveAttribute('placeholder', '66 · brand')
  await page.getByTestId('value-knockout_temp_f-input').fill('64')
  await page.getByTestId('value-knockout_temp_f-input').press('Enter')
  await saved(page)
  await expect(page.getByTestId('value-knockout_temp_f-input')).toHaveValue('64')
  const log64 = await showBrewLog(page)
  await expect(log64.getByTestId('brew-log-title')).toHaveText(`Draft 1 · based on "${A}" 1.0 · Turn 1`)
  await expect(fermTemp(log64)).toContainText('64 °F')
})

const fermTemp = (page: Page) => page.getByTestId('brew-log-steps').locator('tr', { hasText: 'Ferm temp' })

async function recipeIdOf(name: string) {
  const res = await (await apiAs('owner')).get('/api/recipes')
  return ((await res.json()).data as { id: number; name: string }[]).find((r) => r.name === name)!.id
}

test('the IBU equation default to Tinseth: the suggestion, the summary, and the Brew Log follow', async ({ page }) => {
  const settings = async () => (await (await (await apiAs('breweryMgr')).get('/api/brewery_settings')).json()).data
  restores.push(async () => (await apiAs('breweryMgr')).put('/api/brewery_settings', { data: { ibu_equation: 'modified_tinseth', lock_version: (await settings()).lock_version } }))

  await openRecipe(page, B)
  const hint = (await page.getByTestId('bittering-row').textContent())!
  const before = await showBrewLog(page)
  await expect(ibuRow(before)).toContainText('Modified Tinseth')
  const ibu = (await before.getByTestId('brew-log-ibu').textContent())!
  await before.close()
  await page.goto('/')
  const nav = page.locator('.MuiDrawer-paper:visible')
  const item = nav.getByText('Settings', { exact: true })
  if (!(await item.isVisible())) await nav.getByText('Brewery', { exact: true }).click()
  await item.click()
  await page.getByTestId('brewery-settings-edit').click()
  await page.getByTestId('setting-input-ibu_equation').getByRole('combobox').click()
  await page.getByRole('option', { name: 'Tinseth', exact: true }).click()
  await page.getByTestId('brewery-settings-dialog').getByRole('button', { name: 'Save' }).click()
  await expect(page.getByTestId('setting-ibu_equation')).toHaveText('Tinseth')

  await openRecipe(page, B)
  await expect(page.getByTestId('bittering-row')).not.toHaveText(hint)
  await expect(page.getByRole('combobox', { name: /^IBU by/ })).toHaveText('Tinseth')
  await expect(page.getByTestId('recipe-summary')).toContainText('the Brewery default (Tinseth)')
  // §13: the Brew Log follows (its IBU line names the equation).
  const after = await showBrewLog(page)
  await expect(ibuRow(after)).not.toContainText('Modified')
  await expect(ibuRow(after)).toContainText('Tinseth')
  await expect(after.getByTestId('brew-log-ibu')).not.toHaveText(ibu)
})

const ibuRow = (page: Page) => page.getByTestId('brew-log-header').locator('tr', { has: page.getByTestId('brew-log-ibu') })

test('Ale and Lager on Brewery → Settings: a manager changes Ale’s knockout; out of range is refused', async ({ page }) => {
  const ale = ((await (await (await apiAs('owner')).get('/api/brand_categories')).json()).data as { id: number; name: string; knockout_temp_f: string }[]).find((c) => c.name === 'Ale')!
  restores.push(async () => (await apiAs('owner')).patch(`/api/brand_categories/${ale.id}`, { data: { knockout_temp_f: ale.knockout_temp_f } }))
  await page.goto('/brewery/settings')
  const input = page.getByTestId('knockout-input-Ale')
  await input.fill('101')
  await page.getByTestId('knockout-save-Ale').click()
  await expect(page.getByTestId('knockout-error-Ale')).toContainText('must be between 32 and 100')
  await input.fill('67')
  // D70 DEV run 2: Save is disabled while the save is still going, so leaving the page then cut it
  // off and the recipe showed 68. Its reply comes first.
  const saved = page.waitForResponse((r) => r.request().method() === 'PATCH' && r.url().endsWith(`/api/brand_categories/${ale.id}`))
  await page.getByTestId('knockout-save-Ale').click()
  expect((await saved).status()).toBe(200)
  await expect(page.getByTestId('knockout-save-Ale')).toBeDisabled()
  await openRecipe(page, A)
  // Stop 4 carry-in a: A has no knockout of its own; the category's shows.
  await expect(page.getByTestId('value-knockout_temp_f-input')).toHaveText('67 · Ale')
})

test.describe('as brewer1', () => {
  test.use({ storageState: authFile('brewer1') })
  test('Ale and Lager are view only', async ({ page }) => {
    await page.goto('/brewery/settings')
    await expect(page.getByTestId('knockout-Ale')).toHaveText('68 °F')
    await expect(page.getByTestId('knockout-input-Ale')).toHaveCount(0)
  })
})
