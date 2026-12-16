import { describe, expect, it } from 'vitest'
import { PLATO_REFUSAL, SG_REFUSAL, gravityText, parseGravity, plato, sg } from './gravity'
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

  // Matt (Stop 3): the toggle decides; nothing guesses the unit.
  it('in °P every number is °P: 1.0, 1.05 and 14.25 accepted; 1.059 and 1.050 refused with "switch to SG"', () => {
    expect(parseGravity('14.5', 'plato')).toEqual({ sg: Math.round(sg(14.5) * 10000) / 10000 })
    expect(parseGravity('1.0', 'plato')).toEqual({ sg: Math.round(sg(1) * 10000) / 10000 })
    expect(parseGravity('-13.5', 'plato')).toHaveProperty('sg')
    expect(parseGravity('43.9', 'plato')).toHaveProperty('sg')
    // Matt: up to two decimals as typed.
    expect(parseGravity('14.25', 'plato')).toEqual({ sg: Math.round(sg(14.25) * 10000) / 10000 })
    expect(parseGravity('1.05', 'plato')).toEqual({ sg: Math.round(sg(1.05) * 10000) / 10000 })
    for (const bad of ['1.059', '1.050', '14.255', '44', '-14', '60']) expect(parseGravity(bad, 'plato'), bad).toEqual({ error: PLATO_REFUSAL })
    expect(PLATO_REFUSAL).toContain('switch to SG')
  })

  it('in SG every number is SG: 1.059 accepted, 14.5 refused with "switch to °P"', () => {
    expect(parseGravity('1.059', 'sg')).toEqual({ sg: 1.059 })
    expect(parseGravity('0.950', 'sg')).toEqual({ sg: 0.95 })
    expect(parseGravity('1.2', 'sg')).toEqual({ sg: 1.2 })
    for (const bad of ['14.5', '1.3', '0.9', '1.0']) {
      if (bad === '1.0') expect(parseGravity(bad, 'sg')).toEqual({ sg: 1 })
      else expect(parseGravity(bad, 'sg'), bad).toEqual({ error: SG_REFUSAL })
    }
    expect(SG_REFUSAL).toContain('switch to °P')
  })

  it('empty is nothing; text is refused', () => {
    expect(parseGravity('', 'plato')).toBeNull()
    expect(parseGravity('abc', 'sg')).toEqual({ error: 'Enter a number.' })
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
