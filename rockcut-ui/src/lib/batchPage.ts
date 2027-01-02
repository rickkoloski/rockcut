// D66 Stop 5 (spec §9, decision 25, 26; tasks 4986, 6712): the batch page's
// one read (`GET /api/production/batches/:id/page`) and the little wording
// its sections share. Everything is computed on the API; these only word it.

import api from './api'
import { eventText, type PlannedSource } from './brewDay'
import { platoText, sgText } from './gravity'
import { withCode } from './acting'
import type { Batch } from './types'
import type { BatchRecipeBody } from './recipes'
import type { BatchNeed } from './plannedNeed'
import type { YeastBatchPage } from './harvest'
import type { FermFg, FermLine, FermOgLedger, FermStep } from './fermentation'

export interface PagePerson {
  id: number
  name: string
}

/** One turn's share of a recipe line: planned and used in the line's unit, the lots drawn. */
export interface PageLineTurn {
  number: number
  planned: string | null
  used: string | null
  checked: boolean
  lots: { lot_id: number; lot_number: string; amount: string }[]
  skipped: boolean
  added: boolean
  overridden: boolean
  source_needed: string | null
}

/** A recipe line, planned against used, across the batch's turns. */
export interface PageLine {
  key: string
  name: string
  section: string
  group: string
  unit: string | null
  brew_day: boolean
  planned: string | null
  used: string | null
  skipped: boolean
  added: boolean
  source_needed: string | null
  turns: PageLineTurn[]
}

export interface PageTurn {
  number: number
  status: 'not_started' | 'in_progress' | 'finished'
  brew_date: string | null
  brewer: PagePerson | null
  started_by: PagePerson | null
  finished_by: PagePerson | null
  /** °P: measured when `og_measured`, else expected. */
  og: number | null
  og_sg: number | null
  og_measured: boolean
  /** bbl: measured when `volume_measured`, else expected. */
  volume: number | null
  volume_measured: boolean
  /** The turn's actual IBU, once a boil hop is checked. */
  ibu: number | null
  lines_checked: number
  lines_total: number
  source_needed: boolean
}

export interface PageSummary {
  tanks: { id: number; name: string; abbreviation: string | null }[]
  brew_dates: string[]
  /** D69 Stop 6: the OG ledger's OG (each brewed turn's measured knockout, blended), °P and SG; null: "—" (`og_reason` says why). */
  og: number | null
  og_sg: number | null
  og_measured?: boolean
  og_turns?: number[]
  /** Lead decisions 5_2 #1: "Turn 2 has no knockout gravity". */
  og_reason?: string | null
  volume: number | null
  blended_turns: number
  ibu: number | null
  source_needed: boolean
  /** D69 Stop 6 (§9): eOG (°P) and what's in it. */
  eog?: number | null
  eog_additions?: { name: string; day: number | null; amount: string | number | null; unit: string | null }[]
  /** DEV fix 3 (gap 1): checked sugars and fruits with no extract set (not in the eOG). */
  eog_no_extract?: import('./fermentation').FermNoExtract[]
  /** The Gantt's phase and the day from the first brew day. */
  phase?: string | null
  day?: number | null
  /** FG (°P) and ABV from Set FG, else the latest reading's (`fg_latest`); D73: a recorded ABV wins (`abv_source`). */
  fg?: number | null
  fg_typed_unit?: 'plato' | 'sg' | null
  fg_typed_text?: string | null
  abv?: number | null
  /** D73 §5.3: where `abv` came from, and the listed ABV with the API's words. */
  abv_source?: import('./fermentation').AbvSource | null
  listed_abv?: number | null
  listed_abv_text?: string | null
  listed_abv_flag?: string | null
  listed_abv_accepted_text?: string | null
  /** QA fix 1 (GAP 6): the ABV the stored FG gives now, when it differs from the stored one. */
  abv_now?: number | null
  attenuation?: number | null
  fg_latest?: boolean
  /** The steps due today, then the next one. */
  next?: { name: string; due_on: string; today: boolean }[]
}

/** D69 Stop 6 (§9): the batch page's Fermentation section. */
export type PageFermentation =
  | { state: 'not_yet' }
  | {
      state: 'fermenting' | 'packaged'
      phase: string | null
      day: number | null
      of_days: number | null
      latest_reading: { id: number; date: string; time: string; day: number | null; gravity_plato: string | null; typed_unit: 'plato' | 'sg' | null; typed_text: string | null; temp_f: string | null; ph: string | null; abv: number | null; attenuation: number | null } | null
      fg: Omit<FermFg, 'history'> | null
      expected_fg: number | null
      due_steps: FermStep[]
      due_lines: FermLine[]
      counts: { addition_days: number; addition_days_done: number; readings: number; pitches: number; plug_dumps: number; plug_dumps_done: number; harvests: number; harvests_done: number }
    }

/** D69 Stop 6 (L16): Edit Batch's old typed values, only those set. */
export type PageTyped = Partial<Record<'actual_og' | 'actual_fg' | 'actual_abv' | 'actual_volume' | 'ferm_start_date' | 'ferm_end_date' | 'ferm_temp', string | number>>

/** A log row: a note, or a turn's event. `date`/`time` are Denver wall clock (4986). */
export interface LogEntry {
  /** D69: `batch` (fermentation events), `step` (Gantt check-offs), `ledger` (eOG changes). */
  source: 'note' | 'turn' | 'batch' | 'step' | 'ledger'
  id: number
  at: string
  turn: number | null
  kind: string
  payload: Record<string, unknown>
  text: string | null
  /** D69 (decision 17): the sentence with its gravities in SG (null: the same in either unit). */
  text_sg?: string | null
  gravity: string | null
  temperature: string | null
  ph: string | null
  by: PagePerson | null
  device: string | null
  date: string | null
  time: string | null
}

export interface BatchPage {
  batch: Batch & {
    label: string
    title: string
    yeast_source_needed: boolean
    no_brew_record: boolean
    source_needed: boolean
    packaged: boolean
    part: boolean
    /** D72 Stop 4 (§10, L15): Brew day steps whose turns are all finished, not checked off; `brewed_on` (D73 Stop 7g): the brew date of its day's first turn. */
    brew_day_unchecked?: { step_id: number; name: string; brewed_on?: string | null }[]
    /** D72 Stop 4 (§7.1): the Yeast section's planned source (null on a split's part). */
    planned_pitch_source?: PlannedSource | null
  }
  summary: PageSummary
  /** D69 Stop 6. */
  fermentation?: PageFermentation
  og_ledger?: FermOgLedger
  typed?: PageTyped
  recipe: BatchRecipeBody & { lines: PageLine[] }
  turns: PageTurn[]
  yeast: YeastBatchPage | null
  log: LogEntry[]
  need: BatchNeed
  can: {
    edit: boolean
    delete: boolean
    edit_recipe: boolean
    make_draft: boolean
    pick_turn_recipe: boolean
    add_note: boolean
    brew: boolean
    /** D72 Stop 4 (§11): set the planned pitch source here (people). */
    planned_source?: boolean
    /** D72 Stop 4 (L15): check off a Brew day step from the page. */
    check_off?: boolean
    device: boolean
  }
}

/**
 * The page's query key. Under `['batch', id]`, so everything that
 * invalidates the batch (Edit Batch, the turn screen's writes, a delete's
 * `markDeleted`) reads the page again.
 */
export const batchPageKey = (batchId: number) => ['batch', batchId, 'page'] as const

export async function getBatchPage(batchId: number): Promise<BatchPage> {
  return (await api.get<{ data: BatchPage }>(`/api/production/batches/${batchId}/page`)).data.data
}

/** Add note (4986: `at` is Denver wall clock, "YYYY-MM-DD HH:MM", or blank for now). The device sends a staff code. */
export async function addNote(batchId: number, notes: string, at: string, code?: string | null, clientId?: string): Promise<{ data: LogEntry; recorded_as?: string }> {
  const body = withCode({ notes, at: at.trim() || 'now', ...(clientId ? { client_id: clientId } : {}) }, code ?? undefined)
  return (await api.post<{ data: LogEntry; recorded_as?: string }>(`/api/production/batches/${batchId}/log_entries`, body)).data
}

// --- Wording ----------------------------------------------------------------

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "Mar 3" from "2027-03-03" (no time zone involved: it's already a Denver date). */
export function dayText(iso: string | null | undefined): string {
  if (!iso) return ''
  const [y, m, d] = iso.split('-').map(Number)
  if (!y || !m || !d) return iso
  return `${MONTHS[m - 1]} ${d}`
}

/** A number without trailing zeros, at most `places`, grouped ("2,610"; D72 Stop 6b gap 17). */
export function plain(n: number | string | null | undefined, places = 2): string {
  if (n == null || n === '') return ''
  const v = Number(n)
  if (!Number.isFinite(v)) return String(n)
  return Number(v.toFixed(places)).toLocaleString('en-US', { maximumFractionDigits: places })
}

/** "14.5 °P (1.059)", the measured one plain and an expected one "≈". */
export function ogText(plato: number | null, sgValue: number | null, measured = true): string {
  if (plato == null) return '—'
  const text = `${platoText(plato)}${sgValue != null ? ` (${sgText(sgValue)})` : ''}`
  return measured ? text : `≈ ${text}`
}

export function volumeText(bbl: number | null, measured = true): string {
  if (bbl == null) return '—'
  const text = `${plain(bbl, 2)} bbl`
  return measured ? text : `≈ ${text}`
}

export function ibuText(ibu: number | null): string {
  return ibu == null ? '—' : plain(ibu, 1)
}

/**
 * A recipe line's Planned / Used cell: "630 lb", "315 lb"; skipped "Skipped";
 * nothing used yet "—".
 */
export function amountText(amount: string | null, unit: string | null): string {
  if (amount == null || amount === '') return '—'
  return [plain(amount, 3), unit].filter(Boolean).join(' ')
}

/** "Turn 1: 315 lb from G-1" / "Turn 2: not checked (plan 315 lb)". */
export function lineTurnText(t: PageLineTurn, unit: string | null): string {
  if (t.skipped) return `Turn ${t.number}: skipped`
  const marks = [t.added ? 'added on brew day' : null, t.overridden ? 'changed for this turn' : null].filter(Boolean).join(', ')
  const tail = marks ? ` · ${marks}` : ''
  if (!t.checked) return `Turn ${t.number}: not checked yet (plan ${amountText(t.planned, unit)})${tail}`
  const lots = t.lots.length ? ` from ${t.lots.map((l) => l.lot_number).join(', ')}` : ''
  const source = t.source_needed && Number(t.source_needed) > 0 ? ` · Source needed ${plain(t.source_needed, 3)} ${unit ?? ''}`.trimEnd() : ''
  return `Turn ${t.number}: ${amountText(t.used, unit)}${lots}${source}${tail}`
}

/**
 * A log row's words: a note's text (with any readings), a turn event as the
 * turn's History says it, a fermentation entry as the Fermentation screen's
 * Log says it (D69 L19), its gravities in the viewer's unit (decision 17).
 */
export function logText(e: LogEntry, unit: 'plato' | 'sg' = 'plato'): string {
  if (e.source === 'turn') return `Turn ${e.turn}: ${eventText({ text: e.text, kind: e.kind })}`
  if (e.source !== 'note') return (unit === 'sg' && e.text_sg ? e.text_sg : e.text) ?? e.kind
  const readings = [
    e.gravity != null ? `gravity ${e.gravity}` : null,
    e.temperature != null ? `${plain(e.temperature, 1)} °F` : null,
    e.ph != null ? `pH ${plain(e.ph, 2)}` : null,
  ].filter(Boolean)
  return [e.text, readings.length ? readings.join(', ') : null].filter(Boolean).join(' · ')
}

/** "Mar 3 14:30 · Alex · on Brewhouse". */
export function logMeta(e: LogEntry): string {
  return [[dayText(e.date), e.time].filter(Boolean).join(' '), e.by?.name, e.device ? `on ${e.device}` : null].filter(Boolean).join(' · ')
}

/** Today's date in Denver as "YYYY-MM-DD" and the time as "HH:MM", for Add note's fields. */
export function denverNow(now = new Date()): { date: string; time: string } {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Denver', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now)
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? ''
  return { date: `${get('year')}-${get('month')}-${get('day')}`, time: `${get('hour')}:${get('minute')}` }
}
