import { test, expect } from '@playwright/test'
import { authFile } from '../../config/test-env'

// D66 Stop 0 (6897): the Batches list at 360 px (Active and Completed, as the
// Brewery Dashboard's cards open it): the toolbar wraps, the Status filter
// and Show all batches are on screen, and the page never scrolls sideways.
// Read-only.

test.use({ storageState: authFile('brewer1'), viewport: { width: 360, height: 780 } })

for (const status of ['active', 'completed']) {
  test(`6897: ${status} at 360 px: no sideways scroll; the filter and Show all batches are on screen`, async ({ page }) => {
    await page.goto(`/batches?status=${status}`)
    const filter = page.getByRole('combobox', { name: 'Status Filter' })
    await expect(filter).toBeVisible()
    await expect(page.getByTestId('batches-show-all')).toBeVisible()
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
    for (const el of [filter, page.getByTestId('batches-show-all')]) {
      const box = (await el.boundingBox())!
      expect(box.x + box.width).toBeLessThanOrEqual(360)
    }
    await page.getByTestId('batches-show-all').click()
    await expect(page).toHaveURL(/\/batches$/)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
  })
}
