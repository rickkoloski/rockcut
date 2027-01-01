import { describe, expect, it } from 'vitest'
import type { ReadingAttrs } from './Readings'
import { ReadingQueue, type Entry, type QueueSave, type RowEntry, type Version } from './readingQueue'

// D73 Stop 7d: a reading row's saves against a small stand-in for the API
// (`BrewDay.set_reading` and `clear_reading`: the lock, the client id, one
// Log line per write). Each save waits until the test answers it.

type Stored = { attrs: ReadingAttrs; version: number; clientId: string } | null
const LOST = new Error('lost')
const REFUSED = new Error('refused')
const STALE = new Error('stale')

function rig(stored: Stored = null) {
  const s = { stored, log: [] as string[], sent: 0, row: {} as RowEntry, save: null as QueueSave | null, refused: 0, conflicts: [] as string[], quiet: [] as boolean[] }
  const waiting: ((how: 'ok' | 'unreached' | 'unanswered' | 'refuse' | 'cancel') => void)[] = []
  const write = (e: Entry): Version => {
    const now = s.stored
    if (e.attrs == null) {
      if (!now) return null
      if (now.version !== e.base) throw STALE
      s.stored = null
      s.log.push('cleared')
      return null
    }
    if (now && now.clientId === e.clientId) return now.version
    if ((now?.version ?? null) !== e.base) throw STALE
    s.stored = { attrs: e.attrs, version: (now?.version ?? 0) + 1, clientId: e.clientId }
    s.log.push(JSON.stringify(e.attrs))
    return s.stored.version
  }
  const queue = new ReadingQueue({
    send: (_key, e) =>
      new Promise((resolve, reject) => {
        s.sent++
        waiting.push((how) => {
          if (how === 'cancel') return resolve(null)
          if (how === 'unreached') return reject(LOST)
          if (how === 'refuse') return reject(REFUSED)
          try {
            const version = write(e)
            return how === 'unanswered' ? reject(LOST) : resolve({ version })
          } catch (err) {
            return reject(how === 'unanswered' ? LOST : (err as Error))
          }
        })
      }),
    outcome: (err) => ({ kind: err === LOST ? 'lost' : err === STALE ? 'stale' : 'refused', message: (err as Error).message }),
    show: (_key, row, save) => Object.assign(s, { row, save }),
    refused: () => s.refused++,
    conflict: (_key, _message, newest) => s.conflicts.push(newest.typed),
    saved: (quiet) => s.quiet.push(quiet),
  })
  let id = 0
  const at = (t: string | null): ReadingAttrs => (t == null ? null : { at: t })
  return {
    s,
    enter: (t: string | null, o: { back?: boolean; base?: Version; under?: string } = {}) => {
      const entry = (x: string | null): Entry => ({ attrs: at(x), typed: String(x), clientId: `c${++id}`, base: o.base !== undefined ? o.base : (s.stored?.version ?? null) })
      return queue.enter('boil', { ...entry(t), ...(o.under ? { under: entry(o.under) } : {}) }, !!o.back)
    },
    retry: () => queue.retry('boil'),
    answer: async (how: Parameters<(typeof waiting)[number]>[0] = 'ok') => {
      expect(waiting.length, 'a save is out').toBe(1)
      waiting.shift()!(how)
      for (let i = 0; i < 10; i++) await Promise.resolve()
    },
    idle: () => expect(waiting.length).toBe(0),
    other: (t: string) => (s.stored = { attrs: at(t), version: (s.stored?.version ?? 0) + 1, clientId: 'other' }),
  }
}
const saved = (t: string): Stored => ({ attrs: { at: t }, version: 3, clientId: 'before' })
const logged = (...t: (string | null)[]) => t.map((x) => (x == null ? 'cleared' : JSON.stringify({ at: x })))

describe('one save at a time', () => {
  it('back to the old value while the first is out: both are written, and the last one stays', async () => {
    const r = rig(saved('22:30'))
    r.enter('22:40')
    r.enter('22:30', { back: true })
    expect(r.s.sent).toBe(1)
    await r.answer()
    expect(r.s.save).toEqual({ state: 'saving' })
    await r.answer()
    r.idle()
    expect(r.s.stored).toMatchObject({ attrs: { at: '22:30' }, version: 5 })
    expect(r.s.log).toEqual(logged('22:40', '22:30'))
    expect(r.s.save).toEqual({ state: 'saved' })
    expect(r.s.row).toEqual({ own: 5 })
  })

  it('of several, only the newest is sent; a clear too', async () => {
    const r = rig()
    r.enter('1')
    r.enter('2')
    r.enter('3')
    await r.answer()
    await r.answer()
    r.idle()
    expect(r.s.log).toEqual(logged('1', '3'))
    r.enter('4')
    r.enter(null)
    await r.answer()
    await r.answer()
    expect(r.s.stored).toBeNull()
    r.enter('5')
    await r.answer()
    expect(r.s.stored).toMatchObject({ version: 1 })
  })

  it('a double tap is one save, and back to what is on its way sends nothing more', async () => {
    const r = rig()
    r.enter('1')
    expect(r.enter('1')).toBe(false)
    r.enter('2')
    r.enter('1')
    await r.answer()
    r.idle()
    expect(r.s.log).toEqual(logged('1'))
  })

  it("nothing on its way and the stored value again: nothing's sent", () => {
    const r = rig(saved('1'))
    expect(r.enter('1', { back: true })).toBe(false)
    expect(r.s.sent).toBe(0)
  })
})

describe('lost', () => {
  it('the newest is what Retry sends, whether or not the lost one was stored', async () => {
    for (const how of ['unreached', 'unanswered'] as const) {
      const r = rig(saved('1'))
      r.enter('2')
      r.enter('3')
      await r.answer(how)
      r.idle()
      expect(r.s.save).toMatchObject({ state: 'failed' })
      expect(r.s.row.entered).toEqual({ at: '3' })
      r.retry()
      await r.answer()
      // Refused as changed: the lost one is asked for again, and it's there.
      if (how === 'unanswered') {
        await r.answer()
        await r.answer()
      }
      r.idle()
      expect(r.s.stored!.attrs).toEqual({ at: '3' })
      expect(r.s.log).toEqual(how === 'unanswered' ? logged('2', '3') : logged('3'))
      expect(r.s.conflicts).toEqual([])
    }
  })

  it('a Retry of the same entry writes once', async () => {
    const r = rig()
    r.enter('1')
    await r.answer('unanswered')
    r.enter('1', { base: null })
    await r.answer()
    r.idle()
    expect(r.s.log).toEqual(logged('1'))
    expect(r.s.save).toEqual({ state: 'saved' })
  })

  it('typed again after "Not saved", the old value or a clear included', async () => {
    const r = rig(saved('1'))
    r.enter('2')
    await r.answer('unanswered')
    r.enter('1', { back: true, base: 3 })
    await r.answer()
    await r.answer()
    await r.answer()
    r.idle()
    expect(r.s.stored!.attrs).toEqual({ at: '1' })

    const empty = rig()
    empty.enter('2')
    await empty.answer('unanswered')
    empty.enter(null, { back: true, base: null })
    await empty.answer()
    await empty.answer()
    await empty.answer()
    empty.idle()
    expect(empty.s.stored).toBeNull()
    expect(empty.s.conflicts).toEqual([])
  })

  it("someone else's change after a lost save is still someone else's", async () => {
    const r = rig(saved('1'))
    r.enter('2')
    await r.answer('unreached')
    r.other('9')
    r.enter('3', { base: 3 })
    await r.answer()
    await r.answer()
    r.idle()
    expect(r.s.conflicts).toEqual(['3'])
    expect(r.s.stored!.attrs).toEqual({ at: '9' })
  })
})

describe('refused', () => {
  it("someone else's change in between: the newest entry is the one refused", async () => {
    const r = rig(saved('1'))
    r.enter('2')
    r.enter('3')
    r.other('9')
    await r.answer()
    r.idle()
    expect(r.s.conflicts).toEqual(['3'])
    expect(r.s.row.entered).toBeUndefined()

    const late = rig(saved('1'))
    late.enter('2')
    late.enter('3')
    await late.answer()
    late.other('9')
    await late.answer()
    late.idle()
    expect(late.s.conflicts).toEqual(['3'])
  })

  it('for another reason: said, and the newer entry is still tried', async () => {
    const r = rig(saved('1'))
    r.enter('2')
    r.enter('3')
    await r.answer('refuse')
    expect(r.s.refused).toBe(1)
    await r.answer()
    expect(r.s.log).toEqual(logged('3'))
    expect(r.s.quiet).toEqual([true])
  })
})

describe('the staff code cancelled', () => {
  it('what was typed stays with Retry, until it is saved or put back', async () => {
    const r = rig(saved('1'))
    r.enter('2')
    await r.answer('cancel')
    expect(r.s.save).toEqual({ state: 'failed' })
    expect(r.s.row.entered).toEqual({ at: '2' })
    expect(r.enter('1', { back: true })).toBe(true)
    expect(r.s.save).toBeNull()
    expect(r.s.sent).toBe(1)
    r.enter('2')
    await r.answer('cancel')
    r.retry()
    await r.answer()
    expect(r.s.log).toEqual(logged('2'))
  })

  it('Now leaves the row as it was: nothing, or what was typed before it', async () => {
    const r = rig(saved('1'))
    r.enter('now')
    await r.answer('cancel')
    expect(r.s.save).toBeNull()
    expect(r.s.row.entered).toBeUndefined()
    r.enter('now', { under: '2' })
    await r.answer('cancel')
    expect(r.s.row.entered).toEqual({ at: '2' })
    r.enter('now')
    await r.answer('cancel')
    expect(r.s.save).toEqual({ state: 'failed' })
    expect(r.s.row.entered).toEqual({ at: '2' })
  })
})
