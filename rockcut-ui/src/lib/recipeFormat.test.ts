import { describe, expect, it } from 'vitest'
import { fmtEfficiency, fmtOne, fmtPlain, fmtVolume, fmtWeight, splitDecimal, typedPlaces } from './recipeFormat'

// D68 §2.18 (Stop 3): the editor's number display.

describe('recipe number display', () => {
  it('volumes: always 2 decimals', () => {
    expect(fmtVolume(7)).toBe('7.00')
    expect(fmtVolume('7.5')).toBe('7.50')
    expect(fmtVolume(7.999698)).toBe('8.00')
    expect(fmtVolume(null)).toBe('')
  })

  it('efficiency: 1 decimal; gravity, IBU and the like: 1', () => {
    expect(fmtEfficiency('75')).toBe('75.0')
    expect(fmtEfficiency(72.5)).toBe('72.5')
    expect(fmtOne(11.878581)).toBe('11.9')
  })

  it('pounds and salt ounces: at least 1 decimal, more when typed', () => {
    expect(fmtWeight('330')).toBe('330.0')
    expect(fmtWeight('0.25')).toBe('0.25')
    expect(fmtWeight('82.5')).toBe('82.5')
    expect(fmtWeight(1.636844, '1.6368')).toBe('1.6368')
    expect(fmtWeight(1.636844)).toBe('1.6368')
    expect(fmtWeight(2, '2')).toBe('2.0')
    expect(typedPlaces('0.12345')).toBe(4)
  })

  it('other amounts as stored; the halves of a decimal-aligned cell', () => {
    expect(fmtPlain('16')).toBe('16')
    expect(fmtPlain(102.363273)).toBe('102.3633')
    expect(splitDecimal('82.5')).toEqual(['82', '.5'])
    expect(splitDecimal('16')).toEqual(['16', ''])
  })
})
