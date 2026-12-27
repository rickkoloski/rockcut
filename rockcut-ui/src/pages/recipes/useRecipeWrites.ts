import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import parseApiError from '../../lib/parseApiError'
import { draftQueue, type DraftQueue, type QueueState } from '../../lib/draftQueue'
import { recipeError, type DraftCall, type Version } from '../../lib/recipes'
import type { CellStatus } from './cellContext'

// D66 Stop 1: the recipe editor's saves, taken out of RecipeEditorPage so the
// batch recipe editor (a batch's own copy) saves the same way: one queue, each
// committed cell shows what was typed until its save answers, a 409 takes the
// server's version, a refusal shows its sentence on the cell (D68 Stops 3–9).
// `settle` is the version editor's check for a draft published or retired
// elsewhere; the batch editor has none.

const omit = <T,>(o: Record<string, T>, key: string): Record<string, T> => Object.fromEntries(Object.entries(o).filter(([k]) => k !== key))

export interface RecipeWrites {
  draft: Version
  setDraft: (v: Version) => void
  draftRef: { current: Version }
  saveState: QueueState | 'saved' | null
  cells: Record<string, CellStatus>
  setCells: (fn: (c: Record<string, CellStatus>) => Record<string, CellStatus>) => void
  conflict: string | null
  setConflict: (s: string | null) => void
  refusal: string | null
  setRefusal: (s: string | null) => void
  gone: boolean
  queue: DraftQueue<Version>
  cellCtx: { get: (key: string) => CellStatus | undefined; failed: boolean; drop: (key: string) => void }
  /** A write from a cell (`cell`) or from no cell. */
  send: (call: DraftCall, cell?: { key: string; text: string }) => void
  commit: (call: DraftCall) => void
  commitAndWait: (call: DraftCall, key?: string) => Promise<Version>
  /** Saves still waiting or failed: what "Not saved" warns about (6503). */
  unsaved: boolean
}

export default function useRecipeWrites(initial: Version, settle?: (err: unknown, q: { halt: () => void }) => void): RecipeWrites {
  const [draft, setDraft] = useState(initial)
  const [gone, setGone] = useState(false)
  const [saveState, setSaveState] = useState<QueueState | 'saved' | null>(null)
  const [cells, setCells] = useState<Record<string, CellStatus>>({})
  const [conflict, setConflict] = useState<string | null>(null)
  const [refusal, setRefusal] = useState<string | null>(null)
  // The newest draft and `settle`, for the queue's callbacks (they run after render).
  const draftRef = useRef(draft)
  const settleRef = useRef(settle)
  useLayoutEffect(() => {
    draftRef.current = draft
    settleRef.current = settle
  })

  // The queue's callbacks read the refs when a save answers, never during render.
  // eslint-disable-next-line react-hooks/refs
  const [queue] = useState(() => {
    const q: DraftQueue<Version> = draftQueue<Version>({
      lockVersion: () => draftRef.current.lock_version,
      saved: (v) => {
        setDraft(v)
        setConflict(null)
      },
      conflict: (v, sentence) => {
        setDraft(v)
        setConflict(sentence)
        // The server's version wins: what cells were sending is dropped.
        setCells(() => ({}))
      },
      refused: (err) => {
        setRefusal(recipeError(err, parseApiError))
        void settleRef.current?.(err, q)
      },
      state: (s) => setSaveState(s === 'idle' ? 'saved' : s),
      gone: () => {
        setGone(true)
        setCells(() => ({}))
      },
    })
    return q
  })

  // Gaps 4, 13: a cell's write; the cell shows `text` until it's saved, and
  // the API's sentence on it if refused.
  const commitCell = (key: string, text: string, call: DraftCall) => {
    setRefusal(null)
    setCells((c) => ({ ...c, [key]: { text, status: 'saving' } }))
    queue.push({
      key,
      send: call,
      // D66 Stop 0 (6507): a save on the row also clears its other cells'
      // refusals: the stored line has changed, so a refused cell shows the
      // stored value again (never a stale choice with an old sentence).
      onSaved: () =>
        setCells((c) => {
          const row = key.slice(0, key.lastIndexOf('-') + 1)
          const next = c[key]?.text === text ? omit(c, key) : { ...c }
          for (const k of Object.keys(next)) if (k !== key && k.startsWith(row) && next[k].status === 'refused') delete next[k]
          return next
        }),
      onRefused: (err) => {
        setCells((c) => ({ ...c, [key]: { text, status: 'refused', error: recipeError(err, parseApiError) } }))
        void settleRef.current?.(err, queue)
      },
    })
  }

  const cellCtx = useMemo(
    () => ({
      get: (key: string) => cells[key],
      failed: saveState === 'failed',
      drop: (key: string) => {
        queue.drop(key)
        setCells((c) => omit(c, key))
      },
    }),
    [cells, saveState, queue],
  )

  const commit = (call: DraftCall) => {
    setRefusal(null)
    queue.push({ send: call })
  }
  const send = (call: DraftCall, cell?: { key: string; text: string }) => (cell ? commitCell(cell.key, cell.text, call) : commit(call))
  const commitAndWait = (call: DraftCall, key?: string) =>
    new Promise<Version>((resolve, reject) =>
      queue.push({
        key,
        // A bar's write (rename) says why in its bar; nothing is kept to retry.
        onRefused: key ? () => queue.drop(key) : undefined,
        send: async (lock) => {
          try {
            const v = await call(lock)
            resolve(v)
            return v
          } catch (e) {
            reject(e)
            throw e
          }
        },
      }),
    )

  return {
    draft,
    setDraft,
    draftRef,
    saveState,
    cells,
    setCells,
    conflict,
    setConflict,
    refusal,
    setRefusal,
    gone,
    queue,
    cellCtx,
    send,
    commit,
    commitAndWait,
    unsaved: saveState === 'saving' || saveState === 'failed',
  }
}
