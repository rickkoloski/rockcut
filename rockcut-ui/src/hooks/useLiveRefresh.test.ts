import { describe, expect, it } from 'vitest'
import { LIVE_REFRESH_MS, countHeld, guarded, refreshInterval } from './useLiveRefresh'

// D72 Stop 1 (spec §9, L11): the live refresh's interval and its edit guard.
describe('refreshInterval', () => {
  it('re-reads every 12 s while live and visible', () => {
    expect(LIVE_REFRESH_MS).toBe(12_000)
    expect(refreshInterval(true, true)).toBe(12_000)
  })
  it('not while hidden, and not when not live (finished or not started)', () => {
    expect(refreshInterval(true, false)).toBe(false)
    expect(refreshInterval(false, true)).toBe(false)
  })
})

describe('the edit guard', () => {
  const a = { v: 1 }
  const b = { v: 2 }
  it('passes the newest data through while nothing holds it', () => {
    expect(guarded(0, b, a)).toBe(b)
  })
  it('keeps what is shown while held; the newest waits', () => {
    expect(guarded(1, b, a)).toBe(a)
    expect(guarded(3, b, a)).toBe(a)
  })
  it('shows the first data even when held (nothing shown yet)', () => {
    expect(guarded(1, b, undefined)).toBe(b)
  })
  it('counts a focused input, an open dialog and a Saving line', () => {
    expect(countHeld(true, false, null, undefined, true)).toBe(2)
    expect(countHeld()).toBe(0)
  })
})
