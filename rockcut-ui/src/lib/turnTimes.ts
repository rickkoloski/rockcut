// D73 (spec §4.1–4.3, L1): the day a turn's typed time falls on, for the day
// picker. The API decides (`Production.TurnTimes`); this mirrors its guess so
// the picker shows the day as the person types, and the screen sends the day
// it shows. Both run `rockcut_api/test/fixtures/turn_times.json`. Pure: `now`
// is a parameter.

import { localDayKey, localInputToUtc } from './datetime'

/** A time this far ahead of now is still allowed (the API's 2 minutes). */
const GRACE_MS = 120_000

/** Every time key, in the sheet's order (`TurnTimes.order/0`). */
export const TIME_ORDER: string[] = ['mash_in', ...Array.from({ length: 20 }, (_, i) => `rest_${i + 1}`), 'vorlauf', 'lauter_start', 'lauter_end', 'boil', 'flame_out', 'hop_stand', 'whirlpool', 'whirl_rest', 'knockout_start', 'knockout_end', 'pitch']

export interface TurnClock {
  /** The turn's two days, "YYYY-MM-DD": its brew date and the day after. Empty before it has one. */
  days: string[]
  /** When Start was pressed (ms), or null. */
  startedAt: number | null
  /** Each time row's instant (ms), by key. */
  times: Record<string, number>
  /** The screen's running clock (ms). */
  now: number
}

/** "Fri 1/8". */
export function dayLabel(day: string): string {
  const d = new Date(`${day}T12:00:00Z`)
  return `${new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short' }).format(d)} ${d.getUTCMonth() + 1}/${d.getUTCDate()}`
}

/** A finished turn entered later: "Brewed Tue 12/29 · entered Thu 12/31" (the Colorado day Start was pressed). */
export const brewedLaterText = (brewDate: string, startedAt: string) => `Brewed ${dayLabel(brewDate)} · entered ${dayLabel(localDayKey(startedAt))}`

/** "23:50" on the brew date, "Fri 1/8 00:50" on another day; "" with no time. */
export function turnTimeText(time: string | null | undefined, date: string | null | undefined, brewDate: string | null | undefined): string {
  if (!time) return ''
  return date && brewDate && date !== brewDate ? `${dayLabel(date)} ${time}` : time
}

/** "7:05" → "07:05"; null when it isn't a time. */
export function clockValue(text: string): string | null {
  const m = /^\s*(\d{1,2}):(\d{2})\s*$/.exec(text)
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return null
  return `${m[1].padStart(2, '0')}:${m[2]}`
}

/**
 * The instant of a Colorado wall-clock time on `day` (ms). As the API: a time
 * that happens twice (November) is the first; one that doesn't happen (March)
 * is the moment the clocks jump.
 */
export function instantOf(day: string, clock: string): number {
  const ms = Date.parse(localInputToUtc(`${day}T${clock}`))
  // Twice: an hour earlier reads the same on the wall.
  const HOUR = 3_600_000
  const wall = (t: number) => new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Denver', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(t))
  if (wall(ms - HOUR) === clock) return ms - HOUR
  // Not at all: the next whole hour is when the clocks jumped.
  if (wall(ms) !== clock) return Date.parse(localInputToUtc(`${day}T${String(Number(clock.slice(0, 2)) + 1).padStart(2, '0')}:00`))
  return ms
}

/** The latest earlier step with a time (ms), or null. */
export function previousTime(key: string, times: Record<string, number>): number | null {
  for (let i = TIME_ORDER.indexOf(key) - 1; i >= 0; i--) if (times[TIME_ORDER[i]] != null) return times[TIME_ORDER[i]]
  return null
}

/** What Added at is measured from: the start of the line's stage, else the step before it. */
export const anchorTime = (stage: string, times: Record<string, number>): number | null => times[stage] ?? previousTime(stage, times)

/** The time row that starts a line's stage (`TurnTimes.stage/2`). First Wort hops go in as the lauter starts. */
export function lineStage(line: { group: string; use: string | null }): string {
  if (line.group === 'mash') return 'mash_in'
  if (line.use === 'first_wort') return 'lauter_start'
  if (line.group === 'flame_out') return 'flame_out'
  if (line.use === 'hop_stand') return 'hop_stand'
  return line.group === 'whirlpool' ? 'whirlpool' : 'boil'
}

export function saltStage(part: string, timing: string | null | undefined): string {
  if (part === 'mash') return 'mash_in'
  return part === 'kettle' && timing === 'flame_out' ? 'flame_out' : 'lauter_start'
}

/** The day `text` falls on, closest to `anchor` and never in the future (spec §4.1); null when `text` isn't a time. */
export function guessDay(c: TurnClock, anchor: number | null, text: string): string | null {
  const clock = clockValue(text)
  if (!clock || c.days.length === 0) return null
  const brewed = c.days[0]
  const from = anchor ?? (c.startedAt != null && localDayKey(new Date(c.startedAt).toISOString()) === brewed ? c.startedAt : null)
  const open = c.days.filter((d) => instantOf(d, clock) <= c.now + GRACE_MS)
  if (open.length === 0) return brewed
  if (from == null) return open[0]
  // A tie keeps the first: the brew date.
  return open.reduce((best, d) => (Math.abs(instantOf(d, clock) - from) < Math.abs(instantOf(best, clock) - from) ? d : best))
}

/**
 * Stop 7b (gap 2): the day shown as a saved time is retyped. A saved day that
 * isn't the guess for its own time was picked by a person, so it stays (unless
 * the new time would be in the future there); else the new time is guessed.
 */
export function retypedDay(c: TurnClock, anchor: number | null, saved: { time: string | null; day: string | null }, text: string): string | null {
  const clock = clockValue(text)
  const was = saved.time && saved.day && c.days.includes(saved.day) ? guessDay(c, anchor, saved.time) : null
  const keep = clock != null && was != null && was !== saved.day && instantOf(saved.day!, clock) <= c.now + GRACE_MS
  return keep ? saved.day : guessDay(c, anchor, text)
}

export const todayOf = (c: TurnClock): string => localDayKey(new Date(c.now).toISOString())

/** Spec §4.2: the picker shows once today is later than the brew date. */
export const pickerOn = (c: TurnClock): boolean => c.days.length === 2 && todayOf(c) > c.days[0]

/** Now is offered when today is one of the turn's two days. */
export const nowOn = (c: TurnClock): boolean => c.days.length === 0 || c.days.includes(todayOf(c))

/** The day an empty time shows: today when it's the turn's, else the step before's day, else the brew date. */
export function emptyDay(c: TurnClock, anchor: number | null): string | null {
  const today = todayOf(c)
  if (c.days.includes(today)) return today
  const before = anchor == null ? null : localDayKey(new Date(anchor).toISOString())
  return before && c.days.includes(before) ? before : (c.days[0] ?? null)
}

interface ScreenTimes {
  turn: { status: string; days?: string[]; started_at: string | null }
  readings: Record<string, { at: string | null }>
}

/** The turn screen's clock at `now`. A turn that hasn't started has no days yet. */
export function turnClock(screen: ScreenTimes, now: number): TurnClock {
  const times: Record<string, number> = {}
  for (const [k, r] of Object.entries(screen.readings ?? {})) if (r.at) times[k] = Date.parse(r.at)
  return {
    days: screen.turn.status === 'not_started' ? [] : (screen.turn.days ?? []),
    startedAt: screen.turn.started_at ? Date.parse(screen.turn.started_at) : null,
    times,
    now,
  }
}
