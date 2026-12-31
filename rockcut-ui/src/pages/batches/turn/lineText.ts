import { dayLabel, turnTimeText } from '../../../lib/turnTimes'
import { firstName } from '../../../lib/tasks'
import { lineUseText, num, type TurnCheck, type TurnLine, type TurnScreen } from '../../../lib/brewDay'

// D72 Stop 2 (spec §4.4, §5.2): the words on a turn's line row. Pure.

export type HopNumbers = NonNullable<TurnScreen['hops']>[string]

/**
 * The row's "when": a boil addition's minutes ("60 min"), else its use
 * (Grist, First Wort, Flame out, Whirlpool, Pitch). Stop 3 shows a
 * countdown in its place for a timed line.
 */
export function lineWhen(line: Pick<TurnLine, 'group' | 'section' | 'use' | 'minutes'>): string {
  if (line.group === 'pitch' || line.section === 'yeast') return 'Pitch'
  if (line.section === 'grist') return 'Grist'
  if ((line.use === 'boil' || line.use === 'kettle') && line.minutes != null) return `${num(line.minutes)} min`
  return lineUseText(line.use) || '—'
}

const BOIL_USES = new Set(['boil', 'kettle', 'first_wort'])

type Added = Pick<TurnCheck, 'added_time' | 'added_date' | 'time'>

/**
 * When a check's line went in: "09:50", with its day when that isn't the turn's brew date (D73). "" when nobody said
 * (a turn entered later, spec §4.4): the time it was checked isn't when it went in.
 */
export const addedText = (c: Added, brewDate?: string | null) => turnTimeText(c.added_time === undefined ? c.time : c.added_time, c.added_date, brewDate)

/**
 * The line's detail. A checked boil hop with its times (spec §5.2): "Added
 * 09:50 · 58 min to flame out · 17.8 IBU (plan 18.2)"; First Wort: "Added
 * 07:40 · 60 min boil · 9.1 IBU (plan 9.1)". Otherwise the use, the
 * minutes and the plan ("Boil · 10 min · planned 2 lb"). D69 Stop 0: a
 * checked boil or First Wort hop whose times aren't known yet: "Boil · 60
 * min · 21 IBU (plan 16.8)", on the recipe's minutes.
 */
export function hopDetail(line: TurnLine, hop?: HopNumbers | null, brewDate?: string | null): string {
  const c = line.check
  if (hop && c && hop.minutes_actual != null) {
    const ibu = `${num(hop.ibu, 1)} IBU (plan ${num(hop.planned_ibu, 1)})`
    const mins = line.use === 'first_wort' ? `${num(hop.minutes_actual, 1)} min boil` : `${num(hop.minutes_actual, 1)} min to flame out`
    const added = addedText(c, brewDate)
    return [added && `Added ${added}`, mins, ibu].filter(Boolean).join(' · ')
  }
  // D69 Stop 0 (D72 option B): a checked boil hop shows its plan before the
  // boil's times are known, on the scheduled minutes: "Boil · 60 min · 21 IBU (plan 16.8)".
  if (hop && c && line.section === 'hop_brew_day' && BOIL_USES.has(line.use ?? '')) {
    const when = [lineUseText(line.use), line.minutes != null ? `${num(line.minutes)} min` : null]
    return [...when, `${num(hop.ibu, 1)} IBU (plan ${num(hop.planned_ibu, 1)})`].filter(Boolean).join(' · ')
  }
  const parts = [line.use && line.group !== 'mash' ? lineUseText(line.use) : null, line.minutes != null ? `${num(line.minutes)} min` : null, line.planned != null ? `planned ${num(line.planned)} ${line.unit ?? ''}`.trim() : null]
  if (hop && c && line.section === 'hop_brew_day') parts.push(`${num(hop.ibu, 1)} IBU`)
  return parts.filter(Boolean).join(' · ')
}

/**
 * "✓ Added 09:50 · Ana · on Brewhouse"; the day after the brew date: "✓ Added Fri 1/8 00:20 · Ana". With no time
 * (spec §4.4), the brew date: "✓ Tue 12/29 · Jake".
 */
export function checkedText(c: Added & Pick<TurnCheck, 'by' | 'device'>, brewDate?: string | null): string {
  const added = addedText(c, brewDate)
  const when = added ? `Added ${added}` : brewDate ? dayLabel(brewDate) : 'Checked'
  return [`✓ ${when}`, c.by?.name ? firstName(c.by.name) : null, c.device ? `on ${c.device}` : null].filter(Boolean).join(' · ')
}
