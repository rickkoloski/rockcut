import { describe, expect, it } from 'vitest'
import { firstDrawLocationId } from './locations'

// D67 local QA fixes. Gap 5 / lead decisions 1 item 7: Record movement's
// default location follows the API's one draw order.
const WH = 1
const ON = 2
const COOLER = 3
const lot = (...rows: [number, number][]) => ({
  on_hand_by_location: rows.map(([location_id, q]) => ({ location_id, name: String(location_id), on_hand: String(q) })),
})

describe('gap 5: the draw order for Record movement\'s default location', () => {
  it('ready to use first, even with more in the Warehouse (50 / 10)', () => {
    expect(firstDrawLocationId([lot([WH, 50], [ON, 10])], [ON])).toBe(ON)
  })
  it('a newer On-site lot before an older lot all in the Warehouse', () => {
    expect(firstDrawLocationId([lot([WH, 20]), lot([ON, 6])], [ON])).toBe(ON)
  })
  it('the smaller ready share first; ties the location listed first', () => {
    expect(firstDrawLocationId([lot([WH, 1], [ON, 8], [COOLER, 3])], [ON, COOLER])).toBe(COOLER)
    expect(firstDrawLocationId([lot([WH, 4], [ON, 4])], [WH, ON])).toBe(WH)
  })
  it('nothing ready: the oldest lot, smallest share; no stock: null', () => {
    expect(firstDrawLocationId([lot([WH, 3], [ON, 5]), lot([ON, 1])], [])).toBe(WH)
    expect(firstDrawLocationId([lot([WH, 0])], [ON])).toBeNull()
  })
})
