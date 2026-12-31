import { describe, expect, it } from 'vitest'
import { gravityCell, listColumns, listTexts } from './batchListValues'
import type { Batch } from './types'

describe('D69 6_1 #1: the list columns', () => {
  const b = { list_values: { og_plato: 14.94, og_sg: 1.061, fg_plato: null, fg_sg: null, abv: null, ferm_start: '2026-12-25' } } as unknown as Batch

  it('shows gravities in the viewer’s unit, blank until known', () => {
    expect(listTexts(b, 'plato')).toEqual({ og: '14.9 °P', fg: '', abv: '', listed_abv: '', ferm_start: '2026-12-25' })
    expect(listTexts(b, 'sg').og).toBe('1.061')
    expect(gravityCell(3, 1.012, 'sg')).toBe('1.012')
  })

  it('a batch without list values (a single batch read) is blank', () => {
    expect(listTexts({} as Batch, 'plato')).toEqual({ og: '', fg: '', abv: '', listed_abv: '', ferm_start: '' })
  })

  it('D73 §5.3: Actual ABV, then Listed ABV; "Not set" only once packaged', () => {
    expect(listColumns(['og', 'fg', 'abv', 'listed_abv', 'ferm_start'], 'plato').map((c) => c.headerName)).toEqual(['OG', 'FG', 'Actual ABV', 'Listed ABV', 'Ferm Start'])
    const at = (status: string, v: object) => {
      const t = listTexts({ status, list_values: v } as unknown as Batch, 'plato')
      return [t.abv, t.listed_abv]
    }
    expect(at('fermenting', { abv: 5.5, listed_abv: 5.2, listed_abv_flag: 'Actual is 0.5 over target. Listed at 5.2%.' })).toEqual(['5.5 %', '5.2 %'])
    expect(at('completed', { abv: null, listed_abv: null, listed_abv_text: 'Not set' })).toEqual(['', 'Not set'])
    expect(at('fermenting', { abv: null, listed_abv: null, listed_abv_text: 'Not set until the ABV is known' })).toEqual(['', ''])
    expect(at('dumped', { abv: 5.5, listed_abv: null, listed_abv_text: null })).toEqual(['5.5 %', ''])
  })
})
