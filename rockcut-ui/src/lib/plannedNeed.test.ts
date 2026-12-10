import { describe, expect, it } from 'vitest'
import { drawText, needAmount, needDay, needDayText, needTooltip, notCountedText, plannedNeedText, shortText } from './plannedNeed'

describe('D67 planned need sentences', () => {
  it('Planned need: 42 lb over 3 batches', () => {
    expect(plannedNeedText({ total: '42', unit: 'lb', batch_count: 3, batches: [] })).toBe('Planned need: 42 lb over 3 batches')
    expect(plannedNeedText({ total: '1234.5', unit: 'lb', batch_count: 1, batches: [] })).toBe('Planned need: 1,234.5 lb over 1 batch')
  })

  it('days', () => {
    expect(needDay('2027-03-03')).toBe('Mar 3')
    expect(needDayText({ section: 'grist', use: 'mash', use_day: '2027-03-03', turn_day: 1 })).toBe('Brew day · Mar 3')
    expect(needDayText({ section: 'grist', use: 'mash', use_day: '2027-03-04', turn_day: 2 }, true)).toBe('Brew day 2 of 2 · Mar 4')
    expect(needDayText({ section: 'hop_dry', use: null, use_day: '2027-03-10', turn_day: null })).toBe('Dry hop · Mar 10')
    expect(needDayText({ section: 'sugar', use: 'fermenter', use_day: '2027-03-10', turn_day: null })).toBe('Fermenter · Mar 10')
  })

  it('Short with on order beside it; nothing when covered', () => {
    expect(shortText({ short: '0.75', unit: 'lb', on_order: '22' })).toBe('Short 0.75 lb (22 lb on order)')
    expect(shortText({ short: '3', unit: 'each', on_order: null })).toBe('Short 3 each')
    expect(shortText({ short: '0', unit: 'lb', on_order: null })).toBeNull()
  })

  it('draws, reasons, the tooltip', () => {
    expect(drawText({ lot_id: 1, lot_number: 'L-1', location_id: 1, location: 'Warehouse', amount: '4' }, 'lb')).toBe('L-1 · Warehouse 4 lb')
    expect(drawText({ lot_id: 1, lot_number: null, location_id: 1, location: 'On-site', amount: '2' }, 'lb')).toBe('On-site 2 lb')
    expect(notCountedText({ counted: true, reason: null })).toBeNull()
    expect(notCountedText({ counted: false, reason: 'on_parent' })).toMatch(/parent/)
    expect(needTooltip({ has_recipe: true, counted: true, lines: 4, lines_short: 2 })).toBe('Need: 2 lines short')
    expect(needTooltip({ has_recipe: true, counted: true, lines: 4, lines_short: 0 })).toBeNull()
    expect(needAmount('2', null)).toBe('2')
  })
})
