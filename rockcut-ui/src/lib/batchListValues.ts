import type { GridColDef } from '@mui/x-data-grid'
import type { Batch, BatchListValues } from './types'

export type { BatchListValues }
import { abvText, fixedHalfUp, type GravityUnit } from './gravity'

/**
 * D69 lead decisions 6_1 #1 (Matt, 2026-12-25): the Batches list's and the
 * Brewery Dashboard's OG, FG, ABV and Ferm Start from the ledger and Set FG
 * (`list_values`, the typed values from before D69 as the API's fallback),
 * gravities in the viewer's unit, as the batch page. D73 §5.3: ABV is the
 * actual one (recorded, else calculated), and Listed ABV follows it.
 */

export function gravityCell(plato: number | null | undefined, sg: number | null | undefined, unit: GravityUnit): string {
  if (unit === 'sg') return sg == null ? '' : fixedHalfUp(sg, 3)
  return plato == null ? '' : `${fixedHalfUp(plato, 1)} °P`
}

/** The column texts for a row (blank when unknown). */
export function listTexts(b: Batch, unit: GravityUnit): { og: string; fg: string; abv: string; listed_abv: string; ferm_start: string } {
  const v = b.list_values
  return {
    og: gravityCell(v?.og_plato, v?.og_sg, unit),
    fg: gravityCell(v?.fg_plato, v?.fg_sg, unit),
    abv: v?.abv == null ? '' : abvText(v.abv),
    // "Not set" on a packaged batch only; the API's other words are for the batch's own pages.
    listed_abv: v?.listed_abv != null ? abvText(v.listed_abv) : b.status === 'completed' ? (v?.listed_abv_text ?? '') : '',
    ferm_start: v?.ferm_start ?? '',
  }
}

type Key = 'og' | 'fg' | 'abv' | 'listed_abv' | 'ferm_start'
const HEADERS: Record<Key, [string, number]> = { og: ['OG', 90], fg: ['FG', 90], abv: ['Actual ABV', 110], listed_abv: ['Listed ABV', 110], ferm_start: ['Ferm Start', 120] }

/** The grid columns (OG, FG, Actual ABV, Listed ABV, Ferm Start). */
export function listColumns(keys: Key[], unit: GravityUnit): GridColDef[] {
  return keys.map((k) => ({
    field: `list_${k}`,
    headerName: HEADERS[k][0],
    width: HEADERS[k][1],
    valueGetter: (_value: unknown, row: Batch) => listTexts(row, unit)[k],
  }))
}
