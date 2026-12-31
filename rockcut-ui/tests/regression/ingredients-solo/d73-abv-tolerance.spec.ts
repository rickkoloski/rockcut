import { test, expect, type Page } from '@playwright/test'
import { authFile } from '../../config/test-env'
import { apiAs } from '../production/helpers'
import { AbvBatches, fermUrl, pct, plus } from '../production/abv'
import { expectNoSidewaysScroll } from '../ingredients/helpers'

// D73 Stop 4 (spec §5.4): the Listed ABV tolerance, in Brewery → Settings.
// It is one setting for the brewery and every open batch's suggestion reads
// it, so this runs in `ingredients-solo` (one worker, alone) and puts 0.3
// back through the API, even when it fails. The batch is the test's own
// (production/abv.ts).

const API = '/api/brewery_settings'
const batches = new AbvBatches()
const shot = (page: Page, name: string) => page.screenshot({ path: test.info().outputPath(`${name}.png`), animations: 'disabled' })

async function tolerance(value: string) {
  const api = await apiAs('breweryMgr')
  const { lock_version } = (await (await api.get(API)).json()).data
  const res = await api.put(API, { data: { listed_abv_tolerance: value, lock_version } })
  expect(res.status(), await res.text()).toBe(200)
}

test.beforeEach(async () => {
  test.slow()
  await tolerance('0.3')
})
test.afterEach(async () => {
  await tolerance('0.3')
  await batches.cleanup()
})

test.describe('as breweryMgr (1440 × 900)', () => {
  test.use({ storageState: authFile('breweryMgr'), viewport: { width: 1440, height: 900 } })

  test('0.3 to 0.5: a batch 0.5 over lists the target with no flag, with no reload; the limits', async ({ page }) => {
    const b = await batches.brewed('D73 Tolerance', 0.5)
    const row = page.getByRole('row').filter({ hasText: b.brand.name })
    const nav = (name: string) => page.locator('.MuiDrawer-paper:visible').getByText(name, { exact: true })
    await page.goto(fermUrl(b.id))
    await expect(page.getByTestId('ferm-abv-listed-value')).toHaveText(pct(plus(b.actual, -0.3)))
    await expect(page.getByTestId('ferm-abv-flag')).toBeVisible()

    // Every page after this is reached from the nav: nothing is loaded again by hand.
    await nav('Brewery').click()
    await nav('Batches').click()
    await page.getByPlaceholder('Search...').fill(b.brand.name)
    await expect(row.getByTestId('batches-listed-abv-flag')).toBeVisible()
    await nav('Settings').click()
    await expect(page.getByRole('heading', { name: 'ABV', exact: true })).toBeVisible()
    await expect(page.getByTestId('setting-listed_abv_tolerance')).toHaveText('0.3 % ABV')
    await page.getByTestId('setting-listed_abv_tolerance').scrollIntoViewIfNeeded()
    await shot(page, 'abv-settings')
    await page.getByTestId('brewery-settings-edit').click()
    const field = page.getByTestId('setting-input-listed_abv_tolerance')
    await expect(field).toContainText('How far a listed ABV can be from the actual before it is flagged.')
    await field.locator('input').fill('5.1')
    await expect(field).toContainText('Listed ABV tolerance must be between 0 and 5 % ABV.')
    await field.locator('input').fill('0.5')
    await shot(page, 'abv-settings-dialog')
    await page.getByTestId('brewery-settings-dialog').getByRole('button', { name: 'Save' }).click()
    await expect(page.getByTestId('setting-listed_abv_tolerance')).toHaveText('0.5 % ABV')

    await nav('Batches').click()
    await page.getByPlaceholder('Search...').fill(b.brand.name)
    await expect(row.locator('[data-field="list_listed_abv"]')).toHaveText(`${b.target.toFixed(1)} %`)
    await expect(row.getByTestId('batches-listed-abv-flag')).toHaveCount(0)
    await row.click()
    await expect(page.getByTestId('batch-summary-listed-abv')).toContainText(`${b.target.toFixed(1)} %`)
    await expect(page.getByTestId('batch-summary-listed-abv-note')).toHaveCount(0)
    await page.getByTestId('batch-page-fermentation').click()
    await expect(page.getByTestId('ferm-abv-listed-value')).toHaveText(pct(b.target))
    await expect(page.getByTestId('ferm-abv-from')).toHaveText('The brand target')
    await expect(page.getByTestId('ferm-abv-flag')).toHaveCount(0)
  })
})

test.describe('as brewer2 (360 × 780)', () => {
  test.use({ storageState: authFile('brewer2'), viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true })

  test('the group fits', async ({ page }) => {
    await page.goto('/brewery/settings')
    await expect(page.getByTestId('setting-listed_abv_tolerance')).toHaveText('0.3 % ABV')
    await page.getByTestId('setting-listed_abv_tolerance').scrollIntoViewIfNeeded()
    await expectNoSidewaysScroll(page)
    await shot(page, 'abv-settings-phone')
  })
})
