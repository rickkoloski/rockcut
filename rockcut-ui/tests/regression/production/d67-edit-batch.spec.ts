import { test, expect, type Page } from '@playwright/test'
import { authFile } from '../../config/test-env'
import { apiAs } from './helpers'
import { addDays, batchOf, Made, schedule, stepOf, today } from './schedule'

// 6285 (D67 Stop 0, spec §3.1): the old Edit Batch (Batches → a batch → Edit)
// saves a planned batch and a split's part without a batch number. Each shows
// its label read-only where the number field was. Its own [TEST-TEMP] brand,
// tanks and batches, cleaned up (worker-safe: nothing shared is touched).

test.use({ storageState: authFile('brewer1'), viewport: { width: 1440, height: 1000 } })

const ALE = '[SEED] Standard ale'
const P = '/api/production'
const made = new Made()
test.afterEach(() => made.cleanup())

async function editAndSave(page: Page, id: number, label: RegExp, notes: string) {
  await page.goto(`/batches/${id}`)
  await page.getByTestId('batch-page-edit').click()
  const dialog = page.getByTestId('batch-form')
  await expect(dialog).toBeVisible()
  await expect(page.getByTestId('batch-form-label')).toHaveValue(label)
  await expect(page.getByTestId('batch-form-label')).toHaveAttribute('readonly', '')
  await expect(page.getByTestId('batch-form-number')).toHaveCount(0)
  await dialog.getByLabel('Notes', { exact: true }).fill(notes)
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByTestId('batch-form-error')).toHaveCount(0)
}

test('6285: a planned batch and a split’s part save from Edit Batch without a number', async ({ page }) => {
  const tank = await made.tank('FV6285')
  const other = await made.tank('Q6285')
  const brand = await made.brand('6285 Ale')
  const b = await made.plan({ brand_id: brand.id, template: ALE, brew_on: addDays(today(), 9), tank_ids: [tank.id] })

  // The planned batch: its P-number, read-only.
  await editAndSave(page, b.id, /^P\d+$/, 'planned edit')
  expect((await batchOf(b.id)).batch_number).toBeNull()
  const api = await apiAs('brewer1')
  const read = async (id: number) => (await (await api.get(`/api/batches/${id}`)).json()).data
  expect((await read(b.id)).notes).toBe('planned edit')

  // Split it; part 2 shows "P<n>.2", read-only.
  const split = await api.post(`${P}/batches/${b.id}/split`, {
    data: { due_on: addDays(stepOf(b, 'FDH').due_on, -2), parts: [{ stays: true, volume_bbl: 12 }, { tank_id: other.id, volume_bbl: 8 }] },
  })
  expect(split.status()).toBe(201)
  const part = (await schedule()).batches.find((x) => x.split_parent_id === b.id && x.part_number === 2)!
  await editAndSave(page, part.id, /^P\d+\.2$/, 'part edit')
  const saved = await read(part.id)
  expect(saved.notes).toBe('part edit')
  expect(saved.batch_number).toBeNull()
})

// D67 local QA gap 2: the old Batches list and the Dashboard's counts show
// schedule batches, so Edit batch is reached by tapping (owner and brewer1).
for (const who of ['owner', 'brewer1'] as const) {
  test.describe(`gap 2 as ${who}`, () => {
    test.use({ storageState: authFile(who) })

    test(`gap 2: Dashboard → Active Batches → the batch → Edit (${who})`, async ({ page }) => {
      const tank = await made.tank(`FVG2${who.slice(0, 2)}`)
      const brand = await made.brand(`Gap 2 ${who}`)
      const b = await made.plan({ brand_id: brand.id, template: ALE, brew_on: addDays(today(), 11), tank_ids: [tank.id] })
      // P-numbers move while other workers plan batches: the row is found by its brand.
      expect((await (await (await apiAs(who)).get(`/api/batches/${b.id}`)).json()).data.label).toMatch(/^P\d+$/)

      await page.goto('/brewery')
      // The card's count is above 0 (it read 0 for everyone before the fix).
      await expect(page.getByTestId('dashboard-stat-active-value')).not.toHaveText('0')
      await page.getByTestId('dashboard-stat-active').click()
      await expect(page).toHaveURL(/\/batches\?status=active$/)

      await page.getByPlaceholder('Search...').fill(brand.name)
      const row = page.getByRole('row', { name: new RegExp(`^P\\d+ ${brand.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} planned$`) })
      await expect(row).toBeVisible()
      await row.getByRole('gridcell', { name: brand.name }).click()
      await expect(page).toHaveURL(new RegExp(`/batches/${b.id}$`))
      await page.getByTestId('batch-page-edit').click()
      await expect(page.getByTestId('batch-form-label')).toHaveValue(/^P\d+$/)
    })
  })
}

// D67 local QA gap 13: Active Batches and Completed each open the list filtered
// to what they count, with Show all batches back to every batch. Worker-safe:
// the rows are found by the test's own brand; other workers' batches only
// change the counts, so those are checked against the list's own rule.
test('gap 13: Dashboard → Active Batches and → Completed open the list filtered; Show all batches goes back', async ({ page }) => {
  const tank = await made.tank('FVG13')
  const brand = await made.brand('Gap 13')
  await made.plan({ brand_id: brand.id, template: ALE, brew_on: addDays(today(), 13), tank_ids: [tank.id] })
  const escaped = brand.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const row = page.getByRole('row', { name: new RegExp(`^P\\d+ ${escaped} planned$`) })

  await page.goto('/brewery')
  await page.getByTestId('dashboard-stat-active').click()
  await expect(page).toHaveURL(/\/batches\?status=active$/)
  await expect(page.getByTestId('batches-status-filter')).toContainText('active (not completed or dumped)')
  await page.getByPlaceholder('Search...').fill(brand.name)
  await expect(row).toBeVisible()

  await page.goto('/brewery')
  await page.getByTestId('dashboard-stat-completed').click()
  await expect(page).toHaveURL(/\/batches\?status=completed$/)
  await expect(page.getByTestId('batches-status-filter')).toContainText('completed')
  // Every row shown is completed; the planned batch isn't one.
  await expect(page.locator('.MuiDataGrid-root')).toBeVisible()
  for (const status of await page.locator('.MuiDataGrid-row [data-field="status"]').allInnerTexts()) expect(status.trim().toLowerCase()).toBe('completed')
  await page.getByPlaceholder('Search...').fill(brand.name)
  await expect(row).toHaveCount(0)

  // The way back: Show all batches, and the planned batch is listed again.
  await page.getByTestId('batches-show-all').click()
  await expect(page).toHaveURL(/\/batches$/)
  await expect(page.getByTestId('batches-show-all')).toHaveCount(0)
  await expect(row).toBeVisible()
})
