import { describe, expect, it } from 'vitest'
import { gravityCell, listTexts } from './batchListValues'
import type { Batch } from './types'

describe('D69 6_1 #1: the list columns', () => {
  const b = { list_values: { og_plato: 14.94, og_sg: 1.061, fg_plato: null, fg_sg: null, abv: null, ferm_start: '2026-12-25' } } as unknown as Batch

  it('shows gravities in the viewer’s unit, blank until known', () => {
    expect(listTexts(b, 'plato')).toEqual({ og: '14.9 °P', fg: '', abv: '', ferm_start: '2026-12-25' })
    expect(listTexts(b, 'sg').og).toBe('1.061')
    expect(gravityCell(3, 1.012, 'sg')).toBe('1.012')
  })

  it('a batch without list values (a single batch read) is blank', () => {
    expect(listTexts({} as Batch, 'plato')).toEqual({ og: '', fg: '', abv: '', ferm_start: '' })
  })
})
