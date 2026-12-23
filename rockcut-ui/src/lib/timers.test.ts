import { describe, expect, it } from 'vitest'
import { boilEnd, clockTime, computeTimers, countdown, dueAt, type TimerInput, type TimerLine } from './timers'

// D72 Stop 3 (spec §6.1, §6.2; L6): timers.ts with a fake clock (`now` is a parameter).

const MIN = 60_000
// 2026-12-22 09:48 Denver (UTC−7) = 16:48 UTC.
const T0 = Date.parse('2026-12-22T16:48:00Z')
const at = (minutes: number) => new Date(T0 + minutes * MIN).toISOString()

const MINUTES = { mash: 45, vorlauf: 15, lauter: 90, boil: 60, whirlpool: 20, whirl_rest: 20 }

const line = (over: Partial<TimerLine> = {}): TimerLine => ({
  id: 1,
  group: 'boil',
  use: 'boil',
  minutes: '15',
  name: 'Dextrose Dry',
  planned: '20',
  unit: 'lb',
  checked: false,
  ...over,
})

const input = (times: TimerInput['times'], now: number, lines: TimerLine[] = [], minutes: TimerInput['minutes'] = MINUTES): TimerInput => ({ times, minutes, lines, now })

describe('the step timer', () => {
  it.each([
    ['mash', 'Mash rest', { mash_in: at(0) }, 45],
    ['vorlauf', 'Vorlauf', { mash_in: at(-60), vorlauf: at(0) }, 15],
    ['lauter', 'Lauter', { vorlauf: at(-20), lauter_start: at(0) }, 90],
    ['boil', 'Boil', { lauter_end: at(-5), boil: at(0) }, 60],
    ['whirlpool', 'Whirlpool', { boil: at(-70), flame_out: at(-5), whirlpool: at(0) }, 20],
    ['whirl_rest', 'Whirl rest', { whirlpool: at(-20), whirl_rest: at(0) }, 20],
  ] as const)('%s: the latest started step, its minutes and end', (kind, label, times, minutes) => {
    const { step } = computeTimers(input(times, T0 + 10 * MIN))
    expect(step).toMatchObject({ kind, label, minutes, endsAt: T0 + minutes * MIN, over: false })
  })

  it('boil running: "BOIL · 60 MIN", ends 10:48 (Denver), 42:10 left', () => {
    const now = T0 + 17 * MIN + 50_000
    const { step } = computeTimers(input({ boil: at(0) }, now))
    expect(step!.endsAt).toBe(T0 + 60 * MIN)
    expect(clockTime(step!.endsAt!)).toBe('10:48')
    expect(countdown(step!.endsAt! - now)).toBe('42:10')
  })

  it('past its end the step is over (2:10 over) until its end is recorded', () => {
    const now = T0 + 62 * MIN + 10_000
    const { step } = computeTimers(input({ boil: at(0) }, now))
    expect(step).toMatchObject({ kind: 'boil', over: true })
    expect(countdown(now - step!.endsAt!)).toBe('2:10')
  })

  it('a recorded end: no step running (L6)', () => {
    expect(computeTimers(input({ boil: at(0), flame_out: at(58) }, T0 + 59 * MIN)).step).toBeNull()
    expect(computeTimers(input({ lauter_start: at(0), lauter_end: at(80) }, T0 + 85 * MIN)).step).toBeNull()
  })

  it('the next step started ends the one before it', () => {
    const { step } = computeTimers(input({ mash_in: at(-60), vorlauf: at(-5), lauter_start: at(0) }, T0 + MIN))
    expect(step!.kind).toBe('lauter')
  })

  it('nothing started: no step, no NEXT, no events', () => {
    expect(computeTimers(input({}, T0))).toEqual({ step: null, next: null, events: [] })
  })

  it('a step with no minutes known has no end and is never over', () => {
    const { step, events } = computeTimers(input({ boil: at(0) }, T0 + 500 * MIN, [], { boil: null }))
    expect(step).toMatchObject({ kind: 'boil', endsAt: null, over: false })
    expect(events).toEqual([])
  })
})

describe('boil end (pinned with the API: d72_added_at_test "the timers\' clock")', () => {
  it("boil end: start + the boil's minutes, or flame out", () => {
    expect(boilEnd({ boil: '2026-12-22T16:00:00Z' }, 60)).toBe(Date.parse('2026-12-22T17:00:00Z'))
    expect(boilEnd({ boil: '2026-12-22T16:00:00Z', flame_out: '2026-12-22T16:55:00Z' }, 60)).toBe(Date.parse('2026-12-22T16:55:00Z'))
    expect(boilEnd({}, 60)).toBeNull()
  })
})

describe('NEXT', () => {
  it('the next unchecked boil addition: boil start + boil minutes − its minutes', () => {
    // A 15-minute addition in a 60-minute boil is due 45 minutes in.
    const { next } = computeTimers(input({ boil: at(0) }, T0 + 18 * MIN, [line()]))
    expect(next).toEqual({ label: 'Add Dextrose Dry 20 lb', at: T0 + 45 * MIN })
    expect(countdown(next!.at - (T0 + 18 * MIN))).toBe('27:00')
  })

  it('a checked line drops out of NEXT; the step’s end (the next step) comes next', () => {
    const { next } = computeTimers(input({ boil: at(0) }, T0 + 18 * MIN, [line({ checked: true })]))
    expect(next).toEqual({ label: 'Start whirlpool', at: T0 + 60 * MIN })
  })

  it('a flame out line is due at the boil’s end (before the next step at the same time)', () => {
    const fo = line({ id: 2, group: 'flame_out', use: 'flame_out', minutes: null, name: 'Hop A T90 Pellet', planned: '2' })
    const { next, events } = computeTimers(input({ boil: at(0) }, T0 + 50 * MIN, [fo]))
    expect(next).toEqual({ label: 'Add Hop A T90 Pellet 2 lb', at: T0 + 60 * MIN })
    expect(events.map((e) => e.id)).toEqual(['line:2:due-60s', 'step:boil:end'])
    expect(dueAt(fo, input({ boil: at(0), flame_out: at(55) }, 0))).toBe(T0 + 55 * MIN)
  })

  it('an addition already due isn’t NEXT; the earliest one still ahead is', () => {
    const early = line({ id: 3, minutes: '50', name: 'Hop A' })
    const late = line({ id: 4, minutes: '10', name: 'Hop B', planned: '1.5' })
    const { next } = computeTimers(input({ boil: at(0) }, T0 + 20 * MIN, [early, late]))
    expect(next!.label).toBe('Add Hop B 1.5 lb')
  })

  // D72 Stop 6a gap 3: QA recorded flame out with boil additions left; they kept counting down.
  it('after flame out, boil additions stop counting down: no due time, no event, not NEXT', () => {
    const late = line({ id: 5, minutes: '10', name: 'Hop B', planned: '1.5' })
    const fo = line({ id: 6, group: 'flame_out', use: 'flame_out', minutes: null, name: 'Hop A T90 Pellet', planned: '2' })
    const times = { boil: at(0), flame_out: at(30) }
    const now = T0 + 31 * MIN
    expect(dueAt(late, input(times, now))).toBeNull()
    const { next, events } = computeTimers(input(times, now, [late, fo]))
    expect(next).toBeNull()
    expect(events.map((e) => e.id)).toEqual(['line:6:due-60s'])
  })

  it('no boil started: additions have no due time; nothing due shows no NEXT', () => {
    expect(computeTimers(input({ lauter_start: at(0), lauter_end: at(80) }, T0 + 85 * MIN, [line()])).next).toBeNull()
  })

  it('First Wort, whirlpool and unscheduled lines are never due', () => {
    for (const l of [line({ use: 'first_wort', minutes: null }), line({ group: 'whirlpool', use: 'whirlpool', minutes: '20' }), line({ minutes: null })]) {
      expect(dueAt(l, input({ boil: at(0) }, T0))).toBeNull()
    }
  })
})

describe('events (the alarm)', () => {
  it('stable ids: the step’s end and each addition 60 s before it is due', () => {
    const { events } = computeTimers(input({ boil: at(0) }, T0 + MIN, [line({ id: 9 })]))
    expect(events).toEqual([
      { id: 'line:9:due-60s', kind: 'addition', at: T0 + 44 * MIN, text: 'Add Dextrose Dry 20 lb', time: T0 + 45 * MIN },
      { id: 'step:boil:end', kind: 'step_end', at: T0 + 60 * MIN, text: 'Boil done', time: T0 + 60 * MIN },
    ])
    // The same turn a second later: the same ids (the ledger matches them).
    expect(computeTimers(input({ boil: at(0) }, T0 + MIN + 1000, [line({ id: 9 })])).events.map((e) => e.id)).toEqual(['line:9:due-60s', 'step:boil:end'])
  })

  it('a checked line has no event', () => {
    expect(computeTimers(input({ boil: at(0) }, T0, [line({ checked: true })])).events.map((e) => e.id)).toEqual(['step:boil:end'])
  })
})

describe('countdown', () => {
  it('m:ss, h:mm:ss, never negative', () => {
    expect(countdown(42 * MIN + 10_500)).toBe('42:10')
    expect(countdown(62 * MIN)).toBe('1:02:00')
    expect(countdown(-5)).toBe('0:00')
  })
})
