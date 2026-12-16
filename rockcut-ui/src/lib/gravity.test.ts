import { describe, expect, it } from 'vitest'
import { gravityText, parseGravity, plato, sg } from './gravity'
import { weightedAlpha, type ItemLot, type TurnCheck } from './brewDay'
import gravityTable from '../../../rockcut_api/test/fixtures/d66/gravity_table.json'
import alphaFixture from '../../../rockcut_api/test/fixtures/d66/weighted_alpha.json'

// D66 §8 (4987) and §5.6: the API's tables, read from its fixtures, so the
// client's numbers are the server's (ExUnit `d66_readings_test` reads them too).

describe('gravity: one cubic, one table', () => {
  const { rows } = gravityTable as { rows: { sg: number; plato: number }[] }

  it('has the table', () => expect(rows.length).toBeGreaterThanOrEqual(10))

  it.each(rows)('SG $sg ↔ $plato °P', ({ sg: s, plato: p }) => {
    expect(plato(s)).toBeCloseTo(p, 4)
    expect(Math.abs(sg(p) - s)).toBeLessThan(0.00001)
  })

  it('§15: 1.059 SG shows as 14.5 °P', () => {
    expect(gravityText(1.059)).toBe('14.5 °P (1.059)')
  })

  it('reads either unit, stores SG, refuses what the API refuses', () => {
    expect(parseGravity('1.059', 'plato')).toEqual({ sg: 1.059 })
    expect(parseGravity('14.5', 'sg')).toEqual({ sg: Math.round(sg(14.5) * 10000) / 10000 })
    expect(parseGravity('14.5', 'plato')).toEqual({ sg: Math.round(sg(14.5) * 10000) / 10000 })
    expect(parseGravity('', 'plato')).toBeNull()
    expect(parseGravity('abc', 'plato')).toEqual({ error: 'Enter a number.' })
    expect(parseGravity('60', 'plato')).toHaveProperty('error')
  })
})

describe('weightedAlpha agrees with the API on the fixture', () => {
  const f = alphaFixture as {
    lots: { id: number; lot_number: string; alpha: string }[]
    check: { lot_id: number; amount: string }[]
    weighted_alpha: number
  }
  it('H-12 1.4 lb at 12.0 + H-14 0.6 lb at 14.0 = 12.6', () => {
    const lots = f.lots.map((l) => ({ ...l, on_hand: null, product_id: 1, product: null, pack_size: null, pack_name: null })) as ItemLot[]
    const check = {
      lots: f.check.map((c, i) => ({ movement_id: i, lot_id: c.lot_id, lot_number: '', location_id: 1, amount: c.amount })),
    } as unknown as TurnCheck
    expect(weightedAlpha(check, lots)).toBe(f.weighted_alpha)
  })
})
