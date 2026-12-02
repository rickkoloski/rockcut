import { describe, expect, it } from 'vitest'
import { fitAt, fitFontSize, fitRowHeight, fitSheet, paginate, type FitCell, type Piece } from './brewLogFit'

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

// Stop 7b (gap 23): what doesn't fit one page goes on in each column, page by page.
describe('paginate', () => {
  /** A table block at `top`: a title + header row of `head` px, then `rows` rows of `rh` px. */
  const table = (key: string, top: number, rows: number, rh = 14, head = 30): Piece[] =>
    Array.from({ length: rows }, (_, i) => ({
      key: `${key}:${i}`,
      top: top + head + i * rh,
      bottom: top + head + (i + 1) * rh,
      first: i === 0,
      blockTop: top,
      headHeight: head,
    }))
  const whole = (key: string, top: number, height: number): Piece => ({ key, top, bottom: top + height, first: true, blockTop: top, headHeight: 0 })

  it('keeps everything on one page when it fits', () => {
    expect(paginate([table('a', 0, 10), table('b', 0, 20)], 958)).toEqual({ pages: 1, page: expect.any(Object) })
  })

  it('moves the rows that run past the page to the next one, column by column', () => {
    // 30 + 70 × 14 = 1010: rows 66–69 don't fit 958.
    const { pages, page } = paginate([table('grist', 0, 70), table('steps', 0, 10)], 958)
    expect(pages).toBe(2)
    expect(page['grist:65']).toBe(0)
    expect(page['grist:66']).toBe(1)
    expect(page['grist:69']).toBe(1)
    expect(page['steps:9']).toBe(0)
  })

  it('makes room for the title and header row a continued table repeats', () => {
    // Page 2 starts at row 66's top less the 30 px header: 30 + 66 rows at 14 px fit.
    const rows = table('grist', 0, 66 + 66)
    const { pages, page } = paginate([rows], 958)
    expect(pages).toBe(2)
    const second = rows.filter((r) => page[r.key] === 1)
    expect(second[second.length - 1].bottom - (second[0].top - 30)).toBeLessThanOrEqual(958)
  })

  it('takes a table title along with its first row, and never splits a whole piece (the Notes box)', () => {
    const grist = table('grist', 0, 60) // ends at 870
    const notes = whole('notes', 878, 96) // would end at 974
    const a = paginate([[...grist, notes]], 958)
    expect(a.page.notes).toBe(1)
    expect(a.page['grist:59']).toBe(0)
    const b = paginate([[...grist, ...table('hops', 900, 5)]], 958)
    // The hops' first row ends at 944, its title at 900: both stay; row 2 (958) fits; row 3 (972) goes.
    expect([b.page['hops:0'], b.page['hops:1'], b.page['hops:2']]).toEqual([0, 0, 1])
    // Its title would fit (930), its first row not (974): the title goes with it.
    expect(paginate([[...grist, ...table('hops', 930, 5)]], 958).page['hops:0']).toBe(1)
  })

  it('takes as many pages as it needs', () => {
    expect(paginate([table('grist', 0, 200)], 958).pages).toBe(4)
  })
})

describe('fitAt', () => {
  it('sets the row height given (not searched) and shrinks only the cells that overflow', () => {
    let rh = 0
    const sizes: (number | null)[] = []
    const r = fitAt(
      {
        setRowHeight: (px) => (rh = px),
        overflows: () => false,
        cells: () => [{ start: 12, setFontSize: (px) => sizes.push(px), overflows: () => (sizes.at(-1) ?? 12) > 9 }],
      },
      14,
    )
    expect(rh).toBe(14)
    expect(r).toEqual({ rowHeight: 14, fits: true, shrunk: 1 })
    expect(sizes.at(-1)).toBe(9)
  })
})
