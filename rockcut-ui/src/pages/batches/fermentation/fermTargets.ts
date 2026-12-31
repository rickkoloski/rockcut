import type { FermBatchTargets, FermNoExtract, FermOgAddition, FermOgLedger, FermOgRow, FermScreen, FermTargetRow } from '../../../lib/fermentation'
import { abvNowText } from './fermReadings'
import { platoText, sg as toSg, sgText, type GravityUnit } from '../../../lib/gravity'
import type { TargetCell } from '../turn/TargetsTable'
import { bbl, dash, ibuText, pct } from '../turn/targetsText'

// D69 Stop 2 (spec §4.2): the Fermentation screen's Targets rows and the
// closed line. The numbers are the API's; °P or SG by the person's pick.

export function gravity(p: number | null | undefined, unit: GravityUnit): string {
  if (p == null) return dash
  return unit === 'sg' ? sgText(toSg(p)) : platoText(p)
}

/** "turns 1–3", "turns 1, 3": the turns blended into the OG. */
export function turnsText(turns: number[]): string {
  const sorted = [...turns].sort((a, b) => a - b)
  const run = sorted.every((n, i) => i === 0 || n === sorted[i - 1] + 1)
  return run && sorted.length > 1 ? `turns ${sorted[0]}–${sorted[sorted.length - 1]}` : `turns ${sorted.join(', ')}`
}

/** This batch's OG note (§4.2, §7): "measured" for one turn, "turns 1–3" when more than one. */
export function ogNote(b: FermBatchTargets | null | undefined): string | null {
  // Lead decisions 5_2 #1: "—" says why, as on the batch page.
  if (b?.og == null) return b?.og_reason ?? null
  const turns = b.og_turns ?? []
  if (turns.length > 1) return turnsText(turns)
  return b.og_measured ? 'measured' : null
}

const lower = (name: string) => name.charAt(0).toLowerCase() + name.slice(1)

/** DEV fix 3 (gap 1): "molasses day 3 not counted: no extract set" for each checked sugar or fruit with none. */
export function noExtractNote(list: FermNoExtract[] | null | undefined): string | null {
  const xs = list ?? []
  if (xs.length === 0) return null
  return xs.map((a) => `${lower(a.name)}${a.day != null ? ` day ${a.day}` : ''} not counted: no ${a.kind === 'fruit' ? 'Brix' : 'extract'} set`).join(', ')
}

/** This batch's eOG note: what raised it, "+ dextrose day 6" (nothing when it's the OG), and what isn't counted. */
export function eogNote(b: FermBatchTargets | null | undefined): string | null {
  const adds = b?.eog_additions ?? []
  if (b?.eog == null) return null
  const raised = adds.length ? adds.map((a) => `+ ${lower(a.name)}${a.day != null ? ` day ${a.day}` : ''}`).join(', ') : null
  return [raised, noExtractNote(b.eog_no_extract)].filter(Boolean).join(' · ') || null
}

/** DEV fix 3 (gap 11): the Targets ABV note when the stored FG gives another ABV on the eOG now: "now 6.4 %". */
export function abvNowNote(fg: FermScreen['fg']): string | null {
  const t = abvNowText(fg, false)
  return t ? t.replace(/^ABV now/, 'now') : null
}

/** D73 §5.3: where This batch's ABV came from: "recorded", "on latest", or for a calculated one what the FG gives now (null: nothing to say). */
export function abvNote(screen: Pick<FermScreen, 'targets' | 'fg'>): string | null {
  const b = screen.targets?.batch
  if (b?.abv == null) return null
  if (b.abv_source === 'recorded') return 'recorded'
  return b.abv_source === 'latest' ? 'on latest' : abvNowNote(screen.fg)
}

const amountText = (a: FermOgAddition) => (a.amount == null ? '' : `${Number(a.amount).toLocaleString('en-US', { maximumFractionDigits: 2 })} ${a.unit ?? ''} `)

/** The table's rows: Brand target, Recipe expected and This batch. */
export function fermTargetRows(screen: FermScreen, unit: GravityUnit) {
  const t = screen.targets
  const row = (r: FermTargetRow | null | undefined, notes: Partial<Record<string, string | null>> = {}): Record<string, TargetCell> => ({
    og: { text: gravity(r?.og, unit), note: notes.og },
    eog: { text: gravity(r?.eog, unit), note: notes.eog },
    fg: { text: gravity(r?.fg, unit), note: notes.fg },
    abv: { text: pct(r?.abv), note: notes.abv },
    ibu: { text: ibuText(r?.ibu), note: notes.ibu },
    volume: { text: bbl(r?.volume), note: notes.volume },
  })
  const batch = t?.batch
  const latest = batch?.fg != null && batch.fg_latest === true
  const cells = row(batch, {
    og: ogNote(batch),
    eog: eogNote(batch),
    fg: batch?.fg == null ? 'FG not set' : latest ? 'latest · FG not set' : null,
    abv: abvNote(screen),
  })
  return [
    { key: 'brand', label: 'Brand target', short: 'Brand', sub: screen.batch.brand, cells: row(t?.brand) },
    { key: 'recipe', label: 'Recipe expected', short: 'Recipe', sub: screen.batch.recipe, cells: row(t?.recipe) },
    { key: 'batch', label: 'This batch', short: 'This batch', sub: null, cells },
  ]
}

/** One row of the OG ledger's table (§7, Dialogs panel 9): label, when, gravity, volume, extract. */
export interface OgLedgerLine {
  key: string
  label: string
  when: string
  gravity: string
  volume: string
  extract: string
  total: boolean
}

const lbText = (v: number | null | undefined) => (v == null ? dash : `${Math.round(v).toLocaleString('en-US')} lb`)
const whenText = (r: FermOgRow) => (r.date && r.time ? `${Number(r.date.slice(5, 7))}/${Number(r.date.slice(8, 10))} ${r.time}` : '')

/** The ledger's rows in the viewer's unit: each knockout and addition, oldest first, then Blended and (with additions) eOG. */
export function ogLedgerLines(ledger: FermOgLedger, unit: GravityUnit): OgLedgerLine[] {
  const lines: OgLedgerLine[] = ledger.rows.map((r, i) =>
    r.kind === 'turn'
      ? { key: `t${r.turn}`, label: `Turn ${r.turn} knockout`, when: whenText(r), gravity: gravity(r.plato, unit), volume: bbl(r.volume), extract: lbText(r.extract), total: false }
      : {
          key: `a${r.check_id ?? i}`,
          // Lead decisions 5_2 #4: a part's ledger shows its parent's additions from before the split.
          label: `${r.name ?? 'Addition'}${r.amount != null ? ` ${amountText(r as FermOgAddition).trim()}` : ''}${r.before_split ? ' (before the split)' : ''}`,
          when: whenText(r),
          gravity: dash,
          volume: dash,
          extract: lbText(r.extract),
          total: false,
        },
  )
  if (ledger.blend) lines.push({ key: 'blend', label: 'Blended', when: '', gravity: gravity(ledger.blend.plato, unit), volume: bbl(ledger.blend.volume), extract: lbText(ledger.blend.extract), total: true })
  else lines.push({ key: 'blend', label: 'Blended', when: '', gravity: dash, volume: bbl(ledger.volume), extract: dash, total: true })
  if (ledger.eog_row) lines.push({ key: 'eog', label: 'eOG', when: '', gravity: gravity(ledger.eog_row.plato, unit), volume: bbl(ledger.volume), extract: lbText(ledger.eog_row.extract), total: true })
  return lines
}

export const FERM_TARGET_COLS = [
  { key: 'og', label: 'OG' },
  { key: 'eog', label: 'eOG' },
  { key: 'fg', label: 'FG' },
  { key: 'abv', label: 'ABV' },
  { key: 'ibu', label: 'IBU' },
  { key: 'volume', label: 'Volume in FV', short: 'In FV' },
]

/** Closed (the mock): "OG 15.2 °P · eOG 15.6 °P (with 40 lb dextrose) · now 3.0 °P · expected FG 2.4 °P · ABV 6.9% · 29.6 bbl". */
export function fermTargetsLine(screen: FermScreen, unit: GravityUnit): string {
  const b = screen.targets?.batch
  const r = screen.targets?.recipe
  const adds = b?.eog_additions ?? []
  const withText = b?.eog != null && adds.length > 0 ? ` (with ${adds.map((a) => `${amountText(a)}${lower(a.name)}`).join(', ')})` : ''
  const latest = (screen.readings ?? []).filter((x) => x.gravity_plato != null).at(-1)
  return [
    `OG ${gravity(b?.og, unit)}`,
    `eOG ${gravity(b?.eog, unit)}${withText}`,
    ...(latest ? [`now ${gravity(Number(latest.gravity_plato), unit)}`] : []),
    `expected FG ${gravity(r?.fg, unit)}`,
    `ABV ${pct(b?.abv)}${abvNote(screen) ? ` (${abvNote(screen)})` : ''}`,
    bbl(b?.volume),
  ].join(' · ')
}
