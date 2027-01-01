import { useState } from 'react'
import type { ReadingAttrs } from './Readings'
import type { RowEntry, Version } from './readingQueue'

// D73 Stop 7d (gaps 12, 13): a reading row's text. It follows what's stored
// (or the newest entry that isn't yet) unless someone is typing in it: what
// they type stays when a save is answered or someone else's change arrives.

/** Where a row stands: the stored reading's version, and its entry not stored yet. */
export interface RowStand extends RowEntry {
  version: Version
}

/** How an entry goes to the screen. */
export interface EntryInfo {
  /** The version the field showed when it was typed. */
  base: Version
  /** It's what's stored. */
  back: boolean
  /** Typed and not sent yet when Now or On schedule was pressed. */
  draft?: ReadingAttrs
}

/** `shown`: the row's text with nothing being typed. `onShow`: the text went back to it. */
export default function useReadingText({ version, own, entered }: RowStand, shown: string, onShow?: () => void) {
  const [text, setText] = useState(shown)
  const [typed, setTyped] = useState(false)
  const [base, setBase] = useState(version)
  const [was, setWas] = useState(entered)
  const show = () => {
    setText(shown)
    onShow?.()
  }
  // Someone else's version isn't taken while this is being typed: the save then says who changed it.
  if (base !== version && (!typed || version === own)) {
    setBase(version)
    if (!typed) show()
  }
  if (was !== entered) {
    setWas(entered)
    // Once it's stored the text stays until the stored reading arrives.
    if (!typed && entered !== undefined) show()
  }
  return {
    text,
    base,
    typed,
    type: (next: string) => {
      setText(next)
      setTyped(true)
    },
    /** The text is on its way (or given up, with `next`). */
    done: (next?: string) => {
      setTyped(false)
      if (next !== undefined) setText(next)
    },
    /** The same value in another unit: not typing. */
    replace: setText,
  }
}
