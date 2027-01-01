import { test, expect, type Locator, type Page } from '@playwright/test'
import { authFile } from '../../config/test-env'
import { apiAs } from './helpers'
import { AbvBatches, abvOf, fermUrl, md, nameOf, pct, plus, putAbv, setFg } from './abv'
import { doneActing, enterCode, retireCoded, staffWithCode, type Coded } from './device'
import { expectNoSidewaysScroll } from '../ingredients/helpers'
import { contrastOf } from '../ui/contrast'

// D73 Stop 4 (spec §5, §11 "ABV"): the actual and the listed ABV on the
// Fermentation screen, the batch page, and the Batches list.
//   * desktop (1440 × 900, brewer1): the box in each of the mock's states;
//     both dialogs (limits, the live warning, Enter, Not saved and Retry);
//     two people on one listed ABV; packaging and un-checking it; a parent
//     and its parts after a Split; dark mode; bartender1 is refused;
//   * tablet (800 × 1154, breweryDevice with a staff code): 48 px;
//   * phone (360 × 780, brewer2): inside the screen, and Back closes.
// The tolerance (one setting for the brewery) is in
// ingredients-solo/d73-abv-tolerance.spec.ts.
// Any hour. Worker-safe (D71): the test's own [TEST-TEMP] brand, recipe,
// batch, tanks, and staff code (abv.ts); clean-up by exact id.

const batches = new AbvBatches()
const people: Coded[] = []
const shot = (page: Page, name: string) => page.screenshot({ path: test.info().outputPath(`${name}.png`), fullPage: !/dialog/.test(name), animations: 'disabled' })

test.beforeEach(() => test.slow())
test.afterEach(async () => {
  await batches.cleanup()
  await retireCoded(people.splice(0))
})

const box = (page: Page) => page.getByTestId('ferm-abv-box')
const actual = (page: Page) => page.getByTestId('ferm-abv-actual-value')
const listed = (page: Page) => page.getByTestId('ferm-abv-listed-value')
const from = (page: Page) => page.getByTestId('ferm-abv-from')
const flag = (page: Page) => page.getByTestId('ferm-abv-flag')
const rec = (page: Page, part: string) => page.getByTestId(`ferm-abv-record-${part}`)
const list = (page: Page, part: string) => page.getByTestId(`ferm-abv-list-${part}`)
const abvCell = (page: Page) => page.getByTestId('ferm-targets-batch-abv')

async function open(page: Page, id: number) {
  await page.goto(fermUrl(id))
  await expect(page.getByTestId('ferm-header')).toBeVisible()
  if (!(await box(page).isVisible())) await page.getByTestId('ferm-stage-readings-toggle').click()
  await expect(box(page)).toBeVisible()
}
const height = async (l: Locator) => (await l.boundingBox())!.height

test.describe('desktop (1440 × 900, brewer1)', () => {
  test.use({ storageState: authFile('brewer1'), viewport: { width: 1440, height: 900 } })

  test('not known yet; recorded with a note, then cleared; History has both', async ({ page }) => {
    const b = await batches.brewed('D73 No FG', null)
    const me = await nameOf(await apiAs('brewer1'))
    await open(page, b.id)
    await expect(page.getByTestId('ferm-abv-target')).toHaveText('Target 5.0%')
    await expect(page.getByTestId('ferm-abv-actual-none')).toHaveText('Not known yet')
    await expect(page.getByTestId('ferm-abv-listed-none')).toHaveText('Not set until the ABV is known')
    await expect(page.getByTestId('ferm-abv-source')).toHaveCount(0)
    await shot(page, 'abv-box-not-known')

    // The listed dialog with no actual says so, and has no suggestion.
    await page.getByTestId('ferm-abv-list').click()
    await expect(list(page, 'help')).toHaveText("The actual ABV isn't known yet. You can still save a number. Brand target 5.0%.")
    await expect(list(page, 'back')).toHaveCount(0)
    await list(page, 'cancel').click()

    await page.getByTestId('ferm-abv-record').click()
    await expect(rec(page, 'help')).toContainText('Nothing is calculated yet.')
    await expect(rec(page, 'back')).toHaveCount(0)
    // The limits, before anything is sent, in the API's words.
    for (const [text, says] of [
      ['', 'Enter the actual ABV.'],
      ['4,2', 'Enter the actual ABV as a number.'],
      ['101', 'The actual ABV must be between 0 and 100 %.'],
      ['4.25', 'Enter the actual ABV with one decimal at most, like 4.2.'],
    ]) {
      await rec(page, 'value').fill(text)
      await rec(page, 'save').click()
      await expect(rec(page, 'error')).toHaveText(says)
    }
    await rec(page, 'value').fill('4.2')
    await rec(page, 'note').fill('Blended with water and another beer.')
    await shot(page, 'abv-dialog-record')
    await rec(page, 'note').press('Enter')
    await expect(rec(page, 'dialog')).toHaveCount(0)
    await expect(actual(page)).toHaveText('4.2%')
    await expect(page.getByTestId('ferm-abv-source')).toHaveText('Recorded')
    await expect(page.getByTestId('ferm-abv-under')).toHaveText('Nothing calculated')
    await expect(page.getByTestId('ferm-abv-recorded-note')).toHaveText(`“Blended with water and another beer.” ${me}, ${md()}`)
    // 0.8 under a target of 5.0: 4.5 is the closest that is 0.3 from it.
    await expect(listed(page)).toHaveText('4.5%')
    await expect(from(page)).toHaveText('Suggested: 0.3 above the actual')
    await expect(flag(page)).toHaveText('Actual is 0.8 under target. Listed at 4.5%.')
    await expect(abvCell(page)).toContainText('recorded')
    await shot(page, 'abv-box-recorded')

    await page.getByTestId('ferm-abv-record').click()
    await expect(rec(page, 'value')).toHaveValue('4.2')
    await expect(rec(page, 'back')).toHaveText('Clear the recorded ABV')
    await rec(page, 'back').click()
    await expect(page.getByTestId('ferm-abv-actual-none')).toBeVisible()
    await page.getByTestId('ferm-abv-history-toggle').click()
    await expect(page.getByTestId('ferm-abv-history')).toContainText('4.2')
  })

  test('0.5 over the target: flagged on every screen; listing the target is accepted, and back to the suggestion', async ({ page }) => {
    const b = await batches.brewed('D73 Over', 0.5)
    const me = await nameOf(await apiAs('brewer1'))
    const sug = plus(b.actual, -0.3)
    const says = `Actual is 0.5 over target. Listed at ${pct(sug)}.`
    await open(page, b.id)
    await expect(actual(page)).toHaveText(pct(b.actual))
    await expect(page.getByTestId('ferm-abv-source')).toHaveText('Calculated')
    await expect(page.getByTestId('ferm-abv-under')).toHaveText(/^eOG \d+\.\d °P, FG 2\.6 °P$/)
    await expect(listed(page)).toHaveText(pct(sug))
    await expect(from(page)).toHaveText('Suggested: 0.3 below the actual')
    await expect(flag(page)).toHaveText(says)
    // Matt, 2026-12-31: one column beside the chart, the ABV box under the FG box, both the same width.
    const [fg, abv, chart] = await Promise.all([page.getByTestId('ferm-fg-box'), box(page), page.getByTestId('ferm-chart')].map(async (l) => (await l.boundingBox())!))
    expect(abv.y).toBeGreaterThanOrEqual(fg.y + fg.height)
    expect(Math.abs(abv.x - fg.x)).toBeLessThan(1)
    expect(Math.abs(abv.width - fg.width)).toBeLessThan(1)
    expect(fg.x).toBeGreaterThanOrEqual(chart.x + chart.width)
    expect(chart.width).toBeGreaterThanOrEqual(700)
    await shot(page, 'abv-box-flagged')

    // The batch page and the Batches list say the same.
    await page.goto(`/batches/${b.id}`)
    await expect(page.getByTestId('batch-summary-abv')).toContainText(`${b.actual.toFixed(1)} %`)
    await expect(page.getByTestId('batch-summary-abv')).toContainText('Calculated')
    await expect(page.getByTestId('batch-summary-listed-abv')).toContainText(`${sug.toFixed(1)} %`)
    await expect(page.getByTestId('batch-summary-listed-abv-note')).toHaveText(says)
    await shot(page, 'abv-summary-flagged')
    await page.goto('/batches')
    await page.getByPlaceholder('Search...').fill(b.brand.name)
    const row = page.getByRole('row').filter({ hasText: b.brand.name })
    await expect(row.locator('[data-field="list_abv"]')).toHaveText(`${b.actual.toFixed(1)} %`)
    await expect(row.locator('[data-field="list_listed_abv"]')).toHaveText(`${sug.toFixed(1)} %`)
    await expect(row.getByRole('img', { name: says })).toBeVisible()
    await row.getByRole('img', { name: says }).hover()
    await expect(page.getByRole('tooltip')).toHaveText(says)
    await shot(page, 'abv-list')

    await open(page, b.id)
    await page.getByTestId('ferm-abv-list').click()
    await expect(list(page, 'target')).toHaveText(`Target ${pct(b.target)}`)
    await expect(list(page, 'help')).toHaveText(`Actual ${pct(b.actual)}. Brand target ${pct(b.target)}. Suggested ${pct(sug)}.`)
    await expect(list(page, 'value')).toHaveValue(sug.toFixed(1))
    await expect(list(page, 'warning')).toHaveCount(0)
    await expect(list(page, 'back')).toHaveCount(0)
    // Live, on whole tenths: 0.3 off is allowed, 0.4 is not.
    await list(page, 'value').fill(plus(b.actual, -0.4).toFixed(1))
    await expect(list(page, 'warning')).toContainText('is 0.4 from the actual, more than the 0.3 allowed.')
    await list(page, 'value').fill(plus(b.actual, 0.3).toFixed(1))
    await expect(list(page, 'warning')).toHaveCount(0)
    await list(page, 'value').fill(b.target.toFixed(1))
    await expect(list(page, 'warning')).toHaveText(`${pct(b.target)} is 0.5 from the actual, more than the 0.3 allowed. You can still save it.`)
    await expect(list(page, 'save')).toHaveText(`List at ${pct(b.target)}`)
    await list(page, 'note').fill('Label is printed')
    await shot(page, 'abv-dialog-listed')
    await list(page, 'save').click()
    await expect(list(page, 'dialog')).toHaveCount(0)
    await expect(listed(page)).toHaveText(pct(b.target))
    await expect(from(page)).toHaveText(`Overridden by ${me}, ${md()}`)
    await expect(page.getByTestId('ferm-abv-accepted')).toHaveText(`Listed is 0.5 from the actual. ${me} chose this.`)
    await expect(flag(page)).toHaveCount(0)
    await shot(page, 'abv-box-accepted')

    await page.getByTestId('ferm-abv-list').click()
    await expect(list(page, 'back')).toHaveText(`Use the suggested ${pct(sug)}`)
    await list(page, 'back').click()
    await expect(listed(page)).toHaveText(pct(sug))
    await expect(flag(page)).toHaveText(says)
  })

  test('on target; a recorded ABV replaces the calculated one everywhere, and the brand target follows the list', async ({ page }) => {
    const b = await batches.brewed('D73 Replace', 0.2)
    await open(page, b.id)
    await expect(listed(page)).toHaveText(pct(b.target))
    await expect(from(page)).toHaveText('The brand target')
    await expect(flag(page)).toHaveCount(0)
    await expect(page.getByTestId('ferm-fg-text')).not.toContainText('calculated')
    await shot(page, 'abv-box-on-target')

    await page.getByTestId('ferm-abv-record').click()
    await expect(rec(page, 'help')).toContainText(`Calculated from eOG and FG: ${pct(b.actual)}.`)
    await expect(rec(page, 'value')).toHaveValue('')
    await rec(page, 'value').fill('4.2')
    await rec(page, 'save').click()
    await expect(actual(page)).toHaveText('4.2%')
    await expect(page.getByTestId('ferm-abv-under')).toHaveText(`Calculated: ${pct(b.actual)}`)
    await expect(page.getByTestId('ferm-fg-text')).toContainText(`calculated ${b.actual.toFixed(1)} % ABV`)
    await expect(abvCell(page)).toContainText('4.2 %')
    await expect(abvCell(page)).toContainText('recorded')
    // From the screen to the batch page with no reload.
    await page.getByTestId('ferm-batch-link').click()
    await expect(page.getByTestId('batch-summary-abv')).toContainText('4.2 %')
    await expect(page.getByTestId('batch-summary-abv')).toContainText('Recorded')
    await expect(page.getByTestId('batch-page-ferm')).toContainText(`calculated ${b.actual.toFixed(1)} % ABV`)

    await page.getByTestId('batch-page-fermentation').click()
    await page.getByTestId('ferm-abv-record').click()
    await rec(page, 'back').click()
    await expect(actual(page)).toHaveText(pct(b.actual))
    await expect(page.getByTestId('ferm-abv-source')).toHaveText('Calculated')
  })

  test('two people: what is typed stays; the listed ABV is refused once when the actual or the listed one changed', async ({ page }) => {
    const b = await batches.brewed('D73 Two', 0.5)
    const other = await apiAs('breweryMgr')
    const name = await nameOf(other)
    await open(page, b.id)
    await page.getByTestId('ferm-abv-list').click()
    await list(page, 'value').fill(b.target.toFixed(1))
    // The other person sets a new FG: the actual the dialog shows is old.
    await setFg(b.id, '3.4', other)
    const now = (await abvOf(b.id)).actual.value!
    expect(now).not.toBe(b.actual)
    await list(page, 'save').click()
    await expect(list(page, 'error')).toHaveText(`The actual ABV is ${pct(now)} now. Check the listed ABV again.`)
    await expect(list(page, 'help')).toContainText(`Actual ${pct(now)}.`)
    await expect(list(page, 'value')).toHaveValue(b.target.toFixed(1))

    // And lists 9.0 before the next Save.
    await putAbv(b.id, 'listed_abv', { abv: '9.0', actual: now, lock_version: (await abvOf(b.id)).lock_version }, other)
    await list(page, 'save').click()
    await expect(list(page, 'error')).toBeVisible()
    await expect(list(page, 'now')).toHaveText(`Now: 9.0%. Overridden by ${name}, ${md()}`)
    await expect(list(page, 'value')).toHaveValue(b.target.toFixed(1))
    await list(page, 'save').click()
    await expect(list(page, 'dialog')).toHaveCount(0)
    await expect(listed(page)).toHaveText(pct(b.target))
  })

  test('a lost answer: Not saved, then Retry', async ({ page }) => {
    const b = await batches.brewed('D73 Lost', 0.5)
    await open(page, b.id)
    await page.getByTestId('ferm-abv-list').click()
    await list(page, 'value').fill(b.target.toFixed(1))
    await page.route('**/fermentation/listed_abv', (r) => r.abort())
    await list(page, 'save').click()
    await expect(list(page, 'error')).toContainText('Not saved')
    await page.unroute('**/fermentation/listed_abv')
    await list(page, 'retry').click()
    await expect(list(page, 'dialog')).toHaveCount(0)
    await expect(listed(page)).toHaveText(pct(b.target))
  })

  test('packaged: the listed ABV stays when the target moves, both buttons work; un-checked, it follows again', async ({ page }) => {
    const b = await batches.brewed('D73 Package', 0.5)
    const sug = plus(b.actual, -0.3)
    await batches.package(b.id)
    await open(page, b.id)
    await expect(page.getByTestId('ferm-abv-packaged')).toHaveText(`Packaged ${md()}. Listed stays ${pct(sug)} unless a brewer changes it.`)
    await expect(from(page)).toHaveText('Saved at packaging')
    await batches.target(b.brand.id, plus(b.actual, 0.1))
    await page.reload()
    await expect(listed(page)).toHaveText(pct(sug))
    await page.getByTestId('ferm-abv-list').click()
    await list(page, 'value').fill(b.target.toFixed(1))
    await list(page, 'save').click()
    await expect(listed(page)).toHaveText(pct(b.target))
    await shot(page, 'abv-box-packaged')
    await page.getByTestId('ferm-abv-list').click()
    await list(page, 'back').click()
    await expect(listed(page)).toHaveText(pct(plus(b.actual, 0.1)))

    await batches.unpackage(b.id)
    await batches.target(b.brand.id, b.target)
    await page.reload()
    await expect(page.getByTestId('ferm-abv-packaged')).toHaveCount(0)
    await expect(listed(page)).toHaveText(pct(sug))
  })

  test('a split: the parent has the actual and "Set it on each part"; each part has its own', async ({ page }) => {
    const [one, two] = [await batches.made.tank('ABV1'), await batches.made.tank('ABV2')]
    const b = await batches.brewed('D73 Split', 0.5, [one.id])
    await putAbv(b.id, 'recorded_abv', { abv: '4.2', note: 'Blended', lock_version: (await abvOf(b.id)).lock_version })
    const parts = await batches.split(b.id, two.id)
    await open(page, b.id)
    await expect(actual(page)).toHaveText('4.2%')
    await expect(page.getByTestId('ferm-abv-listed-none')).toHaveText('Set it on each part')
    await expect(page.getByTestId('ferm-abv-list')).toHaveCount(0)
    await shot(page, 'abv-box-parent')
    await open(page, parts[1].id)
    await expect(actual(page)).toHaveText('4.2%')
    await page.getByTestId('ferm-abv-list').click()
    await list(page, 'value').fill('4.4')
    await list(page, 'save').click()
    await expect(listed(page)).toHaveText('4.4%')
    expect((await abvOf(parts[0].id)).listed.value).not.toBe(4.4)

    // Split checked off: the parent is completed, but nothing was packaged.
    await batches.checkSplit(b.id)
    await open(page, b.id)
    await expect(page.getByTestId('ferm-abv-listed-none')).toHaveText('Set it on each part')
    await expect(page.getByTestId('ferm-abv-packaged')).toHaveCount(0)
    await page.goto('/batches')
    await page.getByPlaceholder('Search...').fill(b.brand.name)
    const row = page.locator(`[role="row"][data-id="${b.id}"]`)
    await expect(row.locator('[data-field="list_abv"]')).toHaveText('4.2 %')
    await expect(row.locator('[data-field="list_listed_abv"]')).toHaveText('')
    // A part that is packaged says so.
    await batches.package(parts[1].id)
    await open(page, parts[1].id)
    await expect(page.getByTestId('ferm-abv-packaged')).toHaveText(`Packaged ${md()}. Listed stays 4.4% unless a brewer changes it.`)
  })

  test('dark mode: the target, the flag, and the listed number read at 4.5:1', async ({ page }) => {
    await page.route('**/api/me', async (route) => {
      const res = await route.fetch()
      await route.fulfill({ response: res, json: { ...(await res.json()), color_mode: 'dark' } })
    })
    const b = await batches.brewed('D73 Dark', 0.5)
    await open(page, b.id)
    for (const l of [page.getByTestId('ferm-abv-target'), flag(page), listed(page), from(page)]) expect(await contrastOf(l)).toBeGreaterThanOrEqual(4.5)
    await shot(page, 'abv-box-dark')
    await page.getByTestId('ferm-abv-list').click()
    expect(await contrastOf(list(page, 'target'))).toBeGreaterThanOrEqual(4.5)
    await list(page, 'value').fill(b.target.toFixed(1))
    expect(await contrastOf(list(page, 'warning'))).toBeGreaterThanOrEqual(4.5)
    await shot(page, 'abv-dialog-dark')
    await page.unrouteAll({ behavior: 'ignoreErrors' })
  })

  test('bartender1 is refused', async () => {
    const b = await batches.brewed('D73 Bar', 0.5)
    const api = await apiAs('bartender1')
    const { lock_version } = await abvOf(b.id)
    for (const what of ['recorded_abv', 'listed_abv']) expect((await api.put(`/api/production/batches/${b.id}/fermentation/${what}`, { data: { abv: '4.2', lock_version } })).status()).toBe(403)
    expect(await abvOf(b.id)).toMatchObject({ lock_version, actual: { value: b.actual, source: 'calculated' } })
  })
})

test.describe('tablet (800 × 1154, breweryDevice)', () => {
  test.use({ storageState: authFile('breweryDevice'), viewport: { width: 800, height: 1154 } })

  test('a staff code records and lists; 48 px; the box is below the FG box', async ({ page }) => {
    const who = await staffWithCode('D73 ABV')
    people.push(who)
    const b = await batches.brewed('D73 Tablet', 0.5)
    await open(page, b.id)
    const [fg, abv] = [await page.getByTestId('ferm-fg-box').boundingBox(), await box(page).boundingBox()]
    expect(abv!.y).toBeGreaterThanOrEqual(fg!.y + fg!.height)
    for (const id of ['ferm-abv-record', 'ferm-abv-list']) expect(await height(page.getByTestId(id))).toBeGreaterThanOrEqual(48)
    await shot(page, 'abv-box-tablet')

    await page.getByTestId('ferm-abv-record').click()
    await rec(page, 'value').fill('4.2')
    for (const part of ['save', 'cancel']) expect(await height(rec(page, part))).toBeGreaterThanOrEqual(48)
    await shot(page, 'abv-dialog-record-tablet')
    await rec(page, 'save').click()
    await enterCode(page, who.code)
    await expect(rec(page, 'dialog')).toHaveCount(0)
    await expect(actual(page)).toHaveText('4.2%')
    await expect(page.getByTestId('ferm-abv-recorded-note')).toContainText(who.person.name)
    await page.getByTestId('ferm-abv-list').click()
    await list(page, 'value').fill('4.3')
    await list(page, 'save').click()
    await expect(from(page)).toContainText(who.person.name)
    await expect(listed(page)).toHaveText('4.3%')
    await doneActing(page)
    await expectNoSidewaysScroll(page)
    await page.goto(`/batches/${b.id}`)
    await expect(page.getByTestId('batch-summary-listed-abv')).toContainText('4.3 %')
    await expectNoSidewaysScroll(page)
    await shot(page, 'abv-summary-tablet')
  })
})

test.describe('phone (360 × 780, brewer2)', () => {
  test.use({ storageState: authFile('brewer2'), viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true })

  test('the box and both dialogs fit; Back closes a dialog and saves nothing; the list', async ({ page }) => {
    const b = await batches.brewed('D73 Phone', 0.5)
    await open(page, b.id)
    await expectNoSidewaysScroll(page)
    expect(await box(page).evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    await shot(page, 'abv-box-phone')
    for (const [button, d] of [['ferm-abv-record', rec], ['ferm-abv-list', list]] as const) {
      await page.getByTestId(button).tap()
      await d(page, 'value').fill(b.target.toFixed(1))
      await expectNoSidewaysScroll(page)
      await shot(page, `${button}-dialog-phone`)
      await page.goBack()
      await expect(d(page, 'dialog')).toHaveCount(0)
      await expect(box(page)).toBeVisible()
    }
    expect((await abvOf(b.id)).listed.source).toBe('suggested')
    await page.getByTestId('ferm-abv-list').tap()
    await list(page, 'value').fill(b.target.toFixed(1))
    await list(page, 'save').tap()
    await expect(listed(page)).toHaveText(pct(b.target))
    await expect(page.getByTestId('ferm-abv-accepted')).toBeVisible()

    await page.goto(`/batches/${b.id}`)
    await expect(page.getByTestId('batch-summary-listed-abv-note')).toContainText('chose this')
    await expectNoSidewaysScroll(page)
    await shot(page, 'abv-summary-phone')
    await page.goto('/batches')
    await page.getByPlaceholder('Search...').fill(b.brand.name)
    await expect(page.getByRole('row').filter({ hasText: b.brand.name })).toBeVisible()
    await expectNoSidewaysScroll(page)
    await shot(page, 'abv-list-phone')
  })
})
