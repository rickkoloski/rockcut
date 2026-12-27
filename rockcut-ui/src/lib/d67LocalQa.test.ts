import { describe, expect, it } from 'vitest'
import { firstDrawLocationId } from './locations'
import { currentVersionOf } from './batchRecipe'
import { retireUsedText } from './recipes'
import { priceHelp, startLines } from './purchasing'
import { filterBatches, parseBatchFilter } from './batchFilter'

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

describe('gap 10: a batch on a retired recipe, and Retire naming its batches', () => {
  it('the batch keeps its version as the current value, marked retired, with its yield', () => {
    expect(currentVersionOf({ recipe_version_id: 7, recipe_name: 'Recipe B', recipe_version_label: '1.2', recipe_retired: true, target_yield_bbl: 7 })).toEqual({
      versionId: 7,
      label: 'Recipe B 1.2 (retired)',
      targetYield: 7,
    })
    expect(currentVersionOf({ recipe_version_id: null })).toBeNull()
  })
  it('Retire names the planned batches, Oxford comma', () => {
    expect(retireUsedText(['P7', 'P8', 'X3'])).toBe('Used by P7, P8, and X3: they keep this recipe until you change them.')
    expect(retireUsedText(['P7'])).toBe('Used by P7: it keeps this recipe until you change it.')
    expect(retireUsedText([])).toBeNull()
  })
})

describe('gap 4: Add to an order without a price', () => {
  let k = 0
  const key = () => k++
  const order = { lines: [{ id: 9, offer_id: 5, packs_ordered: 1, price_per_pack: '100.00' }] }

  it('reopened on the same offer: the packs added, the saved $100 kept', () => {
    const lines = startLines(order, undefined, { offerId: 5, packs: 1, price: null }, key)
    expect(lines.map((l) => [l.offerId, l.packs, l.price])).toEqual([[5, '2', '100']])
  })
  it('another offer with no current price: a new line, its price empty; the saved line keeps $100', () => {
    const lines = startLines(order, undefined, { offerId: 6, packs: 1, price: null }, key)
    expect(lines.map((l) => [l.offerId, l.packs, l.price])).toEqual([
      [5, '1', '100'],
      [6, '1', ''],
    ])
  })
  it('says why Save waits', () => {
    expect(priceHelp({ current_price: null }, '')).toBe('No current price: enter a price for this line')
    expect(priceHelp({ current_price: { price_per_pack: '9' } }, '')).toBe('Enter a price for this line')
    expect(priceHelp({ current_price: null }, '100')).toBe('No current price')
    expect(priceHelp(undefined, '')).toBeUndefined()
  })
})

// Gap 13: the Dashboard's cards and the Batches list's filter use one rule.
describe('gap 13: the Batches list filter', () => {
  const rows = ['planned', 'brewing', 'fermenting', 'conditioning', 'completed', 'completed', 'dumped'].map((status, id) => ({ id, status }))
  it('active is every batch not completed or dumped; completed is only those', () => {
    expect(filterBatches(rows, 'active').map((b) => b.status)).toEqual(['planned', 'brewing', 'fermenting', 'conditioning'])
    expect(filterBatches(rows, 'completed')).toHaveLength(2)
    expect(filterBatches(rows, '')).toHaveLength(7)
  })
  it('reads ?status=, anything else is all', () => {
    expect(parseBatchFilter('active')).toBe('active')
    expect(parseBatchFilter('completed')).toBe('completed')
    expect(parseBatchFilter('bogus')).toBe('')
    expect(parseBatchFilter(null)).toBe('')
  })
})
