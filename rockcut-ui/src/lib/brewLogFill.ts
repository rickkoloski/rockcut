// D66 Stop 5 (spec §10, task 6712): what a batch turn's Brew Log prints in
// its cells. The API words every value (`Production.TurnBrewLog`); these
// only choose between the plan and what was recorded, so the sheet stays
// "no math here". A turn not yet recorded prints the blank sheet.

import type { BrewLog, BrewLogRecorded } from './recipes'

/**
 * The Lb (or Amount) cell: the planned amount until the line is checked,
 * then what was used, with the plan beside it when they differ
 * ("2.5 (plan 2.0)"). Unchecked lines on a recorded sheet keep the plan.
 */
export function usedText(planned: string | null, recorded: BrewLogRecorded | null | undefined, key: 'lb' | 'amount' = 'lb'): string {
  const used = recorded?.[key] ?? null
  if (used == null || used === '') return planned ?? ''
  // D72 Stop 6c: the API's words are grouped ("1,250.0"); the commas aren't part of the number.
  const n = (t: string) => Number(t.replace(/,/g, ''))
  if (planned == null || planned === '' || n(planned) === n(used)) return used
  return `${used} (plan ${planned})`
}

/** The Lot cell: the lots drawn (a hop's with its alpha), "Source needed" for what had none. */
export function lotText(planned: string | null, recorded: BrewLogRecorded | null | undefined): string {
  if (!recorded) return planned ?? ''
  const parts = [recorded.lot || null, recorded.source_needed ? `Source needed ${recorded.source_needed} lb` : null].filter(Boolean)
  return parts.join(' · ')
}

/** A step row's value cells: one, or two for a split box (gravity / pH). Blank when nothing is recorded. */
export function stepValues(step: BrewLog['steps'][number]): [string, string] {
  const v = step.values ?? []
  return [v[0] ?? '', v[1] ?? '']
}

/** D72 Stop 6e gap 33: a salt's cell, the plan until that step's salt is checked, then what went in. */
export function saltText(planned: string | null, used: string | null | undefined): string {
  return usedText(planned, used == null ? null : { amount: used }, 'amount')
}

/** D72 Stop 6e §2: "9.9  •  9.9 on 10.8 brand target" (the label says °P); ", no brand target" without one. */
export function ogText(h: BrewLog['header']): string {
  if (h.og == null && h.eog == null) return ''
  const target = h.eog_target ? ` on ${h.eog_target} brand target` : ', no brand target'
  return `${h.og ?? ''}  •  ${h.eog ?? ''}${target}`
}

/** D72 Stop 6e §2: "3.1 on 5.0 brand target", "3.1, no brand target". */
export function srmText(h: BrewLog['header']): string {
  if (h.srm == null) return ''
  return h.srm_target ? `${h.srm} on ${h.srm_target} brand target` : `${h.srm}, no brand target`
}

/** The IBU row: the calc against the brand target, and once hops are checked the turn's actual. */
export function ibuText(h: BrewLog['header']): string {
  const calc = h.ibu == null ? '' : h.ibu_target ? `${h.ibu} calc on ${h.ibu_target} brand target` : `${h.ibu} calc, no brand target`
  if (!h.ibu_actual) return calc
  return calc ? `${h.ibu_actual} actual · ${calc}` : `${h.ibu_actual} actual`
}

/** The hops' total actual IBU (the header's), for the Totals row's Act; null before any hop is checked. */
export function hopTotal(log: BrewLog): string | null {
  return log.recorded && log.hops.some((h) => h.recorded?.ibu) ? (log.header.ibu_actual ?? null) : null
}

/** The Notes box: the recipe's notes, then the turn's own. */
export function notesText(log: BrewLog): string {
  return [log.header.notes, log.turn_notes ? `Turn ${log.header.turn}: ${log.turn_notes}` : null].filter(Boolean).join('\n\n')
}

/** A kettle fill row's four cells (D72 Stop 6e: grant gravity, grant pH, kettle gravity, kettle pH). */
export function fillValues(log: BrewLog, bbl: number): string[] {
  const v = log.kettle_fill_values?.[String(bbl)] ?? []
  return [0, 1, 2, 3].map((i) => v[i] ?? '')
}

/** "7.00 bbl  •  75.0%"; blank on a recipe-less turn's sheet, which has no targets (Matt, LEAD 3). */
export function yieldText(h: BrewLog['header']): string {
  return h.yield == null && h.efficiency == null ? '' : `${h.yield ?? ''}  •  ${h.efficiency ?? ''}`
}
