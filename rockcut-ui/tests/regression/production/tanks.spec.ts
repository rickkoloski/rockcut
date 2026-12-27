import { test, expect, type Browser, type Page } from '@playwright/test'
import { authFile } from '../../config/test-env'
import { activeTankIds, createTank, openBreweryNav, retireTanks, shortTag, tanks, withTankOrderLock, tankReorder } from './helpers'
import { addDays, Made, pageSchedules, said, today } from './schedule'
import { settingsItem } from '../settingsMenu'

const madeSchedule = new Made()

// D46 §3.2 Tanks page: P1–P5. Each test makes its own [TEST-TEMP] tank and
// retires it. D71: no order snapshot is put back afterwards: P2 moves only its
// own tank, so retiring it leaves the others' order as it was, and a snapshot
// put back by one worker would undo another worker's move mid-test.

const made: number[] = []

test.afterAll(async () => {
  await madeSchedule.cleanup()
  await retireTanks(made.splice(0))
})

const names = (page: Page) => page.locator('[data-testid^="tank-name-"]')

/** The tank ids in the page's list, top to bottom. */
const pageIds = (page: Page) =>
  names(page).evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-testid')!.replace('tank-name-', ''))))


test.describe('as brewer1', () => {
  test.use({ storageState: authFile('brewer1') })

  test('P1: Add a tank; it is listed last and persists', async ({ page }) => {
    const name = shortTag('FV8')
    await page.goto('/brewery/production')
    await settingsItem(page, 'gantt-settings', 'gantt-setup-tanks')
    await expect(page).toHaveURL(/\/brewery\/production\/tanks$/)
    await page.getByTestId('tank-add').click()
    await page.getByTestId('tank-name').fill(name)
    await page.getByTestId('tank-kind').click()
    await page.getByTestId('tank-kind-unitank').click()
    await page.getByTestId('tank-capacity').fill('30')
    await page.getByTestId('tank-location').click()
    await page.getByTestId('tank-location-brewhouse').click()
    // D71: "last" means after every tank active before it was added: other
    // workers add tanks meanwhile, after it (as P3).
    const before = await activeTankIds()
    await page.getByTestId('tank-dialog').getByRole('button', { name: 'Save' }).click()
    await expect(page.getByTestId('tank-dialog')).toBeHidden()
    const saved = (await tanks()).find((t) => t.name === name)!
    made.push(saved.id)
    const lastOfBefore = async () => {
      await expect(page.getByTestId(`tank-name-${saved.id}`)).toHaveText(name)
      const shown = await pageIds(page)
      for (const id of before) expect(shown.indexOf(id)).toBeLessThan(shown.indexOf(saved.id))
    }
    await lastOfBefore()

    await page.reload()
    await lastOfBefore()
    expect(saved).toMatchObject({ kind: 'unitank', capacity_bbl: 30, location: 'brewhouse', retired_at: null })
    await expect(page.getByTestId(`tank-name-${saved.id}`).locator('..')).toContainText('Unitank · 30 bbl · Brewhouse')
  })

  test('P3: a duplicate name (any case) is refused inline', async ({ page }) => {
    await page.goto('/brewery/production/tanks')
    await page.getByTestId('tank-add').click()
    await page.getByTestId('tank-name').fill('fv1')
    await page.getByTestId('tank-capacity').fill('20')
    await page.getByTestId('tank-dialog').getByRole('button', { name: 'Save' }).click()
    await expect(page.getByTestId('tank-dialog')).toContainText('A tank named FV1 already exists.')
    await expect(page.getByTestId('tank-dialog')).toBeVisible()
    expect((await tanks()).filter((t) => t.name.toLowerCase() === 'fv1')).toHaveLength(1)
  })

  test('P5: Retire an empty tank; it leaves the list; Restore brings it back last', async ({ page }) => {
    const tank = await createTank(shortTag('FV9'))
    made.push(tank.id)
    await page.goto('/brewery/production/tanks')
    await page.getByTestId(`tank-retire-${tank.id}`).click()
    await expect(page.getByRole('dialog')).toContainText(`Retire ${tank.name}? It leaves the schedule. Batches that used it keep its name.`)
    await page.getByRole('dialog').getByRole('button', { name: 'Retire' }).click()
    await expect(page.getByTestId(`tank-name-${tank.id}`)).toHaveCount(0)

    await page.reload()
    await expect(page.getByTestId(`tank-name-${tank.id}`)).toHaveCount(0)
    await page.getByTestId('tanks-retired-toggle').click()
    await expect(page.getByTestId(`tank-retired-row-${tank.id}`)).toBeVisible()
    // "Last" means after every tank active before it came back: other tests
    // (and people, on DEV) may add tanks meanwhile, after it.
    const before = await activeTankIds()
    const restored = page.waitForResponse((r) => r.url().endsWith(`/api/production/tanks/${tank.id}/restore`))
    await page.getByTestId(`tank-restore-${tank.id}`).click()
    expect((await restored).status()).toBe(200)
    await expect(page.getByTestId(`tank-name-${tank.id}`)).toHaveText(tank.name)
    const shown = await names(page).evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')))
    const at = shown.indexOf(`tank-name-${tank.id}`)
    for (const id of before) expect(shown.indexOf(`tank-name-${id}`)).toBeLessThan(at)
    const after = await activeTankIds()
    for (const id of before) expect(after.indexOf(id)).toBeLessThan(after.indexOf(tank.id))
    expect((await tanks()).find((t) => t.id === tank.id)!.retired_at).toBeNull()
  })

  test('P4: Retire refused while steps are planned in the tank: the batches are listed', async ({ page }) => {
    // D47: a real batch planned in the tank (it was stubbed in D46).
    const tank = await createTank(shortTag('FV7 busy'))
    made.push(tank.id)
    const brand = await madeSchedule.brand('Fest')
    const batch = await madeSchedule.plan({ brand_id: brand.id, template: '[SEED] Standard ale', brew_on: addDays(today(), 3), tank_ids: [tank.id] })
    await page.goto('/brewery/production/tanks')
    await page.getByTestId(`tank-retire-${tank.id}`).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Retire' }).click()
    await expect(page.getByTestId('tanks-error')).toHaveText(said`Unfinished steps are planned in this tank: ${batch}. Move them first.`)
    await expect(page.getByTestId(`tank-name-${tank.id}`)).toBeVisible()
    // The batch goes first, then the tank can be retired (afterAll).
    await madeSchedule.cleanup()
  })
})

test.describe('P2: reorder', () => {
  // Tall enough for every tank row: the drag uses on-screen coordinates.
  test.use({ storageState: authFile('brewer1'), viewport: { width: 1280, height: 1400 } })

  test('the arrows and a drag move a tank; the order persists for brewer2 too', async ({ page, browser }) => {
    // D71: one reorder test at a time across workers (withTankOrderLock).
    await withTankOrderLock(() => reorderTest(page, browser))
  })
})

async function reorderTest(page: Page, browser: Browser) {
  const tank = await createTank(shortTag('FV8 order'))
  made.push(tank.id)
  // D71: other workers add and retire [TEST-TEMP] tanks meanwhile, so each
  // move is checked against this tank's neighbours when it was made (in the
  // order the page sent and the API saved), not an index in the whole list.
  const after = (ids: number[], a: number, b: number) => ids.indexOf(a) - ids.indexOf(b)

  // Up once with the arrow: it goes directly above the tank that was above it.
  let above = 0
  const up = await tankReorder(page, async () => {
    await page.goto('/brewery/production/tanks')
    await expect(page.getByTestId(`tank-name-${tank.id}`)).toHaveText(tank.name)
    const ids = await pageIds(page)
    expect(ids.indexOf(tank.id)).toBeGreaterThan(0)
    above = ids[ids.indexOf(tank.id) - 1]
    await page.getByTestId(`tanks-list-up-${tank.id}`).click()
  })
  expect(after(up.sent, above, tank.id)).toBe(1)
  expect(after(up.saved, above, tank.id)).toBe(1)
  await expect.poll(async () => after(await pageIds(page), above, tank.id)).toBe(1)

  // …then dragged by its handle above the first tank.
  let first = 0
  const drag = await tankReorder(page, async () => {
    if (first) await page.goto('/brewery/production/tanks') // a retry: a fresh list
    await expect(page.getByTestId(`tank-name-${tank.id}`)).toHaveText(tank.name)
    first = (await pageIds(page))[0]
    await dragAboveFirst(page, tank.id)
  })
  expect(drag.sent.slice(0, 2)).toEqual([tank.id, first])
  expect(drag.saved.slice(0, 2)).toEqual([tank.id, first])
  await expect(names(page).first()).toHaveText(tank.name)
  await expect.poll(async () => (await activeTankIds())[0]).toBe(tank.id)

  await page.reload()
  await expect(names(page).first()).toHaveText(tank.name)

  const other = await browser.newContext({ storageState: authFile('brewer2') })
  const page2 = await other.newPage()
  await page2.goto('/brewery/production/tanks')
  await expect(names(page2).first()).toHaveText(tank.name)
  await other.close()
  // Retired inside the lock: until then it's first in every worker's list.
  await retireTanks([made.splice(made.indexOf(tank.id), 1)[0]])
}

/** Drag the tank by its handle over the upper part of the first row: it lands above it. */
async function dragAboveFirst(page: Page, tankId: number) {
  // D71: every row on screen, however many tanks other workers have added meanwhile.
  const tall = await page.evaluate(() => document.documentElement.scrollHeight)
  const view = page.viewportSize()!
  if (tall > view.height) await page.setViewportSize({ width: view.width, height: tall + 100 })
  const handle = page.getByTestId(`tanks-list-handle-${tankId}`)
  const from = (await handle.boundingBox())!
  const top = (await page.locator('[data-testid^="tanks-list-row-"]').first().boundingBox())!
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(from.x + from.width / 2, from.y - 20, { steps: 5 })
  // Over the upper part of the first row: it lands above it.
  await page.mouse.move(from.x + from.width / 2, top.y + top.height / 4, { steps: 25 })
  // D70: dnd-kit has made room there before the drop (was a 150 ms pause):
  // during a drag it shifts the rows with transforms (the DOM order changes
  // only on the drop), so the top row's sortable wrapper moves down.
  const topRow = page.locator('[data-testid^="tanks-list-row-"]').first().locator('xpath=..')
  await expect
    .poll(() => topRow.evaluate((e) => new DOMMatrix(getComputedStyle(e).transform === 'none' ? '' : getComputedStyle(e).transform).m42))
    .toBeGreaterThan(0)
  await page.mouse.up()
}

test.describe('the Gantt and its Set up menu (D47)', () => {
  test.use({ storageState: authFile('brewer1') })

  test('Brewery → Production opens the Gantt; Set up reaches the setup pages; Batches follows Production', async ({ page }) => {
    const drawn = pageSchedules(page)
    await openBreweryNav(page, 'Production')
    await expect(page).toHaveURL(/\/brewery\/production$/)
    await expect(page.getByTestId('gantt')).toBeVisible()
    await expect(page.getByTestId('gantt-row-unassigned')).toBeVisible()
    // D66 §5.1 (at the gate, Matt): Batches is back in the nav, after Production (D47 had taken it out).
    await expect(page.locator('.MuiDrawer-paper:visible').getByText('Batches', { exact: true })).toHaveCount(1)

    // P1: the tanks in display order are the Gantt's rows, then Unassigned. D71: the
    // tanks of the schedule the page drew (other workers add and retire tanks meanwhile).
    const rows = page.locator('[data-testid^="gantt-row-"]')
    await expect(async () => {
      const active = (await drawn.latest()).tanks
      expect(await rows.evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')))).toEqual([...active.map((t) => `gantt-row-${t.id}`), 'gantt-row-unassigned'])
    }).toPass()

    for (const [item, url] of [
      ['gantt-setup-tanks', /\/tanks$/],
      ['gantt-setup-templates', /\/templates$/],
      ['gantt-setup-lists', /\/lists$/],
    ] as const) {
      await page.goto('/brewery/production')
      await settingsItem(page, 'gantt-settings', item)
      await expect(page).toHaveURL(url)
    }
  })
})
