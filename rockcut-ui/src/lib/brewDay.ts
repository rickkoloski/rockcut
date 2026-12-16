// D66 Stop 2 (spec §5.1–5.3, §5.8, §6): the turn screen's data and its
// pure helpers. The API is `BrewDayController` (`/api/production/batches/
// :id/turns/:n`); the writes go through `turnApi(code)` so the brewhouse
// device sends its holder's staff code with each one (never the URL).

import api from './api'
import { withCode } from './acting'

export type LineGroup = 'mash' | 'boil' | 'flame_out' | 'whirlpool' | 'later' | 'pitch'
export type SaltPart = 'mash' | 'lauter' | 'kettle'

export interface Person {
  id: number
  name: string
}

export interface CheckLot {
  movement_id: number
  lot_id: number
  lot_number: string
  location_id: number
  amount: string
}

export interface TurnCheck {
  id: number
  amount: string
  unit: string
  source_needed: string
  salt_timing: 'kettle_fill' | 'flame_out' | null
  checked_at: string
  /** Denver wall clock, "14:32". */
  time: string | null
  by: Person | null
  device: string | null
  lock_version: number
  lots: CheckLot[]
}

export interface TurnLine {
  /** "line:12" (a copy line), "vline:5" (the version's line, before the copy). */
  key: string
  id: number | null
  version_line_id: number | null
  group: LineGroup
  section: string
  use: string | null
  minutes: string | null
  day: number | null
  name: string
  /** "product:3", "hop:5:T90 Pellet"; null when the line names nothing to draw. */
  item: string | null
  product_id: number | null
  ingredient_id: number | null
  form: string | null
  unit: string | null
  planned: string | null
  amount_text: string | null
  skipped: boolean
  added_on_brew_day: boolean
  overridden: string[]
  preferred_lot_id: number | null
  expected_lot_id: number | null
  pack_size: string | null
  pack_name: string | null
  bittering: boolean
  check: TurnCheck | null
}

export interface TurnSalt {
  key: string
  salt_id: number
  salt_part: SaltPart
  name: string
  item: string
  unit: string
  planned: string | null
  check: TurnCheck | null
}

export interface ItemLot {
  id: number
  lot_number: string
  on_hand: string | null
  product_id: number
  product: string | null
  pack_size: string | null
  pack_name: string | null
  alpha: string | null
}

export interface TurnEvent {
  id: number
  kind: string
  payload: Record<string, unknown>
  at: string
  time: string | null
  by: Person | null
  device: string | null
}

export interface TurnScreen {
  batch: {
    id: number
    label: string
    number: string
    brand: string | null
    status: string
    turns: number | null
    packaged: boolean
    no_brew_record: boolean
    lock_version: number
  }
  turn: {
    id: number | null
    number: number
    of: number | null
    day: number
    status: 'not_started' | 'in_progress' | 'finished'
    brew_date: string | null
    started_at: string | null
    started_by: Person | null
    finished_at: string | null
    finished_by: Person | null
    holder: Person | null
    lock_version: number
    recipe_version_id: number | null
    recipe_label: string | null
    own_recipe: boolean
    fixed: boolean
    actual_og: string | null
    knockout_volume_bbl: string | null
  }
  editable: boolean
  lines: TurnLine[]
  salts: TurnSalt[]
  lots: Record<string, ItemLot[]>
  check_off: { step_id: number; name: string } | null
  history: TurnEvent[]
  viewer: { id: number; device: boolean }
  // Write answers add these.
  check?: TurnCheck
  switched?: { lot_id: number; lot_number: string; amount: string }[]
  repeat?: boolean
  renumbered?: unknown[]
}

export interface StartPreview {
  turn: number
  recipe_version_id: number | null
  recipe_label: string | null
  numbering: boolean
  next_batch_number: string | null
  brew_date: string
}

export interface FinishPreview {
  missing_lines: string[]
  missing: string[]
}

export const turnPath = (batchId: number, n: number) => `/api/production/batches/${batchId}/turns/${n}`

export const turnKey = (batchId: number, n: number) => ['turn', batchId, n] as const

export async function fetchTurn(batchId: number, n: number): Promise<TurnScreen> {
  const res = await api.get<{ data: TurnScreen }>(turnPath(batchId, n))
  return res.data.data
}

type Answer = { data: TurnScreen; recorded_as?: string }

/** The turn's writes, each with `code` (the brewhouse device's holder) in the JSON body. */
export const turnApi = (code: string | undefined) => ({
  start: (batchId: number, n: number, body: Record<string, unknown>) => api.post<Answer>(`${turnPath(batchId, n)}/start`, withCode(body, code)),
  startPreview: (batchId: number, n: number) => api.post<{ data: { preview: StartPreview } }>(`${turnPath(batchId, n)}/start`, { preview: true }),
  check: (batchId: number, n: number, body: Record<string, unknown>) => api.post<Answer>(`${turnPath(batchId, n)}/checks`, withCode(body, code)),
  correct: (checkId: number, body: Record<string, unknown>) => api.patch<Answer>(`/api/production/turn_checks/${checkId}`, withCode(body, code)),
  uncheck: (checkId: number, lockVersion: number) =>
    api.delete<Answer>(`/api/production/turn_checks/${checkId}`, { data: withCode({ lock_version: lockVersion }, code) }),
  finishPreview: (batchId: number, n: number) => api.post<{ data: { preview: FinishPreview } }>(`${turnPath(batchId, n)}/finish`, { preview: true }),
  finish: (batchId: number, n: number, lockVersion: number) => api.post<Answer>(`${turnPath(batchId, n)}/finish`, withCode({ lock_version: lockVersion }, code)),
  /** LEAD 4: take back the start (its holder or a manager; nothing recorded on the turn). */
  undoStart: (batchId: number, n: number, lockVersion: number) => api.post<Answer>(`${turnPath(batchId, n)}/undo_start`, withCode({ lock_version: lockVersion }, code)),
  handOver: (batchId: number, n: number, lockVersion: number) => api.post<Answer>(`${turnPath(batchId, n)}/hand_over`, withCode({ lock_version: lockVersion }, code)),
  changeLine: (batchId: number, n: number, lineId: number, body: Record<string, unknown>) =>
    api.patch<Answer>(`${turnPath(batchId, n)}/lines/${lineId}`, withCode(body, code)),
})

// --- Pure helpers -----------------------------------------------------------

/** The screen's sections, in Brew Log order (§5.2). Salts come first, on their own. */
export const GROUPS: { key: LineGroup; title: string }[] = [
  { key: 'mash', title: 'Grist' },
  { key: 'boil', title: 'Boil' },
  { key: 'flame_out', title: 'Flame out' },
  { key: 'whirlpool', title: 'Whirlpool and hop stand' },
]

export const PART_WORDS: Record<SaltPart, string> = { mash: 'Mash', lauter: 'Lauter', kettle: 'Kettle' }

const USE_WORDS: Record<string, string> = {
  first_wort: 'First Wort',
  boil: 'Boil',
  kettle: 'Kettle',
  flame_out: 'Flame out',
  whirlpool: 'Whirlpool',
  hop_stand: 'Hop stand',
  mash: 'Mash',
  fermenter: 'Fermenter',
}

export const lineUseText = (use: string | null) => (use ? (USE_WORDS[use] ?? use) : '')

/** Boil lines in time order: First Wort first, then by minutes left (60 before 15). */
export function boilOrder(a: TurnLine, b: TurnLine): number {
  const fw = (l: TurnLine) => (l.use === 'first_wort' ? 0 : 1)
  if (fw(a) !== fw(b)) return fw(a) - fw(b)
  return Number(b.minutes ?? -1) - Number(a.minutes ?? -1)
}

/** A number as the screen shows it: up to `places` decimals, no trailing zeros ("2", "0.6", "315"). */
export function num(v: string | number | null | undefined, places = 2): string {
  if (v == null || v === '') return ''
  const n = typeof v === 'number' ? v : Number(v)
  if (!Number.isFinite(n)) return String(v)
  return String(Number(n.toFixed(places)))
}

/** "✓ 2 lb · H-12 · 14:32 · Ana" (several lots: "H-12 + H-14"). */
export function checkText(c: TurnCheck): string {
  const lots = [...new Set(c.lots.map((l) => l.lot_number))].join(' + ')
  const who = c.by?.name?.split(/\s+/)[0]
  return ['✓ ' + `${num(c.amount)} ${c.unit}`, lots || null, c.time, who].filter(Boolean).join(' · ')
}

/** "Source needed 1.5 lb", or null when everything was drawn. */
export function sourceNeededText(c: TurnCheck): string | null {
  return Number(c.source_needed) > 0 ? `Source needed ${num(c.source_needed)} ${c.unit}` : null
}

/** Sacks + loose lb → lb (null when either isn't a number). */
export function sacksToLb(sacks: string, loose: string, packSize: string | number | null): number | null {
  const s = sacks.trim() === '' ? 0 : Number(sacks)
  const l = loose.trim() === '' ? 0 : Number(loose)
  const p = Number(packSize ?? 0)
  if (!Number.isFinite(s) || !Number.isFinite(l) || s < 0 || l < 0) return null
  if (s > 0 && !(p > 0)) return null
  return Math.round((s * p + l) * 10000) / 10000
}

/** lb → whole sacks + loose lb, for the planned amount's first guess. */
export function lbToSacks(lb: number, packSize: string | number | null): { sacks: number; loose: number } {
  const p = Number(packSize ?? 0)
  if (!(p > 0) || !(lb > 0)) return { sacks: 0, loose: Math.max(lb, 0) }
  const sacks = Math.floor(lb / p + 1e-9)
  return { sacks, loose: Math.round((lb - sacks * p) * 100) / 100 }
}

/** "Switched to lot H-14 for 0.6 lb" (one sentence per lot after the first). */
export function switchedText(switched: TurnScreen['switched'], unit: string | null): string | null {
  if (!switched || switched.length === 0) return null
  return switched.map((s) => `Switched to lot ${s.lot_number} for ${num(s.amount)} ${unit ?? ''}`.trim()).join('. ')
}

/** The weighted alpha of a check's lots ("12.6% AA"), when every lot has one. */
export function weightedAlpha(c: TurnCheck, lots: ItemLot[]): number | null {
  const byId = new Map(lots.map((l) => [l.id, l]))
  let total = 0
  let sum = 0
  for (const part of c.lots) {
    const a = byId.get(part.lot_id)?.alpha
    if (a == null) return null
    total += Number(part.amount)
    sum += Number(a) * Number(part.amount)
  }
  return total > 0 ? Math.round((sum / total) * 10) / 10 : null
}

/** A History line in plain words. */
export function eventText(e: TurnEvent): string {
  const p = e.payload as Record<string, unknown>
  const lots = (v: unknown) =>
    Array.isArray(v) ? (v as { lot_number: string; amount: string }[]).map((l) => `${num(l.amount)} from ${l.lot_number}`).join(', ') : ''
  switch (e.kind) {
    case 'started':
      return `Started turn${p.recipe ? ` on ${p.recipe}` : ''}`
    case 'checked':
      return `Checked ${p.line}: ${num(p.amount as string)} ${p.unit ?? ''}${lots(p.lots) ? ` (${lots(p.lots)})` : ''}${Number(p.source_needed) > 0 ? `, Source needed ${num(p.source_needed as string)}` : ''}`
    case 'unchecked':
      return `Un-checked ${p.line} (was ${num(p.amount as string)} ${p.unit ?? ''})`
    case 'corrected': {
      const o = p.old as Record<string, unknown> | undefined
      const n = p.new as Record<string, unknown> | undefined
      return `Changed ${p.line}: ${num(o?.amount as string)} → ${num(n?.amount as string)} ${n?.unit ?? ''}`
    }
    case 'changed':
      return `Changed a line (${p.scope === 'remaining' ? 'all remaining turns' : 'this turn'})`
    case 'finished':
      return 'Finished the turn'
    case 'start_undone':
      return 'Undid the start'
    case 'handed_over':
      return `Handed over${p.from ? ` from ${p.from}` : ''} to ${p.to}`
    default:
      return e.kind
  }
}

/** A client id for one check (a Retry sends the same one; the API keeps the first). */
export const newClientId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `c${Date.now()}${Math.random().toString(36).slice(2)}`

/** Idle time before the turn screen forgets its holder's code on the brewhouse device (decision 16). */
export const TURN_HOLD_IDLE_MS = 30 * 60 * 1000

/**
 * D66 §5.1: the turns brewed on one Brew day step ("Brew turn 1", "Brew turn
 * 2" …). `brewSteps` are the batch's Brew day steps in order (a two-day brew
 * has two); a batch with no recipe has one turn.
 */
export function turnsForStep(
  stepId: number,
  brewSteps: { id: number }[],
  batch: { turns: number | null; turns_by_day: [number, number] | null },
): number[] {
  const day = Math.max(0, brewSteps.findIndex((s) => s.id === stepId))
  const total = batch.turns ?? 1
  const [d1, d2] = batch.turns_by_day ?? [total, 0]
  const range = (from: number, count: number) => Array.from({ length: Math.max(count, 0) }, (_, i) => from + i)
  if (brewSteps.length < 2) return range(1, total)
  return day === 0 ? range(1, d1) : range(d1 + 1, d2)
}
