import { describe, expect, it } from 'vitest'
import { boardSaveQueue } from './boardSaveQueue'

type S = Record<string, unknown>

/** A server that applies a save when its answer is released, as the API merges keys. */
function fakeServer() {
  const stored: Record<string, S> = {}
  const sent: { board: string; changes: S; finish: () => void; fail: (e: unknown) => void }[] = []
  const send = (board: string, changes: S) =>
    new Promise<void>((resolve, reject) => {
      sent.push({
        board,
        changes,
        finish: () => {
          stored[board] = { ...stored[board], ...changes }
          resolve()
        },
        fail: reject,
      })
    })
  return { stored, sent, send }
}

const tick = () => new Promise((r) => setTimeout(r, 0))

describe('boardSaveQueue (D74 P119)', () => {
  it('an older save can’t land after a newer one: the second waits, and only the latest values go', async () => {
    const server = fakeServer()
    const save = boardSaveQueue<S>(server.send)
    const first = save('production', { mix: ['1'] })
    const second = save('production', { mix: ['1', '2'] })
    await tick()
    // Only the first is in flight.
    expect(server.sent.map((s) => s.changes)).toEqual([{ mix: ['1'] }])

    server.sent[0].finish()
    await first
    await tick()
    expect(server.sent.map((s) => s.changes)).toEqual([{ mix: ['1'] }, { mix: ['1', '2'] }])
    server.sent[1].finish()
    await second
    expect(server.stored.production).toEqual({ mix: ['1', '2'] })
  })

  it('saves made while one is in flight go as one, each key with its latest value', async () => {
    const server = fakeServer()
    const save = boardSaveQueue<S>(server.send)
    const a = save('production', { expanded: ['1'], mix: ['1'] })
    const b = save('production', { expanded: ['1', '2'] })
    const c = save('production', { mix: ['1', '2'] })
    const d = save('production', { expanded: [] })
    await tick()
    server.sent[0].finish()
    await a
    await tick()
    expect(server.sent.map((s) => s.changes)).toEqual([{ expanded: ['1'], mix: ['1'] }, { expanded: [], mix: ['1', '2'] }])
    server.sent[1].finish()
    await Promise.all([b, c, d])
    expect(server.sent).toHaveLength(2)
    expect(server.stored.production).toEqual({ expanded: [], mix: ['1', '2'] })
  })

  it('a failed save rejects the callers it carried; the next one still goes', async () => {
    const server = fakeServer()
    const save = boardSaveQueue<S>(server.send)
    const a = save('production', { span: 7 })
    const b = save('production', { span: 14 })
    await tick()
    server.sent[0].fail(new Error('timeout'))
    await expect(a).rejects.toThrow('timeout')
    await tick()
    server.sent[1].finish()
    await expect(b).resolves.toBeUndefined()
    expect(server.stored.production).toEqual({ span: 14 })
  })

  it('boards don’t wait for each other', async () => {
    const server = fakeServer()
    const save = boardSaveQueue<S>(server.send)
    void save('production', { span: 7 })
    void save('ingredients', { gravity_unit: 'plato' })
    await tick()
    expect(server.sent.map((s) => s.board)).toEqual(['production', 'ingredients'])
  })
})
