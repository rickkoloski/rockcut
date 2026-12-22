import { lazy, type ComponentType } from 'react'

// D66 Stop 0 (code splitting): route pages load as their own chunks. A tab
// left open across a deploy asks for an old build's chunk, which is gone
// (the new service worker's precache replaced it): the page reloads once,
// onto the new build, instead of going blank. A second failure within 30 s
// (a real outage) goes to the app's error boundary, with its Reload.

const KEY = 'rockcut:chunk-reload-at'
const WINDOW_MS = 30_000

/** Reload once for a new build; false when one was tried in the last 30 s. */
export function reloadOnceForNewBuild(): boolean {
  let last = 0
  try {
    last = Number(sessionStorage.getItem(KEY) ?? 0)
    if (Date.now() - last < WINDOW_MS) return false
    sessionStorage.setItem(KEY, String(Date.now()))
  } catch {
    // No storage (a private window): reload anyway; the next failure shows the boundary.
  }
  window.location.reload()
  return true
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- any page's props
export function lazyPage<T extends ComponentType<any>>(load: () => Promise<{ default: T }>) {
  return lazy(() =>
    load().catch((err: unknown) => {
      // Never settles while the page reloads, so nothing draws an error first.
      if (reloadOnceForNewBuild()) return new Promise<{ default: T }>(() => {})
      throw err
    }),
  )
}
