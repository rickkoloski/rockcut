import { test, expect, type Page } from '@playwright/test'
import { authFile } from '../../config/test-env'
import { apiAs } from './helpers'
import { today, templateId } from './schedule'
import { NeedRecipes } from './need'
import { cleanupIngredients, expectNoSidewaysScroll, makeHopLot, makeHopProduct, makeLot, makeProduct } from '../ingredients/helpers'
import { retireCoded, staffWithCode, type Coded } from './device'
import { lineAction, stage } from './turn'

// D72 Stop 5 (spec §4.5, decision 15; §15 "Finished turn"): the finished turn.
//   * desktop: no timers, "Brewed 07:02–11:52", stages collapsed, "1 reading
//     not recorded" on Post Boil, no ⋮ menus or "+ Add addition"; Edit (pressed)
//     turns them on, a ⋮ correction saves and the Turn log says so; Edit off:
//     read-only again; Turn 2 → goes to turn 2;
//   * the brewhouse device at tablet width (800 × 1154): Edit, and a staff code
//     for each correction (the first code isn't kept for the next);
//   * the tablet header turned (1154 × 800) and the phone header (360 × 780):
//     "Brewed …", Edit and Batch page on the last turn, which goes there.
// The Gantt batch dialog's box check (Stop 5 item 2) is in d72-pitch-flow.
// Worker-safe (D71): the test's own [TEST-TEMP] products, lots, brands,
// recipes, batches and staff; clean-up by exact id (checks un-checked,
// readings cleared, starts undone by a Brewery manager, batches deleted).

const P = '/api/production'
const ALE = '[SEED] Standard ale'
const recipes = new NeedRecipes()
const batches: number[] = []

interface Check {
  id: number
  lock_version: number
}
interface Line {
  id: number | null
  version_line_id: number | null
  use: string | null
  section: string
  planned: string | null
  check: Check | null
}
interface Row {
  key: string
  kind: 'time' | 'gravity' | 'temp' | 'ph' | 'volume'
  section: string
}
interface Screen {
  turn: { status: string; lock_version: number; started_at: string | null; finished_at: string | null }
  lines: Line[]
  salts: { check: Check | null }[]
  rows: Row[]
  readings: Record<string, { lock_version: number }>
  history: { kind: string; text?: string | null }[]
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

const base = (batchId: number, n = 1) => `${P}/batches/${batchId}/turns/${n}`
const turnUrl = (batchId: number, n = 1) => `/batches/${batchId}/turns/${n}`
const screenOf = async (batchId: number, n = 1) => (await ok(await (await apiAs('brewer1')).get(base(batchId, n)))).data as Screen

/** Denver's wall clock, "HH:MM" (the turn screen's times). */
const denver = (ms: number) => new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Denver', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(ms))

const POST_BOIL = ['flame_out', 'whirlpool', 'knockout', 'pitch']
const VALUE: Record<Row['kind'], string> = { time: '', gravity: '1.055', temp: '68', ph: '5.3', volume: '7' }

/**
 * A recipe (200 lb grain, a 2 lb boil hop), a batch on it today in `turns`
 * turns; turn 1 started, its lines checked, every Post Boil reading but the
 * last recorded, and finished.
 */
async function finishedTurn(label: string, turns: number) {
  const grain = await makeProduct(`${label} malt`)
  await makeLot(grain, 8, 30)
  const hop = await makeHopProduct(`${label} hop`)
  await makeHopLot(hop, '10', 30, '12')
  const brand = await recipes.brand(label)
  const r = await recipes.recipe(brand.id, `${label} recipe`, [
    { section: 'grist', product_id: grain.id, amount: 200 },
    { section: 'hop_brew_day', ingredient_id: hop.ingredient_id!, form: 'T90 Pellet', amount: 2 },
  ])
  const api = await apiAs('brewer1')
  const made = await ok(await api.post(`${P}/batches`, { data: { brand_id: brand.id, template_id: await templateId(ALE), brew_on: today(), volume_bbl: 14, tank_ids: [], recipe_version_id: r.v10, turns } }), 201)
  const batchId = (made.data as { batches: { id: number }[] }).batches[0].id
  batches.push(batchId)

  await ok(await api.post(`${base(batchId)}/start`, { data: {} }))
  let s = await screenOf(batchId)
  for (const l of s.lines.filter((x) => ['grist', 'hop_brew_day'].includes(x.section))) await ok(await api.post(`${base(batchId)}/checks`, { data: { line_id: l.id, amount: l.planned } }))
  const post = s.rows.filter((x) => POST_BOIL.includes(x.section))
  const skipped = post[post.length - 1]
  const now = denver(Date.now())
  for (const row of post.slice(0, -1)) {
    const res = await api.post(`${base(batchId)}/readings`, { data: row.kind === 'time' ? { key: row.key, at: now } : { key: row.key, value: VALUE[row.kind] } })
    expect([200, 201], `${row.key}: ${await res.text()}`).toContain(res.status())
  }
  s = await screenOf(batchId)
  await ok(await api.post(`${base(batchId)}/finish`, { data: { lock_version: s.turn.lock_version } }))
  s = await screenOf(batchId)
  const hopLine = s.lines.find((x) => x.section === 'hop_brew_day')!
  return { batchId, skipped, screen: s, hopRow: `turn-line-${hopLine.id}` }
}

const brewedText = (s: Screen) => `Brewed ${denver(Date.parse(s.turn.started_at!))}–${denver(Date.parse(s.turn.finished_at!))}`

const openStage = async (page: Page, id: string) => {
  if ((await stage(page, id).getAttribute('data-open')) !== 'true') await page.getByTestId(`turn-stage-${id}-toggle`).click()
  await expect(stage(page, id)).toHaveAttribute('data-open', 'true')
}

const shot = (page: Page, name: string) => page.screenshot({ path: test.info().outputPath(`${name}.png`), fullPage: false })

test.describe('desktop (1440 × 900, brewer1)', () => {
  test.use({ storageState: authFile('brewer1'), viewport: { width: 1440, height: 900 } })

  test('a finished turn: no timers, "Brewed …", stages collapsed, the missing reading; Edit on and off; Turn 2 →', async ({ page }) => {
    const t = await finishedTurn('D72 Finished desk', 2)
    await page.goto(turnUrl(t.batchId))
    await expect(page.getByTestId('turn-status')).toHaveText('Finished')
    await expect(page.getByTestId('turn-timers')).toHaveCount(0)
    await expect(page.getByTestId('turn-brewed')).toHaveText(brewedText(t.screen))
    await expect(page.locator('section[data-testid^="turn-stage-"][data-open="true"]')).toHaveCount(0)
    await expect(page.getByTestId('turn-stage-post_boil-tag')).toHaveText('1 reading not recorded')
    // Boil's own readings weren't recorded either; its lines were all checked off.
    await expect(page.getByTestId('turn-stage-boil-tag')).toHaveText(/^\d+ readings? not recorded$/)
    await expect(page.getByTestId('turn-stage-mash-tag')).not.toContainText('not checked off')
    await expect(page.getByTestId('turn-edit')).toHaveAttribute('aria-pressed', 'false')
    await expect(page.getByTestId('turn-next')).toHaveText('Turn 2 →')
    await shot(page, 'finished-desktop')

    // Read-only: no ⋮ and no "+ Add addition"; the readings can't be typed in.
    await openStage(page, 'boil')
    await expect(page.getByTestId(t.hopRow)).toBeVisible()
    await expect(page.getByTestId(`${t.hopRow}-menu`)).toHaveCount(0)
    await expect(page.getByTestId('turn-add-addition-boil')).toHaveCount(0)
    await openStage(page, 'post_boil')
    await expect(stage(page, 'post_boil').locator('input:not([disabled]):not([readonly])')).toHaveCount(0)

    // Edit: the ⋮ menus, "+ Add addition" and the readings come on.
    await page.getByTestId('turn-edit').click()
    await expect(page.getByTestId('turn-edit')).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByTestId(`${t.hopRow}-menu`)).toBeVisible()
    await expect(page.getByTestId('turn-add-addition-boil')).toBeVisible()
    await expect(stage(page, 'post_boil').locator('input:not([disabled]):not([readonly])').first()).toBeVisible()
    await shot(page, 'finished-desktop-edit')

    // A correction saves and logs.
    await lineAction(page, t.hopRow, 'correct')
    await page.getByTestId('turn-correct-amount').fill('2.5')
    await page.getByTestId('turn-correct-save').click()
    await expect(page.getByTestId('turn-correct-dialog')).toHaveCount(0)
    await expect(page.getByTestId(`${t.hopRow}-amount-text`)).toHaveText('2.5 lb')
    await openStage(page, 'log')
    await expect(page.getByTestId('turn-log-row').first()).toContainText('2 → 2.5 lb')
    expect((await screenOf(t.batchId)).history.some((e) => e.kind === 'corrected' && /2 → 2\.5 lb/.test(e.text ?? ''))).toBe(true)
    await expect(page.getByTestId('turn-status')).toHaveText('Finished')

    // Edit off: read-only again.
    await page.getByTestId('turn-edit').click()
    await expect(page.getByTestId('turn-edit')).toHaveAttribute('aria-pressed', 'false')
    await expect(page.getByTestId(`${t.hopRow}-menu`)).toHaveCount(0)
    await expect(page.getByTestId('turn-add-addition-boil')).toHaveCount(0)

    // Turn 2 → goes to turn 2 (not started: its own controls, no Edit).
    await page.getByTestId('turn-next').click()
    await expect(page).toHaveURL(new RegExp(`${turnUrl(t.batchId, 2)}$`))
    await expect(page.getByTestId('turn-status')).toHaveText('Not started')
    await expect(page.getByTestId('turn-edit')).toHaveCount(0)
    await expect(page.getByTestId('turn-timers')).toBeVisible()
  })
})

test.describe('tablet (800 × 1154, breweryDevice)', () => {
  test.use({ storageState: authFile('breweryDevice'), viewport: { width: 800, height: 1154 } })
  let ana: Coded | null = null
  let ben: Coded | null = null
  test.beforeAll(async () => {
    ana = await staffWithCode('D72 Finished Ana')
    ben = await staffWithCode('D72 Finished Ben')
  })
  test.afterAll(async () => retireCoded([ana, ben]))

  test('Edit on the brewhouse device: each correction asks for a staff code', async ({ page }) => {
    const t = await finishedTurn('D72 Finished tab', 2)
    await page.goto(turnUrl(t.batchId))
    await expect(page.getByTestId('turn-page')).toHaveAttribute('data-layout', 'tablet')
    await expect(page.getByTestId('turn-brewed')).toHaveText(brewedText(t.screen))
    await expect(page.getByTestId('turn-timers')).toHaveCount(0)
    for (const id of ['turn-edit', 'turn-next']) expect((await page.getByTestId(id).boundingBox())!.height, id).toBeGreaterThanOrEqual(47.5)
    await shot(page, 'finished-tablet')

    await page.getByTestId('turn-edit').click()
    await openStage(page, 'boil')
    await page.getByTestId(`${t.hopRow}-menu`).click()
    await expect(page.getByTestId(`${t.hopRow}-menu-note`)).toHaveText('Asks for a staff code')
    await page.getByTestId(`${t.hopRow}-correct`).click()
    await page.getByTestId('turn-correct-amount').fill('2.5')
    await page.getByTestId('turn-correct-save').click()
    await expect(page.getByTestId('turn-code-dialog')).toBeVisible()
    await shot(page, 'finished-tablet-code')
    await page.getByTestId('turn-staff-code').fill(ana!.code)
    await page.getByTestId('turn-code-submit').click()
    await expect(page.getByTestId('turn-code-dialog')).toHaveCount(0)
    await expect(page.getByTestId(`${t.hopRow}-amount-text`)).toHaveText('2.5 lb')

    // The next correction asks again (no hold on a finished turn), and is recorded as that person.
    await lineAction(page, t.hopRow, 'correct')
    await page.getByTestId('turn-correct-amount').fill('2.25')
    await page.getByTestId('turn-correct-save').click()
    await expect(page.getByTestId('turn-code-dialog')).toBeVisible()
    await page.getByTestId('turn-staff-code').fill(ben!.code)
    await page.getByTestId('turn-code-submit').click()
    await expect(page.getByTestId('turn-code-dialog')).toHaveCount(0)
    await expect(page.getByTestId(`${t.hopRow}-amount-text`)).toHaveText('2.25 lb')
    const corrected = (await screenOf(t.batchId)).history.filter((e) => e.kind === 'corrected')
    expect(corrected).toHaveLength(2)
    await expectNoSidewaysScroll(page)
  })

  test('turned (1154 × 800): the header has "Brewed …", Edit and Turn 2 →, no timers', async ({ page }) => {
    await page.setViewportSize({ width: 1154, height: 800 })
    const t = await finishedTurn('D72 Finished land', 2)
    await page.goto(turnUrl(t.batchId))
    await expect(page.getByTestId('turn-page')).toHaveAttribute('data-layout', 'tablet')
    const row2 = page.getByTestId('turn-header-row-2')
    await expect(row2.getByTestId('turn-brewed')).toHaveText(brewedText(t.screen))
    await expect(row2.getByTestId('turn-next')).toBeVisible()
    await expect(row2.getByTestId('turn-edit')).toBeVisible()
    await expect(page.getByTestId('turn-timers')).toHaveCount(0)
    await expectNoSidewaysScroll(page)
    await page.getByTestId('turn-header').screenshot({ path: test.info().outputPath('finished-tablet-landscape-header.png') })
  })
})

test.describe('phone (360 × 780, brewer2)', () => {
  test.use({ storageState: authFile('brewer2'), viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true })

  test('the phone header on the last turn: "Brewed …", Edit and Batch page, which goes there', async ({ page }) => {
    const t = await finishedTurn('D72 Finished phone', 1)
    await page.goto(turnUrl(t.batchId))
    await expect(page.getByTestId('turn-page')).toHaveAttribute('data-layout', 'phone')
    await expect(page.getByTestId('turn-brewed')).toHaveText(brewedText(t.screen))
    await expect(page.getByTestId('turn-timers')).toHaveCount(0)
    await expect(page.getByTestId('turn-next')).toHaveCount(0)
    await expect(page.getByTestId('turn-edit')).toBeVisible()
    await expect(page.getByTestId('turn-stage-post_boil-tag')).toHaveText('1 reading not recorded')
    for (const id of ['turn-brewed', 'turn-batch-page', 'turn-edit']) {
      const box = (await page.getByTestId(id).boundingBox())!
      expect(box.x + box.width, id).toBeLessThanOrEqual(360.5)
    }
    await expectNoSidewaysScroll(page)
    await shot(page, 'finished-phone')

    await page.getByTestId('turn-batch-page').tap()
    await expect(page).toHaveURL(new RegExp(`/batches/${t.batchId}$`))
  })
})
