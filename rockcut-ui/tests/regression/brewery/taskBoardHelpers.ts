import { expect, type APIRequestContext, type Locator, type Page } from '@playwright/test'
import { addDays, apiAs, apiAsOriginal, carriesTag, denverToday, denverUtc, takeMadeTags, tempTag } from '../scheduler/helpers'
import type { PersonaKey } from '../../config/test-env'

// Shared helpers for the D38 task board specs (tests/regression/brewery/task-board-*.spec.ts).
// They run in their own one-worker project (playwright.config.ts): "Move all to
// today" moves every open past task, so two board specs mustn't overlap.

export { addDays, apiAs, apiAsOriginal, denverToday, denverUtc, tempTag }

export interface ApiTask {
  id: number
  title: string
  due_on: string | null
  position: number
  done: boolean
  /** The first of `assignees`, kept for one release (D53). */
  assignee_id: number | null
  /** D53: everyone on it, first first. */
  assignees: { id: number; name: string }[]
  notes: string | null
  completed_display: string | null
  /** D49: made from a production step (the schedule owns it; null for the board's own). */
  production: { step_id: number; batch_id: number | null; planned: boolean } | null
}

export interface ApiCard extends ApiTask {
  key: string
  locked: boolean
}

export interface ApiBoard {
  today: string
  days: { date: string; cards: ApiCard[]; header: unknown; daily: ApiDailyCard }[]
  unfinished: ApiCard[]
  future: ApiCard[]
}

/** Create a task as `api` (a Brewery member); returns it. */
export async function createTask(api: APIRequestContext, attrs: { title: string; due_on?: string | null; assignee_id?: number | null; assignee_ids?: number[]; notes?: string }) {
  const res = await api.post('/api/boards/brewery/tasks', { data: attrs })
  expect(res.status(), await res.text()).toBe(201)
  return (await res.json()).data as ApiTask
}

export async function completeTask(api: APIRequestContext, id: number, display?: string) {
  const res = await api.post(`/api/boards/brewery/tasks/${id}/complete`, { data: display ? { display } : {} })
  expect(res.status(), await res.text()).toBe(200)
}

export async function getBoard(api: APIRequestContext, from: string, to: string): Promise<ApiBoard> {
  const res = await api.get('/api/boards/brewery/tasks', { params: { from, to } })
  expect(res.status(), await res.text()).toBe(200)
  return (await res.json()).data
}

/**
 * D71: the Brewery board responses this page gets, newest last; call before the
 * page loads. The board (and the Dashboard's Today's tasks card) draws from the
 * newest one, so a check of what it shows compares with `latest()`, not with a
 * later read of the API, which other workers' tasks can change in between.
 */
export function pageBoards(page: Page) {
  const seen: Promise<ApiBoard | null>[] = []
  page.on('response', (r) => {
    if (r.request().method() === 'GET' && r.ok() && new URL(r.url()).pathname === '/api/boards/brewery/tasks')
      seen.push(r.json().then((b: { data: ApiBoard }) => b.data, () => null))
  })
  return {
    /** The newest board the page received (and could still read). */
    latest: async (): Promise<ApiBoard> => {
      const read = (await Promise.all(seen)).filter((b): b is ApiBoard => b !== null)
      expect(read.length, 'the page has loaded no board').toBeGreaterThan(0)
      return read[read.length - 1]
    },
  }
}

/** Titles of one day's cards, in order. */
export async function dayTitles(api: APIRequestContext, date: string): Promise<string[]> {
  const board = await getBoard(api, date, date)
  return board.days[0].cards.map((c) => c.title)
}

export async function futureTitles(api: APIRequestContext): Promise<string[]> {
  const t = denverToday()
  return (await getBoard(api, t, t)).future.map((c) => c.title)
}

/**
 * Delete the tasks this worker's tests made (a recurring one with its later
 * occurrences): the ids given, plus a sweep of the Unfinished card, the Future
 * list and a month either side of today for titles carrying a tag this worker
 * made (`tempTag`; tasks made through the UI, a split series' new occurrences).
 * D71 (probe 1): never another worker's `[TEST-TEMP]` tasks; it used to sweep
 * them all, which deleted other workers' tasks mid-test. Leftovers from a run
 * that died go with the reseed's clean-up. D49: not the linked tasks (a
 * `[TEST-TEMP]` tank's or brand's): they go with their batches.
 */
export async function cleanupTasks(ids: number[]) {
  const api = await apiAs('breweryMgr')
  const today = denverToday()
  const seen = new Set(ids)
  const tags = takeMadeTags()
  for (const [from, to] of [
    [addDays(today, -31), addDays(today, -1)],
    [today, addDays(today, 30)],
  ]) {
    const board = await getBoard(api, from, to)
    for (const c of [...board.unfinished, ...board.future, ...board.days.flatMap((d) => d.cards)]) {
      if (c.title.startsWith('[TEST-TEMP]') && !c.production && carriesTag(c.title, tags)) seen.add(c.id)
    }
  }
  for (const id of seen) {
    // D39: an occurrence goes with its later ones; a one-off ignores the scope.
    const res = await api.delete(`/api/boards/brewery/tasks/${id}`, { params: { scope: 'following', changed: 'remove' } })
    expect([204, 404, 410]).toContain(res.status()) // 410: deleted already (O-1)
  }
}

/** Open the board (optionally on a range) and wait for it. */
export async function openBoard(page: Page, range?: { from: string; to: string }) {
  await page.goto(range ? `/tasks/brewery?from=${range.from}&to=${range.to}` : '/tasks/brewery')
  await expect(page.getByTestId('board-grid')).toBeVisible({ timeout: 20_000 })
}

/**
 * D51 (DEV S13): make the viewport tall enough for the whole board, at least
 * `min`. Call it after `openBoard`. On a shared board (DEV) old tasks in the
 * Unfinished card and other people's tasks make the days taller, so a fixed
 * height can leave a target list below `mouseDrag`'s 80% line. It measures the
 * board grid's bottom, not `scrollHeight`, which a full-height layout keeps at
 * least the viewport's, so each resize would grow it. The grid ends by 75% of
 * the new height. It measures again after each resize, because the layout can
 * reflow.
 */
export async function fitViewportToBoard(page: Page, min = 2600) {
  const width = page.viewportSize()!.width
  for (let i = 0; i < 3; i++) {
    const bottom = await page.getByTestId('board-grid').evaluate((e) => e.getBoundingClientRect().bottom + window.scrollY)
    const height = Math.max(min, Math.ceil(bottom / 0.75))
    if (height === page.viewportSize()!.height) return
    await page.setViewportSize({ width, height })
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => done(null))))
  }
}

/** A task's card on a day (`date`), the Future list (`future`) or the Unfinished card (`unfinished`). */
export const card = (page: Page, id: number, where: string) => page.getByTestId(`task-${id}:${where}`)

/** The card keys in one list, in order. */
export async function listKeys(page: Page, listTestId: string): Promise<string[]> {
  return page
    .getByTestId(listTestId)
    .locator('[data-testid^="task-"][data-done]')
    .evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')!.slice('task-'.length)))
}

/** Wait for the board's next successful write of this kind (move, complete, …). */
/**
 * D74 (S16): reload the board and wait for its tasks read, so a check after it
 * gets its whole timeout once the cards are there (on DEV the read took 4.5 s).
 */
export async function reloadBoard(page: Page) {
  const read = page.waitForResponse((r) => r.request().method() === 'GET' && /^\/api\/boards\/[^/]+\/tasks$/.test(new URL(r.url()).pathname) && r.ok())
  await Promise.all([read, page.reload()])
}

export function boardWrite(page: Page, path: RegExp, method = 'POST') {
  return page.waitForResponse((r) => path.test(new URL(r.url()).pathname) && r.request().method() === method && r.ok())
}

/**
 * Click one of the board's check boxes (a task or a Daily check) and wait for
 * it to show `checked`. Not `locator.check()`: these boxes follow the cached
 * board, which reaches React a tick after the click (TanStack Query batches its
 * updates), and `check()` reads the box back at once, so under load it can see
 * the old state and throw "did not change its state".
 */
export async function setBoardCheck(box: Locator, checked: boolean) {
  await expect(box).toBeChecked({ checked: !checked })
  await box.click()
  await expect(box).toBeChecked({ checked })
}

/**
 * D53: in the task dialog's "Assigned to", click these people (on if off, off
 * if on) and close the list: a multi-select stays open until it's dismissed.
 */
export async function toggleAssignees(page: Page, ids: number[]) {
  await page.getByTestId('task-assignee-select').click()
  for (const id of ids) await page.getByTestId(`task-assignee-option-${id}`).click()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId(`task-assignee-option-${ids[0]}`)).toHaveCount(0)
}

/**
 * D71: the original persona's user id, never the worker's copy: for picking
 * someone in the task boards' assignee picker, which lists the roster only
 * (`originalName` in test-env.ts).
 */
export async function originalId(key: PersonaKey): Promise<number> {
  return userId(await apiAsOriginal(key))
}

/** The persona's user id, from /api/me. */
export async function userId(api: APIRequestContext): Promise<number> {
  return (await (await api.get('/api/me')).json()).user.id
}

/** The lifted item's place in the list (`aria-pressed` marks it; the overlay copy has no sortable wrapper). */
const LIFTED = '[aria-roledescription="sortable"][aria-pressed="true"]'

/**
 * Where the lifted item's placeholder shows in `list`, once nothing in it is
 * still sliding: 'ok' when it's just before `before` (or last, with no
 * `before`), else a few words for the failure message.
 *
 * D71 (fix 2): read from the DOM, not from boxes measured mid-drag. Within a
 * list dnd-kit shows the gap by shifting the cards with transforms (the DOM
 * order changes only when the item moves to another list), so each card's
 * place is its layout slot (`offsetTop`, which transforms don't move) plus the
 * shift dnd-kit set for it (its inline `style.transform`: the target, not a
 * value mid-animation). Scrolling and sliding don't change it.
 */
async function dropSpot(list: Locator, before?: Locator) {
  return list.evaluate(
    (el, beforeEl) => {
      const items = Array.from(el.querySelectorAll<HTMLElement>('[aria-roledescription="sortable"]'))
      // Not while a card is still sliding: callers read boxes once this says 'ok' (mouseDrag
      // reads `before` with the placeholder last; a box read mid-slide is a stale spot).
      if (items.some((e) => e.getAnimations().length > 0)) return 'still moving'
      const shift = (e: HTMLElement) => (e.style.transform && e.style.transform !== 'none' ? new DOMMatrix(e.style.transform).m42 : 0)
      const place = new Map(items.map((e) => [e, e.offsetTop + shift(e)]))
      const shown = items.sort((a, b) => place.get(a)! - place.get(b)!)
      const at = shown.findIndex((e) => e.getAttribute('aria-pressed') === 'true')
      if (at < 0) return 'not in this list'
      if (!beforeEl) return at === shown.length - 1 ? 'ok' : `${at + 1} of ${shown.length}, not last`
      const next = shown.findIndex((e) => e.contains(beforeEl))
      return next === at + 1 ? 'ok' : `${at + 1} of ${shown.length}, with the target card at ${next + 1}`
    },
    before ? await before.elementHandle() : null,
  )
}

/**
 * Before a mouse drag: scroll so `source` is on screen and, as far as that
 * allows, `list` ends above 70% of the screen (room for the placeholder and
 * the route below it). On a shared board (DEV) other tasks make the days
 * taller and can push the target down; scrolling is safe only now, before
 * anything is lifted.
 */
async function frame(page: Page, source: Locator, list: Locator, height: number) {
  await source.scrollIntoViewIfNeeded()
  const s = (await source.boundingBox())!
  const l = (await list.boundingBox())!
  const over = l.y + l.height - height * 0.7
  const room = s.y - 8 // scrolling further would take the source off the top
  if (over > 0 && room > 0) {
    await page.evaluate(
      (dy) =>
        new Promise((done) => {
          window.scrollBy(0, dy)
          requestAnimationFrame(() => done(null))
        }),
      Math.min(over, room),
    )
  }
}

/**
 * Mouse-drag `source` into `list`: to its end, or just before `before` (a
 * card in it). Like a person watching the gap: round to just below the list,
 * up into its bottom edge (the placeholder goes last), then up onto `before`
 * (the placeholder slides in front of it), and let go only once the
 * placeholder shows there. (Dropped straight onto a card from above, a
 * sortable item lands after it; so does one already in front of it.) Moves
 * in steps so the 8px activation distance and the collision checks see it.
 *
 * DEV run 2, S23e: on the straight line in, the placeholder went last, then
 * flicked in front of `before` as the list grew under the pointer, and
 * `before` was still sliding back when its box was read. The pointer went to
 * that stale spot, which was the placeholder's own slot, and the drop
 * landed at the end. So the route comes up from below the list (no cards
 * crossed on the way in), and nothing is read or let go until the
 * placeholder has settled where it should be. A source that can't be lifted
 * (a locked card, the Daily card) gets the same moves with no waiting.
 */
export async function mouseDrag(page: Page, source: Locator, list: Locator, before?: Locator) {
  const vp = page.viewportSize()!
  await frame(page, source, list, vp.height)
  const liftable = await source.evaluate((e) => !!e.closest('[aria-roledescription="sortable"]') && !e.closest('[data-locked="true"]'))
  const s = (await source.boundingBox())!
  await page.mouse.move(s.x + s.width / 2, s.y + s.height / 2)
  await page.mouse.down()
  await page.mouse.move(s.x + s.width / 2 + 12, s.y + s.height / 2 + 12, { steps: 4 })
  if (liftable) await expect(page.locator(LIFTED)).toHaveCount(1)
  let l = (await list.boundingBox())!
  if (l.y + l.height > vp.height * 0.8) {
    // Scrolling under a pointer resting on the board would move the card
    // into whatever list passed beneath it, and resting near an edge sets
    // off auto-scroll: specs that need both ends on screen use a tall viewport.
    throw new Error('mouseDrag: the target list ends near or past the bottom of the screen; use a taller viewport')
  }
  const below = l.y + l.height + 24
  await page.mouse.move(s.x + s.width / 2 + 12, below, { steps: 10 })
  await page.mouse.move(l.x + l.width / 2, below, { steps: 20 })
  // Up into the bottom edge. Lists the pointer crossed may have grown and
  // pushed this one down, so aim again until the placeholder is last.
  await expect(async () => {
    l = (await list.boundingBox())!
    await page.mouse.move(l.x + l.width / 2, l.y + l.height - 4, { steps: 3 })
    if (liftable) expect(await dropSpot(list)).toBe('ok')
  }).toPass({ timeout: 10_000 })
  if (before) {
    // Read with the placeholder last and nothing shifted, so this is where `before` sits.
    const b = (await before.boundingBox())!
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 10 })
    if (liftable) await expect.poll(() => dropSpot(list, before), { timeout: 10_000 }).toBe('ok')
  }
  await page.mouse.up()
}

/**
 * D39: a long-press drag with a finger (CDP touch events) from `source` into
 * `list`, at its end or just before `before`, letting go only once the
 * placeholder shows where it should (`dropSpot`).
 *
 * D71 (fix 2; D70's S73 findings): it aims at the target itself (`before`, or
 * the list's bottom edge with no `before`), kept in the middle of the screen.
 * It used to rest at an edge until the list's bottom was on screen first; on a
 * long list that put a `before` near the top, the finger chased it up, the
 * page scrolled under it, and the card was let go in the wrong list. Each step
 * reads the target's box again: the page can scroll while the item is lifted.
 */
export async function touchDrag(page: Page, source: Locator, list: Locator, before?: Locator) {
  const cdp = await page.context().newCDPSession(page)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', points: [number, number][]) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y]) => ({ x, y })) })
  const vp = page.viewportSize()!
  await source.scrollIntoViewIfNeeded()
  const s = (await source.boundingBox())!
  const x = s.x + Math.min(30, s.width / 2)
  let y = s.y + s.height / 2
  const slide = async (to: number, steps = 8) => {
    const from = y
    for (let i = 1; i <= steps; i++) await touch('touchMove', [[x, from + ((to - from) * i) / steps]])
    y = to
  }
  // The long press lifts it (the board's touch sensor has a press delay); wait for the lift, not a time.
  await touch('touchStart', [[x, y]])
  await expect(page.locator(LIFTED)).toHaveCount(1)

  // `before`'s layout slot on screen: where it's drawn, less the shift dnd-kit draws it with.
  // D71 (S73 local, the placeholder settling one below `before`): dnd-kit hit-tests the finger
  // against each card's slot without its transform (`getTransformAgnosticClientRect`), so a
  // finger at the middle of where a shifted card is drawn can be over the next card's slot.
  const slot = async () => {
    const r = await before!.evaluate((e) => {
      const card = (e.closest('[aria-roledescription="sortable"]') as HTMLElement | null) ?? (e as HTMLElement)
      const box = card.getBoundingClientRect()
      const t = getComputedStyle(card).transform
      const dy = t && t !== 'none' ? new DOMMatrix(t).m42 : 0
      return { top: box.top - dy, height: box.height }
    })
    return r
  }
  // Where the finger goes: the middle of `before`'s slot, or just inside the list's bottom edge.
  const target = async () => {
    if (before) {
      const b = await slot()
      return b.top + b.height / 2
    }
    const b = (await list.boundingBox())!
    return b.y + b.height - 4
  }
  // 1. Bring the target into the middle of the screen. A finger resting near an edge makes
  //    @dnd-kit scroll the page; it rests at the edge toward the target until the target is
  //    between 30% and 70% of the screen (or the page can't scroll further that way).
  const [high, low] = [vp.height * 0.3, vp.height * 0.7]
  await expect(async () => {
    const t = await target()
    const [atTop, atEnd] = await page.evaluate(() => [
      window.scrollY <= 0,
      Math.ceil(window.scrollY + window.innerHeight) >= document.documentElement.scrollHeight,
    ])
    if (t > low && !atEnd) await slide(vp.height - 4, 4)
    else if (t < high && !atTop) await slide(4, 4)
    else return
    throw new Error(`target at ${Math.round(t)}, still scrolling`)
  }).toPass({ timeout: 20_000, intervals: [100] })

  // 2. Aim, reading the boxes again each time, until the placeholder shows there. With no
  //    `before`, into the list's bottom edge (it goes last). With `before`: within a list the
  //    lifted card takes the place of the card under the finger, after it if the lifted card is
  //    above it now and before it if below (as any sortable list). So the finger goes to
  //    `before`'s slot when the lifted card is below it, else to the slot of the card just
  //    before `before` (the lifted card's own, if it's already there). D71 (S73 local): the
  //    finger crossing the list on its way in can put the lifted card above `before`; aiming
  //    at `before` then moved it past.
  await expect(async () => {
    if (before) {
      const aim = await list.evaluate((el, beforeEl) => {
        const items = Array.from(el.querySelectorAll<HTMLElement>('[aria-roledescription="sortable"]'))
        const a = items.findIndex((e) => e.getAttribute('aria-pressed') === 'true')
        const t = items.findIndex((e) => e.contains(beforeEl))
        if (a < 0 || t < 0) return null
        const card = a > t ? items[t] : items[t - 1]
        // Its slot: where it's drawn, less the shift dnd-kit draws it with (see `slot`).
        const r = card.getBoundingClientRect()
        const cs = getComputedStyle(card).transform
        const dy = cs && cs !== 'none' ? new DOMMatrix(cs).m42 : 0
        return r.top - dy + r.height / 2
      }, await before.elementHandle())
      // Not in this list yet: head for `before`'s slot, which takes it in.
      await slide(aim ?? (await target()), 4)
    } else {
      await slide(await target(), 4)
    }
    await expect.poll(() => dropSpot(list, before), { timeout: 2_000 }).toBe('ok')
  }).toPass({ timeout: 15_000 })
  await touch('touchEnd', [])
}

/**
 * Move a task back to a day through the API (to put shared data back after a
 * spec). D49: a linked task moves its step, "move only" by default (the
 * board's own tasks ignore the answer). D56 decision 13: a brew day moved past
 * its own non-plain steps needs "move all".
 */
export async function moveTask(api: APIRequestContext, id: number, dueOn: string | null, beforeId: number | null = null, answer: 'move_only' | 'move_all' = 'move_only') {
  const res = await api.post(`/api/boards/brewery/tasks/${id}/move`, { data: { due_on: dueOn, before_id: beforeId, answer } })
  expect(res.status(), await res.text()).toBe(200)
}

/** "Mon 10/12", as the board labels a day. */
export const dayLabel = (key: string) =>
  new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', month: 'numeric', day: 'numeric' })
    .format(new Date(`${key}T12:00:00Z`))
    .replace(',', '')

// ── Daily card (S24–S31) ─────────────────────────────────────────────

export interface ApiDailyItem {
  id: number
  name: string
  position: number
  active: boolean
}

export interface ApiDailyCard {
  date: string
  done: number
  total: number
  items: { daily_item_id: number; name: string; active: boolean; checked: boolean; completed_by_name: string | null }[]
}

/** The four items every Daily card starts with, in order. */
export const DEFAULT_DAILY_ITEMS = ['Backups', 'Gravities', 'Temps', 'Pressures']

export async function dailyItems(api: APIRequestContext): Promise<ApiDailyItem[]> {
  const res = await api.get('/api/boards/brewery/daily_items')
  expect(res.status(), await res.text()).toBe(200)
  return (await res.json()).data
}

export async function dailyCard(api: APIRequestContext, date: string): Promise<ApiDailyCard> {
  return (await getBoard(api, date, date)).days[0].daily
}

/**
 * Take a tick a spec made off again. A retired item's ticks can't be unticked
 * (D39 Decision 1), so a retired one is restored, unticked and retired again.
 */
export async function removeTick(api: APIRequestContext, date: string, itemId: number) {
  const path = `/api/boards/brewery/daily_checks/${date}/${itemId}`
  const res = await api.delete(path)
  if (res.status() !== 422) return expect([204, 404], await res.text()).toContain(res.status())
  expect((await res.json()).error).toBe('retired')
  expect((await api.post(`/api/boards/brewery/daily_items/${itemId}/restore`)).status()).toBe(200)
  expect((await api.delete(path)).status()).toBe(204)
  expect((await api.patch(`/api/boards/brewery/daily_items/${itemId}`, { data: { active: false } })).status()).toBe(200)
}

/** Tick (or untick) one Daily check through the API. */
export async function setCheck(api: APIRequestContext, date: string, itemId: number, checked: boolean) {
  const path = `/api/boards/brewery/daily_checks/${date}/${itemId}`
  const res = checked ? await api.put(path) : await api.delete(path)
  expect([200, 204], await res.text()).toContain(res.status())
}

/**
 * Put the Daily items back: the four defaults by their ids, with their names,
 * active (restored if a spec retired one), in order; every other active item
 * retired.
 */
export async function restoreDailyItems(defaults: ApiDailyItem[]) {
  // D71 (probe 1): nothing to put back without the defaults (from an empty list it would retire every item).
  if (defaults.length === 0) return
  const api = await apiAs('breweryMgr')
  const isDefault = (item: ApiDailyItem) => defaults.some((d) => d.id === item.id)
  // Every other item goes first, so a retired default has room (and its name) to come back.
  for (const item of await dailyItems(api)) {
    if (isDefault(item)) continue
    const res = await api.patch(`/api/boards/brewery/daily_items/${item.id}`, { data: { active: false } })
    expect(res.status(), await res.text()).toBe(200)
  }
  // D39: a default a spec retired comes back through Restore.
  const listed = await api.get('/api/boards/brewery/daily_items', { params: { include_retired: 'true' } })
  for (const item of (await listed.json()).data as ApiDailyItem[]) {
    if (item.active || !isDefault(item)) continue
    const res = await api.post(`/api/boards/brewery/daily_items/${item.id}/restore`)
    expect(res.status(), await res.text()).toBe(200)
  }
  for (const item of await dailyItems(api)) {
    const original = defaults.find((d) => d.id === item.id)!
    if (item.name === original.name) continue
    const res = await api.patch(`/api/boards/brewery/daily_items/${item.id}`, { data: { name: original.name } })
    expect(res.status(), await res.text()).toBe(200)
  }
  const res = await api.put('/api/boards/brewery/daily_items/order', { data: { ids: defaults.map((d) => d.id) } })
  expect(res.status(), await res.text()).toBe(200)
  expect((await dailyItems(api)).map((i) => i.name)).toEqual(DEFAULT_DAILY_ITEMS)
}
