import { test, expect } from '@playwright/test'
import { authFile } from '../../config/test-env'
import { A, openRecipe, retire, row, saved, tempCopy, typeAmount } from './helpers'

// D68 §13 "Versions", §6.4 (Stop 3): brewer1 and brewer2 on one draft, two
// browser contexts. The second's stale save shows the sentence and the
// current draft (no silent overwrite).

test.use({ storageState: authFile('brewer1') })
const made: number[] = []
test.afterAll(async () => {
  for (const id of made.splice(0)) await retire(id)
})

test('the second, stale save is refused with the sentence; the current draft shows', async ({ page, browser }) => {
  test.slow()
  const c = await tempCopy(page, A, 'T1 two people')
  made.push(c.id)
  const other = await (await browser.newContext({ storageState: authFile('brewer2') })).newPage()
  await openRecipe(other, c.name)
  await other.getByRole('combobox', { name: /^Version/ }).click()
  await other.getByRole('option', { name: /^Draft 1/ }).click()
  await expect(other.getByTestId('recipe-version-label')).toHaveText(`Draft 1 · based on "${A}" 1.0`)

  await typeAmount(page, 'grist', '[SEED] Sample 2-Row', '111')
  await saved(page)
  await typeAmount(other, 'grist', '[SEED] Sample 2-Row', '222')
  await expect(other.getByTestId('recipe-conflict')).toHaveText('Someone else changed this draft. Here is the current one.')
  await expect(row(other, 'grist', '[SEED] Sample 2-Row').locator('[data-testid$="-amount-shown"]')).toHaveText('111.0')
  // Their next save goes, on the current draft.
  await typeAmount(other, 'grist', '[SEED] Sample 2-Row', '333')
  await saved(other)
  await page.reload()
  await expect(row(page, 'grist', '[SEED] Sample 2-Row').locator('[data-testid$="-amount-shown"]')).toHaveText('333.0')
  await other.context().close()
})
