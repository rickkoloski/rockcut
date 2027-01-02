import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { SaveState } from './common'

/**
 * What was typed on a refused line changed: put `back` to what it was, or to something else. `checked`: someone else
 * checked it, so what was typed is over.
 */
export type OnEdited = (back: boolean, checked?: boolean) => void

// D73 Stop 7e: a line whose check-off was refused. The reason is about what
// was sent, so it goes once that's changed, and nothing is unsaved once the
// line is as it was before anyone typed.

/** `checked`: the line has a check. `entry`: what's typed on the line; `start`: the same before anyone typed. Call what it returns as the check goes out. */
export default function useRefusedCheck(save: SaveState | undefined, checked: boolean, entry: string, start: string, onEdited: OnEdited) {
  const [sent, setSent] = useState<string | null>(null)
  const refused = save?.refused === true
  const said = save?.error != null
  const latest = useRef({ refused, onEdited })
  useLayoutEffect(() => {
    latest.current = { refused, onEdited }
  })
  useEffect(() => {
    if (refused && checked) latest.current.onEdited(true, true)
    else if (refused && (entry !== sent || !said)) latest.current.onEdited(entry === start)
  }, [refused, checked, said, entry, sent, start])
  // The line closes with its stage, and what was typed goes with it.
  useEffect(
    () => () => {
      if (latest.current.refused) latest.current.onEdited(true)
    },
    [],
  )
  return () => setSent(entry)
}
