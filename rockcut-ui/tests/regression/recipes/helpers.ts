import { expect, type Locator, type Page } from '@playwright/test'
import { apiAs, tempTag } from '../scheduler/helpers'

// D68 Stop 3: the recipe editor's specs. Every screen is reached by tapping
// through the nav (never by URL, except the refusals' URL-goes-Home). They
// work on [SEED] A and B ("[SEED] Sample Trail Pale", "[SEED] Sample Bramble
// IPA"); a test that changes a recipe makes a [TEST-TEMP] copy through the
// app first, so A and B stay as seeded. There is no recipe delete in the API
// (D68): a copy is retired after (`retire`), out of the list, and the
// synthetic clean-up removes [TEST-TEMP] recipes.

export const A = '[SEED] Sample Trail Pale'
export const B = '[SEED] Sample Bramble IPA'

export { apiAs, tempTag }

/** Brewery → Recipes from the nav (Home first). */
export async function openRecipes(page: Page, phone = false) {
  await page.goto('/')
  if (phone) await page.getByRole('button', { name: 'Open navigation' }).click()
  const nav = page.locator('.MuiDrawer-paper:visible')
  const item = nav.getByText('Recipes', { exact: true })
  if (!(await item.isVisible())) await nav.getByText('Brewery', { exact: true }).click()
  await item.click()
  await expect(page).toHaveURL(/\/recipes$/)
  await expect(page.getByTestId('recipes-show-retired')).toBeAttached()
}

/** A recipe's editor from the list (the version in use). */
export async function openRecipe(page: Page, name: string, phone = false) {
  await openRecipes(page, phone)
  await page.getByRole('link', { name, exact: true }).click()
  await expect(page).toHaveURL(/\/recipes\/\d+$/)
  await expect(page.getByTestId('recipe-name')).toHaveText(name)
  await expect(page.getByTestId('recipe-summary')).toBeVisible()
}

export const recipeId = (page: Page) => Number(/\/recipes\/(\d+)/.exec(page.url())![1])
export const versionIdFromUrl = (page: Page) => Number(/\/versions\/(\d+)/.exec(page.url())?.[1] ?? NaN)

/** An MUI select by its label: open it and take the option. */
export async function choose(page: Page, scope: Locator | Page, label: string, option: string | RegExp) {
  // An MUI select's name is its label and then its value ("Start from A blank recipe").
  await scope.getByRole('combobox', { name: new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`) }).click()
  await page.getByRole('option', { name: option, exact: typeof option === 'string' }).click()
}

/**
 * A [TEST-TEMP] copy of `from`'s version in use, made through the app
 * (Recipes → New recipe → a copy of a version), on `from`'s brand. Opens its
 * editor (its draft). Answers the new recipe's id.
 */
export async function tempCopy(page: Page, from: string, label: string): Promise<{ id: number; name: string }> {
  await openRecipes(page)
  const brand = from === A ? A : B
  await page.getByTestId('recipes-new').click()
  const bar = page.getByTestId('recipes-new-bar')
  await choose(page, bar, 'Brand', brand)
  await choose(page, bar, 'Start from', 'A copy of a version')
  await choose(page, bar, 'Recipe', from)
  await choose(page, bar, 'Version', '1.0')
  await expect(page.getByTestId('new-recipe-name')).toHaveValue(`${from} 1.0`)
  const name = tempTag(label)
  await page.getByTestId('new-recipe-name').fill(name)
  await page.getByTestId('new-recipe-make').click()
  await expect(page).toHaveURL(/\/recipes\/\d+$/)
  // Stop 7c (gap 28): a copy's base is the other recipe's 1.0, named.
  await expect(page.getByTestId('recipe-version-label')).toHaveText(`Draft 1 · based on "${from}" 1.0`)
  return { id: recipeId(page), name }
}

/**
 * D68 Stop 7 gap 1: Show Brew Log opens the Brew Log in its own tab; answers
 * that tab (the editor stays where it was).
 */
export async function showBrewLog(page: Page, link: Locator = page.getByTestId('recipe-show-brew-log')): Promise<Page> {
  const [tab] = await Promise.all([page.context().waitForEvent('page'), link.click()])
  await tab.waitForLoadState()
  await expect(tab.getByTestId('brew-log-sheet')).toBeVisible()
  return tab
}

/** Retire a [TEST-TEMP] copy (exact id; there is no recipe delete). */
export async function retire(id: number) {
  const res = await (await apiAs('owner')).patch(`/api/recipes/${id}`, { data: { status: 'retired' } })
  expect(res.status(), await res.text()).toBe(200)
}

/** A line's row in a section, by its name. */
export const row = (page: Page, section: string, name: string) => page.locator(`[data-testid^="grid-${section}-row-"][data-label="${name}"]`)

/** Type into a line's amount cell and leave it with `key` (Tab or Enter). */
export async function typeAmount(page: Page, section: string, name: string, text: string, key: 'Tab' | 'Enter' = 'Tab') {
  const cell = row(page, section, name).locator('[data-testid$="-amount"]').first()
  await cell.click()
  const input = row(page, section, name).locator('input[data-testid$="-amount"]')
  await input.fill(text)
  await input.press(key)
}

/** Wait for the draft's saves to be in. */
export async function saved(page: Page) {
  await expect(page.getByTestId('recipe-save-state')).toHaveText('Saved')
}

export const summary = (page: Page, key: string) => page.getByTestId(`summary-recipe-${key}`)

/** Expect no sideways page scroll (the grids scroll inside their own box). */
export async function noSidewaysScroll(page: Page) {
  const widths = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth])
  expect(widths[0]).toBeLessThanOrEqual(widths[1])
}

/** D67: Rename is on the version menu (⋮). */
export async function openRename(page: Page) {
  await page.getByTestId('recipe-version-menu').click()
  await page.getByTestId('recipe-rename').click()
  await expect(page.getByTestId('recipe-rename-bar')).toBeVisible()
}
