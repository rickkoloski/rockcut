import { describe, expect, it } from 'vitest'
import { drawLocationIds, drawOrderHelp } from './locations'

// D66 Stop 0 (6899): Record movement's default location, named in the draw
// order (`Locations.draw_order/5`), and the help that says what it does.
const WH = 1
const ON = 2
const lot = (...rows: [number, number][]) => ({
  on_hand_by_location: rows.map(([location_id, q]) => ({ location_id, name: String(location_id), on_hand: String(q) })),
})

describe('6899: the draw order, every location in turn', () => {
  it('ready in both: both, the smaller share of the oldest lot first', () => {
    expect(drawLocationIds([lot([WH, 20], [ON, 6])], [WH, ON])).toEqual([ON, WH])
  })
  it('ready locations before the rest, even for a newer lot', () => {
    expect(drawLocationIds([lot([WH, 20]), lot([ON, 6])], [ON])).toEqual([ON, WH])
  })
  it('one location: one; no stock: none', () => {
    expect(drawLocationIds([lot([WH, 3]), lot([WH, 4])], [])).toEqual([WH])
    expect(drawLocationIds([lot([WH, 0])], [WH])).toEqual([])
  })
  it('the help names the rule, not "the most first"', () => {
    expect(drawOrderHelp('oldest')).toBe('Takes from locations ready to use first, then the oldest lot, and within a lot the smaller share first.')
    // A hop's lots go in use order (D63): never "oldest".
    expect(drawOrderHelp('use')).toBe('Takes from locations ready to use first, then the next lot in use order, and within a lot the smaller share first.')
    expect(drawOrderHelp('lot')).toBe('Takes from locations ready to use first, and the smaller share first.')
  })
})
