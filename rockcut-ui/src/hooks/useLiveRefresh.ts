import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { hashKey, useQueryClient, type QueryKey } from '@tanstack/react-query'

// D72 Stop 1 (spec §9, decision 13, L11): a screen that re-reads itself while
// someone is working on it, a building block D69's fermentation screens
// reuse. Two parts:
//
// - `useLiveInterval(live)`: the query's `refetchInterval`, every 12 s while
//   `live(data)` and the page is visible; nothing while hidden or not live
//   (the turn screen: a turn finished or not started).
// - `useEditGuard(data, held)`: the edit guard, a count of what holds it (a
//   focused input, an open dialog, a Saving / Not saved line). While it is
//   held the screen keeps what it showed and newer data from the interval
//   waits; it applies when the count drops to 0. The screen's own writes
//   (`setQueryData`) and re-reads it asked for (`invalidateQueries`) always
//   apply: only the background refetch is held back. Inputs keep their own
//   state, so a refetch never replaces what is being typed. D72 Stop 6a gap 9:
//   with `merge`, a screen holds only what is being worked on and applies the
//   rest (the turn screen: `turn/livePins.ts`).
//
// Stop 5 (Edit on a finished turn) hooks in through `live`:
// `(d) => d?.turn.status === 'in_progress' || editing`.

export const LIVE_REFRESH_MS = 12_000

function subscribe(onChange: () => void) {
  document.addEventListener('visibilitychange', onChange)
  return () => document.removeEventListener('visibilitychange', onChange)
}
const visibleNow = () => document.visibilityState === 'visible'

/** Whether the page is visible now (re-renders when it changes). */
export function usePageVisible(): boolean {
  return useSyncExternalStore(subscribe, visibleNow, () => true)
}

/** The query's `refetchInterval`: every 12 s while live and visible, else none. */
export function refreshInterval(live: boolean, visible: boolean): number | false {
  return live && visible ? LIVE_REFRESH_MS : false
}

/** What the screen shows: the newest data, unless the guard is held and something is already shown. */
export function guarded<T>(held: number, newest: T | undefined, shown: T | undefined): T | undefined {
  return held > 0 && shown !== undefined ? shown : newest
}

/** How many things hold the guard. */
export const countHeld = (...holds: (boolean | null | undefined)[]) => holds.filter(Boolean).length

/** For `useQuery({ refetchInterval })`: 12 s while `live(data)` and the page is visible. */
export function useLiveInterval<T>(live: (data: T | undefined) => boolean) {
  const visible = usePageVisible()
  return useCallback((query: { state: { data: T | undefined } }) => refreshInterval(live(query.state.data), visible), [live, visible])
}

/**
 * The data to show: held back while the guard is held; `queued` when newer data waits.
 * D72 Stop 6a gap 9: `merge(newest, shown)`, when given, applies a background
 * refresh while nothing holds the guard but keeps some of what is shown (the
 * field being typed in, a Saving / Not saved line). The screen's own writes
 * still apply whole.
 */
export function useEditGuard<T>(data: T | undefined, held: number, queryKey?: QueryKey, merge?: (newest: T, shown: T) => T, pinsKey = ''): { data: T | undefined; queued: boolean } {
  const qc = useQueryClient()
  const hash = queryKey ? hashKey(queryKey) : null
  // The screen's own write or a re-read it asked for: the next data applies even while held.
  const [own, setOwn] = useState(false)
  useEffect(() => {
    if (!hash) return
    return qc.getQueryCache().subscribe((e) => {
      if (e.type !== 'updated' || e.query.queryHash !== hash) return
      const a = e.action as { type: string; manual?: boolean }
      if (a.type === 'invalidate' || (a.type === 'success' && a.manual)) setOwn(true)
    })
  }, [qc, hash])
  const [shown, setShown] = useState<T | undefined>(data)
  // The newest data `shown` was made from (it differs from `data` while held, or merged).
  const [from, setFrom] = useState<T | undefined>(data)
  // What `merge` keeps changed (a field left, a save done): merge again with the newest.
  const [pinsAt, setPinsAt] = useState(pinsKey)
  if (pinsAt !== pinsKey) {
    setPinsAt(pinsKey)
    if (held === 0 && merge && shown !== undefined && data !== undefined && from === data) {
      const next = merge(data, shown)
      setShown(next)
      return { data: next, queued: false }
    }
  }
  // Released, nothing shown yet, or our own: catch up with the newest data.
  if ((held === 0 || shown === undefined || own) && from !== data) {
    const next = !own && merge && shown !== undefined && data !== undefined ? merge(data, shown) : data
    setShown(next)
    setFrom(data)
    if (own) setOwn(false)
    return { data: next, queued: false }
  }
  const out = own ? data : held > 0 && shown !== undefined ? shown : from === data ? shown : data
  return { data: out, queued: from !== data }
}

/** Focus inside a text field or a dialog holds the guard (a dialog's own buttons too). */
export function holdsGuard(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false
  if (el.closest('[role="dialog"]')) return true
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable
}
