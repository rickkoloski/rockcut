import { test, expect, type Page } from '@playwright/test'
import { authFile } from '../../config/test-env'
import { B, retire, row, saved, tempCopy } from './helpers'

// D66 Stop 0: the recipe editor's carry-ins. 6507 (D68 gap 4): the bittering
// hop's Use. The API side is ExUnit (`recipes_api_test`, "D66 Stop 0 (6507)").
// A recipe that changes is a [TEST-TEMP] copy made through the app, retired after.

test.use({ storageState: authFile('brewer1') })
test.beforeEach(() => test.slow())

const made: number[] = []
test.afterAll(async () => {
  for (const id of made.splice(0)) await retire(id).catch(() => {})
})

async function copy(page: Page, label: string) {
  const c = await tempCopy(page, B, label)
  made.push(c.id)
  return c
}

const MAGNUM = '[SEED] Sample Magnum T90 Pellet'

test('6507: the bittering hop to Whirlpool is one accepted write; the mark goes, and a reload shows what was stored', async ({ page }) => {
  await copy(page, '6507 use')
  const magnum = row(page, 'hop_brew_day', MAGNUM)
  await expect(magnum.getByRole('checkbox')).toBeChecked()

  const answers: number[] = []
  page.on('response', (r) => {
    if (r.request().method() === 'PATCH' && /\/lines\/\d+$/.test(r.url())) answers.push(r.status())
  })
  await magnum.locator('select[data-testid$="-use"]').selectOption('whirlpool')
  await saved(page)
  expect(answers).toEqual([200])
  await expect(page.getByTestId('recipe-error')).toHaveCount(0)
  await expect(magnum.locator('select[data-testid$="-use"]')).toHaveValue('whirlpool')
  // The Bittering tick is only offered on a Boil or First Wort hop: gone, and so is the suggestion.
  await expect(page.getByTestId('bittering-row')).toHaveCount(0)

  await page.reload()
  const after = row(page, 'hop_brew_day', MAGNUM)
  await expect(after.locator('select[data-testid$="-use"]')).toHaveValue('whirlpool')
  await expect(page.getByTestId('bittering-row')).toHaveCount(0)
})

test('6507: a refused Use cell shows the stored Use once another save on its row goes through', async ({ page }) => {
  await copy(page, '6507 stale')
  const magnum = row(page, 'hop_brew_day', MAGNUM)
  const use = magnum.locator('select[data-testid$="-use"]')
  const lineUrl = /\/api\/recipe_versions\/\d+\/lines\/\d+$/
  // A refusal of the Use (as before the fix), then the user unticks Bittering.
  let refuse = true
  await page.route(lineUrl, (route) => {
    if (route.request().method() === 'PATCH' && refuse) {
      refuse = false
      return route.fulfill({ status: 422, contentType: 'application/json', body: JSON.stringify({ errors: { bittering: ['Only a Boil or First Wort hop can be the bittering hop'] } }) })
    }
    return route.continue()
  })
  await use.selectOption('whirlpool')
  await expect(magnum.locator('[data-testid$="-use-error"]')).toBeVisible()
  await magnum.getByRole('checkbox').click()
  await saved(page)
  // The stored Use (Boil) and no stale sentence.
  await expect(use).toHaveValue('boil')
  await expect(magnum.locator('[data-testid$="-use-error"]')).toHaveCount(0)
  await page.unroute(lineUrl)
  await page.reload()
  await expect(row(page, 'hop_brew_day', MAGNUM).locator('select[data-testid$="-use"]')).toHaveValue('boil')
})
