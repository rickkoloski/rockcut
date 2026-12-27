import { createContext } from 'react'

// Stop 7 (gaps 4, 11, 13): what a cell sent and hasn't heard back about. The
// editor keeps one entry per cell (by its test id) from the commit until the
// save answers: while it's saving or failed the cell shows what was typed,
// never the old value; a refusal shows the API's sentence on the cell, red,
// with the typed text kept. Esc puts the stored value back and forgets it.

export interface CellStatus {
  text: string
  status: 'saving' | 'refused'
  error?: string
}

interface CellCtx {
  get: (key: string) => CellStatus | undefined
  /** The queue stopped on a network failure: a cell still saving didn't save. */
  failed: boolean
  drop: (key: string) => void
}

export const CellContext = createContext<CellCtx>({ get: () => undefined, failed: false, drop: () => {} })

export const NOT_SAVED = 'Not saved yet.'
