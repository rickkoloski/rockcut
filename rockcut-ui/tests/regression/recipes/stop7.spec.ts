import { test, expect, type Locator, type Page } from '@playwright/test'
import { authFile } from '../../config/test-env'
import { openNavItem } from '../nav'
import { cleanupIngredients, makeProduct } from '../ingredients/helpers'
import { A, B, apiAs, choose, openRecipe, openRecipes, openRename, recipeId, retire, row, saved, tempCopy, tempTag, typeAmount } from './helpers'

// D68 Stop 7: the local QA's gaps (docs/current_work/stepwise_results/
// d68_local_qa_report.md), one test per UI gap, "S7 gap n". Every screen is
// reached by tapping from Home; a recipe that changes is a [TEST-TEMP] copy
// made through the app and retired after. The API side (gaps 3, 10, 15, 17,
// 18, 19, 20) is also ExUnit `recipes_stop7_test`.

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

/** Click and answer the tab it opens (gap 1). */
async function popup(page: Page, link: Locator): Promise<Page> {
  const [tab] = await Promise.all([page.context().waitForEvent('page'), link.click()])
  await tab.waitForLoadState()
  return tab
}

const ownerApi = () => apiAs('owner')

async function draftId(recipe: number): Promise<number> {
  const r = (await (await (await ownerApi()).get(`/api/recipes/${recipe}`)).json()).data as { drafts: { id: number }[] }
  return r.drafts[0].id
}

/** A draft write through the API with the current lock_version. */
async function apiWrite(vid: number, method: 'post' | 'patch' | 'put' | 'delete', path: string, body: Record<string, unknown> = {}) {
  const api = await ownerApi()
  const v = (await (await api.get(`/api/recipe_versions/${vid}`)).json()).data as { lock_version: number }
  const res = await api[method](`/api/recipe_versions/${vid}${path}`, { data: { ...body, lock_version: v.lock_version } })
  expect(res.status(), await res.text()).toBe(method === 'delete' && path === '' ? 204 : 200)
  return method === 'delete' && path === '' ? null : ((await res.json()).data as { lines: { id: number; section: string }[] })
}

/** Count the line writes the page sends (nothing is sent for a refused cell). */
function countWrites(page: Page, pattern = /\/api\/recipe_versions\/\d+\/(lines|salts)/) {
  const sent: string[] = []
  page.on('request', (r) => {
    if (['PATCH', 'PUT', 'POST'].includes(r.method()) && pattern.test(r.url())) sent.push(r.url())
  })
  return sent
}

const amountCell = (page: Page, section: string, name: string) => row(page, section, name).locator('[data-testid$="-amount"]').first()
const GRAIN = '[SEED] Sample 2-Row'

test.describe('cells', () => {
  test('S7 gap 12: entering a cell selects its text, so typing replaces it (click and Tab)', async ({ page }) => {
    await copy(page, A, 'S7 g12 select')
    await amountCell(page, 'grist', GRAIN).click()
    await page.keyboard.type('25')
    await page.keyboard.press('Tab')
    await saved(page)
    await expect(row(page, 'grist', GRAIN).locator('[data-testid$="-amount-shown"]')).toHaveText('25.0')
    // A typed cell (minutes), by Tab from the amount before it isn't needed: click it.
    const minutes = page.locator('[data-testid^="grid-hop_brew_day-row-"]').first().locator('input[data-testid$="-minutes"]')
    await minutes.click()
    await page.keyboard.type('45')
    await page.keyboard.press('Tab')
    await saved(page)
    await expect(minutes).toHaveValue('45')
  })

  test('S7 gap 3: an empty amount turns the cell red with a sentence; nothing is sent', async ({ page }) => {
    await copy(page, A, 'S7 g3 empty')
    const sent = countWrites(page)
    await typeAmount(page, 'grist', GRAIN, '')
    const r = row(page, 'grist', GRAIN)
    await expect(r.locator('[data-testid$="-amount-error"]')).toHaveText('Enter an amount. To remove the line, use ✕.')
    await expect(r.locator('input[data-testid$="-amount"]')).toHaveAttribute('aria-invalid', 'true')
    expect(sent).toEqual([])
    await page.reload()
    await expect(r.locator('[data-testid$="-amount-shown"]')).toHaveText('380.0')
  })

  test('S7 gap 4: Minutes and Day check on the client (red, a sentence, nothing sent, the text kept); a server refusal shows on the cell', async ({ page }) => {
    await copy(page, B, 'S7 g4 minutes')
    const sent = countWrites(page)
    const hop = page.locator('[data-testid^="grid-hop_brew_day-row-"]').first()
    const minutes = hop.locator('input[data-testid$="-minutes"]')
    const minutesError = hop.locator('[data-testid$="-minutes-error"]')
    for (const [text, sentence] of [
      ['-5', 'Minutes run from 0 to 600.'],
      ['abc', 'Use a number, such as 12 or 12.5.'],
      ['7.25', 'Use at most 1 decimal.'],
    ]) {
      await minutes.fill(text)
      await minutes.press('Tab')
      await expect(minutesError).toHaveText(sentence)
      await expect(minutes).toHaveValue(text)
      await expect(minutes).toHaveAttribute('aria-invalid', 'true')
    }
    const day = page.locator('[data-testid^="grid-hop_dry-row-"]').first().locator('input[data-testid$="-day"]')
    for (const [text, sentence] of [
      ['-1', 'Day runs from 0 to 365.'],
      ['x', 'Use a number, such as 12 or 12.5.'],
      ['2.5', 'Use a whole number.'],
    ]) {
      await day.fill(text)
      await day.press('Tab')
      await expect(page.locator('[data-testid^="grid-hop_dry-row-"]').first().locator('[data-testid$="-day-error"]')).toHaveText(sentence)
      await expect(day).toHaveValue(text)
    }
    expect(sent).toEqual([])
    await expect(page.getByTestId('recipe-error')).toHaveCount(0)

    // The server's 422 on a cell: shown on it as a sentence, the text kept, no toast.
    await minutes.press('Escape')
    await page.route(/\/api\/recipe_versions\/\d+\/lines\/\d+$/, (route) =>
      route.fulfill({ status: 422, contentType: 'application/json', body: JSON.stringify({ errors: { minutes: ['must be between 0 and 600'] } }) }),
    )
    await minutes.fill('30')
    await minutes.press('Tab')
    await expect(minutesError).toHaveText('Minutes must be between 0 and 600.')
    await expect(minutes).toHaveValue('30')
    await expect(page.getByTestId('recipe-error')).toHaveCount(0)
    // Stop 8: a refusal isn't a Retry (sending it again gets the same answer).
    await expect(page.getByTestId('recipe-save-state')).toHaveText('Not saved: see why in red.')
    await expect(page.getByTestId('recipe-save-retry')).toHaveCount(0)
    await page.unroute(/\/api\/recipe_versions\/\d+\/lines\/\d+$/)
    await minutes.fill('31')
    await minutes.press('Tab')
    await saved(page)
    await expect(minutesError).toHaveCount(0)
    await expect(minutes).toHaveValue('31')
  })

  test('S7 gap 13: a failed save keeps what was typed, marked; Retry sends it', async ({ page }) => {
    await copy(page, A, 'S7 g13 kept')
    await page.route(/\/api\/recipe_versions\/\d+\/lines\/\d+$/, (route) => route.abort())
    await typeAmount(page, 'grist', GRAIN, '29')
    const r = row(page, 'grist', GRAIN)
    await expect(page.getByTestId('recipe-save-state')).toContainText('Not saved.')
    await expect(r.locator('[data-testid$="-amount-shown"]')).toHaveText('29')
    await expect(r.locator('[data-testid$="-amount-error"]')).toHaveText('Not saved yet.')
    // Entering it again shows what was typed, not the old value.
    await r.locator('[data-testid$="-amount"]').first().click()
    await expect(r.locator('input[data-testid$="-amount"]')).toHaveValue('29')
    await page.keyboard.press('Tab')
    await page.unroute(/\/api\/recipe_versions\/\d+\/lines\/\d+$/)
    await page.getByTestId('recipe-save-retry').click()
    await saved(page)
    await expect(r.locator('[data-testid$="-amount-shown"]')).toHaveText('29.0')
    await page.reload()
    await expect(r.locator('[data-testid$="-amount-shown"]')).toHaveText('29.0')
  })

  test("S7d gap 30: a pull-down pick shows at once while Saving, and after a failed save says Not saved yet. until Retry", async ({ page }) => {
    await copy(page, A, 'S7d g30 pick')
    const name = row(page, 'grist', GRAIN).locator('input[data-testid$="-name"]')
    const id = (await name.getAttribute('data-testid'))!
    const input = page.getByTestId(id)
    const lineUrl = new RegExp(`/api/recipe_versions/\\d+/lines/${id.split('-')[1]}$`)
    const pick = async (text: string) => {
      await input.click()
      await input.press('ControlOrMeta+a')
      await input.pressSequentially(text, { delay: 20 })
      await expect(page.getByTestId(`${id}-option`).first()).toContainText(text)
      await input.press('Enter')
    }

    // Slow: the pick shows while it's saving, then stays.
    let release: () => void = () => {}
    await page.route(lineUrl, async (route) => {
      await new Promise<void>((r) => (release = r))
      await route.continue()
    })
    await pick('[SEED] Sample Munich')
    await expect(page.getByTestId('recipe-save-state')).toContainText('Saving')
    await expect(input).toHaveValue('[SEED] Sample Munich')
    await expect(input).toHaveAttribute('data-pending', 'saving')
    // The accessible name follows the pending pick too.
    await expect(input).toHaveAttribute('aria-label', /, \[SEED\] Sample Munich$/)
    release()
    await saved(page)
    await expect(input).toHaveValue('[SEED] Sample Munich')
    await expect(input).not.toHaveAttribute('data-pending', /./)
    await page.unroute(lineUrl)

    // Blocked: the pick stays, marked, until Retry stores it.
    await page.route(lineUrl, (route) => route.abort())
    await pick('[SEED] Sample Pilsner')
    await expect(page.getByTestId('recipe-save-state')).toContainText('Not saved.')
    await expect(input).toHaveValue('[SEED] Sample Pilsner')
    await expect(input).toHaveAttribute('aria-label', /, \[SEED\] Sample Pilsner$/)
    await expect(page.getByTestId(`${id}-error`)).toHaveText('Not saved yet.')
    await page.unroute(lineUrl)
    await page.getByTestId('recipe-save-retry').click()
    await saved(page)
    await expect(page.getByTestId(`${id}-error`)).toHaveCount(0)
    await page.reload()
    await expect(page.getByTestId(id)).toHaveValue('[SEED] Sample Pilsner')
  })

  test('S7 gaps 19, 20: over 10,000 lb, a salt over 160 oz, and an amount stored as 0 are refused with a sentence', async ({ page }) => {
    await copy(page, A, 'S7 g19 limits')
    const sent = countWrites(page)
    const r = row(page, 'grist', GRAIN)
    for (const [text, sentence] of [
      ['999999999', 'Use at most 10,000 lb on one line.'],
      ['100000 x 100000', 'Use at most 10,000 lb on one line.'],
      ['0.00001', 'The smallest amount is 0.0001 lb.'],
    ]) {
      await typeAmount(page, 'grist', GRAIN, text)
      await expect(r.locator('[data-testid$="-amount-error"]')).toHaveText(sentence)
      await r.locator('input[data-testid$="-amount"]').press('Escape')
    }
    // The row by its id: the catalog's other salts can render ahead of it later.
    const saltRow = page.getByTestId((await page.locator('[data-testid^="salt-row-"]').first().getAttribute('data-testid'))!)
    const salt = saltRow.locator('input[data-testid$="-mash_oz"]')
    await salt.fill('200')
    await salt.press('Tab')
    await expect(saltRow.locator('[data-testid$="-mash_oz-error"]')).toHaveText('Use at most 160 oz (10 lb) of a salt in one place.')
    expect(sent).toEqual([])
    await page.reload()
    await expect(r.locator('[data-testid$="-amount-shown"]')).toHaveText('380.0')
  })

  test('S7 gap 5: Tab skips the read-only Lot text', async ({ page }) => {
    await copy(page, A, 'S7 g5 tab')
    const lot = page.locator('[data-testid^="grist-"][data-testid$="-lot"]').first()
    await expect(lot).not.toHaveAttribute('tabindex', '0')
    await amountCell(page, 'grist', GRAIN).click()
    await page.keyboard.press('Tab')
    const focused = await page.evaluate(() => document.activeElement?.getAttribute('data-testid') ?? '')
    expect(focused).not.toMatch(/-lot$/)
  })

  test('S7 gap 6: the pull-down lists only what matches what was typed; Esc on the empty line clears it', async ({ page }) => {
    await copy(page, A, 'S7 g6 filter')
    // Stop 7b: typed a key at a time, as people do. A name several makers
    // share (2-Row, Pilsner; Lemon, Lime) is listed after the first letters
    // and has to go when the next ones don't match.
    const shows = async (section: string, typed: string) => {
      const input = page.getByTestId(`${section}-new-name`)
      await input.click()
      await input.pressSequentially(typed, { delay: 40 })
      const options = page.getByTestId(`${section}-new-name-option`)
      await expect(options.first()).toBeVisible()
      await expect
        .poll(async () => (await options.allTextContents()).filter((t) => !t.toLowerCase().includes(typed.toLowerCase())), { message: `${section}: ${typed}` })
        .toEqual([])
      await input.press('Escape')
      await input.press('Escape')
      await expect(input).toHaveValue('')
    }
    await shows('grist', 'Crystal')
    await shows('grist', 'Munich')
    await shows('sugar', 'Dextrose')

    const input = page.getByTestId('grist-new-name')
    await input.click()
    await input.fill('Munich')
    await input.press('Escape')
    await expect(input).toHaveValue('')
    await page.keyboard.type('Vienna')
    await expect(input).toHaveValue('Vienna')
    await input.press('Escape')
  })

  test("S7c gap 26: Esc on a line's pull-down puts its name back, selected, and sends nothing; the next key starts fresh", async ({ page }) => {
    await copy(page, A, 'S7c g26 esc')
    const sent = countWrites(page)
    for (const section of ['grist', 'hop_brew_day']) {
      const input = page.locator(`input[data-testid^="${section}-"][data-testid$="-name"]:not([data-testid="${section}-new-name"])`).first()
      const name = await input.inputValue()
      expect(name.length, section).toBeGreaterThan(0)
      await input.click()
      await input.press('ControlOrMeta+a')
      await input.pressSequentially(section === 'grist' ? 'Crystal' : 'Mos', { delay: 30 })
      await expect(page.getByTestId(`${(await input.getAttribute('data-testid'))!}-option`).first()).toBeVisible()
      await input.press('Escape')
      await expect(input, section).toHaveValue(name)
      await expect(input).toBeFocused()
      // Selected: the next key replaces it.
      await expect.poll(() => input.evaluate((el: HTMLInputElement) => [el.selectionStart, el.selectionEnd])).toEqual([0, name.length])
      await input.press('Escape')
      await expect(input).toHaveValue(name)
      await page.keyboard.type('z')
      await expect(input).toHaveValue('z')
      await input.press('Escape')
      await expect(input).toHaveValue(name)
      await input.press('Tab')
      await expect(input).toHaveValue(name)
    }
    expect(sent).toEqual([])
  })

  test('D74 Stop 6e: text typed into a line before the catalog arrives stays, and the pull-down shows its matches; Esc puts the name back', async ({ page }) => {
    await copy(page, A, 'S6e typed early')
    const sent = countWrites(page)
    // Hold the catalog back for the reload, until the typing is done.
    const PRODUCTS = /\/api\/ingredient_products(\?|$)/
    let release: () => void = () => undefined
    const held = new Promise<void>((r) => (release = r))
    let first = true
    await page.route(PRODUCTS, async (route) => {
      if (!first) return route.continue()
      first = false
      await held
      await route.continue()
    })
    const asked = page.waitForRequest(PRODUCTS)
    await page.reload()
    await asked
    const input = page.locator('input[data-testid^="grist-"][data-testid$="-name"]:not([data-testid="grist-new-name"])').first()
    const name = await input.inputValue()
    expect(name.length).toBeGreaterThan(0)
    await input.click()
    await input.press('ControlOrMeta+a')
    await input.pressSequentially('Crystal', { delay: 30 })
    await expect(input).toHaveValue('Crystal')
    const options = page.getByTestId(`${(await input.getAttribute('data-testid'))!}-option`)
    await expect(options).toHaveCount(0)

    const answered = page.waitForResponse(PRODUCTS)
    release()
    expect((await answered).ok()).toBe(true)
    // The catalog is in (its matches show), and the box still reads what was typed.
    await expect(options.first()).toBeVisible()
    await expect(options.first()).toContainText(/crystal/i)
    await expect(input).toHaveValue('Crystal')
    await expect(input).toBeFocused()

    await input.press('Escape')
    await expect(input).toHaveValue(name)
    await input.press('Escape')
    await input.press('Tab')
    await expect(input).toHaveValue(name)
    expect(sent).toEqual([])
    await page.unrouteAll({ behavior: 'ignoreErrors' })
  })
})

test.describe('numbers', () => {
  test('S7 gap 7: Scale ingredients scales the salts too (3 decimals) and says Saved; a failed Scale says Not saved until Retry', async ({ page }) => {
    const c = await copy(page, A, 'S7 g7 scale')
    const vid = await draftId(c.id)
    const salts = async () => ((await (await (await ownerApi()).get(`/api/recipe_versions/${vid}`)).json()).data as { salts: { mash_oz: string }[] }).salts.map((s) => Number(s.mash_oz))
    const before = await salts()
    expect(before.length).toBeGreaterThan(0)

    const yieldCell = page.getByTestId('value-target_yield_bbl-input')
    await yieldCell.fill('3.5')
    await yieldCell.press('Enter')
    await expect(page.getByTestId('recipe-scale')).toBeVisible()
    const ratio = Number(/×([\d.]+)/.exec((await page.getByTestId('recipe-scale').textContent())!)![1])
    await page.getByTestId('recipe-scale').click()
    await saved(page)
    await expect(page.getByTestId('recipe-error')).toHaveCount(0)
    const after = await salts()
    after.forEach((oz, i) => {
      expect(oz).toBeCloseTo(before[i] * ratio, 2)
      expect(String(oz).split('.')[1]?.length ?? 0).toBeLessThanOrEqual(3)
    })

    // Back to 7, with the Scale write failing once (D66 Stop 5, 6712.2: lines and
    // salts are one write now; Stop 8: a 5xx, which a Retry can fix; a 422
    // isn't retried): Not saved, with Retry; Retry saves it.
    let refuse = true
    await page.route(/\/api\/recipe_versions\/\d+\/scale$/, (route) => (refuse ? route.fulfill({ status: 503, body: 'down' }) : route.continue()))
    await yieldCell.fill('7')
    await yieldCell.press('Enter')
    await page.getByTestId('recipe-scale').click()
    await expect(page.getByTestId('recipe-save-state')).toContainText('Not saved.')
    await expect(page.getByTestId('recipe-save-state')).not.toContainText('Saved')
    refuse = false
    await page.getByTestId('recipe-save-retry').click()
    await saved(page)
  })

  test('S7 gap 8: no fermenter sugar or fruit, no effective OG in the summary', async ({ page }) => {
    await openRecipe(page, A)
    await expect(page.getByTestId('summary-tile-og')).toBeVisible()
    await expect(page.getByTestId('summary-tile-eog')).toHaveCount(0)
  })
})

test.describe('versions', () => {
  const label = (page: Page) => page.getByTestId('recipe-version-label')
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
  /** A copy starts as one unpublished Draft 1: publish it as its own 1.0. */
  async function publishFirst(page: Page) {
    await page.getByTestId('recipe-publish').click()
    await page.getByTestId('recipe-publish-minor').click()
    await expect(label(page)).toHaveText('Version 1.0')
  }

  test('S7 gap 9: a draft is renamed in place; a duplicate is refused with the sentence; a published version offers Rename (D67)', async ({ page }) => {
    await copy(page, A, 'S7 g9 rename')
    await openRename(page)
    await page.getByTestId('recipe-rename-name').fill('S7 renamed')
    await page.getByTestId('recipe-rename-save').click()
    await expect(page.getByTestId('recipe-rename-bar')).toHaveCount(0)
    await expect(label(page)).toHaveText(`S7 renamed · based on "${A}" 1.0`)
    await page.getByRole('combobox', { name: /^Version/ }).click()
    await expect(page.getByRole('option', { name: /^S7 renamed/ })).toBeVisible()
    await page.keyboard.press('Escape')

    await newDraft(page, 'S7 other')
    await openRename(page)
    await page.getByTestId('recipe-rename-name').fill('s7 RENAMED')
    await page.getByTestId('recipe-rename-save').click()
    await expect(page.getByTestId('recipe-bar-error')).toHaveText('This recipe already has a version with that name')
    await expect(page.getByTestId('recipe-save-state')).not.toContainText('Not saved')
    await page.getByTestId('recipe-bar-cancel').click()

    // D67 §9.2: a published version (A's 1.0) can be renamed too, from the version menu.
    await openRecipe(page, A)
    await expect(label(page)).toHaveText('Version 1.0')
    await page.getByTestId('recipe-version-menu').click()
    await expect(page.getByTestId('recipe-rename')).toBeVisible()
    await page.keyboard.press('Escape')
  })

  test('S7b gap 22: the Rename bar opens with the name selected; Enter saves; Esc cancels', async ({ page }) => {
    await copy(page, A, 'S7b g22 rename')
    const before = (await label(page).textContent())!
    await openRename(page)
    const name = page.getByTestId('recipe-rename-name')
    await expect(name).toBeFocused()
    const selected = await name.evaluate((el: HTMLInputElement) => [el.selectionStart, el.selectionEnd, el.value.length])
    expect(selected[0]).toBe(0)
    expect(selected[1]).toBe(selected[2])
    expect(selected[2]).toBeGreaterThan(0)
    // Typing replaces the selected name; Enter saves.
    await page.keyboard.type('S7b keyed')
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('recipe-rename-bar')).toHaveCount(0)
    await expect(label(page)).toHaveText(`S7b keyed · based on "${A}" 1.0`)
    expect(before).not.toBe(`S7b keyed · based on "${A}" 1.0`)

    // Esc cancels: nothing is sent and the name stays.
    const sent = countWrites(page, /\/api\/recipe_versions\/\d+$/)
    await openRename(page)
    await expect(name).toBeFocused()
    await page.keyboard.type('S7b not kept')
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('recipe-rename-bar')).toHaveCount(0)
    await expect(label(page)).toHaveText(`S7b keyed · based on "${A}" 1.0`)
    expect(sent).toEqual([])
  })

  test('S7c gap 28: a copy names the recipe its base came from; once it publishes its own 1.0, the note tells them apart', async ({ page }) => {
    await copy(page, A, 'S7c g28 copy')
    await expect(label(page)).toHaveText(`Draft 1 · based on "${A}" 1.0`)
    await expect(page.getByTestId('recipe-stale-base')).toHaveCount(0)
    let log = await popup(page, page.getByTestId('recipe-show-brew-log'))
    await expect(log.getByTestId('brew-log-title')).toHaveText(`Draft 1 · based on "${A}" 1.0 · Turn 1`)
    await log.close()

    // A second draft from Draft 1, published: this recipe's own 1.0.
    await newDraft(page, 'S7c second')
    await expect(label(page)).toHaveText(`S7c second · based on "Draft 1" (from "${A}" 1.0)`)
    await page.getByTestId('recipe-publish').click()
    await page.getByTestId('recipe-publish-minor').click()
    // D67 §9.2: the published version keeps the draft's name.
    await expect(label(page)).toHaveText('Version 1.0 · S7c second')

    await openVersion(page, /^Draft 1/)
    await expect(label(page)).toHaveText(`Draft 1 · based on "${A}" 1.0`)
    await expect(page.getByTestId('recipe-stale-base')).toHaveText(`Copied from ${A} 1.0; this recipe's 1.0 has been published since`)
    await page.getByRole('combobox', { name: /^Version/ }).click()
    await expect(page.getByRole('option', { name: `Draft 1 · based on "${A}" 1.0` })).toBeVisible()
    await page.keyboard.press('Escape')
    log = await popup(page, page.getByTestId('recipe-show-brew-log'))
    await expect(log.getByTestId('brew-log-title')).toHaveText(`Draft 1 · based on "${A}" 1.0 · Turn 1`)
  })

  test('S7 gaps 10, 15: a draft copied from a draft says so; discarding the first moves the copy onto its base', async ({ page }) => {
    await copy(page, A, 'S7 g10 discard')
    await publishFirst(page)
    await newDraft(page, 'S7 parent')
    await newDraft(page, 'S7 child')
    await expect(label(page)).toHaveText('S7 child · based on "S7 parent" (from 1.0)')
    // Gap 15 in the Brew Log too.
    const log = await popup(page, page.getByTestId('recipe-show-brew-log'))
    await expect(log.getByTestId('brew-log-title')).toHaveText('S7 child · based on "S7 parent" (from 1.0) · Turn 1')
    await log.close()

    await openVersion(page, /^S7 parent/)
    await page.getByTestId('recipe-discard').click()
    await page.getByTestId('recipe-discard-confirm').click()
    await expect(label(page)).toHaveText('Version 1.0')
    await openVersion(page, /^S7 child/)
    await expect(label(page)).toHaveText('S7 child · based on 1.0')
  })

  test('S7 gap 11: a draft discarded by someone else says so, links back to the recipe, and stops editing', async ({ page }) => {
    const c = await copy(page, A, 'S7 g11 gone')
    await publishFirst(page)
    await newDraft(page, 'S7 g11 draft')
    const vid = await draftId(c.id)
    await apiWrite(vid, 'delete', '')
    await typeAmount(page, 'grist', GRAIN, '381')
    await expect(page.getByTestId('recipe-gone')).toContainText('This draft was discarded by someone else.')
    await expect(page.getByTestId('recipe-save-state')).toHaveCount(0)
    await expect(page.locator('input[data-testid$="-amount"], [role="textbox"][data-testid$="-amount"]')).toHaveCount(0)
    await expect(page.getByTestId('recipe-publish')).toHaveCount(0)
    await page.getByTestId('recipe-gone-back').click()
    await expect(page).toHaveURL(new RegExp(`/recipes/${c.id}$`))
    await expect(label(page)).toHaveText('Version 1.0')
  })
})

test.describe('retire', () => {
  async function openBrand(page: Page, name: string) {
    await openNavItem(page, 'Brewery', 'Brands', { from: '/' })
    await page.getByText(name, { exact: true }).first().click()
    await expect(page).toHaveURL(/\/brands\/\d+$/)
  }

  test('S7 gap 16: Retire recipe asks first; the recipe leaves the list and the brand page until Show retired; Put back in use undoes it', async ({ page }) => {
    const c = await copy(page, A, 'S7 g16 retire')
    await page.getByTestId('recipe-retire').click()
    await expect(page.getByTestId('recipe-retire-bar')).toContainText(`Retire ${c.name}?`)
    await page.getByTestId('recipe-retire-confirm').click()
    await expect(page.getByTestId('recipe-retired')).toHaveText('Retired')

    await openRecipes(page)
    await expect(page.getByTestId(`recipes-row-${c.id}`)).toHaveCount(0)
    await page.getByTestId('recipes-show-retired').check()
    await expect(page.getByTestId(`recipes-row-${c.id}`)).toContainText('Retired')

    await openBrand(page, A)
    // The list has loaded ([SEED] A is on this brand) before the copy's absence counts.
    const a = (((await (await (await ownerApi()).get('/api/recipes')).json()).data as { id: number; name: string }[]).find((r) => r.name === A))!
    await expect(page.getByTestId(`brand-recipe-${a.id}`)).toBeVisible()
    await expect(page.getByTestId(`brand-recipe-${c.id}`)).toHaveCount(0)
    await page.getByTestId('brand-recipes-show-retired').check()
    await expect(page.getByTestId(`brand-recipe-${c.id}`)).toBeVisible()
    await page.getByTestId(`brand-recipe-${c.id}`).click()

    await page.getByTestId('recipe-unretire').click()
    await expect(page.getByTestId('recipe-retired')).toHaveCount(0)
    await openRecipes(page)
    await expect(page.getByTestId(`recipes-row-${c.id}`)).toBeVisible()
  })

  test('S7 gap 17: a retired recipe opens read only with a Retired mark; no edit, New draft, or Publish; its Brew Log prints; the API refuses', async ({ page }) => {
    const c = await copy(page, A, 'S7 g17 read only')
    const vid = await draftId(c.id)
    await page.getByTestId('recipe-retire').click()
    await page.getByTestId('recipe-retire-confirm').click()
    await expect(page.getByTestId('recipe-retired')).toBeVisible()
    await page.reload()
    await expect(page.getByTestId('recipe-retired')).toHaveText('Retired')
    await expect(page.locator('main input[data-testid$="-amount"], main [role="textbox"]')).toHaveCount(0)
    for (const id of ['recipe-new-draft', 'recipe-publish', 'recipe-rename', 'recipe-discard', 'recipe-retire', 'recipe-save-state']) await expect(page.getByTestId(id), id).toHaveCount(0)
    const log = await popup(page, page.getByTestId('recipe-show-brew-log'))
    await expect(log.getByTestId('brew-log-recipe')).toHaveText(c.name)
    await log.close()
    const api = await ownerApi()
    const v = (await (await api.get(`/api/recipe_versions/${vid}`)).json()).data as { lock_version: number }
    const res = await api.patch(`/api/recipe_versions/${vid}`, { data: { notes: 'x', lock_version: v.lock_version } })
    expect(res.status()).toBe(422)
    expect(JSON.stringify(await res.json())).toContain('This recipe is retired. Put it back in use to change it.')
  })

  test('S7 gap 21: a never-published recipe offers Retire recipe, not Discard draft', async ({ page }) => {
    const brand = tempTag('S7 g21 brand')
    const res = await (await apiAs('brewer1')).post('/api/brands', { data: { name: brand } })
    expect(res.status(), await res.text()).toBe(201)
    await openRecipes(page)
    await page.getByTestId('recipes-new').click()
    await choose(page, page.getByTestId('recipes-new-bar'), 'Brand', brand)
    await page.getByTestId('new-recipe-make').click()
    await expect(page.getByTestId('recipe-version-label')).toHaveText('Draft 1')
    made.push(recipeId(page))
    await expect(page.getByTestId('recipe-discard')).toHaveCount(0)
    await page.getByTestId('recipe-retire').click()
    await page.getByTestId('recipe-retire-confirm').click()
    await expect(page.getByTestId('recipe-retired')).toHaveText('Retired')
  })
})

test.describe('inactive', () => {
  test.afterAll(async () => {
    await cleanupIngredients()
  })

  test('S7 gap 18: a line whose product went inactive is marked inactive; its amount still saves and the line can be removed', async ({ page }) => {
    const product = await makeProduct('S7 g18 malt')
    const c = await copy(page, A, 'S7 g18 inactive')
    const vid = await draftId(c.id)
    const v = await apiWrite(vid, 'post', '/lines', { section: 'grist', product_id: product.id, amount_text: '10' })
    const lineId = v!.lines.filter((l) => l.section === 'grist').map((l) => l.id).sort((a, b) => b - a)[0]
    const off = await (await apiAs('owner')).patch(`/api/ingredient_products/${product.id}`, { data: { active: false, lock_version: (product as { lock_version?: number }).lock_version } })
    expect(off.status(), await off.text()).toBe(200)
    try {
      await page.reload()
      await expect(page.getByTestId(`grist-${lineId}-inactive`)).toHaveText('inactive')
      await page.getByTestId(`grist-${lineId}-amount`).click()
      await page.getByTestId(`grist-${lineId}-amount`).fill('12')
      await page.getByTestId(`grist-${lineId}-amount`).press('Tab')
      await saved(page)
      await expect(page.getByTestId(`grist-${lineId}-amount-shown`)).toHaveText('12.0')
      await expect(page.getByTestId('recipe-error')).toHaveCount(0)
      await page.getByTestId(`grid-grist-remove-${lineId}`).click()
      await saved(page)
      await expect(page.getByTestId(`grid-grist-row-${lineId}`)).toHaveCount(0)
    } finally {
      // The line must go before the product can (cleanupIngredients).
      const lines = ((await (await (await ownerApi()).get(`/api/recipe_versions/${vid}`)).json()).data as { lines: { id: number }[] }).lines
      if (lines.some((l) => l.id === lineId)) await apiWrite(vid, 'delete', `/lines/${lineId}`)
    }
  })
  test('S7b gap 24: Undo brings back a removed line whose product is inactive, mark included; the page says Saved', async ({ page }) => {
    const product = await makeProduct('S7b g24 malt')
    const c = await copy(page, A, 'S7b g24 undo')
    const vid = await draftId(c.id)
    const v = await apiWrite(vid, 'post', '/lines', { section: 'grist', product_id: product.id, amount_text: '10' })
    const grist = () => v!.lines.filter((l) => l.section === 'grist').map((l) => l.id)
    const lineId = grist().sort((a, b) => b - a)[0]
    const off = await (await apiAs('owner')).patch(`/api/ingredient_products/${product.id}`, { data: { active: false, lock_version: (product as { lock_version?: number }).lock_version } })
    expect(off.status(), await off.text()).toBe(200)
    let backId: number | undefined
    try {
      await page.reload()
      await expect(page.getByTestId(`grist-${lineId}-inactive`)).toHaveText('inactive')
      await page.getByTestId(`grid-grist-remove-${lineId}`).click()
      await saved(page)
      await page.getByTestId('recipe-undo').click()
      await saved(page)
      await expect(page.getByTestId('recipe-error')).toHaveCount(0)
      await expect(page.getByTestId('recipe-save-state')).not.toContainText('Not saved')
      const after = ((await (await (await ownerApi()).get(`/api/recipe_versions/${vid}`)).json()).data as { lines: { id: number; section: string; inactive: boolean; amount: string }[] }).lines.filter((l) => l.section === 'grist')
      // In its place (last), as it was.
      const back = after[after.length - 1]
      backId = back.id
      expect(back.id).not.toBe(lineId)
      expect(back.inactive).toBe(true)
      expect(Number(back.amount)).toBe(10)
      await expect(page.getByTestId(`grist-${back.id}-inactive`)).toHaveText('inactive')
    } finally {
      const lines = ((await (await (await ownerApi()).get(`/api/recipe_versions/${vid}`)).json()).data as { lines: { id: number }[] }).lines
      for (const id of [lineId, backId]) if (id && lines.some((l) => l.id === id)) await apiWrite(vid, 'delete', `/lines/${id}`)
    }
  })
  test('S7d gap 31: two removals share one Undo bar and come back in their places; an inactive line too; each stays undoable for its own 10 s', async ({ page }) => {
    test.setTimeout(180_000)
    const product = await makeProduct('S7d g31 malt')
    const c = await copy(page, A, 'S7d g31 undo')
    const vid = await draftId(c.id)
    const v = await apiWrite(vid, 'post', '/lines', { section: 'grist', product_id: product.id, amount_text: '10' })
    const inactiveId = v!.lines.filter((l) => l.section === 'grist').map((l) => l.id).sort((a, b) => b - a)[0]
    const off = await (await apiAs('owner')).patch(`/api/ingredient_products/${product.id}`, { data: { active: false, lock_version: (product as { lock_version?: number }).lock_version } })
    expect(off.status(), await off.text()).toBe(200)
    const names = () => page.locator('input[data-testid^="grist-"][data-testid$="-name"]:not([data-testid="grist-new-name"])').evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value))
    const ids = async () => (await page.locator('[data-testid^="grid-grist-row-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')!))).map((t) => Number(t.split('-').pop()))
    const removeAt = async (i: number) => {
      await page.getByTestId(`grid-grist-remove-${(await ids())[i]}`).click()
      await saved(page)
    }
    try {
      await page.clock.install() // D70: each removal's 10 s Undo, without waiting for it
      await page.reload()
      await expect(page.getByTestId(`grist-${inactiveId}-inactive`)).toHaveText('inactive')
      const before = await names()
      expect(before.length).toBeGreaterThanOrEqual(3)

      // Two active lines (the first and, after it, the new first).
      await removeAt(0)
      await removeAt(0)
      await expect(page.getByTestId('recipe-undo-bar')).toContainText('Removed 2 lines')
      await page.getByTestId('recipe-undo').click()
      await saved(page)
      await expect(page.getByTestId('recipe-error')).toHaveCount(0)
      await expect.poll(names).toEqual(before)

      // An active line and the inactive one (last).
      await removeAt(0)
      await removeAt(before.length - 2)
      await expect(page.getByTestId('recipe-undo-bar')).toContainText('Removed 2 lines')
      await page.getByTestId('recipe-undo').click()
      await saved(page)
      await expect(page.getByTestId('recipe-error')).toHaveCount(0)
      await expect.poll(names).toEqual(before)
      await expect(page.locator('[data-testid^="grist-"][data-testid$="-inactive"]')).toHaveCount(1)

      // Each removal's own 10 s: the first goes off the bar, the second stays.
      await removeAt(0)
      await page.clock.fastForward(6_000)
      const second = (await names())[0]
      await removeAt(0)
      await page.clock.fastForward(5_000)
      await expect(page.getByTestId('recipe-undo-bar')).toHaveText(new RegExp(`Removed ${second.replace(/[[\]]/g, '\\$&')}`))
      await page.getByTestId('recipe-undo').click()
      await saved(page)
      await expect.poll(names).toEqual(before.slice(1))
    } finally {
      const lines = ((await (await (await ownerApi()).get(`/api/recipe_versions/${vid}`)).json()).data as { lines: { id: number; product?: { id: number } | null }[] }).lines
      for (const l of lines) if (l.product?.id === product.id) await apiWrite(vid, 'delete', `/lines/${l.id}`)
    }
  })
})

test.describe('Brew Log', () => {
  test('S7 gap 1: Show Brew Log and the list’s Brew Log open in their own tab; the editor stays', async ({ page }) => {
    await openRecipe(page, A)
    const show = page.getByTestId('recipe-show-brew-log')
    await expect(show).toHaveAttribute('target', '_blank')
    await expect(show).toHaveAttribute('rel', /noopener/)
    const log = await popup(page, show)
    await expect(log.getByTestId('brew-log-title')).toHaveText('Version 1.0 · Turn 1')
    await expect(page).toHaveURL(/\/recipes\/\d+$/)
    await log.close()

    await openRecipes(page)
    const id = Number((await page.getByRole('link', { name: A, exact: true }).getAttribute('href'))!.split('/').pop())
    const log2 = await popup(page, page.getByTestId(`recipes-brew-log-${id}`))
    await expect(log2.getByTestId('brew-log-recipe')).toHaveText(A)
    await expect(page).toHaveURL(/\/recipes$/)
  })

  test('S7 gap 14, S7b gap 23: 37 lines print on 1 page; 40 lines / 8 steps and 42 lines / 11 steps on exactly 2, both columns, on every turn; Set temp and the Notes box whole', async ({ page }, info) => {
    test.setTimeout(600_000)
    const c = await copy(page, B, 'S7b g23 long')
    const vid = await draftId(c.id)
    const api = await ownerApi()
    const cats = (await (await api.get('/api/ingredient_categories')).json()).data as { id: number; key: string | null; name: string; parent_id: number | null }[]
    const consumables = cats.find((x) => x.key === 'consumables')!.id
    const cat = (key: string) => cats.find((x) => x.key === key)!.id
    const child = (name: string) => cats.find((x) => x.parent_id === consumables && x.name.toLowerCase() === name)!.id
    type P = { id: number; active: boolean; ingredient_id: number; form: string | null }
    const products = async (category: number) => ((await (await api.get('/api/ingredient_products', { params: { category_id: category } })).json()).data as P[]).filter((p) => p.active)
    const pick = <T,>(list: T[], i: number) => list[i % list.length]
    const grains = await products(cat('grains'))
    const sugars = [...(await products(cat('sugars'))), ...(await products(cat('fruits')))]
    const hops = (await products(cat('hops'))).filter((p) => p.form)
    const aids = await products(child('process aids'))
    const spices = await products(cat('spices'))
    const version = async () => (await (await api.get(`/api/recipe_versions/${vid}`)).json()).data as { lines: unknown[]; steps: unknown[] }

    // One line of each kind in turn, as a recipe grows.
    let n = 0
    const addLine = () => {
      const i = n++
      const h = pick(hops, i)
      return apiWrite(
        vid,
        'post',
        '/lines',
        [
          { section: 'grist', product_id: pick(grains, i).id, amount_text: String(20 + (i % 9)) },
          { section: 'hop_brew_day', ingredient_id: h.ingredient_id, form: h.form, use: 'boil', amount_text: '1', minutes: 60 - (i % 12) * 5 },
          { section: 'sugar', product_id: pick(sugars, i).id, use: i % 2 ? 'fermenter' : 'kettle', amount_text: '5', ...(i % 2 ? { day: 3 } : { minutes: 10 }) },
          { section: 'hop_dry', ingredient_id: h.ingredient_id, form: h.form, amount_text: '2', day: 3 + (i % 5) },
          { section: 'process_aid', product_id: pick(aids, i).id, use: 'kettle', amount_text: '1', minutes: 15 },
          { section: 'spice', product_id: pick(spices, i).id, use: 'kettle', amount_text: '1', minutes: 5 },
        ][i % 6],
      )
    }
    const grow = async (lines: number, steps: number) => {
      let v = await version()
      while (v.lines.length < lines) {
        await addLine()
        v = await version()
      }
      while (v.steps.length < steps) {
        await apiWrite(vid, 'post', '/steps', { type: 'infusion_rest', temp_f: 150 + v.steps.length, minutes: 15 })
        v = await version()
      }
      expect([v.lines.length, v.steps.length >= steps]).toEqual([lines, true])
    }

    await page.reload()
    const log = await popup(page, page.getByTestId('recipe-show-brew-log'))
    const logUrl = log.url().split('?')[0]
    const sheets = log.locator('.brewlog-sheet')

    const check = async (shape: string, pages: number) => {
      for (const turn of [1, 2, 3]) {
        await log.emulateMedia({ media: 'screen' })
        await log.goto(`${logUrl}?turn=${turn}`)
        await expect(log.getByTestId('brew-log-title')).toContainText(`Turn ${turn}`)
        const first = log.getByTestId('brew-log-sheet')
        await expect(first).toHaveAttribute('data-pages', String(pages))
        await expect(sheets).toHaveCount(pages)
        if (pages === 1) await expect(first).toHaveAttribute('data-fits', 'true')
        else {
          await expect(first).toHaveAttribute('data-fits', 'false')
          await expect(first).toHaveAttribute('data-row-height', '14')
          await expect(log.getByTestId('brew-log-overflow')).toContainText(`prints on ${pages} pages. Nothing is cut off.`)
        }
        // Both columns on every page: the recipe left, the kettle fill and steps right.
        for (let p = 0; p < pages; p++) {
          const [l, r] = await sheets.nth(p).evaluate((el) => Array.from(el.querySelectorAll(':scope > .col')).map((col) => col.getBoundingClientRect().left))
          expect(r, `${shape} turn ${turn} page ${p + 1}`).toBeGreaterThan(l + 300)
        }
        // Every row, and the Notes box, inside one page (nothing clipped or split).
        const outside = await log.evaluate(() =>
          Array.from(document.querySelectorAll('.brewlog-sheet')).flatMap((sheet) => {
            const s = sheet.getBoundingClientRect()
            return Array.from(sheet.querySelectorAll('tr, [data-fit-notes]'))
              .filter((e) => {
                const b = e.getBoundingClientRect()
                return b.top < s.top - 0.5 || b.bottom > s.bottom + 0.5
              })
              .map((e) => e.textContent)
          }),
        )
        expect(outside, `${shape} turn ${turn}`).toEqual([])
        const labels = await log.locator('[data-testid="brew-log-steps"] tr td:first-child').allTextContents()
        expect(labels.at(-1), `${shape} turn ${turn}`).toBe('Set temp')
        await expect(log.getByTestId('brew-log-notes')).toHaveCount(1)
        expect((await log.getByTestId('brew-log-notes').boundingBox())!.height).toBeGreaterThanOrEqual(40)

        await log.emulateMedia({ media: 'print' })
        const pdf = await log.pdf({ format: 'Letter' })
        const pdfPages = (pdf.toString('latin1').match(/\/Type\s*\/Page(?![a-zA-Z])/g) ?? []).length
        expect(pdfPages, `${shape} turn ${turn}`).toBe(pages)
        if (turn === 1) await info.attach(`${shape} brew log`, { body: pdf, contentType: 'application/pdf' })
      }
    }

    await grow(37, 8)
    await check('37 lines', 1)
    await grow(40, 8)
    await apiWrite(vid, 'patch', '', { notes: 'S7b gap 23: the Notes box prints whole.' })
    await check('40 lines, 8 steps', 2)
    await grow(42, 11)
    // Every water salt, in all three places: the library's own, not another spec's [TEST-TEMP] one (D69 Stop 8:
    // those left on the dev DB pushed this log to 3 pages).
    const saltIds = ((await (await api.get('/api/ingredients', { params: { category_id: child('water salts') } })).json()).data as { id: number; name: string }[])
      .filter((s) => !s.name.startsWith('[TEST-TEMP]'))
      .map((s) => s.id)
    await apiWrite(vid, 'put', '/salts', { salts: saltIds.map((id) => ({ ingredient_id: id, mash_oz: '1.5', lauter_oz: '0.5', kettle_oz: '0.25' })) })
    await check('42 lines, 11 steps', 2)
    await expect(log.getByTestId('brew-log-notes')).toHaveText('S7b gap 23: the Notes box prints whole.')
    await log.emulateMedia({ media: 'screen' })
    await info.attach('42 lines on screen', { body: await log.locator('.brewlog-sheet').first().locator('..').screenshot(), contentType: 'image/png' })
  })
})

test.describe('the brewhouse device', () => {
  test.use({ storageState: authFile('breweryDevice') })
  test("S7 gap 1: the device's Show Brew Log opens in its own tab", async ({ page }) => {
    await openNavItem(page, 'Brewery', 'Recipes', { from: '/' })
    await page.getByRole('link', { name: A, exact: true }).click()
    const log = await popup(page, page.getByTestId('recipe-show-brew-log'))
    await expect(log.getByTestId('brew-log-title')).toHaveText('Version 1.0 · Turn 1')
  })
})

test.describe('the Taproom device', () => {
  test.use({ storageState: authFile('taproomDevice') })
  test('S7 gap 2: a typed recipe or Brew Log URL goes Home, as people do', async ({ page }) => {
    const a = (((await (await (await ownerApi()).get('/api/recipes')).json()).data as { id: number; name: string; in_use: { id: number } }[]).find((r) => r.name === A))!
    for (const url of ['/recipes', `/recipes/${a.id}`, `/recipes/${a.id}/versions/${a.in_use.id}/brew-log?turn=1`]) {
      await page.goto(url)
      await expect.poll(() => new URL(page.url()).pathname, { message: url }).toBe('/')
      await expect(page.getByText('Not available on a shared device')).toHaveCount(0)
    }
  })
})
