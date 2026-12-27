import { describe, expect, it } from 'vitest'
import { warningHeadline, warningNote, warningSince, warningsOn } from './boardWarnings'
import type { BoardWarning } from './types'

// D69 Stop 7 (spec §10): the warning card's words, from the mock's two cards.

const short: BoardWarning = {
  key: 'ingredient_short:58:h5:T90 Pellet',
  kind: 'ingredient_short',
  day: '2026-12-24',
  use_day: '2026-12-25',
  since: null,
  batch_id: 58,
  number: '#58',
  brand: 'Enos Pils',
  use: 'brew_day',
  text: 'Citra T90 Pellet short 4 lb',
  note: '#58 Enos Pils: Citra T90 Pellet short 4 lb on Dec 25',
  fix: {
    type: 'short',
    item: 'h5:T90 Pellet',
    name: 'Citra T90 Pellet',
    type_key: 'hops',
    product_id: 9,
    short: '4',
    unit: 'lb',
    use_day: '2026-12-25',
    on_order_packs: 0,
    lines: [],
  },
  planned: true,
}

const notReady: BoardWarning = {
  ...short,
  key: 'not_ready_to_use:57:hops:2026-12-23',
  kind: 'not_ready_to_use',
  day: '2026-12-23',
  use_day: '2026-12-23',
  since: '2026-12-22',
  batch_id: 57,
  number: '#57',
  brand: 'Crusher',
  use: 'dry_hop',
  text: 'Mosaic T90 Pellet not On-site',
  note: '#57 Crusher: dry hop day Dec 23 — 4 lb Mosaic T90 Pellet in the Warehouse, not ready to use (lot MO-24-03)',
  fix: { type: 'not_ready', type_key: 'hops', use_day: '2026-12-23', moves: [] },
  planned: false,
}

describe('warningHeadline', () => {
  it('says the use day from the card’s own day', () => {
    expect(warningHeadline(short)).toBe('#58 brews tomorrow')
    expect(warningHeadline({ ...short, day: '2026-12-25' })).toBe('#58 brews today')
    expect(warningHeadline({ ...short, day: '2026-12-27' })).toBe('#58 brew day was Fri 12/25')
    expect(warningHeadline(notReady)).toBe('#57 dry hop today')
    expect(warningHeadline({ ...notReady, day: '2026-12-22' })).toBe('#57 dry hop tomorrow')
    expect(warningHeadline({ ...notReady, day: '2026-12-26' })).toBe('#57 dry hop was Wed 12/23')
    expect(warningHeadline({ ...notReady, use: 'fermenter' })).toBe('#57 addition today')
  })

  it('names an unscheduled batch by its brand', () => {
    expect(warningHeadline({ ...short, number: null })).toBe('Enos Pils brews tomorrow')
    expect(warningHeadline({ ...short, number: null, brand: null })).toBe('A batch brews tomorrow')
  })
})

describe('warningSince and warningNote', () => {
  it('“Showing since” only once it moved', () => {
    expect(warningSince(short)).toBeNull()
    expect(warningSince(notReady)).toBe('Showing since Tue 12/22')
  })

  it('the note: the kind, the flag’s sentence, since, what clears it', () => {
    expect(warningNote(short)).toEqual([
      'Short',
      short.note,
      'Clears itself when stock covers it (order received, substitute used).',
    ])
    expect(warningNote(notReady)).toEqual([
      'Not ready to use',
      notReady.note,
      'Showing since Tue 12/22.',
      'Clears itself when the lot is moved.',
    ])
  })
})

describe('warningsOn', () => {
  it('the day’s cards; a planned batch’s hidden with Show planned batches off', () => {
    const all = [short, notReady]
    expect(warningsOn(all, '2026-12-24', true)).toEqual([short])
    expect(warningsOn(all, '2026-12-24', false)).toEqual([])
    expect(warningsOn(all, '2026-12-23', false)).toEqual([notReady])
    expect(warningsOn(undefined, '2026-12-23', true)).toEqual([])
  })
})
