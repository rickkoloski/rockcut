import { test, expect } from '@playwright/test'
import { authFile, type PersonaKey } from '../../config/test-env'
import { A, apiAs, retire, row, tempCopy } from './helpers'
import { BAD_AMOUNT, NEGATIVE_AMOUNT } from '../../../src/lib/amountExpr'

// D68 §13 "Refusals" (Stop 3).

test.describe('the brewhouse device', () => {
  test.use({ storageState: authFile('breweryDevice') })

  test('sees Recipes and a version, with no edit cells, handles, ✕ or Publish / New draft / New recipe; an API write is 403', async ({ page }) => {
    await page.goto('/')
    const nav = page.locator('.MuiDrawer-paper:visible')
    const item = nav.getByText('Recipes', { exact: true })
    if (!(await item.isVisible())) await nav.getByText('Brewery', { exact: true }).click()
    await item.click()
    await expect(page).toHaveURL(/\/recipes$/)
    await expect(page.getByTestId('recipes-new')).toHaveCount(0)
    await page.getByRole('link', { name: A, exact: true }).click()
    await expect(page.getByTestId('recipe-name')).toHaveText(A)
    for (const id of ['recipe-publish', 'recipe-new-draft', 'recipe-discard', 'grid-grist-empty', 'recipe-save-state'])
      await expect(page.getByTestId(id), id).toHaveCount(0)
    await expect(page.locator('[data-testid*="-handle-"], [data-testid*="-remove-"], [data-testid*="-up-"]')).toHaveCount(0)
    // No cell: the only inputs left are the version picker's and the IBU view's (MUI selects).
    await expect(page.locator('main input:not([type="hidden"]):not(.MuiSelect-nativeInput), main select')).toHaveCount(0)
    await expect(page.getByRole('checkbox')).toHaveCount(0)
    // Its draft too is view only.
    await page.getByRole('combobox', { name: /^Version/ }).click()
    await page.getByRole('option', { name: /^Draft 1/ }).click()
    await expect(page.getByTestId('recipe-version-label')).toHaveText('Draft 1 · based on 1.0')
    await expect(page.getByTestId('grid-grist-empty')).toHaveCount(0)
    await expect(page.getByTestId('recipe-show-brew-log')).toBeVisible()
    const id = Number(/\/versions\/(\d+)/.exec(page.url())![1])
    const res = await (await apiAs('breweryDevice')).patch(`/api/recipe_versions/${id}`, { data: { notes: 'x', lock_version: 1 } })
    expect(res.status()).toBe(403)
  })
})

for (const who of ['bartender1', 'office1', 'taproomDevice'] as PersonaKey[]) {
  test.describe(who, () => {
    test.use({ storageState: authFile(who) })
    test(`${who}: no Recipes in the nav; /recipes goes Home (a tablet: not available); the API is 403`, async ({ page }) => {
      await page.goto('/')
      await expect(page.locator('.MuiDrawer-paper:visible').getByText('Recipes', { exact: true })).toHaveCount(0)
      await page.goto('/recipes')
      if (who === 'taproomDevice') {
        // A shared tablet on a person's page: the app's tablet answer (D36), no recipe.
        await expect(page.getByText('Not available on a shared device')).toBeVisible()
        await expect(page.getByTestId('recipes-show-retired')).toHaveCount(0)
      } else {
        await expect(page).not.toHaveURL(/\/recipes/)
      }
      const res = await (await apiAs(who)).get('/api/recipes')
      expect(res.status()).toBe(403)
    })
  })
}

test.describe('bad amounts', () => {
  test.use({ storageState: authFile('brewer1') })
  const made: number[] = []
  test.afterAll(async () => {
    for (const id of made.splice(0)) await retire(id)
  })

  test('5 x, a negative and a comma decimal are refused with a sentence and not saved', async ({ page }) => {
    test.slow()
    const c = await tempCopy(page, A, 'R1 amounts')
    made.push(c.id)
    const grain = row(page, 'grist', '[SEED] Sample 2-Row')
    for (const [text, sentence] of [
      ['5 x', BAD_AMOUNT],
      ['-5', NEGATIVE_AMOUNT],
      ['1,5', BAD_AMOUNT],
    ]) {
      await grain.locator('[data-testid$="-amount"]').first().click()
      const input = grain.locator('input[data-testid$="-amount"]')
      await input.fill(text)
      await expect(grain.locator('[data-testid$="-amount-preview"]')).toHaveText(sentence)
      await input.press('Tab')
      await expect(grain.locator('[data-testid$="-amount-error"]')).toHaveText(sentence)
      await expect(input).toHaveAttribute('aria-invalid', 'true')
      // Put back with Esc: the saved 380 stands.
      await input.focus()
      await input.press('Escape')
      await expect(grain.locator('[data-testid$="-amount-shown"]')).toHaveText('380.0')
    }
    await page.reload()
    await expect(grain.locator('[data-testid$="-amount-shown"]')).toHaveText('380.0')
  })
})
