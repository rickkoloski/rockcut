import { test, expect, type Page } from '@playwright/test'
import { authFile } from '../../config/test-env'
import { addDays, clearTooltips, Made, today } from './schedule'

// D66 Stop 0: D63's carry-in (a batch deleted on the Gantt still showed from
// Back) and 6302 (on a phone, Forward after Back from a delete went to the
// deleted page). Both say "This batch was deleted" and offer the list, from
// Back and from Forward. Worker-safe: the test's own [TEST-TEMP] brand and
// planned batch.

const ALE = '[SEED] Standard ale'
const made = new Made()
test.afterEach(() => made.cleanup())
test.beforeEach(() => test.slow())

async function saysDeleted(page: Page, id: number) {
  await expect(page).toHaveURL(new RegExp(`/batches/${id}$`))
  const gone = page.getByTestId('batch-not-found')
  await expect(gone.getByRole('heading')).toHaveText('This batch was deleted')
  await expect(gone.getByRole('link', { name: 'Back to Batches' })).toBeVisible()
  await expect(page.getByTestId('batch-page-delete')).toHaveCount(0)
}

/** The batch's page from the Batches list, by tapping. */
async function openFromList(page: Page, label: RegExp) {
  await page.goto('/batches')
  await page.getByRole('row').filter({ hasText: label }).first().click()
}

test.describe('the Gantt (1366 px)', () => {
  test.use({ storageState: authFile('brewer1'), viewport: { width: 1366, height: 900 } })

  test('a batch deleted on the Gantt: Back to its page says "This batch was deleted"; Forward returns to the Gantt', async ({ page }) => {
    const brand = await made.brand('D66 Gone')
    const b = await made.plan({ brand_id: brand.id, template: ALE, brew_on: addDays(today(), 9) })
    await openFromList(page, new RegExp(brand.name.replace(/[[\]]/g, '\\$&')))
    await expect(page).toHaveURL(new RegExp(`/batches/${b.id}$`))
    await expect(page.getByTestId('batch-page-delete')).toBeVisible()

    // To the Gantt by the nav (an in-app move: the batch stays cached), then delete it there.
    const nav = page.locator('.MuiDrawer-paper:visible')
    const item = nav.getByText('Production', { exact: true })
    if (!(await item.isVisible())) await nav.getByText('Brewery', { exact: true }).click()
    await item.click()
    await expect(page.getByTestId('gantt-inner')).toBeVisible()
    await clearTooltips(page)
    await page.getByTestId(`gantt-bar-${b.id}-0`).click()
    await page.getByTestId('batch-delete').click()
    await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
    await expect(page.getByTestId('batch-dialog')).toBeHidden()

    await page.goBack()
    await saysDeleted(page, b.id)
    await page.goForward()
    await expect(page).toHaveURL(/\/brewery\/production$/)
    await page.goBack()
    await saysDeleted(page, b.id)
    await page.getByRole('link', { name: 'Back to Batches' }).click()
    await expect(page).toHaveURL(/\/batches$/)
  })
})

test.describe('a phone (360 px)', () => {
  test.use({ storageState: authFile('breweryMgr'), viewport: { width: 360, height: 780 }, hasTouch: true, isMobile: true })

  test('6302: delete on the batch page, Back says "This batch was deleted", Forward the list, Back again the same', async ({ page }) => {
    const brand = await made.brand('D66 Phone gone')
    const b = await made.plan({ brand_id: brand.id, template: ALE, brew_on: addDays(today(), 11) })
    await openFromList(page, new RegExp(brand.name.replace(/[[\]]/g, '\\$&')))
    await expect(page).toHaveURL(new RegExp(`/batches/${b.id}$`))
    await page.getByTestId('batch-page-delete').click()
    const gone = page.waitForResponse((r) => r.request().method() === 'DELETE')
    await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click()
    expect((await gone).status()).toBe(204)
    await expect(page).toHaveURL(/\/batches$/)

    await page.goBack()
    await saysDeleted(page, b.id)
    await page.goForward()
    await expect(page).toHaveURL(/\/batches$/)
    await expect(page.getByTestId('batch-not-found')).toHaveCount(0)
    await page.goBack()
    await saysDeleted(page, b.id)
  })
})
