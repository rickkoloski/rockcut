import { describe, expect, it } from 'vitest'
import { checkNumber, RULES } from './cellRules'
import { EMPTY_AMOUNT, maxMessage, parseAmount, smallestMessage } from './amountExpr'

// D68 Stop 7 (gaps 4, 19, 20): the client checks agree with the API's limits.

describe('checkNumber', () => {
  it('minutes: 0–600, one decimal; blank clears', () => {
    expect(checkNumber('', RULES.minutes)).toBeNull()
    expect(checkNumber('60', RULES.minutes)).toBeNull()
    expect(checkNumber('7.5', RULES.minutes)).toBeNull()
    expect(checkNumber('-5', RULES.minutes)).toBe('Minutes run from 0 to 600.')
    expect(checkNumber('601', RULES.minutes)).toBe('Minutes run from 0 to 600.')
    expect(checkNumber('abc', RULES.minutes)).toBe('Use a number, such as 12 or 12.5.')
    expect(checkNumber('1,5', RULES.minutes)).toBe('Use a number, such as 12 or 12.5.')
    expect(checkNumber('7.25', RULES.minutes)).toBe('Use at most 1 decimal.')
  })

  it('day: a whole number 0–365', () => {
    expect(checkNumber('7', RULES.day)).toBeNull()
    expect(checkNumber('-1', RULES.day)).toBe('Day runs from 0 to 365.')
    expect(checkNumber('x', RULES.day)).toBe('Use a number, such as 12 or 12.5.')
    expect(checkNumber('2.5', RULES.day)).toBe('Use a whole number.')
  })

  it('salts: at most 160 oz, 3 decimals', () => {
    expect(checkNumber('160', RULES.saltOz)).toBeNull()
    expect(checkNumber('160.5', RULES.saltOz)).toBe('Use at most 160 oz (10 lb) of a salt in one place.')
    expect(checkNumber('1.2345', RULES.saltOz)).toBe('Use at most 3 decimals.')
  })

  it('a required value refuses blank; above-min refuses the minimum', () => {
    expect(checkNumber('', RULES.yield)).toBe('Enter a number.')
    expect(checkNumber('0', RULES.yield)).toBe('Target yield is more than 0 and at most 100 bbl.')
  })
})

describe('amounts (gaps 3, 19, 20)', () => {
  it('limits and the smallest, as Recipes.Amount', () => {
    expect(parseAmount('10000', 'lb')).toEqual({ ok: true, value: '10000' })
    expect(parseAmount('10001', 'lb')).toEqual({ ok: false, error: maxMessage('lb') })
    expect(maxMessage('lb')).toBe('Use at most 10,000 lb on one line.')
    expect(parseAmount('100000 x 100000', 'lb')).toEqual({ ok: false, error: 'Use at most 10,000 lb on one line.' })
    expect(parseAmount('160001', 'oz')).toEqual({ ok: false, error: 'Use at most 160,000 oz on one line.' })
    expect(parseAmount('0.00001', 'lb')).toEqual({ ok: false, error: smallestMessage('lb') })
    expect(smallestMessage('lb')).toBe('The smallest amount is 0.0001 lb.')
    expect(parseAmount('0.00005', 'lb')).toEqual({ ok: true, value: '0.0001' })
    expect(EMPTY_AMOUNT).toBe('Enter an amount. To remove the line, use ✕.')
  })
})

describe('recipeError (gap 4)', () => {
  it("words a field's lowercase refusal as a plain sentence", async () => {
    const { recipeError } = await import('./recipes')
    const err = (errors: Record<string, string[]>) => ({ response: { status: 422, data: { errors } } })
    expect(recipeError(err({ minutes: ['must be between 0 and 600'] }), () => 'x')).toBe('Minutes must be between 0 and 600.')
    expect(recipeError(err({ day: ['is invalid'] }), () => 'x')).toBe('Day is invalid.')
    expect(recipeError(err({ base: ['Version 1.0 is published. Make a new draft to change it.'] }), () => 'x')).toBe('Version 1.0 is published. Make a new draft to change it.')
  })

  it('shows a base sentence alone, as written, even when it starts with a name (D69 QA fix 1, GAP 3)', async () => {
    const { recipeError } = await import('./recipes')
    const err = (errors: Record<string, string[]>) => ({ response: { status: 422, data: { errors } } })
    const sentence = '[TEST-TEMP] Hop A T90 Pellet is already checked on day 3. To record more, use its ⋮ → Correct amount, lot, or time added…'
    expect(recipeError(err({ base: [sentence] }), () => 'x')).toBe(sentence)
  })
})
