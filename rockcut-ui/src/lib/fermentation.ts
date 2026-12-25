/**
 * D69 Stop 1 (spec §5.1): a batch's dry hop and fermenter lines on the
 * Gantt. The check-off preview's open lines of an addition step (Dialogs
 * panel 3) and the move preview's lines a moved step takes along (L6).
 */

/** One open line of an addition step, drawn as planned (`Fermentation.Checks.preview_lines/1`). */
export interface OpenLine {
  key: string
  name: string
  amount: string | null
  unit: string | null
  kind: 'dry_hop' | 'other'
  recipe_day: number
  short: string | null
  draws: { lot_number: string; location: string | null; ready: boolean; amount: string | null }[]
}

/** A moved step's linked lines still to do (`Fermentation.Checks.lines_moving/1`). */
export interface LinesMoving {
  step_id: number
  count: number
  noun: 'hop' | 'addition'
  brew_on: string | null
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000)

/**
 * "FDH's 3 hops move to day 9" for each moved step with lines (`steps`: the
 * steps the answer moves, with their new dates); null when none. Days count
 * from the first brew day (L2).
 */
export function linesMovingText(moving: LinesMoving[] | undefined, steps: { id: number; name: string; new_due_on: string }[]): string | null {
  const parts = (moving ?? []).flatMap((m) => {
    const step = steps.find((s) => s.id === m.step_id)
    if (!step || m.count < 1) return []
    const where = m.brew_on ? `day ${daysBetween(m.brew_on, step.new_due_on)}` : step.new_due_on
    return [`${step.name}'s ${plural(m.count, m.noun)} move${m.count === 1 ? 's' : ''} to ${where}`]
  })
  return parts.length ? parts.join('; ') : null
}

/** One open line as the check-off prompt shows it: "Citra T90 Pellet 6 lb · CT-24-02 (Warehouse)". */
export function openLineText(l: OpenLine): string {
  const amount = l.amount != null ? ` ${l.amount} ${l.unit ?? ''}`.trimEnd() : ''
  const lots = l.draws.map((d) => `${d.lot_number}${d.location ? ` (${d.location})` : ''}`).join(' + ')
  const short = l.short && Number(l.short) > 0 ? `Source needed ${l.short} ${l.unit ?? ''}`.trimEnd() : null
  return [`${l.name}${amount}`, lots || null, short].filter(Boolean).join(' · ')
}

/** Lines drawn from a location not ready for use (D67 stock locations), for a warning. */
export const notReady = (lines: OpenLine[]) => lines.filter((l) => l.draws.some((d) => !d.ready))

/** Lines without a planned amount: Check all can't take them (they're typed on the Fermentation screen). */
export const noAmount = (lines: OpenLine[]) => lines.filter((l) => l.amount == null)
