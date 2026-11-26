import { test, expect } from '@playwright/test'
import { authFile } from '../../config/test-env'
import { A, retire, row, tempCopy, typeAmount } from './helpers'

// D68 §6.4 (Stop 3): a slow save shows Saving… then Saved; a failed one
// says "Not saved." with Retry, which sends it again.

test.use({ storageState: authFile('brewer1') })
const made: number[] = []
test.afterAll(async () => {
  for (const id of made.splice(0)) await retire(id)
})

test('a slow save: Saving…, then Saved and the new amount; a failed save keeps the cell, says Not saved, and Retry saves it', async ({ page }) => {
  test.slow()
  const c = await tempCopy(page, A, 'S1 slow')
  made.push(c.id)
  const state = page.getByTestId('recipe-save-state')
  let release!: () => void
  const held = new Promise<void>((r) => (release = r))
  await page.route('**/api/recipe_versions/*/lines/*', async (route) => {
    await held
    await route.continue()
  })
  await typeAmount(page, 'grist', '[SEED] Sample 2-Row', '250')
  await expect(state).toHaveText('Saving…')
  release()
  await expect(state).toHaveText('Saved')
  await expect(row(page, 'grist', '[SEED] Sample 2-Row').locator('[data-testid$="-amount-shown"]')).toHaveText('250.0')
  await page.unroute('**/api/recipe_versions/*/lines/*')

  // The network drops one save.
  let dropped = false
  await page.route('**/api/recipe_versions/*/lines/*', async (route) => {
    if (!dropped) {
      dropped = true
      return route.abort('failed')
    }
    return route.continue()
  })
  await typeAmount(page, 'grist', '[SEED] Sample 2-Row', '260')
  await expect(state).toContainText('Not saved.')
  await page.getByTestId('recipe-save-retry').click()
  await expect(state).toHaveText('Saved')
  await expect(row(page, 'grist', '[SEED] Sample 2-Row').locator('[data-testid$="-amount-shown"]')).toHaveText('260.0')
})
