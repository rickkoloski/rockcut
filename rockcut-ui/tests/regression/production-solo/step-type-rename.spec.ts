import { test, expect } from '@playwright/test'
import { authFile } from '../../config/test-env'
import { apiAs, stepTypes } from '../production/helpers'

// D46 §3.3 P13, moved here in D71 (spec §3.3, lead): it renames the built-in
// Transfer step type for a moment, and that type is shared. Template steps
// show their type's name live and a batch step copies it when planned, so P13
// never runs beside `production`, `brewery-board` or `ingredients`: project
// `production-solo`, one worker, runner stage 4 (tests/impact.ts).

test.use({ storageState: authFile('brewer1') })

test('P13: a built-in type (Transfer) has Edit but no Retire; renaming works', async ({ page }) => {
  const transfer = (await stepTypes()).find((t) => t.built_in && t.name === 'Transfer')!
  await page.goto('/brewery/production/lists')
  await expect(page.getByTestId(`step_types-name-${transfer.id}`)).toHaveText('Transfer')
  await expect(page.getByTestId(`step_types-retire-${transfer.id}`)).toHaveCount(0)
  await page.getByTestId(`step_types-edit-${transfer.id}`).click()
  await expect(page.getByTestId('step-type-built-in')).toContainText('You can rename it, but not retire it.')
  await page.getByTestId('step-type-name').fill('Rack')
  await page.getByTestId('step-type-dialog').getByRole('button', { name: 'Save' }).click()
  try {
    await expect(page.getByTestId(`step_types-name-${transfer.id}`)).toHaveText('Rack')
  } finally {
    await (await apiAs('brewer1')).patch(`/api/production/step_types/${transfer.id}`, { data: { name: 'Transfer' } })
  }
  const refused = await (await apiAs('brewer1')).delete(`/api/production/step_types/${transfer.id}`)
  expect(refused.status()).toBe(422)
})
