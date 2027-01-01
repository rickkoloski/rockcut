import type { ReadingAttrs } from './Readings'

// D73 Stop 7d (gaps 12, 13, 17): one reading row's saves. They go out one at
// a time: what's entered while one is out waits for its answer, and only the
// newest is sent, on top of it (`lock_version`). Pure: the screen gives it
// `send` and is told what to show.
//
// A save with no answer may have reached the API all the same. If the next
// one is then refused as someone else's change, the lost one is sent again
// with its own `client_id`: the API answers a save it already has, and
// refuses one it doesn't, so nothing is written twice and the person is never
// told that they changed it themselves.

/** A reading's `lock_version`; null: there is no reading. */
export type Version = number | null

export interface Entry {
  attrs: ReadingAttrs
  /** "You entered 22:40.": for the row's reason when someone else changed it first. */
  typed: string
  clientId: string
  /** The reading the person was looking at. */
  base: Version
  /** What a press of Now or On schedule takes the place of: back in the row if the staff code is cancelled. */
  under?: Entry
}

/** What a row shows: the newest entry not stored yet (undefined: none), and the version this screen last wrote. */
export interface RowEntry {
  entered?: ReadingAttrs
  own?: Version
}

export type QueueSave = { state: 'saving' | 'saved' } | { state: 'failed'; error?: string }

export interface QueueDeps {
  /** The reading's version as answered, or null when the staff code was cancelled. Throws what the request did. */
  send: (key: string, entry: Entry) => Promise<{ version: Version } | null>
  /** `lost`: no answer, or one that doesn't say whether it was saved. `stale`: the reading isn't at `base`. */
  outcome: (err: unknown) => { kind: 'lost' | 'stale' | 'refused'; message: string }
  show: (key: string, row: RowEntry, save: QueueSave | null) => void
  /** Refused for a reason of its own. */
  refused: (key: string, err: unknown) => void
  /** Someone else changed it: `newest` is what the person entered last. */
  conflict: (key: string, message: string, newest: Entry) => void
  /** `quiet`: an entry before it was refused, and its message is still to be read. */
  saved: (quiet: boolean) => void
}

interface Row {
  sending: Entry | null
  /** Entered while `sending` is out. */
  next: Entry | null
  /** Not saved: what Retry sends. */
  unsaved: Entry | null
  /** Sent with no answer since the last one that had one. */
  lost: Entry[]
  own?: Version
}

export const isPress = (a: ReadingAttrs | undefined) => a != null && 'at' in a && (a.at === 'now' || a.on_schedule === true)
const isNow = (a: ReadingAttrs) => a != null && 'at' in a && a.at === 'now'
const same = (a: ReadingAttrs, b: ReadingAttrs) => JSON.stringify(a) === JSON.stringify(b)
/** The version a save leaves: one more than it was sent on, or the same when it changed nothing. More than that is someone else's. */
const after = (e: Entry, answered: Version): Version => (e.attrs == null ? null : Math.min(answered ?? Infinity, (e.base ?? 0) + 1))

export class ReadingQueue {
  private rows = new Map<string, Row>()
  private deps: QueueDeps

  constructor(deps: QueueDeps) {
    this.deps = deps
  }

  private row(key: string): Row {
    const r = this.rows.get(key) ?? { sending: null, next: null, unsaved: null, lost: [] }
    this.rows.set(key, r)
    return r
  }

  /** `back`: the entry is what's stored. False when there was nothing to do. */
  enter(key: string, entry: Entry, back: boolean): boolean {
    const r = this.row(key)
    if (r.sending) {
      if (same((r.next ?? r.sending).attrs, entry.attrs)) return false
      // Back to what is on its way: nothing more to send. (Now is another moment by then.)
      r.next = same(r.sending.attrs, entry.attrs) && !isNow(entry.attrs) ? null : entry
      this.show(key, { state: 'saving' })
      return true
    }
    if (back && r.lost.length === 0) {
      if (!r.unsaved) return false
      // Never sent (the staff code was cancelled), and put back: nothing is unsaved.
      r.unsaved = null
      this.show(key, null)
      return true
    }
    if (r.unsaved) {
      // The same again is a Retry; anything else still stands on what the person saw.
      if (same(r.unsaved.attrs, entry.attrs)) entry = r.unsaved
      else entry = { ...entry, base: r.unsaved.base, ...(isPress(entry.attrs) ? { under: entry.under ?? r.unsaved } : {}) }
    }
    void this.run(key, r, entry)
    return true
  }

  retry(key: string): void {
    const r = this.row(key)
    if (r.unsaved && !r.sending) void this.run(key, r, r.unsaved)
  }

  private show(key: string, save: QueueSave | null) {
    const r = this.row(key)
    const newest = r.next ?? r.sending ?? r.unsaved
    this.deps.show(key, { ...(newest ? { entered: newest.attrs } : {}), own: r.own }, save)
  }

  private async run(key: string, r: Row, first: Entry) {
    let e = first
    let quiet = false
    r.unsaved = null
    /** The row is done: `unsaved` stays in it with Retry. */
    const end = (save: QueueSave | null, unsaved: Entry | null = null) => {
      r.sending = null
      r.next = null
      r.unsaved = unsaved
      this.show(key, save)
    }
    const cancelled = () => {
      const kept = r.next ?? (isPress(e.attrs) ? e.under : e) ?? null
      end(kept ? { state: 'failed' } : null, kept)
    }
    for (;;) {
      r.sending = e
      this.show(key, { state: 'saving' })
      try {
        const res = await this.deps.send(key, e)
        if (!res) return cancelled()
        r.own = after(e, res.version)
        r.lost = []
      } catch (err) {
        const o = this.deps.outcome(err)
        if (o.kind === 'lost') {
          if (!r.lost.includes(e)) r.lost.push(e)
          return end({ state: 'failed', error: o.message }, r.next ? { ...r.next, base: e.base } : e)
        }
        if (o.kind === 'stale') {
          const mine = r.lost.length > 0 ? await this.findLost(key, r.lost) : 'none'
          if (mine === 'cancelled') return cancelled()
          if (mine === 'lost') return end({ state: 'failed' }, { ...(r.next ?? e), base: e.base })
          r.lost = []
          if (mine !== 'none') {
            // The lost save is the one stored: this goes on top of it.
            r.own = mine.version
            e = { ...(r.next ?? e), base: mine.version }
            r.next = null
            continue
          }
          const newest = r.next ?? e
          end(null)
          return this.deps.conflict(key, o.message, newest)
        }
        this.deps.refused(key, err)
        if (!r.next) return end(null)
        quiet = true
        e = { ...r.next, base: e.base }
        r.next = null
        continue
      }
      if (!r.next) {
        end({ state: 'saved' })
        return this.deps.saved(quiet)
      }
      e = { ...r.next, base: r.own }
      r.next = null
    }
  }

  /** Which lost save is the one stored, newest first. */
  private async findLost(key: string, lost: Entry[]): Promise<{ version: Version } | 'none' | 'lost' | 'cancelled'> {
    for (const e of [...lost].reverse()) {
      try {
        const res = await this.deps.send(key, e)
        return res ? { version: after(e, res.version) } : 'cancelled'
      } catch (err) {
        if (this.deps.outcome(err).kind === 'lost') return 'lost'
      }
    }
    return 'none'
  }
}
