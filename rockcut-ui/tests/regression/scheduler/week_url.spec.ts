import { test, expect, type Page } from '@playwright/test'
import { authFile } from '../../config/test-env'
import { formatWeekRange } from '../../../src/lib/datetime'
import { addDays, weekMonday } from './helpers'

// D74 (Matt, 2026-12-29): /scheduler?week=YYYY-MM-DD opens the week holding that day;
// moving between weeks keeps the address in step without a history entry per week, so
// Back still leaves the Scheduler; no week, or one that isn't a date, is this week.

test.use({ storageState: authFile('barMgr') })

const label = (page: Page) => page.getByTestId('scheduler-week-label')
const weekIs = async (page: Page, monday: string) => {
  await expect(label(page)).toHaveText(formatWeekRange(monday))
  await expect(page.getByTestId(`events-cell-${monday}`)).toBeVisible()
}

test('?week= opens that week; Next, Previous and This week keep the address in step; reload stays; Back leaves', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Account' })).toBeVisible()
  // A Wednesday: its own week.
  const wed = addDays(weekMonday(3), 2)
  await page.goto(`/scheduler?week=${wed}`)
  await weekIs(page, weekMonday(3))
  await expect(page).toHaveURL(new RegExp(`/scheduler\\?week=${wed}$`))

  await page.getByRole('button', { name: 'Next week' }).click()
  await weekIs(page, weekMonday(4))
  await expect(page).toHaveURL(new RegExp(`/scheduler\\?week=${weekMonday(4)}$`))
  await page.getByRole('button', { name: 'Previous week' }).click()
  await page.getByRole('button', { name: 'Previous week' }).click()
  await weekIs(page, weekMonday(2))
  await expect(page).toHaveURL(new RegExp(`/scheduler\\?week=${weekMonday(2)}$`))

  await page.reload()
  await weekIs(page, weekMonday(2))

  await page.getByRole('button', { name: 'This week' }).click()
  await weekIs(page, weekMonday(0))
  await expect(page).toHaveURL(new RegExp(`/scheduler\\?week=${weekMonday(0)}$`))

  // No entry per week: one Back leaves the Scheduler.
  await page.goBack()
  await expect(page).toHaveURL(/\/$/)
})

for (const [what, query] of [
  ['no week', ''],
  ['a day that does not exist', '?week=2026-02-30'],
  ['not a date', '?week=soon'],
] as const) {
  test(`${what}: this week, and the address is left as it is`, async ({ page }) => {
    await page.goto(`/scheduler${query}`)
    await weekIs(page, weekMonday(0))
    expect(new URL(page.url()).search).toBe(query)
  })
}
