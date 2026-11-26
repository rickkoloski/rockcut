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
