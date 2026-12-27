import { test, expect } from '@playwright/test'
import { authFile } from '../../config/test-env'

// D66 Stop 0 (6898): the Taproom tablet typing a Brewery page goes Home, as
// /recipes already does (D68 Stop 7 gap 2) and as people outside the
// Brewery do; no "Not available on a shared device" page.

test.use({ storageState: authFile('taproomDevice') })

// D66 local QA gap 11: Batches, a batch, its turn and Brew Log too.
const BATCH_URLS = ['/batches', '/batches/1', '/batches/1/turns/1', '/batches/1/turns/1/brew-log']

for (const url of ['/brewery/production', '/brewery', '/brewery/settings', '/ingredients', '/ingredients/to-order', '/ingredients/products/1', ...BATCH_URLS]) {
  test(`6898: ${url} goes Home`, async ({ page }) => {
    await page.goto(url)
    await expect(page).toHaveURL(/\/$/)
    await expect(page.getByTestId('device-chip')).toBeVisible()
    await expect(page.getByTestId('device-not-available')).toHaveCount(0)
    await expect(page.getByTestId('page-not-found')).toHaveCount(0)
  })
}
