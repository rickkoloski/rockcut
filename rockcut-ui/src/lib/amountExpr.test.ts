import { describe, expect, it } from 'vitest'
import { BAD_AMOUNT, NEGATIVE_AMOUNT, parseAmount } from './amountExpr'

// D68 Stop 3 (lead decisions 5): every case in `RockcutApi.Recipes.Amount`'s
// moduledoc table and `amount_test.exs`, so the editor's preview and the
// API agree.

describe('amountExpr: the API parser table', () => {
  const ok: [string, string, string | null, string | null][] = [
    ['55', 'lb', null, '55'],
    ['55 x 1.5', 'lb', null, '82.5'],
    ['55 X 1.5', 'lb', null, '82.5'],
    ['55 × 1.5', 'lb', null, '82.5'],
    ['55*1.5', 'lb', null, '82.5'],
    [' 55x1.5 ', 'lb', null, '82.5'],
    ['(10 + 5) / 2', 'lb', null, '7.5'],
    ['10 − 2', 'lb', null, '8'],
    ['10 - 2', 'lb', null, '8'],
    ['.5', 'lb', null, '0.5'],
    ['2 + 3 x 4', 'lb', null, '14'],
    ['55 / 7', 'lb', null, '7.8571'],
    ['0', 'lb', null, '0'],
    ['8 oz', 'lb', null, '0.5'],
    ['2 x 8 oz', 'lb', null, '1'],
    ['8 OZ', 'lb', null, '0.5'],
    ['100 g', 'lb', null, '0.2205'],
    ['1 kg', 'lb', null, '2.2046'],
    ['1 lb', 'oz', null, '16'],
    ['2 lbs', 'lb', null, '2'],
    ['250 mL', 'L', null, '0.25'],
    ['1 L', 'mL', null, '1000'],
    ['16 fl oz', 'mL', null, '473.1765'],
    ['3 tablets', 'each', 'tablets', '3'],
    ['2 bricks', 'each', 'bricks', '2'],
    ['10 g', 'g', null, '10'],
  ]

  it.each(ok)('%s on a %s line → %s', (text, unit, label, want) => {
    expect(parseAmount(text, unit, label)).toEqual({ ok: true, value: want })
  })

  it('a blank clears', () => {
    for (const t of ['', '   ', null, undefined]) expect(parseAmount(t, 'lb')).toEqual({ ok: true, value: null })
  })

  const bad: [string, string][] = [
    ['5 x', 'lb'],
    ['abc', 'lb'],
    ['1,5', 'lb'],
    ['2 lb', 'each'],
    ['3 tablets', 'lb'],
    ['8 mL', 'lb'],
    ['1 lb', 'mL'],
    ['5 / 0', 'lb'],
    ['(5', 'lb'],
    ['5)', 'lb'],
    ['5 furlongs', 'lb'],
    ['x 5', 'lb'],
    ['5 5', 'lb'],
    ['1e3', 'lb'],
    ['5.', 'lb'],
  ]

  it.each(bad)('%s on a %s line is refused', (text, unit) => {
    expect(parseAmount(text, unit)).toEqual({ ok: false, error: BAD_AMOUNT })
  })

  it('negatives are refused with their own sentence', () => {
    for (const t of ['-5', '2 - 5', '−1 oz']) expect(parseAmount(t, 'lb')).toEqual({ ok: false, error: NEGATIVE_AMOUNT })
  })
})
