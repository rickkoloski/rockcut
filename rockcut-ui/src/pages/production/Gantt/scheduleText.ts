// D47: words the Gantt's dialogs share (plain functions, no components).

import { dayLabel, daysBetween, firstBrew } from '../../../lib/gantt'
import { dayWord, type SchedBatch, type SchedStep, type Tank } from '../../../lib/production'

export function stepStatus(step: SchedStep, today: string): string {
  // D50: "Done Tue Nov 10 by Jake Brewer · on Brewhouse".
  // D56 decision 11: a pre-brew step done late stays on its planned day.
  if (step.done_on)
    return `Done ${dayLabel(step.done_on)}${step.due_on !== step.done_on ? ` (planned ${dayLabel(step.due_on)})` : ''}${step.done_by ? ` by ${step.done_by.name}` : ''}${step.done_on_device ? ` · on ${step.done_on_device.name}` : ''}`
  if (step.due_on === today) return 'Due today'
  if (step.due_on < today) return `Late (planned ${dayLabel(step.due_on)})`
  return 'Planned'
}

/** "day 12": days after the end of the first brew day; "day −1" before it (D56). */
export function dayN(step: SchedStep, batch: SchedBatch | null): string | null {
  const brew = batch && firstBrew(batch.steps)
  return brew ? dayWord(daysBetween(brew.done_on ?? brew.due_on, step.due_on)) : null
}

/**
 * D56 decision 30 (DEV gap 17): what a bar drag says, from the counts the API
 * gives: unfinished steps moved, finished steps' planned days moved (their
 * done days stay), and steps left where they are (a brewed batch's done
 * brew day and pre-brew steps, a planned batch's finished pre-brew steps).
 */
export function shiftMessage(label: string, days: number, d: { moved: number; planned_moved: number; kept: number }): string {
  const n = (k: number, word: string) => `${k} ${word}${k === 1 ? '' : 's'}`
  const when = `${n(Math.abs(days), 'day')} ${days > 0 ? 'later' : 'earlier'}`
  if (!d.kept && !d.planned_moved) return `${label}: every step ${when}.`
  const moved = [
    d.moved > 0 && n(d.moved, 'unfinished step'),
    d.planned_moved > 0 && (d.planned_moved === 1 ? "1 finished step's planned day" : `${d.planned_moved} finished steps' planned days`),
  ].filter(Boolean)
  const stay = d.kept ? ` ${d.kept === 1 ? '1 step stays where it is' : `${d.kept} steps stay where they are`}.` : ''
  return moved.length ? `${label}: ${moved.join(' and ')} moved ${when}.${stay}` : `${label}: nothing moved.${stay}`
}

/** The out-of-service periods of `tank` that touch `from`…`to` (or are going on, without dates). */
export function outagesIn(tank: Tank, from?: string, to?: string) {
  return tank.outages.filter((o) => o.state !== 'past' && (!from || !to || (o.starts_on <= to && (!o.ends_on || o.ends_on >= from))))
}

export interface Renumber {
  batch_id: number
  brand: string
  from: string
  to: string
}

/** "Batch numbers updated: Enos P2 → P1." */
export const renumberText = (r: Renumber[]) =>
  r.length ? `Batch numbers updated: ${r.map((x) => `${x.brand} ${x.from} → ${x.to}`).join(', ')}.` : ''

// ── D48: removing a step (§3.11, P70–P71, P74) ──

/** Unfinished, and not Brew day or a Split (it fills the parts: Undo split instead). */
export const removable = (s: SchedStep) => !s.done_on && s.batch_id != null && s.behavior !== 'brew' && s.behavior !== 'split'

const tankName = (batch: SchedBatch, tanks: Tank[], k: number) => {
  const id = batch.vessels.find((v) => v.vessel_index === k)?.tank_id
  return id ? (tanks.find((t) => t.id === id)?.name ?? 'the tank') : 'the unassigned tank'
}

export function removeQuestion(s: SchedStep, batch: SchedBatch, tanks: Tank[]): string {
  if (s.behavior === 'transfer')
    return `Remove the ${s.name} on ${dayLabel(s.due_on)}? The beer stays in ${tankName(batch, tanks, s.vessel_index - 1)} with the steps after it, and the CIP & Sanitize it set up goes.`
  return `Remove ${s.name} (${dayLabel(s.due_on)}) from ${batch.label}? The steps before and after it stay linked.`
}

export function removeMessage(s: SchedStep, batch: SchedBatch, tanks: Tank[]): string {
  if (s.behavior === 'transfer') return `${s.name} removed: ${batch.label} stays in ${tankName(batch, tanks, s.vessel_index - 1)}.`
  return `${s.name} removed from ${batch.label}.`
}
/**
 * D67 QA gap 1 (lead decisions 1 item 6): a brand change takes the new
 * brand's default recipe and turns at once; the snackbar says so, and its
 * Undo puts the brand, recipe, turns and day split back together (D47 Undo).
 */
export function brandChangedText(before: SchedBatch, after: SchedBatch | undefined): string {
  if (!after) return `${before.label}: brand changed.`
  const recipe = after.recipe_label ? `${after.recipe_label}, ${after.turns ?? 0} ${after.turns === 1 ? 'turn' : 'turns'}` : 'no recipe'
  // The batch as it was called ("Enos P3 is now Altruism: …"); its new label names the brand twice.
  return `${before.label} is now ${after.brand_name ?? 'another brand'}: ${recipe}.`
}

