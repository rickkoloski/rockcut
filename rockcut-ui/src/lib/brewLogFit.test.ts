import { describe, expect, it } from 'vitest'
import { fitFontSize, fitRowHeight, fitSheet, type FitCell } from './brewLogFit'

// D68 §2.34 (Stop 4): rows shrink 24 → 14 px, then each cell's text.

describe('fitRowHeight', () => {
  it('keeps 24 px when the sheet fits', () => {
    expect(fitRowHeight(() => false)).toEqual({ rowHeight: 24, fits: true })
  })

  it('takes the tallest row that fits', () => {
    // 40 rows in a 760 px box: 19 px fits, 20 doesn't.
    expect(fitRowHeight((rh) => rh * 40 > 760)).toEqual({ rowHeight: 19, fits: true })
  })

  it('stops at 14 px and says it does not fit', () => {
    expect(fitRowHeight(() => true)).toEqual({ rowHeight: 14, fits: false })
  })
})

describe('fitFontSize', () => {
  it('keeps the size when the text fits', () => {
    expect(fitFontSize(() => false, 12)).toBe(12)
  })

  it('shrinks by half a pixel until it fits', () => {
    // 20 characters at 0.6 em in a 120 px cell: 10 px fits.
    expect(fitFontSize((px) => 20 * 0.6 * px > 120, 12)).toBe(10)
  })

  it('never goes under 6 px', () => {
    expect(fitFontSize(() => true, 12)).toBe(6)
  })
})

describe('fitSheet', () => {
  const cell = (chars: number, width: number): FitCell & { size: number | null } => {
    const c = {
      start: 12,
      size: null as number | null,
      setFontSize(px: number | null) {
        c.size = px
      },
      overflows: () => chars * 0.6 * (c.size ?? 12) > width,
    }
    return c
  }

  it('shrinks rows first, then only the cells that overflow', () => {
    let rh = 24
    const wide = cell(30, 150)
    const fine = cell(5, 150)
    const r = fitSheet({
      setRowHeight: (px) => (rh = px),
      overflows: () => rh * 50 > 900,
      cells: () => [wide, fine],
    })
    expect(r).toEqual({ rowHeight: 18, fits: true, shrunk: 1 })
    expect(wide.size).toBeLessThan(12)
    expect(30 * 0.6 * wide.size!).toBeLessThanOrEqual(150)
    expect(fine.size).toBeNull()
  })

  it('starts each fit from the full sizes (a second fit undoes the first)', () => {
    let rh = 24
    const c = cell(30, 150)
    c.size = 7
    fitSheet({ setRowHeight: (px) => (rh = px), overflows: () => false, cells: () => [c] })
    expect(rh).toBe(24)
    expect(c.size).toBe(8)
  })
})
