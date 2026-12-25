import type { TurnScreen } from '../../../lib/brewDay'
import { clockTime, countdown, dueAt, type TimerLine, type TimerNext, type TimerStep } from '../../../lib/timers'
import type { TurnTimerSource } from '../../../hooks/useTurnTimers'

// D72 Stop 3 (spec §6.1, §6.2, §4.2): the turn screen's side of the timers.
// Pure: the screen's readings, clock and lines → `timers.ts`'s input, and the
// words in the two timer boxes and the lines' "when" countdowns.

export function timerSource(screen: TurnScreen): TurnTimerSource {
  const times: Record<string, string | null> = {}
  for (const [k, r] of Object.entries(screen.readings ?? {})) times[k] = r.at
  const lines: TimerLine[] = screen.lines.map((l) => ({
    id: l.id,
    group: l.group,
    use: l.use,
    minutes: l.minutes,
    name: l.name,
    planned: l.planned,
    unit: l.unit,
    skipped: l.skipped,
    checked: !!l.check,
  }))
  return { times, minutes: screen.clock?.minutes ?? {}, lines }
}

const fmtMin = (m: number) => (Number.isInteger(m) ? String(m) : String(Number(m.toFixed(1))))

export interface BoxText {
  label: string
  /** Desktop: "10:48 · 42:10 left"; tablet and phone: "42:10 left". */
  value: string | null
  /** Tablet and phone, under the value: "ends 10:48" / "at 10:33". */
  sub: string | null
  over: boolean
}

/** The step box (spec §6.1; L6). `wide`: the tablet's and phone's form (countdown big, the time under it). */
export function stepBox(step: TimerStep | null, now: number, wide: boolean): BoxText {
  if (!step) return { label: 'No step running', value: null, sub: null, over: false }
  const label = `${step.label.toUpperCase()}${step.minutes != null ? ` · ${fmtMin(step.minutes)} MIN` : ''}`
  if (step.endsAt == null) {
    const since = `since ${clockTime(step.startedAt)}`
    return { label, value: wide ? null : since, sub: wide ? since : null, over: false }
  }
  const left = step.over ? `${countdown(now - step.endsAt)} over` : `${countdown(step.endsAt - now)} left`
  const end = clockTime(step.endsAt)
  return wide ? { label, value: left, sub: `ends ${end}`, over: step.over } : { label, value: `${end} · ${left}`, sub: null, over: step.over }
}

/** The NEXT box (spec §6.2): "NEXT · ADD DEXTROSE DRY 20 LB"; nothing due: "NEXT · —". */
export function nextBox(next: TimerNext | null, now: number, wide: boolean): BoxText {
  if (!next) return { label: 'NEXT · —', value: null, sub: null, over: false }
  const label = `NEXT · ${next.label.toUpperCase()}`
  const inText = `in ${countdown(next.at - now)}`
  const at = clockTime(next.at)
  return wide ? { label, value: inText, sub: `at ${at}`, over: false } : { label, value: `${at} · ${inText}`, sub: null, over: false }
}

/** Each unchecked timed line's countdown ("in 27:10"), by line id; a line already due shows its time ("due 10:33"). */
export function lineCountdowns(source: TurnTimerSource, now: number): Record<string, string> {
  const out: Record<string, string> = {}
  for (const l of source.lines) {
    if (l.id == null) continue
    const at = dueAt(l, source)
    if (at == null) continue
    out[String(l.id)] = at >= now ? `in ${countdown(at - now)}` : `due ${clockTime(at)}`
  }
  return out
}
