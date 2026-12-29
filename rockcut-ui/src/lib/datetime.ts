// Time helpers: shifts are stored as UTC ISO strings and displayed in the
// brewery's local time (America/Denver). <input type="datetime-local"> values
// are treated as Denver wall-clock time.

export const TZ = 'America/Denver'

/** Denver-local date key "YYYY-MM-DD" for grouping/sorting. */
export function localDayKey(iso: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(iso))
}

/** Heading like "Wednesday, Sep 24". */
export function formatDayHeading(iso: string): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: TZ,
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  }).format(new Date(iso))
}

/** The year to add to a label: "" when `dayKey` is in today's (Colorado) year, else ", 2027". */
export function yearSuffix(dayKey: string, todayKey = localDayKey(new Date().toISOString())): string {
  return dayKey.slice(0, 4) === todayKey.slice(0, 4) ? '' : `, ${dayKey.slice(0, 4)}`
}

/** Heading for a day key: "Wednesday, Sep 24"; another year's day gets it: "Tuesday, Jan 5, 2027". */
export function formatDayKeyHeading(dayKey: string, todayKey?: string): string {
  return `${formatDayHeading(`${dayKey}T12:00:00Z`)}${yearSuffix(dayKey, todayKey)}`
}

/** Time like "4:00 PM". */
export function formatTime(iso: string): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: TZ,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(new Date(iso))
}

/** "4:00 PM – 10:00 PM". */
export function formatTimeRange(startIso: string, endIso: string): string {
  return `${formatTime(startIso)} – ${formatTime(endIso)}`
}

/** Format a wall-clock time string "HH:MM" or "HH:MM:SS" as "9:00 AM" (no timezone shift). */
export function formatWallTime(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number)
  const d = new Date(Date.UTC(2000, 0, 1, Number.isNaN(h) ? 0 : h, Number.isNaN(m) ? 0 : m))
  return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', hour: 'numeric', minute: '2-digit', hour12: true }).format(d)
}

function partsMap(date: Date): Record<string, string> {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date)
  const map: Record<string, string> = {}
  for (const p of parts) map[p.type] = p.value
  return map
}

/** ms offset of America/Denver from UTC at the given instant (handles DST). */
function tzOffsetMs(date: Date): number {
  const m = partsMap(date)
  // '24' can appear for midnight in some engines; normalize to 0.
  const hour = m.hour === '24' ? 0 : Number(m.hour)
  const asUTC = Date.UTC(
    Number(m.year),
    Number(m.month) - 1,
    Number(m.day),
    hour,
    Number(m.minute),
    Number(m.second),
  )
  return asUTC - date.getTime()
}

/** UTC ISO → "YYYY-MM-DDTHH:mm" in Denver local time, for datetime-local inputs. */
export function utcToLocalInput(iso: string): string {
  const m = partsMap(new Date(iso))
  const hour = m.hour === '24' ? '00' : m.hour
  return `${m.year}-${m.month}-${m.day}T${hour}:${m.minute}`
}

// ── Week helpers (Monday-start, operating on Denver date keys) ──────

/** Add `n` days to a "YYYY-MM-DD" date key. */
export function addDaysKey(key: string, n: number): string {
  const d = new Date(`${key}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/** The Monday (as a Denver date key) of the week containing `dateKey` (default: today). */
export function mondayKeyOf(dateKey?: string): string {
  const key = dateKey ?? localDayKey(new Date().toISOString())
  const dow = new Date(`${key}T12:00:00Z`).getUTCDay() // 0=Sun..6=Sat
  const sinceMonday = (dow + 6) % 7
  return addDaysKey(key, -sinceMonday)
}

/**
 * D74 (Matt): the Monday of the week a `?week=YYYY-MM-DD` names (any day of it); this
 * week's when it's missing or isn't a real date.
 */
export function mondayOfWeekParam(value: string | null | undefined): string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return mondayKeyOf()
  const d = new Date(`${value}T12:00:00Z`)
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value) return mondayKeyOf()
  return mondayKeyOf(value)
}

/** Seven day keys Monday→Sunday starting at `mondayKey`. */
export function weekDayKeys(mondayKey: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDaysKey(mondayKey, i))
}

/** The weekday (0=Sun..6=Sat) of a "YYYY-MM-DD" Denver date key. */
export function weekdayOf(dayKey: string): number {
  return new Date(`${dayKey}T12:00:00Z`).getUTCDay()
}

/**
 * Default day for an "Add" dialog opened while viewing the week of `mondayKey`:
 * today if it falls in that week, otherwise the week's Monday (D32, backlog 3940).
 */
export function defaultDayKeyForWeek(mondayKey: string): string {
  const today = localDayKey(new Date().toISOString())
  return today >= mondayKey && today <= addDaysKey(mondayKey, 6) ? today : mondayKey
}

/** Column label like "Mon 22" for a date key. */
export function formatDayColumn(key: string): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    weekday: 'short',
    day: 'numeric',
  }).format(new Date(`${key}T12:00:00Z`))
}

/**
 * Range label like "Sep 22 – 28" for the week starting at `mondayKey`; with
 * the year when a day in it isn't this year's (D44 DEV fix cycle 2, N2):
 * "Jan 4 – 10, 2027", or across New Year "Dec 28, 2026 – Jan 3, 2027".
 */
export function formatWeekRange(mondayKey: string, todayKey?: string): string {
  const endKey = addDaysKey(mondayKey, 6)
  const start = new Date(`${mondayKey}T12:00:00Z`)
  const end = new Date(`${endKey}T12:00:00Z`)
  const mo = (d: Date) => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short' }).format(d)
  const day = (d: Date) => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', day: 'numeric' }).format(d)
  const startLabel = `${mo(start)} ${day(start)}`
  if (mondayKey.slice(0, 4) !== endKey.slice(0, 4)) {
    return `${startLabel}, ${mondayKey.slice(0, 4)} – ${mo(end)} ${day(end)}, ${endKey.slice(0, 4)}`
  }
  const endLabel = mo(start) === mo(end) ? day(end) : `${mo(end)} ${day(end)}`
  return `${startLabel} – ${endLabel}${yearSuffix(mondayKey, todayKey)}`
}

// ── Durations ───────────────────────────────────────────────────────

/** Hours between two UTC ISO timestamps (may be fractional). */
export function shiftHours(startIso: string, endIso: string): number {
  return (new Date(endIso).getTime() - new Date(startIso).getTime()) / 3_600_000
}

/** "8.5 hr" / "36 hr" (trims trailing zeros). */
export function formatHours(hours: number): string {
  const r = Math.round(hours * 100) / 100
  return `${r} hr`
}

/** Compact "8.5h" for tight spaces. */
export function formatHoursShort(hours: number): string {
  const r = Math.round(hours * 100) / 100
  return `${r}h`
}

/** "YYYY-MM-DDTHH:mm" (Denver wall time) → UTC ISO string. */
export function localInputToUtc(local: string): string {
  const [datePart, timePart] = local.split('T')
  const [y, mo, d] = datePart.split('-').map(Number)
  const [h, mi] = timePart.split(':').map(Number)
  // Treat the wall-clock components as if UTC, then correct by the tz offset.
  // The offset read at that provisional instant can be the wrong side of a
  // DST switch (on Nov 1, 06:00Z is still MDT), so read it again at the
  // corrected instant and use that one.
  const provisional = Date.UTC(y, mo - 1, d, h, mi)
  const guess = provisional - tzOffsetMs(new Date(provisional))
  const offset = tzOffsetMs(new Date(guess))
  return new Date(provisional - offset).toISOString()
}
