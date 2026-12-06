import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { addDays, apiAs, denverToday, tempTag } from '../scheduler/helpers'

// Shared helpers for the D46 production setup specs. Every row a spec makes
// has a unique `[TEST-TEMP]` name; specs retire what they made (names stay
// taken until a reseed's cleanup, which is why each name is unique).

export { addDays, apiAs, denverToday, tempTag }

/** A unique `[TEST-TEMP]` name within 30 characters (tanks, phases, step types). */
export function shortTag(label: string): string {
  const id = (Date.now().toString(36).slice(-4) + Math.random().toString(36).slice(2, 4)).slice(0, 6)
  return `[TEST-TEMP] ${label.slice(0, 10)} ${id}`
}

/** Open a nav entry under the Brewery heading (the section opens on a Brewery page). */
export async function openBreweryNav(page: Page, label: string) {
  await page.goto('/brewery')
  await page.locator('.MuiDrawer-paper:visible').getByText(label, { exact: true }).click()
}

export interface ApiTank {
  id: number
  name: string
  retired_at: string | null
  outages: { id: number; starts_on: string; ends_on: string | null; state: string; reason: string | null }[]
}

export interface ApiTemplate {
  id: number
  name: string
  issues: { code: string; message: string }[]
  steps: { id: number; name: string; day_offset: number; vessel_index: number; notes: string | null; phase_id: number | null; on_task_list: boolean }[]
  links: { id: number; from_step_id: number; to_step_id: number; default_answer: string }[]
}

const P = '/api/production'

/** A cleanup request: anything but 2xx (or a status in `allow`) fails with the status and body, so a leak can't pass silently. */
export async function succeeds(req: ReturnType<APIRequestContext['get']>, what: string, allow: number[] = []) {
  const res = await req
  if (!res.ok() && !allow.includes(res.status())) throw new Error(`Cleanup: ${what} returned ${res.status()} ${await res.text()}`)
  return res
}

async function ok<T>(res: Awaited<ReturnType<APIRequestContext['get']>>, status = 200): Promise<T> {
  expect(res.status(), await res.text()).toBe(status)
  return ((await res.json()) as { data: T }).data
}

export async function tanks(api?: APIRequestContext): Promise<ApiTank[]> {
  return ok(await (api ?? (await apiAs('brewer1'))).get(`${P}/tanks`))
}

export const activeTankIds = async () => (await tanks()).filter((t) => !t.retired_at).map((t) => t.id)

export async function createTank(name: string, capacity = 20): Promise<ApiTank> {
  return ok(await (await apiAs('brewer1')).post(`${P}/tanks`, { data: { name, capacity_bbl: capacity } }), 201)
}

export async function addOutage(tankId: number, starts_on: string, ends_on: string | null, reason?: string) {
  return ok<{ id: number }>(await (await apiAs('brewer1')).post(`${P}/tanks/${tankId}/outages`, { data: { starts_on, ends_on, reason } }), 201)
}

const TANK_ORDER_LOCK = path.join(tmpdir(), 'rockcut-e2e-tank-order.lock')

const alive = (pid: number) => {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

/**
 * D71: the tests that reorder tanks (tanks.spec P2, followups-4650 item 10)
 * take turns, across workers. A reorder saves the page's whole list, so two at
 * once would undo each other's move. A lock directory, removed when `fn` ends;
 * one left by a worker that died is taken over.
 */
export async function withTankOrderLock<T>(fn: () => Promise<T>): Promise<T> {
  const pidFile = path.join(TANK_ORDER_LOCK, 'pid')
  // Waiting for the lock doesn't use up the test's own time: it's added to the timeout.
  const waitStart = Date.now()
  for (;;) {
    try {
      mkdirSync(TANK_ORDER_LOCK)
      writeFileSync(pidFile, String(process.pid))
      break
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err
      let holder = 0
      try {
        holder = Number(readFileSync(pidFile, 'utf8'))
      } catch {
        // Just made; its pid is on the way.
      }
      if (holder && !alive(holder)) rmSync(TANK_ORDER_LOCK, { recursive: true, force: true })
      else await new Promise((r) => setTimeout(r, 200))
    }
  }
  const info = test.info()
  info.setTimeout(info.timeout + (Date.now() - waitStart))
  try {
    return await fn()
  } finally {
    rmSync(TANK_ORDER_LOCK, { recursive: true, force: true })
  }
}

/**
 * D71: `act` loads the Tanks page and reorders on it. The API takes a new
 * order only as exactly the active tanks (`invalid_order` otherwise), and other
 * workers add and retire `[TEST-TEMP]` tanks meanwhile, so a save refused that
 * way is tried again from a fresh page (up to 5 times). Any other answer fails.
 */
export async function tankReorder(page: Page, act: () => Promise<void>): Promise<{ sent: number[]; saved: number[] }> {
  for (let attempt = 1; ; attempt++) {
    const saved = page.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/tanks/reorder'))
    await act()
    const res = await saved
    if (res.ok()) {
      const active = ((await res.json()).data as { id: number; retired_at: string | null }[]).filter((t) => !t.retired_at)
      return { sent: (res.request().postDataJSON() as { ids: number[] }).ids, saved: active.map((t) => t.id) }
    }
    const stale = res.status() === 422 && (await res.json()).error === 'invalid_order'
    expect(stale && attempt < 5, `reorder returned ${res.status()}`).toBe(true)
  }
}

/**
 * D71: put `ids` (a spec's own tanks) at the top of the active order, the rest
 * after them as they are. Call inside `withTankOrderLock`. Another worker can
 * add or retire a tank between the read and the reorder (`invalid_order`):
 * read again and retry.
 */
export async function tanksFirst(ids: number[]) {
  const api = await apiAs('brewer1')
  for (let attempt = 1; ; attempt++) {
    const active = await activeTankIds()
    const res = await api.post(`${P}/tanks/reorder`, { data: { ids: [...ids, ...active.filter((id) => !ids.includes(id))] } })
    if (res.ok()) return
    if (attempt < 5 && res.status() === 422 && (await res.json()).error === 'invalid_order') continue
    throw new Error(`tanksFirst returned ${res.status()} ${await res.text()}`)
  }
}

/** Retire tanks a spec made (and put the active order back if given). */
export async function retireTanks(ids: number[], order?: number[]) {
  const api = await apiAs('brewer1')
  for (const id of ids) await succeeds(api.delete(`${P}/tanks/${id}`), `retire tank ${id}`)
  if (order) {
    // D71: another worker can add or retire a tank between the read and the
    // reorder (`invalid_order`, 422); read again and retry.
    for (let attempt = 1; ; attempt++) {
      const active = await activeTankIds()
      const kept = order.filter((id) => active.includes(id))
      const res = await api.post(`${P}/tanks/reorder`, { data: { ids: [...kept, ...active.filter((id) => !kept.includes(id))] } })
      if (res.ok()) break
      if (attempt < 5 && res.status() === 422 && (await res.json()).error === 'invalid_order') continue
      throw new Error(`Cleanup: put the tank order back returned ${res.status()} ${await res.text()}`)
    }
  }
}

export async function stepTypes(): Promise<{ id: number; name: string; built_in: boolean; retired_at: string | null }[]> {
  return ok(await (await apiAs('brewer1')).get(`${P}/step_types`))
}

export async function phases(): Promise<{ id: number; name: string; color: string; retired_at: string | null }[]> {
  return ok(await (await apiAs('brewer1')).get(`${P}/phases`))
}

export async function template(id: number): Promise<ApiTemplate> {
  return ok(await (await apiAs('brewer1')).get(`${P}/templates/${id}`))
}

export async function templates(): Promise<{ id: number; name: string; retired_at: string | null }[]> {
  return ok(await (await apiAs('brewer1')).get(`${P}/templates`))
}

export async function createTemplate(name: string): Promise<ApiTemplate> {
  return ok(await (await apiAs('brewer1')).post(`${P}/templates`, { data: { name } }), 201)
}

export async function addTemplateStep(id: number, attrs: Record<string, unknown>): Promise<ApiTemplate> {
  return ok(await (await apiAs('brewer1')).post(`${P}/templates/${id}/steps`, { data: attrs }), 201)
}

/** Retire whatever these specs made, by kind. */
export async function retireAll(kind: 'templates' | 'step_types' | 'phases', ids: number[]) {
  const api = await apiAs('brewer1')
  for (const id of ids) await succeeds(api.delete(`${P}/${kind}/${id}`), `retire ${kind} ${id}`)
}

/** The id at the end of a `data-testid` such as `tank-name-12`. */
export async function idOf(page: Page, selector: string): Promise<number> {
  const testId = await page.locator(selector).first().getAttribute('data-testid')
  return Number(testId!.split('-').pop())
}

/** Pick an option from an MUI select by its test id and the option's test id. */
export async function pick(page: Page, selectTestId: string, optionTestId: string) {
  await page.getByTestId(selectTestId).click()
  await page.getByTestId(optionTestId).click()
}
