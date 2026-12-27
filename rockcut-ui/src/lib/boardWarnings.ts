// D69 Stop 7 (spec §10): the words on the Brewery board's warning cards.
// Pure (Vitest: boardWarnings.test.ts).

import { daysBetween } from './gantt'
import { formatTaskDay } from './tasks'
import type { BoardWarning } from './types'

/** "#57", else the brand, else "A batch". */
const batchName = (w: BoardWarning) => w.number || w.brand || 'A batch'

/** The use day from the card's own day: "today", "tomorrow", "was Tue 12/22", "on Fri 12/25". */
function when(w: BoardWarning): { rel: 'today' | 'tomorrow' | 'past' | 'later'; day: string } {
  const d = daysBetween(w.day, w.use_day)
  const day = formatTaskDay(w.use_day)
  if (d === 0) return { rel: 'today', day }
  if (d === 1) return { rel: 'tomorrow', day }
  return { rel: d < 0 ? 'past' : 'later', day }
}

/**
 * The first line, after "⚠": "#57 dry hop today", "#58 brews tomorrow",
 * "#57 brew day was Tue 12/22", "#60 addition today".
 */
export function warningHeadline(w: BoardWarning): string {
  const { rel, day } = when(w)
  const name = batchName(w)
  if (w.use === 'brew_day') {
    if (rel === 'today' || rel === 'tomorrow') return `${name} brews ${rel}`
    return rel === 'past' ? `${name} brew day was ${day}` : `${name} brews ${day}`
  }
  const what = w.use === 'dry_hop' ? 'dry hop' : 'addition'
  if (rel === 'today' || rel === 'tomorrow') return `${name} ${what} ${rel}`
  return rel === 'past' ? `${name} ${what} was ${day}` : `${name} ${what} ${day}`
}

/** "Showing since Tue 12/22" when the card moved from the day before; else null. */
export function warningSince(w: BoardWarning): string | null {
  return w.since ? `Showing since ${formatTaskDay(w.since)}` : null
}

/** The hover note (a tap on a touch screen), line by line: the kind, the flag's sentence, since, what clears it. */
export function warningNote(w: BoardWarning): string[] {
  const lines = [w.kind === 'ingredient_short' ? 'Short' : 'Not ready to use', w.note]
  const since = warningSince(w)
  if (since) lines.push(`${since}.`)
  lines.push(
    w.kind === 'ingredient_short'
      ? 'Clears itself when stock covers it (order received, substitute used).'
      : 'Clears itself when the lot is moved.',
  )
  return lines
}

/** The cards on `day`, the planned batches' left out when the board hides them. */
export function warningsOn(warnings: BoardWarning[] | undefined, day: string, showPlanned: boolean): BoardWarning[] {
  return (warnings ?? []).filter((w) => w.day === day && (showPlanned || !w.planned))
}
