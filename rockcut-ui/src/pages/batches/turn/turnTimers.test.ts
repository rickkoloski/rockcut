import { describe, expect, it } from 'vitest'
import { lineCountdowns, nextBox, stepBox } from './turnTimers'
import { bellLabel, nextTurnAlarm } from '../../../lib/alarmBell'
import type { TimerStep } from '../../../lib/timers'

// D72 Stop 3 (spec §6.1–§6.3, decisions 7, 20; L6): the words in the two timer boxes, the lines' countdowns, and
// the bell's states.

const MIN = 60_000
const T0 = Date.parse('2026-12-22T16:48:00Z') // boil start 09:48 Denver
const now = T0 + 17 * MIN + 50_000 // 10:05:50
const boil: TimerStep = { kind: 'boil', label: 'Boil', minutes: 60, endsAt: T0 + 60 * MIN, startedAt: T0, over: false }

describe('the step box', () => {
  it('desktop: "BOIL · 60 MIN" over "10:48 · 42:10 left"', () => {
    expect(stepBox(boil, now, false)).toEqual({ label: 'BOIL · 60 MIN', value: '10:48 · 42:10 left', sub: null, over: false })
  })
  it('tablet and phone: the countdown big, "ends 10:48" under it', () => {
    expect(stepBox(boil, now, true)).toEqual({ label: 'BOIL · 60 MIN', value: '42:10 left', sub: 'ends 10:48', over: false })
  })
  it('past the end: "2:10 over", marked over (amber)', () => {
    const later = T0 + 62 * MIN + 10_000
    expect(stepBox({ ...boil, over: true }, later, false)).toMatchObject({ value: '10:48 · 2:10 over', over: true })
    expect(stepBox({ ...boil, over: true }, later, true)).toMatchObject({ value: '2:10 over', over: true })
  })
  it('no step running (L6)', () => {
    expect(stepBox(null, now, false)).toEqual({ label: 'No step running', value: null, sub: null, over: false })
  })
  it('no minutes known: the start time', () => {
    expect(stepBox({ ...boil, minutes: null, endsAt: null }, now, false)).toMatchObject({ label: 'BOIL', value: 'since 09:48' })
  })
})

describe('the NEXT box', () => {
  const next = { label: 'Add Dextrose Dry 20 lb', at: T0 + 45 * MIN }
  it('"NEXT · ADD DEXTROSE DRY 20 LB" over "10:33 · in 27:10", or "in 27:10" with "at 10:33"', () => {
    expect(nextBox(next, now, false)).toEqual({ label: 'NEXT · ADD DEXTROSE DRY 20 LB', value: '10:33 · in 27:10', sub: null, over: false })
    expect(nextBox(next, now, true)).toMatchObject({ value: 'in 27:10', sub: 'at 10:33' })
  })
  it('nothing due: "NEXT · —"', () => {
    expect(nextBox(null, now, true)).toEqual({ label: 'NEXT · —', value: null, sub: null, over: false })
  })
})

describe("the lines' countdowns", () => {
  it('"in 27:10" for a timed unchecked line; "due 10:33" once due; none for checked or untimed lines', () => {
    const line = { id: 5, group: 'boil', use: 'kettle', minutes: '15', name: 'Dextrose Dry', planned: '20', unit: 'lb', checked: false }
    const source = { times: { boil: new Date(T0).toISOString() }, minutes: { boil: 60 }, lines: [line, { ...line, id: 6, checked: true }, { ...line, id: 7, minutes: null }] }
    expect(lineCountdowns(source, now)).toEqual({ '5': 'in 27:10' })
    expect(lineCountdowns(source, T0 + 50 * MIN)).toEqual({ '5': 'due 10:33' })
  })
})

describe('the bell (decision 20)', () => {
  it('cycles alarm → alarm and screen on → off → alarm', () => {
    expect(nextTurnAlarm('off')).toBe('alarm')
    expect(nextTurnAlarm('alarm')).toBe('alarm_wake')
    expect(nextTurnAlarm('alarm_wake')).toBe('off')
  })
  it('names the state; says the screen may sleep where the wake lock is missing or refused', () => {
    expect(bellLabel('off', 'off')).toBe('Alarm off')
    expect(bellLabel('alarm', 'off')).toBe('Alarm on')
    expect(bellLabel('alarm_wake', 'held')).toBe('Alarm on, screen kept on')
    expect(bellLabel('alarm_wake', 'unsupported')).toBe('Alarm on, screen kept on (the screen may sleep on this browser)')
    expect(bellLabel('alarm_wake', 'refused')).toMatch(/may sleep/)
  })
})
