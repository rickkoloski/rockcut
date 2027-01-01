// D73 Stop 4 (spec §5.1–5.3, L6–L8): the words of the ABV box and its two
// dialogs. The numbers, the flag, and the accepted sentence come from the
// API (`Fermentation.Abv`); nothing here decides whether a listed ABV is
// flagged. Only the dialog's warning, about a number not saved yet, is
// worked out here, on whole tenths as the API does.

import type { FermAbv, FermAbvSaved, FermLogEntry, FermScreen } from '../../../lib/fermentation'
import { fixedHalfUp, type GravityUnit } from '../../../lib/gravity'
import { md, platoShown } from './fermReadings'

/** "5.0%": the box's and the dialogs' way, as the API's sentences. */
export const pct = (n: number) => `${fixedHalfUp(n, 1)}%`
const tenths = (n: number) => Math.round(n * 10)
/** A difference with no sign: "0.3". */
const apart = (a: number, b: number) => fixedHalfUp(Math.abs(tenths(a) - tenths(b)) / 10, 1)

/** "Target 5.0%", or null with no brand target. */
export const targetText = (abv: Pick<FermAbv, 'target'>) => (abv.target == null ? null : `Target ${pct(abv.target)}`)

/** "Jake Brewer, 1/12". */
export const whoWhen = (s: FermAbvSaved) => [s.by?.name ?? s.device, md(s.date)].filter(Boolean).join(', ')

/** Stop 7b (gap 5): a note longer than this is shortened in the box. */
const NOTE_SHOWN = 120

/** The note as the box first shows it, or null when all of it fits. */
export function shortNote(note: string): string | null {
  const chars = [...note]
  return chars.length > NOTE_SHOWN ? `${chars.slice(0, NOTE_SHOWN).join('').trimEnd()}…` : null
}

/** The recorded ABV's note with who and when: "“Blended.” Jake Brewer, 1/12". */
export const savedText = (s: FermAbvSaved) => [s.note ? `“${s.note}”` : null, whoWhen(s)].filter(Boolean).join(' ')

/** The eOG in force when the FG was set, which its ABV was worked out on (the API's `Og.eog_at/2`). */
export function eogAtFg(screen: Pick<FermScreen, 'fg' | 'og_ledger' | 'eog'>): number | null {
  const at = Date.parse(screen.fg?.set_at ?? '')
  const timeline = screen.og_ledger?.timeline
  if (!Number.isFinite(at) || !timeline) return screen.eog ?? null
  return timeline.filter((e) => Date.parse(e.at) <= at).at(-1)?.eog ?? null
}

/** Under the actual: what a calculated one came from, or the calculated one a recorded one replaces. */
export function actualUnder(screen: Pick<FermScreen, 'abv' | 'fg' | 'og_ledger' | 'eog'>, unit: GravityUnit): string | null {
  const a = screen.abv?.actual
  if (a?.source === 'recorded') return a.calculated == null ? 'Nothing calculated' : `Calculated: ${pct(a.calculated)}`
  // A typed ABV from before D69 has no FG behind it.
  if (a?.source !== 'calculated' || !screen.fg) return null
  const eog = eogAtFg(screen)
  return [eog != null ? `eOG ${platoShown(eog, unit)}` : null, `FG ${platoShown(screen.fg.plato, unit)}`].filter(Boolean).join(', ')
}

/** Where the listed number came from; null with no number. */
export function listedFrom(abv: Pick<FermAbv, 'actual' | 'listed' | 'target'>): string | null {
  const { value, source, saved } = abv.listed
  if (value == null) return null
  if (source === 'brewer') return `Overridden by ${(saved && whoWhen(saved)) || 'a brewer'}`
  if (source === 'packaged') return 'Saved at packaging'
  if (abv.target != null && tenths(value) === tenths(abv.target)) return 'The brand target'
  const actual = abv.actual.value
  if (actual == null || tenths(actual) === tenths(value)) return 'Suggested: the same as the actual'
  return `Suggested: ${apart(value, actual)} ${value < actual ? 'below' : 'above'} the actual`
}

/** Packaged: completed by its Package step. A split's parent is `completed` too, once its Split step is checked off, but its parts are what gets packaged. */
export const isPackaged = (batch: Pick<FermScreen['batch'], 'status' | 'parts'>) => batch.status === 'completed' && batch.parts.length === 0

/** "Packaged 1/12. Listed stays 5.0% unless a brewer changes it."; null until packaged. */
export function packagedText(screen: Pick<FermScreen, 'batch' | 'steps' | 'abv'>): string | null {
  if (!isPackaged(screen.batch)) return null
  const on = (screen.steps ?? [])
    .filter((s) => s.behavior === 'package' && s.done_on)
    .map((s) => s.done_on!)
    .sort()
    .at(-1)
  const value = screen.abv?.listed.value
  return [`Packaged${on ? ` ${md(on)}` : ''}.`, value != null ? `Listed stays ${pct(value)} unless a brewer changes it.` : null].filter(Boolean).join(' ')
}

/** Both histories, newest first. */
export const abvHistory = (abv: FermAbv): FermLogEntry[] => [...abv.actual.history, ...abv.listed.history].sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || b.id - a.id)

// ── The dialogs ───────────────────────────────────────────────────────────

export type ParsedAbv = { value: number } | { error: string }

/** What an ABV field holds, or why it can't be saved: the API's limits and words. "." is the only decimal point. */
export function parseAbv(text: string, name: 'actual ABV' | 'listed ABV'): ParsedAbv {
  const t = text.trim()
  if (t === '') return { error: `Enter the ${name}.` }
  if (!/^-?(\d{1,12}(\.\d{0,12})?|\.\d{1,12})$/.test(t)) return { error: `Enter the ${name} as a number.` }
  const n = Number(t)
  if (n < 0 || n > 100) return { error: `The ${name} must be between 0 and 100 %.` }
  if (/\.\d\d*[1-9]/.test(t)) return { error: `Enter the ${name} with one decimal at most, like 4.2.` }
  return { value: tenths(n) / 10 }
}

/** Why a note can't be saved, or null. */
export const noteError = (note: string) => ([...note.trim()].length > 2000 ? 'Keep the note to 2,000 characters.' : null)

/** Record actual ABV's two lines. */
export function calculatedLines(abv: Pick<FermAbv, 'actual'>, hasFg: boolean): [string, string] {
  const c = abv.actual.calculated
  return c == null ? ['Nothing is calculated yet.', 'Your number shows everywhere.'] : [`${hasFg ? 'Calculated from eOG and FG' : 'Calculated'}: ${pct(c)}.`, 'Your number replaces it everywhere.']
}

/** "Actual 5.5%. Brand target 5.0%. Suggested 5.2%." */
export function listedLine(abv: Pick<FermAbv, 'actual' | 'listed' | 'target'>): string {
  return [
    abv.actual.value != null ? `Actual ${pct(abv.actual.value)}.` : "The actual ABV isn't known yet. You can still save a number.",
    abv.target != null ? `Brand target ${pct(abv.target)}.` : null,
    abv.listed.suggested != null ? `Suggested ${pct(abv.listed.suggested)}.` : null,
  ]
    .filter(Boolean)
    .join(' ')
}

/** The warning as the person types; exactly the tolerance is within it. */
export function offWarning(value: number, abv: Pick<FermAbv, 'actual' | 'tolerance'>): string | null {
  const actual = abv.actual.value
  if (actual == null || Math.abs(tenths(value) - tenths(actual)) <= tenths(abv.tolerance)) return null
  return `${pct(value)} is ${apart(value, actual)} from the actual, more than the ${fixedHalfUp(abv.tolerance, 1)} allowed. You can still save it.`
}

/** "Use the suggested 5.2%" when it would change something; null when it wouldn't. An open batch's own number can always go. */
export function backText(abv: Pick<FermAbv, 'listed'>, packaged: boolean): string | null {
  const { value, source, suggested } = abv.listed
  if (suggested == null) return !packaged && source === 'brewer' ? 'Clear the listed ABV' : null
  const same = packaged ? source === 'packaged' && value != null && tenths(value) === tenths(suggested) : source !== 'brewer'
  return same ? null : `Use the suggested ${pct(suggested)}`
}

/** Beside a field after someone else saved first: what is saved now; null when it's what the dialog opened with. */
export function nowRecorded(opened: FermAbv, base: FermAbv): string | null {
  const say = (a: FermAbv) => (a.actual.recorded && a.actual.value != null ? `Now: ${[pct(a.actual.value), whoWhen(a.actual.recorded)].filter(Boolean).join(', ')}` : 'Now: not recorded')
  return say(base) === say(opened) ? null : say(base)
}

export function nowListed(opened: FermAbv, base: FermAbv): string | null {
  const say = (a: FermAbv) => (a.listed.value == null ? 'Now: not set' : `Now: ${pct(a.listed.value)}. ${listedFrom(a)}`)
  return say(base) === say(opened) ? null : say(base)
}
