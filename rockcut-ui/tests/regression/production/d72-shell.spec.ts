import { test, expect, type Page } from '@playwright/test'
import { authFile } from '../../config/test-env'
import { apiAs } from './helpers'
import { today, templateId } from './schedule'
import { NeedRecipes } from './need'
import { cleanupIngredients, expectNoSidewaysScroll, makeHopLot, makeHopProduct, makeLot, makeProduct } from '../ingredients/helpers'
import { lineAction, openTurnStages, stage, stageOrder } from './turn'
import { retireCoded, staffWithCode } from './device'

// D72 Stop 1 (spec §4.1–4.3, §9; L1, L2, L11, L12): the turn screen's shell.
//   * the layout by width: desktop (1440 × 900), tablet (D72 decision 37:
//     800 × 1154 in portrait and 1154 × 800 in landscape, a two-row header),
//     phone (360 × 780); the header's controls reachable and nothing
//     scrolling sideways (but the kettle-fill grid on a phone);
//   * the stages in order, the Now chip and which start open on a turn not
//     started, in progress and finished; opens and closes kept across a
//     reload (the browser session);
//   * Targets open on desktop, closed on the tablet and the phone (the phone's
//     table sideways), kept across a reload;
//   * the Turn log newest first;
//   * the live refresh never overwrites typing; "also here" with two people.
// Worker-safe (D71): the test's own [TEST-TEMP] products, lots, brands,
// recipes and batches; clean-up by exact id (checks un-checked, readings
// cleared, starts undone by a Brewery manager, then the batches deleted).

const P = '/api/production'
const ALE = '[SEED] Standard ale'
const recipes = new NeedRecipes()
const batches: number[] = []

interface Check {
  id: number
  lock_version: number
}
interface Screen {
  turn: { status: string; lock_version: number }
  lines: { id: number | null; check: Check | null }[]
  salts: { check: Check | null }[]
  readings: Record<string, { lock_version: number; value: string | null }>
  history: { id: number; text?: string | null }[]
  also_here?: { id: number; name: string; kind: string }[]
}

test.beforeEach(() => test.slow())
test.afterEach(async () => {
  const api = await apiAs('brewer1')
  const mgr = await apiAs('breweryMgr')
  for (const id of batches.splice(0)) {
    for (const n of [2, 1]) {
      const res = await api.get(`${P}/batches/${id}/turns/${n}`)
      if (res.status() !== 200) continue
      const screen = (await res.json()).data as Screen
      for (const l of [...screen.lines, ...screen.salts]) {
        if (!l.check) continue
        const del = await api.delete(`${P}/turn_checks/${l.check.id}`, { data: { lock_version: l.check.lock_version } })
        expect(del.status(), await del.text()).toBe(200)
      }
      for (const [key, r] of Object.entries(screen.readings)) {
        const del = await api.delete(`${P}/batches/${id}/turns/${n}/readings/${key}`, { data: { lock_version: r.lock_version } })
        expect(del.status(), await del.text()).toBe(200)
      }
      if (screen.turn.status === 'not_started') continue
      const again = ((await (await api.get(`${P}/batches/${id}/turns/${n}`)).json()).data as Screen).turn
      const undo = await mgr.post(`${P}/batches/${id}/turns/${n}/undo_start`, { data: { lock_version: again.lock_version } })
      expect(undo.status(), await undo.text()).toBe(200)
    }
    const del = await api.delete(`${P}/batches/${id}`)
    expect(del.ok(), await del.text()).toBe(true)
  }
  await recipes.cleanup()
  await cleanupIngredients()
})

const ok = async (res: Awaited<ReturnType<Awaited<ReturnType<typeof apiAs>>['get']>>, status = 200) => {
  expect(res.status(), await res.text()).toBe(status)
  return (await res.json()) as { data: unknown }
}

const screenOf = async (batchId: number, n = 1, who: 'brewer1' | 'brewer2' = 'brewer1') =>
  (await ok(await (await apiAs(who)).get(`${P}/batches/${batchId}/turns/${n}`))).data as Screen

/** A recipe (200 lb grain, a 2 lb boil hop), a batch on it today in 2 turns. */
async function setup(label: string) {
  const grain = await makeProduct(`${label} malt`)
  await makeLot(grain, 8, 30)
  const hop = await makeHopProduct(`${label} hop`)
  await makeHopLot(hop, '10', 30, '12')
  const brand = await recipes.brand(label)
  const r = await recipes.recipe(brand.id, `${label} recipe`, [
    { section: 'grist', product_id: grain.id, amount: 200 },
    { section: 'hop_brew_day', ingredient_id: hop.ingredient_id!, form: 'T90 Pellet', amount: 2 },
  ])
  const made = await ok(
    await (await apiAs('brewer1')).post(`${P}/batches`, {
      data: { brand_id: brand.id, template_id: await templateId(ALE), brew_on: today(), volume_bbl: 14, tank_ids: [], recipe_version_id: r.v10, turns: 2 },
    }),
    201,
  )
  const batchId = (made.data as { batches: { id: number }[] }).batches[0].id
  batches.push(batchId)
  return batchId
}

const hhmm = (ms: number) => new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Denver', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(ms))
const turnUrl = (batchId: number, n = 1) => `/batches/${batchId}/turns/${n}`
const base = (batchId: number, n = 1) => `${P}/batches/${batchId}/turns/${n}`

async function start(batchId: number, n = 1) {
  await ok(await (await apiAs('brewer1')).post(`${base(batchId, n)}/start`, { data: {} }))
}

async function reading(batchId: number, body: Record<string, unknown>, who: 'brewer1' | 'brewer2' = 'brewer1', n = 1) {
  await ok(await (await apiAs(who)).post(`${base(batchId, n)}/readings`, { data: body }))
}

async function finish(batchId: number, n = 1) {
  const s = await screenOf(batchId, n)
  await ok(await (await apiAs('brewer1')).post(`${base(batchId, n)}/finish`, { data: { lock_version: s.turn.lock_version } }))
}

const openStages = (page: Page) =>
  page.locator('section[data-testid^="turn-stage-"][data-open="true"]').evaluateAll((els) => els.map((e) => (e.getAttribute('data-testid') ?? '').replace('turn-stage-', '')))

/** Each of the header's controls is on screen, inside the window's width. */
async function expectReachable(page: Page, ids: string[]) {
  const width = page.viewportSize()!.width
  for (const id of ids) {
    const el = page.getByTestId(id)
    await expect(el, id).toBeVisible()
    const box = (await el.boundingBox())!
    expect(box.x, `${id} left`).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width, `${id} right`).toBeLessThanOrEqual(width + 0.5)
  }
  const link = (await page.getByTestId('turn-batch-link').boundingBox())!
  expect(link.x, 'the batch link starts on screen').toBeLessThan(width - 40)
}

/**
 * D72 Stop 6a gap 4 (decision 37, §4.1): the touch targets under 48 px in `scope` (the turn page, or an open dialog
 * or menu), each as "test id or text WxH". A field counts by its box (not the bare input), a checkbox or radio by its
 * ripple box; hidden native inputs (MUI Select's) and things not drawn are skipped.
 */
/**
 * Stop 6b gap 15: every visible interactive element under `scope` smaller than 48 × 48: anything focusable or with
 * an interactive role, and anything clickable (cursor: pointer) whose parent isn't (a label's text belongs to its
 * label). A field is measured by its box. No exceptions.
 */
async function smallTargets(page: Page, scope: string): Promise<string[]> {
  return page.locator(scope).evaluateAll((roots) => {
    const sel =
      'button, a[href], input:not([type="hidden"]), select, textarea, summary, [tabindex]:not([tabindex="-1"]), [contenteditable="true"], ' +
      '[role="button"], [role="link"], [role="menuitem"], [role="checkbox"], [role="radio"], [role="combobox"], [role="tab"], [role="switch"], [role="option"], [role="slider"]'
    const pointer = (el: Element | null) => !!el && getComputedStyle(el).cursor === 'pointer'
    const out: string[] = []
    const seen = new Set<Element>()
    for (const root of roots) {
      const all = [root, ...Array.from(root.querySelectorAll('*'))]
      for (const el of all) {
        if (!(el.matches(sel) || (pointer(el) && !pointer(el.parentElement)))) continue
        if (el.closest('[aria-hidden="true"]') || el.classList.contains('MuiSelect-nativeInput')) continue
        const target = el.matches('input, textarea, select, [role="combobox"]') ? (el.closest('.MuiInputBase-root, .MuiButtonBase-root') ?? el) : el
        if (seen.has(target)) continue
        seen.add(target)
        const r = target.getBoundingClientRect()
        const style = getComputedStyle(target)
        if (r.width === 0 || r.height === 0 || style.visibility === 'hidden' || style.display === 'none') continue
        if (r.height < 47.5 || r.width < 47.5) {
          const name = el.getAttribute('data-testid') ?? target.getAttribute('data-testid') ?? (el.textContent ?? '').trim().slice(0, 30)
          out.push(`${name || el.tagName} ${Math.round(r.width)}x${Math.round(r.height)}`)
        }
      }
    }
    return out
  })
}

// The title (with the batch link) ends in "…" on a phone when the label is long, as in the mock: its box is checked, and the link's start.
const HEADER = ['turn-back', 'turn-title', 'turn-status', 'turn-menu', 'turn-timer-step', 'turn-timer-next', 'turn-targets-toggle']
const ORDER = ['log', 'mash', 'lauter', 'boil', 'post_boil', 'notes']

async function shot(page: Page, name: string) {
  await page.screenshot({ path: test.info().outputPath(`${name}.png`), fullPage: false })
}

test.describe('desktop (1440 × 900, brewer1)', () => {
  test.use({ storageState: authFile('brewer1'), viewport: { width: 1440, height: 900 } })

  test('the desktop layout; the stages and the open rules before Start and in progress; kept across a reload', async ({ page }) => {
    const batchId = await setup('D72 Shell desk')
    await page.goto(turnUrl(batchId))
    await expect(page.getByTestId('turn-page')).toHaveAttribute('data-layout', 'desktop')
    await expect(page.getByTestId('turn-header')).toHaveAttribute('data-layout', 'desktop')
    await expectReachable(page, [...HEADER, 'turn-start'])
    await expectNoSidewaysScroll(page)
    // Not started: the stages in order, Mash open and Up next.
    expect(await stageOrder(page)).toEqual(ORDER)
    expect(await openStages(page)).toEqual(['mash'])
    await expect(stage(page, 'mash')).toHaveAttribute('data-chip', 'next')
    // Targets open on desktop: the table's three rows.
    await expect(page.getByTestId('turn-targets')).toHaveAttribute('data-open', 'true')
    await expect(page.getByTestId('turn-targets-brand')).toContainText('Brand target')
    await expect(page.getByTestId('turn-targets-recipe')).toContainText('Recipe expected')
    await expect(page.getByTestId('turn-targets-current')).toContainText('Current turn')

    // In progress, the boil started: Boil is Now (open, a green border), Post Boil Up next. Stop 6a gap 2:
    // Mash and Lauter have their lines and readings left, so they aren't Done (no chip).
    await start(batchId)
    await reading(batchId, { key: 'boil', at: 'now' })
    await page.reload()
    await expectReachable(page, [...HEADER, 'turn-finish'])
    await expect(stage(page, 'boil')).toHaveAttribute('data-chip', 'now')
    expect(await openStages(page)).toEqual(['boil'])
    for (const [id, chip] of [['mash', ''], ['lauter', ''], ['post_boil', 'next'], ['log', ''], ['notes', '']]) await expect(stage(page, id), id).toHaveAttribute('data-chip', chip)
    await expect(stage(page, 'boil').getByTestId('turn-stage-boil-summary')).toContainText('Started')
    await shot(page, 'turn-desktop')

    // Close Boil, open Mash: kept as set across a reload (the browser session) and a refresh.
    await page.getByTestId('turn-stage-boil-toggle').click()
    await page.getByTestId('turn-stage-mash-toggle').click()
    await expect.poll(() => openStages(page)).toEqual(['mash'])
    await page.reload()
    await expect(stage(page, 'boil')).toHaveAttribute('data-chip', 'now')
    expect(await openStages(page)).toEqual(['mash'])
    await expectNoSidewaysScroll(page)
  })

  test('the Turn log lists the events newest first, with the API sentence', async ({ page }) => {
    const batchId = await setup('D72 Shell log')
    await start(batchId)
    await reading(batchId, { key: 'mash_in', at: 'now' })
    await reading(batchId, { key: 'strike_temp', value: '163' })
    const history = (await screenOf(batchId)).history
    expect(history.length).toBeGreaterThanOrEqual(3)
    await page.goto(turnUrl(batchId))
    await page.getByTestId('turn-stage-log-toggle').click()
    const rows = page.getByTestId('turn-log-row')
    await expect(rows).toHaveCount(history.length)
    const shown = await rows.evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-event-id'))))
    expect(shown).toEqual([...shown].sort((a, b) => b - a))
    expect(shown).toEqual(history.map((e) => e.id))
    await expect(rows.first()).toContainText(history[0].text!)
  })

  test('a finished turn: no stage open, a stage with nothing in is not Done (it says what is missing), no timers', async ({ page }) => {
    const batchId = await setup('D72 Shell done')
    await start(batchId)
    await finish(batchId)
    await page.goto(turnUrl(batchId))
    await expect(page.getByTestId('turn-status')).toHaveText('Finished')
    expect(await openStages(page)).toEqual([])
    // Stop 6a gap 2: finished with nothing recorded, no stage is Done.
    for (const id of ['mash', 'lauter', 'boil', 'post_boil']) await expect(stage(page, id), id).toHaveAttribute('data-chip', '')
    await expect(page.getByTestId('turn-timers')).toHaveCount(0)
  })

  test('Targets closed is kept across a reload; closed shows one line of projections', async ({ page }) => {
    const batchId = await setup('D72 Shell targets')
    await page.goto(turnUrl(batchId))
    await expect(page.getByTestId('turn-targets')).toHaveAttribute('data-open', 'true')
    await page.getByTestId('turn-targets-toggle').click()
    await expect(page.getByTestId('turn-targets')).toHaveAttribute('data-open', 'false')
    await expect(page.getByTestId('turn-targets-line')).toContainText('Current turn, projected: OG')
    await page.reload()
    await expect(page.getByTestId('turn-targets')).toHaveAttribute('data-open', 'false')
    await expect(page.getByTestId('turn-targets-table')).toHaveCount(0)
    await page.getByTestId('turn-targets-toggle').click()
    await expect(page.getByTestId('turn-targets-table')).toBeVisible()
  })

  test("the refresh doesn't overwrite typing; the other person's change shows while typing", async ({ page }) => {
    const batchId = await setup('D72 Shell refresh')
    await start(batchId)
    await page.goto(turnUrl(batchId))
    await expect(stage(page, 'mash')).toHaveAttribute('data-open', 'true')
    const strike = page.getByTestId('reading-strike_temp')
    const ph = page.getByTestId('reading-strike_ph')
    await strike.click()
    await strike.pressSequentially('16')
    // Someone else records a reading; the screen's next 12 s re-read brings it.
    await reading(batchId, { key: 'strike_ph', value: '5.31' }, 'brewer2')
    await page.waitForResponse((r) => r.request().method() === 'GET' && r.url().endsWith(`${base(batchId)}`) && r.status() === 200, { timeout: 20_000 })
    // Stop 6a gap 9 (§9, L11): only the field being typed in is kept: the half-typed text stays, the other reading shows.
    await expect(ph).toHaveValue('5.31')
    await expect(strike).toHaveValue('16')
    await expect(strike).toBeFocused()
    await strike.pressSequentially('3')
    await strike.blur()
    await expect(page.getByTestId('reading-strike_temp-saved')).toBeVisible()
    await expect(strike).toHaveValue('163')
    await expect(ph).toHaveValue('5.31')
  })

  test('"also here": two people on one turn see each other, never themselves', async ({ page, browser }) => {
    const batchId = await setup('D72 Shell here')
    await start(batchId)
    await page.goto(turnUrl(batchId))
    await expect(page.getByTestId('turn-status')).toHaveText('Brewing')
    const other = await browser.newContext({ storageState: authFile('brewer2'), viewport: { width: 360, height: 780 } })
    try {
      const page2 = await other.newPage()
      await page2.goto(turnUrl(batchId))
      await expect(page2.getByTestId('turn-status')).toHaveText('Brewing')
      // The names as the API gives them to each reader.
      const two = (await screenOf(batchId, 1, 'brewer2')).also_here ?? []
      const one = (await screenOf(batchId, 1, 'brewer1')).also_here ?? []
      expect(one.map((o) => o.kind)).toEqual(['person'])
      expect(two.map((o) => o.kind)).toEqual(['person'])
      await page.reload()
      await expect(page.getByTestId('turn-also-here')).toContainText(`also here: ${one[0].name}`)
      await page2.reload()
      await expect(page2.getByTestId('turn-also-here')).toContainText(two[0].name)
      await expect(page.getByTestId('turn-also-here')).not.toContainText(two[0].name)

      // Stop 6a gap 9 (§15): brewer2 keeps a reading focused, half typed; brewer1 checks the grain. Within
      // 15 s the phone shows it checked without a reload, and the half-typed reading isn't overwritten.
      const grain = (await screenOf(batchId)).lines.find((l) => l.id != null && l.check == null)!
      const strike = page2.getByTestId('reading-strike_temp')
      await strike.click()
      await strike.pressSequentially('16')
      await ok(await (await apiAs('brewer1')).post(`${base(batchId)}/checks`, { data: { line_id: grain.id, amount: '200' } }))
      await expect(page2.getByTestId(`turn-line-${grain.id}-checked`)).toBeVisible({ timeout: 15_000 })
      await expect(strike).toHaveValue('16')
      await expect(strike).toBeFocused()
    } finally {
      await other.close()
    }
  })
})

// Decision 37: the tablets run in portrait (800 × 1154) more than landscape (1154 × 800); the header has two rows either way.
for (const [w, hgt, name] of [
  [800, 1154, 'portrait'],
  [1154, 800, 'landscape'],
] as const) {
  test.describe(`tablet ${name} (${w} × ${hgt}, brewer1)`, () => {
    test.use({ storageState: authFile('brewer1'), viewport: { width: w, height: hgt } })

    test(`the tablet layout: two header rows at 48 px, Targets closed to one line; nothing sideways (${name})`, async ({ page }) => {
      const batchId = await setup(`D72 Shell tab ${name}`)
      await start(batchId)
      await page.goto(turnUrl(batchId))
      await expect(page.getByTestId('turn-page')).toHaveAttribute('data-layout', 'tablet')
      await expect(page.getByTestId('turn-header')).toHaveAttribute('data-layout', 'tablet')
      await expectReachable(page, [...HEADER, 'turn-finish'])
      // Stop 6a gap 4: Back too (it was 40).
      for (const id of ['turn-finish', 'turn-menu', 'turn-back']) expect((await page.getByTestId(id).boundingBox())!.height, id).toBeGreaterThanOrEqual(47.5)
      // Row 1: back · title and the Brewing line · ⋮. Row 2: the two timers, wide, and the chip over Finish.
      const row1 = page.getByTestId('turn-header-row-1')
      const row2 = page.getByTestId('turn-header-row-2')
      for (const id of ['turn-back', 'turn-title', 'turn-brewer', 'turn-menu']) await expect(row1.getByTestId(id), id).toBeVisible()
      for (const id of ['turn-timer-step', 'turn-timer-next', 'turn-status', 'turn-finish']) await expect(row2.getByTestId(id), id).toBeVisible()
      const [r1, r2, step, next] = await Promise.all([row1, row2, page.getByTestId('turn-timer-step'), page.getByTestId('turn-timer-next')].map(async (l) => (await l.boundingBox())!))
      expect(r2.y).toBeGreaterThanOrEqual(r1.y + r1.height - 1)
      // Wide timers, the same size, side by side.
      expect(Math.abs(step.width - next.width)).toBeLessThan(2)
      expect(step.width).toBeGreaterThan(w * 0.25)
      expect(Math.abs(step.y - next.y)).toBeLessThan(2)
      // Nothing clipped: the title's line, the timers' and the chip's text fit their boxes.
      for (const id of ['turn-header-row-1', 'turn-header-row-2']) {
        const el = page.getByTestId(id)
        expect(await el.evaluate((e) => e.scrollWidth <= e.clientWidth + 1), `${id} not clipped sideways`).toBe(true)
      }
      await expect(page.getByTestId('turn-targets')).toHaveAttribute('data-open', 'false')
      await expect(page.getByTestId('turn-targets-line')).toContainText('projected')
      await expectNoSidewaysScroll(page)
      await shot(page, `turn-tablet-${name}`)
      await page.getByTestId('turn-targets-toggle').click()
      await expect(page.getByTestId('turn-targets-table')).toBeVisible()
      await page.reload()
      await expect(page.getByTestId('turn-targets')).toHaveAttribute('data-open', 'true')
      await expectNoSidewaysScroll(page)
    })

    // D72 Stop 6a gap 4 (decision 37, §4.1): every touch target on the tablet layout is 48 px or more, the
    // dialogs and menus opened from the turn screen too. QA measured Back 40, bell 44, Targets 32, menu items
    // 36, dialog buttons 36, inputs 40 and the lot link 32.
    test(`every touch target is 48 px or more, in the dialogs and menus too (${name})`, async ({ page }) => {
      const batchId = await setup(`D72 Shell touch ${name}`)
      await start(batchId)
      // Stop 6b gap 15: the bell on, so "Tap to turn on alarms · Turn on" shows and is measured too (then off, as seeded).
      const me = await apiAs('brewer1')
      await ok(await me.patch('/api/me', { data: { turn_alarm: 'alarm' } }))
      try {
        await page.goto(turnUrl(batchId))
        await expect(page.getByTestId('turn-page')).toHaveAttribute('data-layout', 'tablet')
        await expect(page.getByTestId('turn-alarm-tap')).toBeVisible()
        await openTurnStages(page)
        expect(await smallTargets(page, '[data-testid="turn-page"]'), 'the turn screen').toEqual([])

        await page.getByTestId('turn-menu').click()
        await expect(page.getByTestId('turn-history-open')).toBeVisible()
        expect(await smallTargets(page, '[role="dialog"]'), 'the turn menu').toEqual([])
        await page.getByTestId('turn-history-open').click()
        await expect(page.getByTestId('turn-history')).toBeVisible()
        expect(await smallTargets(page, '[role="dialog"]'), 'History').toEqual([])
        await page.getByTestId('turn-history-close').click()

        const line = (await screenOf(batchId)).lines.find((l) => l.id != null)!
        await page.getByTestId(`turn-line-${line.id}-menu`).click()
        // The menu grows open (scaled while it does): measured once it has.
        await expect.poll(() => smallTargets(page, '[role="menu"]'), { message: 'a line menu' }).toEqual([])
        await page.keyboard.press('Escape')
        await lineAction(page, `turn-line-${line.id}`, 'change')
        await expect(page.getByRole('dialog')).toBeVisible()
        expect(await smallTargets(page, '[role="dialog"]'), 'Change').toEqual([])
        await page.keyboard.press('Escape')
        await expect(page.getByRole('dialog')).toHaveCount(0)

        await page.getByTestId('turn-pitch-planned-source-change').click()
        await expect(page.getByTestId('planned-source-dialog')).toBeVisible()
        await expect.poll(() => smallTargets(page, '[role="dialog"]'), { message: 'Planned pitch source' }).toEqual([])
        await page.keyboard.press('Escape')
        await expect(page.getByRole('dialog')).toHaveCount(0)

        await page.getByTestId('turn-finish').click()
        await expect(page.getByRole('dialog')).toBeVisible()
        expect(await smallTargets(page, '[role="dialog"]'), 'Finish').toEqual([])
        await page.keyboard.press('Escape')
      } finally {
        await ok(await me.patch('/api/me', { data: { turn_alarm: 'off' } }))
      }
    })

    // D72 Stop 6c gap 20: on the brewhouse device the app bar is measured too. QA: Open navigation 40 × 40
    // (portrait) and Sign out 73 × 31. A personal sign-in's bar is unchanged (not measured here).
    test(`on the brewhouse device the app bar's controls are 48 px or more (${name})`, async ({ browser }) => {
      const batchId = await setup(`D72 Shell bar ${name}`)
      const device = await browser.newContext({ storageState: authFile('breweryDevice'), viewport: { width: w, height: hgt }, hasTouch: true })
      try {
        const dev = await device.newPage()
        await dev.goto(turnUrl(batchId))
        await expect(dev.getByTestId('turn-page')).toHaveAttribute('data-layout', 'tablet')
        await expect(dev.getByTestId('device-signout')).toBeVisible()
        if (w < 900) await expect(dev.getByRole('button', { name: 'Open navigation' })).toBeVisible()
        expect(await smallTargets(dev, 'header.MuiAppBar-root'), 'the app bar').toEqual([])
        expect(await smallTargets(dev, '[data-testid="turn-page"]'), 'the turn screen').toEqual([])
      } finally {
        await device.close()
      }
    })
  })
}

test.describe('phone (360 × 780, brewer2)', () => {
  test.use({ storageState: authFile('brewer2'), viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true })

  test('the phone layout: stacked header, timers side by side, Targets sideways; only the kettle-fill grid scrolls sideways', async ({ page }) => {
    const batchId = await setup('D72 Shell phone')
    await start(batchId)
    await page.goto(turnUrl(batchId))
    await expect(page.getByTestId('turn-page')).toHaveAttribute('data-layout', 'phone')
    await expectReachable(page, [...HEADER, 'turn-finish'])
    const [step, next] = await Promise.all(['turn-timer-step', 'turn-timer-next'].map(async (id) => (await page.getByTestId(id).boundingBox())!))
    expect(Math.abs(step.y - next.y)).toBeLessThan(2)
    expect(next.x).toBeGreaterThan(step.x + step.width - 1)
    expect(await stageOrder(page)).toEqual(ORDER)
    await expect(stage(page, 'mash')).toHaveAttribute('data-chip', 'now')
    await expect(page.getByTestId('turn-targets-table')).toHaveCount(0)
    await expectNoSidewaysScroll(page)
    await shot(page, 'turn-phone')

    // Targets opens the sideways table: rows OG, ABV, IBU, SRM, Into FV.
    await page.getByTestId('turn-targets-toggle').tap()
    for (const r of ['og', 'abv', 'ibu', 'srm', 'vol']) await expect(page.getByTestId(`turn-targets-row-${r}`)).toBeVisible()
    await expect(page.getByTestId('turn-targets-row-vol')).toContainText('Into FV')
    await expectNoSidewaysScroll(page)
    await page.reload()
    await expect(page.getByTestId('turn-targets-table')).toBeVisible()
    await page.getByTestId('turn-targets-toggle').tap()

    // Lauter: the kettle-fill grid scrolls sideways inside the stage; the page doesn't.
    await page.getByTestId('turn-stage-lauter-toggle').tap()
    const grid = page.getByTestId('turn-kettle-fill-grid')
    await expect(grid).toBeVisible()
    expect(await grid.evaluate((e) => e.scrollWidth > e.clientWidth)).toBe(true)
    await expectNoSidewaysScroll(page)
  })

  // D72 Stop 6a gap 5: Back with the turn menu open closes it and stays, as for Change and History.
  test('Back with the turn menu (⋮) open closes it and stays on the turn', async ({ page }) => {
    const batchId = await setup('D72 Shell menu back')
    await start(batchId)
    await page.goto(`/batches/${batchId}`)
    await page.getByTestId('batch-page-turn-brew-1').tap()
    await expect(page.getByTestId('turn-page')).toBeVisible()
    await page.getByTestId('turn-menu').tap()
    await expect(page.getByTestId('turn-history-open')).toBeVisible()
    await page.goBack()
    await expect(page.getByTestId('turn-history-open')).toHaveCount(0)
    await expect(page).toHaveURL(new RegExp(`${turnUrl(batchId)}$`))
    await expect(page.getByTestId('turn-page')).toBeVisible()
    // The next Back leaves for the batch page, in one press.
    await page.goBack()
    await expect(page).toHaveURL(new RegExp(`/batches/${batchId}$`))
  })

  // D72 Stop 6a gap 6: a reading not saved, Back → "Not saved" → Stay keeps the turn's URL (as on desktop).
  test('Back with a reading not saved: Not saved → Stay keeps the turn and its URL', async ({ page }) => {
    const batchId = await setup('D72 Shell stay')
    await start(batchId)
    await page.goto(`/batches/${batchId}`)
    await page.getByTestId('batch-page-turn-brew-1').tap()
    await expect(page.getByTestId('turn-page')).toBeVisible()
    let release: () => void = () => {}
    const held = new Promise<void>((r) => (release = r))
    await page.route('**/turns/1/readings', async (route) => {
      if (route.request().method() !== 'POST') return route.continue()
      await held
      await route.continue()
    })
    const field = page.getByTestId('reading-strike_temp')
    await field.fill('163')
    await field.press('Enter')
    await page.goBack()
    const ask = page.getByTestId('unsaved-warning')
    await expect(ask).toBeVisible()
    await ask.getByRole('button', { name: 'Stay' }).tap()
    await expect(ask).toBeHidden()
    await expect(page).toHaveURL(new RegExp(`${turnUrl(batchId)}$`))
    await expect(field).toHaveValue('163')
    release()
    await expect(page.getByTestId('reading-strike_temp-saved')).toBeVisible()
    await expect(page).toHaveURL(new RegExp(`${turnUrl(batchId)}$`))
  })

  // D72 Stop 6b gap 9 (§9, L11, §4.3): the trigger. Now is the last stage where something happened, so another
  // person's change in a later stage moves it. The stage the phone had open only because it was Now (Boil, never
  // tapped) used to close under the person, hiding that person's next check. It stays open now.
  test('when someone moves Now on, the stage that was Now stays open and their check in it shows', async ({ page }) => {
    const batchId = await setup('D72 Shell now moves')
    await start(batchId)
    await reading(batchId, { key: 'boil', at: hhmm(Date.now() - 70 * 60_000) })
    const hop = (await screenOf(batchId)).lines.filter((l) => l.id != null)[1]
    await page.goto(turnUrl(batchId))
    await expect(stage(page, 'boil')).toHaveAttribute('data-chip', 'now')
    await expect(stage(page, 'boil')).toHaveAttribute('data-open', 'true')
    await expect(stage(page, 'post_boil')).toHaveAttribute('data-open', 'false')
    const ph = page.getByTestId('reading-preboil_ph')
    await ph.click()
    await ph.pressSequentially('5.')
    // brewer1 records flame out (Now → Post Boil), then checks the boil hop.
    await reading(batchId, { key: 'flame_out', at: hhmm(Date.now() - 2 * 60_000) })
    await ok(await (await apiAs('brewer1')).post(`${base(batchId)}/checks`, { data: { line_id: hop.id, amount: '2' } }))
    await expect(stage(page, 'post_boil')).toHaveAttribute('data-chip', 'now', { timeout: 15_000 })
    await expect(stage(page, 'post_boil')).toHaveAttribute('data-open', 'true')
    await expect(stage(page, 'boil')).toHaveAttribute('data-open', 'true')
    await expect(page.getByTestId(`turn-line-${hop.id}-checked`)).toBeVisible({ timeout: 15_000 })
    await expect(ph).toHaveValue('5.')
    await expect(ph).toBeFocused()
    // The person's own close still wins.
    await page.getByTestId('turn-stage-boil-toggle').tap()
    await expect(stage(page, 'boil')).toHaveAttribute('data-open', 'false')
  })

  // D72 Stop 6b gap 9 (§9, L11): QA's failing shape. The brewhouse device holds the turn and checks lines with a staff
  // code; the phone (another brewer) has Mash, Lauter, Boil and Post Boil open, the turn not yet boiling, with the
  // boil running, or after flame out. Each change of the device's shows on the phone within 15 s (the next 12 s
  // re-read) (a) while a reading is focused and half typed, (b) while the phone's own save is held in flight
  // (Saving), (c) while a reading is Not saved; the typed text, the Saving line and the Not saved line are kept.
  for (const shape of ['not boiling', 'boil running', 'after flame out'] as const)
    test(`the device's checks show on the phone within 15 s, all stages open, ${shape}: typing, Saving, Not saved`, async ({ page, browser }) => {
      const batchId = await setup('D72 Shell live')
      await start(batchId)
      if (shape !== 'not boiling') await reading(batchId, { key: 'boil', at: hhmm(Date.now() - (shape === 'boil running' ? 20 : 70) * 60_000) })
      if (shape === 'after flame out') await reading(batchId, { key: 'flame_out', at: hhmm(Date.now() - 5 * 60_000) })
      const [grain, hop] = (await screenOf(batchId)).lines.filter((l) => l.id != null)
      const ana = await staffWithCode('D72 Shell live Ana')
      const device = await browser.newContext({ storageState: authFile('breweryDevice'), viewport: { width: 800, height: 1154 }, hasTouch: true })
      try {
        const dev = await device.newPage()
        await dev.goto(turnUrl(batchId))
        await dev.getByTestId('turn-join').click()
        await dev.getByTestId('turn-staff-code').fill(ana.code)
        await dev.getByTestId('turn-code-submit').click()
        await expect(dev.getByTestId('turn-code-dialog')).toHaveCount(0)
        await expect(dev.getByTestId('turn-brewer')).toContainText(ana.person.name)
        for (const id of ['mash', 'boil']) if ((await stage(dev, id).getAttribute('data-open')) !== 'true') await dev.getByTestId(`turn-stage-${id}-toggle`).click()
        const devCheck = async (lineId: number | null) => {
          await dev.getByTestId(`turn-line-${lineId}-check`).click()
          await expect(dev.getByTestId(`turn-line-${lineId}-checked`)).toBeVisible()
        }

        await page.goto(turnUrl(batchId))
        await expect(page.getByTestId('turn-status')).toHaveText('Brewing')
        // As QA did: a stage already open (the Now stage) isn't tapped.
        for (const id of ['mash', 'lauter', 'boil', 'post_boil']) {
          if ((await stage(page, id).getAttribute('data-open')) !== 'true') await page.getByTestId(`turn-stage-${id}-toggle`).tap()
          await expect(stage(page, id)).toHaveAttribute('data-open', 'true')
        }

        // (a) typing: First pH focused with "5." typed; the device checks the grain.
        const first = page.getByTestId('reading-first_ph')
        await first.click()
        await first.pressSequentially('5.')
        await devCheck(grain.id)
        await expect(page.getByTestId(`turn-line-${grain.id}-checked`)).toBeVisible({ timeout: 15_000 })
        await expect(first).toHaveValue('5.')
        await expect(first).toBeFocused()
        await first.pressSequentially('4')
        await first.blur()
        await expect(page.getByTestId('reading-first_ph-saved')).toBeVisible()

        // (b) Saving: Last pH's POST held until released; the device checks the hop meanwhile (its prompt, if any, stays on the device).
        let release: () => void = () => {}
        const held = new Promise<void>((r) => (release = r))
        await page.route('**/turns/1/readings', async (route) => {
          if (route.request().method() !== 'POST') return route.continue()
          await held
          await route.continue()
        })
        const last = page.getByTestId('reading-last_ph')
        await last.fill('5.5')
        await last.blur()
        await expect(page.getByTestId('reading-last_ph-saving')).toBeVisible()
        await devCheck(hop.id)
        await expect(page.getByTestId(`turn-line-${hop.id}-checked`)).toBeVisible({ timeout: 15_000 })
        await expect(page.getByTestId('reading-last_ph-saving')).toBeVisible()
        await expect(last).toHaveValue('5.5')
        release()
        await expect(page.getByTestId('reading-last_ph-saved')).toBeVisible()
        await page.unrouteAll({ behavior: 'wait' })

        // (c) Not saved: Post-boil pH's POST fails; the grain is un-checked meanwhile.
        await page.route('**/turns/1/readings', (route) => (route.request().method() === 'POST' ? route.abort() : route.continue()))
        const post = page.getByTestId('reading-post_boil_ph')
        await post.fill('5.1')
        await post.blur()
        await expect(page.getByTestId('reading-post_boil_ph-not-saved')).toBeVisible()
        const check = (await screenOf(batchId)).lines.find((l) => l.id === grain.id)!.check!
        await ok(await (await apiAs('brewer1')).delete(`${P}/turn_checks/${check.id}`, { data: { lock_version: check.lock_version } }))
        await expect(page.getByTestId(`turn-line-${grain.id}-checked`)).toHaveCount(0, { timeout: 15_000 })
        await expect(page.getByTestId('reading-post_boil_ph-not-saved')).toBeVisible()
        await expect(post).toHaveValue('5.1')
        await page.unrouteAll({ behavior: 'wait' })
        await page.getByTestId('reading-post_boil_ph-retry').tap()
        await expect(page.getByTestId('reading-post_boil_ph-saved')).toBeVisible()
      } finally {
        await device.close()
        await retireCoded([ana])
      }
    })
})
