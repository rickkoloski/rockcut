// D66 Stop 2 (spec §5.1–5.3, §5.8, §6): the turn screen's data and its
// pure helpers. The API is `BrewDayController` (`/api/production/batches/
// :id/turns/:n`); the writes go through `turnApi(code)` so the brewhouse
// device sends its holder's staff code with each one (never the URL).

import { gravityText } from './gravity'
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
  /** The Denver date ("2026-12-16"), beside `time` (local QA gap 10: `at` is UTC). */
  date?: string | null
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
    /** L8: no recipe on this turn; Add line is how lines get on it. */
    recipe_less: boolean
  }
  editable: boolean
  lines: TurnLine[]
  salts: TurnSalt[]
  lots: Record<string, ItemLot[]>
  check_off: { step_id: number; name: string } | null
  history: TurnEvent[]
  viewer: { id: number; device: boolean }
  // Stop 3: readings, the sheet's rows, the targets and the prompts.
  readings: Record<string, TurnReading>
  rows: ReadingRow[]
  targets: TurnTargets | null
  ledger: unknown
  hops: Record<string, { ibu: number; alpha: number | null; per_lb: number; planned_ibu: number; checked: boolean }> | null
  swap: HopSwap | null
  sugar: SugarOffer | null
  bittering_default: BitteringDefault | null
  /** D72 7094: the drafts a Yes made on this turn (the question isn't asked again). */
  bittering_drafts?: BitteringDraft[]
  batch_ibu: { ibu_average: number | null } | null
  // Stop 4: the Pitch section and the turn's notes.
  yeast?: TurnYeast
  notes?: string | null
  // Write answers add these.
  added_line_id?: number
  check?: TurnCheck
  switched?: { lot_id: number; lot_number: string; amount: string }[]
  repeat?: boolean
  renumbered?: unknown[]
  pitch?: TurnPitch
}

/** D66 Stop 4 (§7.1): a pitch on a turn, as the screen and the batch page show it. */
export interface TurnPitch {
  id: number
  turn: number | null
  source: 'brink' | 'lot' | 'none'
  /** Decision 23: no matching record; nothing drawn. */
  source_needed: boolean
  product_id: number | null
  strain: string | null
  product: string | null
  lb: string | null
  quantity: string | null
  unit: string | null
  brink: string | null
  brink_id: number | null
  lot_id: number | null
  lot_number: string | null
  cells_billions: string | null
  pitched_on: string
  by: Person | null
  device: string | null
  note: string | null
  lock_version: number
}

/** A brink with yeast in it, for the Pitch section: its count on or before the pitch day and the weight that would give what's left. */
export interface PitchBrink {
  id: number
  name: string
  record_id: number
  lock_version: number
  generation: number
  coferment: boolean
  product_ids: number[]
  strains: string[]
  on_hand_lb: string
  count: { counted_on: string; viable_millions_per_ml: string } | null
  /** Rounded to 0.5 lb; null with no count by the day, or nothing left to pitch. */
  lb: number | null
}

/** A purchased yeast lot with stock; `quantity`: the pitchables that would give what's left (bricks: null). */
export interface PitchLot {
  id: number
  lot_number: string
  product_id: number
  product: string | null
  unit: string | null
  on_hand: string
  pitch_bbl: string | null
  quantity: number | null
}

export interface TurnYeast {
  day: string
  /** The recipe's yeast line: preselected. */
  strain_id: number | null
  strains: { id: number; code: string; label: string | null }[]
  density: string
  /** Billions of cells for the batch: needed, pitched on any turn, left. */
  need: { needed: number; pitched: number; left: number; volume_bbl: number } | null
  brinks: PitchBrink[]
  lots: PitchLot[]
  /** Every pitch on the batch, all turns. */
  pitches: TurnPitch[]
  /** D72 7093: the weight (or count) to pitch, as the target row and the Brew Log say it. */
  planned?: PlannedPitch
}

/**
 * D72 7096 (spec L13): what Link will record, said before it does: "Records
 * 20 lb from YB2. Keeps the 8,603 billion cells recorded." / "Records the
 * bricks you enter below from DQ-Y1. …"
 */
export function linkRecordsText(pitch: Pick<TurnPitch, 'lb' | 'cells_billions'>, name: string, kind: 'brink' | 'lot', unit: string | null, sourceCells: boolean): string {
  const what = kind === 'brink' ? `Records ${pitch.lb != null ? `${num(pitch.lb)} lb` : 'the lb recorded'} from ${name}` : `Records the ${unit ?? 'count'} you enter below from ${name}`
  const cells =
    pitch.cells_billions == null || sourceCells
      ? `The cells are counted from ${name}.`
      : `Keeps the ${Math.round(Number(pitch.cells_billions)).toLocaleString('en-US')} billion cells recorded.`
  return `${what}, drawn on the pitch day. ${cells}`
}

/** D72 7093 (spec §7.2): `Ledger.pitch_for_planned/2`'s answer. */
export type PlannedPitch =
  | { state: 'weight'; text: string; lb: number | null; brink: string | null; count: string | null; counted_on: string | null }
  | { state: 'units'; text: string; quantity: number | null; lot: string; product: string | null; unit: string | null }
  | { state: 'count_needed' | 'selection_needed'; text: string }

/** "To pitch: 49.0 lb from YB4", "To pitch: 3 pitchables from Y-3", "To pitch: Selection needed". */
export function plannedPitchText(p: PlannedPitch): string {
  if (p.state === 'weight' && p.brink) return `To pitch: ${p.text} from ${p.brink}`
  if (p.state === 'units') return `To pitch: ${p.text} from ${p.lot}`
  return `To pitch: ${p.text}`
}

/** "YB2 · 1,410 M/mL · counted 12/12 · 38 lb on hand" (§7.1). */
export function pitchBrinkText(b: PitchBrink): string {
  const parts = [b.name]
  if (b.count) parts.push(`${Number(b.count.viable_millions_per_ml).toLocaleString('en-US')} M/mL`, `counted ${shortDay(b.count.counted_on)}`)
  else parts.push('no count yet')
  parts.push(`${num(b.on_hand_lb)} lb on hand`)
  return parts.join(' · ')
}

/** "30 lb US-05 from YB2", "2 pouches WLP001 from Y-3", "25 lb US-05 · Yeast source needed". */
export function pitchText(p: TurnPitch): string {
  const amount = p.source === 'lot' || (p.lb == null && p.quantity != null) ? `${num(p.quantity, 0)} ${p.unit ?? 'each'}` : `${num(p.lb)} lb`
  const strain = p.strain ?? p.product ?? 'yeast'
  const from = p.source === 'brink' ? ` from ${p.brink}` : p.source === 'lot' ? ` from ${p.lot_number}` : ''
  return `${amount} ${strain}${from}`
}

const shortDay = (iso: string) => {
  const [, m, d] = iso.split('-')
  return `${Number(m)}/${Number(d)}`
}

export type ReadingKind = 'time' | 'gravity' | 'temp' | 'ph' | 'volume'

/** One reading as saved (gravity always SG; temperature °F; volume bbl). */
export interface TurnReading {
  key: string
  value: string | null
  at: string | null
  /** "06:30", Denver. */
  time: string | null
  unit: string
  entered_at: string
  by: Person | null
  device: string | null
  lock_version: number
}

/** A row of the printed Brew Log the screen fills in (L11: one key list, `Recipes.BrewLog`). */
export interface ReadingRow {
  key: string
  kind: ReadingKind
  unit: string
  label: string
  section: 'mash' | 'kettle_fill' | 'boil' | 'flame_out' | 'whirlpool' | 'knockout' | 'pitch'
  target: string | null
  target_sg: number | null
}

export interface TurnTargets {
  og: number
  og_sg: number
  expected_og: number
  expected_og_sg: number
  og_measured: boolean
  ibu_target: number | null
  ibu_recipe: number | null
  ibu_turn: number
  ibu_projected: number
  ibu_batch: number | null
  ibu_equation: string
  ibu_tolerance: number | null
  srm: number | null
  srm_target: number | null
  volume_target: number
  volume_expected: number
  volume_measured: boolean
  fg: number | null
  abv: number | null
}

export interface SwapSuggestion {
  kind: 'bittering' | 'reduce_line' | 'current_addition'
  line_id: number
  name: string | null
  from_lb: number
  lb: number
  choices?: { kind: 'skip' | 'keep' | 'portion'; lb: number }[]
}

export interface HopSwap {
  status: 'no_target' | 'within' | 'over' | 'under'
  total: number
  aim_target: number | null
  phase: 'before_bittering' | 'after_bittering'
  suggestions: SwapSuggestion[]
  aims: ('recipe' | 'batch_average')[]
}

export interface SugarOffer {
  expected: number
  target: number
  options: { product_id: number; name: string; lb: number; extract_pct: number }[]
}

export interface BitteringDefault {
  version_id: number
  version_label: string
  recipe: string
  line_id: number
  current_lb: number
  suggested_lb: number
}

export type Aim = 'recipe' | 'batch_average'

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

export const turnKey = (batchId: number, n: number, aim: Aim = 'recipe') => ['turn', batchId, n, aim] as const

export async function fetchTurn(batchId: number, n: number, aim: Aim = 'recipe'): Promise<TurnScreen> {
  const res = await api.get<{ data: TurnScreen }>(turnPath(batchId, n), { params: aim === 'recipe' ? undefined : { aim } })
  return res.data.data
}

type Answer = { data: TurnScreen; recorded_as?: string }

/** The turn's writes, each with `code` (the brewhouse device's holder) in the JSON body. */
export const turnApi = (code: string | undefined, aim: Aim = 'recipe') => {
  // The reply is the screen as this view reads it (turn 2's Aim for).
  const send = (b: Record<string, unknown>) => withCode(aim === 'recipe' ? b : { ...b, aim }, code)
  return {
  start: (batchId: number, n: number, body: Record<string, unknown>) => api.post<Answer>(`${turnPath(batchId, n)}/start`, send(body)),
  startPreview: (batchId: number, n: number) => api.post<{ data: { preview: StartPreview } }>(`${turnPath(batchId, n)}/start`, { preview: true }),
  check: (batchId: number, n: number, body: Record<string, unknown>) => api.post<Answer>(`${turnPath(batchId, n)}/checks`, send(body)),
  correct: (checkId: number, body: Record<string, unknown>) => api.patch<Answer>(`/api/production/turn_checks/${checkId}`, send(body)),
  uncheck: (checkId: number, lockVersion: number) =>
    api.delete<Answer>(`/api/production/turn_checks/${checkId}`, { data: send({ lock_version: lockVersion }) }),
  finishPreview: (batchId: number, n: number) => api.post<{ data: { preview: FinishPreview } }>(`${turnPath(batchId, n)}/finish`, { preview: true }),
  finish: (batchId: number, n: number, lockVersion: number) => api.post<Answer>(`${turnPath(batchId, n)}/finish`, send({ lock_version: lockVersion })),
  /** LEAD 4: take back the start (its holder or a manager; nothing recorded on the turn). */
  undoStart: (batchId: number, n: number, lockVersion: number) => api.post<Answer>(`${turnPath(batchId, n)}/undo_start`, send({ lock_version: lockVersion })),
  handOver: (batchId: number, n: number, lockVersion: number) => api.post<Answer>(`${turnPath(batchId, n)}/hand_over`, send({ lock_version: lockVersion })),
  changeLine: (batchId: number, n: number, lineId: number, body: Record<string, unknown>) =>
    api.patch<Answer>(`${turnPath(batchId, n)}/lines/${lineId}`, send(body)),
  /** §5.4: one reading (`value`, or `at`: "now" / "HH:MM"); `lock_version` as the screen had it. */
  reading: (batchId: number, n: number, body: Record<string, unknown>) => api.post<Answer>(`${turnPath(batchId, n)}/readings`, send(body)),
  clearReading: (batchId: number, n: number, key: string, lockVersion: number | undefined) =>
    api.delete<Answer>(`${turnPath(batchId, n)}/readings/${encodeURIComponent(key)}`, { data: send(lockVersion == null ? {} : { lock_version: lockVersion }) }),
  /** L8, decision 18: a line added on brew day (this turn only). */
  addLine: (batchId: number, n: number, body: Record<string, unknown>) => api.post<Answer>(`${turnPath(batchId, n)}/lines`, send(body)),
  removeLine: (batchId: number, n: number, lineId: number) => api.delete<Answer>(`${turnPath(batchId, n)}/lines/${lineId}`, { data: send({}) }),
  /** Stop 4 (§7.1): a pitch from a brink, a lot, or no record (Yeast source needed). */
  pitch: (batchId: number, n: number, body: Record<string, unknown>) => api.post<Answer>(`${turnPath(batchId, n)}/pitches`, send(body)),
  correctPitch: (pitchId: number, body: Record<string, unknown>) => api.patch<Answer>(`/api/production/turn_pitches/${pitchId}`, send(body)),
  removePitch: (pitchId: number, lockVersion: number) => api.delete<Answer>(`/api/production/turn_pitches/${pitchId}`, { data: send({ lock_version: lockVersion }) }),
  linkSource: (pitchId: number, body: Record<string, unknown>) => api.post<Answer>(`/api/production/turn_pitches/${pitchId}/link`, send(body)),
  notes: (batchId: number, n: number, notes: string, previous: string) => api.post<Answer>(`${turnPath(batchId, n)}/notes`, send({ notes, previous })),
  }
}

/** Decision 20: the bittering default's Yes makes a new draft (people only; never the published version). */
export interface BitteringDraft {
  line_id: number
  version_id: number
  recipe_id: number
  label: string
}

/** D72 7094 (decisions 25–26): the turn's answer, once. Yes makes one draft (a repeat answers it); No is kept. */
export const bitteringDraft = (batchId: number, n: number, lb: number) =>
  api.post<{ data: { answer: 'yes'; version_id: number; recipe_id: number; label: string; repeat: boolean } }>(`/api/batches/${batchId}/turns/${n}/bittering_draft`, { lb, answer: 'yes' })

export const bitteringNo = (batchId: number, n: number) =>
  api.post<{ data: { answer: 'no' } }>(`/api/batches/${batchId}/turns/${n}/bittering_draft`, { answer: 'no' })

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

/**
 * Readings' names in the History and the batch Log, as the turn screen's rows
 * say them (`BrewLog.reading_rows/3`). Local QA gap 14: every key has one
 * (the Log showed "strike_ph", "rest_1" and "fill_6_grant_gravity").
 */
const READING_WORDS: Record<string, string> = {
  mash_in: 'Mash-in',
  strike_temp: 'Strike temp',
  strike_ph: 'Strike pH',
  vorlauf: 'Vorlauf',
  lauter_start: 'Lauter start',
  mash_temp: 'Mash temp',
  first_gravity: 'First gravity',
  first_ph: 'First pH',
  lauter_end: 'Lauter end',
  max_temp: 'Max temp',
  last_gravity: 'Last gravity',
  last_ph: 'Last pH',
  kettle_temp: 'Kettle temp',
  boil: 'Boil',
  preboil_volume: 'Pre-boil volume',
  preboil_gravity: 'Pre-boil gravity',
  preboil_ph: 'Pre-boil pH',
  flame_out: 'Flame out',
  kettle_volume: 'Kettle volume',
  flame_out_gravity: 'End-of-boil gravity',
  post_boil_ph: 'Post-boil pH',
  hop_stand: 'Hop stand',
  hop_stand_temp: 'Hop stand temp',
  whirlpool: 'Whirlpool',
  whirl_rest: 'Whirl rest',
  knockout_start: 'Knockout start',
  og: 'OG',
  knockout_ph: 'Knockout pH',
  knockout_end: 'Knockout end',
  knockout_volume: 'Knockout volume',
  pitch: 'Pitch',
  heatx_temp: 'HeatX temp',
  ferm_temp: 'Ferm temp',
  set_temp: 'Set temp',
}

const FILL_PART_WORDS: Record<string, string> = { grant_ph: 'Grant pH', grant_gravity: 'Grant gravity', kettle_ph: 'Kettle pH', kettle_gravity: 'Kettle gravity' }

/** A reading key in words: "Strike pH", "Rest 2 temp", "6 bbl · Grant gravity". */
export function readingName(key: string): string {
  if (READING_WORDS[key]) return READING_WORDS[key]
  const rest = /^rest_(\d+)(_temp|_ph)?$/.exec(key)
  if (rest) return `Rest ${rest[1]}${rest[2] === '_temp' ? ' temp' : rest[2] === '_ph' ? ' pH' : ''}`
  const fill = /^fill_(\d+)_(.+)$/.exec(key)
  if (fill && FILL_PART_WORDS[fill[2]]) return `${fill[1]} bbl · ${FILL_PART_WORDS[fill[2]]}`
  return key.replace(/_/g, ' ')
}

function readingWord(v: unknown, unit: unknown): string {
  if (v == null || v === '') return '—'
  const s = String(v)
  if (unit === 'sg') return gravityText(s)
  if (unit === 'f') return `${s} °F`
  if (unit === 'bbl') return `${s} bbl`
  return s
}

/** A pitch event's payload: "30 lb US-05 from YB2", "25 lb US-05 (Yeast source needed)". */
function pitchEventText(p: Record<string, unknown> | undefined): string {
  if (!p) return ''
  const amount = p.quantity != null && p.lb == null ? `${num(p.quantity as string, 0)} ${p.unit ?? 'each'}` : `${num(p.lb as string)} lb`
  const from = p.source === 'brink' ? ` from ${p.brink}` : p.source === 'lot' ? ` from ${p.lot}` : ' (Yeast source needed)'
  return `${amount} ${p.strain ?? 'yeast'}${from}`
}

/**
 * The brew-day sections a turn's Add line and Change… offer, with the Uses
 * each takes (the recipe editor's, brew-day uses only).
 */
export const LINE_SECTIONS: { key: 'grist' | 'sugar' | 'hop_brew_day' | 'process_aid' | 'spice'; label: string; uses: string[] }[] = [
  { key: 'grist', label: 'Grist', uses: ['mash'] },
  { key: 'sugar', label: 'Sugar', uses: ['kettle', 'flame_out', 'whirlpool'] },
  { key: 'hop_brew_day', label: 'Hops', uses: ['first_wort', 'boil', 'whirlpool', 'hop_stand'] },
  { key: 'process_aid', label: 'Process aid', uses: ['mash', 'kettle', 'whirlpool'] },
  { key: 'spice', label: 'Spice', uses: ['mash', 'kettle', 'flame_out', 'whirlpool'] },
]

/** What a turn screen showed for a line: sent with Change… so a stale change is refused (local QA gap 6). */
export function lineShown(l: Pick<TurnLine, 'amount_text' | 'preferred_lot_id' | 'minutes' | 'product_id' | 'ingredient_id' | 'form' | 'use'>) {
  return { amount_text: l.amount_text, preferred_lot_id: l.preferred_lot_id, minutes: l.minutes, product_id: l.product_id, ingredient_id: l.ingredient_id, form: l.form, use: l.use }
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
    case 'changed': {
      // Local QA gap 14: the line and what changed (events before it have neither).
      const scope = p.scope === 'remaining' ? 'all remaining turns' : 'this turn'
      return p.line ? `Changed ${p.line}${p.text ? `: ${p.text}` : ''} (${scope})` : `Changed a line (${scope})`
    }
    case 'finished':
      return 'Finished the turn'
    case 'start_undone':
      return 'Undid the start'
    case 'reading':
      return `${readingName(p.key as string)}: ${p.old ? `${readingWord(p.old, p.unit)} → ` : ''}${readingWord(p.new, p.unit)}`
    case 'reading_cleared':
      return `Cleared ${readingName(p.key as string)} (was ${readingWord(p.old, p.unit)})`
    case 'line_added':
      return `Added ${p.line}: ${num(p.amount as string)} ${p.unit ?? ''}`
    case 'line_removed':
      return `Removed ${p.line}`
    case 'handed_over':
      return `Handed over${p.from ? ` from ${p.from}` : ''} to ${p.to}`
    case 'pitched':
      return `Pitched ${pitchEventText(p)}`
    case 'pitch_removed':
      return `Removed the pitch: ${pitchEventText(p)}`
    case 'pitch_corrected':
      return `Changed the pitch: ${pitchEventText(p.old as Record<string, unknown>)} → ${pitchEventText(p.new as Record<string, unknown>)}`
    case 'source_linked':
      return `Linked a source: ${pitchEventText(p)}`
    case 'notes':
      return p.new ? `Notes: ${p.new}` : 'Cleared the notes'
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

/**
 * D66 §5.1, "Added at the gate" (Matt, 2026-12-16): the Brew button is
 * offered on the brew day and the day before or after (an early or late brew).
 */
export const BREW_WINDOW_DAYS = 1

/** Whether `today` (YYYY-MM-DD, Denver) is within a brew day's window. */
export function inBrewWindow(brewDay: string | null | undefined, today: string): boolean {
  if (!brewDay) return false
  const days = Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${brewDay}T12:00:00Z`)) / 86_400_000)
  return Math.abs(days) <= BREW_WINDOW_DAYS
}

/**
 * Whether a Brew day step offers Brew: not done, its batch planned or brewing
 * (pencilled batches and a split's parts never: they have no turns of their
 * own), and today within its window.
 */
export function brewOffered(step: { done: boolean; day: string | null | undefined }, batchStatus: string | null | undefined, today: string, opts: { pencilled?: boolean; part?: boolean } = {}): boolean {
  if (step.done || opts.pencilled || opts.part) return false
  if (batchStatus !== 'planned' && batchStatus !== 'brewing') return false
  return inBrewWindow(step.day, today)
}

/** `GET /api/production/batches/:id/next_turn`: the turn a Brew button opens (null: every turn finished). */
export interface NextTurn {
  number: number
  status: 'not_started' | 'in_progress'
}

export async function fetchNextTurn(batchId: number): Promise<NextTurn | null> {
  return (await api.get<{ data: NextTurn | null }>(`/api/production/batches/${batchId}/next_turn`)).data.data
}

/** The Dashboard's Brew card (`GET /api/production/brew_queue`). */
export interface BrewQueueRow {
  batch_id: number
  label: string
  brand: string | null
  status: string
  brew_date: string | null
  turns: number
  next_turn: number
  next_status: 'not_started' | 'in_progress'
  in_window: boolean
}

export interface BrewQueue {
  today: BrewQueueRow[]
  others: BrewQueueRow[]
}

/** Router state that asks the turn screen to open Start at once (a turn not started). */
export interface TurnLinkState {
  start?: boolean
}

/** Where a Brew button goes: the next turn, Start open when it hasn't started; the batch page when none is left. */
export function brewTarget(batchId: number, next: NextTurn | null): { to: string; state?: TurnLinkState } {
  if (!next) return { to: `/batches/${batchId}` }
  return { to: `/batches/${batchId}/turns/${next.number}`, state: next.status === 'not_started' ? { start: true } : undefined }
}
