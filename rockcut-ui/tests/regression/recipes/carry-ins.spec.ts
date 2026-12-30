import { test, expect, type Page } from '@playwright/test'
import { authFile } from '../../config/test-env'
import { transitionsDone } from '../settle'
import { A, B, noSidewaysScroll, openRecipe, retire, row, saved, showBrewLog, tempCopy } from './helpers'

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
      const log = await showBrewLog(page)
      await expect(log.getByTestId('brew-log-steps').locator('tr', { hasText: 'Ferm temp' })).toContainText('64 °F')
      await log.close()
      await knockout.fill('')
      await knockout.press('Enter')
      await saved(page)
      await expect(knockout).toHaveValue('')
      await expect(knockout).toHaveAttribute('placeholder', '68 · Ale')
    } finally {
      await retire(c.id)
    }
  })

  test('b: the hop Lot column has room at desktop width; a long lot shows in full on hover (not a tab stop, Stop 7 gap 5)', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await openRecipe(page, B)
    const lot = page.locator('[data-testid^="hop_brew_day-"][data-testid$="-lot"]').first()
    const box = (await lot.boundingBox())!
    expect(box.width).toBeGreaterThanOrEqual(200)
    const text = (await lot.textContent())!
    expect(text.length).toBeGreaterThan(0)
    // Stop 7 gap 5: read-only, so not a tab stop; in full on hover.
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
      ['Est. slurry lb', '-slurry'], // D72 Stop 4 (C9)
      ['Ferm temp', '-ferm'],
    ]) {
      const h = (await header.getByText(heading, { exact: true }).boundingBox())!
      const v = (await yeast.locator(`[data-testid$="${cell}"]`).boundingBox())!
      expect(Math.abs(h.x + h.width - (v.x + v.width)), heading).toBeLessThanOrEqual(2)
    }
  })

  test('d: at 360 px every summary value shows (OG, FG, ABV, IBU, SRM, attenuation, yield; eOG only with fermenter sugar, Stop 7 gap 8), wrapping onto further rows', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 })
    await openRecipe(page, A, true)
    for (const key of ['og', 'fg', 'abv', 'ibu', 'srm', 'att', 'yield']) {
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
    // D74 Stop 6: the nav with its departments (they name and order the
    // sections), then Brewery opened all the way, before Settings is clicked:
    // asked too early, "is Settings showing?" saw no nav, and a click while
    // the section was still opening went nowhere.
    const departments = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/departments' && r.ok())
    await page.goto('/')
    await departments
    const nav = page.locator('.MuiDrawer-paper:visible')
    const brewery = nav.getByText('Brewery', { exact: true })
    await expect(brewery).toBeVisible()
    const item = nav.getByText('Settings', { exact: true })
    if (!(await item.isVisible())) await brewery.click()
    await transitionsDone(page, nav)
    await item.click()
    await expect(page).toHaveURL(/\/brewery\/settings$/)
    await expect(page.getByTestId('brewery-settings-notes')).toHaveText('Used by recipes.')
    await expect(page.getByText('upcoming release')).toHaveCount(0)
  })
})
