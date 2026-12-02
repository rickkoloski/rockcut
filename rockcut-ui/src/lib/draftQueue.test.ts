import { describe, expect, it } from 'vitest'
import { draftQueue, type QueueState } from './draftQueue'

// D68 Stop 3 (lead decisions 6): one save in flight, the newest
// lock_version, 409 drops the queue, a refusal drops one write, a network
// failure waits for Retry.

type V = { lock_version: number; note: string }

function deferred<T>() {
  let resolve!: (v: T) => void
  let reject!: (e: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const flush = () => new Promise((r) => setTimeout(r, 0))

function setup(start = 1) {
  const log: { saved: V[]; conflicts: [V, string][]; refused: unknown[]; states: QueueState[] } = { saved: [], conflicts: [], refused: [], states: [] }
  const q = draftQueue<V>({
    lockVersion: () => start,
    saved: (v) => log.saved.push(v),
    conflict: (v, s) => log.conflicts.push([v, s]),
    refused: (e) => log.refused.push(e),
    state: (s) => log.states.push(s),
  })
  return { q, log }
}

describe('draftQueue', () => {
  it('sends one at a time, each with the lock_version the last answer gave', async () => {
    const { q, log } = setup(5)
    const sent: number[] = []
    const first = deferred<V>()
    q.push({ send: (lock) => (sent.push(lock), first.promise) })
    q.push({ send: async (lock) => (sent.push(lock), { lock_version: lock + 1, note: 'b' }) })
    q.push({ send: async (lock) => (sent.push(lock), { lock_version: lock + 1, note: 'c' }) })
    await flush()
    expect(sent).toEqual([5])
    expect(q.pending()).toBe(3)
    first.resolve({ lock_version: 6, note: 'a' })
    await flush()
    await flush()
    expect(sent).toEqual([5, 6, 7])
    expect(log.saved.map((v) => v.note)).toEqual(['a', 'b', 'c'])
    expect(log.states.at(-1)).toBe('idle')
  })

  it('a 409 takes the server draft and drops every waiting write', async () => {
    const { q, log } = setup(1)
    const sent: string[] = []
    const current = { lock_version: 9, note: 'theirs' }
    q.push({
      send: async () => {
        sent.push('a')
        throw { response: { status: 409, data: { data: current, errors: { base: ['Someone else changed this draft. Here is the current one.'] } } } }
      },
    })
    q.push({ send: async () => (sent.push('b'), { lock_version: 10, note: 'b' }) })
    await flush()
    await flush()
    expect(sent).toEqual(['a'])
    expect(log.conflicts).toEqual([[current, 'Someone else changed this draft. Here is the current one.']])
    expect(q.pending()).toBe(0)
    // The next edit goes with the server draft's lock_version.
    let lock = 0
    q.push({ send: async (l) => ((lock = l), { lock_version: l + 1, note: 'next' }) })
    await flush()
    expect(lock).toBe(9)
  })

  it('a refusal drops that write only; the next goes', async () => {
    const { q, log } = setup(1)
    q.push({ send: async () => Promise.reject({ response: { status: 422, data: { errors: { amount_text: ['x'] } } } }) })
    q.push({ send: async (l) => ({ lock_version: l + 1, note: 'ok' }) })
    await flush()
    await flush()
    expect(log.refused).toHaveLength(1)
    expect(log.saved.map((v) => v.note)).toEqual(['ok'])
  })

  // Stop 7 gap 7: never Saved right after a refusal. Stop 8 (DEV gaps 1, 3):
  // but no Retry for it either (sending it again gets the same answer); a
  // later save that goes reads Saved.
  it('after a refusal the state is refused (no Retry) until a later save goes; Retry does not send it again', async () => {
    const { q, log } = setup(1)
    let tries = 0
    q.push({
      send: async () => {
        tries += 1
        throw { response: { status: 422, data: { errors: { mash_oz: ['Use at most 3 decimals'] } } } }
      },
    })
    await flush()
    expect(log.states.at(-1)).toBe('refused')
    q.retry()
    await flush()
    expect(tries).toBe(1)
    expect(log.states.at(-1)).toBe('refused')
    q.push({ send: async (l) => ({ lock_version: l + 1, note: 'line' }) })
    await flush()
    await flush()
    expect(log.saved.map((v) => v.note)).toEqual(['line'])
    expect(log.states.at(-1)).toBe('idle')
  })

  // Stop 8: a 5xx is a failure Retry can fix: kept at the head, Not saved with Retry.
  it('a 5xx stops the queue and keeps the write for Retry', async () => {
    const { q, log } = setup(1)
    let tries = 0
    q.push({
      send: async (l) => {
        tries += 1
        if (tries === 1) throw { response: { status: 503 } }
        return { lock_version: l + 1, note: 'again' }
      },
    })
    await flush()
    expect(log.states.at(-1)).toBe('failed')
    expect(log.refused).toHaveLength(0)
    q.retry()
    await flush()
    await flush()
    expect(log.saved.map((v) => v.note)).toEqual(['again'])
    expect(log.states.at(-1)).toBe('idle')
  })

  // Stop 8 (DEV gap 3): the version can't be changed now; nothing more goes.
  it('halt drops what waits and sends nothing more', async () => {
    const { q, log } = setup(1)
    const sent: string[] = []
    q.push({ send: async () => (sent.push('a'), Promise.reject({ response: { status: 422 } })) })
    q.push({ send: async (l) => (sent.push('b'), { lock_version: l + 1, note: 'b' }) })
    q.halt()
    await flush()
    await flush()
    q.push({ send: async (l) => (sent.push('c'), { lock_version: l + 1, note: 'c' }) })
    await flush()
    expect(sent).toEqual(['a'])
    expect(log.states.at(-1)).toBe('idle')
  })

  // Stop 7 gaps 4, 13: a cell's refused write is replaced by its next one, or dropped.
  it("a cell's newer write replaces its refused one; drop forgets it", async () => {
    const { q, log } = setup(1)
    const refusedBy: string[] = []
    q.push({ key: 'c1', send: async () => Promise.reject({ response: { status: 422 } }), onRefused: () => refusedBy.push('c1') })
    await flush()
    expect(refusedBy).toEqual(['c1'])
    expect(log.refused).toHaveLength(0)
    expect(log.states.at(-1)).toBe('refused')
    let saved = false
    q.push({ key: 'c1', send: async (l) => ({ lock_version: l + 1, note: 'fixed' }), onSaved: () => (saved = true) })
    await flush()
    await flush()
    expect(saved).toBe(true)
    expect(log.states.at(-1)).toBe('idle')

    q.push({ key: 'c2', send: async () => Promise.reject({ response: { status: 422 } }), onRefused: () => {} })
    await flush()
    expect(log.states.at(-1)).toBe('refused')
    q.drop('c2')
    expect(log.states.at(-1)).toBe('idle')
  })

  // Stop 7 gap 11: the draft was discarded by someone else.
  it('a 404 says the draft is gone and sends nothing more', async () => {
    const { q, log } = setup(1)
    let gone = 0
    const q2 = draftQueue<V>({ lockVersion: () => 1, saved: (v) => log.saved.push(v), conflict: () => {}, refused: () => {}, state: (s) => log.states.push(s), gone: () => (gone += 1) })
    void q
    const sent: string[] = []
    q2.push({ send: async () => (sent.push('a'), Promise.reject({ response: { status: 404 } })) })
    q2.push({ send: async (l) => (sent.push('b'), { lock_version: l + 1, note: 'b' }) })
    await flush()
    await flush()
    q2.push({ send: async (l) => (sent.push('c'), { lock_version: l + 1, note: 'c' }) })
    await flush()
    expect(gone).toBe(1)
    expect(sent).toEqual(['a'])
    expect(log.states.at(-1)).toBe('idle')
  })

  // Stop 8 (gap 32): Esc on the only write that failed leaves nothing to Retry.
  it('dropping the last failed write clears Not saved', async () => {
    const { q, log } = setup(1)
    q.push({ key: 'pick', send: async () => Promise.reject(new Error('Network Error')) })
    await flush()
    expect(log.states.at(-1)).toBe('failed')
    q.drop('pick')
    expect(log.states.at(-1)).toBe('idle')
    expect(q.pending()).toBe(0)
  })

  it('a network failure stops the queue and keeps the write for Retry', async () => {
    const { q, log } = setup(1)
    let tries = 0
    q.push({
      send: async (l) => {
        tries += 1
        if (tries === 1) throw new Error('Network Error')
        return { lock_version: l + 1, note: 'again' }
      },
    })
    q.push({ send: async (l) => ({ lock_version: l + 1, note: 'after' }) })
    await flush()
    expect(log.states.at(-1)).toBe('failed')
    expect(q.pending()).toBe(2)
    q.retry()
    await flush()
    await flush()
    expect(log.saved.map((v) => v.note)).toEqual(['again', 'after'])
    expect(log.states.at(-1)).toBe('idle')
  })
})
