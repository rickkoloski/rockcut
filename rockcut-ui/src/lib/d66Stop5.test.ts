import { describe, expect, it } from 'vitest'
import { amountText, dayText, denverNow, lineTurnText, logMeta, logText, ogText, plain, volumeText, type LogEntry, type PageLineTurn } from './batchPage'
import { fillValues, hopTotal, ibuText, lotText, notesText, stepValues, usedText, yieldText } from './brewLogFill'
import type { BrewLog } from './recipes'

// D66 Stop 5 (spec §9, §10; tasks 4986, 6712): the batch page's and the
// filled Brew Log's wording. Made-up values only.

const turn = (over: Partial<PageLineTurn> = {}): PageLineTurn => ({
  number: 1,
  planned: '315',
  used: null,
  checked: false,
  lots: [],
  skipped: false,
  added: false,
  overridden: false,
  source_needed: null,
  ...over,
})

const note = (over: Partial<LogEntry> = {}): LogEntry => ({
  source: 'note',
  id: 1,
  at: '2026-01-10T21:30:00Z',
  turn: null,
  kind: 'note',
  payload: {},
  text: 'Hot side clean',
  gravity: null,
  temperature: null,
  ph: null,
  by: { id: 3, name: '[TEST] Brewer' },
  device: null,
  date: '2026-01-10',
  time: '14:30',
  ...over,
})

describe('batch page wording', () => {
  it('days, plain numbers, OG and volume (≈ for expected)', () => {
    expect(dayText('2026-03-03')).toBe('Mar 3')
    expect(dayText(null)).toBe('')
    expect(plain('315.000')).toBe('315')
    expect(plain(2.456, 2)).toBe('2.46')
    expect(ogText(14.5, 1.0591)).toBe('14.5 °P (1.059)')
    expect(ogText(14.5, 1.0591, false)).toBe('≈ 14.5 °P (1.059)')
    expect(ogText(null, null)).toBe('—')
    expect(volumeText(7)).toBe('7 bbl')
    expect(volumeText(6.85, false)).toBe('≈ 6.85 bbl')
    expect(amountText('630.0000', 'lb')).toBe('630 lb')
    expect(amountText(null, 'lb')).toBe('—')
  })

  it("a line's turn: checked with its lots, not checked with the plan, skipped, Source needed", () => {
    expect(lineTurnText(turn({ checked: true, used: '315', lots: [{ lot_id: 1, lot_number: 'G-1', amount: '315' }] }), 'lb')).toBe('Turn 1: 315 lb from G-1')
    expect(lineTurnText(turn({ number: 2 }), 'lb')).toBe('Turn 2: not checked yet (plan 315 lb)')
    expect(lineTurnText(turn({ skipped: true }), 'lb')).toBe('Turn 1: skipped')
    expect(lineTurnText(turn({ checked: true, used: '3', source_needed: '1.6', overridden: true }), 'lb')).toBe('Turn 1: 3 lb · Source needed 1.6 lb · changed for this turn')
  })

  it('log rows: a note with its readings, the Denver time and who (4986)', () => {
    expect(logText(note())).toBe('Hot side clean')
    expect(logText(note({ text: 'Checked', gravity: '1.012', ph: '4.4' }))).toBe('Checked · gravity 1.012, pH 4.4')
    expect(logMeta(note())).toBe('Jan 10 14:30 · [TEST] Brewer')
    expect(logMeta(note({ device: 'Brewhouse' }))).toBe('Jan 10 14:30 · [TEST] Brewer · on Brewhouse')
    expect(logText(note({ source: 'turn', turn: 2, kind: 'started', text: null }))).toMatch(/^Turn 2: /)
  })

  it("Add note's defaults are Denver's date and time, winter and summer", () => {
    expect(denverNow(new Date('2026-01-10T21:30:00Z'))).toEqual({ date: '2026-01-10', time: '14:30' })
    expect(denverNow(new Date('2026-07-10T20:30:00Z'))).toEqual({ date: '2026-07-10', time: '14:30' })
    // Just past midnight UTC is still the day before in Denver.
    expect(denverNow(new Date('2026-01-11T03:00:00Z')).date).toBe('2026-01-10')
  })
})

const sheet = (over: Partial<BrewLog> = {}): BrewLog =>
  ({
    header: { notes: 'Whirlfloc at 10', turn: 1, ibu: '30', ibu_target: '32', ibu_actual: null },
    grist: [],
    hops: [],
    additions: [],
    kettle_fill: [3],
    steps: [],
    ...over,
  }) as unknown as BrewLog

describe('the filled Brew Log (6712)', () => {
  it('Yield and efficiency: blank on a recipe-less turn (Matt, LEAD 3)', () => {
    const h = { yield: '7.00 bbl', efficiency: '75.0%' } as BrewLog['header']
    expect(yieldText(h)).toBe('7.00 bbl  •  75.0%')
    expect(yieldText({ ...h, yield: null, efficiency: null })).toBe('')
  })

  it('Lb and Amount: the plan until checked, then used (with the plan when they differ)', () => {
    expect(usedText('315.0', null)).toBe('315.0')
    expect(usedText('315.0', { lb: '315.0' })).toBe('315.0')
    expect(usedText('2.0', { lb: '2.5' })).toBe('2.5 (plan 2.0)')
    expect(usedText('1', { amount: '1.5' }, 'amount')).toBe('1.5 (plan 1)')
  })

  it('Lot: the lots drawn and Source needed; blank before checking', () => {
    expect(lotText(null, null)).toBe('')
    expect(lotText(null, { lot: 'H-12 · 12.0% AA' })).toBe('H-12 · 12.0% AA')
    expect(lotText(null, { lot: 'H-12', source_needed: '0.6' })).toBe('H-12 · Source needed 0.6 lb')
  })

  it('steps: one value or a split box’s two; blanks blank', () => {
    expect(stepValues({ kind: 'reading', label: 'OG / Knockout pH', target: null, split: true, values: ['14.5 °P', null] })).toEqual(['14.5 °P', ''])
    expect(stepValues({ kind: 'time', label: 'Mash-in', target: null, split: false })).toEqual(['', ''])
  })

  it('IBU: the calc, and the actual once hops are checked; the hop total', () => {
    expect(ibuText(sheet().header)).toBe('30 calc on 32 brand target')
    const done = sheet({ recorded: true, header: { ...sheet().header, ibu_actual: '28.4' }, hops: [{ hop: 'Citra', lot: null, lb: '2.0', when: '60 min', recorded: { ibu: '28.4' } }] })
    expect(ibuText(done.header)).toBe('28.4 actual · 30 calc on 32 brand target')
    expect(hopTotal(done)).toBe('28.4')
    expect(hopTotal(sheet())).toBeNull()
  })

  it("notes add the turn's own; kettle fill rows read by bbl", () => {
    expect(notesText(sheet())).toBe('Whirlfloc at 10')
    expect(notesText(sheet({ turn_notes: 'Stuck sparge' }))).toBe('Whirlfloc at 10\n\nTurn 1: Stuck sparge')
    expect(fillValues(sheet({ kettle_fill_values: { '3': [null, null, null, '10.0'] } }), 3)).toEqual(['', '', '', '10.0'])
    expect(fillValues(sheet(), 4)).toEqual(['', '', '', ''])
  })
})
