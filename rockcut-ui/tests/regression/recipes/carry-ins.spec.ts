import { test, expect, type Page } from '@playwright/test'
import { authFile } from '../../config/test-env'
import { A, B, noSidewaysScroll, openRecipe, retire, row, saved, tempCopy } from './helpers'

// D68 Stop 4 carry-ins (the lead's look at Stop 3's screenshots), a–f.
// [SEED] A is an Ale with no brand knockout, whirlpool, or hop stand of its
// own, no pitch rate on its yeast line, and a fermentation temp of 66 °F;
// its two [SEED] sample salts have no product (so they aren't active).

test.beforeEach(() => test.slow())

const value = (page: Page, field: string) => page.getByTestId(`value-${field}-input`)

test.describe('brewer1', () => {
  test.use({ storageState: authFile('brewer1') })

  test('a: knockout, whirlpool rest, and hop stand rest show the value in effect, greyed, with where it comes from; typing overrides, clearing inherits again', async ({ page }) => {
    // Published (read-only): shown, greyed.
    await openRecipe(page, A)
    await expect(value(page, 'knockout_temp_f')).toHaveText('68 · Ale')
    await expect(value(page, 'whirlpool_min')).toHaveText('20 · settings')
    await expect(value(page, 'hop_stand_min')).toHaveText('20 · settings')
    const grey = await value(page, 'knockout_temp_f').evaluate((el) => getComputedStyle(el).color)
    const plain = await value(page, 'boil_min').evaluate((el) => getComputedStyle(el).color)
    expect(grey).not.toBe(plain)

    // A draft: the inherited value is the cell's greyed placeholder.
    const c = await tempCopy(page, A, 'CI a inherited')
    try {
      const knockout = value(page, 'knockout_temp_f')
      await expect(knockout).toHaveValue('')
      await expect(knockout).toHaveAttribute('placeholder', '68 · Ale')
      await expect(value(page, 'whirlpool_min')).toHaveAttribute('placeholder', '20 · settings')
      await knockout.fill('64')
      await knockout.press('Enter')
      await saved(page)
      await expect(knockout).toHaveValue('64')
      // The Brew Log follows the override.
      await page.getByTestId('recipe-show-brew-log').click()
      await expect(page.getByTestId('brew-log-steps').locator('tr', { hasText: 'Ferm temp' })).toContainText('64 °F')
      await page.getByTestId('brew-log-back').click()
      await knockout.fill('')
      await knockout.press('Enter')
      await saved(page)
      await expect(knockout).toHaveValue('')
      await expect(knockout).toHaveAttribute('placeholder', '68 · Ale')
    } finally {
      await retire(c.id)
    }
  })

  test('b: the hop Lot column has room at desktop width; a long lot shows in full on hover and on focus', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await openRecipe(page, B)
    const lot = page.locator('[data-testid^="hop_brew_day-"][data-testid$="-lot"]').first()
    const box = (await lot.boundingBox())!
    expect(box.width).toBeGreaterThanOrEqual(200)
    const text = (await lot.textContent())!
    expect(text.length).toBeGreaterThan(0)
    // By keyboard: back one stop, then Tab onto the cell.
    await lot.focus()
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Tab')
    await expect(lot).toBeFocused()
    await expect(page.getByRole('tooltip')).toHaveText(text)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('tooltip')).toHaveCount(0)
    await lot.hover()
    await expect(page.getByRole('tooltip')).toHaveText(text)
  })

  test('c: the yeast row: each value under its header, the pitch rate in effect (settings, greyed), and a ferm temp', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await openRecipe(page, A)
    const grid = page.getByTestId('grid-yeast')
    const yeast = grid.locator('[data-testid^="grid-yeast-row-"]').first()
    await expect(yeast.locator('[data-testid$="-pitch_rate"]')).toHaveText('1.5 · settings')
    await expect(yeast.locator('[data-testid$="-slurry"]')).toHaveText(/^\d+\.\d$/)
    // No range on the product: the recipe's fermentation temp, greyed.
    await expect(yeast.locator('[data-testid$="-ferm"]')).toHaveText('66 °F · recipe')
    // Right-aligned columns: the value's right edge is its header's.
    const header = grid.getByTestId('grid-yeast-header')
    for (const [heading, cell] of [
      ['M cells/mL/°P', '-pitch_rate'],
      ['Slurry lb', '-slurry'],
      ['Ferm temp', '-ferm'],
    ]) {
      const h = (await header.getByText(heading, { exact: true }).boundingBox())!
      const v = (await yeast.locator(`[data-testid$="${cell}"]`).boundingBox())!
      expect(Math.abs(h.x + h.width - (v.x + v.width)), heading).toBeLessThanOrEqual(2)
    }
  })

  test('d: at 360 px every summary value shows (OG, eOG, FG, ABV, IBU, SRM, attenuation, yield), wrapping onto further rows', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 })
    await openRecipe(page, A, true)
    for (const key of ['og', 'eog', 'fg', 'abv', 'ibu', 'srm', 'att', 'yield']) {
      const cell = page.getByTestId(`summary-recipe-${key}`)
      await expect(cell, key).toBeInViewport({ ratio: 1 })
      const box = (await cell.boundingBox())!
      expect(box.x + box.width, key).toBeLessThanOrEqual(360)
    }
    const tops = await page.locator('[data-testid^="summary-tile-"]').evaluateAll((tiles) => new Set(tiles.map((t) => Math.round(t.getBoundingClientRect().top))).size)
    expect(tops).toBeGreaterThan(1)
    await noSidewaysScroll(page)
  })

  test('f: Water lists active water salts only; a salt the version has that is not active stays, marked inactive', async ({ page }) => {
    await openRecipe(page, A)
    const salts = page.getByTestId('water-salts')
    // Active (with an active product): e.g. Gypsum. Not: Hydrous calcium chloride (no product).
    await expect(salts.getByText('Calcium Sulfate (Gypsum)', { exact: true })).toBeVisible()
    await expect(salts.getByText('Calcium Chloride (Hydrous)', { exact: true })).toHaveCount(0)
    // A's [SEED] salts have no product: kept, marked.
    for (const name of ['[SEED] Sample Gypsum', '[SEED] Sample Calcium Chloride']) {
      const r = salts.locator('[data-testid^="salt-row-"]', { hasText: name })
      await expect(r, name).toHaveAttribute('data-inactive', 'true')
      await expect(r, name).toContainText('inactive')
    }
    await expect(salts.locator('[data-testid^="salt-row-"][data-inactive="true"]')).toHaveCount(2)
    // Its oz still show.
    await expect(row(page, 'grist', '[SEED] Sample 2-Row')).toHaveCount(1)
  })
})

test.describe('breweryMgr', () => {
  test.use({ storageState: authFile('breweryMgr') })

  test('e: Brewery settings no longer says "Recipes start using these in an upcoming release."', async ({ page }) => {
    await page.goto('/')
    const nav = page.locator('.MuiDrawer-paper:visible')
    const item = nav.getByText('Settings', { exact: true })
    if (!(await item.isVisible())) await nav.getByText('Brewery', { exact: true }).click()
    await item.click()
    await expect(page).toHaveURL(/\/brewery\/settings$/)
    await expect(page.getByTestId('brewery-settings-notes')).toHaveText('Used by recipes.')
    await expect(page.getByText('upcoming release')).toHaveCount(0)
  })
})
