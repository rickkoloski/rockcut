import { test, expect, type Page } from '@playwright/test'
import { authFile, personaName } from '../../config/test-env'
import { A, apiAs, noSidewaysScroll, openRecipe, openRename, recipeId, retire, row, saved, tempCopy, tempTag } from './helpers'

// D67 Stop 1, spec §15 "Recipe additions" (§9): First Wort and the bittering
// mark; the First Wort factor (breweryMgr) moves the IBU; a version keeps its
// name when published and is renamed after a batch uses it; Delete version
// (the latest frees its number, an older one leaves a gap, a used one and the
// only one are refused). As brewer1 on [TEST-TEMP] copies of [SEED] A made
// through the app, retired after. Brew turns and batches made here are removed
// after. The factor is the shared Brewery settings row: every test that
// changes it puts 1.1 back in afterEach (tests/impact.ts SHARED_STATE).

test.use({ storageState: authFile('brewer1') })
test.beforeEach(() => test.slow())

const CASCADE = '[SEED] Sample Cascade T90 Pellet'
const EQS = ['rc_2026', 'tinseth', 'modified_tinseth'] as const
type Ibus = Record<(typeof EQS)[number], number>

const made: number[] = []
const undo: (() => Promise<unknown>)[] = []
test.afterEach(async () => {
  for (const fn of undo.splice(0).reverse()) await fn()
})
test.afterAll(async () => {
  for (const id of made.splice(0)) await retire(id)
})

const label = (page: Page) => page.getByTestId('recipe-version-label')

async function copy(page: Page, tag: string) {
  const c = await tempCopy(page, A, tag)
  made.push(c.id)
  return c
}

async function recipeNow(id: number) {
  return (await (await (await apiAs('brewer1')).get(`/api/recipes/${id}`)).json()).data as {
    brand: { id: number }
    drafts: { id: number }[]
    published: { id: number; label: string }[]
  }
}

async function versionNow(id: number) {
  return (await (await (await apiAs('brewer1')).get(`/api/recipe_versions/${id}`)).json()).data as {
    lock_version: number
    boil_min: number
    calc: { lines: { id: number; ibu: Ibus | null }[] }
  }
}

const lineIbu = async (vid: number, lineId: number) => (await versionNow(vid)).calc.lines.find((l) => l.id === lineId)!.ibu!

const rowId = async (page: Page, section: string, name: string) => Number((await row(page, section, name).getAttribute('data-testid'))!.split('-').pop())

async function patchLine(vid: number, lineId: number, attrs: Record<string, unknown>) {
  const res = await (await apiAs('brewer1')).patch(`/api/recipe_versions/${vid}/lines/${lineId}`, { data: { ...attrs, lock_version: (await versionNow(vid)).lock_version } })
  expect(res.status(), await res.text()).toBe(200)
}

async function setFactor(value: string) {
  const api = await apiAs('breweryMgr')
  const now = (await (await api.get('/api/brewery_settings')).json()).data
  const res = await api.put('/api/brewery_settings', { data: { first_wort_factor: value, lock_version: now.lock_version } })
  expect(res.status(), await res.text()).toBe(200)
}

async function publishAs(page: Page, shown: string) {
  await page.getByTestId('recipe-publish').click()
  await page.getByTestId('recipe-publish-minor').click()
  await expect(page.getByTestId('recipe-publish-bar')).toHaveCount(0)
  await expect(label(page)).toHaveText(shown)
}

async function newDraft(page: Page, name: string) {
  await page.getByTestId('recipe-new-draft').click()
  await page.getByTestId('recipe-new-draft-name').fill(name)
  await page.getByTestId('recipe-new-draft-make').click()
  await expect(label(page)).toHaveText(new RegExp(`^${name} · based on `))
}

async function openVersion(page: Page, text: string | RegExp) {
  await page.getByRole('combobox', { name: /^Version/ }).click()
  await page.getByRole('option', { name: text }).click()
}

async function versionOptions(page: Page) {
  await page.getByRole('combobox', { name: /^Version/ }).click()
  const names = await page.getByRole('option').allTextContents()
  await page.keyboard.press('Escape')
  return names
}

/**
 * A brewed [TEST-TEMP] batch on `versionId`; removed after the test. D66: the
 * batch's recipe makes its turn rows (turn 1 brews the batch's version), so
 * no old brew turn is posted.
 */
async function useVersion(brandId: number, versionId: number): Promise<string> {
  const api = await apiAs('owner')
  const number = tempTag('d67')
  const b = await api.post('/api/batches', { data: { brand_id: brandId, status: 'planned' } })
  expect(b.status(), await b.text()).toBe(201)
  const batch = (await b.json()).data as { id: number }
  undo.push(async () => {
    await api.delete(`/api/batches/${batch.id}`)
  })
  const u = await api.patch(`/api/batches/${batch.id}`, {
    data: { recipe_version_id: versionId, turns: 1, status: 'fermenting', batch_number: number },
  })
  expect(u.status(), await u.text()).toBe(200)
  return number
}

async function deleteVersion(page: Page) {
  await page.getByTestId('recipe-version-menu').click()
  await page.getByTestId('recipe-delete-version').click()
  const dialog = page.getByTestId('recipe-delete-confirm')
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Delete version' }).click()
  return dialog
}

const coloradoDate = () =>
  new Intl.DateTimeFormat('en-US', { timeZone: 'America/Denver', month: 'short', day: 'numeric', year: 'numeric' }).format(new Date())

test('First Wort: its IBU is the same hop at full boil × 1.1 in every equation; it can be the bittering hop', async ({ page }) => {
  const c = await copy(page, 'D67 FW')
  const vid = (await recipeNow(c.id)).drafts[0].id
  const cascade = await rowId(page, 'hop_brew_day', CASCADE)
  // The same hop boiled the whole boil (A's 60 minutes), as the reference.
  await patchLine(vid, cascade, { minutes: (await versionNow(vid)).boil_min })
  const fullBoil = await lineIbu(vid, cascade)

  await page.reload()
  const line = row(page, 'hop_brew_day', CASCADE)
  await expect(line.locator('select[data-testid$="-use"] option').first()).toHaveText('First Wort')
  await line.locator('select[data-testid$="-use"]').selectOption('first_wort')
  await saved(page)
  const fw = await lineIbu(vid, cascade)
  for (const eq of EQS) expect(fw[eq], eq).toBeCloseTo(fullBoil[eq] * 1.1, 6)
  // The IBU cell shows it (the default equation, one place).
  await expect(page.getByTestId(`hop_brew_day-${cascade}-ibu`)).toHaveText(fw.modified_tinseth.toFixed(1))

  // Bittering: allowed on a First Wort hop; the mark moves and the suggestion follows it.
  const tick = page.getByTestId(`hop_brew_day-${cascade}-bittering`)
  await expect(tick).toBeEnabled()
  await tick.click()
  await saved(page)
  await expect(tick).toBeChecked()
  await expect(page.getByTestId('bittering-row')).toHaveAttribute('data-line', String(cascade))
  await expect(page.getByTestId('recipe-error')).toHaveCount(0)
})

test('the First Wort factor: breweryMgr sets 1.0 on Brewery settings and the IBU drops to the full-boil value', async ({ page, browser }) => {
  undo.push(() => setFactor('1.1'))
  const c = await copy(page, 'D67 factor')
  const vid = (await recipeNow(c.id)).drafts[0].id
  const cascade = await rowId(page, 'hop_brew_day', CASCADE)
  await row(page, 'hop_brew_day', CASCADE).locator('select[data-testid$="-use"]').selectOption('first_wort')
  await saved(page)
  const at11 = await lineIbu(vid, cascade)

  const mgr = await (await browser.newContext({ storageState: authFile('breweryMgr') })).newPage()
  await mgr.goto('/brewery/settings')
  await expect(mgr.getByTestId('setting-first_wort_factor')).toHaveText('1.1')
  await mgr.getByTestId('brewery-settings-edit').click()
  await mgr.getByTestId('setting-input-first_wort_factor').locator('input').fill('1.00')
  await mgr.getByTestId('brewery-settings-dialog').getByRole('button', { name: 'Save' }).click()
  await expect(mgr.getByTestId('brewery-settings-dialog')).toHaveCount(0)
  await expect(mgr.getByTestId('setting-first_wort_factor')).toHaveText('1')
  await mgr.context().close()

  await page.reload()
  const at10 = await lineIbu(vid, cascade)
  for (const eq of EQS) expect(at10[eq], eq).toBeCloseTo(at11[eq] / 1.1, 6)
  await expect(page.getByTestId(`hop_brew_day-${cascade}-ibu`)).toHaveText(at10.modified_tinseth.toFixed(1))
})

test('a published version keeps its name ("1.1 · Citra short") and is renamed after a batch uses it', async ({ page }) => {
  const c = await copy(page, 'D67 names')
  await publishAs(page, 'Version 1.0')
  await newDraft(page, 'Citra short')
  await publishAs(page, 'Version 1.1 · Citra short')
  expect(await versionOptions(page)).toContain('Version 1.1 · Citra short')

  const r = await recipeNow(c.id)
  const v11 = r.published.find((p) => p.label === '1.1')!.id
  await useVersion(r.brand.id, v11)

  await openRename(page)
  await expect(page.getByTestId('recipe-rename-name')).toHaveValue('Citra short')
  await page.getByTestId('recipe-rename-name').fill('Citra long')
  await page.getByTestId('recipe-rename-save').click()
  await expect(page.getByTestId('recipe-rename-bar')).toHaveCount(0)
  await expect(label(page)).toHaveText('Version 1.1 · Citra long')
  expect(await versionOptions(page)).toContain('Version 1.1 · Citra long')
})

test('delete the latest: gone, with a note, and the next minor publish is 1.1 again; an older one leaves a gap', async ({ page }) => {
  const c = await copy(page, 'D67 delete')
  await publishAs(page, 'Version 1.0')
  await newDraft(page, 'First try')
  await publishAs(page, 'Version 1.1 · First try')

  await deleteVersion(page)
  await expect(page.getByTestId('recipe-delete-confirm')).toHaveCount(0)
  await expect(page).toHaveURL(new RegExp(`/recipes/${c.id}$`))
  await expect(label(page)).toHaveText('Version 1.0')
  await expect(page.getByTestId('recipe-note').first()).toHaveText(`1.1 deleted by ${personaName('brewer1')}, ${coloradoDate()}`)

  await newDraft(page, 'Second try')
  await page.getByTestId('recipe-publish').click()
  await expect(page.getByTestId('recipe-publish-minor')).toHaveText('Minor 1.1')
  await page.getByTestId('recipe-publish-minor').click()
  await expect(label(page)).toHaveText('Version 1.1 · Second try')

  await newDraft(page, 'Third')
  await publishAs(page, 'Version 1.2 · Third')
  await newDraft(page, 'Fourth')
  await publishAs(page, 'Version 1.3 · Fourth')
  await openVersion(page, 'Version 1.2 · Third')
  await deleteVersion(page)
  await expect(label(page)).toHaveText('Version 1.3 · Fourth')
  const options = await versionOptions(page)
  expect(options.filter((o) => o.startsWith('Version '))).toEqual(['Version 1.3 · Fourth', 'Version 1.1 · Second try', 'Version 1.0'])
  await expect(page.getByTestId('recipe-note').first()).toHaveText(`1.2 deleted by ${personaName('brewer1')}, ${coloradoDate()}`)
})

test('delete is refused for a used version (naming the batch) and for the recipe’s only version', async ({ page }) => {
  const c = await copy(page, 'D67 refused')
  await publishAs(page, 'Version 1.0')
  await newDraft(page, 'Spare')
  await publishAs(page, 'Version 1.1 · Spare')
  const r = await recipeNow(c.id)
  const number = await useVersion(r.brand.id, r.published.find((p) => p.label === '1.0')!.id)

  await openVersion(page, 'Version 1.0')
  const dialog = await deleteVersion(page)
  await expect(page.getByTestId('recipe-delete-error')).toHaveText(`Used by #${number}: change their recipe to delete it`)
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(label(page)).toHaveText('Version 1.0')

  // A copy whose only version is its 1.0.
  await copy(page, 'D67 only')
  await publishAs(page, 'Version 1.0')
  await deleteVersion(page)
  await expect(page.getByTestId('recipe-delete-error')).toHaveText("This is the recipe's only version. Retire the recipe instead.")
  await page.keyboard.press('Escape')
  await expect(label(page)).toHaveText('Version 1.0')
})

test('360 px: the version menu’s Rename and Delete version are reachable without sideways scroll', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await openRecipe(page, A, true)
  await expect(label(page)).toHaveText('Version 1.0')
  await page.getByTestId('recipe-version-menu').click()
  for (const id of ['recipe-rename', 'recipe-delete-version']) {
    await expect(page.getByTestId(id)).toBeVisible()
    await expect(page.getByTestId(id)).toBeInViewport()
  }
  await noSidewaysScroll(page)
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('recipe-rename')).toHaveCount(0)
  expect(recipeId(page)).toBeGreaterThan(0)
})
