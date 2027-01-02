import { clockTime } from '../../../lib/timers'
import { turnTimeText } from '../../../lib/turnTimes'
import { endSentence } from '../../../lib/parseApiError'
import { num, type ItemLot, type ReadingRow } from '../../../lib/brewDay'
import type { ReadingAttrs } from './Readings'

// D73 Stop 7b (gap 7): a save refused because someone else changed the same
// reading or line. Its row says so, with what was typed here, so it can be
// entered again. Pure.

export const UNIT_WORDS: Record<string, string> = { f: '°F', bbl: 'bbl', ph: 'pH' }

const STALE = ['stale_reading', 'stale_check', 'stale_notes']
export const changedByOther = (e: { status?: number; code?: string }) => e.status === 409 && STALE.includes(e.code ?? '')

/** The check someone is correcting or un-checking is gone (the API's 404). */
export const UNCHECKED = 'Someone un-checked this line since you opened it. It shows what it is now.'

export const withTyped = (message: string, typed: string | null) => (typed ? `${endSentence(message)} ${typed}` : message)

/** "You entered Fri 1/8 00:05." */
export function typedReading(row: Pick<ReadingRow, 'kind' | 'unit'>, attrs: ReadingAttrs, brewDate: string | undefined): string {
  if (attrs == null) return 'You cleared it.'
  if ('at' in attrs) {
    if (attrs.at === 'now') return 'You pressed Now.'
    if (attrs.on_schedule) return `You pressed On schedule ${clockTime(Date.parse(attrs.at))}.`
    return `You entered ${turnTimeText(attrs.at, attrs.day, brewDate)}.`
  }
  const unit = row.kind === 'gravity' ? (attrs.unit === 'plato' ? '°P' : 'SG') : row.kind === 'ph' ? '' : (UNIT_WORDS[row.unit] ?? '')
  return `You entered ${[attrs.value, unit].filter(Boolean).join(' ')}.`
}

/** What someone wrote in the turn's notes, whole: the box shows someone else's now. */
export const typedNotes = (text: string) => (text.trim() ? `You wrote: ${text.trim()}` : 'You cleared them.')

/** "You entered 2 lb, lot H-12, added at 10:20." `body`: what the check or the correction sent. */
export function typedCheck(body: Record<string, unknown>, amount: string, lots: ItemLot[], brewDate: string | undefined): string {
  const name = (id: unknown) => lots.find((l) => l.id === id)?.lot_number ?? 'another lot'
  const split = (body.lots as { lot_id: number; amount: string }[] | undefined) ?? []
  const lot = body.lot_id != null ? name(body.lot_id) : split.length === 1 ? name(split[0].lot_id) : null
  return `You entered ${[
    amount,
    lot && `lot ${lot}`,
    split.length > 1 && `lots ${split.map((s) => `${name(s.lot_id)} ${num(s.amount)}`).join(' + ')}`,
    body.added_at && `added at ${turnTimeText(String(body.added_at), body.added_day as string | undefined, brewDate)}`,
  ]
    .filter(Boolean)
    .join(', ')}.`
}
