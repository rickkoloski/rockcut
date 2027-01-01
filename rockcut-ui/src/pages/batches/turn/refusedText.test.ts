import { describe, expect, it } from 'vitest'
import type { ItemLot } from '../../../lib/brewDay'
import { changedByOther, typedCheck, typedReading, withTyped } from './refusedText'

// D73 Stop 7b (gap 7): what the row says was typed here.

const brewed = '2027-01-07'
const next = '2027-01-08'
const lots = [
  { id: 4, lot_number: 'H-12' },
  { id: 5, lot_number: 'H-13' },
] as ItemLot[]

describe('typedReading', () => {
  const time = { kind: 'time', unit: 'time' } as unknown as Parameters<typeof typedReading>[0]
  const row = (kind: string, unit: string) => ({ kind, unit }) as unknown as Parameters<typeof typedReading>[0]

  it('times: with the day when it is the next one', () => {
    expect(typedReading(time, { at: '23:50', day: brewed }, brewed)).toBe('You entered 23:50.')
    expect(typedReading(time, { at: '00:05', day: next }, brewed)).toBe('You entered Fri 1/8 00:05.')
    expect(typedReading(time, { at: 'now' }, brewed)).toBe('You pressed Now.')
    expect(typedReading(time, null, brewed)).toBe('You cleared it.')
  })

  it('other readings, with their unit', () => {
    expect(typedReading(row('gravity', 'gravity'), { value: '12.5', unit: 'plato' }, brewed)).toBe('You entered 12.5 °P.')
    expect(typedReading(row('gravity', 'gravity'), { value: '1.050', unit: 'sg' }, brewed)).toBe('You entered 1.050 SG.')
    expect(typedReading(row('ph', 'ph'), { value: '5.45' }, brewed)).toBe('You entered 5.45.')
    expect(typedReading(row('number', 'f'), { value: '152' }, brewed)).toBe('You entered 152 °F.')
  })
})

describe('typedCheck', () => {
  it('the amount, the lot, and Added at', () => {
    expect(typedCheck({}, '2 lb', lots, brewed)).toBe('You entered 2 lb.')
    expect(typedCheck({ lot_id: 4, added_at: '10:20' }, '2 lb', lots, brewed)).toBe('You entered 2 lb, lot H-12, added at 10:20.')
    expect(typedCheck({ lots: [{ lot_id: 5, amount: '2' }], added_at: '00:10', added_day: next }, '2 lb', lots, brewed)).toBe('You entered 2 lb, lot H-13, added at Fri 1/8 00:10.')
    expect(typedCheck({ lots: [{ lot_id: 4, amount: '1.5' }, { lot_id: 5, amount: '0.5' }] }, '2 lb', lots, brewed)).toBe('You entered 2 lb, lots H-12 1.5 + H-13 0.5.')
  })
})

describe('the refusal', () => {
  it("only someone else's change of the same thing goes to the row", () => {
    expect(changedByOther({ status: 409, code: 'stale_reading' })).toBe(true)
    expect(changedByOther({ status: 409, code: 'stale_turn' })).toBe(false)
    expect(changedByOther({ status: 422 })).toBe(false)
  })

  it('the reason, then what was typed', () => {
    expect(withTyped('Jake changed this reading at 10:40', 'You entered 5.45.')).toBe('Jake changed this reading at 10:40. You entered 5.45.')
    expect(withTyped('It changed.', null)).toBe('It changed.')
  })
})
