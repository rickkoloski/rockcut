import { useSyncExternalStore } from 'react'

// D72 Stop 1 (spec §4.1, decisions 16–17, L1): the turn screen's three
// layouts, picked by the window's width only (never by the account: a
// brewhouse device on a laptop gets the desktop layout). Live on resize.
// D69's fermentation screens use the same breakpoints.

export type Layout = 'phone' | 'tablet' | 'desktop'

/** Under this width: the phone layout. */
export const PHONE_MAX = 600
/**
 * From this width: the desktop layout; below it (and from PHONE_MAX): the
 * tablet. L1: set from the prod tablets' Chrome width (800 × 1154 in portrait,
 * 1154 × 800 turned; decision 37), so the tablets get the tablet layout either way up.
 */
export const DESKTOP_MIN = 1300

export function layoutFor(width: number): Layout {
  if (width < PHONE_MAX) return 'phone'
  if (width < DESKTOP_MIN) return 'tablet'
  return 'desktop'
}

function subscribe(onChange: () => void) {
  window.addEventListener('resize', onChange)
  return () => window.removeEventListener('resize', onChange)
}

const snapshot = () => layoutFor(window.innerWidth)
const serverSnapshot = (): Layout => 'desktop'

/** The layout for the window's width now; re-renders when a resize crosses a breakpoint. */
export default function useLayout(): Layout {
  return useSyncExternalStore(subscribe, snapshot, serverSnapshot)
}
