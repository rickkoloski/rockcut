import { test, expect, type Page } from '@playwright/test'
import { authFile } from '../../config/test-env'
import { A, openRecipe, retire, row, saved, showBrewLog, tempCopy, typeAmount, versionIdFromUrl } from './helpers'

// D68 §13 "Versions" (Stop 3), as brewer1, on [TEST-TEMP] copies made
// through the app. The two-person case is two-people.spec.ts.

test.use({ storageState: authFile('brewer1') })
test.beforeEach(() => test.slow())

const made: number[] = []
test.afterAll(async () => {
  for (const id of made.splice(0)) await retire(id)
})

const label = (page: Page) => page.getByTestId('recipe-version-label')

async function publishAs(page: Page, kind: 'minor' | 'major', number: string) {
  await page.getByTestId('recipe-publish').click()
  const bar = page.getByTestId('recipe-publish-bar')
  await expect(page.getByTestId(`recipe-publish-${kind}`)).toHaveText(`${kind === 'minor' ? 'Minor' : 'Major'} ${number}`)
  await page.getByTestId(`recipe-publish-${kind}`).click()
  await expect(bar).toHaveCount(0)
  // D67 §9.2: a named draft keeps its name ("Version 1.1 · Citra short").
  await expect(label(page)).toHaveText(new RegExp(`^Version ${number.replace('.', '\\.')}( · .+)?$`))
}

async function newDraft(page: Page, name: string, defaultName?: string) {
  await page.getByTestId('recipe-new-draft').click()
  const input = page.getByTestId('recipe-new-draft-name')
  if (defaultName) await expect(input).toHaveValue(defaultName)
  await input.fill(name)
  await page.getByTestId('recipe-new-draft-make').click()
  await expect(label(page)).toHaveText(new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} · based on `))
}

async function openVersion(page: Page, text: string | RegExp) {
  await page.getByRole('combobox', { name: /^Version/ }).click()
  await page.getByRole('option', { name: text }).click()
}

test('from 1.0, drafts "Citra short" and "Try 152 °F"; Citra short as minor is 1.1 and Try says based on 1.0, 1.1 published since; Try as major is 2.0', async ({ page }) => {
  const c = await tempCopy(page, A, 'V1 numbers')
  made.push(c.id)
  await publishAs(page, 'minor', '1.0')
  await newDraft(page, 'Citra short', 'Draft 1')
  const citra = versionIdFromUrl(page)
  await openVersion(page, 'Version 1.0')
  await expect(page.getByTestId('recipe-new-draft')).toBeVisible()
  await newDraft(page, 'Try 152 °F', 'Draft 1')
  const tryId = versionIdFromUrl(page)
  await openVersion(page, /^Citra short/)
  await expect(page).toHaveURL(new RegExp(`/versions/${citra}$`))
  await publishAs(page, 'minor', '1.1')
  await openVersion(page, /^Try 152 °F/)
  await expect(page).toHaveURL(new RegExp(`/versions/${tryId}$`))
  await expect(page.getByTestId('recipe-stale-base')).toHaveText('Based on 1.0; 1.1 has been published since')
  await publishAs(page, 'major', '2.0')
  // The list shows 2.0 in use.
  await page.getByRole('link', { name: 'Recipes' }).first().click()
  await expect(page.getByTestId(`recipes-row-${c.id}`)).toContainText('Version 2.0')
})

test('a draft copied from a draft has its lines; two drafts can’t share a name', async ({ page }) => {
  const c = await tempCopy(page, A, 'V2 copies')
  made.push(c.id)
  await typeAmount(page, 'grist', '[SEED] Sample 2-Row', '123')
  await saved(page)
  // A published version first, so New draft shows; Draft 1 stays a draft.
  await publishAs(page, 'minor', '1.0')
  await newDraft(page, 'From 1.0', 'Draft 1')
  await typeAmount(page, 'grist', '[SEED] Sample 2-Row', '222')
  await saved(page)
  // A new draft from this draft has its lines (222, not 1.0's 123).
  await newDraft(page, 'From the draft', 'Draft 1')
  // Stop 7 gap 15: a draft's base names that draft and its published base.
  await expect(label(page)).toHaveText('From the draft · based on "From 1.0" (from 1.0)')
  await expect(row(page, 'grist', '[SEED] Sample 2-Row').locator('[data-testid$="-amount-shown"]')).toHaveText('222.0')
  // The same name twice is refused with the sentence.
  await page.getByTestId('recipe-new-draft').click()
  await page.getByTestId('recipe-new-draft-name').fill('from 1.0')
  await page.getByTestId('recipe-new-draft-make').click()
  await expect(page.getByTestId('recipe-bar-error')).toHaveText('This recipe already has a version with that name')
})

test('version 1.0 opens read-only and offers Show Brew Log; a draft shows its name', { tag: '@smoke' }, async ({ page }) => {
  await openRecipe(page, A)
  await expect(label(page)).toHaveText('Version 1.0')
  await expect(page.locator('[data-testid^="grid-grist-handle-"]')).toHaveCount(0)
  await expect(page.locator('input[data-testid^="grist-"]')).toHaveCount(0)
  await expect(page.getByTestId('grid-grist-empty')).toHaveCount(0)
  await expect(page.getByTestId('recipe-publish')).toHaveCount(0)
  await expect(page.getByTestId('recipe-new-draft')).toBeVisible()
  const log = await showBrewLog(page)
  await expect(log.getByTestId('brew-log-title')).toHaveText('Version 1.0 · Turn 1')
  await log.close()
  await openVersion(page, /^Draft 1/)
  await expect(label(page)).toHaveText('Draft 1 · based on 1.0')
})

test('discard a draft: it goes; the published version is unchanged', async ({ page }) => {
  const c = await tempCopy(page, A, 'V4 discard')
  made.push(c.id)
  // The only version, never published: no Discard draft, Retire recipe instead
  // (Stop 7 gap 21; the API's refusal is RecipesApiTest "discard…").
  await expect(page.getByTestId('recipe-discard')).toHaveCount(0)
  await expect(page.getByTestId('recipe-retire')).toBeVisible()
  await page.getByTestId('recipe-publish').click()
  await page.getByTestId('recipe-publish-minor').click()
  await expect(label(page)).toHaveText('Version 1.0')
  const shown = await row(page, 'grist', '[SEED] Sample 2-Row').locator('[data-testid$="-amount-shown"]').textContent()
  await newDraft(page, 'Going', 'Draft 1')
  await typeAmount(page, 'grist', '[SEED] Sample 2-Row', '1')
  await saved(page)
  await page.getByTestId('recipe-discard').click()
  await page.getByTestId('recipe-discard-confirm').click()
  await expect(label(page)).toHaveText('Version 1.0')
  await expect(row(page, 'grist', '[SEED] Sample 2-Row').locator('[data-testid$="-amount-shown"]')).toHaveText(shown!)
  await page.getByRole('combobox', { name: /^Version/ }).click()
  await expect(page.getByRole('option', { name: /^Going/ })).toHaveCount(0)
})
