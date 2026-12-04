import { test, expect, type Page } from '@playwright/test'
import { authFile } from '../../config/test-env'
import { A, B, apiAs, choose, noSidewaysScroll, openRecipe, retire, row, saved, summary, tempCopy, typeAmount } from './helpers'

const versionId = async (page: Page) => Number(await page.getByTestId('recipe-version-picker').inputValue())

// D68 §13 "Editor" (Stop 3), as brewer1, on [TEST-TEMP] copies of [SEED]
// A and B made through the app (A and B stay as seeded). Every screen is
// reached from the nav.

test.use({ storageState: authFile('brewer1') })
test.beforeEach(() => test.slow())

const made: number[] = []
test.afterAll(async () => {
  for (const id of made.splice(0)) await retire(id)
})

const copy = async (page: Page, from: string, label: string) => {
  const c = await tempCopy(page, from, label)
  made.push(c.id)
  return c
}

const GRAIN = '[SEED] Sample 2-Row'
const amount = (page: Page, section: string, name: string) => row(page, section, name).locator('[data-testid$="-amount-shown"]')

test('55 x 1.5 in a grain line, Tab: 82.5 shows and OG changes; after a reload 82.5 stays and the cell shows 55 x 1.5 when entered', { tag: '@smoke' }, async ({ page }) => {
  await copy(page, A, 'E1 math')
  const og = await summary(page, 'og').textContent()
  await typeAmount(page, 'grist', GRAIN, '55 x 1.5', 'Tab')
  await saved(page)
  await expect(amount(page, 'grist', GRAIN)).toHaveText('82.5')
  await expect(summary(page, 'og')).not.toHaveText(og!)
  await page.reload()
  await expect(amount(page, 'grist', GRAIN)).toHaveText('82.5')
  await row(page, 'grist', GRAIN).locator('[data-testid$="-amount"]').first().click()
  await expect(row(page, 'grist', GRAIN).locator('input[data-testid$="-amount"]')).toHaveValue('55 x 1.5')
  // The preview while typing.
  await expect(row(page, 'grist', GRAIN).locator('[data-testid$="-amount-preview"]')).toHaveText('= 82.5 lb')
})

test('Esc puts back the old value; Enter keeps the new one', async ({ page }) => {
  await copy(page, A, 'E2 keys')
  const cell = () => row(page, 'grist', GRAIN).locator('[data-testid$="-amount"]').first()
  const input = row(page, 'grist', GRAIN).locator('input[data-testid$="-amount"]')
  await cell().click()
  await input.fill('999')
  await input.press('Escape')
  await expect(amount(page, 'grist', GRAIN)).toHaveText('380.0')
  await typeAmount(page, 'grist', GRAIN, '300', 'Enter')
  await saved(page)
  await expect(amount(page, 'grist', GRAIN)).toHaveText('300.0')
  // A typed text cell the same way: Esc keeps 15 minutes, Enter saves 20.
  const minutes = row(page, 'sugar', '[SEED] Sample Dextrose Dry').locator('input[data-testid$="-minutes"]')
  await minutes.fill('5')
  await minutes.press('Escape')
  await expect(minutes).toHaveValue('15')
  await minutes.fill('20')
  await minutes.press('Enter')
  await saved(page)
  await page.reload()
  await expect(row(page, 'sugar', '[SEED] Sample Dextrose Dry').locator('input[data-testid$="-minutes"]')).toHaveValue('20')
})

test('a grain from the empty line: a new empty line appears; reorder by drag and by arrows, Alt+↑ too; after a reload the order holds', async ({ page }) => {
  await copy(page, A, 'E3 order')
  const grist = page.getByTestId('grid-grist')
  const names = () => grist.locator('[data-testid^="grid-grist-row-"]').evaluateAll((rows) => rows.map((r) => r.getAttribute('data-label')))
  await page.getByTestId('grist-new-name').click()
  await page.getByTestId('grist-new-name').fill('Sample Crystal')
  await page.getByRole('option', { name: /\[SEED\] Sample Crystal 40/ }).click()
  await saved(page)
  await expect.poll(names).toEqual([GRAIN, '[SEED] Sample Crystal 40', '[SEED] Sample Crystal 40'])
  await expect(page.getByTestId('grid-grist-empty')).toBeVisible()

  // Arrows: the new line (last) up one.
  const third = grist.locator('[data-testid^="grid-grist-row-"]').nth(2)
  const id = Number((await third.getAttribute('data-testid'))!.split('-').pop())
  await page.getByTestId(`grid-grist-up-${id}`).click()
  await saved(page)
  // Drag: the first line below the others (onto the last row's lower half).
  const firstId = Number((await grist.locator('[data-testid^="grid-grist-row-"]').first().getAttribute('data-testid'))!.split('-').pop())
  const handle = page.getByTestId(`grid-grist-handle-${firstId}`)
  const last = grist.locator('[data-testid^="grid-grist-row-"]').last()
  const from = (await handle.boundingBox())!
  const to = (await last.boundingBox())!
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2 + 10, { steps: 5 })
  await page.mouse.move(from.x + from.width / 2, to.y + (to.height * 3) / 4, { steps: 25 })
  await page.mouse.up()
  await saved(page)
  // Alt+↑ from a cell of the last line moves it up one.
  const lastRow = grist.locator('[data-testid^="grid-grist-row-"]').last()
  const lastLabel = await lastRow.getAttribute('data-label')
  await lastRow.locator('[data-testid$="-amount"]').first().click()
  await page.keyboard.press('Alt+ArrowUp')
  await saved(page)
  const order = await names()
  expect(order[1]).toBe(lastLabel)
  await page.reload()
  await expect.poll(names).toEqual(order)
})

test('bittering: marked, the suggestion sits under it in gold; Use x lb sets it and the row says within; RC 2026 in the pull-down changes the summary, not the suggestion', async ({ page }) => {
  await copy(page, B, 'E4 bittering')
  const magnum = '[SEED] Sample Magnum T90 Pellet'
  const box = row(page, 'hop_brew_day', magnum).getByRole('checkbox')
  await box.click()
  await expect(box).not.toBeChecked()
  await saved(page)
  await expect(page.getByTestId('bittering-row')).toHaveCount(0)
  await box.click()
  await expect(box).toBeChecked()
  await saved(page)
  const hint = page.getByTestId('bittering-row')
  await expect(hint).toHaveAttribute('data-off', 'true')
  await expect(hint).toContainText('IBU is off the 55 target')
  const use = page.getByTestId('bittering-use')
  await expect(use).toHaveText(/^Use \d+\.\d{2} lb$/)
  const suggestion = (await use.textContent())!

  // The pull-down: the summary's IBU changes, the suggestion doesn't.
  const ibu = await summary(page, 'ibu').textContent()
  await choose(page, page.getByTestId('recipe-summary'), 'IBU by', 'RC 2026')
  await expect(summary(page, 'ibu')).not.toHaveText(ibu!)
  await expect(use).toHaveText(suggestion)
  await choose(page, page.getByTestId('recipe-summary'), 'IBU by', 'Modified Tinseth')

  await use.click()
  await saved(page)
  await expect(amount(page, 'hop_brew_day', magnum)).toHaveText(suggestion.replace('Use ', '').replace(' lb', ''))
  await expect(hint).toHaveAttribute('data-off', 'false')
  await expect(hint).toHaveText('IBU is within 2 of the 55 target.')
  await expect(summary(page, 'ibu')).toHaveAttribute('data-off', 'false')
})

test('yield 7 → 3.5: the bar offers to scale; Keep: OG rises; Scale: OG returns', async ({ page }) => {
  await copy(page, A, 'E5 yield')
  const og = (await summary(page, 'og').textContent())!
  const yieldInput = page.getByTestId('value-target_yield_bbl-input')
  await yieldInput.fill('3.5')
  await yieldInput.press('Enter')
  await saved(page)
  const bar = page.getByTestId('recipe-scale-bar')
  await expect(bar).toContainText('Yield changed from 7.00 to 3.50 bbl. Ingredient amounts stay the same, so OG, IBU, and color were recalculated.')
  await expect(page.getByTestId('recipe-scale')).toHaveText('Scale ingredients (×0.546)')
  await page.getByTestId('recipe-keep').click()
  await expect(bar).toHaveCount(0)
  await expect.poll(async () => Number(await summary(page, 'og').textContent())).toBeGreaterThan(Number(og))

  // Back to 7 and down again, this time scaling.
  await yieldInput.fill('7')
  await yieldInput.press('Enter')
  await saved(page)
  await page.getByTestId('recipe-keep').click()
  await expect(summary(page, 'og')).toHaveText(og)
  await yieldInput.fill('3.5')
  await yieldInput.press('Enter')
  await saved(page)
  await page.getByTestId('recipe-scale').click()
  await saved(page)
  await expect(summary(page, 'og')).toHaveText(og)
})

test('50 lb of fruit in the fermenter: effective OG shows beside OG, and ABV uses it', async ({ page }) => {
  await copy(page, A, 'E6 fruit')
  await page.getByTestId('sugar-new-name').click()
  await page.getByTestId('sugar-new-name').fill('Raspberry')
  await page.getByRole('option', { name: /\[SEED\] Sample Raspberry Purée/ }).click()
  await saved(page)
  const fruit = '[SEED] Sample Raspberry Purée Purée'
  await row(page, 'sugar', fruit).locator('select[data-testid$="-use"]').selectOption('fermenter')
  await saved(page)
  await typeAmount(page, 'sugar', fruit, '50')
  await saved(page)
  await expect(summary(page, 'eog')).not.toHaveText((await summary(page, 'og').textContent())!)
  // ABV is the server's, from eOG: the summary shows what calc answered.
  const v = (await (await (await apiAs('brewer1')).get(`/api/recipe_versions/${await versionId(page)}`)).json()).data
  expect(v.calc.gravity.eog).not.toBe(v.calc.gravity.og)
  await expect(summary(page, 'abv')).toHaveText(v.calc.abv.toFixed(1))
  await expect(row(page, 'sugar', fruit).locator('[data-testid$="-content"]')).toHaveText('10 °Bx (typical)')
})

test('✕ removes a line with Undo for 10 seconds; Undo puts it back in its place', async ({ page }) => {
  await copy(page, A, 'E7 undo')
  const names = () => page.getByTestId('grid-grist').locator('[data-testid^="grid-grist-row-"]').evaluateAll((rows) => rows.map((r) => r.getAttribute('data-label')))
  const before = await names()
  const first = page.getByTestId('grid-grist').locator('[data-testid^="grid-grist-row-"]').first()
  await first.getByRole('button', { name: `Remove ${GRAIN}` }).click()
  await saved(page)
  await expect.poll(names).toEqual(before.slice(1))
  await page.getByTestId('recipe-undo').click()
  await saved(page)
  await expect.poll(names).toEqual(before)
  await expect(amount(page, 'grist', GRAIN)).toHaveText('380.0')
})

test('every section and the top bar fold; their summaries show', async ({ page }) => {
  await openRecipe(page, A)
  const sections = ['recipe-topbar', 'section-grist', 'section-sugar', 'section-hop_brew_day', 'section-hop_dry', 'section-process_aid', 'section-spice', 'section-yeast', 'section-water']
  for (const s of sections) await page.getByTestId(`${s}-toggle`).click()
  await expect(page.getByTestId('recipe-volumes')).toHaveCount(0)
  await expect(page.getByTestId('grid-grist')).toHaveCount(0)
  await expect(page.getByTestId('recipe-topbar')).toContainText('Volumes, process values, and mash')
  await expect(page.getByTestId('recipe-topbar-summary')).toHaveText('7.00 bbl · 8.00 bbl hot · 75.0% · 60 min boil · mash Infusion rest 60, Vorlauf 15, Lauter 90')
  await expect(page.getByTestId('section-grist-summary')).toHaveText(`2 lines: ${GRAIN}, [SEED] Sample Crystal 40`)
  await expect(page.getByTestId('section-spice-summary')).toHaveText('none')
  await expect(page.getByTestId('section-water-summary')).toContainText('ppm: Ca 65')
  for (const s of sections) await page.getByTestId(`${s}-toggle`).click()
  await expect(page.getByTestId('grid-grist')).toBeVisible()
})

test('number display: volumes 2 decimals, efficiency 1, pounds at least 1 and lined up on the point', async ({ page }) => {
  await openRecipe(page, B)
  await expect(page.getByTestId('value-wort_to_fermenter-shown')).toHaveText('7.30')
  await expect(page.getByTestId('value-mash_efficiency_pct-input')).toHaveText('72.5')
  await expect(amount(page, 'grist', '[SEED] Sample Pilsner')).toHaveText('360.0')
  await expect(amount(page, 'hop_brew_day', '[SEED] Sample Magnum T90 Pellet')).toHaveText('1.0')
  // The fraction sits in a fixed-width box, so points line up.
  const points = await page
    .getByTestId('grid-grist')
    .locator('[data-testid$="-amount-shown"] span:last-child')
    .evaluateAll((spans) => spans.map((s) => Math.round(s.getBoundingClientRect().left)))
  expect(new Set(points).size).toBe(1)
})

test.describe('at 360 px', () => {
  test.use({ viewport: { width: 360, height: 780 }, hasTouch: true, isMobile: true })

  test('every section is reachable and the page never scrolls sideways', async ({ page }) => {
    await openRecipe(page, B, true)
    await noSidewaysScroll(page)
    for (const s of ['recipe-topbar', 'section-grist', 'section-sugar', 'section-hop_brew_day', 'section-hop_dry', 'section-process_aid', 'section-spice', 'section-yeast', 'section-water']) {
      const el = page.getByTestId(s)
      await el.scrollIntoViewIfNeeded()
      await expect(el).toBeInViewport()
    }
    // A grid scrolls inside its own box.
    const grid = page.getByTestId('grid-hop_brew_day')
    expect(await grid.evaluate((g) => g.scrollWidth > g.clientWidth)).toBe(true)
    await noSidewaysScroll(page)
  })
})
