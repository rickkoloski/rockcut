import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { bannerText, pickRinging, readLedger, withDismissed, writeLedger } from './useAlarm'
import type { TimerEvent } from '../lib/timers'

// D72 Stop 3 (spec §6.3; L7, L14): the alarm's decisions: what rings, the banner's words, and the once-per-event
// ledger in sessionStorage (stubbed: Vitest runs in node).

const T0 = Date.parse('2026-12-22T16:48:00Z') // 09:48 Denver
const MIN = 60_000
const addition: TimerEvent = { id: 'line:9:due-60s', kind: 'addition', at: T0 + 44 * MIN, text: 'Add Dextrose Dry 20 lb', time: T0 + 45 * MIN }
const boilDone: TimerEvent = { id: 'step:boil:end', kind: 'step_end', at: T0 + 60 * MIN, text: 'Boil done', time: T0 + 60 * MIN }

class MemoryStorage {
  data = new Map<string, string>()
  getItem(k: string) {
    return this.data.get(k) ?? null
  }
  setItem(k: string, v: string) {
    this.data.set(k, v)
  }
}

describe('what rings', () => {
  it('nothing before an event comes due; at its time, the earliest not dismissed', () => {
    expect(pickRinging([addition, boilDone], T0 + 43 * MIN, [], true)).toBeNull()
    expect(pickRinging([addition, boilDone], T0 + 44 * MIN, [], true)).toBe(addition)
    expect(pickRinging([addition, boilDone], T0 + 61 * MIN, [], true)).toBe(addition)
  })
  it('a dismissed event never rings again; the next one does (L7)', () => {
    expect(pickRinging([addition, boilDone], T0 + 50 * MIN, [addition.id], true)).toBeNull()
    expect(pickRinging([addition, boilDone], T0 + 60 * MIN, [addition.id], true)).toBe(boilDone)
  })
  it('the bell off (or the turn not brewing): nothing rings', () => {
    expect(pickRinging([addition], T0 + 50 * MIN, [], false)).toBeNull()
  })
})

describe('the banner', () => {
  it('"Boil done 10:48" and "Add Dextrose Dry 20 lb at 10:33"', () => {
    expect(bannerText(boilDone)).toBe('Boil done 10:48')
    expect(bannerText(addition)).toBe('Add Dextrose Dry 20 lb at 10:33')
  })
})

describe('the ledger (sessionStorage, per screen)', () => {
  const g = globalThis as unknown as { sessionStorage?: MemoryStorage }
  beforeEach(() => {
    g.sessionStorage = new MemoryStorage()
  })
  afterEach(() => {
    delete g.sessionStorage
  })

  it('survives a reload (a new read) and is kept per turn', () => {
    writeLedger('rockcut:turn-alarm:1:1', withDismissed(readLedger('rockcut:turn-alarm:1:1'), addition.id))
    expect(readLedger('rockcut:turn-alarm:1:1')).toEqual([addition.id])
    expect(readLedger('rockcut:turn-alarm:1:2')).toEqual([])
  })
  it('adds an id once; junk reads as empty', () => {
    expect(withDismissed(['a', 'b'], 'a')).toEqual(['b', 'a'])
    g.sessionStorage!.setItem('k', '{not json')
    expect(readLedger('k')).toEqual([])
  })
  it('no sessionStorage (private mode): empty, and writing does nothing', () => {
    delete g.sessionStorage
    expect(readLedger('k')).toEqual([])
    expect(() => writeLedger('k', ['a'])).not.toThrow()
  })
})
