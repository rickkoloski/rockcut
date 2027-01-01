import { describe, expect, it } from 'vitest'
import fixture from '../../../rockcut_api/test/fixtures/turn_times.json'
import { anchorTime, brewedLaterText, dayLabel, emptyDay, guessDay, instantOf, lineStage, nowOn, pickerOn, previousTime, retypedDay, saltStage, turnTimeText, type TurnClock } from './turnTimes'

// D73 Stop 1: the picker's guess, on the cases the API's `TurnTimes` runs
// (`d73_turn_times_test.exs`). Only the day is the screen's to work out: the
// API refuses a time or a day that isn't allowed.

type Case = {
  name: string
  keys?: string[]
  line?: { group?: string; use?: string | null; salt_part?: string }
  timing?: string | null
  brew_date: string
  started_at: string | null
  times: Record<string, string>
  at: string
  day: string | null
  now: string
  expect: { day?: string; at?: string; error?: string }
}

const cases = fixture.cases as unknown as Case[]

const clockOf = (c: Case): TurnClock => {
  const d = new Date(`${c.brew_date}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 1)
  return {
    days: [c.brew_date, d.toISOString().slice(0, 10)],
    startedAt: c.started_at ? Date.parse(c.started_at) : null,
    times: Object.fromEntries(Object.entries(c.times).map(([k, v]) => [k, Date.parse(v)])),
    now: Date.parse(c.now),
  }
}

const anchorsOf = (c: Case, k: TurnClock): (number | null)[] => {
  if (c.keys) return c.keys.map((key) => previousTime(key, k.times))
  const line = c.line!
  return [anchorTime(line.salt_part ? saltStage(line.salt_part, c.timing) : lineStage({ group: line.group!, use: line.use ?? null }), k.times)]
}

describe('the day rule (the shared cases)', () => {
  it.each(cases.map((c) => [c.name, c] as const))('%s', (_name, c) => {
    const k = clockOf(c)
    for (const anchor of anchorsOf(c, k)) {
      const day = c.day ?? guessDay(k, anchor, c.at)
      if (c.expect.error === 'format') expect(day).toBeNull()
      // Refused as a future time: the guess is the brew date, never a day nobody would expect.
      else if (c.expect.error === 'future' && !c.day) expect(day).toBe(c.brew_date)
      else if (!c.expect.error) {
        expect(day).toBe(c.expect.day)
        expect(instantOf(day!, c.at.padStart(5, '0'))).toBe(Date.parse(c.expect.at!))
      }
    }
  })
})

describe('the picker', () => {
  const k = (now: string, over: Partial<TurnClock> = {}): TurnClock => ({ days: ['2027-01-07', '2027-01-08'], startedAt: null, times: {}, now: Date.parse(now), ...over })

  it('shows from midnight after the brew date (Colorado), not before; Now goes after the second day', () => {
    expect([pickerOn(k('2027-01-07T23:59:59-07:00')), nowOn(k('2027-01-07T23:59:59-07:00'))]).toEqual([false, true])
    expect([pickerOn(k('2027-01-08T00:00:00-07:00')), nowOn(k('2027-01-08T00:00:00-07:00'))]).toEqual([true, true])
    expect([pickerOn(k('2027-01-09T00:00:00-07:00')), nowOn(k('2027-01-09T00:00:00-07:00'))]).toEqual([true, false])
    // Not started: no days, no picker.
    expect(pickerOn(k('2027-01-09T00:00:00-07:00', { days: [] }))).toBe(false)
  })

  it("an empty time shows today when it's the turn's, else the step before's day, else the brew date", () => {
    const boil = Date.parse('2027-01-08T00:10:00-07:00')
    expect(emptyDay(k('2027-01-08T00:55:00-07:00'), null)).toBe('2027-01-08')
    expect(emptyDay(k('2027-01-10T09:00:00-07:00'), boil)).toBe('2027-01-08')
    expect(emptyDay(k('2027-01-10T09:00:00-07:00'), null)).toBe('2027-01-07')
  })

  it('the words', () => {
    expect(dayLabel('2027-01-08')).toBe('Fri 1/8')
    // Finished and entered later: the Colorado day Start was pressed (still 12/31 there).
    expect(brewedLaterText('2026-12-29', '2027-01-01T05:30:00Z')).toBe('Brewed Tue 12/29 · entered Thu 12/31')
    expect(turnTimeText('00:50', '2027-01-08', '2027-01-07')).toBe('Fri 1/8 00:50')
    expect(turnTimeText('23:50', '2027-01-07', '2027-01-07')).toBe('23:50')
    expect(turnTimeText('23:50', null, null)).toBe('23:50')
    expect(turnTimeText(null, '2027-01-08', '2027-01-07')).toBe('')
  })
})

// D73 Stop 7b (gap 2).
describe('a saved time retyped', () => {
  const k: TurnClock = { days: ['2027-01-07', '2027-01-08'], startedAt: null, times: {}, now: Date.parse('2027-01-08T12:00:00-07:00') }
  const at = (d: string) => Date.parse(`${d}:00-07:00`)
  const noon = at('2027-01-07T12:00')

  it('a day that differs from the guess for its own time was picked: it stays', () => {
    expect(guessDay(k, noon, '00:10')).toBe('2027-01-07')
    expect(retypedDay(k, noon, { time: '00:10', day: '2027-01-08' }, '00:20')).toBe('2027-01-08')
  })

  it('a day that is the guess for its own time is guessed again', () => {
    const late = at('2027-01-07T22:50')
    expect(retypedDay(k, late, { time: '23:50', day: '2027-01-07' }, '00:10')).toBe('2027-01-08')
    expect(retypedDay(k, late, { time: '00:10', day: '2027-01-08' }, '23:50')).toBe('2027-01-07')
  })

  it('a picked day the new time is still ahead of on is guessed again', () => {
    expect(retypedDay(k, noon, { time: '00:10', day: '2027-01-08' }, '23:50')).toBe('2027-01-07')
  })

  it('nothing saved, or not a time yet: as guessDay', () => {
    expect(retypedDay(k, noon, { time: null, day: null }, '00:20')).toBe('2027-01-07')
    expect(retypedDay(k, noon, { time: '00:10', day: '2027-01-08' }, '00:')).toBeNull()
  })
})
