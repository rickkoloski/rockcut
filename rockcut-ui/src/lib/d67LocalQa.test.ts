import { describe, expect, it } from 'vitest'
import { firstDrawLocationId } from './locations'
import { currentVersionOf } from './batchRecipe'
import { retireUsedText } from './recipes'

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
