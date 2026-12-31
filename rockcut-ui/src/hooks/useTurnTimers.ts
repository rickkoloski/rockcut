import { useEffect, useMemo, useState } from 'react'
import { computeTimers, type StepKind, type TimerLine, type Timers } from '../lib/timers'
import { usePageVisible } from './useLiveRefresh'

// D72 Stop 3 (spec §6.1, §6.2, §12): the timers on a screen, a building
// block D69 reuses: `timers.ts` on the screen's readings, minutes and lines,
// with a 1 s tick while `running` and the page is visible. Nothing ticks on a
// hidden page or a turn not in progress; the clock catches up when it shows.

export interface TurnTimerSource {
  /** Each time reading's instant (ISO), by key. */
  times: Record<string, string | null | undefined>
  minutes: Partial<Record<StepKind, number | null>>
  lines: TimerLine[]
}

export const TICK_MS = 1_000

/** `Date.now()`, every second while `running` and the page is visible. */
export function useNow(running: boolean): number {
  const visible = usePageVisible()
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!running || !visible) return
    const t = setInterval(() => setNow(Date.now()), TICK_MS)
    return () => clearInterval(t)
  }, [running, visible])
  return now
}

/** `ticking`: `now` moves without the timers too (D73: a finished turn under Edit, whose times need the clock). */
export default function useTurnTimers(source: TurnTimerSource | null, running: boolean, ticking = running): Timers & { now: number } {
  const now = useNow(ticking)
  const timers = useMemo(() => (source && running ? computeTimers({ ...source, now }) : { step: null, next: null, events: [] }), [source, running, now])
  return { ...timers, now }
}
