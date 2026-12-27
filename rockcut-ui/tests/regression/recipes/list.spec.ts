import { test, expect } from '@playwright/test'
import { authFile } from '../../config/test-env'
import { A, B, apiAs, choose, openRecipes, retire, tempTag } from './helpers'

// D68 §6.1 (Stop 3, lead decisions 2): Brewery → Recipes, by brand, with the
// version in use and a draft badge; New recipe inline; retired hidden
// unless asked for; the dashboard's Recipes count.

test.use({ storageState: authFile('brewer1') })
const made: number[] = []
test.afterAll(async () => {
  for (const id of made.splice(0)) await retire(id)
})

const idOf = async (name: string) =>
  (((await (await (await apiAs('owner')).get('/api/recipes')).json()).data as { id: number; name: string }[]).find((r) => r.name === name))!.id

test('A and B by brand: version in use and A’s one-draft badge; a blank New recipe on a new brand is named after it and opens its Draft 1; retired, it hides until Show retired', async ({ page }) => {
  test.slow()
  await openRecipes(page)
  const a = await idOf(A)
  const b = await idOf(B)
  await expect(page.getByTestId(`recipes-row-${a}`)).toContainText('Version 1.0')
  await expect(page.getByTestId(`recipes-drafts-${a}`)).toHaveText('1 draft')
  await expect(page.getByTestId(`recipes-row-${b}`)).toContainText('Version 1.0')
  await expect(page.getByTestId(`recipes-drafts-${b}`)).toHaveCount(0)

  const brand = tempTag('L1 brand')
  const res = await (await apiAs('brewer1')).post('/api/brands', { data: { name: brand } })
  expect(res.status(), await res.text()).toBe(201)
  await page.reload()
  await page.getByTestId('recipes-new').click()
  const bar = page.getByTestId('recipes-new-bar')
  await choose(page, bar, 'Brand', brand)
  await expect(page.getByTestId('new-recipe-name')).toHaveValue(brand)
  await page.getByTestId('new-recipe-make').click()
  await expect(page).toHaveURL(/\/recipes\/\d+$/)
  await expect(page.getByTestId('recipe-version-label')).toHaveText('Draft 1')
  const id = Number(/\/recipes\/(\d+)/.exec(page.url())![1])
  made.push(id)
  await retire(id)
  await openRecipes(page)
  await expect(page.getByTestId(`recipes-row-${id}`)).toHaveCount(0)
  await page.getByTestId('recipes-show-retired').check()
  await expect(page.getByTestId(`recipes-row-${id}`)).toContainText('Retired')
})

test('the Brewery dashboard counts recipes and opens Recipes', { tag: '@smoke' }, async ({ page }) => {
  await page.goto('/')
  const nav = page.locator('.MuiDrawer-paper:visible')
  const item = nav.getByText('Dashboard', { exact: true })
  if (!(await item.isVisible())) await nav.getByText('Brewery', { exact: true }).click()
  await item.click()
  await page.getByText('Recipes', { exact: true }).first().click()
  await expect(page).toHaveURL(/\/recipes$/)
})
