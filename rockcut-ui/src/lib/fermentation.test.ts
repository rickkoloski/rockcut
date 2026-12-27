import { describe, expect, it } from 'vitest'
import { linesMovingText, noAmount, notReady, openLineText, type OpenLine } from './fermentation'

const line = (over: Partial<OpenLine> = {}): OpenLine => ({
  key: 'dry_hop:7:hop-1-T90',
  name: 'Citra T90 Pellet',
  amount: '6',
  unit: 'lb',
  kind: 'dry_hop',
  recipe_day: 7,
  short: '0',
  draws: [{ lot_number: 'CT-24-02', location: 'Warehouse', ready: true, amount: '6' }],
  ...over,
})

describe('D69 Stop 1: lines on the Gantt', () => {
  it('says where a moved step takes its lines', () => {
    const steps = [{ id: 5, name: 'FDH', new_due_on: '2027-03-11' }]
    expect(linesMovingText([{ step_id: 5, count: 3, noun: 'hop', brew_on: '2027-03-02' }], steps)).toBe("FDH's 3 hops move to day 9")
    expect(linesMovingText([{ step_id: 5, count: 1, noun: 'addition', brew_on: '2027-03-02' }], steps)).toBe("FDH's 1 addition moves to day 9")
    expect(linesMovingText([{ step_id: 6, count: 2, noun: 'hop', brew_on: null }], steps)).toBeNull()
    expect(linesMovingText(undefined, steps)).toBeNull()
  })

  it('reads an open line with its lots and Source needed', () => {
    expect(openLineText(line())).toBe('Citra T90 Pellet 6 lb · CT-24-02 (Warehouse)')
    const two = line({
      short: '1.5',
      draws: [
        { lot_number: 'CT-24-01', location: null, ready: true, amount: '3' },
        { lot_number: 'CT-24-02', location: 'On-site', ready: false, amount: '1.5' },
      ],
    })
    expect(openLineText(two)).toBe('Citra T90 Pellet 6 lb · CT-24-01 + CT-24-02 (On-site) · Source needed 1.5 lb')
    expect(notReady([line(), two])).toEqual([two])
    expect(noAmount([line({ amount: null }), line()])).toHaveLength(1)
  })
})
