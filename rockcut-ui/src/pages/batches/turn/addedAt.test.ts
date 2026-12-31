import { describe, expect, it } from 'vitest'
import { addedBody, asksWhenAdded, checkOffHelp, dayNeedsTime, plannedStart, pressDay } from './addedAt'

// D73 Stop 2 (spec §4.4): Added at's rules and the Check off dialog's words.
const [D1, D2] = ['2026-12-29', '2026-12-30']

describe('a day with no time', () => {
  it('waits only for a day the person pressed', () => {
    expect(dayNeedsTime(null, '')).toBe(false)
    expect(dayNeedsTime(D1, '')).toBe(true)
    expect(dayNeedsTime(D1, '  ')).toBe(true)
    expect(dayNeedsTime(D1, '10:20')).toBe(false)
  })
  it('pressed again, the day is cleared; the other day moves it; with a time typed it stays', () => {
    expect(pressDay(null, D1, '')).toBe(D1)
    expect(pressDay(D1, D1, '')).toBe(null)
    expect(pressDay(D1, D2, '')).toBe(D2)
    expect(pressDay(D1, D1, '10:20')).toBe(D1)
  })
  it('a check sends the time with the day shown; left blank, neither', () => {
    expect(addedBody(' 10:20 ', D2)).toEqual({ added_at: '10:20', added_day: D2 })
    expect(addedBody('10:20', null)).toEqual({ added_at: '10:20' })
    expect(addedBody('', D2)).toEqual({})
  })
})

describe('the Check off dialog', () => {
  const boil = { group: 'boil' as const, use: 'boil', minutes: '30' }
  const flame = { group: 'flame_out' as const, use: 'flame_out', minutes: null }
  it('is for boil and flame out lines, not First Wort, the mash, or the whirlpool', () => {
    expect([boil, { ...boil, use: 'kettle' }, flame].every(asksWhenAdded)).toBe(true)
    expect([{ ...boil, use: 'first_wort' }, { ...boil, group: 'mash' as const }, { ...boil, group: 'whirlpool' as const, use: 'hop_stand' }].some(asksWhenAdded)).toBe(false)
  })
  it('starts from the planned time and its day in Denver', () => {
    expect(plannedStart('2026-12-30T07:20:00Z')).toEqual({ text: '00:20', day: D2 })
    expect(plannedStart(null)).toEqual({ text: '', day: null })
  })
  it('says where the time comes from, or what to do with none', () => {
    expect(checkOffHelp(boil, true, true)).toBe('Filled in with its planned time: 30 min left in the boil.')
    expect(checkOffHelp(flame, true, true)).toBe('Filled in with its planned time: at flame out.')
    expect(checkOffHelp(boil, false, false)).toBe("Boil has no time yet. Enter when it went in, or leave it empty to use the recipe's minutes.")
    expect(checkOffHelp(flame, false, false)).toBe('Boil has no time yet. Enter when it went in, or leave it empty.')
    // Boil has one, but the line has no minutes, or its planned time isn't one the turn can have.
    expect(checkOffHelp({ ...boil, use: 'kettle', minutes: null }, false, true)).toBe('It has no planned time. Enter when it went in, or leave it empty.')
  })
})
