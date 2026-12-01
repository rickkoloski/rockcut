// D68 §2.34 (Stop 4): the Brew Log fits one Letter page when it can. First the
// rows shrink, 24 px toward 14 px, until the sheet fits; then each cell's
// text shrinks, half a pixel at a time down to 6 px, until it fits its box
// (text never wraps). Stop 7 gap 14: what still doesn't fit at the smallest
// rows continues onto more pages (`pagesFor`), never cut off. The search is pure: the page hands in "does it
// overflow at this size?" and sets what comes back. `domSheet` is the
// page's adapter.

export const ROW_MAX = 24
export const ROW_MIN = 14
export const FONT_MIN = 6
export const FONT_STEP = 0.5

/** The tallest row height from `max` down to `min` at which nothing overflows; `min` and `fits: false` if none. */
export function fitRowHeight(overflows: (rowHeight: number) => boolean, max = ROW_MAX, min = ROW_MIN): { rowHeight: number; fits: boolean } {
  for (let rh = max; rh >= min; rh--) if (!overflows(rh)) return { rowHeight: rh, fits: true }
  return { rowHeight: min, fits: false }
}

/** The largest font size from `start` down to `min` (by `step`) at which a cell's text fits; `min` if none. */
export function fitFontSize(overflows: (px: number) => boolean, start: number, min = FONT_MIN, step = FONT_STEP): number {
  let px = start
  while (px > min && overflows(px)) px = Math.max(min, px - step)
  return px
}

export interface FitCell {
  /** The cell's own size before any shrinking. */
  start: number
  setFontSize: (px: number | null) => void
  overflows: () => boolean
}

export interface FitSheet {
  setRowHeight: (px: number) => void
  overflows: () => boolean
  cells: () => FitCell[]
}

export interface FitResult {
  rowHeight: number
  fits: boolean
  /** How many cells had their text shrunk. */
  shrunk: number
  /** Stop 7 gap 14: the Letter pages it prints on (1 when it fits). */
  pages?: number
}

/** Stop 7 gap 14: how many sheets of `sheetHeight` px `height` px of content takes (at least 1). */
export function pagesFor(height: number, sheetHeight: number): number {
  return Math.max(1, Math.ceil((height - 1) / sheetHeight))
}

/** Rows first, then each cell's text (§2.34). */
export function fitSheet(sheet: FitSheet): FitResult {
  const cells = sheet.cells()
  for (const c of cells) c.setFontSize(null)
  const { rowHeight, fits } = fitRowHeight((rh) => {
    sheet.setRowHeight(rh)
    return sheet.overflows()
  })
  sheet.setRowHeight(rowHeight)
  let shrunk = 0
  for (const c of cells) {
    if (!c.overflows()) continue
    const px = fitFontSize((size) => {
      c.setFontSize(size)
      return c.overflows()
    }, c.start - FONT_STEP)
    c.setFontSize(px)
    shrunk++
  }
  return { rowHeight, fits, shrunk }
}

/**
 * The sheet in the DOM: `--rh` on the sheet is the row height; the sheet
 * overflows when its content is taller than its box, or the Notes box (the
 * `[data-fit-notes]` element) is squeezed under `notesMin` px. Cells are
 * `[data-fit-cell]` elements.
 */
export function domSheet(el: HTMLElement, notesMin = 40): FitSheet {
  return {
    setRowHeight: (px) => el.style.setProperty('--rh', `${px}px`),
    overflows: () => {
      const notes = el.querySelector<HTMLElement>('[data-fit-notes]')
      return el.scrollHeight > el.clientHeight || (!!notes && notes.clientHeight < notesMin)
    },
    cells: () =>
      Array.from(el.querySelectorAll<HTMLElement>('[data-fit-cell]')).map((cell) => {
        cell.style.fontSize = ''
        const start = parseFloat(getComputedStyle(cell).fontSize) || 12
        return {
          start,
          setFontSize: (px) => {
            cell.style.fontSize = px == null ? '' : `${px}px`
          },
          overflows: () => cell.scrollWidth > cell.clientWidth,
        }
      }),
  }
}
