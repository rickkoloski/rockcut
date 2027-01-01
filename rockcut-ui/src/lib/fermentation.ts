/**
 * D69 Stop 1 (spec §5.1): a batch's dry hop and fermenter lines on the
 * Gantt. The check-off preview's open lines of an addition step (Dialogs
 * panel 3) and the move preview's lines a moved step takes along (L6).
 */

/** One open line of an addition step, drawn as planned (`Fermentation.Checks.preview_lines/1`). */
export interface OpenLine {
  key: string
  name: string
  amount: string | null
  unit: string | null
  kind: 'dry_hop' | 'other'
  recipe_day: number
  short: string | null
  draws: { lot_number: string; location: string | null; ready: boolean; amount: string | null }[]
}

/** A moved step's linked lines still to do (`Fermentation.Checks.lines_moving/1`). */
export interface LinesMoving {
  step_id: number
  count: number
  noun: 'hop' | 'addition'
  brew_on: string | null
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000)

/**
 * "FDH's 3 hops move to day 9" for each moved step with lines (`steps`: the
 * steps the answer moves, with their new dates); null when none. Days count
 * from the first brew day (L2).
 */
export function linesMovingText(moving: LinesMoving[] | undefined, steps: { id: number; name: string; new_due_on: string }[]): string | null {
  const parts = (moving ?? []).flatMap((m) => {
    const step = steps.find((s) => s.id === m.step_id)
    if (!step || m.count < 1) return []
    const where = m.brew_on ? `day ${daysBetween(m.brew_on, step.new_due_on)}` : step.new_due_on
    return [`${step.name}'s ${plural(m.count, m.noun)} move${m.count === 1 ? 's' : ''} to ${where}`]
  })
  return parts.length ? parts.join('; ') : null
}

/** One open line as the check-off prompt shows it: "Citra T90 Pellet 6 lb · CT-24-02 (Warehouse)". */
export function openLineText(l: OpenLine): string {
  const amount = l.amount != null ? ` ${l.amount} ${l.unit ?? ''}`.trimEnd() : ''
  const lots = l.draws.map((d) => `${d.lot_number}${d.location ? ` (${d.location})` : ''}`).join(' + ')
  const short = l.short && Number(l.short) > 0 ? `Source needed ${l.short} ${l.unit ?? ''}`.trimEnd() : null
  return [`${l.name}${amount}`, lots || null, short].filter(Boolean).join(' · ')
}

/** Lines drawn from a location not ready for use (D67 stock locations), for a warning. */
export const notReady = (lines: OpenLine[]) => lines.filter((l) => l.draws.some((d) => !d.ready))

/** Lines without a planned amount: Check all can't take them (they're typed on the Fermentation screen). */
export const noAmount = (lines: OpenLine[]) => lines.filter((l) => l.amount == null)

// ── D69 Stop 2: the Fermentation screen (`Fermentation.Screen`) ──────────

import type { CheckLot, ItemLot, Person, PlannedSource, TurnCheck, TurnPitch } from './brewDay'

/** Done, due today, overdue (its day passed, not done), or later (decision 27). */
export type DueState = 'done' | 'due' | 'overdue' | 'later'

/** A line's group on its day (spec §5.2): dry hops, fermentables (sugar, fruit), spices; each process aid alone. */
export type FermGroup = 'dry_hop' | 'fermentables' | 'spices' | 'process_aid'

/** A fermentation check, in the turn screen's check shape (CorrectDialog takes it). */
export interface FermCheck extends TurnCheck {
  group_key: string | null
  added_on: string | null
  lots: CheckLot[]
}

export interface FermLine {
  key: string
  recipe_day: number
  /** The effective day (the linked step's day, else the recipe's), from the first brew day (L2). */
  day: number
  on: string | null
  kind: 'dry_hop' | 'other'
  group: FermGroup
  section: string
  use: string | null
  name: string
  /** A hop's form ("T90 Pellet"); null for the rest. */
  form: string | null
  /** The lots map's key ("hop:5:T90 Pellet", "product:3"). */
  item: string | null
  amount: string | null
  unit: string | null
  per_turn: { turn: number; amount: string | null }[]
  step_id: number | null
  /** L5: false = "Not on the Gantt". */
  attached: boolean
  preferred_lot_id: number | null
  state: DueState
  /** As planned, the amount the lots can't cover ("Source needed"). */
  short: string | null
  /** As planned (unchecked): the lots it would draw from. */
  draws: { lot_id: number; lot_number: string; location: string | null; ready: boolean; amount: string | null }[]
  check: FermCheck | null
  /** D69 Stop 3 (decision 43): its + Add addition part (the batch's total); null: none. */
  added?: { id: number; amount: string } | null
  /** Whether a recipe line is in it (false: only an added line). */
  recipe?: boolean
  /** QA fix 3 (GAP 24): a split parent's line checked before the split: shown, no ⋮ (the parts check now). */
  read_only?: boolean
  /**
   * QA fix 4: a split part's line not on its Gantt, dated before its parent's Split. Its step stayed on the
   * parent and a part can't have a step before the split, so there's no + Add to the Gantt.
   */
  before_split?: { split_on: string; parent_label: string; parent_step: string | null; parent_step_done: boolean } | null
  /** DEV fix 3 (gap 1): a sugar or fruit whose extract (fruit: Brix) isn't set: it doesn't count in the eOG. */
  no_extract?: { product_id: number; kind: 'sugar' | 'fruit' } | null
}

/** D73 §6: a line taken off the batch (or this part) with Remove, and what Undo brings back (`Lines.removed/1`). */
export interface FermRemovedLine {
  key: string
  recipe_day: number
  day: number
  on: string | null
  kind: 'dry_hop' | 'other'
  group: FermGroup
  name: string
  amount: string | null
  unit: string | null
  step_id: number | null
  /** When it was removed (Denver), by whom, and on which device. */
  date: string
  time: string
  by: Person | null
  device: string | null
}

export interface FermStep {
  id: number
  name: string
  type: string | null
  full_name: string | null
  behavior: string | null
  phase: string | null
  temperature: number | null
  due_on: string
  done_on: string | null
  day: number
  in_days: number
  state: DueState
  done_by: Person | null
  done_device: string | null
  batch_id: number
  /** D69 Stop 3 (decision 9b): this step starts the Crash phase. */
  starts_crash?: boolean
  result?: 'pass' | 'fail' | null
}

export interface FermTargetRow {
  og: number | null
  eog: number | null
  fg: number | null
  abv: number | null
  ibu: number | null
  volume: number | null
}

/** D69 Stop 5 (§4.2, §7): This batch's row: OG, eOG and volume from the `Og` ledger; FG and ABV from Set FG or the latest reading. */
export interface FermBatchTargets extends FermTargetRow {
  og_measured: boolean
  /** The turns blended into the OG. */
  og_turns?: number[]
  /** Lead decisions 5_2 #1: why the OG is "—" ("Turn 2 has no knockout gravity"). */
  og_reason?: string | null
  /** The checked fermentable additions in the eOG. */
  eog_additions?: FermOgAddition[]
  /** DEV fix 3 (gap 1): checked fermentables with no extract set (not in the eOG). */
  eog_no_extract?: FermNoExtract[]
  /** The FG is the latest reading's (FG not set). */
  fg_latest?: boolean
  /** D73: where `abv` came from; `latest` only when the batch has no actual ABV at all. */
  abv_source?: AbvSource | null
}

export type AbvSource = 'recorded' | 'calculated' | 'latest'

/** D73 §5: who saved an ABV, when, and why. */
export interface FermAbvSaved {
  note: string | null
  at: string | null
  date: string | null
  time: string | null
  by: Person | null
  device: string | null
}

/** D73 §5: the actual and listed ABV (`Fermentation.Abv.json/2`); both writes answer it. */
export interface FermAbv {
  lock_version: number
  /** The brand's Target ABV. */
  target: number | null
  tolerance: number
  actual: { value: number | null; source: 'recorded' | 'calculated' | null; calculated: number | null; recorded: FermAbvSaved | null; history: FermLogEntry[] }
  listed: {
    value: number | null
    source: 'brewer' | 'packaged' | 'suggested' | null
    suggested: number | null
    /** The warning to show; null: none. */
    flag: string | null
    /** Why there is no number. */
    text: string | null
    accepted: boolean
    /** Outside the tolerance, and a brewer chose it: what to say in place of a flag. */
    accepted_text: string | null
    saved: FermAbvSaved | null
    history: FermLogEntry[]
  }
  can: { record: boolean; list: boolean } | null
}

/** DEV fix 3 (gap 1): a checked sugar or fruit with no extract (fruit: Brix) set. */
export interface FermNoExtract {
  check_id: number
  product_id: number
  kind: 'sugar' | 'fruit'
  name: string
  day: number | null
  amount: string | number | null
  unit: string | null
}

export interface FermOgAddition {
  name: string
  day: number | null
  amount: string | number | null
  unit: string | null
}

/** One row of the OG ledger: a turn's knockout or a checked addition (°P, bbl, lb). */
export interface FermOgRow {
  kind: 'turn' | 'addition'
  at: string | null
  date: string | null
  time: string | null
  extract: number | null
  turn?: number
  plato?: number | null
  typed_unit?: 'plato' | 'sg' | null
  volume?: number | null
  gravity_measured?: boolean
  volume_measured?: boolean
  check_id?: number
  name?: string
  day?: number | null
  amount?: string | number | null
  unit?: string | null
  lb?: number | null
  /** Lead decisions 5_2 #4: on a split part, its parent's addition from before the split. */
  before_split?: boolean
}

/** D69 Stop 5 (§7): the OG / eOG ledger; the Targets' OG note and (Stop 6) the batch page's Summary → OG. */
export interface FermOgLedger {
  og: number | null
  eog: number | null
  volume: number | null
  turns: number[]
  measured: boolean
  additions: FermOgAddition[]
  rows: FermOgRow[]
  blend: { plato: number; volume: number; extract: number; turns: number } | null
  eog_row: { plato: number; extract: number; added_extract: number; added_lb: number } | null
  timeline: { at: string; og: number | null; eog: number | null; volume: number | null; cause: { kind: 'turn'; turn: number } | { kind: 'addition'; name: string; day: number | null; check_id: number } }[]
}

export interface FermLogEntry {
  /** D69 Stop 6: `ledger` is an eOG change from the OG ledger. */
  source: 'note' | 'batch' | 'step' | 'ledger'
  id: number
  at: string
  date: string | null
  time: string | null
  kind: string
  text: string | null
  /** D69 Stop 3 (decision 17): the sentence with its gravities in SG (null: the same in either unit). */
  text_sg?: string | null
  by: Person | null
  device: string | null
}

export interface FermPitch {
  id: number
  turn: number | null
  source: string
  source_needed: boolean
  strain: string | null
  product: string | null
  lb: string | null
  quantity: string | null
  unit: string | null
  brink: string | null
  lot_number: string | null
  pitched_on: string | null
  by: Person | null
}

/** D69 Stop 4 (§8): a Plug dump or Yeast harvest step in the Yeast stage. */
export interface FermYeastStep {
  id: number
  name: string
  behavior: 'plug_dump' | 'yeast_harvest'
  batch_id: number
  due_on: string
  day: number | null
  state: DueState
  done_on: string | null
  done_time: string | null
  done_by: Person | null
  done_device: string | null
  added: boolean
  detail: string | null
  /** A harvest step done: `harvested` or `dumped` (D64). */
  outcome: 'harvested' | 'dumped' | null
  note: string | null
  harvest: { brink: string | null; lb: string | null; strains: (string | null)[]; generation: number | null; occurred_on: string } | null
}

/** D69 Stop 4 (§8): an Add to pitch row, or a brew-day pitch, as the Yeast stage shows it. */
export type FermYeastPitch = TurnPitch & {
  /** "16:40" when saved on its pitch day; null otherwise. */
  time: string | null
}

/** D69 Stop 4 (§8): the Yeast stage. */
export interface FermYeast {
  pitches: FermYeastPitch[]
  added: FermYeastPitch[]
  planned_source: PlannedSource | null
  steps: FermYeastStep[]
  types: { plug_dump: number | null; yeast_harvest: number | null }
}

export interface FermScreen {
  batch: {
    id: number
    number: string
    label: string
    brand: string | null
    recipe: string | null
    status: string
    packaged: boolean
    brewed_on: string | null
    tank: { id: number; name: string; abbreviation: string | null } | null
    lock_version: number
    part: { parent_id: number; parent_label: string; share: string | null } | null
    parts: { id: number; label: string; status: string }[]
  }
  /** L1: Brew day checked off (fermenting or later). */
  available: boolean
  /** L1: packaged. */
  read_only: boolean
  today: string
  day: number | null
  add_types: { dry_hop: number | null; other: number | null }
  phase?: { id: number; name: string } | null
  set_temp?: number | null
  next?: FermStep | null
  steps?: FermStep[]
  lines?: FermLine[]
  /** D73 §6: never counted with `lines`. */
  removed_lines?: FermRemovedLine[]
  lots?: Record<string, ItemLot[]>
  targets?: { brand: FermTargetRow; recipe: FermTargetRow | null; batch: FermBatchTargets }
  /** D69 Stop 5 (§7): the OG / eOG ledger (`Fermentation.Og.json/1`). */
  og_ledger?: FermOgLedger
  /** Each turn's knockout; `date` and `time` (Stop 5) the ledger's knockout time. */
  knockouts?: { turn: number; brew_date: string | null; date?: string | null; time?: string | null; og: number | null; og_measured: boolean; volume: number | null; volume_measured: boolean }[]
  pitches?: FermPitch[]
  /** D69 Stop 4 (§8). */
  yeast?: FermYeast
  log?: FermLogEntry[]
  /** D69 Stop 3 (§6). */
  readings?: FermReading[]
  eog?: number | null
  fg?: FermFg | null
  expected_fg?: number | null
  /** D73 §5. */
  abv?: FermAbv
}

/** D69 Stop 3 (§6.1–6.2): one reading, with ABV and attenuation on the eOG in force then. */
export interface FermReading {
  id: number
  at: string
  date: string
  time: string
  day: number | null
  gravity_plato: string | null
  typed_unit: 'plato' | 'sg' | null
  typed_text: string | null
  temp_f: string | null
  ph: string | null
  note: string | null
  eog: number | null
  abv: number | null
  attenuation: number | null
  step: { id: number; name: string; behavior: string | null; result: 'pass' | 'fail' | null } | null
  by: Person | null
  device: string | null
  lock_version: number
}

/** D69 Stop 3 (§6.3): the brewer's FG. */
export interface FermFg {
  plato: string
  typed_unit: 'plato' | 'sg' | null
  typed_text: string | null
  abv: string | null
  reading_id: number | null
  note: string | null
  set_at: string
  date: string | null
  time: string | null
  by: Person | null
  device: string | null
  /** Lead decisions 5_2 #2: the ABV the FG's reading shows now, when it differs from the stored one (null: the same). */
  abv_now?: number | null
  history: FermLogEntry[]
}

/** The dialogs' read off the screen (`GET …/fermentation/readings`). */
export interface FermReadings {
  batch_id: number
  readings: FermReading[]
  fg: FermFg | null
  eog: number | null
  brewed_on: string | null
  packaged: boolean
}

/** A write's answer: the lines, the steps that checked themselves off, and (lead decision 1.1 #3) those held open. */
export interface FermWrite {
  data: unknown
  stepped?: number[]
  held?: { step_id: number; name: string; message: string }[]
  /** D73 §6: the step an Undo of Remove opened again. */
  reopened?: number | null
  recorded_as?: string
}

export const fermKey = (batchId: number) => ['fermentation', batchId] as const
export const fermPath = (batchId: number) => `/brewery/batches/${batchId}/fermentation`
