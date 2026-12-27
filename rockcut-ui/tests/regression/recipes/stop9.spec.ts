import { test, expect, type Page } from '@playwright/test'
import { authFile } from '../../config/test-env'
import { B, retire, row, saved, tempCopy, typeAmount } from './helpers'

// D68 Stop 9: the local recheck 5's gaps 34 and 35
// (docs/current_work/stepwise_results/d68_local_qa_recheck5_report.md), "S9 …".
// Every screen is reached by tapping from Home; a recipe that changes is a
// [TEST-TEMP] copy made through the app and retired after. The API side of
// 34 is also ExUnit (`recipes_stop7_test`, "gap 34 (Stop 9)").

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

const MAGNUM = '[SEED] Sample Magnum T90 Pellet'
const CITRA = '[SEED] Sample Citra Cryo'
const lineId = async (page: Page, name: string) => (await row(page, 'hop_brew_day', name).getAttribute('data-testid'))!.split('-').pop()!
const hopOrder = (page: Page) => page.locator('[data-testid^="grid-hop_brew_day-row-"]').evaluateAll((rows) => rows.map((r) => r.getAttribute('data-label')))

test('S9 gap 34: Undo of a removed bittering hop after the mark moved brings it back in its place, unmarked; a refused Undo reads Not saved', async ({ page }) => {
  await copy(page, B, 'S9 g34 undo')
  const state = page.getByTestId('recipe-save-state')
  await row(page, 'hop_brew_day', CITRA).locator('select[data-testid$="-use"]').selectOption('boil')
  await saved(page)
  const magnum = row(page, 'hop_brew_day', MAGNUM)
  await expect(magnum.getByRole('checkbox')).toBeChecked()
  const amount = await magnum.locator('[data-testid$="-amount-shown"]').textContent()
  const order = await hopOrder(page)

  await page.getByTestId(`grid-hop_brew_day-remove-${await lineId(page, MAGNUM)}`).click()
  await saved(page)
  await row(page, 'hop_brew_day', CITRA).getByRole('checkbox').click()
  await saved(page)
  await expect(row(page, 'hop_brew_day', CITRA).getByRole('checkbox')).toBeChecked()

  await page.getByTestId('recipe-undo').click()
  await saved(page)
  await expect(page.getByTestId('recipe-error')).toHaveCount(0)
  await expect(magnum).toHaveCount(1)
  expect(await hopOrder(page)).toEqual(order)
  await expect(magnum.locator('[data-testid$="-amount-shown"]')).toHaveText(amount!)
  await expect(magnum.getByRole('checkbox')).not.toBeChecked()
  await expect(row(page, 'hop_brew_day', CITRA).getByRole('checkbox')).toBeChecked()
  await page.reload()
  await expect(row(page, 'hop_brew_day', MAGNUM).getByRole('checkbox')).not.toBeChecked()
  await expect(row(page, 'hop_brew_day', CITRA).getByRole('checkbox')).toBeChecked()

  // An Undo refused anyway (a 422 stubbed): the sentence, and the save line
  // says so; it doesn't read Saved.
  await page.getByTestId(`grid-hop_brew_day-remove-${await lineId(page, MAGNUM)}`).click()
  await saved(page)
  const lines = /\/api\/recipe_versions\/\d+\/lines$/
  await page.route(lines, (route) =>
    route.request().method() === 'POST'
      ? route.fulfill({ status: 422, contentType: 'application/json', body: JSON.stringify({ errors: { base: ['That line can’t come back here.'] } }) })
      : route.continue(),
  )
  await page.getByTestId('recipe-undo').click()
  await expect(page.getByTestId('recipe-error')).toContainText('That line can’t come back here.')
  await expect(state).toHaveText('Not saved: see why in red.')
  await expect(page.getByTestId('recipe-save-retry')).toHaveCount(0)
  await page.unroute(lines)
})

test('S9 gap 35: the Use pull-down and the Bittering tick show the choice at once while saving, queued, failed or refused; the same choice again sends nothing; Esc puts the stored one back', async ({ page }) => {
  await copy(page, B, 'S9 g35 use')
  const state = page.getByTestId('recipe-save-state')
  const id = await lineId(page, CITRA)
  const use = page.getByTestId(`hop_brew_day-${id}-use`)
  const tick = page.getByTestId(`hop_brew_day-${id}-bittering`)
  const lineUrl = new RegExp(`/api/recipe_versions/\\d+/lines/${id}$`)
  const sent: string[] = []
  page.on('request', (r) => {
    if (r.method() === 'PATCH' && lineUrl.test(r.url())) sent.push(r.postData() ?? '')
  })
  await expect(use).toHaveValue('whirlpool')

  // Saving (slow): the choice shows at once; choosing it again sends nothing.
  const releases: (() => void)[] = []
  await page.route(lineUrl, async (route) => {
    await new Promise<void>((r) => releases.push(r))
    await route.continue()
  })
  await use.selectOption('hop_stand')
  await expect(state).toContainText('Saving')
  await expect(use).toHaveValue('hop_stand')
  await use.selectOption('hop_stand')
  await use.selectOption('boil')
  await expect(use).toHaveValue('boil')
  // Boil shown: the tick is open, and shows at once too.
  await tick.click()
  await expect(tick).toBeChecked()
  // D70: release each held save as it comes, until all 3 are sent (polling, not a 100 ms loop).
  await expect
    .poll(() => {
      releases.splice(0).forEach((r) => r())
      return sent.length >= 3 && releases.length === 0
    })
    .toBe(true)
  await saved(page)
  await page.unroute(lineUrl)
  expect(sent.map((s) => JSON.parse(s))).toEqual([
    expect.objectContaining({ use: 'hop_stand' }),
    expect.objectContaining({ use: 'boil' }),
    expect.objectContaining({ bittering: true, move_bittering: true }),
  ])
  await expect(use).toHaveValue('boil')
  await expect(tick).toBeChecked()

  // Queued behind a failed save: the choice shows, "Not saved yet.", and
  // Retry sends it.
  let fail = true
  const anyLine = /\/api\/recipe_versions\/\d+\/lines\/\d+$/
  await page.route(anyLine, (route) => (fail ? route.abort() : route.continue()))
  await typeAmount(page, 'hop_brew_day', MAGNUM, '0.9')
  await expect(state).toContainText('Not saved.')
  await tick.click()
  await expect(tick).not.toBeChecked()
  await expect(page.getByTestId(`hop_brew_day-${id}-bittering-error`)).toHaveText('Not saved yet.')
  fail = false
  await page.getByTestId('recipe-save-retry').click()
  await saved(page)
  await page.unroute(anyLine)
  await expect(tick).not.toBeChecked()
  await use.selectOption('whirlpool')
  await saved(page)

  // Refused: the choice shows with the sentence; Esc puts the stored Use back.
  await page.route(lineUrl, (route) =>
    route.fulfill({ status: 422, contentType: 'application/json', body: JSON.stringify({ errors: { use: ['That Use isn’t allowed here.'] } }) }),
  )
  await use.selectOption('hop_stand')
  await expect(page.getByTestId(`hop_brew_day-${id}-use-error`)).toHaveText('That Use isn’t allowed here.')
  await expect(use).toHaveValue('hop_stand')
  await expect(state).toHaveText('Not saved: see why in red.')
  await use.focus()
  await use.press('Escape')
  await expect(use).toHaveValue('whirlpool')
  await expect(page.getByTestId(`hop_brew_day-${id}-use-error`)).toHaveCount(0)
  await page.unroute(lineUrl)
  await page.reload()
  await expect(page.getByTestId(`hop_brew_day-${id}-use`)).toHaveValue('whirlpool')
})
