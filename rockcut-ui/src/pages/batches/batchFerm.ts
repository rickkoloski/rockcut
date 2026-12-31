// D69 Stop 6 (spec §9, decisions 33, 34, 36; L16; lead decisions 5_2 #1):
// the batch page's fermentation words: the Summary's new cells and the
// Fermentation section after Turns, in the viewer's gravity unit (decision
// 17). Pure (Vitest). The numbers come from the API (`Fermentation.BatchSection`),
// the same reads as the Fermentation screen.

import { abvText, type GravityUnit } from '../../lib/gravity'
import type { PageFermentation, PageSummary, PageTyped } from '../../lib/batchPage'
import { dateText, dueLinesText, shortDate, stepTitle } from './fermentation/fermStages'
import { fgAbvText, gravityShown, platoShown } from './fermentation/fermReadings'
import { noExtractNote } from './fermentation/fermTargets'

type Section = Exclude<PageFermentation, { state: 'not_yet' }>

const pct = (n: number) => `${Number.isInteger(n) ? n : n.toFixed(1)} %`
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const lower = (s: string) => (s ? s.charAt(0).toLowerCase() + s.slice(1) : s)

/** "Diacetyl rest · day 8"; "day 8" with no phase; "—" before brew day. */
export function phaseText(phase: string | null | undefined, day: number | null | undefined, of?: number | null): string {
  const d = day != null && day >= 0 ? `day ${day}${of != null && of >= day ? ` of ${of}` : ''}` : null
  return [phase, d].filter(Boolean).join(' · ') || '—'
}

/** The OG cell: the ledger's OG in the viewer's unit, else "—" (the reason goes under it). */
export function ogCell(s: Pick<PageSummary, 'og'>, unit: GravityUnit): string {
  return s.og == null ? '—' : platoShown(s.og, unit)
}

/** "OG (2 turns blended)" / "OG". */
export function ogLabel(s: Pick<PageSummary, 'blended_turns'>): string {
  return s.blended_turns > 1 ? `OG (${s.blended_turns} turns blended)` : 'OG'
}

/** eOG: "15.6 °P" and what's in it, "+ dextrose day 6"; "—" when unknown. */
export function eogCell(s: Pick<PageSummary, 'eog' | 'eog_additions' | 'eog_no_extract'>, unit: GravityUnit): { value: string; note: string | null } {
  if (s.eog == null) return { value: '—', note: null }
  const adds = s.eog_additions ?? []
  const raised = adds.length ? `+ ${adds.map((a) => [lower(a.name), a.day != null ? `day ${a.day}` : null].filter(Boolean).join(' ')).join(', ')}` : null
  // DEV fix 3 (gap 1): a checked sugar or fruit with no extract set isn't in it; say so.
  return { value: platoShown(s.eog, unit), note: [raised, noExtractNote(s.eog_no_extract)].filter(Boolean).join(' · ') || null }
}

/** FG: Set FG's, else "Not set" with "· latest 3.0 °P"; "—" with neither. */
export function fgCell(s: Pick<PageSummary, 'fg' | 'fg_typed_unit' | 'fg_typed_text' | 'fg_latest'>, unit: GravityUnit): { value: string; note: string | null } {
  if (s.fg == null) return { value: s.fg_latest === false ? 'Not set' : '—', note: null }
  // QA fix 2 (GAP 18): rounded as everywhere but the FG box (which shows what was typed).
  const g = platoShown(s.fg, unit)
  return s.fg_latest ? { value: 'Not set', note: `· latest ${g}` } : { value: g, note: null }
}

/** Attenuation ("81 %"), with "on latest" until FG is set. */
export function attenuationCell(s: Pick<PageSummary, 'attenuation' | 'fg_latest'>): { value: string; note: string | null } {
  if (s.attenuation == null) return { value: '—', note: null }
  return { value: pct(s.attenuation), note: s.fg_latest ? 'on latest' : null }
}

const SOURCE_WORDS = { recorded: 'Recorded', calculated: 'Calculated', latest: 'on latest' } as const

/** D73 §5.3: Actual ABV: "4.2 %" and "Recorded", "Calculated", or "on latest". */
export function actualAbvCell(s: Pick<PageSummary, 'abv' | 'abv_source'>): { value: string; note: string | null } {
  return { value: abvText(s.abv), note: s.abv != null && s.abv_source ? SOURCE_WORDS[s.abv_source] : null }
}

/** D73 §5.3: Listed ABV: the number with the flag's or the accepted words, or why there is none; "—" where there is never one. */
export function listedAbvCell(s: Pick<PageSummary, 'listed_abv' | 'listed_abv_text' | 'listed_abv_flag' | 'listed_abv_accepted_text'>): { value: string; note: string | null; flagged: boolean } {
  if (s.listed_abv == null) return { value: s.listed_abv_text ?? '—', note: null, flagged: false }
  return { value: abvText(s.listed_abv), note: s.listed_abv_flag ?? s.listed_abv_accepted_text ?? null, flagged: !!s.listed_abv_flag }
}

/** Next: "FDH today · Crash Sat 12/26"; "—" with nothing planned. */
export function nextText(next: PageSummary['next']): string {
  if (!next || next.length === 0) return '—'
  return next.map((n) => (n.today ? `${n.name} today` : `${n.name} ${dateText(n.due_on)}`)).join(' · ')
}

// ── The Fermentation section ──────────────────────────────────────────────

/** "3.0 °P · 70°F · yesterday 08:12"; "None yet". */
export function latestReadingText(r: Section['latest_reading'], unit: GravityUnit, today: string): string {
  if (!r) return 'None yet'
  const g = r.gravity_plato != null ? gravityShown({ plato: r.gravity_plato, typed_unit: r.typed_unit, typed_text: r.typed_text }, unit) : null
  const t = r.temp_f != null ? `${Number(r.temp_f)}°F` : null
  return [g, t, `${relDay(r.date, today)} ${r.time}`].filter(Boolean).join(' · ')
}

function relDay(date: string, today: string): string {
  const d = Date.parse(`${date}T00:00:00Z`)
  const t = Date.parse(`${today}T00:00:00Z`)
  const diff = Math.round((t - d) / 86_400_000)
  if (diff === 0) return 'today'
  if (diff === 1) return 'yesterday'
  return shortDate(date)
}

/** "2.9 °P · 6.9 % ABV · set 12/24" ("calculated 7.4 % ABV" with another one recorded); "Not set · expected 2.4 °P". */
export function sectionFgText(sec: Pick<Section, 'fg' | 'expected_fg'>, unit: GravityUnit, recorded = false): string {
  const fg = sec.fg
  if (fg) return [platoShown(fg.plato, unit), fgAbvText(fg.abv, recorded), fg.date ? `set ${shortDate(fg.date)}` : null].filter(Boolean).join(' · ')
  return ['Not set', sec.expected_fg != null ? `expected ${platoShown(sec.expected_fg, unit)}` : null].filter(Boolean).join(' · ')
}

/** "FDH today: 3 hops · 12 lb" (red); "Rouse overdue"; "Nothing due today"; once packaged, null. */
export function dueText(sec: Pick<Section, 'state' | 'due_steps' | 'due_lines'>): { text: string; due: boolean } | null {
  if (sec.state === 'packaged') return null
  const steps = sec.due_steps.filter((s) => s.state === 'due')
  const lateSteps = sec.due_steps.filter((s) => s.state === 'overdue')
  const lines = sec.due_lines.filter((l) => l.state === 'due')
  const lateLines = sec.due_lines.filter((l) => l.state === 'overdue')
  // QA fix 1 (observation): a step names only its own lines ("FDH today: 3 hops · 12 lb"); lines
  // tied to no due step are listed apart ("Gravity check today · 4 additions due"), never credited to it.
  const say = (st: typeof steps, ls: typeof lines, when: string, none: string) => {
    const ids = new Set(st.map((s) => s.id))
    const rest = ls.filter((l) => l.step_id == null || !ids.has(l.step_id))
    const parts = st.map((s) => {
      const tail = dueLinesText(
        ls.filter((l) => l.step_id === s.id),
        true,
      )
      return tail ? `${stepTitle(s)} ${when}: ${tail}` : `${stepTitle(s)} ${when}`
    })
    const restText = dueLinesText(rest, true)
    if (restText) parts.push(st.length ? `${restText} ${when === 'today' ? 'due' : 'overdue'}` : `${none}: ${restText}`)
    return parts.length ? parts.join(' · ') : none
  }
  if (steps.length || lines.length) return { text: say(steps, lines, 'today', 'Additions due today'), due: true }
  if (lateSteps.length || lateLines.length) return { text: say(lateSteps, lateLines, 'overdue', 'Additions overdue'), due: true }
  return { text: 'Nothing due today', due: false }
}

/** One line for the screen's stages: "3 of 4 addition days done · 7 readings · 2 pitches · 2 plug dumps · 2 harvests due". */
export function countsText(c: Section['counts']): string {
  const yeast = (done: number, total: number, one: string) => {
    const open = total - done
    return [done ? plural(done, one) : null, open ? `${plural(open, one)} due` : null].filter(Boolean).join(' · ') || null
  }
  return [
    c.addition_days ? `${c.addition_days_done} of ${plural(c.addition_days, 'addition day')} done` : null,
    plural(c.readings, 'reading'),
    c.pitches ? plural(c.pitches, 'pitch', 'pitches') : null,
    yeast(c.plug_dumps_done, c.plug_dumps, 'plug dump'),
    yeast(c.harvests_done, c.harvests, 'harvest'),
  ]
    .filter(Boolean)
    .join(' · ')
}

// ── Typed before D69 (L16) ────────────────────────────────────────────────

const TYPED_LABELS: [keyof PageTyped, string][] = [
  ['actual_og', 'Actual OG'],
  ['actual_fg', 'Actual FG'],
  ['actual_abv', 'Actual ABV'],
  ['actual_volume', 'Actual Volume'],
  ['ferm_start_date', 'Ferm Start Date'],
  ['ferm_end_date', 'Ferm End Date'],
  ['ferm_temp', 'Ferm Temp'],
]

/** Edit Batch's old values, read-only: [["Actual FG", "1.012"], ["Ferm Temp", "66°F"]]; [] with none. */
export function typedRows(typed: PageTyped | undefined): [string, string][] {
  if (!typed) return []
  return TYPED_LABELS.flatMap(([k, label]) => {
    const v = typed[k]
    if (v == null || v === '') return []
    const text = k === 'actual_abv' ? `${Number(v)} %` : k === 'actual_volume' ? `${Number(v)} bbl` : k === 'ferm_temp' ? `${Number(v)}°F` : k.endsWith('_date') ? dateText(String(v)) : String(v)
    return [[label, text] as [string, string]]
  })
}
