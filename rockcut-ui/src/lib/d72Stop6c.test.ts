import { describe, expect, it } from 'vitest'
import { scaledSplit } from './brewDay'
import { usedText } from './brewLogFill'

// D72 Stop 6c: local QA recheck 2 gaps.

const check = (amount: string, unit: string, parts: [number, string, number][]) => ({
  amount,
  unit,
  lots: parts.map(([lot_id, amount, movement_id]) => ({ lot_id, lot_number: `L${lot_id}`, amount, movement_id, location_id: 1 })),
})
const shares = (c: ReturnType<typeof check>, amount: string) => scaledSplit(c, amount)?.map((s) => [s.lot_id, s.amount])

describe('gap 25: an amount-only correction keeps the split, scaled (the API’s scaled_split)', () => {
  it("QA's two splits", () => {
    expect(shares(check('1', 'lb', [[1, '0.3', 10], [2, '0.7', 11]]), '1.1')).toEqual([[1, 0.33], [2, 0.77]])
    expect(shares(check('1', 'lb', [[1, '0.49', 10], [2, '0.51', 11]]), '1.2')).toEqual([[1, 0.59], [2, 0.61]])
  })
  it('rounds to 2 places with the rest on the first lot drawn most', () => {
    expect(shares(check('1', 'lb', [[1, '0.3334', 10], [2, '0.3333', 11], [3, '0.3333', 12]]), '2')).toEqual([[1, 0.66], [2, 0.67], [3, 0.67]])
    expect(shares(check('1.5', 'lb', [[1, '1', 10], [2, '0.5', 11]]), '1.1')).toEqual([[1, 0.73], [2, 0.37]])
  })
  it('one lot in two places is one share; counted units are whole', () => {
    expect(shares(check('6', 'pitchables', [[1, '2', 10], [1, '1', 11], [2, '3', 12]]), '4')).toEqual([[1, 2], [2, 2]])
  })
  it('what was Source needed scales too', () => {
    expect(shares(check('1', 'lb', [[1, '0.2', 10], [2, '0.3', 11]]), '2')).toEqual([[1, 0.4], [2, 0.6]])
  })
  it('one lot, or no number: null', () => {
    expect(scaledSplit(check('1', 'lb', [[1, '1', 10]]), '2')).toBeNull()
    expect(scaledSplit(check('1', 'lb', [[1, '0.5', 10], [2, '0.5', 11]]), 'x')).toBeNull()
  })
})

describe('gaps 21 and 23: grouped Brew Log words are compared as numbers', () => {
  it('a line used as planned at 1,000 or more prints once, without "(plan …)"', () => {
    expect(usedText('1,250.0', { lb: '1,250.0' } as never)).toBe('1,250.0')
    expect(usedText('12,500.0', { lb: '12,500.0' } as never)).toBe('12,500.0')
    expect(usedText('1,250.0', { lb: '390.0' } as never)).toBe('390.0 (plan 1,250.0)')
  })
})
