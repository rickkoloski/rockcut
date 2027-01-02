import { describe, expect, it } from 'vitest'
import type { ReadingAttrs } from './Readings'
import { ReadingQueue, versionAfter, type Entry, type QueueSave, type RowEntry, type Version } from './readingQueue'

// D73 Stop 7d: a reading row's saves against a small stand-in for the API
// (`BrewDay.set_reading` and `clear_reading`: the lock, the client id, one
// Log line per write). Each save waits until the test answers it.

type Stored = { attrs: ReadingAttrs; version: number; clientId: string } | null
const LOST = new Error('lost')
const REFUSED = new Error('refused')
const STALE = new Error('stale')
// Not about the value: no permission, or On schedule's time isn't that any more.
const DENIED = new Error('denied')
const MOVED = new Error('moved')

function rig(stored: Stored = null) {
  const s = { stored, log: [] as string[], sent: 0, row: {} as RowEntry, save: null as QueueSave | null, refused: [] as string[], conflicts: [] as string[] }
  const waiting: ((how: 'ok' | 'unreached' | 'unanswered' | 'refuse' | 'deny' | 'moved' | 'cancel') => void)[] = []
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
          if (how === 'deny') return reject(DENIED)
          if (how === 'moved') return reject(MOVED)
          try {
            const version = write(e)
            return how === 'unanswered' ? reject(LOST) : resolve({ version })
          } catch (err) {
            return reject(how === 'unanswered' ? LOST : (err as Error))
          }
        })
      }),
    after: versionAfter,
    outcome: (err) => ({ kind: err === LOST ? 'lost' : err === STALE ? 'stale' : err === DENIED ? 'refused' : err === MOVED ? 'moved' : 'value', message: (err as Error).message }),
    show: (_key, row, save) => Object.assign(s, { row, save }),
    refused: (_key, _err, kind, press) => s.refused.push(press ? `${kind}, press` : kind),
    conflict: (_key, _message, newest) => s.conflicts.push(newest.typed),
    saved: () => {},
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

  const why = { state: 'failed', refused: true, error: 'refused' }

  it('a refused value stays with its reason and no Retry; a new one is tried; the stored one put back sends nothing', async () => {
    const r = rig(saved('1'))
    r.enter('2')
    await r.answer('refuse')
    expect(r.s.save).toEqual(why)
    expect(r.s.row.entered).toEqual({ at: '2' })
    r.retry()
    expect(r.s.sent).toBe(1)
    expect(r.enter('1', { back: true })).toBe(true)
    expect(r.s.save).toBeNull()
    expect(r.s.row.entered).toBeUndefined()
    expect(r.s.sent).toBe(1)
    r.enter('2')
    await r.answer('refuse')
    r.enter('3')
    await r.answer()
    expect(r.s.save).toEqual({ state: 'saved' })
    expect(r.s.log).toEqual(logged('3'))
  })

  it('the newer entry is still tried, and nothing is said about the first', async () => {
    const r = rig(saved('1'))
    r.enter('2')
    r.enter('3')
    await r.answer('refuse')
    await r.answer()
    expect(r.s.log).toEqual(logged('3'))
    expect(r.s.save).toEqual({ state: 'saved' })
    expect(r.s.refused).toEqual([])
    // Put back to the stored value meanwhile: nothing more goes out.
    r.enter('4')
    r.enter('3', { back: true })
    await r.answer('refuse')
    r.idle()
    expect(r.s.save).toBeNull()
    expect(r.s.log).toEqual(logged('3'))
  })

  it("not about the value: it stays too, with its reason said on top; lost after a refusal, it's Retry again", async () => {
    const r = rig(saved('1'))
    r.enter('2')
    await r.answer('deny')
    expect(r.s.save).toEqual({ state: 'failed', refused: true })
    expect(r.s.refused).toEqual(['refused'])
    r.enter('2')
    await r.answer('unreached')
    expect(r.s.save).toEqual({ state: 'failed', error: 'lost' })
    r.retry()
    await r.answer()
    expect(r.s.log).toEqual(logged('2'))
  })

  it('a lost save, then a refused value: the lost one is found first, and is what "put back" means', async () => {
    const r = rig(saved('1'))
    r.enter('2')
    await r.answer('unanswered')
    r.enter('99', { base: 3 })
    await r.answer() // stale: the lost one is there
    await r.answer() // asked for again
    await r.answer('refuse')
    expect(r.s.save).toEqual(why)
    expect(r.s.conflicts).toEqual([])
    r.enter('2', { back: true })
    r.idle()
    expect(r.s.save).toBeNull()
    expect(r.s.log).toEqual(logged('2'))
  })

  it('Now leaves the row as it was: nothing, what was typed, or the value refused before it', async () => {
    const r = rig(saved('1'))
    r.enter('now')
    await r.answer('refuse')
    expect(r.s.save).toBeNull()
    expect(r.s.row.entered).toBeUndefined()
    expect(r.s.refused).toEqual(['value, press'])
    r.enter('2')
    await r.answer('refuse')
    r.enter('now')
    await r.answer('refuse')
    expect(r.s.save).toEqual(why)
    expect(r.s.row.entered).toEqual({ at: '2' })
    // Typed while another save was out, then Now: back on top of that save, in no one else's name.
    r.enter('3')
    r.enter('now', { under: '4' })
    await r.answer()
    await r.answer('refuse')
    expect(r.s.save).toEqual({ state: 'failed' })
    r.retry()
    await r.answer()
    expect(r.s.log).toEqual(logged('3', '4'))
    expect(r.s.conflicts).toEqual([])
  })

  it("On schedule's time moved: the row is as stored, and it's said even with a newer entry", async () => {
    const r = rig(saved('1'))
    r.enter('now')
    await r.answer('moved')
    expect(r.s.save).toBeNull()
    r.enter('now')
    r.enter('2')
    await r.answer('moved')
    await r.answer()
    expect(r.s.refused).toEqual(['moved, press', 'moved, press'])
    expect(r.s.log).toEqual(logged('2'))
  })
})

describe('the notes, whose version is their text', () => {
  it('each goes out with the text before it, and a lost one that was stored is found', async () => {
    let stored = 'old'
    let lose = false
    const sent: string[] = []
    const saves: (QueueSave | null)[] = []
    const conflicts: string[] = []
    const textOf = (e: Entry<string>) => (e.attrs as { value: string }).value
    const queue = new ReadingQueue<string>({
      // `BrewDay.set_notes`: the same text again is no change; else `previous` must be what's stored.
      send: async (_key, e) => {
        sent.push(`${e.base}>${textOf(e)}`)
        if (textOf(e) !== stored && e.base !== stored) throw STALE
        stored = textOf(e)
        if (lose) throw LOST
        return { version: stored }
      },
      after: textOf,
      outcome: (err) => ({ kind: err === LOST ? 'lost' : 'stale', message: '' }),
      show: (_key, _row, save) => saves.push(save),
      refused: () => {},
      conflict: (_key, _message, newest) => conflicts.push(textOf(newest)),
      saved: () => {},
    })
    const settle = async () => {
      for (let i = 0; i < 20; i++) await Promise.resolve()
    }
    const write = (value: string, base: string) => queue.enter('notes', { attrs: { value }, typed: value, clientId: value, base }, value === base)
    write('first', 'old')
    write('old', 'old')
    await settle()
    expect(sent).toEqual(['old>first', 'first>old'])
    lose = true
    write('second', 'old')
    await settle()
    lose = false
    write('third', 'old')
    await settle()
    expect(stored).toBe('third')
    expect(saves.at(-1)).toEqual({ state: 'saved' })
    expect(conflicts).toEqual([])
    stored = 'someone else'
    write('fourth', 'third')
    await settle()
    expect(conflicts).toEqual(['fourth'])
    expect(stored).toBe('someone else')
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
