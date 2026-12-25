import type { FermScreen, FermTargetRow } from '../../../lib/fermentation'
import { platoText, sg as toSg, sgText, type GravityUnit } from '../../../lib/gravity'
import type { TargetCell } from '../turn/TargetsTable'
import { bbl, dash, ibuText, pct } from '../turn/targetsText'

// D69 Stop 2 (spec §4.2): the Fermentation screen's Targets rows and the
// closed line. The numbers are the API's; °P or SG by the person's pick.

export function gravity(p: number | null | undefined, unit: GravityUnit): string {
  if (p == null) return dash
  return unit === 'sg' ? sgText(toSg(p)) : platoText(p)
}

/** The table's rows: Brand target, Recipe expected and This batch (eOG, FG and ABV wait for Stops 3 and 5). */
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
  return [
    { key: 'brand', label: 'Brand target', short: 'Brand', sub: screen.batch.brand, cells: row(t?.brand) },
    { key: 'recipe', label: 'Recipe expected', short: 'Recipe', sub: screen.batch.recipe, cells: row(t?.recipe) },
    {
      key: 'batch',
      label: 'This batch',
      short: 'This batch',
      sub: null,
      cells: row(batch, { og: batch?.og != null && batch.og_measured ? 'measured' : null, fg: batch?.fg == null ? 'FG not set' : null }),
    },
  ]
}

export const FERM_TARGET_COLS = [
  { key: 'og', label: 'OG' },
  { key: 'eog', label: 'eOG' },
  { key: 'fg', label: 'FG' },
  { key: 'abv', label: 'ABV' },
  { key: 'ibu', label: 'IBU' },
  { key: 'volume', label: 'Volume in FV', short: 'In FV' },
]

/** Closed: "OG 15.2 °P · eOG — · FG — · ABV — · 29.6 bbl". */
export function fermTargetsLine(screen: FermScreen, unit: GravityUnit): string {
  const b = screen.targets?.batch
  const r = screen.targets?.recipe
  return [`OG ${gravity(b?.og, unit)}`, `eOG ${gravity(b?.eog, unit)}`, `expected FG ${gravity(r?.fg, unit)}`, `ABV ${pct(b?.abv)}`, `In FV ${bbl(b?.volume)}`].join(' · ')
}

