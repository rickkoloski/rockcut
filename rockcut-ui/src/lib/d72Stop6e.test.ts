import { describe, expect, it } from 'vitest'
import { ogText, saltText, srmText } from './brewLogFill'
import type { BrewLog } from './recipes'

// D72 Stop 6e (Matt, 2026-12-23): the Brew Log header's wording and the salts as checked (gap 33).

const header = (over: Partial<BrewLog['header']> = {}) => ({ og: '9.9', eog: '9.9', eog_target: '10.8', srm: '3.1', srm_target: '5.0', ...over }) as BrewLog['header']

describe('§2: the header', () => {
  it('Calc OG & Effective OG: the numbers without °P, on the brand target or none', () => {
    expect(ogText(header())).toBe('9.9  •  9.9 on 10.8 brand target')
    expect(ogText(header({ eog_target: null }))).toBe('9.9  •  9.9, no brand target')
    expect(ogText(header({ og: null, eog: null }))).toBe('')
  })
  it('Calc Color: no "calc" word in the value', () => {
    expect(srmText(header())).toBe('3.1 on 5.0 brand target')
    expect(srmText(header({ srm_target: null }))).toBe('3.1, no brand target')
    expect(srmText(header({ srm: null }))).toBe('')
  })
})

describe('gap 33: a salt cell shows what was checked', () => {
  it('the plan until checked, then the amount (with the plan when they differ)', () => {
    expect(saltText('2.0', undefined)).toBe('2.0')
    expect(saltText('2.0', '2.5')).toBe('2.5 (plan 2.0)')
    expect(saltText('1.35', '1.35')).toBe('1.35')
    expect(saltText(null, '0.5')).toBe('0.5')
    expect(saltText(null, undefined)).toBe('')
  })
})
