import { readFileSync } from 'node:fs'
import { expect, request, test, type APIRequestContext, type Page } from '@playwright/test'
import { authFile, authFileOf, type PersonaKey } from '../../config/test-env'
import { activeProfile } from '../../config/targets'
import { tagRequests } from '../../config/e2eTag'
import { localInputToUtc } from '../../../src/lib/datetime'

// Shared helpers for the D32 scheduler specs.

/** How long one API call from a spec may take before it fails (D34 DEV fix cycle 3). */
export const API_TIMEOUT_MS = 20_000

// One client per persona per worker, reused (D34 DEV fix cycle 3). A new
// context per call left an open connection behind each time; on DEV, fresh
// connections then intermittently hung before reaching the app. Never dispose
// a client returned by apiAs().
// D71: keyed by the storageState file, so a worker copy and its original never share a client.
const clients = new Map<string, Promise<APIRequestContext>>()

/**
 * An API client acting as `persona`, using the token the auth setup already minted.
 * D71: in a copying project, brewer1 / brewer2 / breweryMgr are the worker's copy (`authFile`).
 */
export function apiAs(persona: PersonaKey): Promise<APIRequestContext> {
  return clientFor(authFile(persona))
}

/**
 * D71: exactly `persona`, never the worker's copy: only to put back something the
 * seed's own person did (a seeded tick, say), so the seed's "who" stays the same.
 */
export function apiAsOriginal(persona: PersonaKey): Promise<APIRequestContext> {
  return clientFor(authFileOf(persona))
}

function clientFor(file: string): Promise<APIRequestContext> {
  let client = clients.get(file)
  if (!client) {
    const state = JSON.parse(readFileSync(file, 'utf8'))
    const token = state.origins[0].localStorage.find((e: { name: string }) => e.name === 'rockcut_token').value
    // D74: each call names the test that made it (x-e2e-test), for the API's request timing log.
    client = request
      .newContext({
        baseURL: activeProfile().apiUrl,
        extraHTTPHeaders: { Authorization: `Bearer ${token}` },
        timeout: API_TIMEOUT_MS,
      })
      .then(tagRequests)
    clients.set(file, client)
  }
  return client
}

/** A unique `[TEST-TEMP]` title/notes tag for one test run (specs run in parallel). */
export function tempTag(label: string): string {
  const tag = `[TEST-TEMP] ${label} ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
  madeTags.push(tag)
  return tag
}

/**
 * D71: every tag this worker made since the last `takeMadeTags()`, so a clean-up
 * can sweep the rows its own tests made (through the UI too) and never another
 * worker's: the tags are unique, and a worker runs one test at a time.
 */
const madeTags: string[] = []
export const takeMadeTags = () => madeTags.splice(0)

/** Whether `name` carries one of `tags` (a name can be a tag cut to a length limit, at least 24 characters). */
export const carriesTag = (name: string, tags: string[]) =>
  tags.some((t) => name.includes(t) || (name.length >= 24 && t.startsWith(name)))

/** Today in Denver as "YYYY-MM-DD". */
export function denverToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Denver', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
}

export function addDays(key: string, n: number): string {
  const d = new Date(`${key}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/** The Monday of the week containing `key`. */
export function mondayOf(key: string): string {
  const dow = new Date(`${key}T12:00:00Z`).getUTCDay()
  return addDays(key, dow === 0 ? -6 : 1 - dow)
}

/**
 * Open the Scheduler and move `weeks` weeks ahead; resolves when the grid is
 * showing. D63 (5911, S16): one week at a time, each loaded before the next
 * click. A burst of clicks left dozens of week loads in flight, and the last
 * week's came back too late. Each week adds to the test's timeout.
 */
export async function openScheduler(page: Page, weeks = 0) {
  await page.goto('/scheduler')
  await expect(page.getByTestId('events-row')).toBeVisible({ timeout: 20_000 })
  const next = page.getByRole('button', { name: 'Next week' })
  if (weeks) test.setTimeout(test.info().timeout + weeks * 1_000)
  for (let i = 1; i <= weeks; i++) {
    const from = weekMonday(i)
    const loaded = (path: string) =>
      page.waitForResponse((r) => {
        const url = new URL(r.url())
        return r.request().method() === 'GET' && url.pathname === path && (url.searchParams.get('from') ?? '').startsWith(from)
      }, { timeout: 20_000 })
    const loads = [loaded('/api/shifts'), loaded('/api/schedule_events')]
    await Promise.all([...loads, next.click()])
  }
  await expect(page.getByTestId(`events-cell-${weekMonday(weeks)}`)).toBeVisible()
}

/** How many weeks ahead of this week the week containing `key` is. */
export function weeksAhead(key: string): number {
  const ms = new Date(`${mondayOf(key)}T12:00:00Z`).getTime() - new Date(`${weekMonday(0)}T12:00:00Z`).getTime()
  return Math.round(ms / (7 * 86_400_000))
}

/**
 * Delete the events (whole series from each one) and shifts this test created:
 * titles or notes starting with `prefix`, which must begin with `[TEST-TEMP]`.
 * Specs run in parallel, so each test cleans up only its own prefix.
 */
export async function cleanupTemp(api: APIRequestContext, prefix: string, from: string, to: string) {
  if (!prefix.startsWith('[TEST-TEMP]')) throw new Error(`cleanup prefix must start with [TEST-TEMP]: ${prefix}`)
  const events = (await (await api.get('/api/schedule_events', { params: { from, to } })).json()).data as { id: number; title: string }[]
  for (const e of events.filter((x) => x.title.startsWith(prefix))) {
    await api.delete(`/api/schedule_events/${e.id}`, { params: { scope: 'following' } })
  }
  const shifts = (await (await api.get('/api/shifts', { params: { from, to } })).json()).data as { id: number; notes: string | null }[]
  for (const s of shifts.filter((x) => x.notes?.startsWith(prefix))) {
    await api.delete(`/api/shifts/${s.id}`)
  }
}

/** The Monday `n` weeks from this week. Each test uses its own week so parallel tests don't collide. */
export function weekMonday(n: number): string {
  return addDays(mondayOf(denverToday()), 7 * n)
}

/** Denver wall-clock "YYYY-MM-DD" + "HH:MM" as a UTC ISO string. */
export function denverUtc(dayKey: string, hhmm: string): string {
  return localInputToUtc(`${dayKey}T${hhmm}`)
}

export interface ApiEvent {
  id: number
  title: string
  status: 'draft' | 'published'
  series_id: number | null
  starts_at: string
  department: { key: string } | null
  series: { generated_through: string | null } | null
}

/** Create an event through the API as the given client; returns it (and the count for a series). */
export async function createEvent(api: APIRequestContext, deptKey: string, attrs: Record<string, unknown>) {
  const depts = (await (await api.get('/api/departments')).json()).data as { id: number; key: string }[]
  const res = await api.post('/api/schedule_events', {
    data: { department_id: depts.find((d) => d.key === deptKey)!.id, ...attrs },
  })
  expect(res.status(), await res.text()).toBe(201)
  const body = await res.json()
  return { event: body.data as ApiEvent, count: body.count as number }
}

/** All events the client can see between two dates. */
export async function listEvents(api: APIRequestContext, from: string, to: string): Promise<ApiEvent[]> {
  return (await (await api.get('/api/schedule_events', { params: { from, to } })).json()).data
}

/**
 * D52 (task 4232): Publish week asks first ("Publish N draft shifts … for <week>?
 * Staff will be notified."); this clicks it and confirms. Returns the question asked.
 */
export async function publishWeek(page: Page): Promise<string> {
  await page.getByTestId('publish-week').click()
  const dialog = page.getByRole('dialog').filter({ hasText: 'Publish this week?' })
  await expect(dialog).toBeVisible()
  const question = (await dialog.innerText()).trim()
  await dialog.getByRole('button', { name: 'Publish' }).click()
  await expect(dialog).toBeHidden()
  return question
}
