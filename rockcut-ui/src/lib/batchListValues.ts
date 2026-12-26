import type { GridColDef } from '@mui/x-data-grid'
import type { Batch, BatchListValues } from './types'

export type { BatchListValues }
import { fixedHalfUp, type GravityUnit } from './gravity'

/**
 * D69 lead decisions 6_1 #1 (Matt, 2026-12-25): the Batches list's and the
 * Brewery Dashboard's OG, FG, ABV and Ferm Start from the ledger and Set FG
 * (`list_values`, the typed values from before D69 as the API's fallback),
 * gravities in the viewer's unit, as the batch page.
 */

export function gravityCell(plato: number | null | undefined, sg: number | null | undefined, unit: GravityUnit): string {
  if (unit === 'sg') return sg == null ? '' : fixedHalfUp(sg, 3)
  return plato == null ? '' : `${fixedHalfUp(plato, 1)} °P`
}

/** The column texts for a row (blank when unknown). */
export function listTexts(b: Batch, unit: GravityUnit): { og: string; fg: string; abv: string; ferm_start: string } {
  const v = b.list_values
  return {
    og: gravityCell(v?.og_plato, v?.og_sg, unit),
    fg: gravityCell(v?.fg_plato, v?.fg_sg, unit),
    abv: v?.abv == null ? '' : `${v.abv.toFixed(1)} %`,
    ferm_start: v?.ferm_start ?? '',
  }
}

type Key = 'og' | 'fg' | 'abv' | 'ferm_start'
const HEADERS: Record<Key, [string, number]> = { og: ['OG', 90], fg: ['FG', 90], abv: ['ABV', 90], ferm_start: ['Ferm Start', 120] }

/** The grid columns (the same names as before D69: OG, FG, ABV, Ferm Start). */
export function listColumns(keys: Key[], unit: GravityUnit): GridColDef[] {
  return keys.map((k) => ({
    field: `list_${k}`,
    headerName: HEADERS[k][0],
    width: HEADERS[k][1],
    valueGetter: (_value: unknown, row: Batch) => listTexts(row, unit)[k],
  }))
}
