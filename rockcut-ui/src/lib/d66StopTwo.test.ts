import { describe, expect, it } from 'vitest'
import { ACTING_IDLE_MS, actingExpired, startActing, touchActing } from './acting'
import {
  TURN_HOLD_IDLE_MS,
  boilOrder,
  checkText,
  eventText,
  lbToSacks,
  num,
  sacksToLb,
  sourceNeededText,
  switchedText,
  turnsForStep,
  weightedAlpha,
  type TurnCheck,
  type TurnLine,
} from './brewDay'
import { notCountedText } from './plannedNeed'

const check = (over: Partial<TurnCheck> = {}): TurnCheck => ({
  id: 1,
  amount: '2.0000',
  unit: 'lb',
  source_needed: '0',
  salt_timing: null,
  checked_at: '2026-12-15T21:32:00Z',
  time: '14:32',
  by: { id: 3, name: 'Ana Brewer' },
  device: null,
  lock_version: 1,
  lots: [{ movement_id: 9, lot_id: 12, lot_number: 'H-12', location_id: 1, amount: '2' }],
  ...over,
})

describe('D66 Stop 2: the turn screen', () => {
  it('shows a check as "✓ 2 lb · H-12 · 14:32 · Ana" (§5.3)', () => {
    expect(checkText(check())).toBe('✓ 2 lb · H-12 · 14:32 · Ana')
    const split = check({ lots: [...check().lots, { movement_id: 10, lot_id: 14, lot_number: 'H-14', location_id: 1, amount: '0.6' }], amount: '2.6' })
    expect(checkText(split)).toBe('✓ 2.6 lb · H-12 + H-14 · 14:32 · Ana')
  })

  it('says Source needed only when something was short (decision 9)', () => {
    expect(sourceNeededText(check())).toBeNull()
    expect(sourceNeededText(check({ source_needed: '8.6000' }))).toBe('Source needed 8.6 lb')
  })

  it('turns sacks + loose into lb and back (grain)', () => {
    expect(sacksToLb('6', '15', '55')).toBe(345)
    expect(sacksToLb('', '15', '55')).toBe(15)
    expect(sacksToLb('2', '0', null)).toBeNull()
    expect(sacksToLb('x', '0', '55')).toBeNull()
    expect(lbToSacks(315, '55')).toEqual({ sacks: 5, loose: 40 })
    expect(lbToSacks(12, null)).toEqual({ sacks: 0, loose: 12 })
  })

  it('names each lot it switched to', () => {
    expect(switchedText([{ lot_id: 14, lot_number: 'H-14', amount: '0.6000' }], 'lb')).toBe('Switched to lot H-14 for 0.6 lb')
    expect(switchedText([], 'lb')).toBeNull()
  })

  it('weights alpha by what each lot gave', () => {
    const c = check({
      amount: '2',
      lots: [
        { movement_id: 1, lot_id: 12, lot_number: 'H-12', location_id: 1, amount: '1.4' },
        { movement_id: 2, lot_id: 14, lot_number: 'H-14', location_id: 1, amount: '0.6' },
      ],
    })
    const lots = [
      { id: 12, lot_number: 'H-12', on_hand: '0', product_id: 1, product: null, pack_size: null, pack_name: null, alpha: '12' },
      { id: 14, lot_number: 'H-14', on_hand: '19.4', product_id: 1, product: null, pack_size: null, pack_name: null, alpha: '14' },
    ]
    expect(weightedAlpha(c, lots)).toBe(12.6)
    expect(weightedAlpha(c, [lots[0]])).toBeNull()
  })

  it('orders boil lines First Wort first, then by minutes left', () => {
    const l = (use: string, minutes: string | null) => ({ use, minutes }) as TurnLine
    const sorted = [l('boil', '15'), l('boil', '60'), l('first_wort', null), l('boil', '30')].sort(boilOrder)
    expect(sorted.map((x) => `${x.use}:${x.minutes}`)).toEqual(['first_wort:null', 'boil:60', 'boil:30', 'boil:15'])
  })

  it('offers each Brew day step its own turns (two-day brews by day_one_turns)', () => {
    expect(turnsForStep(5, [{ id: 5 }], { turns: 3, turns_by_day: [3, 0] })).toEqual([1, 2, 3])
    expect(turnsForStep(5, [{ id: 5 }, { id: 6 }], { turns: 3, turns_by_day: [2, 1] })).toEqual([1, 2])
    expect(turnsForStep(6, [{ id: 5 }, { id: 6 }], { turns: 3, turns_by_day: [2, 1] })).toEqual([3])
    // L8: no recipe, one turn.
    expect(turnsForStep(5, [{ id: 5 }], { turns: null, turns_by_day: null })).toEqual([1])
  })

  it('writes History in plain words', () => {
    const e = (kind: string, payload: Record<string, unknown>) => ({ id: 1, kind, payload, at: '2026-12-15T21:32:00Z', time: '14:32', by: null, device: null })
    expect(eventText(e('handed_over', { from: 'Ana', to: 'Ben' }))).toBe('Handed over from Ana to Ben')
    expect(eventText(e('corrected', { line: 'Pilsner', old: { amount: '345' }, new: { amount: '330', unit: 'lb' } }))).toBe('Changed Pilsner: 345 → 330 lb')
    expect(eventText(e('started', { recipe: 'Recipe A 1.0' }))).toBe('Started turn on Recipe A 1.0')
  })

  // Local QA gap 14: reading keys and line changes in words, never "strike_ph" or "a line".
  it('names every reading key and the changed line', () => {
    const e = (kind: string, payload: Record<string, unknown>) => ({ id: 1, kind, payload, at: '2026-12-15T21:32:00Z', time: '14:32', by: null, device: null })
    expect(eventText(e('reading', { key: 'strike_ph', old: null, new: '5.4', unit: null }))).toBe('Strike pH: 5.4')
    expect(eventText(e('reading', { key: 'preboil_ph', old: null, new: '5.2', unit: null }))).toBe('Pre-boil pH: 5.2')
    expect(eventText(e('reading', { key: 'rest_1', old: null, new: '09:15', unit: null }))).toBe('Rest 1: 09:15')
    expect(eventText(e('reading', { key: 'rest_2_temp', old: null, new: '152', unit: 'f' }))).toBe('Rest 2 temp: 152 °F')
    expect(eventText(e('reading_cleared', { key: 'fill_6_grant_ph', old: '5.3', unit: null }))).toBe('Cleared 6 bbl · Grant pH (was 5.3)')
    expect(eventText(e('reading', { key: 'fill_6_grant_gravity', old: null, new: '1.058', unit: 'sg' }))).toMatch(/^6 bbl · Grant gravity: /)
    expect(eventText(e('changed', { line_id: 3, scope: 'turn', line: 'Cascade T90', text: '2 → 3 lb, Whirlpool' }))).toBe('Changed Cascade T90: 2 → 3 lb, Whirlpool (this turn)')
    expect(eventText(e('changed', { line_id: 3, scope: 'remaining' }))).toBe('Changed a line (all remaining turns)')
  })

  it('shows numbers without trailing zeros', () => {
    expect(num('315.0000')).toBe('315')
    expect(num('0.6000')).toBe('0.6')
    expect(num(null)).toBe('')
  })

  it("names planned need's new reasons", () => {
    expect(notCountedText({ counted: false, reason: 'checked' })).toBe('checked off on brew day')
    expect(notCountedText({ counted: false, reason: 'no_record' })).toBe('not counted (No brew record)')
  })
})

describe('D66 §6.2 (L7): an acting session carries its own idle time', () => {
  it('keeps the task boards at 5 minutes and the turn screen at 30', () => {
    const board = startActing('1111', 'Ana', 0)
    const turn = startActing('1111', 'Ana', 0, TURN_HOLD_IDLE_MS)
    expect(actingExpired(board, ACTING_IDLE_MS)).toBe(true)
    expect(actingExpired(turn, ACTING_IDLE_MS)).toBe(false)
    expect(actingExpired(turn, TURN_HOLD_IDLE_MS)).toBe(true)
    expect(touchActing(turn, TURN_HOLD_IDLE_MS - 1)).toMatchObject({ lastActivity: TURN_HOLD_IDLE_MS - 1, idleMs: TURN_HOLD_IDLE_MS })
    expect(touchActing(turn, TURN_HOLD_IDLE_MS)).toBeNull()
  })
})
