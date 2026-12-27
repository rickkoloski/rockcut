// D47 §3.6 the Gantt: the date math and layout as pure functions (plan
// "lib/gantt.ts"). Dates are "YYYY-MM-DD" Colorado day keys; a day's column
// is its index from the view's first day.

import { addDaysKey } from './datetime'
import { plainLike, shortPeriod, type Answer, type Flag, type SchedBatch, type SchedLink, type SchedStep, type Tank } from './production'

// ── Days ──

const utc = (key: string) => Date.UTC(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, Number(key.slice(8, 10)))

/** Whole days from `a` to `b` (negative when `b` is earlier). */
export const daysBetween = (a: string, b: string) => Math.round((utc(b) - utc(a)) / 86_400_000)

export const minKey = (a: string, b: string) => (a < b ? a : b)
export const maxKey = (a: string, b: string) => (a > b ? a : b)

/** 0 = Sunday … 6 = Saturday. */
export const weekday = (key: string) => new Date(utc(key)).getUTCDay()
export const isWeekend = (key: string) => [0, 6].includes(weekday(key))

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/** "Tue Oct 27" */
export function dayLabel(key: string): string {
  return `${WEEKDAYS[weekday(key)]} ${MONTHS[Number(key.slice(5, 7)) - 1]} ${Number(key.slice(8, 10))}`
}

/** The months the view crosses: where each starts (column) and its name ("Oct 2026" for January or the first). */
export function monthLabels(from: string, days: number): { index: number; label: string }[] {
  const out: { index: number; label: string }[] = []
  for (let i = 0; i < days; i++) {
    const key = addDaysKey(from, i)
    if (i === 0 || key.endsWith('-01')) {
      const m = Number(key.slice(5, 7))
      out.push({ index: i, label: i === 0 || m === 1 ? `${MONTHS[m - 1]} ${key.slice(0, 4)}` : MONTHS[m - 1] })
    }
  }
  return out
}

// ── The range and zoom (§3.6 toolbar) ──

export const ZOOMS = [2, 6, 12] as const
export type Zoom = (typeof ZOOMS)[number]
export const MIN_DAYS = 7
export const MAX_DAYS = 730
export const STEP_DAYS = 28

export interface Range {
  from: string
  to: string
}

/** The first visit and "Today" (D48 §3.6, P118): a week before today through the zoom's weeks after it. */
export const defaultRange = (today: string, zoom: Zoom): Range => ({ from: addDaysKey(today, -7), to: addDaysKey(today, zoom * 7) })

/** A range kept to 7–730 days (counting both ends), `to` moving to fit. */
export function clampRange(r: Range): Range {
  const days = daysBetween(r.from, r.to) + 1
  if (days < MIN_DAYS) return { from: r.from, to: addDaysKey(r.from, MIN_DAYS - 1) }
  if (days > MAX_DAYS) return { from: r.from, to: addDaysKey(r.from, MAX_DAYS - 1) }
  return r
}

/** ‹ 4 wks / 4 wks ›: the same length, moved. */
export const shiftRange = (r: Range, days: number): Range => ({ from: addDaysKey(r.from, days), to: addDaysKey(r.to, days) })

/** A new zoom keeps the start and sets the length to match: a week plus the zoom's weeks (D48 §3.6). */
export const rangeForZoom = (r: Range, zoom: Zoom): Range => ({ from: r.from, to: addDaysKey(r.from, 7 + zoom * 7) })

/** Pixels per day: the zoom's weeks across the timeline's width, never under 10 (narrower, it scrolls). */
export const dayWidth = (timelineWidth: number, zoom: Zoom) => Math.max(10, Math.floor(timelineWidth / (zoom * 7)))

/** Initials above the dots need room (§3.6: hidden below 14 px per day). */
export const showInitials = (dayPx: number) => dayPx >= 14

// ── Parts (one per vessel: the beer in one tank; as the API's `Parts`) ──

export interface Part {
  key: string
  batch: SchedBatch
  vessel: number
  tankId: number | null
  /** The first Brew day (the first tank) or the Transfer/Filter into it. */
  fill: SchedStep | null
  /** A full Package or a Split in it, or the next Transfer/Filter. */
  exit: SchedStep | null
  cip: SchedStep | null
  /**
   * First and last day of the bar: its fill (or first step) to its last
   * step, CIP included. Once its exit is done it ends at the exit: that's
   * its stay in the tank (lead decisions 5, N4; the API's `Parts`). A
   * leftover CIP after it only says when the tank gets cleaned: a dot on
   * its day, holding no lane.
   */
  start: string
  end: string
  /** The last day anything of it is drawn (its stranded steps past `end`). */
  reach: string
  /** D56 §3.1: the first day anything of it is drawn (its pre-brew steps before `start`). */
  first: string
  /** Its vessel's steps, plus the step that empties it. */
  steps: SchedStep[]
  /** Unfinished steps dated after its done exit: still dots, drawn red, flagged out of order. */
  stranded: Set<number>
  planned: boolean
}

const order = (a: SchedStep, b: SchedStep) => a.due_on.localeCompare(b.due_on) || a.position - b.position || a.id - b.id

/**
 * D50 §2.7: a batch and, when it's split, its parent and every part (in the
 * schedule loaded); [] for a standalone step.
 */
export function splitTree(batches: SchedBatch[], batchId: number | null): SchedBatch[] {
  const batch = batchId == null ? undefined : batches.find((b) => b.id === batchId)
  if (!batch) return []
  const root = batch.split_parent_id ?? batch.id
  return batches.filter((b) => b.id === root || b.split_parent_id === root)
}

export function firstBrew(steps: SchedStep[]): SchedStep | null {
  return steps.filter((s) => s.behavior === 'brew').sort((a, b) => a.id - b.id)[0] ?? null
}

/**
 * A batch's parts, one per tank. D48: a split's part (`origin`, its
 * parent's Split step) is filled by that Split, so its bar starts there.
 */
export function buildParts(batch: SchedBatch, origin: SchedStep | null = null): Part[] {
  const brew = firstBrew(batch.steps)
  return batch.vessels.map(({ vessel_index: k, tank_id }) => {
    const own = batch.steps.filter((s) => s.vessel_index === k)
    const fill = k === 0 ? (origin ?? brew) : (batch.steps.filter((s) => s.behavior === 'transfer' && s.vessel_index === k).sort(order)[0] ?? null)
    const exit =
      batch.steps
        .filter(
          (s) =>
            (s.behavior === 'package' && s.vessel_index === k && !s.package_partial) ||
            (s.behavior === 'split' && s.vessel_index === k) ||
            (s.behavior === 'transfer' && s.vessel_index === k + 1),
        )
        .sort(order)[0] ?? null
    const steps = (exit && !own.includes(exit) ? [...own, exit] : own).sort(order)
    const cip = own.filter((s) => s.behavior === 'cip').sort(order).at(-1) ?? null
    const days = steps.map((s) => s.due_on).sort()
    const exited = exit?.done_on ? exit.due_on : null
    const stranded = exited ? own.filter((s) => !s.done_on && s !== cip && s.due_on > exited) : []
    const end = exited ?? days.at(-1) ?? fill?.due_on ?? ''
    return {
      key: `${batch.id}.${k}`,
      batch,
      vessel: k,
      tankId: tank_id,
      fill,
      exit,
      cip,
      start: fill?.due_on ?? days[0],
      end,
      reach: [end, ...stranded.map((s) => s.due_on)].sort().at(-1)!,
      first: [fill?.due_on ?? days[0], ...days].sort()[0],
      steps,
      stranded: new Set(stranded.map((s) => s.id)),
      planned: batch.status === 'planned',
    }
  })
}

/** D48: every batch's parts, a split part's filled by its parent's Split (when the parent is loaded). */
export function scheduleParts(batches: SchedBatch[]): Part[] {
  const steps = new Map(batches.flatMap((b) => b.steps.map((s) => [s.id, s] as const)))
  return batches.flatMap((b) => buildParts(b, b.split_step_id != null ? (steps.get(b.split_step_id) ?? null) : null))
}

/** "Galactic #40 · 20 bbl", "· after transfer" for a later tank. */
export function partLabel(p: Part): string {
  const vol = p.batch.volume_bbl != null ? ` · ${p.batch.volume_bbl} bbl` : ''
  return `${p.batch.label}${vol}${p.vessel > 0 ? ' · after transfer' : ''}`
}

// ── Phases over time ──

/**
 * The phase in force on each day of a batch, as the bar colors it: each
 * step that starts a phase starts it on the day it was done (or is planned),
 * a marker on its day; it lasts until the next one, whichever tank it's in.
 */
export function phaseAt(batch: SchedBatch): (day: string) => number | null {
  const starts = batch.steps
    .filter((s) => s.phase_id != null)
    .map((s) => ({ day: s.done_on ?? s.due_on, phase: s.phase_id as number, s }))
    .sort((a, b) => a.day.localeCompare(b.day) || a.s.position - b.s.position || a.s.id - b.s.id)
  return (day) => {
    let phase: number | null = null
    for (const x of starts) {
      if (x.day > day) break
      phase = x.phase
    }
    return phase
  }
}

export interface Segment {
  /** Columns from the view's first day. */
  from: number
  to: number
  /** A phase id, or 'cip' for a CIP day (hatched). */
  fill: number | 'cip' | null
}

/** A part's bar within the view as runs of the same fill, CIP days hatched. */
export function segments(part: Part, viewFrom: string, viewDays: number, phase: (day: string) => number | null): Segment[] {
  const cipDays = new Set(part.steps.filter((s) => s.behavior === 'cip' && s.vessel_index === part.vessel).map((s) => s.due_on))
  const first = Math.max(0, daysBetween(viewFrom, part.start))
  const last = Math.min(viewDays - 1, daysBetween(viewFrom, part.end))
  const out: Segment[] = []
  for (let i = first; i <= last; i++) {
    const day = addDaysKey(viewFrom, i)
    const fill = cipDays.has(day) ? 'cip' : phase(day)
    const prev = out.at(-1)
    if (prev && prev.fill === fill && prev.to === i - 1) prev.to = i
    else out.push({ from: i, to: i, fill })
  }
  return out
}

// ── Stacking (§3.6: nothing draws on top of anything else) ──

/** A track for each item (inclusive days), the first free one, by start; and how many tracks. */
export function assignTracks<T extends { start: string; end: string; fill?: number | null; exit?: number | null }>(
  items: T[],
): { tracks: Map<T, number>; count: number } {
  const last: T[] = []
  const tracks = new Map<T, number>()
  // D48 (lead decisions 1): an item filled by the step that ends the one
  // before it (a split part that stays, a hand-off in the same tank) shares
  // its lane: that day is the exit's for the leaver and the fill's for the
  // one that stays, as the occupancy rule has it (D47 cycle 2).
  const fits = (prev: T, item: T) => prev.end < item.start || (prev.end === item.start && prev.exit != null && prev.exit === item.fill)
  for (const item of [...items].sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end))) {
    let t = last.findIndex((prev) => fits(prev, item))
    if (t < 0) t = last.length
    last[t] = item
    tracks.set(item, t)
  }
  return { tracks, count: Math.max(1, last.length) }
}

// ── Dots ──

/** `stranded`: unfinished and dated after its tank's done exit (red, like late). */
export type DotState = 'done' | 'late' | 'stranded' | 'today' | 'planned'

export function dotState(step: SchedStep, today: string, part?: Part): DotState {
  if (step.done_on) return 'done'
  if (part?.stranded.has(step.id)) return 'stranded'
  if (step.due_on < today) return 'late'
  if (step.due_on === today) return 'today'
  return 'planned'
}

/** The dots under a part's bar: its task-list steps and CIPs, with their place among the dots of the same day. */
export function partDots(part: Part): { step: SchedStep; slot: number; of: number }[] {
  const shown = part.steps.filter((s) => (s.on_task_list && !s.marker) || s.behavior === 'cip')
  const byDay = new Map<string, SchedStep[]>()
  for (const s of shown) byDay.set(s.due_on, [...(byDay.get(s.due_on) ?? []), s])
  return shown.map((s) => {
    const same = byDay.get(s.due_on)!
    return { step: s, slot: same.indexOf(s), of: same.length }
  })
}

/**
 * D52 (task 4949): where each dot sits among every dot on the same track and
 * day in a tank row, across its parts (a Split and a part's step on one day
 * used to land on one spot, so only the top one could be clicked).
 */
export function rowDotSlots(parts: Part[], trackOf: (p: Part) => number): Map<number, { slot: number; of: number }> {
  const groups = new Map<string, SchedStep[]>()
  for (const p of parts)
    for (const { step } of partDots(p)) {
      const k = `${trackOf(p)}:${step.due_on}`
      groups.set(k, [...(groups.get(k) ?? []), step])
    }
  const out = new Map<number, { slot: number; of: number }>()
  for (const list of groups.values()) list.forEach((s, i) => out.set(s.id, { slot: i, of: list.length }))
  return out
}

// ── Flags on a bar (§3.6 badge) ──

/** The flags about a part: about its batch, and its tank (or no tank). */
export function partFlags(part: Part, flags: Flag[]): Flag[] {
  return flags.filter((f) => f.batch_ids.includes(part.batch.id) && (f.tank_id == null || f.tank_id === part.tankId))
}

/** D49 §3.12b: the flags that count (a pencilled batch's are muted: listed, never counted). */
export const counted = (flags: Flag[]) => flags.filter((f) => !f.muted)

/** "!", "!3", "✓" (all signed off), or null. */
export function badgeText(all: Flag[]): string | null {
  const flags = counted(all)
  if (!flags.length) return null
  const open = flags.filter((f) => !f.signed_off).length
  if (!open) return '✓'
  return open === 1 ? '!' : `!${open}`
}

/** The toolbar chip: "6 flags · 1 signed off". */
export function flagChip(all: Flag[]): string {
  const flags = counted(all)
  const signed = flags.filter((f) => f.signed_off).length
  const n = flags.length
  return `${n} flag${n === 1 ? '' : 's'}${signed ? ` · ${signed} signed off` : ''}`
}

// ── Rows ──

export const TRACK_H = 54
/** An expanded tank's step rows: 28 px for a finger, 20 px with a mouse (D48 §3.6, P121). */
export const STEP_ROW_H = 28
export const STEP_ROW_H_FINE = 20
/** In a track: the bar, the initials under it, the dots under them. */
export const BAR_TOP = 4
export const BAR_H = 26
export const INITIALS_TOP = 31
export const DOT_TOP = 41
export const DOT = 11

export interface Row {
  /** A tank, or Unassigned (`tank` null). */
  tank: Tank | null
  parts: Part[]
  cips: SchedStep[]
  track: Map<Part | SchedStep, number>
  tracks: number
  /** Expanded: every step of its parts, one row each. */
  stepRows: { part: Part; step: SchedStep }[]
  top: number
  height: number
}

/** The tanks in order, then Unassigned, with their tracks, step rows and place. */
export function layoutRows(tanks: Tank[], parts: Part[], cips: SchedStep[], expanded: Set<string>, stepRowH = STEP_ROW_H): Row[] {
  const keys: (Tank | null)[] = [...tanks, null]
  let top = 0
  return keys.map((tank) => {
    const mine = parts.filter((p) => p.tankId === (tank?.id ?? null))
    const myCips = tank ? cips.filter((c) => c.tank_id === tank.id) : []
    const items: (Part | SchedStep)[] = [...mine, ...myCips]
    const spans = items.map((x) =>
      'key' in x ? { x, start: x.start, end: x.reach, fill: x.fill?.id, exit: x.exit?.id } : { x, start: x.due_on, end: x.due_on },
    )
    const { tracks, count } = assignTracks(spans)
    const track = new Map<Part | SchedStep, number>(spans.map((s) => [s.x, tracks.get(s)!]))
    const open = expanded.has(rowKey(tank))
    const stepRows = open
      ? [...mine].sort((a, b) => a.start.localeCompare(b.start)).flatMap((part) => part.steps.map((step) => ({ part, step })))
      : []
    const height = count * TRACK_H + stepRows.length * stepRowH
    const row = { tank, parts: mine, cips: myCips, track, tracks: count, stepRows, top, height }
    top += height
    return row
  })
}

export const rowKey = (tank: Tank | null) => (tank ? String(tank.id) : 'unassigned')

/**
 * D56 §3.3 (D46 §3.6, the mockup's "Label these rows by batch"): the batches
 * an expanded tank shows in `from`…`to`, by when they start; the picker only
 * shows with two or more.
 */
export function labelChoices(row: Pick<Row, 'parts'>, from: string, to: string): SchedBatch[] {
  const seen = new Map<number, SchedBatch>()
  for (const p of [...row.parts].sort((a, b) => a.first.localeCompare(b.first)))
    if (p.first <= to && p.reach >= from && !seen.has(p.batch.id)) seen.set(p.batch.id, p.batch)
  return [...seen.values()]
}

/**
 * The batch whose steps are named alone (the rest keep "step · batch"): the
 * one picked, while it's still shown; else the one in the tank today, the
 * next one, or the first (the mockup's order). Null with fewer than two.
 */
export function labelBatch(row: Pick<Row, 'parts'>, from: string, to: string, today: string, picked: number | undefined): number | null {
  const choices = labelChoices(row, from, to)
  if (choices.length < 2) return null
  if (picked != null && choices.some((b) => b.id === picked)) return picked
  const parts = row.parts.filter((p) => choices.includes(p.batch))
  return (
    parts.find((p) => p.start <= today && p.end >= today)?.batch.id ??
    parts.filter((p) => p.end >= today).sort((a, b) => a.start.localeCompare(b.start))[0]?.batch.id ??
    choices[0].id
  )
}

/**
 * Collapse all | ● | Expand all (D48 §3.6, P119): where the switch sits for
 * the open rows. All open → expand, none → collapse, anything else is the
 * person's own mix.
 */
export type ExpandMode = 'collapse' | 'mine' | 'expand'

export function expandMode(keys: string[], expanded: Set<string>): ExpandMode {
  const open = keys.filter((k) => expanded.has(k)).length
  if (keys.length && open === keys.length) return 'expand'
  return open ? 'mine' : 'collapse'
}

// ── Live feedback while dragging (lead decisions 4, addition) ──

export interface DragHint {
  text: string
  /** The drop would be refused or flagged with the prompt's default answer (red). */
  warn: boolean
  /** A second line, neutral: what happens only with the other answer ("If you move only this step: …"). */
  note?: string
}

export interface DragHintInput {
  kind: 'bar' | 'dot' | 'cip'
  /** Whole days sideways. */
  days: number
  /** Over the day columns (else the drop is cancelled). */
  over: boolean
  /** A bar or a dot: its part. */
  part?: Part
  /** A dot or a CIP block: the step. */
  step?: SchedStep
  /** D56 DEV gap 2: a dot dragged with others selected: every selected step's id (the dot's too). */
  selection?: number[]
  /** A bar dropped on another row: that row's tank (null = Unassigned). Undefined: same row. */
  toRow?: Tank | null
  tanks: Tank[]
  /** Every part on the chart, for overlaps. */
  parts: Part[]
}

/**
 * D48 DEV QA fix cycle 4 (Matt): while a batch is split, the parent's tanks
 * and the first tank of the part that stays don't change ("Undo the split
 * first to change it"; the API answers `split`).
 */
export function splitLocked(batches: SchedBatch[], batch: SchedBatch, k: number): boolean {
  if (batch.split_parent_id != null) return batch.split_stays && k === 0
  return batches.some((b) => b.split_parent_id === batch.id)
}

export const SPLIT_LOCKED = 'Undo the split first to change it'

/**
 * D48 DEV QA fix cycle 4 (X2): the API's rule over a split batch's whole
 * tree, for putting vessel `k` of `batch` (the parent or a part) in
 * `tankId`: locked (`splitLocked`); no two vessels in a row in one tank
 * along any path; the parts that leave start neither in the tank the beer
 * is in at the Split nor in another part's. The refusal ("Part 2: The beer
 * is already in FV9.", "Part 2 can't go into FV1: part 1 stays there."), or
 * null: fine, or `batch` isn't split.
 */
export function treeRefusal(batches: SchedBatch[], batch: SchedBatch, k: number, tankId: number | null, tanks: Tank[]): string | null {
  const root = batch.split_parent_id != null ? batches.find((b) => b.id === batch.split_parent_id) : batch
  const parts = root ? batches.filter((b) => b.split_parent_id === root.id).sort((x, y) => (x.part_number ?? 0) - (y.part_number ?? 0)) : []
  if (!root || !parts.length) return null
  if (splitLocked(batches, batch, k)) return `${SPLIT_LOCKED}.`
  const last = Math.max(...root.vessels.map((v) => v.vessel_index))
  const stayer = parts.find((p) => p.split_stays)
  const tree = [root, ...parts]
  const tanksOf = new Map(tree.map((b) => [b.id, new Map(b.vessels.map((v) => [v.vessel_index, v.tank_id]))]))
  tanksOf.get(batch.id)?.set(k, tankId)
  const name = (id: number) => tanks.find((t) => t.id === id)?.name ?? 'that tank'
  const n = (b: SchedBatch) => b.part_number ?? 0

  for (const b of tree) {
    const m = tanksOf.get(b.id)!
    const j = [...m.keys()].sort((x, y) => x - y).find((i) => m.get(i) != null && m.get(i) === m.get(i - 1))
    if (j === undefined) continue
    const t = m.get(j)!
    const label = b.id === root.id ? '' : `Part ${n(b)}: `
    if (b.id === batch.id && j === k) return `${label}The beer is already in ${name(t)}.`
    const fill = b.steps.filter((s) => s.behavior === 'transfer' && s.vessel_index === j).sort((x, y) => x.due_on.localeCompare(y.due_on))[0]
    return `${label}The beer goes into ${name(t)} next${fill ? `, on ${dayLabel(fill.due_on)}` : ''}.`
  }

  const here = tanksOf.get(root.id)!.get(last) ?? null
  const first = (p: SchedBatch) => tanksOf.get(p.id)!.get(0) ?? null
  const leaving = parts.filter((p) => !p.split_stays)
  for (const p of leaving) {
    const t = first(p)
    if (t == null || t !== here) continue
    if (stayer && batch.id === p.id) return `Part ${n(p)} can't go into ${name(t)}: part ${n(stayer)} stays there.`
    return `Part ${n(p)}: The beer is already in ${name(t)}.`
  }
  for (const [i, p] of leaving.entries())
    for (const q of leaving.slice(i + 1)) {
      const t = first(p)
      if (t == null || t !== first(q)) continue
      const [a, b] = batch.id === p.id ? [p, q] : [q, p]
      return `Part ${n(a)} can't go into ${name(t)}: part ${n(b)} goes there.`
    }
  return null
}

// ── D56: before brew day ──

/** D56 decision 13: a step that may go before brew day: a plain step or a custom one (not a phase marker). */
export const preBrewKind = (s: SchedStep) => plainLike(s.behavior) || (s.step_type_id == null && !s.marker)

/** The unfinished steps reachable from `ids` along `links`, not through a finished step (the API's following steps). */
export function followingIds(steps: SchedStep[], links: SchedLink[], ids: number[]): Set<number> {
  const byId = new Map(steps.map((s) => [s.id, s]))
  const seen = new Set<number>()
  const todo = [...ids]
  while (todo.length) {
    const id = todo.pop()!
    for (const l of links)
      if (l.from_step_id === id && !seen.has(l.to_step_id) && byId.get(l.to_step_id) && !byId.get(l.to_step_id)!.done_on) {
        seen.add(l.to_step_id)
        todo.push(l.to_step_id)
      }
  }
  for (const id of ids) seen.delete(id)
  return seen
}

/**
 * D56 decision 21 (DEV gaps 3, 9): brew day (`brew`, of `steps`' batch) moved
 * to `brewOn` can't be before a finished pre-brew step's done day; the same
 * day is fine. The API's message, or null.
 */
export function finishedPreBrewRefusal(steps: SchedStep[], brew: SchedStep, brewOn: string): string | null {
  const finished = steps.find((s) => s.pre_brew && s.batch_id === brew.batch_id && s.done_on && brewOn < s.done_on)
  return finished ? `${finished.name} was done ${dayLabel(finished.done_on!)}; brew day can't be before it.` : null
}

/**
 * Done before brew day by plan: a pre-brew step (decision 22), or a retest
 * along a chain that starts at one (decision 26, lead). Decision 23 leaves
 * these out, as the API does.
 */
export function beforeBrewKind(steps: SchedStep[], s: SchedStep): boolean {
  for (let cur: SchedStep | undefined = s; cur; cur = cur.retest_of_id == null ? undefined : steps.find((x) => x.id === cur!.retest_of_id)) {
    if (cur.pre_brew) return true
  }
  return false
}

/**
 * D56 DEV gap 19, as the API decides it: a bar drag of `batch` by `days`
 * once it (a part: its parent) is brewed. A part's step can't land before
 * the parent's Split; a step that isn't plain or custom can't newly land
 * before the first Brew day ("2 of 2": its own message). The API's message, or null.
 */
export function shiftRefusal(batches: SchedBatch[], batch: SchedBatch, days: number): string | null {
  const root = batch.split_parent_id == null ? batch : batches.find((b) => b.id === batch.split_parent_id)
  if (!root || root.status === 'planned' || !days) return null
  const brew = firstBrew(root.steps)
  const split = batch.split_parent_id == null ? undefined : root.steps.find((s) => s.behavior === 'split')
  // What the drag moves (decisions 27, 28).
  const stays = (s: SchedStep) =>
    batch.status === 'planned' ? s.pre_brew && !!s.done_on : (s.behavior === 'brew' && !!s.done_on) || beforeBrewKind(batch.steps, s)
  for (const s of batch.steps) {
    // D66 Stop 0 (5910): a finished step's planned day moves along but never refuses the drag.
    if (stays(s) || s.id === brew?.id || s.done_on) continue
    const to = addDaysKey(s.due_on, days)
    if (split && to < split.due_on && s.due_on >= split.due_on) return "A step can't come before the split."
    if (brew && to < brew.due_on && s.due_on >= brew.due_on && !preBrewKind(s))
      return s.behavior === 'brew' ? "Brew day 2 of 2 can't be before 1 of 2." : `A ${s.marker ? 'phase marker' : (s.type_name ?? s.name)} can't be before brew day.`
  }
  return null
}

/**
 * D56 decision 23: brew day moved to `brewOn` can't be on or after the done
 * day of a finished step that isn't pre-brew (`steps`: the whole split
 * tree). The API's message (the earliest such step), or null.
 */
export function finishedAfterRefusal(steps: SchedStep[], brewOn: string): string | null {
  const finished = steps
    .filter((s) => !beforeBrewKind(steps, s) && s.done_on && s.behavior !== 'brew' && brewOn >= s.done_on)
    .sort((a, b) => a.done_on!.localeCompare(b.done_on!) || a.id - b.id)[0]
  return finished ? `${finished.name} was done ${dayLabel(finished.done_on!)}; brew day can't be after it.` : null
}

/**
 * D56 §3.1 and decision 13, as the API decides them: moving the steps `ids`
 * of a split tree (or one batch) by `days` under `answer`. A pre-brew step
 * can't land on brew day or later; a step that isn't plain or custom can't
 * land before it. The first Brew day takes its pre-brew steps along
 * (decision 22: those planned before it, `pre_brew`, not by date). The
 * API's message, or null.
 */
export function moveRefusal(tree: SchedBatch[], ids: number[], days: number, answer: Answer): string | null {
  const root = tree.find((b) => b.split_parent_id == null) ?? tree[0]
  const brew = root && firstBrew(root.steps)
  if (!brew || !days) return null
  const steps = tree.flatMap((b) => b.steps)
  const links = tree.flatMap((b) => b.links)
  const moving = new Set(ids)
  if (answer === 'move_all') for (const id of followingIds(steps, links, ids)) moving.add(id)
  const preBrew = root.steps.filter((s) => s.pre_brew && !s.done_on)
  if (moving.has(brew.id)) for (const s of preBrew) moving.add(s.id)
  const due = (s: SchedStep) => (moving.has(s.id) ? addDaysKey(s.due_on, days) : s.due_on)
  const brewOn = due(brew)
  const finished = moving.has(brew.id) ? (finishedPreBrewRefusal(root.steps, brew, brewOn) ?? finishedAfterRefusal(steps, brewOn)) : null
  if (finished) return finished
  if (preBrew.some((s) => due(s) >= brewOn)) return 'A pre-brew step stays before brew day.'
  const wrong = steps.find(
    (s) =>
      !s.done_on &&
      s.behavior !== 'brew' &&
      !preBrewKind(s) &&
      (moving.has(s.id) || moving.has(brew.id)) &&
      s.due_on >= brew.due_on &&
      due(s) < brewOn,
  )
  return wrong ? `A ${wrong.marker ? 'phase marker' : (wrong.type_name ?? wrong.name)} can't be before brew day.` : null
}

const signedDays = (n: number) => `${n > 0 ? '+' : '−'}${Math.abs(n)} day${Math.abs(n) === 1 ? '' : 's'}`

/**
 * The tooltip that follows the pointer while dragging: where the drop goes
 * ("Fri Oct 23 · +2 days", "→ FV6", "→ Unassigned") and, in red, why it
 * would be refused or flagged, from what the page already has. A hint only:
 * the server's preview stays the source of truth. Null: nothing to say yet.
 */
export function dragHint(a: DragHintInput): DragHint | null {
  if (!a.over) return { text: 'Release over the chart to move', warn: true }
  const tankById = (id: number | null) => (id == null ? null : (a.tanks.find((t) => t.id === id) ?? null))
  const reasons: string[] = []
  const outIn = (tank: Tank | null, from: string, to: string) => {
    const o = tank?.outages?.find((o) => o.starts_on <= to && (!o.ends_on || o.ends_on >= from))
    if (o) reasons.push(`${tank!.name} is out of service ${shortPeriod(o)}`)
  }
  const overlapIn = (tank: Tank | null, part: Part, from: string, to: string) => {
    if (!tank) return
    const other = a.parts.find((p) => p.tankId === tank.id && p.batch.id !== part.batch.id && p.start < to && from < p.end)
    if (other) reasons.push(`overlaps ${other.batch.label} in ${tank.name}`)
  }
  let text: string

  if (a.kind === 'bar' && a.part) {
    const part = a.part
    if (a.toRow !== undefined && a.toRow?.id !== (part.tankId ?? undefined)) {
      text = `→ ${a.toRow?.name ?? 'Unassigned'}`
      // Not the tank the beer comes from or goes into next: the API refuses it (D48 DEV QA N1).
      const to = a.toRow
      const tankOf = (k: number) => part.batch.vessels.find((v) => v.vessel_index === k)?.tank_id ?? null
      const nextFill = part.batch.steps
        .filter((s) => s.behavior === 'transfer' && s.vessel_index === part.vessel + 1)
        .sort((x, y) => x.due_on.localeCompare(y.due_on))[0]
      // A split batch: locked, or the rule over its whole tree (fix cycle 4, X2).
      const batches = [...new Map(a.parts.map((p) => [p.batch.id, p.batch])).values()]
      const tree = treeRefusal(batches, part.batch, part.vessel, to?.id ?? null, a.tanks)
      if (tree) reasons.push(tree.replace(/\.$/, ''))
      else if (to && part.vessel > 0 && tankOf(part.vessel - 1) === to.id) reasons.push(`the beer is already in ${to.name}`)
      else if (to && nextFill && tankOf(part.vessel + 1) === to.id) reasons.push(`the beer goes into ${to.name} next, on ${dayLabel(nextFill.due_on)}`)
      outIn(a.toRow, part.start, part.end)
      overlapIn(a.toRow, part, part.start, part.end)
    } else {
      if (!a.days) return null
      // D56 decision 28: a done brew day stays, so the bar's start does.
      const brewed = part.fill?.behavior === 'brew' && part.fill.done_on ? part.fill.done_on : null
      const [from, to] = [brewed ? part.start : addDaysKey(part.start, a.days), addDaysKey(part.end, a.days)]
      text = brewed ? `${signedDays(a.days)} · brew day stays on ${dayLabel(brewed)}` : `${dayLabel(from)} · ${signedDays(a.days)}`
      outIn(tankById(part.tankId), from, to)
      overlapIn(tankById(part.tankId), part, from, to)
      // D56 decision 21: the bar takes an unfinished brew day along.
      const brew = firstBrew(part.batch.steps)
      const finished = brew && !brew.done_on && finishedPreBrewRefusal(part.batch.steps, brew, addDaysKey(brew.due_on, a.days))
      if (finished) reasons.push(finished.replace(/\.$/, ''))
      const batches = [...new Map(a.parts.map((p) => [p.batch.id, p.batch])).values()]
      const order = shiftRefusal(batches, part.batch, a.days)
      if (order) reasons.push(order.replace(/\.$/, ''))
    }
  } else if (a.step) {
    if (!a.days) return null
    const step = a.step
    const day = addDaysKey(step.due_on, a.days)
    text = `${dayLabel(day)} · ${signedDays(a.days)}`
    const part = a.part
    const batch = part?.batch
    const byId = new Map((batch?.steps ?? []).map((s) => [s.id, s]))
    // The move prompt's default, as the API works it out: "move only" when
    // every link out of the step says so, or nothing unfinished follows it.
    const out = (batch?.links ?? []).filter((l) => l.from_step_id === step.id)
    const following = out.some((l) => !byId.get(l.to_step_id)?.done_on)
    const moveAll = following && !out.every((l) => l.default_answer === 'move_only')
    if (a.kind === 'dot' && part && (step.id === part.fill?.id || step.id === part.exit?.id)) {
      // Its fill or its exit changes the stay: check it as the default
      // answer leaves it (lead decisions 6). Moving the fill with everything
      // after it shifts the whole stay; alone, it only moves the start.
      const [from, to] =
        step.id === part.fill?.id ? (moveAll ? [day, addDaysKey(part.end, a.days)] : [day, part.end]) : [part.start, day]
      outIn(tankById(part.tankId), from, to)
      overlapIn(tankById(part.tankId), part, from, to)
    } else outIn(tankById(a.kind === 'cip' ? step.tank_id : (part?.tankId ?? null)), day, day)
    const onlyIf: string[] = []
    for (const l of batch?.links ?? []) {
      const before = l.to_step_id === step.id ? byId.get(l.from_step_id) : undefined
      if (before && day < before.due_on) reasons.push(`before ${before.name}, the step it follows`)
      const after = l.from_step_id === step.id ? byId.get(l.to_step_id) : undefined
      // Past a step that follows it: a problem only if that step stays put.
      if (after && !after.done_on && day > after.due_on) (moveAll ? onlyIf : reasons).push(`after ${after.name}, which follows it`)
    }
    // D56: before brew day, as the API refuses it under each answer.
    let alsoNote: string | undefined
    if (a.kind === 'dot' && batch) {
      const all = [...new Map(a.parts.map((p) => [p.batch.id, p.batch])).values()]
      // The dot alone, or (DEV gap 2) every selected step, each checked in its batch's split tree.
      const ids = a.selection?.length ? a.selection : [step.id]
      const treeOf = (b: SchedBatch) => (splitTree(all, b.id).length ? splitTree(all, b.id) : [b])
      const rootOf = (tree: SchedBatch[]) => (tree.find((t) => t.split_parent_id == null) ?? tree[0]).id
      const trees = new Map<number, SchedBatch[]>()
      for (const b of [batch, ...all.filter((x) => x.steps.some((s) => ids.includes(s.id)))]) trees.set(rootOf(treeOf(b)), treeOf(b))
      const refusal = (answer: Answer) => {
        for (const tree of trees.values()) {
          const mine = tree.flatMap((b) => b.steps.filter((s) => ids.includes(s.id)).map((s) => s.id))
          const r = mine.length ? moveRefusal(tree, mine, a.days, answer) : null
          if (r) return r
        }
        return null
      }
      const byDefault = refusal(moveAll ? 'move_all' : 'move_only')
      const other = following ? refusal(moveAll ? 'move_only' : 'move_all') : byDefault
      const plain = (m: string) => m.replace(/\.$/, '')
      if (byDefault && other) reasons.push(plain(byDefault))
      else if (byDefault) reasons.push(`${plain(byDefault)} (${moveAll ? 'Move only' : 'Move all'} works)`)
      else if (other && moveAll) onlyIf.push(plain(other))
      else if (other) alsoNote = `If you move the following steps too: ${plain(other)}`
    }
    const note = onlyIf.length ? `If you move only this step: ${onlyIf.join(' · ')}` : alsoNote
    return { text: [text, ...reasons].join(' · '), warn: reasons.length > 0, ...(note ? { note } : {}) }
  } else return null

  return reasons.length ? { text: [text, ...reasons].join(' · '), warn: true } : { text, warn: false }
}

// ── Remembered per person, in this browser (plan decision 6) ──
// The expanded tanks, "Label by" and Your selection moved to the account (D56 decisions 18, 19, below).

export interface GanttPrefs {
  range: Range | null
  zoom: Zoom
  collapsed: boolean
}

const prefKey = (userId: number | string, name: string) => `rockcut.production.${userId}.${name}`

function read(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    // Private windows and full storage: it just isn't remembered.
  }
}

function remove(key: string) {
  try {
    localStorage.removeItem(key)
  } catch {
    // Nothing to clear.
  }
}

const isKey = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)

/** The saved view, or the defaults (6 weeks; the left column names-only on a phone). */
export function readPrefs(userId: number | string, phone: boolean): GanttPrefs {
  let range: Range | null = null
  try {
    const r = JSON.parse(read(prefKey(userId, 'range')) ?? 'null')
    if (r && isKey(r.from) && isKey(r.to)) range = clampRange(r)
  } catch {
    range = null
  }
  const zoom = Number(read(prefKey(userId, 'zoom')))
  const collapsed = read(prefKey(userId, 'collapsed'))
  return {
    range,
    zoom: (ZOOMS as readonly number[]).includes(zoom) ? (zoom as Zoom) : 6,
    collapsed: collapsed === null ? phone : collapsed === 'true',
  }
}

export function writePref<K extends keyof GanttPrefs>(userId: number | string, name: K, value: GanttPrefs[K]) {
  write(prefKey(userId, name), typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ? String(value) : JSON.stringify(value))
}

// ── D56 decisions 18, 19: the expanded tanks, "Label by" and Your selection, on the account ──

/** The board-settings key the Gantt's view is saved under (`PUT /api/me/board_settings/production`). */
export const GANTT_BOARD = 'production'

/**
 * The Gantt's view as the API stores it (only what was changed): row keys,
 * row key → batch id, and the last mix of open tanks (the Tanks setting's
 * "Your selection", D48 §3.6).
 */
export interface GanttSettings {
  expanded: string[]
  label_by: Record<string, number>
  mix: string[]
}

/** The view to draw: the stored settings over the defaults (nothing expanded, no mix). */
export interface GanttView {
  expanded: string[]
  labelBy: Record<string, number>
  mix: string[]
}

// As the API takes them: a tank id or "unassigned", at most 200.
const ROW_KEY = /^(\d{1,18}|unassigned)$/
const MAX_ROWS = 200

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/** The Gantt settings in `raw` that are valid, as the API takes them; anything else is dropped. */
export function cleanGanttSettings(raw: unknown): Partial<GanttSettings> {
  const r = isRecord(raw) ? raw : {}
  const out: Partial<GanttSettings> = {}
  const rows = (v: unknown[]) => v.filter((k): k is string => typeof k === 'string' && ROW_KEY.test(k)).slice(0, MAX_ROWS)
  if (Array.isArray(r.expanded)) out.expanded = rows(r.expanded)
  if (Array.isArray(r.mix)) out.mix = rows(r.mix)
  if (isRecord(r.label_by))
    out.label_by = Object.fromEntries(
      Object.entries(r.label_by)
        .filter(([k, v]) => ROW_KEY.test(k) && Number.isInteger(v) && (v as number) > 0)
        .slice(0, MAX_ROWS),
    ) as Record<string, number>
  return out
}

/** The view: the server's settings over this browser's old ones (`local`, until carried over). */
export function ganttView(stored: unknown, local: Partial<GanttSettings> | null = null): GanttView {
  const s = { ...local, ...cleanGanttSettings(stored) }
  return { expanded: s.expanded ?? [], labelBy: s.label_by ?? {}, mix: s.mix ?? [] }
}

/**
 * The carry-over: this browser's expanded tanks, "Label by" and Your
 * selection from before D56 decisions 18 and 19
 * (`rockcut.production.<user>.expanded` / `.labelBy` / `.mix`), as the API
 * takes them, or null when it has none.
 */
export function readLocalGanttView(userId: number | string): Partial<GanttSettings> | null {
  const expanded = read(prefKey(userId, 'expanded'))
  const labelBy = read(prefKey(userId, 'labelBy'))
  const mix = read(prefKey(userId, 'mix'))
  if (expanded === null && labelBy === null && mix === null) return null
  const parse = (v: string | null) => {
    try {
      return v === null ? undefined : JSON.parse(v)
    } catch {
      return undefined
    }
  }
  const raw = { expanded: parse(expanded), label_by: parse(labelBy), mix: parse(mix) }
  const out = cleanGanttSettings(raw)
  // A stored value that didn't read still counts as there (it carries over as empty).
  if (expanded !== null && !out.expanded) out.expanded = []
  if (labelBy !== null && !out.label_by) out.label_by = {}
  if (mix !== null && !out.mix) out.mix = []
  return out
}

/** This browser's old settings that the server's entry (`stored`) lacks; null when it has none at all. */
export function missingLocalGanttView(userId: number | string, stored: unknown): Partial<GanttSettings> | null {
  const local = readLocalGanttView(userId)
  if (!local) return null
  const have = cleanGanttSettings(stored)
  return Object.fromEntries(Object.entries(local).filter(([key]) => !(key in have))) as Partial<GanttSettings>
}

/** Stop using this browser's old values once the server has them. */
export function clearLocalGanttView(userId: number | string) {
  remove(prefKey(userId, 'expanded'))
  remove(prefKey(userId, 'labelBy'))
  remove(prefKey(userId, 'mix'))
}

/**
 * As D58's carry-over (`carryOver` in tasks.ts), once per person: save this
 * browser's old values the server lacks, never one it has, then clear them;
 * a failed save keeps them for next time. With nothing missing they're
 * cleared without a save.
 */
export async function ganttCarryOver(
  userId: number | string,
  stored: unknown,
  save: (settings: Partial<GanttSettings>) => Promise<unknown>,
): Promise<'server' | 'none' | 'saved' | 'failed'> {
  const missing = missingLocalGanttView(userId, stored)
  if (!missing) return 'none'
  if (Object.keys(missing).length === 0) {
    clearLocalGanttView(userId)
    return 'server'
  }
  try {
    await save(missing)
  } catch {
    return 'failed'
  }
  clearLocalGanttView(userId)
  return 'saved'
}
