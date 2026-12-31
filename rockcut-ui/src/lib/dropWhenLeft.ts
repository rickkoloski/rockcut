import type { QueryClient } from '@tanstack/react-query'

/** A deleted row's query waiting to be dropped: the page (pathname) its delete was made on, and whether the address has left it since. */
interface Waiting {
  path: string
  left: boolean
  drop: () => void
}
const waiting = new Set<Waiting>()

/**
 * D63 (local QA gap 3): forget a deleted row's cached detail query, so phone or
 * browser Back to its page asks the API again and says "not found" instead of
 * drawing the cached row. Only once nothing shows it: while its page is still
 * up (the delete goes on to another page), removing the query would blank it.
 *
 * D74 (Matt): or when the address comes back to the page the delete was made
 * on after leaving it (`followAddress`), whichever comes first. A route page is
 * a lazy chunk: while the next page's chunk loads, the deleting page stays
 * mounted (the router's change is a transition that waits for the chunk), still
 * watching the row, and Back in that time drew the deleted row from the cache
 * without reading it again. The address is followed at the history itself
 * (`watchAddress`), before React draws the page: no effect runs while that
 * transition waits. Leaving alone doesn't drop it: the page may still draw
 * once on its way out, and would read the row again (a 404) if it were gone.
 */
export function dropWhenLeft(qc: QueryClient, queryKey: unknown[]) {
  const cache = qc.getQueryCache()
  const query = cache.find({ queryKey, exact: true })
  if (!query) return
  const drop = () => {
    if (query.getObserversCount() > 0) return false
    cache.remove(query)
    return true
  }
  if (drop()) return
  const entry: Waiting = {
    path: typeof window === 'undefined' ? '' : window.location.pathname,
    left: false,
    // Reset, not removed: the page still watching it is told, draws it as not loaded yet,
    // and reads it again (removing it quietly left the page drawing the cached row).
    drop: () => {
      if (cache.find({ queryKey, exact: true }) === query) void qc.resetQueries({ queryKey, exact: true })
    },
  }
  waiting.add(entry)
  watchAddress()
  const stop = cache.subscribe((event) => {
    if (event.query !== query) return
    // `removed`: something else dropped it first (sign-out clears the cache).
    if (event.type === 'removed' || (event.type === 'observerRemoved' && drop())) {
      stop()
      waiting.delete(entry)
    }
  })
}

/**
 * D74: the address is now `pathname`. A deleted row whose page the address has left
 * is reset when the address is back on that page, even though the page (kept
 * mounted while the next one loaded) still watches it: it reads the row again and
 * says "not found". Called on every change of address (`watchAddress`).
 */
export function followAddress(pathname: string) {
  for (const entry of [...waiting]) {
    if (entry.path !== pathname) entry.left = true
    else if (entry.left) {
      waiting.delete(entry)
      entry.drop()
    }
  }
}

let watching = false

/** D74: `followAddress` on every change of address: the router's push and replace, and Back or Forward. */
function watchAddress() {
  if (watching || typeof window === 'undefined') return
  watching = true
  const check = () => followAddress(window.location.pathname)
  for (const name of ['pushState', 'replaceState'] as const) {
    const original = window.history[name].bind(window.history)
    window.history[name] = (...args: Parameters<History['pushState']>) => {
      original(...args)
      check()
    }
  }
  window.addEventListener('popstate', check)
}
