import { test, expect, type Page } from '@playwright/test'
import { authFile } from '../../config/test-env'
import { apiAs } from './helpers'
import { addDays, batchOf, clearTooltips, Made, stepOf, today } from './schedule'
import { getBoard, openBoard, type ApiCard } from '../brewery/taskBoardHelpers'

// D66 spec §5.1, "Added at the gate" (Matt, 2026-12-16), every entry point:
//   * Brewery → Batches in the nav after Production (people and the
//     brewhouse device; the Taproom tablet has no Brewery heading);
//   * the turn screen's batch number and the Gantt batch dialog's "Open batch
//     page" link to the batch page (4989's last item);
//   * Brew on the Gantt batch dialog and on the board's brew-day card, on the
//     brew day and the day before or after, never two days off; it opens the
//     next turn with Start open;
//   * Brewery → Dashboard's Brew card: today's batch, then every other batch
//     with turns left; the brewhouse device sees it (Start still asks a code
//     when saved, never here: these tests cancel Start).
// Worker-safe (D71): the brands (no recipe: one turn), tanks and planned
// batches are the test's own [TEST-TEMP] ones; no turn is started, so
// `Made.cleanup` deletes them.

const ALE = '[SEED] Standard ale'
const made = new Made()
test.afterEach(() => made.cleanup())
test.beforeEach(() => test.slow())

/** A [TEST-TEMP] recipe-less batch in its own tank, brewed `brewIn` days from today. */
async function planned(label: string, brewIn: number) {
  const tank = await made.tank('FV66E')
  const brand = await made.brand(label)
  const b = await made.plan({ brand_id: brand.id, template: ALE, brew_on: addDays(today(), brewIn), tank_ids: [tank.id] })
  return { id: b.id, brand }
}

const nav = (page: Page) => page.locator('.MuiDrawer-paper').filter({ visible: true })

/** The Brewery heading's items, from the Gantt (its page, so the heading is open). */
async function breweryItems(page: Page): Promise<string[]> {
  await page.goto('/brewery/production')
  await expect(page.getByTestId('gantt-inner')).toBeVisible()
  await expect(nav(page).getByRole('button', { name: 'Production', exact: true })).toBeVisible()
  return nav(page).getByRole('button').allInnerTexts()
}

/** The Start dialog opened by itself on turn 1; cancelled, so nothing starts. */
async function startOpenOnTurn1(page: Page, id: number) {
  await expect(page).toHaveURL(new RegExp(`/batches/${id}/turns/1$`))
  await expect(page.getByTestId('turn-start-dialog')).toBeVisible()
  await page.getByTestId('turn-start-cancel').click()
  await expect(page.getByTestId('turn-start-dialog')).toHaveCount(0)
  await expect(page.getByTestId('turn-status')).toHaveText('Not started')
}

async function openBatchDialog(page: Page, id: number) {
  await page.goto('/brewery/production')
  await expect(page.getByTestId('gantt-inner')).toBeVisible()
  await clearTooltips(page)
  await page.getByTestId(`gantt-bar-${id}-0`).click()
  await expect(page.getByTestId('batch-dialog')).toBeVisible()
}

/** The board's card for the batch's Brew day (today's column). */
async function brewCard(id: number): Promise<ApiCard> {
  const stepId = stepOf(await batchOf(id), 'Brew day').id
  const t = today()
  const board = await getBoard(await apiAs('brewer1'), addDays(t, -3), addDays(t, 3))
  const hit = board.days.flatMap((d) => d.cards).find((c) => c.production?.step_id === stepId)
  expect(hit, 'the Brew day task').toBeTruthy()
  return hit!
}

test.describe('people (brewer1)', () => {
  test.use({ storageState: authFile('brewer1'), viewport: { width: 1440, height: 1000 } })

  test('Brewery → Batches after Production opens the list', async ({ page }) => {
    const items = await breweryItems(page)
    expect(items.indexOf('Batches')).toBe(items.indexOf('Production') + 1)
    await nav(page).getByRole('button', { name: 'Batches', exact: true }).click()
    await expect(page).toHaveURL(/\/batches$/)
  })

  test('the Gantt batch dialog: Brew on the brew day opens turn 1 with Start open; the batch number and "Open batch page" open the batch page', async ({ page }) => {
    const b = await planned('D66 Brew now', 0)
    await openBatchDialog(page, b.id)
    await page.getByTestId('batch-dialog-brew').click()
    await startOpenOnTurn1(page, b.id)

    await page.getByTestId('turn-batch-link').click()
    await expect(page).toHaveURL(new RegExp(`/batches/${b.id}$`))

    await openBatchDialog(page, b.id)
    await page.getByTestId('batch-dialog-open-page').click()
    await expect(page).toHaveURL(new RegExp(`/batches/${b.id}$`))
  })

  test('± 1 day: Brew is offered the day before and the day after the brew day, not two days off', async ({ page }) => {
    const before = await planned('D66 Brew tomorrow', 1)
    const after = await planned('D66 Brew yesterday', -1)
    const far = await planned('D66 Brew in 2', 2)
    for (const [b, offered] of [[before, true], [after, true], [far, false]] as const) {
      await openBatchDialog(page, b.id)
      await expect(page.getByTestId('batch-dialog-open-page')).toBeVisible()
      await expect(page.getByTestId('batch-dialog-brew')).toHaveCount(offered ? 1 : 0)
      await page.getByTestId('batch-dialog-close').click()
    }
  })

  test("the board's brew-day card: Brew opens turn 1 with Start open; tapping the card still opens its menu", async ({ page }) => {
    await (await apiAs('brewer1')).put('/api/me/show_planned_batches', { data: { show_planned_batches: true } })
    const b = await planned('D66 Brew card', 0)
    const c = await brewCard(b.id)
    const key = `${c.id}:${c.due_on}`
    const t = today()
    await openBoard(page, { from: addDays(t, -3), to: addDays(t, 3) })
    await page.getByTestId(`task-${key}`).click()
    await expect(page.getByTestId('task-menu-brew-turn-1')).toBeVisible()
    await page.keyboard.press('Escape')
    await page.getByTestId(`task-brew-${key}`).click()
    await startOpenOnTurn1(page, b.id)
  })

  test("Brewery → Dashboard's Brew card: today's batch, and a later one in the list; each opens its turn 1 with Start open", async ({ page }) => {
    const now = await planned('D66 Dash today', 0)
    const later = await planned('D66 Dash later', 5)
    await page.goto('/brewery')
    const card = page.getByTestId('brew-card')
    await expect(card.getByTestId(`brew-card-today-${now.id}`)).toContainText('Turn 1 of 1')
    await expect(card.getByTestId(`brew-card-today-${later.id}`)).toHaveCount(0)
    await card.getByTestId(`brew-card-other-${later.id}`).click()
    await startOpenOnTurn1(page, later.id)

    await page.goBack()
    await page.getByTestId(`brew-card-brew-${now.id}`).click()
    await startOpenOnTurn1(page, now.id)
  })
})

test.describe('the brewhouse device', () => {
  test.use({ storageState: authFile('breweryDevice'), viewport: { width: 1280, height: 800 } })

  test('Dashboard and Batches in its nav; the Brew card opens Start; the batch number opens the batch page; Batches lists', async ({ page }) => {
    const b = await planned('D66 Device brew', 0)
    const items = await breweryItems(page)
    expect(items).toContain('Dashboard')
    expect(items.indexOf('Batches')).toBe(items.indexOf('Production') + 1)

    await nav(page).getByRole('button', { name: 'Dashboard', exact: true }).click()
    await expect(page).toHaveURL(/\/brewery$/)
    await page.getByTestId(`brew-card-brew-${b.id}`).click()
    await startOpenOnTurn1(page, b.id)
    await page.getByTestId('turn-batch-link').click()
    await expect(page).toHaveURL(new RegExp(`/batches/${b.id}$`))
    await expect(page.getByTestId('batch-page-delete')).toHaveCount(0)

    await nav(page).getByRole('button', { name: 'Batches', exact: true }).click()
    await expect(page).toHaveURL(/\/batches$/)
    await expect(page.getByRole('grid')).toBeVisible()
    // Local QA gap 9: view only, so no Add Batch (POST /api/batches is 403 on a device).
    await expect(page.getByTestId('batches-add-button')).toHaveCount(0)
  })
})

test.describe('the Taproom tablet', () => {
  test.use({ storageState: authFile('taproomDevice') })

  test('no Brewery heading, so no Batches or Dashboard', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByTestId('device-chip')).toBeVisible()
    for (const name of ['Brewery', 'Batches', 'Dashboard']) await expect(nav(page).getByRole('button', { name, exact: true })).toHaveCount(0)
  })
})
