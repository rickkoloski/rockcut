import { test, expect, type Page } from '@playwright/test'
import { authFile } from '../../config/test-env'
import { A, B, apiAs, retire, row, saved, tempCopy, typeAmount } from './helpers'

// D68 Stop 8: the DEV QA's gaps 1 and 3 (docs/current_work/stepwise_results/
// d68_dev_qa_report.md) and the local recheck 4's gaps 32 and 33
// (d68_local_qa_recheck4_report.md), one test each, "S8 …". Every screen is
// reached by tapping from Home; a recipe that changes is a [TEST-TEMP] copy
// made through the app and retired after. The API side of DEV 1 is also
// ExUnit (`recipes_api_test`, "Stop 8 (DEV gap 1)").

test.use({ storageState: authFile('brewer1') })
test.beforeEach(() => test.slow())

const made: number[] = []
test.afterAll(async () => {
  for (const id of made.splice(0)) await retire(id).catch(() => {})
})

async function copy(page: Page, from: string, label: string) {
  const c = await tempCopy(page, from, label)
  made.push(c.id)
  return c
}

/** The draft's id and lock_version, read through the API (another tab's view). */
async function draftNow(recipe: number) {
  const api = await apiAs('owner')
  const r = (await (await api.get(`/api/recipes/${recipe}`)).json()).data as { drafts: { id: number }[] }
  const id = r.drafts[0].id
  const v = (await (await api.get(`/api/recipe_versions/${id}`)).json()).data as { lock_version: number }
  return { api, id, lock: v.lock_version }
}

const GRAIN = '[SEED] Sample 2-Row'
const MAGNUM = '[SEED] Sample Magnum T90 Pellet'
const CITRA = '[SEED] Sample Citra Cryo'

test('S8 DEV 1: ticking Bittering on a second Boil hop moves the mark in one accepted write; the suggestion follows', async ({ page }) => {
  await copy(page, B, 'S8 dev1 bitter')
  const magnum = row(page, 'hop_brew_day', MAGNUM)
  const citra = row(page, 'hop_brew_day', CITRA)
  await citra.locator('select[data-testid$="-use"]').selectOption('boil')
  await saved(page)
  await expect(magnum.getByRole('checkbox')).toBeChecked()
  const magnumId = (await magnum.getAttribute('data-testid'))!.split('-').pop()
  const citraId = (await citra.getAttribute('data-testid'))!.split('-').pop()
  await expect(page.getByTestId('bittering-row')).toHaveAttribute('data-line', magnumId!)

  const answers: number[] = []
  page.on('response', (r) => {
    if (r.request().method() === 'PATCH' && /\/lines\/\d+$/.test(r.url())) answers.push(r.status())
  })
  await citra.getByRole('checkbox').click()
  await saved(page)
  expect(answers).toEqual([200])
  await expect(citra.getByRole('checkbox')).toBeChecked()
  await expect(magnum.getByRole('checkbox')).not.toBeChecked()
  await expect(page.getByTestId('recipe-error')).toHaveCount(0)
  await expect(page.getByTestId('recipe-save-retry')).toHaveCount(0)
  // The suggestion row follows the new line.
  await expect(page.getByTestId('bittering-row')).toHaveCount(1)
  await expect(page.getByTestId('bittering-row')).toHaveAttribute('data-line', citraId!)
  await page.reload()
  await expect(row(page, 'hop_brew_day', CITRA).getByRole('checkbox')).toBeChecked()
  await expect(row(page, 'hop_brew_day', MAGNUM).getByRole('checkbox')).not.toBeChecked()
})

test('S8 stuck Not saved: a refusal shows its sentence without Retry, and a later save reads Saved; a 5xx keeps Retry', async ({ page }) => {
  await copy(page, A, 'S8 not saved')
  const state = page.getByTestId('recipe-save-state')
  const lineUrl = /\/api\/recipe_versions\/\d+\/lines\/\d+$/

  // A 422 the user must change: the sentence on the cell, no Retry.
  await page.route(lineUrl, (route) =>
    route.request().method() === 'PATCH'
      ? route.fulfill({ status: 422, contentType: 'application/json', body: JSON.stringify({ errors: { amount_text: ['Use a number, such as 12 or 12.5.'] } }) })
      : route.continue(),
  )
  await typeAmount(page, 'grist', GRAIN, '29')
  const r = row(page, 'grist', GRAIN)
  await expect(r.locator('[data-testid$="-amount-error"]')).toHaveText('Use a number, such as 12 or 12.5.')
  await expect(state).toHaveText('Not saved: see why in red.')
  await expect(page.getByTestId('recipe-save-retry')).toHaveCount(0)
  await page.unroute(lineUrl)

  // A later save that goes: Saved.
  await typeAmount(page, 'grist', '[SEED] Sample Crystal 40', '2.5')
  await saved(page)

  // A 5xx: Not saved, with Retry; Retry saves it.
  let fail = true
  await page.route(lineUrl, (route) =>
    fail && route.request().method() === 'PATCH' ? route.fulfill({ status: 503, body: 'down' }) : route.continue(),
  )
  await typeAmount(page, 'grist', '[SEED] Sample Crystal 40', '2.75')
  await expect(state).toContainText('Not saved.')
  fail = false
  await page.getByTestId('recipe-save-retry').click()
  await saved(page)
  await page.unroute(lineUrl)
})

test('S8 DEV 3: a draft published (or its recipe retired) elsewhere: an edit shows the sentence and the version as it is, read only, with no Retry', async ({ page }) => {
  const c = await copy(page, A, 'S8 dev3 pub')
  // Another tab publishes it.
  const d = await draftNow(c.id)
  const pub = await d.api.post(`/api/recipe_versions/${d.id}/publish`, { data: { kind: 'minor', lock_version: d.lock } })
  expect(pub.status(), await pub.text()).toBeLessThan(300)
  const label = ((await pub.json()).data as { label: string }).label

  await typeAmount(page, 'grist', GRAIN, '29')
  await expect(page.getByTestId('recipe-conflict')).toHaveText(`Version ${label} is published. Make a new draft to change it.`)
  await expect(page.getByTestId('recipe-version-label')).toHaveText(`Version ${label}`)
  for (const id of ['recipe-publish', 'recipe-discard', 'recipe-rename', 'recipe-save-state', 'recipe-save-retry', 'recipe-error'])
    await expect(page.getByTestId(id), id).toHaveCount(0)
  await expect(page.getByTestId('recipe-new-draft')).toBeVisible()
  // Read only: the amount is shown, not a cell, and it's the stored one.
  await expect(row(page, 'grist', GRAIN).locator('[data-testid$="-amount-shown"]')).not.toHaveText('29')
  await expect(row(page, 'grist', GRAIN).getByRole('textbox')).toHaveCount(0)

  // A recipe retired elsewhere: the same, with the Retired mark.
  const c2 = await copy(page, A, 'S8 dev3 ret')
  const res = await (await apiAs('owner')).patch(`/api/recipes/${c2.id}`, { data: { status: 'retired' } })
  expect(res.status()).toBe(200)
  await typeAmount(page, 'grist', GRAIN, '29')
  await expect(page.getByTestId('recipe-conflict')).toHaveText('This recipe is retired. Put it back in use to change it.')
  await expect(page.getByTestId('recipe-retired')).toBeVisible()
  for (const id of ['recipe-publish', 'recipe-save-state', 'recipe-save-retry'])
    await expect(page.getByTestId(id), id).toHaveCount(0)
})

test('S8 gap 32: while a pick is Saving or failed, the row and the summary read as the pick; Esc on a failed one puts the stored details back', async ({ page }) => {
  await copy(page, A, 'S8 g32 row')
  const name = row(page, 'grist', GRAIN).locator('input[data-testid$="-name"]')
  const id = (await name.getAttribute('data-testid'))!
  const lineId = id.split('-')[1]
  const input = page.getByTestId(id)
  const cell = (key: string) => page.getByTestId(`grist-${lineId}-${key}`)
  const summary = page.getByTestId('section-grist-summary')
  const lineUrl = new RegExp(`/api/recipe_versions/\\d+/lines/${lineId}$`)
  const pick = async (text: string) => {
    await input.click()
    await input.press('ControlOrMeta+a')
    await input.pressSequentially(text, { delay: 20 })
    await expect(page.getByTestId(`${id}-option`).first()).toContainText(text)
    await input.press('Enter')
  }
  await expect(cell('extract')).not.toHaveText('…')

  // Saving: the stored product's details are gone; the summary names the pick.
  let release: () => void = () => {}
  await page.route(lineUrl, async (route) => {
    await new Promise<void>((r) => (release = r))
    await route.continue()
  })
  await pick('[SEED] Sample Munich')
  await expect(page.getByTestId('recipe-save-state')).toContainText('Saving')
  for (const key of ['extract', 'lovibond', 'lintner', 'lot']) await expect(cell(key), key).toHaveText('…')
  await expect(summary).toContainText('[SEED] Sample Munich')
  await expect(summary).not.toContainText(GRAIN)
  release()
  await saved(page)
  await expect(cell('extract')).not.toHaveText('…')
  await expect(cell('lovibond')).not.toHaveText('…')
  const munich = { extract: await cell('extract').textContent(), lovibond: await cell('lovibond').textContent() }
  await page.unroute(lineUrl)

  // Failed: the same until Esc puts the stored product (Munich) back.
  await page.route(lineUrl, (route) => route.abort())
  await pick('[SEED] Sample Pilsner')
  await expect(page.getByTestId('recipe-save-state')).toContainText('Not saved.')
  for (const key of ['extract', 'lovibond', 'lot']) await expect(cell(key), key).toHaveText('…')
  await expect(summary).toContainText('[SEED] Sample Pilsner')
  await input.click()
  await input.press('Escape')
  await expect(input).toHaveValue('[SEED] Sample Munich')
  await expect(cell('extract')).toHaveText(munich.extract!)
  await expect(cell('lovibond')).toHaveText(munich.lovibond!)
  await expect(summary).toContainText('[SEED] Sample Munich')
  await expect(summary).not.toContainText('[SEED] Sample Pilsner')
  await expect(page.getByTestId(`${id}-error`)).toHaveCount(0)
  await expect(page.getByTestId('recipe-save-retry')).toHaveCount(0)
  await page.unroute(lineUrl)
  await page.reload()
  await expect(page.getByTestId(id)).toHaveValue('[SEED] Sample Munich')
})

test('S8 gap 33: a fresh search in a pull-down whose pick is saving works, and Enter picks from the new list', async ({ page }) => {
  await copy(page, A, 'S8 g33 search')
  const name = row(page, 'grist', GRAIN).locator('input[data-testid$="-name"]')
  const id = (await name.getAttribute('data-testid'))!
  const input = page.getByTestId(id)
  const lineUrl = new RegExp(`/api/recipe_versions/\\d+/lines/${id.split('-')[1]}$`)
  const sent: string[] = []
  page.on('request', (r) => {
    if (r.method() === 'PATCH' && lineUrl.test(r.url())) sent.push(r.postData() ?? '')
  })
  const releases: (() => void)[] = []
  let hold = true
  await page.route(lineUrl, async (route) => {
    if (hold) await new Promise<void>((r) => releases.push(r))
    await route.continue()
  })

  await input.click()
  await input.press('ControlOrMeta+a')
  await input.pressSequentially('[SEED] Sample Munich', { delay: 20 })
  await expect(page.getByTestId(`${id}-option`).first()).toContainText('[SEED] Sample Munich')
  await input.press('Enter')
  await expect(page.getByTestId('recipe-save-state')).toContainText('Saving')

  // While it saves: a new search. The first save lands mid-search (QA's
  // slow network); every key stays and the list is the new search's.
  await input.click()
  await input.press('ControlOrMeta+a')
  await input.pressSequentially('Sample', { delay: 40 })
  const first = page.waitForResponse((r) => r.request().method() === 'PATCH' && lineUrl.test(r.url()))
  releases.splice(0).forEach((r) => r())
  await first
  await saved(page)
  await input.pressSequentially(' Pilsner', { delay: 40 })
  await expect(input).toHaveValue('Sample Pilsner')
  const options = page.getByTestId(`${id}-option`)
  await expect(options.first()).toContainText('[SEED] Sample Pilsner')
  for (const o of await options.all()) await expect(o).toContainText(/sample pilsner/i)
  await input.press('Enter')
  await expect(input).toHaveValue('[SEED] Sample Pilsner')
  hold = false
  releases.splice(0).forEach((r) => r())
  await saved(page)
  expect(sent).toHaveLength(2)
  await page.unroute(lineUrl)
  await expect(input).toHaveValue('[SEED] Sample Pilsner')
  await page.reload()
  await expect(page.getByTestId(id)).toHaveValue('[SEED] Sample Pilsner')
})
