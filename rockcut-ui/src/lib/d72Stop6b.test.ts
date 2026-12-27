import { describe, expect, it } from 'vitest'
import { num, numEntry } from './brewDay'
import { amountText, plain } from './batchPage'

// D72 Stop 6b: local QA recheck 1 gaps.

describe('gap 17: numbers on the turn screen and batch page are grouped', () => {
  it('num groups thousands and keeps its places', () => {
    expect(num(2610)).toBe('2,610')
    expect(num('3000')).toBe('3,000')
    expect(num(1234.567, 2)).toBe('1,234.57')
    expect(num(0.6)).toBe('0.6')
    expect(num(315)).toBe('315')
    expect(num(-1500.5, 1)).toBe('-1,500.5')
  })
  it("a field's text isn't grouped (numEntry), so it reads back as typed", () => {
    expect(numEntry(2610)).toBe('2610')
    expect(numEntry('1.5000', 4)).toBe('1.5')
  })
  it("the batch page's numbers are grouped", () => {
    expect(plain(2610.5, 1)).toBe('2,610.5')
    expect(amountText('3000', 'lb')).toBe('3,000 lb')
  })
})
