import { test, expect, request, type APIRequestContext } from '@playwright/test'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { authFile, authFileOf, type PersonaKey } from '../config/test-env'
import { activeProfile } from '../config/targets'
import { tagRequests } from '../config/e2eTag'
import { acquireWorkerLock, releaseWorkerLock } from './workerLock'

/**
 * D58: task board settings live on the server, per account (`/api/me`'s
 * `board_settings`), so a choice one test makes is still there for the next
 * test and the next run. The `setup` project starts each run with none (the
 * token mint clears them); these helpers put a persona's boards back to the
 * defaults between tests.
 *
 * The API has no "forget": a reset saves the defaults, so the board then has
 * an entry and the browser carry-over won't run for it. A spec about the
 * carry-over uses a `[TEST-TEMP]` person instead (`auth/helpers.ts`).
 */

export type Span = 7 | 14
export interface BoardSettings {
  span: Span
  hide_completed: boolean
  hide_shifts: boolean
  first_day: 'today' | 'sunday' | 'monday'
  view: 'all' | 'mine' | 'unassigned'
  phone_view: 'vertical' | 'day'
}

/** As the UI's `BOARD_DEFAULTS` (src/lib/tasks.ts) and `BoardSettings.defaults/0`. */
export const BOARD_DEFAULTS: BoardSettings = {
  span: 14,
  hide_completed: false,
  hide_shifts: false,
  first_day: 'today',
  view: 'all',
  phone_view: 'vertical',
}

const clients = new Map<string, Promise<APIRequestContext>>()

function client(token: string): Promise<APIRequestContext> {
  let c = clients.get(token)
  if (!c) {
    c = request.newContext({ baseURL: activeProfile().apiUrl, extraHTTPHeaders: { Authorization: `Bearer ${token}` }, timeout: 20_000 }).then(tagRequests)
    clients.set(token, c)
  }
  return c
}

type State = string | { origins?: { localStorage?: { name: string; value: string }[] }[] } | undefined

function tokenIn(state: State): string | null {
  const parsed = typeof state === 'string' ? JSON.parse(readFileSync(state, 'utf8')) : state
  const entry = parsed?.origins?.[0]?.localStorage?.find((e: { name: string }) => e.name === 'rockcut_token')
  return entry?.value ?? null
}

const tokenOf = (key: PersonaKey) => tokenIn(authFile(key))!

/** The account's stored settings, per board (only what was changed). */
export async function storedBoardSettings(key: PersonaKey): Promise<Record<string, Partial<BoardSettings>>> {
  const res = await (await client(tokenOf(key))).get('/api/me')
  expect(res.status(), await res.text()).toBe(200)
  return (await res.json()).board_settings ?? {}
}

/** `PUT /api/me/board_settings/:board` as `key`; answers the status and the board's full settings. */
export async function putBoardSettings(key: PersonaKey, board: string, settings: Partial<BoardSettings>) {
  const res = await (await client(tokenOf(key))).put(`/api/me/board_settings/${board}`, { data: settings })
  return { status: res.status(), body: res.ok() ? ((await res.json()) as BoardSettings) : null }
}

/** Every board of the account behind `token` back to the defaults (the `setup` project, and the helpers below). */
export async function resetToken(token: string) {
  const api = await client(token)
  const me = await api.get('/api/me')
  if (!me.ok()) return
  const stored: Record<string, Record<string, unknown>> = (await me.json()).board_settings ?? {}
  for (const [board, values] of Object.entries(stored)) {
    const back = Object.fromEntries(
      Object.entries(values)
        .filter(([k, v]) => k in BOARD_DEFAULTS && v !== BOARD_DEFAULTS[k as keyof BoardSettings])
        .map(([k]) => [k, BOARD_DEFAULTS[k as keyof BoardSettings]]),
    )
    // A board the account can't read any more answers 403: nothing to show it.
    if (Object.keys(back).length > 0) await api.put(`/api/me/board_settings/${board}`, { data: back })
  }
}

/** Every board of these personas back to the defaults. */
export async function resetBoardSettings(...keys: PersonaKey[]) {
  for (const key of keys) await resetToken(tokenOf(key))
}

/**
 * Reset the board settings of the persona the test signs in as (its
 * `storageState`), and of `others` the test also opens, before and after each
 * test in the file (or describe) that calls it.
 *
 * D71 (probe 6): each of those accounts' settings is held under a cross-worker
 * lock from the first reset to the last. A persona that isn't copied per worker
 * (`owner`, `floater`, `bartender1`, …) is the same account in every worker, so
 * another worker's reset (or setting) landed mid-test: S119 at phone width put
 * the owner's All departments board on One day, and a concurrent S118's reset put
 * it back before the page loaded. The lock is keyed by the token, so a worker's
 * own copies never wait on anyone.
 *
 * D74 (Stop 5): `originals` are personas the test opens as the original account
 * (`authFileOf`), not this worker's copy: `others` resolves to the copy in a
 * copying project. S7 (`task-board-tasks`) set the original brewer1's View to
 * My tasks and only the copy was reset, so d58 S15, later in the same run as
 * the original brewer1, didn't see its unassigned task.
 */
export function resetBoardSettingsAroundEach(others: PersonaKey[] = [], originals: PersonaKey[] = []) {
  const tokens = (state: State) => {
    const own = tokenIn(state)
    return [...new Set([...(own ? [own] : []), ...others.map(tokenOf), ...originals.map((key) => tokenIn(authFileOf(key))!)])]
  }
  // Sorted, so two tests holding several of them always take them in the same order.
  const locks = (state: State) =>
    tokens(state)
      .map((t) => `board-settings-${createHash('sha256').update(t).digest('hex').slice(0, 16)}`)
      .sort()
  test.beforeEach(async ({ storageState }) => {
    for (const name of locks(storageState as State)) await acquireWorkerLock(name)
    for (const token of tokens(storageState as State)) await resetToken(token)
  })
  test.afterEach(async ({ storageState }) => {
    try {
      for (const token of tokens(storageState as State)) await resetToken(token)
    } finally {
      for (const name of locks(storageState as State)) releaseWorkerLock(name)
    }
  })
}

/**
 * D74 Stop 6: only `originals`' settings (the original accounts, not this
 * worker's copies), locked and reset around each test of the describe that
 * calls it, inside the file's own `resetBoardSettingsAroundEach()`. For the one
 * test that opens an original (S7, `task-board-tasks`): the original is shared
 * by every worker, so its lock at file level made the whole file take turns.
 */
export function resetOriginalsAroundEach(originals: PersonaKey[]) {
  const tokens = () => [...new Set(originals.map((key) => tokenIn(authFileOf(key))!))]
  const locks = () =>
    tokens()
      .map((t) => `board-settings-${createHash('sha256').update(t).digest('hex').slice(0, 16)}`)
      .sort()
  test.beforeEach(async () => {
    for (const name of locks()) await acquireWorkerLock(name)
    for (const token of tokens()) await resetToken(token)
  })
  test.afterEach(async () => {
    try {
      for (const token of tokens()) await resetToken(token)
    } finally {
      for (const name of locks()) releaseWorkerLock(name)
    }
  })
}
