import { test, expect } from '@playwright/test'
import { authFile } from '../../config/test-env'
import { addDays, Made, today } from './schedule'
import { expectPhoneDialogClosed } from '../ingredients/helpers'

// D66 Stop 0: Edit Batch (`BatchFormDialog`, kept until Stop 5 rebuilds the
// batch page): 5203 (Brand, Status and Package Type tied to their labels, and
// the list's Status filter), 4989's batch half (a non-numeric /batches/<id> is
// the not-found page; a refused save shows one alert; Rating refuses 0 and
// 2.5 in the browser). The API's range sentences are ExUnit
// (`d66_stop0_test`, "4989"). Worker-safe: the test's own [TEST-TEMP] batch.

test.use({ storageState: authFile('brewer1'), viewport: { width: 1366, height: 900 } })

const ALE = '[SEED] Standard ale'
const made = new Made()
test.afterEach(() => made.cleanup())

test('5203: the batch form and the list filter: each select is named by its label', async ({ page }) => {
  const brand = await made.brand('D66 5203')
  const b = await made.plan({ brand_id: brand.id, template: ALE, brew_on: addDays(today(), 13) })
  await page.goto(`/batches/${b.id}`)
  await page.getByTestId('batch-page-edit').click()
  const d = page.getByTestId('batch-form')
  await expect(d.getByRole('combobox', { name: 'Brand' })).toHaveText(brand.name)
  await expect(d.getByRole('combobox', { name: 'Status' })).toHaveText('Planned')
  await expect(d.getByRole('combobox', { name: 'Package Type' })).toBeVisible()
  await d.getByRole('button', { name: 'Cancel' }).click()
  // D72 Stop 7a: since 7100 Edit Batch has its own Back entry, taken off by a
  // `history.back()` a tick after it closes. A goto before that lands is
  // aborted by it (net::ERR_ABORTED on DEV's release build), so wait it out.
  await expectPhoneDialogClosed(page, d)
  await page.goto('/batches')
  await expect(page.getByRole('combobox', { name: 'Status Filter' })).toBeVisible()
})

test('4989: /batches/new is the not-found page, with the way back', async ({ page }) => {
  for (const url of ['/batches/new', '/batches/abc']) {
    await page.goto(url)
    const missing = page.getByTestId('batch-not-found')
    await expect(missing.getByRole('heading')).toHaveText('Batch not found')
    await expect(missing.getByRole('link', { name: 'Back to Batches' })).toBeVisible()
  }
})

test('4989: Rating refuses 0 and 2.5 in the browser; a refused save shows its sentence once', async ({ page }) => {
  const brand = await made.brand('D66 4989')
  const b = await made.plan({ brand_id: brand.id, template: ALE, brew_on: addDays(today(), 15) })
  await page.goto(`/batches/${b.id}`)
  await page.getByTestId('batch-page-edit').click()
  const d = page.getByTestId('batch-form')
  const rating = d.getByLabel('Rating (1-5)')
  let puts = 0
  page.on('request', (r) => r.method() === 'PUT' && r.url().endsWith(`/api/batches/${b.id}`) && puts++)
  for (const value of ['0', '2.5']) {
    await rating.fill(value)
    await d.getByRole('button', { name: 'Save' }).click()
    await expect.poll(() => rating.evaluate((el) => (el as HTMLInputElement).validity.valid)).toBe(false)
  }
  expect(puts).toBe(0)

  // The API's refusal (a range sentence), shown once.
  await page.route(`**/api/batches/${b.id}`, (route) =>
    route.request().method() === 'PUT'
      ? route.fulfill({ status: 422, contentType: 'application/json', body: JSON.stringify({ errors: { rating: ['must be a whole number from 1 to 5'] } }) })
      : route.continue(),
  )
  await rating.fill('4')
  await d.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByTestId('batch-form-error')).toContainText('must be a whole number from 1 to 5')
  await expect(page.getByRole('alert')).toHaveCount(1)
  await expect(d).toBeVisible()
})
