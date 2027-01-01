import { clockTime } from '../../../lib/timers'
import { localDayKey } from '../../../lib/datetime'
import { num, type TurnLine } from '../../../lib/brewDay'

// D73 Stop 2 (spec §4.4): the rules for Added at that need no screen: a day
// with no time, what a check sends, and the Check off dialog's words. Pure.

export const DAY_NEEDS_TIME = 'Enter the time, or press the day again to clear it.'

/** Stop 7b (gap 4, Matt): Correct on a line with a saved Added at, its box emptied. */
export const CANT_CLEAR = "Added at can't be cleared. Enter a time, or un-check the line and check it again."

const blank = (text: string) => text.trim() === ''

/** The day picked after `day` is pressed: pressed again with no time typed, it's cleared. With a time, it stays. */
export const pressDay = (picked: string | null, day: string, text: string): string | null => (picked === day && blank(text) ? null : day)

/** A day the person pressed with no time beside it: Check waits, or the day would be lost. The day shown by default doesn't count. */
export const dayNeedsTime = (picked: string | null, text: string): boolean => picked != null && blank(text)

/** What a check sends for Added at: the time typed and the day shown beside it; nothing when it's left blank. */
export function addedBody(text: string, day: string | null): Record<string, unknown> {
  if (blank(text)) return {}
  return { added_at: text.trim(), ...(day ? { added_day: day } : {}) }
}

type Asked = Pick<TurnLine, 'group' | 'use' | 'minutes'>

/** On a turn entered later, a boil or flame out line asks when it went in as it's checked. Not First Wort, and no other line. */
export const asksWhenAdded = (line: Asked): boolean => (line.group === 'boil' && line.use !== 'first_wort') || line.group === 'flame_out'

/** The Check off dialog's starting time and day, from the line's planned time (ISO). */
export function plannedStart(planned: string | null | undefined): { text: string; day: string | null } {
  return planned ? { text: clockTime(Date.parse(planned)), day: localDayKey(planned) } : { text: '', day: null }
}

/** The line under the dialog's title: where the time comes from, or that there isn't one. */
export function checkOffHelp(line: Asked, planned: boolean, boilHasTime: boolean): string {
  const flameOut = line.group === 'flame_out'
  if (planned) return `Filled in with its planned time: ${flameOut ? 'at flame out' : `${num(line.minutes)} min left in the boil`}.`
  const why = boilHasTime ? 'It has no planned time.' : 'Boil has no time yet.'
  return `${why} Enter when it went in, or leave it empty${flameOut || line.minutes == null ? '' : " to use the recipe's minutes"}.`
}
