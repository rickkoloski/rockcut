import { test, expect, type Page } from '@playwright/test'
import { authFile } from '../../config/test-env'
import { apiAs } from './helpers'
import { Made, addDays, batchOf, openGantt, stepOf, templateId, today, type SBatch } from './schedule'
import { NeedRecipes } from './need'
import { cleanupIngredients, expectNoSidewaysScroll, makeD65Ingredient, makeD65Lot, makeD65Product, makeHopLot, makeHopProduct } from '../ingredients/helpers'
import { doneActing, enterCode, firstName, retireCoded, staffWithCode, type Coded } from './device'

// D69 Stop 2 (spec §4, §5, §14 "The screen", "Additions", "Staff codes",
// "Two people"): the Fermentation screen at /brewery/batches/:id/fermentation.
//   * the screen: the header (title, Day N, the two black boxes, the status
//     chip), Targets open on desktop, the stages in order with Readings and
//     today's stage open (Now), a red name for what's due or overdue, a line
//     not on the Gantt; the batch page's Open Fermentation;
//   * additions: a group of two dry hops, each ticked with its lot and
//     amount; untick counts the Check down; ⋮ Change amount or lot… first;
//     one Check; the step stays open until the rest is in, then checks
//     itself off with "✓ All 2 added …"; ⋮ Correct and Un-check; + Add to the
//     Gantt; Remove from this batch; the Gantt's Check off with its lines
//     prompt (Open the Fermentation screen, Check all as planned); a moved PDH
//     takes its lines to its new day;
//   * staff codes on the brewhouse device (the boards' 5-minute session);
//   * two people on one batch (the 12 s live refresh), and the phone.
// Worker-safe (D71): each test's own [TEST-TEMP] products, lots, brand,
// recipe, batch and staff; clean-up by exact id (checks un-checked, then
// `Made.cleanup` un-checks the steps and deletes the batch).

const P = '/api/production'
const ALE = '[SEED] Standard ale'
const recipes = new NeedRecipes()
const made = new Made()
const coded: Coded[] = []

interface Check {
  id: number
  lock_version: number
  group_key: string | null
  amount: string
}
interface Line {
  key: string
  kind: string
  name: string
  day: number
  amount: string | null
  check: Check | null
}
interface Screen {
  day: number | null
  lines: Line[]
  steps: { id: number; name: string; day: number; state: string }[]
}

test.beforeEach(() => test.slow())
test.afterEach(async () => {
  // D74 (Stop 6c): a network error here (DEV gate 2: read ETIMEDOUT, ECONNRESET) skipped the cleanup
  // below, and the worker restarted without the ids, so the batch's steps stayed on the Brewery board
  // (Unfinished). The undo reads everything again, so it can run twice; the cleanup runs either way.
  const undo = async () => {
    const api = await apiAs('brewer1')
    for (const id of made.batches) {
      const res = await api.get(`${P}/batches/${id}/fermentation`)
      if (res.status() !== 200) continue
      for (const l of ((await res.json()).data as Screen).lines ?? []) {
        if (!l.check) continue
        const del = await api.delete(`${P}/fermentation_checks/${l.check.id}`, { data: { lock_version: l.check.lock_version } })
        expect(del.status(), await del.text()).toBe(200)
      }
    }
  }
  try {
    await undo().catch(undo)
  } finally {
    await made.cleanup()
    await recipes.cleanup()
    await cleanupIngredients()
    await retireCoded(coded.splice(0))
  }
})

const ok = async (res: Awaited<ReturnType<Awaited<ReturnType<typeof apiAs>>['get']>>, status = 200) => {
  expect(res.status(), await res.text()).toBe(status)
  return (await res.json()) as { data: unknown }
}

const url = (id: number) => `/brewery/batches/${id}/fermentation`
const screenOf = async (id: number) => (await ok(await (await apiAs('brewer1')).get(`${P}/batches/${id}/fermentation`))).data as Screen
const stage = (page: Page, id: string) => page.getByTestId(`ferm-stage-${id}`)
const group = (page: Page, day: number) => page.getByTestId(`ferm-group-${day}-dry_hop`)

/** QA fix 2 (GAP 1): the first Check reaches the API and saves; its answer never reaches the page. */
const dropFirstCheckAnswer = async (page: Page, batchId: number) => {
  let dropped = false
  await page.route(`**${P}/batches/${batchId}/fermentation/checks`, async (route) => {
    if (dropped || route.request().method() !== 'POST') return route.continue()
    dropped = true
    const res = await route.fetch()
    expect(res.status()).toBe(200)
    await route.abort('connectionreset')
  })
}

/**
 * A recipe with two dry hops on day 7 (2 lb and 1 lb a turn) and 5 lb of
 * dextrose in the fermenter on day 3; a batch on it in 2 turns brewed 7
 * days ago, Brew day checked off (No brew record: both turns count). The seed
 * ale's PDH is day 7 (today), so the hops are PDH's; no step on day 3.
 */
async function brewed(label: string): Promise<{ batch: SBatch; a: Line; b: Line; sugar: Line; pdh: number }> {
  const hopA = await makeHopProduct(`${label} A`)
  await makeHopLot(hopA, '30', 30, '12')
  const hopB = await makeHopProduct(`${label} B`)
  await makeHopLot(hopB, '30', 30, '9')
  const dextrose = await makeD65Product((await makeD65Ingredient(`${label} dextrose`, 'sugars')).id, 'Dry', 'lb')
  await makeD65Lot(dextrose, '50')
  const brand = await recipes.brand(label)
  const r = await recipes.recipe(brand.id, `${label} recipe`, [
    { section: 'hop_dry', ingredient_id: hopA.ingredient_id!, form: 'T90 Pellet', amount: 2, day: 7 },
    { section: 'hop_dry', ingredient_id: hopB.ingredient_id!, form: 'T90 Pellet', amount: 1, day: 7 },
    { section: 'sugar', product_id: dextrose.id, amount: 5, use: 'fermenter', day: 3 },
  ])
  const res = await ok(
    await (await apiAs('brewer1')).post(`${P}/batches`, {
      data: { brand_id: brand.id, template_id: await templateId(ALE), brew_on: addDays(today(), -7), volume_bbl: 14, tank_ids: [], recipe_version_id: r.v10, turns: 2 },
    }),
    201,
  )
  const planned = (res.data as { batches: SBatch[] }).batches[0]
  made.batches.push(planned.id)
  await made.checkOff(stepOf(planned, 'Brew day'), `69${Math.floor(Math.random() * 1e6)}`)
  const batch = await batchOf(planned.id)
  const s = await screenOf(batch.id)
  const hops = s.lines.filter((l) => l.kind === 'dry_hop')
  // A is 2 lb a turn (4 lb over 2 turns), B 1 lb (2 lb).
  const a = hops.find((l) => l.amount === '4')!
  const b = hops.find((l) => l !== a)!
  const sugar = s.lines.find((l) => l.kind === 'other')!
  return { batch, a, b, sugar, pdh: stepOf(batch, 'PDH').id }
}

async function openStage(page: Page, id: string) {
  if ((await stage(page, id).getAttribute('data-open')) !== 'true') await page.getByTestId(`ferm-stage-${id}-toggle`).click()
  await expect(stage(page, id)).toHaveAttribute('data-open', 'true')
}

async function menu(page: Page, key: string) {
  await page.getByTestId(`ferm-line-${key}-menu`).click()
  return page.getByTestId(`ferm-line-${key}-menu-list`).getByRole('menuitem')
}

const shot = (page: Page, name: string) => page.screenshot({ path: test.info().outputPath(`${name}.png`), fullPage: true })

test.describe('desktop (1440 × 900, brewer1)', () => {
  test.use({ storageState: authFile('brewer1'), viewport: { width: 1440, height: 900 } })

  test('the screen: from the batch page; header and boxes; Targets open; stages in order; Readings and today open; red names; Not on the Gantt', async ({ page }) => {
    const s = await brewed('D69 Screen')
    await page.goto(`/batches/${s.batch.id}`)
    await page.getByTestId('batch-page-fermentation').click()
    await expect(page).toHaveURL(new RegExp(`${url(s.batch.id)}$`))
    await expect(page.getByTestId('ferm-header')).toHaveAttribute('data-layout', 'desktop')
    await expect(page.getByTestId('ferm-title')).toContainText('· Fermentation')
    await expect(page.getByTestId('ferm-subtitle')).toContainText('Day 7')
    await expect(page.getByTestId('ferm-status')).toHaveText('Fermenting')
    await expect(page.getByTestId('ferm-box-today-label')).toContainText('DAY 7')
    await expect(page.getByTestId('ferm-box-today-value')).toHaveText('PDH due today')
    await expect(page.getByTestId('ferm-box-today-sub')).toHaveText(/ 4 · .* 2 lb$/)
    await expect(page.getByTestId('ferm-box-next-label')).toHaveText('NEXT')
    await expect(page.getByTestId('ferm-box-next-value')).toContainText('FDH · ')
    await expect(page.getByTestId('ferm-box-next-sub')).toHaveText('day 13 · in 6 days')
    // Targets open on desktop, with the three rows.
    await expect(page.getByTestId('ferm-targets')).toHaveAttribute('data-open', 'true')
    for (const row of ['brand', 'recipe', 'batch']) await expect(page.getByTestId(`ferm-targets-${row}`)).toBeVisible()

    const ids = await page.getByTestId('ferm-stages').getByRole('region').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')))
    expect(ids.slice(0, 5)).toEqual(['ferm-stage-log', 'ferm-stage-readings', 'ferm-stage-yeast', 'ferm-stage-day-3', 'ferm-stage-day-7'])
    expect(ids).toContain('ferm-stage-day-13')
    await expect(stage(page, 'readings')).toHaveAttribute('data-open', 'true')
    await expect(stage(page, 'day-7')).toHaveAttribute('data-open', 'true')
    await expect(stage(page, 'day-7')).toHaveAttribute('data-chip', 'now')
    await expect(stage(page, 'day-3')).toHaveAttribute('data-open', 'false')
    await expect(page.getByTestId('ferm-stage-day-7-summary')).toHaveText('Today · dry hop, 2 hops, 6 lb, to go')
    // Decision 27: due today and overdue are red (the name only); a later day isn't.
    await expect(stage(page, 'day-7')).toHaveAttribute('data-alert', 'true')
    await expect(stage(page, 'day-3')).toHaveAttribute('data-alert', 'true')
    await expect(stage(page, 'day-13')).not.toHaveAttribute('data-alert', 'true')
    await expect(page.getByTestId('ferm-stage-day-7-name')).toHaveCSS('color', 'rgb(211, 47, 47)')

    // The group: 2 turns × 2 lb with its lot; the step row on the Gantt.
    await expect(page.getByTestId('ferm-group-7-dry_hop-title')).toHaveText('Primary dry hop')
    // DEV fix 3 (gap 12): due today with its lot in the Warehouse, it says so, as the Gantt flag does.
    await expect(page.getByTestId(`ferm-line-${s.a.key}-detail`)).toHaveText('2 turns × 2 lb · 4 lb in the Warehouse, not ready to use')
    await expect(page.getByTestId(`ferm-line-${s.a.key}-amount-cell`)).toHaveText('4 lb')
    await expect(page.getByTestId(`ferm-line-${s.a.key}-tick`).getByRole('checkbox')).toBeChecked()
    await expect(page.getByTestId(`ferm-step-${s.pdh}-state`)).toHaveText('checks off with its lines')
    await expect(page.getByTestId('ferm-group-7-dry_hop-check')).toHaveText('Check all 2 · 6 lb')
    await shot(page, 'ferm-desktop')

    // L5: the day-3 dextrose is Not on the Gantt.
    await openStage(page, 'day-3')
    await expect(page.getByTestId('ferm-group-3-fermentables-not-on-gantt')).toHaveText('Not on the Gantt')
    await expect(page.getByTestId('ferm-group-3-fermentables-add-to-gantt')).toBeVisible()
  })

  test('additions: untick counts down, ⋮ Change first, one Check; the rest checks PDH off; ⋮ Correct and Un-check; Remove from this batch', async ({ page }) => {
    const s = await brewed('D69 Group')
    await page.goto(url(s.batch.id))
    await expect(group(page, 7)).toBeVisible()
    expect(await (await menu(page, s.a.key)).allTextContents()).toEqual(['Change amount or lot…', 'Remove from this batch'])
    await page.keyboard.press('Escape')
    await expect(page.getByTestId(`ferm-line-${s.a.key}-menu-list`).getByRole('menuitem')).toHaveCount(0)

    // Untick B: "Check 1 · 4 lb"; Change A to 3.5 lb first: "Check 1 · 3.5 lb".
    await page.getByTestId(`ferm-line-${s.b.key}-tick`).click()
    await expect(page.getByTestId('ferm-group-7-dry_hop-check')).toHaveText('Check 1 · 4 lb')
    await expect(page.getByTestId('ferm-group-7-dry_hop-hint')).toContainText('1 unticked: stays to do, still counts as need; the step stays open')
    await (await menu(page, s.a.key)).filter({ hasText: 'Change amount or lot…' }).click()
    await page.getByTestId('ferm-change-amount').fill('3.5')
    await page.getByTestId('ferm-change-save').click()
    await expect(page.getByTestId(`ferm-line-${s.a.key}-amount-cell`)).toHaveText('3.5 lb')
    await expect(page.getByTestId('ferm-group-7-dry_hop-check')).toHaveText('Check 1 · 3.5 lb')
    await page.getByTestId('ferm-group-7-dry_hop-check').click()
    await expect(page.getByTestId(`ferm-line-${s.a.key}-done`)).toBeVisible()
    await expect(page.getByTestId(`ferm-line-${s.a.key}-amount-cell`)).toHaveText('3.5 lb')
    await expect(page.getByTestId(`ferm-step-${s.pdh}`)).not.toHaveAttribute('data-state', 'done')
    await expect(page.getByTestId('ferm-group-7-dry_hop-check')).toHaveText('Check 1 · 2 lb')

    // The rest: PDH checks itself off; "✓ All 2 added …".
    await page.getByTestId('ferm-group-7-dry_hop-check').click()
    await expect(page.getByTestId(`ferm-step-${s.pdh}`)).toHaveAttribute('data-state', 'done')
    await expect(page.getByTestId(`ferm-step-${s.pdh}-state`)).toContainText('✓ Checked off')
    await expect(page.getByTestId('ferm-stage-day-7')).not.toHaveAttribute('data-alert', 'true')

    // ⋮ on a checked line: Correct and Un-check.
    expect(await (await menu(page, s.a.key)).allTextContents()).toEqual(['Correct amount, lot, or time added…', 'Un-check'])
    await page.keyboard.press('Escape')
    await expect(page.getByTestId(`ferm-line-${s.a.key}-menu-list`).getByRole('menuitem')).toHaveCount(0)
    await (await menu(page, s.a.key)).filter({ hasText: 'Correct' }).click()
    await expect(page.getByTestId('turn-correct-added-at')).toHaveValue(new RegExp(`^${today()} \\d\\d:\\d\\d$`))
    await page.getByTestId('turn-correct-amount').fill('4')
    await page.getByTestId('turn-correct-save').click()
    await expect(page.getByTestId('turn-correct-dialog')).toBeHidden()
    await expect(page.getByTestId(`ferm-line-${s.a.key}-amount-cell`)).toHaveText('4 lb')

    await (await menu(page, s.b.key)).filter({ hasText: 'Un-check' }).click()
    await page.getByTestId('ferm-uncheck-confirm').getByRole('button', { name: 'Un-check' }).click()
    await expect(page.getByTestId(`ferm-line-${s.b.key}-tick`)).toBeVisible()
    await expect(page.getByTestId(`ferm-step-${s.pdh}`)).not.toHaveAttribute('data-state', 'done')

    // Remove from this batch: B goes, PDH has nothing left to do and checks itself off.
    await (await menu(page, s.b.key)).filter({ hasText: 'Remove from this batch' }).click()
    await page.getByTestId('ferm-remove-confirm').getByRole('button', { name: 'Remove' }).click()
    await expect(page.getByTestId(`ferm-line-${s.b.key}`)).toHaveCount(0)
    await expect(page.getByTestId('ferm-banner')).toContainText('Removed')
    await expect(page.getByTestId('ferm-group-7-dry_hop-count')).toHaveText('1 hop · 4 lb')
    await expect(page.getByTestId(`ferm-step-${s.pdh}`)).toHaveAttribute('data-state', 'done')
  })

  // QA fix 1 (GAP 1): the specs above checked one line per Check; a group of 2 sent one client_id for both (500).
  test('QA fix 1: a group Check of 2 checks both in one press; PDH checks itself off', async ({ page }) => {
    const s = await brewed('D69 Group2')
    await page.goto(url(s.batch.id))
    const check = page.getByTestId('ferm-group-7-dry_hop-check')
    await expect(check).toHaveText('Check all 2 · 6 lb')
    await check.click()
    await expect(page.getByTestId('ferm-group-7-dry_hop-done')).toContainText('✓ All 2 added')
    await expect(page.getByTestId(`ferm-step-${s.pdh}`)).toHaveAttribute('data-state', 'done')
    const after = await screenOf(s.batch.id)
    expect(after.lines.filter((l) => l.kind === 'dry_hop' && l.check).length).toBe(2)
  })

  // QA fix 2 (GAP 20): two tabs correct one line; the second's 409 names the first's correction and its dialog shows what is stored.
  test('QA fix 2: two tabs correct one line: the 409 names the correction just made; the dialog shows the stored amount', async ({ page, browser }) => {
    const s = await brewed('D69 Two tabs')
    await ok(await (await apiAs('brewer1')).post(`${P}/batches/${s.batch.id}/fermentation/checks`, { data: { lines: [{ key: s.a.key }], client_id: `d69-tabs-${Date.now()}` } }))
    const ctx = await browser.newContext({ storageState: authFile('brewer1'), viewport: { width: 1440, height: 900 } })
    const other = await ctx.newPage()
    for (const p of [page, other]) {
      await p.goto(url(s.batch.id))
      await (await menu(p, s.a.key)).filter({ hasText: 'Correct' }).click()
      await expect(p.getByTestId('turn-correct-dialog')).toBeVisible()
    }
    await page.getByTestId('turn-correct-amount').fill('2.5')
    await page.getByTestId('turn-correct-save').click()
    await expect(page.getByTestId('turn-correct-dialog')).toBeHidden()

    await other.getByTestId('turn-correct-amount').fill('4')
    await other.getByTestId('turn-correct-save').click()
    await expect(other.getByTestId('turn-correct-error')).toHaveText(/ changed this line to 2\.5 lb at \d\d:\d\d\. It shows what it is now\.$/)
    await expect(other.getByTestId('turn-correct-dialog')).toContainText('Checked: ✓ 2.5 lb')
    await ctx.close()
    expect((await screenOf(s.batch.id)).lines.find((l) => l.key === s.a.key)!.check).toMatchObject({ amount: '2.5' })
  })

  // QA fix 2 (GAP 1, 17): the first answer is lost after the API saved; Check again (the same client_id) is answered as saved.
  test('QA fix 2: a group Check whose answer is lost: Check again shows ✓, nothing twice', async ({ page }) => {
    const s = await brewed('D69 Group lost')
    await dropFirstCheckAnswer(page, s.batch.id)
    await page.goto(url(s.batch.id))
    const check = page.getByTestId('ferm-group-7-dry_hop-check')
    await check.click()
    await expect(page.getByTestId('ferm-group-7-dry_hop-error')).toHaveText('Not saved · Retry')
    await check.click()
    await expect(page.getByTestId('ferm-group-7-dry_hop-done')).toContainText('✓ All 2 added')
    await expect(page.getByTestId('ferm-group-7-dry_hop-error')).toHaveCount(0)
    await expect(page.getByText('Something went wrong')).toHaveCount(0)
    const after = await screenOf(s.batch.id)
    expect(after.lines.filter((l) => l.kind === 'dry_hop' && l.check).length).toBe(2)
    expect(new Set(after.lines.filter((l) => l.kind === 'dry_hop').map((l) => l.check!.group_key)).size).toBe(1)
  })

  test('Not on the Gantt: checkable as it is; + Add to the Gantt adds an Addition step that day', async ({ page }) => {
    const s = await brewed('D69 NotOnGantt')
    await page.goto(url(s.batch.id))
    await openStage(page, 'day-3')
    const g = 'ferm-group-3-fermentables'
    await expect(page.getByTestId(`${g}-check`)).toHaveText('Check 1 · 10 lb')
    await page.getByTestId(`${g}-check`).click()
    await expect(page.getByTestId(`${g}-done`)).toContainText('✓ Added')
    await expect(stage(page, 'day-3')).not.toHaveAttribute('data-alert', 'true')

    await page.getByTestId(`${g}-add-to-gantt`).click()
    await expect(page.getByTestId('ferm-add-to-gantt-confirm')).toContainText('Adds an Addition step on')
    await page.getByTestId('ferm-add-to-gantt-confirm').getByRole('button', { name: 'Add' }).click()
    await expect(page.getByTestId('ferm-banner')).toContainText('added to the Gantt')
    await expect(page.getByTestId(`${g}-not-on-gantt`)).toHaveCount(0)
    const after = await screenOf(s.batch.id)
    const added = after.steps.find((x) => x.day === 3)!
    expect(added.name).toMatch(/^Addition/)
    await expect(page.getByTestId(`ferm-step-${added.id}`)).toBeVisible()
  })

  test('the Gantt: PDH asks; Open the Fermentation screen goes there, nothing checked; Check all as planned checks both', async ({ page }) => {
    const s = await brewed('D69 Gantt')
    const checkOff = async () => {
      await openGantt(page)
      const dot = page.getByTestId(`gantt-step-${s.pdh}`)
      await dot.scrollIntoViewIfNeeded()
      await dot.click()
      await expect(page.getByTestId('step-dialog')).toBeVisible()
      await page.getByTestId('step-done-on').fill(today())
      await page.getByTestId('step-check-off').click()
      await expect(page.getByTestId('ferm-lines-prompt')).toBeVisible()
    }
    await checkOff()
    await page.getByTestId('ferm-lines-open-screen').click()
    await expect(page).toHaveURL(new RegExp(`${url(s.batch.id)}$`))
    await expect(page.getByTestId(`ferm-line-${s.a.key}-tick`)).toBeVisible()
    expect((await screenOf(s.batch.id)).steps.find((x) => x.id === s.pdh)!.state).toBe('due')

    await checkOff()
    await page.getByTestId('ferm-lines-all').click()
    await expect(page.getByTestId('ferm-lines-prompt')).toBeHidden()
    await expect.poll(async () => (await screenOf(s.batch.id)).lines.filter((l) => l.kind === 'dry_hop' && l.check).length).toBe(2)
    await page.goto(url(s.batch.id))
    await expect(page.getByTestId('ferm-group-7-dry_hop-done')).toContainText('✓ All 2 added')
  })

  test('a moved PDH takes its lines to its new day (L2)', async ({ page }) => {
    const s = await brewed('D69 Moved')
    await ok(await (await apiAs('brewer1')).post(`${P}/steps/move`, { data: { ids: [s.pdh], days: 2, answer: 'move_only' } }))
    await page.goto(url(s.batch.id))
    await expect(stage(page, 'day-7')).toHaveCount(0)
    await openStage(page, 'day-9')
    await expect(group(page, 9)).toBeVisible()
    await expect(page.getByTestId('ferm-stage-day-9-summary')).toContainText('dry hop, 2 hops, 6 lb, to go')
    await expect(stage(page, 'day-9')).not.toHaveAttribute('data-alert', 'true')
    await expect(page.getByTestId('ferm-box-today-value')).not.toHaveText('PDH due today')
  })

  test('before Brew day: not yet; a Taproom person is sent Home', async ({ page, browser }) => {
    const brand = await made.brand('D69 Planned')
    const b = await made.plan({ brand_id: brand.id, template: ALE, brew_on: addDays(today(), 3) })
    await page.goto(url(b.id))
    await expect(page.getByTestId('ferm-not-yet')).toContainText('opens once Brew day is checked off')
    const ctx = await browser.newContext({ storageState: authFile('bartender1') })
    const other = await ctx.newPage()
    await other.goto(url(b.id))
    await expect(other).toHaveURL(/\/$/)
    await ctx.close()
  })
})

test.describe('tablet (800 × 1154, the brewhouse device)', () => {
  test.use({ storageState: authFile('breweryDevice'), viewport: { width: 800, height: 1154 } })

  test('staff codes: Check asks for a code; Acting as … · Done; the next write within 5 minutes doesn’t ask; Done ends it', async ({ page }) => {
    const s = await brewed('D69 Device')
    const staff = await staffWithCode('D69 Ferm')
    coded.push(staff)
    await page.goto(url(s.batch.id))
    await expect(page.getByTestId('ferm-header')).toHaveAttribute('data-layout', 'tablet')
    await expect(page.getByTestId('ferm-targets')).toHaveAttribute('data-open', 'false')
    await expect(page.getByTestId(`ferm-line-${s.a.key}`)).toHaveAttribute('data-form', 'row-lot-under')
    await expect(page.getByTestId('ferm-stage-day-7-summary')).toContainText('Check asks for a staff code')
    const check = page.getByTestId('ferm-group-7-dry_hop-check')
    expect((await check.boundingBox())!.height).toBeGreaterThanOrEqual(48)
    await shot(page, 'ferm-tablet')

    await page.getByTestId(`ferm-line-${s.b.key}-tick`).click()
    await check.click()
    await enterCode(page, staff.code)
    await expect(page.getByTestId(`ferm-line-${s.a.key}-done`)).toBeVisible()
    await expect(page.getByTestId('acting-banner')).toContainText(firstName(staff))
    // The next write in the session asks nothing.
    await page.getByTestId('ferm-group-7-dry_hop-check').click()
    await expect(page.getByTestId('acting-code-dialog')).toHaveCount(0)
    await expect(page.getByTestId('ferm-group-7-dry_hop-done')).toContainText('✓ All 2 added')
    // Two Checks: no shared time or person on the done line; each check is the staff member's, on the device.
    const raw = (await ok(await (await apiAs('brewer1')).get(`${P}/batches/${s.batch.id}/fermentation`))).data as { lines: { kind: string; check: { by: { name: string } | null; device: string | null } | null }[] }
    for (const l of raw.lines.filter((x) => x.kind === 'dry_hop')) expect([l.check?.by?.name, l.check?.device != null]).toEqual([staff.person.name, true])
    await doneActing(page)
    await openStage(page, 'day-3')
    await page.getByTestId('ferm-group-3-fermentables-check').click()
    await expect(page.getByTestId('acting-code-dialog')).toBeVisible()
    await page.getByTestId('acting-cancel').click()
    await expect(page.getByTestId('ferm-group-3-fermentables-check')).toBeEnabled()
  })
  // QA fix 2 (GAP 1): the device's group Check with its answer lost, then Check again with the held code.
  test('QA fix 2: the device: a group Check whose answer is lost, Check again shows ✓', async ({ page }) => {
    const s = await brewed('D69 Device lost')
    const staff = await staffWithCode('D69 Ferm lost')
    coded.push(staff)
    await dropFirstCheckAnswer(page, s.batch.id)
    await page.goto(url(s.batch.id))
    const check = page.getByTestId('ferm-group-7-dry_hop-check')
    await check.click()
    await enterCode(page, staff.code)
    await expect(page.getByTestId('ferm-group-7-dry_hop-error')).toHaveText('Not saved · Retry')
    await check.click()
    // A write with no answer never confirmed the code, so the device asks for it again.
    await enterCode(page, staff.code)
    await expect(page.getByTestId('ferm-group-7-dry_hop-done')).toContainText('✓ All 2 added')
    await expect(page.getByText('Something went wrong')).toHaveCount(0)
    const after = await screenOf(s.batch.id)
    expect(after.lines.filter((l) => l.kind === 'dry_hop' && l.check).length).toBe(2)
    await doneActing(page)
  })

  // QA fix 3 (GAP 22): the device's single-line Check (day 3's dextrose) with its answer lost, then Check again: no "Not saved" left.
  test('QA fix 3: the device: a single-line Check whose answer is lost, Check again shows ✓ and no Not saved', async ({ page }) => {
    const s = await brewed('D69 Device lost one')
    const staff = await staffWithCode('D69 Ferm lost one')
    coded.push(staff)
    await dropFirstCheckAnswer(page, s.batch.id)
    await page.goto(url(s.batch.id))
    await openStage(page, 'day-3')
    const g = 'ferm-group-3-fermentables'
    const check = page.getByTestId(`${g}-check`)
    await expect(check).toHaveText('Check 1 · 10 lb')
    await check.click()
    await enterCode(page, staff.code)
    await expect(page.getByTestId(`${g}-error`)).toHaveText('Not saved · Retry')
    await check.click()
    await enterCode(page, staff.code)
    await expect(page.getByTestId(`${g}-done`)).toContainText('✓ Added')
    await expect(stage(page, 'day-3')).not.toContainText('Not saved')
    // Past the 12 s live refresh, still nothing stale.
    await page.waitForTimeout(13_000) // eslint-disable-line playwright/no-wait-for-timeout -- the live refresh's 12 s, QA's "20 s later"
    await expect(stage(page, 'day-3')).not.toContainText('Not saved')
    await expect(page.getByText('Something went wrong')).toHaveCount(0)
    const after = await screenOf(s.batch.id)
    expect(after.lines.filter((l) => l.kind === 'other' && l.check).length).toBe(1)
    await doneActing(page)
  })

  // QA fix 3 (GAP 22): the answer is lost and the live refresh shows the line ✓ (it saved) before anyone retries:
  // the Check button is gone, so nothing would ever clear "Not saved · Retry" but a reload.
  test('QA fix 3: the device: a single-line Check whose answer is lost, then the live refresh shows ✓: no Not saved', async ({ page }) => {
    const s = await brewed('D69 Device lost refresh')
    const staff = await staffWithCode('D69 Ferm lost refresh')
    coded.push(staff)
    await dropFirstCheckAnswer(page, s.batch.id)
    await page.goto(url(s.batch.id))
    await openStage(page, 'day-3')
    const g = 'ferm-group-3-fermentables'
    await page.getByTestId(`${g}-check`).click()
    await enterCode(page, staff.code)
    await expect(page.getByTestId(`${g}-error`)).toHaveText('Not saved · Retry')
    // The 12 s live refresh brings the stored check.
    await expect(page.getByTestId(`${g}-done`)).toContainText('✓ Added', { timeout: 20_000 })
    await expect(page.getByTestId(`${g}-check`)).toHaveCount(0)
    await expect(stage(page, 'day-3')).not.toContainText('Not saved')
    expect((await screenOf(s.batch.id)).lines.filter((l) => l.kind === 'other' && l.check).length).toBe(1)
    // No "Acting as" to end: a write with no answer never confirmed the code.
    await expect(page.getByTestId('acting-banner')).toHaveCount(0)
  })

  // QA fix 1 (GAP 1, GAP 2): a group Check of 2 with a staff code; the code prompt and the dialogs' fields are 48 px.
  test('QA fix 1: a group Check of 2 with a staff code; the staff-code prompt and the reading dialog are 48 px targets', async ({ page }) => {
    const s = await brewed('D69 Device group')
    const staff = await staffWithCode('D69 Ferm group')
    coded.push(staff)
    await page.goto(url(s.batch.id))
    const check = page.getByTestId('ferm-group-7-dry_hop-check')
    await expect(check).toHaveText('Check all 2 · 6 lb')
    await check.click()
    await expect(page.getByTestId('acting-code-dialog')).toBeVisible()
    for (const id of ['acting-cancel', 'acting-submit', 'acting-staff-code']) {
      expect((await page.getByTestId(id).boundingBox())!.height, id).toBeGreaterThanOrEqual(48)
    }
    await enterCode(page, staff.code)
    await expect(page.getByTestId('ferm-group-7-dry_hop-done')).toContainText('✓ All 2 added')
    await expect(page.getByTestId(`ferm-step-${s.pdh}`)).toHaveAttribute('data-state', 'done')

    await page.getByTestId('ferm-add-reading').click()
    for (const id of ['ferm-reading-gravity', 'ferm-reading-temp', 'ferm-reading-ph', 'ferm-reading-at', 'ferm-reading-save']) {
      expect((await page.getByTestId(id).boundingBox())!.height, id).toBeGreaterThanOrEqual(48)
    }
    await page.keyboard.press('Escape')
    await doneActing(page)
  })
})

test.describe('phone (360 × 780) and two people', () => {
  test.use({ storageState: authFile('brewer1'), viewport: { width: 360, height: 780 } })

  test('the phone: stacked header, the boxes side by side, Targets sideways, lines as cards, no sideways scroll', async ({ page }) => {
    const s = await brewed('D69 Phone')
    await page.goto(url(s.batch.id))
    await expect(page.getByTestId('ferm-header')).toHaveAttribute('data-layout', 'phone')
    await expect(page.getByTestId('ferm-box-today-value')).toHaveText('PDH due today')
    await expect(page.getByTestId('ferm-box-today-sub')).toHaveText('2 hops · 6 lb')
    await expect(page.getByTestId('ferm-box-next-value')).toHaveText(/^FDH \d+\/\d+$/)
    await expect(page.getByTestId('ferm-box-next-sub')).toHaveText('in 6 days')
    const [t, n] = [await page.getByTestId('ferm-box-today').boundingBox(), await page.getByTestId('ferm-box-next').boundingBox()]
    expect(Math.abs(t!.y - n!.y)).toBeLessThan(2)
    await expect(page.getByTestId(`ferm-line-${s.a.key}`)).toHaveAttribute('data-form', 'card')
    // The Check's words fit (full width under Added at); the title doesn't overflow.
    const check = page.getByTestId('ferm-group-7-dry_hop-check')
    await expect(check).toHaveText('Check all 2 · 6 lb')
    expect(await check.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true)
    await expect(page.getByTestId('ferm-subtitle')).toHaveText(/^Fermentation · Day 7 /)
    await page.getByTestId('ferm-targets-toggle').click()
    await expect(page.getByTestId('ferm-targets-row-og')).toBeVisible()
    await expectNoSidewaysScroll(page)
    await shot(page, 'ferm-phone')
  })

  test('two people: another person’s Check shows within the live refresh; an open dialog holds it until closed', async ({ page }) => {
    const s = await brewed('D69 Two')
    await page.goto(url(s.batch.id))
    await expect(page.getByTestId(`ferm-line-${s.a.key}-tick`)).toBeVisible()
    // brewer1 opens Change on B; brewer2 checks A meanwhile.
    await (await menu(page, s.b.key)).filter({ hasText: 'Change amount or lot…' }).click()
    await expect(page.getByTestId('ferm-change-dialog')).toBeVisible()
    await ok(await (await apiAs('brewer2')).post(`${P}/batches/${s.batch.id}/fermentation/checks`, { data: { lines: [{ key: s.a.key }], client_id: `d69-two-${Date.now()}` } }))
    await page.waitForResponse((r) => r.url().endsWith(`/batches/${s.batch.id}/fermentation`) && r.request().method() === 'GET', { timeout: 20_000 })
    await expect(page.getByTestId(`ferm-line-${s.a.key}-tick`)).toBeVisible()
    await page.getByTestId('ferm-change-cancel').click()
    await expect(page.getByTestId(`ferm-line-${s.a.key}-done`)).toBeVisible({ timeout: 20_000 })
    await expect(page.getByTestId(`ferm-line-${s.b.key}-tick`)).toBeVisible()
  })
})
