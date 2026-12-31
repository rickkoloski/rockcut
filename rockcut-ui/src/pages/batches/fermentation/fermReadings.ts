// D69 Stop 3 (spec §6; decisions 11–18, 41, L12, L20): the Readings stage's
// pure derivations. Gravity in the viewer's unit only (decision 17): a value
// typed in that unit shows as typed (D72 gap 12), any other is converted
// (°P to 1 decimal, SG to 3). ABV from `Recipes.Calc.abv/2`'s formula, ABV
// stated, never "≈" (decision 16); attenuation as a whole % (decision 13).

import { abvText, fixedHalfUp, plato as toPlato, sg as toSg, type GravityUnit } from '../../../lib/gravity'
import type { FermFg, FermReading, FermStep } from '../../../lib/fermentation'

/** A stored gravity (°P) with what was typed. */
export interface Gravity {
  plato: number | string | null
  typed_unit?: GravityUnit | null
  typed_text?: string | null
}

const num = (v: number | string | null | undefined) => (v == null || v === '' ? null : Number(v))

/** The number in the viewer's unit, as a field shows it ("3.05", "1.0121"), or "". */
export function gravityNumber(g: Gravity, unit: GravityUnit): string {
  const p = num(g.plato)
  if (p == null || !Number.isFinite(p)) return ''
  if (g.typed_unit === unit && g.typed_text) return g.typed_text
  return unit === 'sg' ? fixedHalfUp(toSg(p), 3) : fixedHalfUp(p, 1)
}

/** "3.05 °P" / "1.012 SG" in the viewer's unit, or "—". */
export function gravityShown(g: Gravity, unit: GravityUnit): string {
  const n = gravityNumber(g, unit)
  return n === '' ? '—' : unit === 'sg' ? `${n} SG` : `${n} °P`
}

/** A °P number in the viewer's unit ("2.4 °P", "1.009 SG"). */
export const platoShown = (p: number | string | null | undefined, unit: GravityUnit) => gravityShown({ plato: p ?? null }, unit)

export const readingGravity = (r: Pick<FermReading, 'gravity_plato' | 'typed_unit' | 'typed_text'>): Gravity => ({ plato: r.gravity_plato, typed_unit: r.typed_unit, typed_text: r.typed_text })

/** ABV (%) from eOG and FG in °P: the workbook's formula (`Recipes.Calc.abv/2`), 1 decimal. */
export function abv(eog: number | null | undefined, fg: number | null | undefined): number | null {
  // QA fix 1 (GAP 5): above the eOG there's no ABV (never a negative one), as the API.
  if (eog == null || fg == null || !(eog > 0) || fg > eog) return null
  const re = 0.1886 * eog + 0.8114 * fg
  const abw = (eog - re) / (2.0665 - 0.010665 * eog)
  return Math.round(((abw * toSg(fg)) / 0.794) * 10) / 10
}

/** % attenuation, 1 − gravity ÷ eOG (°P), whole. */
export function attenuation(eog: number | null | undefined, g: number | null | undefined): number | null {
  if (eog == null || g == null || !(eog > 0) || g > eog) return null
  return Math.round((1 - g / eog) * 100)
}

/** °P from a typed gravity in `unit`, or null. */
export function typedPlato(text: string, unit: GravityUnit): number | null {
  const t = text.trim()
  if (!/^-?\d*\.?\d+$/.test(t)) return null
  const n = Number(t)
  if (unit === 'sg') return n >= 0.95 && n <= 1.2 ? toPlato(n) : null
  return n >= -13.5 && n <= 43.9 ? n : null
}

/** Decision 18's live line: "ABV 7.1 % · attenuation 83 %", or "" until both are known. */
/** QA fix 1 (GAP 5): a gravity (°P) above the eOG in force: impossible, so the dialog asks before saving. */
export const aboveEog = (eog: number | null | undefined, gPlato: number | null) => eog != null && gPlato != null && gPlato > eog

export function liveLine(eog: number | null | undefined, gPlato: number | null): string {
  const a = abv(eog, gPlato)
  const t = attenuation(eog, gPlato)
  return a == null || t == null ? '' : `ABV ${abvText(a)} · attenuation ${t} %`
}

export { abvText }

/** "12/21" from an ISO date. */
export const md = (iso: string | null | undefined) => {
  if (!iso) return ''
  const [, m, d] = iso.split('-').map(Number)
  return `${m}/${d}`
}

const dayDiff = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000)

/** "today 08:12", "yesterday 08:12", "12/19 08:12". */
export function whenText(date: string, time: string, today: string): string {
  const d = dayDiff(date, today)
  return `${d === 0 ? 'today' : d === 1 ? 'yesterday' : md(date)} ${time}`
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`

/**
 * Spec §6.2's summary: "7 readings + 2 knockouts · latest 3.0 °P, 6.9 % ABV,
 * 81 % attenuation, 70°F, yesterday 08:12 · FG not set" (or "FG 2.5 °P").
 */
export function readingsSummary(readings: FermReading[], knockouts: number, fg: FermFg | null | undefined, unit: GravityUnit, today: string): string {
  const parts = [readings.length === 0 && knockouts === 0 ? 'No readings yet' : [plural(readings.length, 'reading'), knockouts ? plural(knockouts, 'knockout') : null].filter(Boolean).join(' + ')]
  const latest = readings.at(-1)
  if (latest) {
    const bits = [
      latest.gravity_plato != null ? gravityShown(readingGravity(latest), unit) : null,
      latest.abv != null ? `${abvText(latest.abv)} ABV` : null,
      latest.attenuation != null ? `${latest.attenuation} % attenuation` : null,
      latest.temp_f != null ? `${Number(latest.temp_f)}°F` : null,
      whenText(latest.date, latest.time, today),
    ].filter(Boolean)
    parts.push(`latest ${bits.join(', ')}`)
  }
  // QA fix 2 (GAP 18): only the FG box shows FG as typed.
  parts.push(fg ? `FG ${platoShown(fg.plato, unit)}` : 'FG not set')
  return parts.join(' · ')
}

/** The ABV a set FG gives: "6.9 % ABV"; "calculated 7.4 % ABV" when another one is recorded as the actual (D73). */
export const fgAbvText = (abv: number | string | null | undefined, recorded = false) => (abv == null ? null : `${recorded ? 'calculated ' : ''}${abvText(abv)} ABV`)

/** Decision 15's FG box line: "FG 2.5 °P · 6.9 % ABV · Ana 12/21", or "FG not set · expected 2.4 °P". */
export function fgBoxText(fg: FermFg | null | undefined, expected: number | null | undefined, unit: GravityUnit, recorded = false): string {
  if (fg) {
    const g = gravityShown({ plato: fg.plato, typed_unit: fg.typed_unit, typed_text: fg.typed_text }, unit)
    return [`FG ${g}`, fgAbvText(fg.abv, recorded), [fg.by?.name ?? fg.device, md(fg.date)].filter(Boolean).join(' ')].filter(Boolean).join(' · ')
  }
  return ['FG not set', expected != null ? `expected ${platoShown(expected, unit)}` : null].filter(Boolean).join(' · ')
}

/** Lead decisions 5_2 #2: "ABV now 6.8 % · Change… to update" when the FG's reading now shows another ABV (null: the same). */
export function abvNowText(fg: Pick<FermFg, 'abv' | 'abv_now'> | null | undefined, canChange = true): string | null {
  if (!fg || fg.abv_now == null) return null
  if (fg.abv != null && abvText(fg.abv) === abvText(fg.abv_now)) return null
  return `ABV now ${abvText(fg.abv_now)}${canChange ? ' · Change… to update' : ''}`
}

/** Set FG's note when the last two gravities differ: "The last two readings differ by 0.2 °P." (null: same or fewer than two). */
export function differText(readings: FermReading[], unit: GravityUnit): string | null {
  const g = readings.filter((r) => r.gravity_plato != null).slice(-2)
  if (g.length < 2) return null
  const a = Number(g[0].gravity_plato)
  const b = Number(g[1].gravity_plato)
  if (a === b) return null
  // DEV fix 3 (gap 7): never "0.000 SG" for a real difference: one more place, and the °P beside it.
  const sgd = Math.abs(toSg(a) - toSg(b))
  const pd = Math.abs(a - b)
  const platoText = pd < 0.05 ? pd.toFixed(2) : pd.toFixed(1)
  const diff = unit === 'sg' ? `${sgd < 0.0005 ? sgd.toFixed(4) : sgd.toFixed(3)} SG (${platoText} °P)` : `${platoText} °P`
  return `The last two readings differ by ${diff}. Use the latest, or type your own.`
}

/** A reading's step mark in the table and chart: "Gravity check", "FG check · Pass". */
export function stepMark(r: Pick<FermReading, 'step'>): string | null {
  if (!r.step) return null
  if (r.step.behavior === 'fg_check' && r.step.result) return `${r.step.name} · ${r.step.result === 'pass' ? 'Pass' : 'Fail'}`
  return r.step.name
}

// ── The table: readings and knockouts, newest first ────────────────────────

export interface Knockout {
  turn: number
  brew_date: string | null
  /** D69 Stop 5: the knockout's Colorado date and time (the OG ledger's); nil before it. */
  date?: string | null
  time?: string | null
  og: number | null
  og_measured: boolean
  volume: number | null
}

/** A knockout's date: the ledger's, else its brew date. */
export const knockoutDate = (k: Knockout) => k.date ?? k.brew_date

/** "12/16 10:40" (or "12/15" with no time). */
export const knockoutWhen = (k: Knockout) => `${md(knockoutDate(k))}${k.time ? ` ${k.time}` : ''}`

/** The knockout's day from the first brew day (0 on brew day, 1 for a turn brewed the next day); nil unknown. */
export const knockoutDay = (k: Knockout, brewedOn: string | null) => {
  const d = knockoutDate(k)
  return brewedOn && d ? dayDiff(brewedOn, d) : null
}

export type TableRow = { kind: 'reading'; reading: FermReading; sort: string } | { kind: 'knockout'; knockout: Knockout; sort: string }

/** Decision 19: each turn's knockout is its own row (not editable), with the readings, newest first. */
export function tableRows(readings: FermReading[], knockouts: Knockout[]): TableRow[] {
  const rows: TableRow[] = [
    ...readings.map((r) => ({ kind: 'reading' as const, reading: r, sort: `${r.date}T${r.time}:${String(r.id).padStart(9, '0')}` })),
    // D69 Stop 5: a knockout sorts by its time among the readings (a turn added later sits after the readings before it).
    ...knockouts.filter((k) => k.og != null).map((k) => ({ kind: 'knockout' as const, knockout: k, sort: `${knockoutDate(k) ?? '0000-00-00'}T${k.time ?? '00:00'}:${String(k.turn).padStart(9, '0')}` })),
  ]
  return rows.sort((a, b) => (a.sort < b.sort ? 1 : a.sort > b.sort ? -1 : 0))
}

// ── The chart (decisions 9c, 11, 17) ───────────────────────────────────────

export interface ChartPoint {
  /** D73 7248: the point's own key ("r12" a reading, "k1" turn 1's knockout). */
  key: string
  /** D73 7248: which is later where two points share a day and time (a reading's id; a knockout before any reading). */
  seq: number
  /** Days from the first brew day, with the time of day as a fraction. */
  x: number
  /** D73 7248: "HH:MM", or nil (an untimed knockout). */
  time: string | null
  /** D73 7248: the gravity as the table shows it ("3.05 °P"), or nil. */
  gravityText: string | null
  /** In the viewer's unit. */
  gravity: number | null
  temp: number | null
  abv: number | null
  label: string
  knockout: boolean
}

export interface ChartData {
  points: ChartPoint[]
  steps: { x: number; name: string }[]
  today: number | null
  xMax: number
  expectedFg: number | null
  /** The gravity panel's range in the viewer's unit (low, high). */
  gRange: [number, number]
  tRange: [number, number] | null
  eog: number | null
}

const timeFraction = (t: string) => {
  const [h, m] = t.split(':').map(Number)
  return ((h || 0) * 60 + (m || 0)) / 1440
}

/** In the viewer's unit, a °P number. */
export const inUnit = (p: number, unit: GravityUnit) => (unit === 'sg' ? toSg(p) : p)

/** The chart's data: points by day (knockouts at their brew day), the Gantt's steps marked, today, the ranges. */
export function chartData(args: {
  readings: FermReading[]
  knockouts: Knockout[]
  steps: (Pick<FermStep, 'day' | 'name'> & { starts_crash?: boolean })[]
  brewedOn: string | null
  today: string
  expectedFg: number | null | undefined
  eog: number | null | undefined
  unit: GravityUnit
}): ChartData {
  const { readings, knockouts, unit, brewedOn } = args
  const dayOf = (date: string | null, time = '00:00') => (brewedOn && date ? dayDiff(brewedOn, date) + timeFraction(time) : 0)
  const points: ChartPoint[] = [
    ...knockouts
      .filter((k) => k.og != null)
      .map((k) => ({
        key: `k${k.turn}`,
        seq: k.turn - 1e6,
        x: dayOf(knockoutDate(k), k.time ?? '00:00'),
        time: k.time ?? null,
        gravity: inUnit(k.og!, unit),
        gravityText: platoShown(k.og, unit),
        temp: null,
        abv: null,
        label: `Turn ${k.turn} knockout`,
        knockout: true,
      })),
    ...readings.map((r) => ({
      key: `r${r.id}`,
      seq: r.id,
      x: dayOf(r.date, r.time),
      time: r.time || null,
      gravityText: r.gravity_plato != null ? gravityShown(readingGravity(r), unit) : null,
      gravity: r.gravity_plato != null ? Number(gravityNumber(readingGravity(r), unit)) : null,
      temp: num(r.temp_f),
      abv: r.abv,
      label: stepMark(r) ?? 'Reading',
      knockout: false,
    })),
  ].sort((a, b) => a.x - b.x)
  const today = brewedOn ? dayDiff(brewedOn, args.today) : null
  // Through the crash (the mock's "days = 12, through the crash"): a day past
  // the step that starts Crash, or the last step; later readings and today widen it.
  const crash = args.steps.find((s) => s.starts_crash)?.day
  const horizon = crash != null ? crash + 1 : Math.max(0, ...args.steps.map((s) => s.day))
  const xMax = Math.max(1, ...points.map((p) => Math.ceil(p.x)), horizon, today ?? 0) + 0.5
  const steps = args.steps.filter((s) => s.day > 0 && s.day <= xMax).map((s) => ({ x: s.day, name: s.name }))
  const expectedFg = args.expectedFg != null ? inUnit(args.expectedFg, unit) : null
  const gs = [...points.map((p) => p.gravity).filter((g): g is number => g != null), ...(expectedFg != null ? [expectedFg] : [])]
  const gRange: [number, number] = unit === 'sg' ? niceRange(gs, 1.0, 1.06, 0.01) : niceRange(gs, 0, 16, 2)
  const ts = points.map((p) => p.temp).filter((t): t is number => t != null)
  const tRange: [number, number] | null = ts.length ? niceRange(ts, Math.min(...ts) - 5, Math.max(...ts) + 5, 5) : null
  return { points, steps, today, xMax, expectedFg, gRange, tRange, eog: args.eog ?? null }
}

// ── The chart's hover and tap (D73, task 7248) ─────────────────────────────

/** A drawn dot: its point's key, day and order, and its centre in screen pixels. */
export interface ChartDot {
  key: string
  x: number
  seq: number
  cx: number
  cy: number
}

/** How far from a dot (screen px) a pointer or finger still picks it. */
export const CHART_REACH = 28

/**
 * The point whose dot is nearest `at` (screen px, across and up), within
 * `reach`, or nil. A reading with a gravity and a temperature has two dots;
 * either picks it. Dots in the same place pick the later point every time
 * (the later day and time, then the later reading), so it never flickers.
 */
export function nearestDot<D extends ChartDot>(dots: D[], at: { x: number; y: number }, reach = CHART_REACH): D | null {
  let best: { dot: D; d: number } | null = null
  for (const dot of dots) {
    const d = Math.hypot(dot.cx - at.x, dot.cy - at.y)
    if (d > reach) continue
    const later = best != null && (dot.x > best.dot.x || (dot.x === best.dot.x && dot.seq > best.dot.seq))
    if (best == null || d < best.d - 0.01 || (Math.abs(d - best.d) <= 0.01 && later)) best = { dot, d }
  }
  return best?.dot ?? null
}

/** The tooltip's two lines: "Day 3 · 09:12 · Reading" and "6.0 °P · 66°F · 2.1 % ABV" (a missing value left out). */
export function chartTip(p: ChartPoint): { title: string; values: string } {
  const title = [`Day ${Math.floor(p.x)}`, p.time, p.label].filter(Boolean).join(' · ')
  const values = [p.gravityText, p.temp != null ? `${p.temp}°F` : null, p.abv != null ? `${abvText(p.abv)} ABV` : null].filter(Boolean).join(' · ')
  return { title, values }
}

/**
 * Where the tooltip goes (px in the chart's box): centred over the dot,
 * below it when the dot is in the top half, above it otherwise, and kept
 * inside the box (`gap` px from the dot).
 */
export function tipPlace(a: { dotX: number; dotY: number; w: number; h: number; boxW: number; boxH: number }, gap = 12): { left: number; top: number } {
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, Math.max(lo, hi)))
  const left = clamp(a.dotX - a.w / 2, 0, a.boxW - a.w)
  const below = a.dotY < a.boxH / 2
  const top = clamp(below ? a.dotY + gap : a.dotY - gap - a.h, 0, a.boxH - a.h)
  return { left, top }
}

/** [low, high] covering `values` (or the defaults), on `step`'s grid. */
export function niceRange(values: number[], lo: number, hi: number, step: number): [number, number] {
  const min = values.length ? Math.min(...values, lo) : lo
  const max = values.length ? Math.max(...values, hi) : hi
  const low = Math.floor(min / step + 1e-9) * step
  const high = Math.ceil(max / step - 1e-9) * step
  return [round(low), round(high === low ? low + step : high)]
}

const round = (n: number) => Math.round(n * 10000) / 10000

/** The gridlines of a range, `step` apart, on whole multiples of `step`. */
export function ticks([lo, hi]: [number, number], step: number): number[] {
  const out: number[] = []
  for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + 1e-9; v += step) out.push(round(v) || 0)
  return out
}

/** DEV fix 4 (gap 13): an axis label (10 px text, about 12 px tall) plus room: no two labels closer than this. */
export const TICK_GAP = 14

/**
 * DEV fix 4 (gap 13): the axis step, from the span and the axis height: the
 * smallest of `steps` (at least `min`) whose labels on `span` drawn over `px`
 * are `gap` px apart or more; else the largest.
 */
export function axisStep(span: number, px: number, steps: number[], min = 0, gap = TICK_GAP): number {
  const ok = steps.filter((s) => s >= min - 1e-9).sort((a, b) => a - b)
  if (ok.length === 0) return min
  if (!(span > 0) || !(px > 0)) return ok[0]
  return ok.find((s) => (px * s) / span >= gap - 0.01) ?? ok[ok.length - 1]
}

/** The gravity axis's steps (its old rule is the least: 0.005 / 0.01 SG, 2 / 4 °P). */
export function gravityStep(unit: GravityUnit, [g0, g1]: [number, number], px: number): number {
  const span = g1 - g0
  return unit === 'sg' ? axisStep(span, px, [0.005, 0.01, 0.02, 0.05, 0.1], span > 0.04 ? 0.01 : 0.005) : axisStep(span, px, [2, 4, 5, 10, 20], span > 12 ? 4 : 2)
}

/** The °F axis's steps (5° at least, as before). */
export function tempStep([t0, t1]: [number, number], px: number): number {
  return axisStep(t1 - t0, px, [5, 10, 15, 20, 25, 50], Math.max(5, Math.ceil((t1 - t0) / 15 / 5) * 5))
}

// ── The chart's step labels (lead decisions 3_2 #2) ────────────────────────

export interface StepLabel {
  /** The step's index in the list given. */
  index: number
  row: 0 | 1
  anchor: 'start' | 'end'
  /** Where the text starts (start) or ends (end). */
  x: number
}

/** A label's width at `fontSize`, estimated (no DOM): wide enough for the app's sans at 9–10 px. */
export const labelWidth = (name: string, fontSize = 9) => Math.ceil(name.length * fontSize * 0.58)

/**
 * Which step labels to draw, and where: each label sits right of its mark
 * (left of it near the right edge), in the first of two rows where it
 * collides with no label already placed (4 px apart); a label that fits in
 * neither row is skipped (its dashed mark stays). The same rule at every width.
 */
export function placeStepLabels(marks: { x: number; name: string }[], plot: { left: number; right: number }, fontSize = 9): StepLabel[] {
  const placed: { row: 0 | 1; l: number; r: number }[] = []
  const out: StepLabel[] = []
  marks
    .map((m, index) => ({ ...m, index }))
    .sort((a, b) => a.x - b.x)
    .forEach((m) => {
      const w = labelWidth(m.name, fontSize)
      const end = m.x + 3 + w > plot.right
      const l = end ? m.x - 3 - w : m.x + 3
      const r = end ? m.x - 3 : m.x + 3 + w
      if (l < plot.left - 2 && end) return
      for (const row of [0, 1] as const) {
        if (placed.some((p) => p.row === row && l < p.r + 4 && r > p.l - 4)) continue
        placed.push({ row, l, r })
        out.push({ index: m.index, row, anchor: end ? 'end' : 'start', x: end ? m.x - 3 : m.x + 3 })
        return
      }
    })
  return out
}
