import { describe, expect, it } from 'vitest'
import type { TurnScreen } from '../../../lib/brewDay'
import { pinsKeyOf, pinsOf, pinTurn } from './livePins'

// D72 Stop 6a gap 9 (§9, L11): a refresh applies everything but the reading
// being typed in and what is Saving / Not saved.

const r = (key: string, lock: number, value: string) => ({ key, value, lock_version: lock })
const l = (key: string, checked: boolean) => ({ key, check: checked ? { id: 1 } : null })

const screen = (over: Record<string, unknown>) =>
  ({ readings: {}, lines: [], salts: [], yeast: { pitches: [] }, turn: { status: 'in_progress' }, ...over }) as unknown as TurnScreen

describe('pinsOf', () => {
  it('the focused reading, and each reading, line, salt part or pitch not saved', () => {
    const p = pinsOf({ 'reading:og': { state: 'saving' }, 'line:3': { state: 'failed' }, 'salt:1:mash': { state: 'saving' }, 'line:4': { state: 'saved' }, pitch: { state: 'saving' } }, 'strike_temp')
    expect([...p.readings].sort()).toEqual(['og', 'strike_temp'])
    expect([...p.lines].sort()).toEqual(['line:3', 'salt:1:mash'])
    expect(p.pitch).toBe(true)
    expect(pinsKeyOf(pinsOf({}, null))).toBe('||')
  })
})

describe('pinTurn', () => {
  const shown = screen({
    readings: { strike_temp: r('strike_temp', 1, '160'), strike_ph: r('strike_ph', 1, '5.2') },
    lines: [l('line:1', false), l('line:2', false)],
    yeast: { pitches: [] },
  })
  const newest = screen({
    readings: { strike_temp: r('strike_temp', 2, '170'), strike_ph: r('strike_ph', 2, '5.31') },
    lines: [l('line:1', true), l('line:2', true)],
    yeast: { pitches: [{ id: 9 }] },
  })

  it('nothing pinned: the newest whole', () => {
    expect(pinTurn(newest, shown, pinsOf({}, null))).toBe(newest)
  })

  it("the focused reading keeps what was shown (its lock_version too); the rest is the newest (another person's check shows)", () => {
    const out = pinTurn(newest, shown, pinsOf({}, 'strike_temp'))
    expect(out.readings.strike_temp).toBe(shown.readings.strike_temp)
    expect(out.readings.strike_ph).toBe(newest.readings.strike_ph)
    expect(out.lines.map((x) => !!x.check)).toEqual([true, true])
    expect(out.yeast).toBe(newest.yeast)
  })

  it('a Saving line and a pitch in flight keep what was shown', () => {
    const out = pinTurn(newest, shown, pinsOf({ 'line:2': { state: 'saving' }, pitch: { state: 'failed' } }, null))
    expect(out.lines.map((x) => !!x.check)).toEqual([true, false])
    expect(out.yeast).toBe(shown.yeast)
  })

  it('a focused reading that was empty stays empty when someone else records it', () => {
    const out = pinTurn(screen({ readings: { og: r('og', 1, '1.05') } }), screen({ readings: {} }), pinsOf({}, 'og'))
    expect(out.readings.og).toBeUndefined()
  })
})
