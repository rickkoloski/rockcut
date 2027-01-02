import { expect, type Locator, type Page } from '@playwright/test'
import { apiAs } from './helpers'
import { addDays, templateId, today } from './schedule'
import { ok, type AbvBatches } from './abv'
import type { NeedLine, NeedSalt } from './need'
import { openTurnStages } from './turn'

// D73 Stops 7d and 7e: a turn's readings and notes, entered on the screen and
// read back by API. The turns are brewed two days ago, so any hour works.

const P = '/api/production'
export const SAVES = /\/turns\/1\/readings/
export const NOTES = /\/turns\/1\/notes/

export interface Check {
  id: number
  amount: string
  lock_version: number
  added_time: string | null
}
export interface Screen {
  lines: { key: string; id: number | null; section: string; added_on_brew_day: boolean; check: Check | null }[]
  salts: { salt_id: number; salt_part: string; check: Check | null }[]
  turn: { days: string[] }
  readings: Record<string, { time: string | null; date: string | null; value: string | null; on_schedule: boolean; lock_version: number }>
  history: { kind: string; payload: { key?: string } }[]
  notes: string | null
}

export const base = (id: number) => `${P}/batches/${id}/turns/1`
export const turnUrl = (id: number) => `/batches/${id}/turns/1`
export const screenOf = async (id: number) => (await ok(await (await apiAs('brewer1')).get(base(id)))).data as Screen
export const reading = async (id: number, key: string) => (await screenOf(id)).readings[key]
/** How many Log lines a reading has. */
export const logged = async (id: number, key: string) => (await screenOf(id)).history.filter((e) => e.kind.startsWith('reading') && e.payload.key === key).length
/** How many Log lines the notes have. */
export const notesLogged = async (id: number) => (await screenOf(id)).history.filter((e) => e.kind === 'notes').length

/** How many checks the Log has. */
export const checksLogged = async (id: number) => (await screenOf(id)).history.filter((e) => e.kind === 'checked').length

/** Turn 1 of a new batch, brewed `daysAgo` and started now. */
export async function setup(batches: AbvBatches, label: string, daysAgo = 2, lines: NeedLine[] = [], salts: NeedSalt[] = []) {
  const brand = await batches.recipes.brand(label)
  const r = await batches.recipes.recipe(brand.id, `${label} recipe`, lines, salts)
  const api = await apiAs('brewer1')
  const made = await ok(
    await api.post(`${P}/batches`, { data: { brand_id: brand.id, template_id: await templateId('[SEED] Standard ale'), brew_on: today(), volume_bbl: 7, tank_ids: [], recipe_version_id: r.v10, turns: 1 } }),
    201,
  )
  const id = (made.data as { batches: { id: number }[] }).batches[0].id
  batches.made.batches.push(id)
  await ok(await api.post(`${base(id)}/start`, { data: { brew_date: addDays(today(), -daysAgo) } }))
  return { id, days: (await screenOf(id)).turn.days }
}

/** The test's batches, their notes cleared and their lines un-checked first. */
export async function cleanUp(batches: AbvBatches) {
  const api = await apiAs('brewer1')
  for (const id of batches.made.batches) {
    await writeNotes(id, '')
    const s = await screenOf(id)
    for (const { check } of [...s.lines, ...s.salts]) {
      if (check) await ok(await api.delete(`${P}/turn_checks/${check.id}`, { data: { lock_version: check.lock_version } }))
    }
  }
  await batches.cleanup()
}

/** A reading saved by API, as `who`. */
export async function record(id: number, body: { key: string; at?: string; day?: string; value?: string }, who: 'brewer1' | 'brewer2' = 'brewer1') {
  const r = await reading(id, body.key)
  await ok(await (await apiAs(who)).post(`${base(id)}/readings`, { data: { ...body, ...(r ? { lock_version: r.lock_version } : {}) } }))
}

/** The turn's notes saved by API, as `who`. */
export async function writeNotes(id: number, notes: string, who: 'brewer1' | 'brewer2' = 'brewer1') {
  const previous = (await screenOf(id)).notes ?? ''
  if (previous !== notes) await ok(await (await apiAs(who)).post(`${base(id)}/notes`, { data: { notes, previous } }))
}

export const field = (page: Page, key: string) => page.getByTestId(`reading-${key}`)
export const part = (page: Page, key: string, p: string) => page.getByTestId(`reading-${key}-${p}`)
export const pressed = (page: Page, key: string, day: 0 | 1) => expect(part(page, key, `day-${day}`)).toHaveAttribute('aria-pressed', 'true')
export async function enter(page: Page, key: string, text: string) {
  await field(page, key).fill(text)
  await field(page, key).press('Enter')
}
export async function open(page: Page, id: number) {
  await page.goto(turnUrl(id))
  await openTurnStages(page)
}
/** Saved, and nothing else is said. */
export async function done(page: Page, key: string) {
  await expect(part(page, key, 'saved')).toBeVisible()
  await expect(part(page, key, 'note')).toHaveCount(0)
  await expect(page.getByTestId('turn-banner')).toHaveCount(0)
}
/** The save reaches the API and its answer doesn't come back. */
export const loseAnswer = (page: Page, url = SAVES) =>
  page.route(url, async (route) => {
    await route.fetch()
    await route.abort('connectionreset')
  })

/** All of it is in the window, clear of the turn's header. */
export const expectInView = (at: Locator) =>
  expect
    .poll(() =>
      at.evaluate((e) => {
        const r = e.getBoundingClientRect()
        const top = document.querySelector('[data-testid="turn-header"]')!.getBoundingClientRect().bottom
        return r.height > 0 && r.top >= top && r.bottom <= window.innerHeight
      }),
    )
    .toBe(true)

/** Leaving the turn asks first; stay. */
export async function expectLeaveAsks(page: Page) {
  const warning = page.getByTestId('unsaved-warning')
  await page.getByTestId('turn-back').click()
  await expect(warning).toBeVisible()
  await warning.getByRole('button', { name: 'Stay' }).click()
  await expect(warning).toHaveCount(0)
}
