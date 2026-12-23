// D72 Stop 3 (spec §6.1, §6.2; L6): the turn screen's two timers and the
// alarm's events, from the turn's time readings, the steps' planned minutes
// (the turn's recipe, else the Brewery settings' defaults: the API's
// `clock.minutes`), the boil clock, the lines' due times and now. Pure: the
// clock is a parameter, so a fake clock tests it (timers.test.ts). D69's
// fermentation screens reuse it with their own steps.

/** A timed step of the brew day, in order. */
export type StepKind = 'mash' | 'vorlauf' | 'lauter' | 'boil' | 'whirlpool' | 'whirl_rest'

interface StepDef {
  kind: StepKind
  label: string
  /** The reading whose time starts it. */
  start: string
  /** A reading that records its end (Lauter's end, the boil's flame out). */
  end?: string
}

/** The timed steps and the readings that start and end them (`Recipes.BrewLog`'s time keys). */
export const STEPS: StepDef[] = [
  { kind: 'mash', label: 'Mash rest', start: 'mash_in' },
  { kind: 'vorlauf', label: 'Vorlauf', start: 'vorlauf' },
  { kind: 'lauter', label: 'Lauter', start: 'lauter_start', end: 'lauter_end' },
  { kind: 'boil', label: 'Boil', start: 'boil', end: 'flame_out' },
  { kind: 'whirlpool', label: 'Whirlpool', start: 'whirlpool' },
  { kind: 'whirl_rest', label: 'Whirl rest', start: 'whirl_rest' },
]

/** What the next step after the last one is started by (knockout ends the whirl rest). */
const AFTER_LAST = 'knockout_start'

export interface TimerLine {
  id: number | null
  /** The screen's line group: boil additions are `boil`, flame out lines `flame_out`. */
  group: string
  use: string | null
  minutes: string | number | null
  name: string
  planned: string | null
  unit: string | null
  skipped?: boolean
  checked: boolean
}

export interface TimerInput {
  /** Each time reading's instant (ISO), by key; a missing or null one isn't recorded. */
  times: Record<string, string | null | undefined>
  /** Each step's planned minutes (`clock.minutes`); null: none known. */
  minutes: Partial<Record<StepKind, number | null>>
  lines: TimerLine[]
  now: number
}

export interface TimerStep {
  kind: StepKind
  label: string
  minutes: number | null
  /** ms since the epoch; null when the step has no planned minutes. */
  endsAt: number | null
  startedAt: number
  over: boolean
}

export interface TimerNext {
  label: string
  at: number
}

export interface TimerEvent {
  /** Stable: `step:boil:end`, `line:<id>:due-60s` (the alarm's once-per-event ledger). */
  id: string
  kind: 'step_end' | 'addition'
  at: number
  /** The banner's words, without the time ("Boil done", "Add Dextrose Dry 20 lb"). */
  text: string
  /** The time the banner names (the step's end, the addition's due time). */
  time: number
}

export interface Timers {
  step: TimerStep | null
  next: TimerNext | null
  events: TimerEvent[]
}

const MIN = 60_000
const t = (iso: string | null | undefined): number | null => {
  if (!iso) return null
  const ms = Date.parse(iso)
  return Number.isFinite(ms) ? ms : null
}
const n = (v: string | number | null | undefined): number | null => {
  if (v == null || v === '') return null
  const x = Number(v)
  return Number.isFinite(x) ? x : null
}

/**
 * The boil's end (spec §6.2; `TurnCalc.boil_clock/2`'s rules, so the screen's
 * end and the IBU's agree): flame out once recorded, else the boil's start +
 * its minutes; null before the boil starts (or with no boil minutes).
 */
export function boilEnd(times: TimerInput['times'], boilMinutes: number | null | undefined): number | null {
  const flame = t(times.flame_out)
  if (flame != null) return flame
  const start = t(times.boil)
  return start != null && boilMinutes != null ? start + boilMinutes * MIN : null
}

/** A line's amount for the words: "20 lb". */
const amountText = (l: TimerLine) => {
  const a = n(l.planned)
  if (a == null) return ''
  const s = Number.isInteger(a) ? String(a) : String(Number(a.toFixed(3)))
  return ` ${s}${l.unit ? ` ${l.unit}` : ''}`
}

/** "Add Dextrose Dry 20 lb". */
export const additionText = (l: TimerLine) => `Add ${l.name}${amountText(l)}`

/**
 * An unchecked line's due time: a boil addition at the boil's start + its
 * minutes − the line's minutes; a flame out line at the boil's end. Null
 * when it has none (not timed, the boil hasn't started, or, for a boil
 * addition, flame out is recorded).
 */
export function dueAt(l: TimerLine, input: Pick<TimerInput, 'times' | 'minutes'>): number | null {
  if (l.checked || l.skipped) return null
  const start = t(input.times.boil)
  const boil = input.minutes.boil ?? null
  if (l.group === 'flame_out') return boilEnd(input.times, boil)
  if (l.group === 'boil' && (l.use === 'boil' || l.use === 'kettle')) {
    // D72 Stop 6a gap 3: once flame out is recorded the boil is over, so its
    // additions no longer count down (nor ring, nor stand as NEXT).
    if (t(input.times.flame_out) != null) return null
    const m = n(l.minutes)
    if (start == null || boil == null || m == null) return null
    return start + (boil - m) * MIN
  }
  return null
}

/** Whether a step is done: its end recorded, or the next step started. */
function ended(i: number, times: TimerInput['times']): boolean {
  const def = STEPS[i]
  if (def.end && t(times[def.end]) != null) return true
  for (let j = i + 1; j < STEPS.length; j++) if (t(times[STEPS[j].start]) != null) return true
  return t(times[AFTER_LAST]) != null
}

export function computeTimers(input: TimerInput): Timers {
  const { times, minutes, now } = input

  // The step: the latest started step, unless its end is recorded or the next step started.
  let step: TimerStep | null = null
  let stepIndex = -1
  for (let i = STEPS.length - 1; i >= 0; i--) {
    const started = t(times[STEPS[i].start])
    if (started == null) continue
    if (!ended(i, times)) {
      const def = STEPS[i]
      const m = minutes[def.kind] ?? null
      const endsAt = def.kind === 'boil' ? boilEnd(times, m) : m != null ? started + m * MIN : null
      step = { kind: def.kind, label: def.label, minutes: m, endsAt, startedAt: started, over: endsAt != null && now > endsAt }
      stepIndex = i
    }
    break
  }

  // Events: the step's end, and each timed addition's due time − 60 s.
  const events: TimerEvent[] = []
  if (step?.endsAt != null) events.push({ id: `step:${step.kind}:end`, kind: 'step_end', at: step.endsAt, text: `${step.label} done`, time: step.endsAt })

  const due: { line: TimerLine; at: number }[] = []
  for (const l of input.lines) {
    const at = dueAt(l, input)
    if (at == null) continue
    due.push({ line: l, at })
    if (l.id != null) events.push({ id: `line:${l.id}:due-60s`, kind: 'addition', at: at - MIN, text: additionText(l), time: at })
  }
  events.sort((a, b) => a.at - b.at || a.id.localeCompare(b.id))

  // NEXT: the earliest of the next unchecked addition (not yet due) and the next step's planned start.
  const candidates: TimerNext[] = due.filter((d) => d.at >= now).map((d) => ({ label: additionText(d.line), at: d.at }))
  if (step?.endsAt != null && stepIndex + 1 < STEPS.length && step.endsAt >= now) {
    candidates.push({ label: `Start ${STEPS[stepIndex + 1].label.toLowerCase()}`, at: step.endsAt })
  }
  // Earliest first; an addition before a step at the same time (stable order).
  const next = candidates.reduce<TimerNext | null>((best, c) => (best == null || c.at < best.at ? c : best), null)

  return { step, next, events }
}

/** "42:10" (or "1:02:10"): whole seconds, never negative. */
export function countdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const ss = String(s).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`
}

/** "10:48", Denver, 24-hour (the turn screen's times). */
export function clockTime(ms: number): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Denver', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(ms))
}
