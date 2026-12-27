// D68 §2.34 (Stop 4): the Brew Log fits one Letter page when it can. First the
// rows shrink, 24 px toward 14 px, until the sheet fits; then each cell's
// text shrinks, half a pixel at a time down to 6 px, until it fits its box
// (text never wraps). The search is pure: the page hands in "does it
// overflow at this size?" and sets what comes back. `domSheet` is the
// page's adapter.
//
// Stop 7b (gap 23): what doesn't fit one page at the smallest rows goes
// onto as many pages as it needs (2 for any real recipe), each page with
// both columns. `paginate` places each column's pieces: a table row, or a
// piece kept whole (the header, the salts, the Notes box). A table that
// continues on a new page repeats its title and header row there.

export const ROW_MAX = 24
export const ROW_MIN = 14
export const FONT_MIN = 6
export const FONT_STEP = 0.5
/** D72 Stop 7b gap 6: a hop's Hop cell keeps its form readable: it stops at 7 px, then its name is shortened (…). */
export const HOP_FONT_MIN = 7
/** The class a `[data-fit-clip]` cell gets when it is still too wide at its floor. */
export const FIT_CLIP = 'fit-clip'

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
  /** D72 Stop 7b gap 6: this cell's own floor (else FONT_MIN). */
  min?: number
  /** D72 Stop 7b gap 6: still too wide at its floor: shorten the part that may be shortened (a hop's name, not its form). */
  clip?: () => void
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
  /** Stop 7 gap 14, 7b gap 23: the Letter pages it prints on (1 when it fits). */
  pages?: number
}

/** One piece of a column, measured on one long sheet (px from its top). */
export interface Piece {
  key: string
  top: number
  bottom: number
  /** The first row of its table (it takes the title and header row with it), or a piece kept whole. */
  first: boolean
  /** The top of its table's block (title included); a whole piece's own top. */
  blockTop: number
  /** Its block's title and header row: what repeats above a row that starts a page. */
  headHeight: number
}

/** Stop 7b (gap 23): the page (from 0) of every piece, column by column; pages of `pageHeight` px. */
export function paginate(columns: Piece[][], pageHeight: number): { pages: number; page: Record<string, number> } {
  const page: Record<string, number> = {}
  let pages = 1
  for (const pieces of columns) {
    let p = 0
    let start = 0
    for (const piece of pieces) {
      const top = piece.first ? piece.blockTop : piece.top
      // A piece that already starts its page stays (it can't fit anywhere better).
      if (piece.bottom - start > pageHeight && top > start) {
        p++
        start = piece.first ? top : piece.top - piece.headHeight
      }
      page[piece.key] = p
    }
    pages = Math.max(pages, p + 1)
  }
  return { pages, page }
}

/** One page at a fixed row height (gap 23: rows already at their smallest stay there), then each cell's text. */
export function fitAt(sheet: FitSheet, rowHeight: number): FitResult {
  const cells = sheet.cells()
  for (const c of cells) c.setFontSize(null)
  sheet.setRowHeight(rowHeight)
  const shrunk = shrinkCells(cells)
  return { rowHeight, fits: !sheet.overflows(), shrunk }
}

function shrinkCells(cells: FitCell[]): number {
  let shrunk = 0
  for (const c of cells) {
    if (!c.overflows()) continue
    const px = fitFontSize((size) => {
      c.setFontSize(size)
      return c.overflows()
    }, c.start - FONT_STEP, c.min ?? FONT_MIN)
    c.setFontSize(px)
    if (c.clip && c.overflows()) c.clip()
    shrunk++
  }
  return shrunk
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
  return { rowHeight, fits, shrunk: shrinkCells(cells) }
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
        cell.classList.remove(FIT_CLIP)
        const start = parseFloat(getComputedStyle(cell).fontSize) || 12
        const min = Number(cell.dataset.fitMin) || undefined
        return {
          start,
          min,
          setFontSize: (px) => {
            cell.style.fontSize = px == null ? '' : `${px}px`
          },
          overflows: () => cell.scrollWidth > cell.clientWidth,
          clip: cell.hasAttribute('data-fit-clip') ? () => cell.classList.add(FIT_CLIP) : undefined,
        }
      }),
  }
}
