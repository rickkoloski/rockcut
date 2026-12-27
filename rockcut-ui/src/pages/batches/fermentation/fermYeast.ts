import { countUnit, num } from '../../../lib/brewDay'
import type { FermYeast, FermYeastPitch, FermYeastStep } from '../../../lib/fermentation'

// D69 Stop 4 (spec §8, decisions 21–26, 37; Dialogs panels 6–8): the Yeast
// stage's words. Pure: the screen's `yeast` in, the rows and the summary
// out. PITCH: the brew-day pitches as recorded, then the Add to pitch rows;
// PLUG DUMPS AND HARVESTS: one row per step, in day order.

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** "12/18". */
const md = (iso: string | null | undefined) => {
  if (!iso) return ''
  const [, m, d] = iso.split('-').map(Number)
  return m && d ? `${m}/${d}` : iso
}

/** Days from the first brew day ("YYYY-MM-DD"s); null without one. */
export function dayOf(on: string | null | undefined, brewedOn: string | null | undefined): number | null {
  if (!on || !brewedOn) return null
  const t = (s: string) => Date.UTC(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)))
  return Math.round((t(on) - t(brewedOn)) / 86_400_000)
}

/** "12 lb", "2 pitchables" (a lot's count in its unit). */
export function pitchAmount(p: Pick<FermYeastPitch, 'source' | 'lb' | 'quantity' | 'unit'>): string {
  if (p.source === 'lot' || (p.lb == null && p.quantity != null)) {
    const n = num(p.quantity, 0)
    return `${n} ${countUnit(n, p.unit ?? 'each')}`
  }
  return p.lb != null ? `${num(p.lb)} lb` : ''
}

/** Where it came from: the brink, the lot, or "Yeast source needed". */
export const pitchFrom = (p: Pick<FermYeastPitch, 'brink' | 'lot_number' | 'source_needed'>) => p.brink ?? p.lot_number ?? (p.source_needed ? 'Yeast source needed' : null)

export interface YeastRow {
  key: string
  /** "Brew", "Day 1", "Day 10". */
  when: string
  name: string
  det: string
  /** The brink or lot ("YB4", "Brink chosen at harvest"). */
  lot: string
  amt: string
  done: boolean
  /** "Pitched 12/16 16:40 · Ben", "Dumped 12/18 08:40 · Ana", "Harvested 12/25 09:20 · Ana". */
  ok: string | null
}

/** A pitch row: the brew-day pitch ("Brew · Pitch · US-05"), or an Add to pitch ("Day 1 · Add to pitch · US-05"). */
export function pitchRow(p: FermYeastPitch, brewedOn: string | null, added: boolean): YeastRow {
  const day = dayOf(p.pitched_on, brewedOn)
  const strain = p.strain ?? p.product ?? 'yeast'
  // The device goes with the detail, so the done line stays short (the mock's "✓ Pitched 12/16 16:40 · Ben").
  const on = p.device ? `on ${p.device}` : null
  const det = added ? ['Added after brew day', on, p.note ? `"${p.note}"` : null].filter(Boolean).join(' · ') : [p.turn != null ? `Turn ${p.turn}` : null, on, p.note].filter(Boolean).join(' · ')
  return {
    key: `${added ? 'a' : 'p'}${p.id}`,
    when: added ? `Day ${day ?? '—'}` : 'Brew',
    name: `${added ? 'Add to pitch' : 'Pitch'} · ${strain}`,
    det,
    lot: pitchFrom(p) ?? '—',
    amt: pitchAmount(p),
    done: true,
    ok: `Pitched ${[md(p.pitched_on), p.time].filter(Boolean).join(' ')}${p.by?.name ? ` · ${p.by.name}` : ''}`,
  }
}

/** "US-05 gen 4" (co-ferments "US-05 + S-04 gen 2"). */
const strainGen = (h: NonNullable<FermYeastStep['harvest']>) => [h.strains.filter(Boolean).join(' + ') || null, h.generation != null ? `gen ${h.generation}` : null].filter(Boolean).join(' ') || null

/** A harvest's result: "YB3 · 38 lb · US-05 gen 4". */
export function harvestText(h: NonNullable<FermYeastStep['harvest']>): string {
  return [h.brink, h.lb != null ? `${num(h.lb)} lb` : null, strainGen(h)].filter(Boolean).join(' · ')
}

/** A done step's line: "Dumped 12/18 08:40 · Ana", "Harvested 12/25 09:20 · Ana", "Yeast dumped 12/25 · Ana". */
export function stepDoneText(s: FermYeastStep): string {
  const verb = s.behavior === 'plug_dump' ? 'Dumped' : s.outcome === 'dumped' ? 'Yeast dumped' : 'Harvested'
  const by = s.done_by?.name
  return `${verb} ${[md(s.done_on), s.done_time].filter(Boolean).join(' ')}${by ? ` · ${by}` : ''}`
}

/** A Plug dump or Yeast harvest row (panel 7–8; the mock's rows). */
export function stepRow(s: FermYeastStep, dateText: (iso: string) => string): YeastRow {
  const done = s.state === 'done'
  const harvest = s.behavior === 'yeast_harvest'
  const due = s.state === 'due' ? 'due today' : s.state === 'overdue' ? `was due ${dateText(s.due_on)}` : `due ${dateText(s.due_on)}`
  return {
    key: `s${s.id}`,
    when: `Day ${s.day ?? '—'}`,
    name: s.name,
    det: done ? ['Gantt step', s.harvest ? strainGen(s.harvest) : null, s.done_device ? `on ${s.done_device}` : null, s.note].filter(Boolean).join(' · ') : ['Gantt step', due, s.detail, harvest ? 'brink chosen at harvest' : null].filter(Boolean).join(' · '),
    lot: harvest ? (s.harvest ? (s.harvest.brink ?? '—') : s.outcome === 'dumped' ? '—' : 'Brink chosen at harvest') : '—',
    amt: harvest && s.harvest?.lb != null ? `${num(s.harvest.lb)} lb` : '—',
    done,
    ok: done ? stepDoneText(s) : null,
  }
}

/** The stage's summary: "Pitched 36.5 lb YB2 + 12 lb YB4 · 2 plug dumps · harvests due days 10 and 14". */
export function yeastSummary(y: FermYeast | undefined, fallback: string): string {
  if (!y) return fallback
  const pitches = [...y.pitches, ...y.added]
  const parts: string[] = []
  parts.push(pitches.length ? `Pitched ${pitches.map((p) => [pitchAmount(p), pitchFrom(p)].filter(Boolean).join(' ')).join(' + ')}` : 'Nothing pitched yet')
  const dumps = y.steps.filter((s) => s.behavior === 'plug_dump')
  const dumped = dumps.filter((s) => s.state === 'done').length
  if (dumped) parts.push(plural(dumped, 'plug dump'))
  const dumpsDue = dumps.filter((s) => s.state !== 'done')
  if (dumpsDue.length) parts.push(`${dumpsDue.length === 1 ? 'plug dump' : 'plug dumps'} due ${daysText(dumpsDue)}`)
  const harvests = y.steps.filter((s) => s.behavior === 'yeast_harvest')
  for (const h of harvests.filter((s) => s.state === 'done')) parts.push(h.harvest ? `harvested ${harvestText(h.harvest)}` : h.outcome === 'dumped' ? 'yeast dumped' : 'harvested')
  const harvestsDue = harvests.filter((s) => s.state !== 'done')
  if (harvestsDue.length) parts.push(`${harvestsDue.length === 1 ? 'harvest' : 'harvests'} due ${daysText(harvestsDue)}`)
  return parts.join(' · ')
}

/** "day 10", "days 10 and 14", "days 2, 4 and 6". */
function daysText(steps: FermYeastStep[]): string {
  const days = steps.map((s) => s.day ?? '—')
  if (days.length === 1) return `day ${days[0]}`
  return `days ${days.slice(0, -1).join(', ')} and ${days[days.length - 1]}`
}

/** The stage's tag: the next undone step ("Harvest day 10", "Plug dump day 4"); null when none. */
export function yeastTag(y: FermYeast | undefined): string | null {
  const next = y?.steps.find((s) => s.state !== 'done')
  if (!next) return null
  return `${next.behavior === 'yeast_harvest' ? 'Harvest' : 'Plug dump'} day ${next.day ?? '—'}`
}

/** Decision 27: a plug dump or harvest due today or overdue turns the name red. */
export const yeastAlert = (y: FermYeast | undefined) => !!y?.steps.some((s) => s.state === 'due' || s.state === 'overdue')

/** The + Plug dump confirmation's words (decision 37). */
export const plugDumpAddText = (today: string) => `Adds a Plug dump step to the batch on the Gantt today (${md(today)}), checked off now. It can be moved or edited on the Gantt; Undo takes it back.`
