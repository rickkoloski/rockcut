import { num } from '../../../lib/brewDay'
import type { DueState, FermGroup, FermLine, FermRemovedLine, FermScreen, FermStep } from '../../../lib/fermentation'
import { yeastAlert, yeastSummary } from './fermYeast'
import type { GravityUnit } from '../../../lib/gravity'

// D69 Stop 2 (spec §4.2–4.3, §5.2–5.3, decisions 4–7, 27–29; L2, L5): the
// Fermentation screen's stages, groups, open rules, red names, summaries and
// the header boxes' words. Pure: the screen's data in, the stages out.
//
// Order: Log, Readings, Yeast, then one day stage per day with a Gantt step
// or additions (never plug dumps or harvests: they're the Yeast stage's,
// decision 25), in day order. In a day stage: its steps, then up to three
// groups (dry hops, fermentables, spices), each with one Check, then each
// process aid alone. Last, the lines removed from the batch or part (D73 §6),
// struck through with Undo: in no count, and never in a Check.

export type FermStageId = 'log' | 'readings' | 'yeast' | `day:${number}`
export type FermChip = 'done' | 'now' | 'next' | null

export interface FermGroupBlock {
  /** "8:dry_hop": the group's day and kind. */
  key: string
  group: Exclude<FermGroup, 'process_aid'>
  title: string
  lines: FermLine[]
  /** The step its lines are tied to (null: Not on the Gantt, L5). */
  step: FermStep | null
}

export interface FermStage {
  id: FermStageId
  name: string
  summary: string
  chip: FermChip
  /** Decision 27: something in it is due today or overdue and not done (only the name turns red). */
  alert: boolean
  day: number | null
  on: string | null
  steps: FermStep[]
  groups: FermGroupBlock[]
  aids: FermLine[]
  /** D73 §6: taken off with Remove; not in any count. */
  removed: FermRemovedLine[]
}

const GROUP_ORDER: FermGroupBlock['group'][] = ['dry_hop', 'fermentables', 'spices']
const GROUP_TITLE: Record<FermGroupBlock['group'], string> = { dry_hop: 'Dry hop', fermentables: 'Fermentables', spices: 'Spices' }
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const open = (s: DueState) => s === 'due' || s === 'overdue'

/** "Fri 12/18" (a Denver date, "YYYY-MM-DD"). */
export function dateText(iso: string | null | undefined): string {
  if (!iso) return ''
  const [y, m, d] = iso.split('-').map(Number)
  if (!y || !m || !d) return iso
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay()
  return `${WEEKDAYS[wd]} ${m}/${d}`
}

/** "12/18". */
/**
 * QA fix 4: a split part's line dated before the split, in place of + Add to the Gantt:
 * "Before the split (12/26) · #51's FDH is still open" (or "is checked off"; no step: the date only).
 */
export function beforeSplitText(b: NonNullable<FermLine['before_split']>): string {
  const when = `Before the split (${shortDate(b.split_on)})`
  if (!b.parent_step) return when
  return `${when} · ${b.parent_label}'s ${b.parent_step} ${b.parent_step_done ? 'is checked off' : 'is still open'}`
}

export function shortDate(iso: string | null | undefined): string {
  if (!iso) return ''
  const [, m, d] = iso.split('-').map(Number)
  return m && d ? `${m}/${d}` : (iso ?? '')
}

/** The countdown words (no timers, decision 35): "today", "tomorrow", "in 4 days", "2 days ago". */
export function inDaysText(days: number): string {
  if (days === 0) return 'today'
  if (days === 1) return 'tomorrow'
  if (days === -1) return 'yesterday'
  return days > 0 ? `in ${days} days` : `${-days} days ago`
}

/** A step as the screen names it: a Set temp that starts a phase by the phase ("Crash", "Diacetyl rest"). */
export function stepTitle(s: FermStep): string {
  return s.behavior === 'set_temp' && s.phase ? s.phase : s.name
}

/** Sentence case of a type's full name ("Final Dry Hop" → "Final dry hop"). */
const sentenceCase = (t: string) => t.charAt(0).toUpperCase() + t.slice(1).toLowerCase()

/** Decision 7: "2 turns × 2 lb", or "2 + 2.5 lb" when the turns differ; "" for one turn. */
export function perTurnText(l: Pick<FermLine, 'per_turn' | 'unit'>): string {
  const amounts = l.per_turn.map((t) => t.amount).filter((a): a is string => a != null)
  if (l.per_turn.length < 2 || amounts.length === 0) return ''
  const unit = l.unit ? ` ${l.unit}` : ''
  if (amounts.length === l.per_turn.length && amounts.every((a) => Number(a) === Number(amounts[0]))) return `${l.per_turn.length} turns × ${num(amounts[0])}${unit}`
  return `${l.per_turn.map((t) => (t.amount == null ? '—' : num(t.amount))).join(' + ')}${unit}`
}

/**
 * D69 lead decision 3_1 #2: a line with a + Add addition part. On a recipe
 * line, "2 turns × 1.5 lb + 1 lb added" (one turn: "+ 1 lb added"); a line
 * only added, "Added to this batch". "" with none.
 */
export function addedText(l: Pick<FermLine, 'per_turn' | 'unit' | 'added' | 'recipe'>): string {
  if (!l.added) return ''
  if (l.recipe === false) return 'Added to this batch'
  const unit = l.unit ? ` ${l.unit}` : ''
  return [perTurnText(l), `+ ${num(l.added.amount)}${unit} added`].filter(Boolean).join(' ')
}

/** DEV fix 3 (gap 12): the lots a line would draw, each once ("QWH-A", not "QWH-A + QWH-A" for two places). */
export function drawLotsText(draws: FermLine['draws']): string {
  return [...new Set(draws.map((d) => d.lot_number))].join(' + ')
}

/**
 * DEV fix 3 (gap 12): what of an open line's draw isn't ready to use, as the Gantt flag and the board card say:
 * "3 lb in the Warehouse, not ready to use". "" when it all is, and on a line
 * not yet due: the Gantt flags it only from the use day less the type's lead
 * days, so the screen says it on the day and after (a subset, never more).
 */
export function notReadyText(l: Pick<FermLine, 'draws' | 'unit' | 'check' | 'state'>): string {
  if (l.check || (l.state !== 'due' && l.state !== 'overdue')) return ''
  const by = new Map<string | null, number>()
  for (const d of l.draws) if (!d.ready) by.set(d.location, (by.get(d.location) ?? 0) + Number(d.amount ?? 0))
  if (by.size === 0) return ''
  const place = (loc: string | null) => (loc == null ? 'in another location' : loc === 'On-site' ? 'on site' : `in the ${loc}`)
  const parts = [...by].map(([loc, n]) => `${num(String(Math.round(n * 1000) / 1000))}${l.unit ? ` ${l.unit}` : ''} ${place(loc)}`)
  return `${parts.join(' and ')}, not ready to use`
}

/** DEV fix 3 (gap 1): a sugar or fruit with no extract (fruit: Brix) set adds nothing to the eOG. */
export function noExtractText(l: Pick<FermLine, 'no_extract'>): string {
  if (!l.no_extract) return ''
  return `No ${l.no_extract.kind === 'fruit' ? 'Brix' : 'extract'} set, so eOG is unchanged`
}

/** The ⋮ Remove of an unchecked line: only the added part when it joined a recipe line. */
export function removeLabel(l: Pick<FermLine, 'unit' | 'added' | 'recipe'>, part = false): string {
  if (l.added && l.recipe !== false) return `Remove the ${num(l.added.amount)}${l.unit ? ` ${l.unit}` : ''} added`
  return `Remove from this ${part ? 'part' : 'batch'}`
}

/** D73 §6: the Remove confirmation, on a split's part or a whole batch. */
export function removeMessage(l: Pick<FermLine, 'unit' | 'added' | 'recipe'> | null, part: boolean): string {
  if (l?.added && l.recipe !== false) return `Takes off only the ${[l.added.amount, l.unit].filter(Boolean).join(' ')} added to this ${part ? 'part' : 'batch'}; the recipe's amount stays.`
  if (part) return "It comes off this part only. The other parts and the recipe don't change."
  return "It comes off this batch's own recipe, so it no longer counts as need. The recipe itself doesn't change."
}

/** D73 §6: a removed line's words: "Citra T90 · 2 lb" (struck through), "Removed from this part", "Staff 2 on Brewhouse · 12/18 09:10". */
export function removedWords(l: Pick<FermRemovedLine, 'name' | 'amount' | 'unit' | 'by' | 'device' | 'date' | 'time'>, part: boolean): { line: string; what: string; who: string } {
  const amount = l.amount == null ? null : [num(l.amount), l.unit].filter(Boolean).join(' ')
  const who = [l.by?.name, l.device && `on ${l.device}`].filter(Boolean).join(' ')
  return {
    line: [l.name, amount].filter(Boolean).join(' · '),
    what: `Removed from this ${part ? 'part' : 'batch'}`,
    who: [who, [shortDate(l.date), l.time].filter(Boolean).join(' ')].filter(Boolean).join(' · '),
  }
}

/** A sum by unit: "6.5 lb", "40 lb + 2 gal". */
export function amountsText(items: { amount: string | null; unit: string | null }[]): string {
  const by = new Map<string, number>()
  for (const it of items) {
    if (it.amount == null) continue
    const u = it.unit ?? ''
    by.set(u, (by.get(u) ?? 0) + Number(it.amount))
  }
  return [...by.entries()].map(([u, n]) => `${num(n)}${u ? ` ${u}` : ''}`).join(' + ')
}

/** A line's amount: its check's once checked, else as planned. */
export const lineAmount = (l: FermLine) => (l.check ? { amount: l.check.amount, unit: l.check.unit } : { amount: l.amount, unit: l.unit })

const groupOf = (l: FermLine): FermGroupBlock['group'] | null => (l.group === 'process_aid' ? null : l.group)

function groupTitle(group: FermGroupBlock['group'], step: FermStep | null): string {
  if (group !== 'dry_hop') return GROUP_TITLE[group]
  if (step?.full_name) return sentenceCase(step.full_name)
  return step?.type ?? GROUP_TITLE.dry_hop
}

/** "3 hops · 6.5 lb", "2 additions · 45 lb". */
export function groupCountText(g: FermGroupBlock): string {
  const noun = g.group === 'dry_hop' ? 'hop' : g.group === 'spices' ? 'spice' : 'addition'
  const total = amountsText(g.lines.map(lineAmount))
  return [plural(g.lines.length, noun), total || null].filter(Boolean).join(' · ')
}

/** The day stages: one per day with a step or a line, in day order (see the file's comment). */
function dayStages(screen: FermScreen): FermStage[] {
  const steps = screen.steps ?? []
  const lines = screen.lines ?? []
  const allRemoved = screen.removed_lines ?? []
  const byId = new Map(steps.map((s) => [s.id, s]))
  const days = [...new Set([...steps.map((s) => s.day), ...lines.map((l) => l.day), ...allRemoved.map((l) => l.day)])].sort((a, b) => a - b)
  const today = screen.day ?? 0

  const stages = days.map((day): FermStage => {
    const daySteps = steps.filter((s) => s.day === day)
    const dayLines = lines.filter((l) => l.day === day)
    const groups = GROUP_ORDER.flatMap((group) => {
      const ls = dayLines.filter((l) => groupOf(l) === group)
      if (ls.length === 0) return []
      // DEV fix 3 (gap 4): each step's lines under its own group (PDH and FDH on one day: two groups).
      const stepIds = [...new Set(ls.map((l) => l.step_id ?? null))]
      return stepIds.map((step): FermGroupBlock => {
        const s = step != null ? (byId.get(step) ?? null) : null
        const mine = ls.filter((l) => (l.step_id ?? null) === step)
        return { key: stepIds.length === 1 ? `${day}:${group}` : `${day}:${group}-${step ?? 'none'}`, group, title: groupTitle(group, s), lines: mine, step: s }
      })
    })
    const aids = dayLines.filter((l) => l.group === 'process_aid')
    const removed = allRemoved.filter((l) => l.day === day)
    const on = daySteps[0]?.due_on ?? dayLines[0]?.on ?? removed[0]?.on ?? null
    const kinds = new Set((dayLines.length ? dayLines : removed).map((l) => l.kind))
    const title = daySteps.length ? daySteps.map(stepTitle).join(' · ') : kinds.has('dry_hop') && kinds.size === 1 ? 'Dry hop' : 'Additions'
    const states = [...daySteps.map((s) => s.state), ...dayLines.map((l) => l.state)]
    return {
      id: `day:${day}`,
      name: `Day ${day} · ${title}`,
      summary: daySummary(day === today, on, daySteps, groups, aids, removed.length),
      chip: null,
      alert: states.some(open),
      day,
      on,
      steps: daySteps,
      groups,
      aids,
      removed,
    }
  })

  // Chips: Now on today's stage; Done when everything in it is done; Up next on the first later one with work left.
  let nextGiven = false
  for (const s of stages) {
    const states = [...s.steps.map((x) => x.state), ...s.groups.flatMap((g) => g.lines.map((l) => l.state)), ...s.aids.map((l) => l.state)]
    if (s.day === today) s.chip = 'now'
    else if (states.length > 0 && states.every((x) => x === 'done')) s.chip = 'done'
    else if (!nextGiven && states.length > 0 && (s.day ?? 0) > today) {
      s.chip = 'next'
      nextGiven = true
    }
  }
  return stages
}

function progress(lines: FermLine[]): string {
  const done = lines.filter((l) => l.check).length
  if (done === lines.length) return 'checked'
  if (done === 0) return 'to go'
  return `${done} of ${lines.length} checked`
}

/** "Today · dry hop, 3 hops, 12 lb, to go", "Fri 12/18 · dry hop, 3 hops, 6.5 lb · checked", "Thu 12/24 · no additions · step only". */
function daySummary(isToday: boolean, on: string | null, steps: FermStep[], groups: FermGroupBlock[], aids: FermLine[], removed: number): string {
  const when = isToday ? 'Today' : dateText(on)
  const parts: string[] = []
  for (const g of groups) {
    const what = g.group === 'dry_hop' ? 'dry hop' : g.group === 'spices' ? 'spices' : 'fermentables'
    parts.push(`${what}, ${groupCountText(g).replace(' · ', ', ')}, ${progress(g.lines)}`)
  }
  if (aids.length) parts.push(`${plural(aids.length, 'process aid')}, ${progress(aids)}`)
  if (parts.length === 0) {
    const temp = steps.find((s) => s.behavior === 'set_temp' && s.temperature != null)
    parts.push(temp ? `set ${temp.temperature}°F · no additions` : steps.length ? 'no additions · step only' : 'no additions')
  }
  if (removed) parts.push(`${removed} removed`)
  return [when, ...parts].filter(Boolean).join(' · ')
}

/** Every stage, in order (see the file's comment). `unit`: the viewer's gravity unit (the Log's newest entry). */
export function buildFermStages(screen: FermScreen, unit: GravityUnit = 'plato'): FermStage[] {
  const base = (id: FermStageId, name: string, summary: string): FermStage => ({ id, name, summary, chip: null, alert: false, day: null, on: null, steps: [], groups: [], aids: [], removed: [] })
  return [base('log', 'Log', logSummary(screen, unit)), { ...base('readings', 'Readings', readingsSummary(screen)), chip: 'now' }, { ...base('yeast', 'Yeast', yeastSummary(screen.yeast, pitchedSummary(screen))), alert: yeastAlert(screen.yeast) }, ...dayStages(screen)]
}

// D69 Stop 8: in the viewer's unit, as the Log itself (`text_sg` for SG).
function logSummary(screen: FermScreen, unit: GravityUnit): string {
  const e = screen.log?.[0]
  if (!e) return 'Nothing yet'
  const when = e.date === screen.today ? (e.time ?? '') : [shortDate(e.date), e.time].filter(Boolean).join(' ')
  const text = unit === 'sg' && e.text_sg ? e.text_sg : e.text
  return `Newest: ${[when, e.by?.name, text].filter(Boolean).join(', ')}`
}

/** Until Stop 3's readings: the turns' knockouts ("2 knockouts from the turns · OG 15.2 °P, 15.1 °P"). */
function readingsSummary(screen: FermScreen): string {
  const ko = (screen.knockouts ?? []).filter((k) => k.og != null)
  if (ko.length === 0) return 'No readings yet'
  return `${plural(ko.length, 'knockout')} from the turns`
}

/** The brew-day pitch: "Pitched 36.5 lb from YB2" (before Stop 4's `yeast`; the stage's own words are fermYeast.ts'). */
function pitchedSummary(screen: FermScreen): string {
  const ps = screen.pitches ?? []
  if (ps.length === 0) return 'Nothing pitched yet'
  const parts = ps.map((p) => {
    const amount = p.lb != null ? `${num(p.lb)} lb` : p.quantity != null ? `${num(p.quantity, 0)} ${p.unit ?? ''}`.trim() : ''
    const from = p.brink ?? p.lot_number ?? (p.source_needed ? 'Yeast source needed' : null)
    return [amount, from && `from ${from}`].filter(Boolean).join(' ')
  })
  return `Pitched ${parts.join(' + ')}`
}

/** §4.3: Readings and today's stage open; the person's own opens and closes over it (D72 L2). */
export function defaultFermOpen(stages: FermStage[]): FermStageId[] {
  return stages.filter((s) => s.id === 'readings' || (s.day != null && s.chip === 'now')).map((s) => s.id)
}

export const fermStagesStorageKey = (viewer: { id: number; device: boolean }, batchId: number) => `rockcut:ferm-stages:${viewer.device ? 'device' : 'user'}:${viewer.id}:${batchId}`

// ── The header's two black boxes (§4.2) ──────────────────────────────────

export interface BoxWords {
  label: string
  value: string
  sub: string | null
}

/** "Citra 6 · Mosaic 4 · El Dorado 2 lb"; the phone: "3 hops · 12 lb". */
export function dueLinesText(lines: FermLine[], phone: boolean): string | null {
  if (lines.length === 0) return null
  const total = amountsText(lines.map(lineAmount))
  if (phone) {
    const hops = lines.every((l) => l.kind === 'dry_hop')
    return [plural(lines.length, hops ? 'hop' : 'addition'), total || null].filter(Boolean).join(' · ')
  }
  const units = new Set(lines.map((l) => l.unit))
  const short = (l: FermLine) => {
    const name = shortName(l)
    const a = lineAmount(l)
    return a.amount == null ? name : `${name} ${num(a.amount)}${units.size > 1 && a.unit ? ` ${a.unit}` : ''}`
  }
  const unit = units.size === 1 && lines[0].unit ? ` ${lines[0].unit}` : ''
  return `${lines.map(short).join(' · ')}${unit}`
}

/** A hop without its form ("El Dorado T90 Pellet" → "El Dorado"). */
export function shortName(l: Pick<FermLine, 'name' | 'form'>): string {
  return l.form && l.name.endsWith(` ${l.form}`) ? l.name.slice(0, -(l.form.length + 1)) : l.name
}

/** "DAY 8 · DIACETYL REST · 70°F SET" / "FDH due today" / its lines; "Nothing due today". */
export function todayBox(screen: FermScreen, phone: boolean): BoxWords {
  const label = [screen.day != null ? `DAY ${screen.day}` : null, screen.phase?.name?.toUpperCase() ?? null, !phone && screen.set_temp != null ? `${screen.set_temp}°F SET` : null].filter(Boolean).join(' · ')
  const steps = (screen.steps ?? []).filter((s) => s.state === 'due')
  const late = (screen.steps ?? []).filter((s) => s.state === 'overdue')
  const dueLines = (screen.lines ?? []).filter((l) => l.state === 'due')
  const lateLines = (screen.lines ?? []).filter((l) => l.state === 'overdue')
  let value: string
  let sub: string | null
  if (steps.length || dueLines.length) {
    value = steps.length ? `${steps.map(stepTitle).join(' · ')} due today` : 'Additions due today'
    sub = dueLinesText(dueLines, phone)
  } else if (late.length || lateLines.length) {
    value = late.length ? `${late.map(stepTitle).join(' · ')} overdue` : 'Additions overdue'
    sub = dueLinesText(lateLines, phone)
  } else {
    value = 'Nothing due today'
    sub = null
  }
  return { label, value, sub }
}

/** "NEXT" / "Crash · Sat 12/26" / "day 11 · set 34°F · in 4 days"; the phone: "Crash 12/26" / "in 4 days". */
export function nextBox(screen: FermScreen, phone: boolean): BoxWords {
  const n = screen.next
  if (!n) return { label: 'NEXT', value: 'Nothing planned', sub: null }
  const name = stepTitle(n)
  if (phone) return { label: 'NEXT', value: `${name} ${shortDate(n.due_on)}`, sub: inDaysText(n.in_days) }
  const temp = n.behavior === 'set_temp' && n.temperature != null ? `set ${n.temperature}°F` : null
  return { label: 'NEXT', value: `${name} · ${dateText(n.due_on)}`, sub: [`day ${n.day}`, temp, inDaysText(n.in_days)].filter(Boolean).join(' · ') }
}

// ── A group's Check (§5.2) ────────────────────────────────────────────────

/** "Check all 3 · 6.5 lb" with every open line ticked; "Check 2 · 5 lb" as lines are unticked (the ticked ones, of `open`). */
export function checkButtonText(ticked: { amount: string | null; unit: string | null }[], open: number): string {
  const total = amountsText(ticked)
  const all = ticked.length === open && open > 1
  return `Check ${all ? 'all ' : ''}${ticked.length}${total ? ` · ${total}` : ''}`
}

/** "✓ All 3 added 12/18 09:10 · Staff 2 on Brewhouse" once every line in one Check; null otherwise. */
export function groupDoneText(lines: FermLine[]): string | null {
  if (lines.length === 0 || lines.some((l) => !l.check)) return null
  const keys = new Set(lines.map((l) => l.check!.group_key))
  const c = lines[lines.length - 1].check!
  const who = [c.by?.name ?? null, c.device ? `on ${c.device}` : null].filter(Boolean).join(' ')
  const when = keys.size === 1 ? ` ${[shortDate(c.added_on), c.added_time].filter(Boolean).join(' ')}` : ''
  const all = lines.length === 1 ? 'Added' : `All ${lines.length} added`
  return `✓ ${all}${when}${keys.size === 1 && who ? ` · ${who}` : ''}`
}

/** Lead decision 1.1 #3: "Checked. FDH stays open: <the refusal's sentence>". */
export function heldText(held: { name: string; message: string }[] | undefined): string | null {
  if (!held || held.length === 0) return null
  return `Checked. ${held.map((h) => `${h.name} stays open: ${h.message}`).join(' ')}`
}
