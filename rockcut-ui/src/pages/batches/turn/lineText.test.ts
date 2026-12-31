import { describe, expect, it } from 'vitest'
import type { TurnCheck, TurnLine } from '../../../lib/brewDay'
import { checkedText, hopDetail, lineWhen } from './lineText'
import { ADD_PRESETS } from './stages'

// D72 Stop 2 (spec §4.4, §5.2): the line row's words.
const line = (over: Partial<TurnLine> = {}): TurnLine => ({
  key: 'line:1', id: 1, version_line_id: null, group: 'boil', section: 'hop_brew_day', use: 'boil', minutes: '60', day: null, name: 'Columbus T90 Pellet',
  item: 'hop:1:T90 Pellet', product_id: null, ingredient_id: 1, form: 'T90 Pellet', unit: 'lb', planned: '1.5', amount_text: '1.5', skipped: false, added_on_brew_day: false,
  overridden: [], preferred_lot_id: null, expected_lot_id: null, pack_size: null, pack_name: null, bittering: false, check: null, ...over,
})
const check = (over: Partial<TurnCheck> = {}): TurnCheck => ({
  id: 1, amount: '1.5', unit: 'lb', source_needed: '0', salt_timing: null, checked_at: '', time: '09:52', added_time: '09:50', by: { id: 1, name: 'Ana Brewer' }, device: null, lock_version: 1, lots: [], ...over,
})

describe('lineWhen', () => {
  it('a boil addition: its minutes; grist, First Wort, whirlpool and the pitch: the use', () => {
    expect(lineWhen(line())).toBe('60 min')
    expect(lineWhen(line({ section: 'grist', group: 'mash', use: 'mash', minutes: null }))).toBe('Grist')
    expect(lineWhen(line({ use: 'first_wort', minutes: null }))).toBe('First Wort')
    expect(lineWhen(line({ use: 'whirlpool', group: 'whirlpool', minutes: '20' }))).toBe('Whirlpool')
    expect(lineWhen(line({ section: 'yeast', group: 'pitch', use: null, minutes: null }))).toBe('Pitch')
  })
})

describe('hopDetail (§5.2)', () => {
  const hop = { ibu: 17.84, alpha: 15.1, per_lb: 12, planned_ibu: 18.2, checked: true, minutes_actual: 58, flame_out: false }
  it('a checked boil hop: Added, minutes to flame out, IBU and the plan', () => {
    expect(hopDetail(line({ check: check() }), hop)).toBe('Added 09:50 · 58 min to flame out · 17.8 IBU (plan 18.2)')
  })
  it('First Wort: the boil minutes', () => {
    expect(hopDetail(line({ use: 'first_wort', minutes: null, check: check() }), { ...hop, minutes_actual: 60 })).toBe('Added 09:50 · 60 min boil · 17.8 IBU (plan 18.2)')
  })
  it('D69 Stop 0 (option B): checked before the boil times are known: the scheduled minutes, IBU and the plan', () => {
    const early = { ...hop, ibu: 21, planned_ibu: 16.8, minutes_actual: null }
    expect(hopDetail(line({ check: check() }), early)).toBe('Boil · 60 min · 21 IBU (plan 16.8)')
    expect(hopDetail(line({ use: 'first_wort', minutes: null, check: check() }), early)).toBe('First Wort · 21 IBU (plan 16.8)')
    // Once the times are known: the full form, unchanged.
    expect(hopDetail(line({ check: check({ added_time: '16:21' }) }), { ...early, minutes_actual: 58.7 })).toBe('Added 16:21 · 58.7 min to flame out · 21 IBU (plan 16.8)')
    // Unchecked: unchanged.
    expect(hopDetail(line(), { ...early, checked: false })).toBe('Boil · 60 min · planned 1.5 lb')
  })
  it('unchecked, or whirlpool: the use, the minutes and the plan', () => {
    expect(hopDetail(line(), { ...hop, checked: false, minutes_actual: null })).toBe('Boil · 60 min · planned 1.5 lb')
    expect(hopDetail(line({ use: 'whirlpool', minutes: '20', check: check() }), { ...hop, minutes_actual: null })).toBe('Whirlpool · 20 min · planned 1.5 lb · 17.8 IBU')
  })
})

describe('checkedText', () => {
  it('"✓ Added 09:50 · Ana", with the device', () => {
    expect(checkedText(check())).toBe('✓ Added 09:50 · Ana')
    expect(checkedText(check({ device: 'Brewhouse' }))).toBe('✓ Added 09:50 · Ana · on Brewhouse')
    expect(checkedText(check({ added_time: undefined }))).toBe('✓ Added 09:52 · Ana')
  })

  it('D73: the day after the brew date is named, on both texts; the brew date is not', () => {
    const hop = { ibu: 17.8, alpha: 12, per_lb: 1, planned_ibu: 18.2, checked: true, minutes_actual: 58, flame_out: true }
    const late = check({ added_time: '00:20', added_date: '2027-01-08' })
    expect(checkedText(late, '2027-01-07')).toBe('✓ Added Fri 1/8 00:20 · Ana')
    expect(hopDetail(line({ check: late }), hop, '2027-01-07')).toBe('Added Fri 1/8 00:20 · 58 min to flame out · 17.8 IBU (plan 18.2)')
    expect(checkedText(late, '2027-01-08')).toBe('✓ Added 00:20 · Ana')
  })
})

describe('no Added at (D73 §4.4, a turn entered later)', () => {
  const none = check({ added_at: null, added_time: null, added_date: null, time: '14:05' })
  const hop = { ibu: 17.8, alpha: 12, per_lb: 1, planned_ibu: 17.8, checked: true, minutes_actual: null, flame_out: true }
  it('the row: the brew date and no time, never when it was checked', () => {
    expect(checkedText(none, '2026-12-29')).toBe('✓ Tue 12/29 · Ana')
    expect(checkedText({ ...none, device: 'Brewhouse' }, '2026-12-29')).toBe('✓ Tue 12/29 · Ana · on Brewhouse')
    expect(checkedText(none)).toBe('✓ Checked · Ana')
  })
  it("the detail: a boil hop on the recipe's minutes; First Wort the boil's length, with no \"Added\"", () => {
    expect(hopDetail(line({ check: none }), hop, '2026-12-29')).toBe('Boil · 60 min · 17.8 IBU (plan 17.8)')
    expect(hopDetail(line({ use: 'first_wort', minutes: null, check: none }), { ...hop, minutes_actual: 60 }, '2026-12-29')).toBe('60 min boil · 17.8 IBU (plan 17.8)')
  })
})

describe('ADD_PRESETS (decision 11)', () => {
  it('each work stage opens Add line with its section and use', () => {
    expect(ADD_PRESETS.mash).toMatchObject({ section: 'grist', use: 'mash' })
    expect(ADD_PRESETS.lauter).toMatchObject({ section: 'salt', saltTiming: 'kettle_fill' }) // Stop 3: lead decision 4
    expect(ADD_PRESETS.boil).toMatchObject({ section: 'hop_brew_day', use: 'boil' })
    expect(ADD_PRESETS.post_boil).toMatchObject({ section: 'hop_brew_day', use: 'whirlpool' })
  })
})
