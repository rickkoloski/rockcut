import { useState } from 'react'
import type { ReadingAttrs } from './Readings'
import type { RowEntry, Version } from './readingQueue'

// D73 Stop 7d (gaps 12, 13): a reading row's text. It follows what's stored
// (or the newest entry that isn't yet) unless someone is typing in it: what
// they type stays when a save is answered or someone else's change arrives.
// The turn's notes too (Stop 7e), whose version is the stored text.

/** Where a row stands: the stored reading's version, and its entry not stored yet. */
export interface RowStand<B = Version> extends RowEntry<B> {
  version: B
}

/** How an entry goes to the screen. */
export interface EntryInfo<B = Version> {
  /** The version the field showed when it was typed. */
  base: B
  /** It's what's stored. */
  back: boolean
  /** Typed and not sent yet when Now or On schedule was pressed. */
  draft?: ReadingAttrs
}

/** `shown`: the row's text with nothing being typed. `onShow`: the text went back to it. */
export default function useReadingText<B = Version>({ version, own, entered, over }: RowStand<B>, shown: string, onShow?: () => void) {
  const [text, setText] = useState(shown)
  const [typed, setTyped] = useState(false)
  // The stored version this text was, or was typed over. (A stage opened again can have an entry on an older one.)
  const [base, setBase] = useState(entered === undefined || over === undefined ? version : over)
  const [was, setWas] = useState(entered)
  const show = () => {
    setText(shown)
    onShow?.()
  }
  // Someone else's version isn't taken while this is being typed, or an entry isn't stored: the save then says who
  // changed it, and the text goes to theirs once the entry is gone, whichever came first (Stop 7e).
  const free = !typed && entered === undefined
  if (base !== version && (free || version === own)) {
    setBase(version)
    if (free) show()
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
