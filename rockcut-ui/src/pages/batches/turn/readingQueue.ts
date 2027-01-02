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
//
// Stop 7e: a refused entry stays in its row with the API's reason and no
// Retry, until another is entered or what's stored is put back. The turn's
// notes save the same way; theirs goes by the text it replaces, not a number (`B`).

/** A reading's `lock_version`; null: there is no reading. */
export type Version = number | null

export interface Entry<B = Version> {
  attrs: ReadingAttrs
  /** "You entered 22:40.": for the row's reason when someone else changed it first. */
  typed: string
  clientId: string
  /** The reading the person was looking at. */
  base: B
  /** What a press of Now or On schedule takes the place of: back in the row if it's refused, or the staff code is cancelled. */
  under?: Entry<B>
  /** It's what's stored: nothing to send once what was out is refused. */
  back?: boolean
  /** The API refused it: why, or '' when that's said on top of the screen. */
  refused?: string
}

/** What a row shows: the newest entry not stored yet (undefined: none), and the version this screen last wrote. */
export interface RowEntry<B = Version> {
  entered?: ReadingAttrs
  /** The version `entered` was typed over. */
  over?: B
  own?: B
}

export type QueueSave = { state: 'saving' | 'saved' } | { state: 'failed'; error?: string; /** Retry would be refused again. */ refused?: true }

/**
 * `lost`: no answer, or one that doesn't say whether it was saved. `stale`: the stored one isn't at `base`. `value`:
 * the value itself is refused. `refused`: the save is, whatever the value. `moved`: On schedule's time isn't that any more.
 */
export type Outcome = 'lost' | 'stale' | 'value' | 'refused' | 'moved'

export interface QueueDeps<B = Version> {
  /** What's stored as answered, or null when the staff code was cancelled. Throws what the request did. */
  send: (key: string, entry: Entry<B>) => Promise<{ version: B } | null>
  /** What a save leaves stored, given what was answered. */
  after: (entry: Entry<B>, answered: B) => B
  outcome: (err: unknown) => { kind: Outcome; message: string }
  show: (key: string, row: RowEntry<B>, save: QueueSave | null) => void
  /** Refused, and nothing newer was entered (`moved`: always said). `press`: Now or On schedule, which leaves the row as it was. */
  refused: (key: string, err: unknown, kind: Outcome, press: boolean) => void
  /** Someone else changed it: `newest` is what the person entered last. */
  conflict: (key: string, message: string, newest: Entry<B>) => void
  saved: () => void
}

interface Row<B> {
  sending: Entry<B> | null
  /** Entered while `sending` is out. */
  next: Entry<B> | null
  /** Not saved: what Retry sends, unless it was refused. */
  unsaved: Entry<B> | null
  /** Sent with no answer since the last one that had one. */
  lost: Entry<B>[]
  own?: B
}

export const isPress = (a: ReadingAttrs | undefined) => a != null && 'at' in a && (a.at === 'now' || a.on_schedule === true)
const isNow = (a: ReadingAttrs) => a != null && 'at' in a && a.at === 'now'
const same = (a: ReadingAttrs, b: ReadingAttrs) => JSON.stringify(a) === JSON.stringify(b)
/** The version a reading's save leaves: one more than it was sent on, or the same when it changed nothing. More than that is someone else's. */
export const versionAfter = (e: Entry, answered: Version): Version => (e.attrs == null ? null : Math.min(answered ?? Infinity, (e.base ?? 0) + 1))

/** How a row with this entry not stored shows it. */
const notSaved = (e: { refused?: string }): QueueSave => (e.refused === undefined ? { state: 'failed' } : { state: 'failed', refused: true, ...(e.refused ? { error: e.refused } : {}) })

export class ReadingQueue<B = Version> {
  private rows = new Map<string, Row<B>>()
  private deps: QueueDeps<B>

  constructor(deps: QueueDeps<B>) {
    this.deps = deps
  }

  private row(key: string): Row<B> {
    const r = this.rows.get(key) ?? { sending: null, next: null, unsaved: null, lost: [] }
    this.rows.set(key, r)
    return r
  }

  /** `back`: the entry is what's stored. False when there was nothing to do. */
  enter(key: string, entry: Entry<B>, back: boolean): boolean {
    const r = this.row(key)
    if (r.sending) {
      if (same((r.next ?? r.sending).attrs, entry.attrs)) return false
      // Back to what is on its way: nothing more to send. (Now is another moment by then.)
      r.next = same(r.sending.attrs, entry.attrs) && !isNow(entry.attrs) ? null : { ...entry, back }
      this.show(key, { state: 'saving' })
      return true
    }
    if (back && r.lost.length === 0) {
      if (!r.unsaved) return false
      // Never stored (the staff code was cancelled, or it was refused), and put back: nothing is unsaved.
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
    if (r.unsaved && r.unsaved.refused === undefined && !r.sending) void this.run(key, r, r.unsaved)
  }

  private show(key: string, save: QueueSave | null) {
    const r = this.row(key)
    const newest = r.next ?? r.sending ?? r.unsaved
    this.deps.show(key, { ...(newest ? { entered: newest.attrs, over: newest.base } : {}), own: r.own }, save)
  }

  private async run(key: string, r: Row<B>, first: Entry<B>) {
    let e = first.refused === undefined ? first : { ...first, refused: undefined }
    r.unsaved = null
    /** The row is done: `unsaved` stays in it with Retry. */
    const end = (save: QueueSave | null, unsaved: Entry<B> | null = null) => {
      r.sending = null
      r.next = null
      r.unsaved = unsaved
      this.show(key, save)
    }
    /** What the row goes back to after a press: the typed entry it took the place of, on what's stored now. */
    const under = () => (e.under ? { ...e.under, base: e.base } : null)
    const keep = (kept: Entry<B> | null) => end(kept && notSaved(kept), kept)
    const cancelled = () => keep(r.next ?? (isPress(e.attrs) ? under() : e))
    for (;;) {
      r.sending = e
      this.show(key, { state: 'saving' })
      try {
        const res = await this.deps.send(key, e)
        if (!res) return cancelled()
        r.own = this.deps.after(e, res.version)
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
        const press = isPress(e.attrs)
        // The API looks at a reading's value after its lock: what was lost never arrived. (Notes too long can't be typed.)
        if (o.kind === 'value') r.lost = []
        const kept = o.kind === 'moved' ? null : press ? under() : { ...e, refused: o.kind === 'value' ? o.message : '' }
        const next = r.next
        if (o.kind === 'moved' || !next) this.deps.refused(key, err, o.kind, press)
        if (!next) return keep(kept)
        // Put back meanwhile: nothing to send.
        if (next.back && r.lost.length === 0) return end(null)
        // The newer one is tried, and nothing is said about this one.
        e = { ...next, base: e.base, ...(kept && isPress(next.attrs) ? { under: next.under ?? kept } : {}) }
        r.next = null
        continue
      }
      if (!r.next) {
        end({ state: 'saved' })
        return this.deps.saved()
      }
      e = { ...r.next, base: r.own }
      r.next = null
    }
  }

  /** Which lost save is the one stored, newest first. */
  private async findLost(key: string, lost: Entry<B>[]): Promise<{ version: B } | 'none' | 'lost' | 'cancelled'> {
    for (const e of [...lost].reverse()) {
      try {
        const res = await this.deps.send(key, e)
        return res ? { version: this.deps.after(e, res.version) } : 'cancelled'
      } catch (err) {
        if (this.deps.outcome(err).kind === 'lost') return 'lost'
      }
    }
    return 'none'
  }
}
