import { test, expect, type Page } from '@playwright/test'
import { authFile } from '../../config/test-env'
import { apiAs } from './helpers'
import { today, templateId } from './schedule'
import { NeedRecipes } from './need'
import { cleanupIngredients, expectNoSidewaysScroll, makeHopLot, makeHopProduct, makeLot, makeProduct } from '../ingredients/helpers'
import { retireCoded, staffWithCode, type Coded } from './device'

// D72 Stop 3 (spec §6, decisions 7, 18–21; L6, L7, L8, L14): the turn
// screen's timers, the alarm and the bell, with a fake clock
// (`page.clock.setFixedTime`: the page's Date only; the timers' 1 s tick runs).
//   * boil running: "BOIL · 60 MIN" over "10:48 · 42:10 left"; NEXT names the
//     next addition; the line counts down;
//   * the bell on: 1 minute before the addition the banner rings; Dismiss;
//     a reload doesn't bring it back; at the boil's end "Boil done"; past the
//     end "2:10 over" in amber;
//   * "No step running" and "NEXT · —";
//   * brewer1 (default off): the slashed bell → outline (saved) → filled →
//     off; a reload keeps it;
//   * breweryDevice (default filled): "Tap to turn on alarms" before any
//     gesture; Join with a staff code; the device's bell stays filled; the
//     tablet's timers (800 × 1154);
//   * the phone's timers (360 × 780).
// The tone is a stubbed AudioContext (`window.__alarm` counts beeps): the
// banner and the audio path's state are asserted, not real sound.
// Worker-safe (D71): the test's own [TEST-TEMP] products, lots, brands,
// recipes, batches and staff (codes); each persona's bell set back to its
// default after; clean-up by exact id.

const P = '/api/production'
const ALE = '[SEED] Standard ale'
const MIN = 60_000
const recipes = new NeedRecipes()
const batches: number[] = []
const bells: string[] = []

interface Screen {
  turn: { status: string; lock_version: number }
  lines: { id: number | null; use: string | null; section: string; name: string; check: { id: number; lock_version: number } | null }[]
  salts: { salt_id: number; salt_part: string; kettle_timing?: string | null; added_on_brew_day?: boolean; check: { id: number; lock_version: number } | null }[]
  readings: Record<string, { lock_version: number }>
}

test.beforeEach(() => test.slow())
test.afterEach(async () => {
  for (const who of bells.splice(0)) {
    const res = await (await apiAs(who as 'brewer1')).patch('/api/me', { data: { turn_alarm: 'off' } })
    expect(res.status(), await res.text()).toBe(200)
  }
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
const screenOf = async (batchId: number) => (await ok(await (await apiAs('brewer1')).get(base(batchId)))).data as Screen

/** Denver's wall clock at `ms`, "HH:MM" (the screen's times, and what the API reads for a reading's time). */
const denver = (ms: number) => new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Denver', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(ms))

/** A recipe (200 lb grain, one 1 lb hop at 15 minutes in a 60-minute boil), a batch on it today in 2 turns. */
async function setup(label: string) {
  const grain = await makeProduct(`${label} malt`)
  await makeLot(grain, 8, 30)
  const hop = await makeHopProduct(`${label} hop`)
  await makeHopLot(hop, '10', 30, '12')
  const brand = await recipes.brand(label)
  const r = await recipes.recipe(brand.id, `${label} recipe`, [
    { section: 'grist', product_id: grain.id, amount: 200 },
    { section: 'hop_brew_day', ingredient_id: hop.ingredient_id!, form: 'T90 Pellet', amount: 1, minutes: 15 },
  ])
  const made = await ok(
    await (await apiAs('brewer1')).post(`${P}/batches`, {
      data: { brand_id: brand.id, template_id: await templateId(ALE), brew_on: today(), volume_bbl: 14, tank_ids: [], recipe_version_id: r.v10, turns: 2 },
    }),
    201,
  )
  const batchId = (made.data as { batches: { id: number }[] }).batches[0].id
  batches.push(batchId)
  return { batchId }
}

/** Start turn 1 as brewer1 and record the boil's start at the current whole minute; its instant (ms). */
async function boiling(batchId: number): Promise<number> {
  await ok(await (await apiAs('brewer1')).post(`${base(batchId)}/start`, { data: {} }))
  const boilMs = Math.floor(Date.now() / MIN) * MIN
  await ok(await (await apiAs('brewer1')).post(`${base(batchId)}/readings`, { data: { key: 'boil', at: denver(boilMs) } }))
  return boilMs
}

async function setBell(who: 'brewer1' | 'brewer2', value: 'off' | 'alarm' | 'alarm_wake') {
  bells.push(who)
  await ok(await (await apiAs(who)).patch('/api/me', { data: { turn_alarm: value } }))
}

/** A Web Audio stand-in: `window.__alarm.beeps` counts the oscillators started. */
async function stubAudio(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __alarm: { beeps: number; contexts: number }; AudioContext: unknown }
    w.__alarm = { beeps: 0, contexts: 0 }
    class FakeCtx {
      state = 'suspended'
      currentTime = 0
      destination = {}
      constructor() {
        w.__alarm.contexts += 1
      }
      resume() {
        this.state = 'running'
        return Promise.resolve()
      }
      createOscillator() {
        return { type: '', frequency: { value: 0 }, connect() {}, start() { w.__alarm.beeps += 1 }, stop() {} }
      }
      createGain() {
        return { gain: { value: 0 }, connect() {} }
      }
    }
    w.AudioContext = FakeCtx
  })
}

const beeps = (page: Page) => page.evaluate(() => (window as unknown as { __alarm: { beeps: number } }).__alarm.beeps)
const header = (page: Page) => page.getByTestId('turn-header')
const shot = async (page: Page, name: string) => header(page).screenshot({ path: test.info().outputPath(`${name}.png`) })

test.describe('desktop (1440 × 900, brewer1)', () => {
  test.use({ storageState: authFile('brewer1'), viewport: { width: 1440, height: 900 } })

  test('boil running: the step and NEXT; the alarm a minute before the addition, Dismiss, not again on reload; Boil done; 2:10 over in amber', async ({ page }) => {
    const s = await setup('D72 Timers boil')
    const boilMs = await boiling(s.batchId)
    const hop = (await screenOf(s.batchId)).lines.find((l) => l.section === 'hop_brew_day')!
    await setBell('brewer1', 'alarm')
    await stubAudio(page)

    // 17:50 into the boil: 42:10 left; the hop (15 minutes) is due 45 minutes in: in 27:10.
    await page.clock.setFixedTime(boilMs + 17 * MIN + 50_000)
    await page.goto(turnUrl(s.batchId))
    const step = page.getByTestId('turn-timer-step')
    const next = page.getByTestId('turn-timer-next')
    await expect(step.getByTestId('turn-timer-step-label')).toHaveText('BOIL · 60 MIN')
    await expect(step.getByTestId('turn-timer-step-value')).toHaveText(`${denver(boilMs + 60 * MIN)} · 42:10 left`)
    await expect(next.getByTestId('turn-timer-next-label')).toHaveText(`NEXT · ADD ${hop.name.toUpperCase()} 1 LB`)
    await expect(next.getByTestId('turn-timer-next-value')).toHaveText(`${denver(boilMs + 45 * MIN)} · in 27:10`)
    await expect(page.getByText('SINCE START')).toHaveCount(0)
    await page.getByTestId('turn-stage-boil-toggle').click()
    await expect(page.getByTestId(`turn-line-${hop.id}-when`)).toHaveText('in 27:10')

    // Before any gesture, the bell on: "Tap to turn on alarms"; Turn on unlocks the sound.
    const banner = page.getByTestId('turn-alarm-banner')
    await expect(banner.getByTestId('turn-alarm-needs-tap')).toHaveText('Tap to turn on alarms')
    await expect(banner).toHaveAttribute('data-audio', 'locked')
    await shot(page, 'timers-desktop-boil')
    await page.getByTestId('turn-alarm-tap').click()
    await expect(banner).toHaveCount(0)

    // A minute before the hop is due: the banner rings, and keeps ringing until Dismiss.
    await page.clock.setFixedTime(boilMs + 44 * MIN + 5_000)
    await expect(banner.getByTestId('turn-alarm-text')).toHaveText(`Add ${hop.name} 1 lb at ${denver(boilMs + 45 * MIN)}`)
    await expect(banner).toHaveAttribute('data-audio', 'playing')
    await expect.poll(() => beeps(page)).toBeGreaterThan(0)
    await shot(page, 'timers-desktop-alarm')
    await page.getByTestId('turn-alarm-dismiss').click()
    await expect(banner).toHaveCount(0)

    // A reload doesn't bring it back (L7); only the tap line shows (sound needs a tap again on a new page).
    await page.reload()
    await page.clock.setFixedTime(boilMs + 44 * MIN + 30_000)
    await expect(page.getByTestId('turn-timer-step-value')).toContainText('left')
    await expect(banner.getByTestId('turn-alarm-needs-tap')).toBeVisible()
    await expect(page.getByTestId('turn-alarm-dismiss')).toHaveCount(0)
    await expect(banner.getByTestId('turn-alarm-text')).toHaveText('')
    await page.getByTestId('turn-alarm-tap').click()

    // The boil's end: "Boil done 10:48".
    await page.clock.setFixedTime(boilMs + 60 * MIN + 1_000)
    await expect(banner.getByTestId('turn-alarm-text')).toHaveText(`Boil done ${denver(boilMs + 60 * MIN)}`)
    await page.getByTestId('turn-alarm-dismiss').click()
    await expect(banner).toHaveCount(0)

    // Past the end, flame out not recorded: "2:10 over" in amber.
    await page.clock.setFixedTime(boilMs + 62 * MIN + 10_000)
    await expect(step.getByTestId('turn-timer-step-value')).toHaveText(`${denver(boilMs + 60 * MIN)} · 2:10 over`)
    await expect(step).toHaveAttribute('data-over', 'true')
    await expect(step.getByTestId('turn-timer-step-value')).toHaveCSS('color', 'rgb(255, 167, 38)')
    await expect(next.getByTestId('turn-timer-next-label')).toHaveText('NEXT · —')
    await shot(page, 'timers-desktop-over')
  })

  test('Stop 4 (A2): the NEXT box keeps its width at 1440 and 1300 px; a long name ends in "…" with the whole name in a tooltip', async ({ page }) => {
    const s = await setup('D72 Timers next box with a very long hop name for the header')
    const boilMs = await boiling(s.batchId)
    const hop = (await screenOf(s.batchId)).lines.find((l) => l.section === 'hop_brew_day')!
    await page.clock.setFixedTime(boilMs + 17 * MIN + 50_000)
    for (const width of [1440, 1300]) {
      await page.setViewportSize({ width, height: 900 })
      await page.goto(turnUrl(s.batchId))
      const next = page.getByTestId('turn-timer-next')
      const label = next.getByTestId('turn-timer-next-label')
      await expect(label).toHaveText(`NEXT · ADD ${hop.name.toUpperCase()} 1 LB`)
      expect((await next.boundingBox())!.width).toBeLessThanOrEqual(262)
      expect((await page.getByTestId('turn-timer-step').boundingBox())!.width).toBeLessThanOrEqual(262)
      // Cut with "…": the text is wider than its box.
      expect(await label.evaluate((el) => el.scrollWidth > el.clientWidth && getComputedStyle(el).textOverflow === 'ellipsis')).toBe(true)
      await label.hover()
      await expect(page.getByRole('tooltip')).toHaveText(`NEXT · ADD ${hop.name.toUpperCase()} 1 LB`)
      await shot(page, `next-box-${width}`)
      await page.mouse.move(0, 0)
    }
  })

  test('"No step running" and "NEXT · —"; the bell: slashed → outline (saved) → filled → off; a reload keeps it', async ({ page }) => {
    const s = await setup('D72 Timers bell')
    await ok(await (await apiAs('brewer1')).post(`${base(s.batchId)}/start`, { data: {} }))
    bells.push('brewer1')
    await page.goto(turnUrl(s.batchId))
    await expect(page.getByTestId('turn-timer-step-label')).toHaveText('No step running')
    await expect(page.getByTestId('turn-timer-next-label')).toHaveText('NEXT · —')

    const bell = page.getByTestId('turn-bell')
    const me = async () => ((await (await (await apiAs('brewer1')).get('/api/me')).json()) as { turn_alarm: string }).turn_alarm
    await expect(bell).toHaveAttribute('data-state', 'off')
    await expect(bell).toHaveAttribute('aria-label', 'Alarm off')
    expect((await bell.boundingBox())!.height).toBeGreaterThanOrEqual(43.5)
    // The bell sits at the step timer's upper left.
    const [b, box] = await Promise.all([bell.boundingBox(), page.getByTestId('turn-timer-step').boundingBox()])
    expect(b!.x - box!.x).toBeLessThan(12)
    expect(b!.y - box!.y).toBeLessThan(12)

    await bell.click()
    await expect(bell).toHaveAttribute('data-state', 'alarm')
    await expect(bell).toHaveAttribute('aria-label', 'Alarm on')
    await expect.poll(me).toBe('alarm')
    // The desktop tooltip names the state.
    await bell.hover()
    await expect(page.getByRole('tooltip')).toHaveText('Alarm on')

    await bell.click()
    await expect(bell).toHaveAttribute('data-state', 'alarm_wake')
    await expect(bell).toHaveAttribute('aria-label', /^Alarm on, screen kept on/)
    await expect.poll(me).toBe('alarm_wake')
    await bell.click()
    await expect(bell).toHaveAttribute('data-state', 'off')
    await expect.poll(me).toBe('off')

    await bell.click()
    await expect.poll(me).toBe('alarm')
    await page.reload()
    await expect(page.getByTestId('turn-bell')).toHaveAttribute('data-state', 'alarm')

    // The ⋮ menu's help line.
    await page.getByTestId('turn-menu').click()
    await expect(page.getByTestId('turn-menu-bell-help')).toHaveText('Filled bell: alarm, and the screen stays on.')
  })

  test("Lauter's + Add addition adds a salt at kettle fill that shows in Lauter (lead decision 4)", async ({ page }) => {
    const s = await setup('D72 Timers salt')
    await ok(await (await apiAs('brewer1')).post(`${base(s.batchId)}/start`, { data: {} }))
    await page.goto(turnUrl(s.batchId))
    const lauter = page.getByTestId('turn-stage-lauter')
    if ((await lauter.getAttribute('data-open')) !== 'true') await page.getByTestId('turn-stage-lauter-toggle').click()
    await page.getByTestId('turn-add-addition-lauter').click()
    const dialog = page.getByTestId('turn-add-line-dialog')
    await expect(dialog.getByTestId('turn-add-line-section')).toHaveText('Salt')
    await expect(dialog.getByTestId('turn-add-line-timing')).toHaveText('Kettle fill')
    await dialog.getByTestId('turn-add-line-product').fill('Calcium Sulfate')
    await page.getByRole('option', { name: /Calcium Sulfate \(Gypsum\)/ }).first().click()
    await dialog.getByTestId('turn-add-line-amount').fill('2')
    await dialog.getByTestId('turn-add-line-save').click()
    await expect(dialog).toHaveCount(0)
    const salt = (await screenOf(s.batchId)).salts.find((x) => x.added_on_brew_day)!
    expect(salt).toMatchObject({ salt_part: 'kettle', kettle_timing: 'kettle_fill' })
    const row = lauter.getByTestId(`turn-salt-${salt.salt_id}-kettle`)
    await expect(row).toBeVisible()
    await expect(page.getByTestId(`turn-salt-${salt.salt_id}-kettle-detail`)).toContainText('at kettle fill')
  })
})

test.describe('tablet (800 × 1154, breweryDevice)', () => {
  test.use({ storageState: authFile('breweryDevice'), viewport: { width: 800, height: 1154 } })
  let ana: Coded | null = null
  test.beforeAll(async () => {
    ana = await staffWithCode('D72 Timers Ana')
  })
  test.afterAll(async () => retireCoded([ana]))

  test('"Tap to turn on alarms" before any gesture; Join with a code; the device keeps its filled bell; the wide timers', async ({ page }) => {
    const s = await setup('D72 Timers device')
    const boilMs = await boiling(s.batchId)
    await stubAudio(page)
    await page.clock.setFixedTime(boilMs + 17 * MIN + 50_000)
    await page.goto(turnUrl(s.batchId))
    await expect(page.getByTestId('turn-page')).toHaveAttribute('data-layout', 'tablet')

    // The device's own setting (decision 21): the filled bell, and sound waits for a tap.
    const bell = page.getByTestId('turn-bell')
    await expect(bell).toHaveAttribute('data-state', 'alarm_wake')
    await expect(bell).toHaveAttribute('aria-label', /^Alarm on, screen kept on/)
    await expect(page.getByTestId('turn-alarm-needs-tap')).toHaveText('Tap to turn on alarms')

    // Join with Ana's code: the tap that unlocks sound; "Brewing: Ana on <device>"; the bell stays filled.
    await page.getByTestId('turn-join').click()
    await page.getByTestId('turn-staff-code').fill(ana!.code)
    await page.getByTestId('turn-code-submit').click()
    await expect(page.getByTestId('turn-code-dialog')).toHaveCount(0)
    await expect(page.getByTestId('turn-brewer')).toContainText(`Brewing: ${ana!.person.name} on `)
    await expect(page.getByTestId('turn-alarm-banner')).toHaveCount(0)
    await expect(bell).toHaveAttribute('data-state', 'alarm_wake')

    // The wide timers: label, the countdown big, the time under it; the bell in the step timer's slot.
    await expect(page.getByTestId('turn-timer-step-label')).toHaveText('BOIL · 60 MIN')
    await expect(page.getByTestId('turn-timer-step-value')).toHaveText('42:10 left')
    await expect(page.getByTestId('turn-timer-step-sub')).toHaveText(`ends ${denver(boilMs + 60 * MIN)}`)
    await expect(page.getByTestId('turn-timer-next-value')).toHaveText('in 27:10')
    await expect(page.getByTestId('turn-timer-next-sub')).toHaveText(`at ${denver(boilMs + 45 * MIN)}`)
    await expect(page.getByTestId('turn-timer-step-bell-slot').getByTestId('turn-bell')).toBeVisible()
    await expectNoSidewaysScroll(page)
    await shot(page, 'timers-tablet-boil')
  })
})

test.describe('phone (360 × 780, brewer2)', () => {
  test.use({ storageState: authFile('brewer2'), viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true })

  test('the timers side by side: countdown, the time under it, the bell at the upper left', async ({ page }) => {
    const s = await setup('D72 Timers phone')
    const boilMs = await boiling(s.batchId)
    await setBell('brewer2', 'alarm')
    await stubAudio(page)
    await page.clock.setFixedTime(boilMs + 17 * MIN + 50_000)
    await page.goto(turnUrl(s.batchId))
    await expect(page.getByTestId('turn-page')).toHaveAttribute('data-layout', 'phone')
    await expect(page.getByTestId('turn-timer-step-value')).toHaveText('42:10 left')
    await expect(page.getByTestId('turn-timer-step-sub')).toHaveText(`ends ${denver(boilMs + 60 * MIN)}`)
    await expect(page.getByTestId('turn-timer-next-value')).toHaveText('in 27:10')
    await expect(page.getByTestId('turn-timer-next-sub')).toHaveText(`at ${denver(boilMs + 45 * MIN)}`)
    const [step, next, bell] = await Promise.all(['turn-timer-step', 'turn-timer-next', 'turn-bell'].map(async (id) => (await page.getByTestId(id).boundingBox())!))
    expect(Math.abs(step.y - next.y)).toBeLessThan(2)
    expect(next.x).toBeGreaterThan(step.x + step.width - 1)
    expect(bell.height).toBeGreaterThanOrEqual(43.5)
    await expect(page.getByTestId('turn-bell')).toHaveAttribute('data-state', 'alarm')
    await expectNoSidewaysScroll(page)
    await shot(page, 'timers-phone-boil')
  })
})
