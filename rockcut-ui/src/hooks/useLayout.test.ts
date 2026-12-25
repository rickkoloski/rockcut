import { describe, expect, it } from 'vitest'
import { DESKTOP_MIN, PHONE_MAX, layoutFor } from './useLayout'

// D72 Stop 1 (spec §4.1, L1): the layout by width only, at the edges.
describe('layoutFor', () => {
  it('is the phone layout under 600 px', () => {
    expect(PHONE_MAX).toBe(600)
    expect(layoutFor(360)).toBe('phone')
    expect(layoutFor(599)).toBe('phone')
  })
  it('is the tablet layout from 600 px up to DESKTOP_MIN', () => {
    expect(layoutFor(600)).toBe('tablet')
    expect(layoutFor(1280)).toBe('tablet')
    expect(layoutFor(DESKTOP_MIN - 1)).toBe('tablet')
  })
  it('is the desktop layout from DESKTOP_MIN', () => {
    expect(DESKTOP_MIN).toBe(1300)
    expect(layoutFor(DESKTOP_MIN)).toBe('desktop')
    expect(layoutFor(1440)).toBe('desktop')
  })
})
