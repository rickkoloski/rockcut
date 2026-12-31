import { expect, type APIRequestContext, type Locator, type Page } from '@playwright/test'
import { addDays, apiAs, denverToday, tempTag } from '../scheduler/helpers'
import { createTank, retireTanks, shortTag, succeeds, templates } from './helpers'

// D47 helpers: the schedule through the API, and the Gantt in the page.
// Every spec makes its own [TEST-TEMP] brand, tanks and batches and removes
// them afterwards (`Made.cleanup`); a reseed's cleanup catches leftovers.

const P = '/api/production'

export interface SStep {
  id: number
  batch_id: number | null
  tank_id: number | null
  name: string
  type_name: string | null
  behavior: string | null
  marker: boolean
  first_brew: boolean
  vessel_index: number
  due_on: string
  done_on: string | null
  notes: string | null
  assignee_id: number | null
  temperature: number | null
  detail: string | null
  package_partial: boolean
  added: boolean
  ramp_group: string | null
}

export interface SBatch {
  id: number
  brand_id: number
  label: string
  p_number: string | null
  batch_number: string | null
  status: string
  pencilled: boolean
  split_parent_id: number | null
  part_number: number | null
  vessels: { vessel_index: number; tank_id: number | null }[]
  steps: SStep[]
  links: { id: number; from_step_id: number; to_step_id: number; default_answer: string }[]
}

export interface SFlag {
  key: string
  kind: string
  message: string
  signature: string
  batch_ids: number[]
  tank_id: number | null
  signed_off: boolean
  was_signed_off: boolean
  /** D49: a pencilled batch's flags: listed, not counted. */
  muted?: boolean
}

export interface Sched {
  today: string
  batches: SBatch[]
  cips: SStep[]
  statuses: { tank_id: number; line: string; alert: boolean; state: string; batch_label: string | null }[]
  flags: SFlag[]
  tanks: { id: number; name: string }[]
  next_batch_number: string
}

export const today = () => denverToday()
export { addDays }

/**
 * D71: the schedule responses this page gets, newest last; call before the
 * page loads. The Gantt draws from the newest one, so a check of what it shows
 * compares with `latest()`, not with a later read of the API, which another
 * worker's batches can change in between.
 */
export function pageSchedules(page: Page) {
  // A body is gone once the page navigates away: that response is skipped.
  const seen: Promise<Sched | null>[] = []
  page.on('response', (r) => {
    if (r.request().method() === 'GET' && r.ok() && new URL(r.url()).pathname === `${P}/schedule`)
      seen.push(r.json().then((b: { data: Sched }) => b.data, () => null))
  })
  return {
    /** The newest schedule the page received (and could still read). */
    latest: async (): Promise<Sched> => {
      const read = (await Promise.all(seen)).filter((s): s is Sched => s !== null)
      expect(read.length, 'the page has loaded no schedule').toBeGreaterThan(0)
      return read[read.length - 1]
    },
  }
}

/** The number on the toolbar's Flags chip for a schedule: every flag but the muted ones (`flagChip` / `counted` in src/lib/gantt.ts). */
export const chipCount = (s: Sched) => s.flags.filter((f) => !f.muted).length

async function ok<T>(res: Awaited<ReturnType<APIRequestContext['get']>>, status = 200): Promise<T> {
  expect(res.status(), await res.text()).toBe(status)
  return (await res.json()) as T
}

/** The schedule from 300 days back to 400 ahead (every batch a spec makes). */
export async function schedule(api?: APIRequestContext): Promise<Sched> {
  const t = today()
  const body = await ok<{ data: Sched }>(await (api ?? (await apiAs('brewer1'))).get(`${P}/schedule?from=${addDays(t, -300)}&to=${addDays(t, 400)}`))
  return body.data
}

export const batchOf = async (id: number) => (await schedule()).batches.find((b) => b.id === id)!
export const stepOf = (b: SBatch, name: string) => b.steps.find((s) => s.name === name)!

/** The P-numbers now, by batch id. */
export async function pNumbers(): Promise<Map<number, string>> {
  return new Map((await schedule()).batches.filter((b) => b.p_number).map((b) => [b.id, b.p_number!]))
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * D70 §3.6: a batch label as a RegExp source with its P- or X-number loose.
 * Those numbers count every planned batch (D46 §3.5, D49 §3.12b), so another
 * worker's batch can shift one between a spec reading a label and the page
 * showing it. The brand (the spec's own [TEST-TEMP] one), the letter, and a
 * part's ".n" stay exact; a brewed "#40" stays exact.
 */
export const labelSource = (label: string) => esc(label).replace(/ ([PX])\d+(?=(\\\.\d+)?$)/, ' $1\\d+')

/**
 * D71: a linked task's title ("<tank> · <brand> P3 · <step>", a part "P3.1") as a
 * RegExp source with its P- or X-number loose, for the same reason as `labelSource`.
 */
const titleSource = (title: string) => esc(title).replace(/ ([PX])\d+(?=(\\\.\d+)? · )/, ' $1\\d+')
/** The whole linked-task title, its P- or X-number loose. */
export const looseTitle = (title: string) => new RegExp(`^${titleSource(title)}$`)
/** The same, anywhere in the text (toContainText, a checkbox's name). */
export const looseTitleIn = (title: string) => new RegExp(titleSource(title))

type Said = string | number | { label: string }
const source = (strings: TemplateStringsArray, values: Said[]) =>
  strings.reduce((out, s, i) => {
    const v = values[i - 1]
    return out + (typeof v === 'object' ? labelSource(v.label) : esc(String(v))) + esc(s)
  })

/** The whole text, a batch (`${b}`) standing for its label with any number: said`${b} → ${tank.name}.` */
export const said = (strings: TemplateStringsArray, ...values: Said[]) => new RegExp(`^${source(strings, values)}$`)
/** The same, anywhere in the text (for toContainText). */
export const saying = (strings: TemplateStringsArray, ...values: Said[]) => new RegExp(source(strings, values))

/**
 * The "Batch numbers updated: Enos P2 → P3, …" list in a message, by brand.
 * The server writes it in the same transaction as the change, so it's exact
 * even while other batches come and go: the place for relative checks.
 */
export function renumberings(text: string): { brand: string; letter: string; from: number; to: number }[] {
  const list = text.match(/Batch numbers updated: (.*)\.$/)?.[1]
  if (!list) return []
  return list.split(', ').map((entry) => {
    const m = entry.match(/^(.*) ([PX])(\d+) → [PX](\d+)$/)
    if (!m) throw new Error(`not a renumbering: ${entry}`)
    return { brand: m[1], letter: m[2], from: Number(m[3]), to: Number(m[4]) }
  })
}

export async function templateId(name: string): Promise<number> {
  return (await templates()).find((t) => t.name === name)!.id
}

/**
 * The seed batches (no `[TEST-TEMP]` in the label) as one line per batch,
 * vessel and step: what a spec must never change (BRIEF rule 4; DEV run 5
 * found one moved). Compared before and after each test by `Made`.
 */
export async function seedState(): Promise<string[]> {
  const sched = await schedule()
  return sched.batches
    .filter((b) => !b.label.includes('[TEST-TEMP]'))
    // By id, never by number: any planned batch, a spec's own or another worker's,
    // may shift the seed's P- or X-numbers (D70 §3.6; allowed). Its state, tanks and days may not change.
    .flatMap((b) => {
      const name = `${b.label.replace(/ [PX]\d+(\.\d+)?$/, '')} (batch ${b.id})`
      return [
        `${name}: ${b.status}${b.pencilled ? ', pencilled' : ''}`,
        ...b.vessels.map((v) => `${name} vessel ${v.vessel_index}: tank ${v.tank_id}`),
        ...b.steps.map((st) => `${name} ${st.name} (step ${st.id}): due ${st.due_on}, done ${st.done_on}`),
      ]
    })
    .sort()
}

/** What a spec made; `cleanup()` in afterAll removes it (brewed batches are un-checked first). */
export class Made {
  brands: number[] = []
  tanks: number[] = []
  batches: number[] = []
  cips: number[] = []
  /** The seed as the test found it: taken at its first write through `Made`, checked by `cleanup()`. */
  private seed: string[] | null = null

  private async before() {
    this.seed ??= await seedState()
  }

  async brand(label: string): Promise<{ id: number; name: string }> {
    await this.before()
    const name = tempTag(label)
    const b = (await ok<{ data: { id: number; name: string } }>(await (await apiAs('brewer1')).post('/api/brands', { data: { name } }), 201)).data
    this.brands.push(b.id)
    return b
  }

  async tank(label: string, capacity = 20) {
    await this.before()
    const t = await createTank(shortTag(label), capacity)
    this.tanks.push(t.id)
    return t
  }

  async plan(attrs: { brand_id: number; template: string; brew_on: string; volume?: number; tank_ids?: (number | null)[]; two_days?: boolean; pencilled?: boolean }): Promise<SBatch> {
    await this.before()
    const body = await ok<{ data: { batches: SBatch[] } }>(
      await (await apiAs('brewer1')).post(`${P}/batches`, {
        data: {
          brand_id: attrs.brand_id,
          template_id: await templateId(attrs.template),
          brew_on: attrs.brew_on,
          volume_bbl: attrs.volume ?? 20,
          brew_two_days: attrs.two_days ?? false,
          tank_ids: attrs.tank_ids ?? [],
          ...(attrs.pencilled ? { pencilled: true } : {}),
        },
      }),
      201,
    )
    const b = body.data.batches[0]
    this.batches.push(b.id)
    return b
  }

  /**
   * Check a step off through the API on its own day (a first Brew day takes
   * `number`). D66 Stop 2: a batch with a recipe and no turn brewed is
   * approved as "No brew record" (the flag is ignored where it isn't asked).
   */
  async checkOff(step: SStep, number?: string) {
    return ok(
      await (await apiAs('brewer1')).post(`${P}/steps/${step.id}/complete`, {
        data: { done_on: step.due_on, batch_number: number, answer: 'move_only', no_brew_record: true },
      }),
    )
  }

  /**
   * Split parents are un-split first (a part's finished steps and the Split
   * are un-checked; D48 M2 refuses to delete a split parent), and every
   * request has to succeed, so a leak fails the spec instead of the next one.
   */
  async cleanup() {
    await this.removeMine()
    // The seed is read-only for specs: a change fails the test that made it, by name.
    const seed = this.seed
    this.seed = null
    if (seed) {
      const now = await seedState()
      const changed = [...now.filter((l) => !seed.includes(l)).map((l) => `now:  ${l}`), ...seed.filter((l) => !now.includes(l)).map((l) => `was:  ${l}`)]
      expect(changed, 'this test changed the seed schedule').toEqual([])
    }
  }

  private async removeMine() {
    const api = await apiAs('brewer1')
    const sched = await schedule()
    // Batches the spec planned, and any it planned through the page under its brands (parts go with their parent).
    const ids = new Set(this.batches.splice(0))
    for (const b of sched.batches) if (this.brands.includes(b.brand_id) && !b.split_parent_id) ids.add(b.id)
    for (const id of ids) {
      const b = sched.batches.find((x) => x.id === id)
      if (!b) continue
      const parts = sched.batches.filter((x) => x.split_parent_id === id)
      if (parts.length) {
        const done = parts.flatMap((p) => p.steps).filter((s) => s.done_on)
        done.sort((x, y) => y.done_on!.localeCompare(x.done_on!))
        for (const s of done) await succeeds(api.post(`${P}/steps/${s.id}/uncomplete`), `un-check step ${s.id} of a part of batch ${id}`)
        const split = b.steps.find((s) => s.behavior === 'split' && s.done_on)
        if (split) await succeeds(api.post(`${P}/steps/${split.id}/uncomplete`), `un-check the Split of batch ${id}`)
        await succeeds(api.delete(`${P}/batches/${id}/split`), `undo the split of batch ${id}`)
      }
      if (b.status !== 'planned') {
        // Brew day stays done while a step after it is (DEV QA Y2; D56 decision 26's mirror): those
        // first, retests before their tests (a done retest holds its test), latest first.
        // Read again: undoing a split above changed the parent's steps.
        const steps = (parts.length ? (await batchOf(id)).steps : b.steps) as (SStep & { pre_brew?: boolean; retest_of_id?: number | null })[]
        const depth = (s: (typeof steps)[number]): number => {
          const up = s.retest_of_id == null ? undefined : steps.find((x) => x.id === s.retest_of_id)
          return up ? 1 + depth(up) : 0
        }
        const after = steps.filter((s) => s.done_on && s.behavior !== 'brew' && !s.pre_brew)
        after.sort((x, y) => depth(y) - depth(x) || y.done_on!.localeCompare(x.done_on!) || y.id - x.id)
        for (const s of after) await succeeds(api.post(`${P}/steps/${s.id}/uncomplete`), `un-check step ${s.id} of batch ${id}`)
        const brew = steps.find((s) => s.first_brew && s.done_on)
        if (brew) await succeeds(api.post(`${P}/steps/${brew.id}/uncomplete`), `un-check brew day of batch ${id}`)
      }
      await succeeds(api.delete(`${P}/batches/${id}`), `delete batch ${id}`)
    }
    // Standalone CIPs: the spec's own, and any it added through the page on its tanks. A 404 is one the spec already deleted.
    const cips = new Set([...this.cips.splice(0), ...sched.cips.filter((c) => c.tank_id && this.tanks.includes(c.tank_id)).map((c) => c.id)])
    for (const id of cips) await succeeds(api.delete(`${P}/cips/${id}`), `delete CIP ${id}`, [404])
    await retireTanks(this.tanks.splice(0))
    for (const id of this.brands.splice(0)) await succeeds(api.delete(`/api/brands/${id}`), `delete brand ${id}`)
  }
}

// ── The Gantt in the page ──

export const gantt = (page: Page) => page.getByTestId('gantt')

export async function openGantt(page: Page) {
  await page.goto('/brewery/production')
  await expect(page.getByTestId('gantt-inner')).toBeVisible()
}

/**
 * D71 (layout a, steps P41–P44): move the pointer off the chart (to the top bar) and wait
 * until no tooltip is open. A dialog closing leaves the pointer where its button was, over
 * the chart; with other workers' batches on it, that can be another batch's bar, whose
 * tooltip opens there. A bar's tooltip is interactive and shown under the dot row, so the
 * next click (a dot, then the step dialog's Close: tooltips sit above dialogs) lands on the
 * tooltip, which stays open while the pointer is on it.
 */
export async function clearTooltips(page: Page) {
  await page.mouse.move(page.viewportSize()!.width / 2, 2)
  await expect(page.locator('.MuiTooltip-popper')).toHaveCount(0)
}

/** Toolbar → Add process ▾ → Plan batch… or CIP & Sanitize… (D48 §3.6). */
export async function addProcess(page: Page, which: 'plan' | 'cip') {
  await page.getByTestId('gantt-add-process').click()
  await page.getByTestId(which === 'plan' ? 'gantt-plan' : 'gantt-add-cip').click()
}

/** Pixels per day in the page now. */
export async function dayPx(page: Page): Promise<number> {
  const from = await page.getByTestId('gantt-from').inputValue()
  const to = await page.getByTestId('gantt-to').inputValue()
  const days = Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1
  return (await page.getByTestId('gantt-dates').boundingBox())!.width / days
}

/**
 * The x the Gantt has drawn `el` at during a drag: its lifted style is
 * `translate(snapped days × px, …)` (GanttGrid `lifted`). 0 when not lifted.
 */
export const liftedX = (el: Locator) => el.evaluate((e) => new DOMMatrix(getComputedStyle(e).transform === 'none' ? '' : getComputedStyle(e).transform).m41)

/**
 * D71 (probe 11, P55–P57): a point on `el` where it is the topmost element, its box read
 * again each try: a dialog's backdrop still fading out, or a refetch that re-laid the rows
 * (the Unassigned lane stacks every worker's batches), would otherwise take the press.
 * D66: the snackbar sits over the grid's bottom rows; when it covers `el`, Escape closes it.
 * D74 (X2): `dragToLane` presses here too.
 */
async function topmostPoint(el: Locator, at: (box: { x: number; y: number; width: number; height: number }) => [number, number]) {
  const page = el.page()
  let [x, y] = [0, 0]
  await expect
    .poll(async () => {
      ;[x, y] = at((await el.boundingBox())!)
      const under = await el.evaluate((e, [px, py]) => {
        const top = document.elementFromPoint(px, py)
        if (top && (top === e || e.contains(top))) return 'el'
        return top?.closest('[data-testid="gantt-snack"]') ? 'snack' : 'other'
      }, [x, y])
      if (under === 'snack') await page.keyboard.press('Escape')
      return under === 'el'
    })
    .toBe(true)
  return [x, y] as const
}

/** Drag `el` by whole days (and `dy` pixels) with the mouse, in small steps. */
export async function dragBy(page: Page, el: Locator, days: number, dy = 0, at?: { x?: number }) {
  await clearTooltips(page) // D71: another worker's bar tooltip would take the press
  await el.scrollIntoViewIfNeeded()
  const px = await dayPx(page)
  const [x, y] = await topmostPoint(el, (box) => [box.x + (at?.x ?? box.width / 2), box.y + box.height / 2])
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + Math.sign(days || 1) * 6, y + Math.sign(dy) * 6, { steps: 3 })
  await page.mouse.move(x + days * px, y + dy, { steps: 12 })
  // D70: let go once the Gantt has drawn the element at the new day (was a 100 ms pause).
  await expect.poll(async () => Math.round((await liftedX(el)) / px)).toBe(days)
  await page.mouse.up()
}

/**
 * Press `el` (at `x` px into it) and move to the middle of the row
 * `gantt-lane-…` named by `laneId`. When it's off the grid, the pointer waits
 * in the grid's edge zone and the grid scrolls itself (D48 auto-scroll). The
 * button stays down: the caller checks the hint or drop row, then releases.
 * `tick` runs while it waits: with `page.clock` installed, the scrolling
 * frames only come when the clock moves.
 */
export async function dragToLane(page: Page, el: Locator, laneId: string, x = 20, tick?: () => Promise<void>) {
  await clearTooltips(page) // D71: another worker's bar tooltip would take the press
  await el.scrollIntoViewIfNeeded()
  // D74 (X2): after a refused drop the snackbar and the refetch's re-laid rows can sit
  // where the box was read; press only where `el` is on top, as `dragBy` does.
  const [px, py] = await topmostPoint(el, (box) => [box.x + x, box.y + box.height / 2])
  // The press started a drag: the element is drawn lifted (GanttGrid `lifted`: a transform, a
  // shadow). No hint yet: a move of 0 days in its own row has none.
  const look = () => el.evaluate((e) => `${getComputedStyle(e).transform} ${getComputedStyle(e).boxShadow}`)
  const resting = await look()
  await page.mouse.move(px, py)
  await page.mouse.down()
  await page.mouse.move(px, py + 6, { steps: 3 })
  await expect.poll(look, { message: `the press on its way to ${laneId} didn't start a drag` }).not.toBe(resting)
  await followToLane(page, px, laneId, py, tick)
}

/**
 * D70: wait for the grid's auto-scroll to move it (a frame of D48's edge
 * scroll), at most 1 s, instead of a fixed 40 ms step; the caller then looks
 * at the lane again.
 */
async function nextScroll(page: Page) {
  await gantt(page).evaluate(
    (e) =>
      new Promise<void>((done) => {
        const [top, left, t0] = [e.scrollTop, e.scrollLeft, performance.now()]
        const look = () => (e.scrollTop !== top || e.scrollLeft !== left || performance.now() - t0 > 1000 ? done() : requestAnimationFrame(look))
        requestAnimationFrame(look)
      }),
  )
}

/** Where `followToLane` left the pointer, for `keepOnLane`. */
let [pointerX, pointerY] = [0, 0]

/**
 * D74 (X2 repeats): during a drag, after `followToLane`: the pointer is still on the row
 * `laneId`, else it moves to the row's middle again. Another worker's new tank re-lays the
 * rows (each schedule refetch), so the row can move from under a pointer that got there.
 * True when it was still there.
 */
export async function keepOnLane(page: Page, laneId: string) {
  const lane = (await page.getByTestId(laneId).boundingBox())!
  if (pointerY > lane.y + 2 && pointerY < lane.y + lane.height - 2) return true
  pointerY = lane.y + Math.min(lane.height, 54) / 2
  await page.mouse.move(pointerX, pointerY, { steps: 3 })
  return false
}

/** During a drag: move to the middle of the row `laneId`, waiting in the edge zone while the grid scrolls to it. */
export async function followToLane(page: Page, px: number, laneId: string, startY?: number, tick?: () => Promise<void>) {
  const grid = (await gantt(page).boundingBox())!
  const from = startY ?? grid.y + grid.height / 2
  const [top, bottom] = [grid.y + 47 + 45, grid.y + grid.height - 45]
  for (let i = 0; i < 200; i++) {
    const lane = (await page.getByTestId(laneId).boundingBox())!
    const mid = lane.y + Math.min(lane.height, 54) / 2
    if (mid > top && mid < bottom) {
      await page.mouse.move(px, mid, { steps: 6 })
      ;[pointerX, pointerY] = [px, mid]
      return
    }
    // The last (or first) row can't leave the edge zone: once the grid
    // can't scroll further that way, aim at the part of the row in view.
    const scroll = await gantt(page).evaluate((e) => ({ at: e.scrollTop, max: e.scrollHeight - e.clientHeight, view: e.clientHeight }))
    if ((mid >= bottom && scroll.at >= scroll.max - 1) || (mid <= top && scroll.at <= 0)) {
      const [lo, hi] = [Math.max(lane.y, grid.y + 48), Math.min(lane.y + lane.height, grid.y + scroll.view - 2)]
      if (hi - lo < 8) throw new Error(`${laneId} is out of the grid's reach`)
      await page.mouse.move(px, (lo + hi) / 2, { steps: 6 })
      ;[pointerX, pointerY] = [px, (lo + hi) / 2]
      return
    }
    // In the edge zone, and far enough from the press to count as heading there.
    const y = mid >= bottom ? Math.max(grid.y + grid.height - 8, from + 20) : Math.min(grid.y + 47 + 8, from - 20)
    await page.mouse.move(px, y, { steps: 3 })
    if (tick) await tick()
    else await nextScroll(page)
  }
  throw new Error(`${laneId} never scrolled into the grid`)
}

/** The last message shown (the Undo snackbar). */
export const snack = (page: Page) => page.getByTestId('gantt-snack-text').last()

export async function undo(page: Page) {
  await page.getByTestId('gantt-undo').click()
  await expect(snack(page)).toHaveText('Undone.')
}

/**
 * A brand from the Plan or batch dialog's Brand menu without depending on where
 * it sits in the list (Stop 4, lead): [TEST-TEMP] brands with recipes can't be
 * deleted, so the menu grows between reseeds (on DEV too), and a click on an
 * option that had to be scrolled to could land on nothing (`:163` failed so).
 * The option is focused and chosen with Enter, the menu must close and the
 * select must show the brand; else the pick is tried again.
 */
export async function pickBrand(page: Page, select: 'plan-brand' | 'batch-brand', brand: { id: number; name: string }) {
  await pickOption(page, select, `${select}-${brand.id}`, brand.name)
}

/**
 * The option `option` from the select `select`, as `pickBrand` picks a brand. D74 (P123):
 * a click on an option can highlight it without choosing it when the list re-renders
 * under the press (another worker adds or retires a tank); Enter on the focused option
 * doesn't depend on where it sits. `text`: what the select shows after (the option's own
 * text if not given).
 */
export async function pickOption(page: Page, select: string, option: string, text?: string) {
  await expect(async () => {
    // A menu left open by a try that didn't take (Escape only then: it would close the dialog).
    if ((await page.getByRole('listbox').count()) > 0) await page.keyboard.press('Escape')
    await page.getByTestId(select).click()
    const item = page.getByTestId(option)
    await expect(item).toBeAttached()
    const shows = text ?? (await item.innerText()).trim()
    await item.focus()
    await item.press('Enter')
    await expect(page.getByRole('listbox')).toHaveCount(0, { timeout: 2000 })
    await expect(page.getByTestId(select)).toHaveText(shows, { timeout: 2000 })
  }).toPass({ timeout: 15_000 })
}
