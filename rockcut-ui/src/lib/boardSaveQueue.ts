/**
 * D74 (Stop 6e, P119): one board-settings save in flight per board. A save
 * made while one is in flight waits for it; saves made meanwhile go as one,
 * each key with its latest value, so an older value can't reach the server
 * after a newer one. Each caller's promise settles with the save that carried
 * its values.
 */
export function boardSaveQueue<T extends Record<string, unknown>>(send: (board: string, changes: T) => Promise<unknown>) {
  type Waiter = { resolve: () => void; reject: (e: unknown) => void }
  const boards = new Map<string, { busy: boolean; queued: T | null; waiters: Waiter[] }>()

  const run = (board: string) => {
    const b = boards.get(board)!
    if (b.busy || !b.queued) return
    const changes = b.queued
    const waiters = b.waiters
    b.queued = null
    b.waiters = []
    b.busy = true
    send(board, changes).then(
      () => waiters.forEach((w) => w.resolve()),
      (e: unknown) => waiters.forEach((w) => w.reject(e)),
    ).finally(() => {
      b.busy = false
      if (b.queued) run(board)
      else boards.delete(board)
    })
  }

  return (board: string, changes: T): Promise<void> =>
    new Promise<void>((resolve, reject) => {
      const b = boards.get(board) ?? { busy: false, queued: null, waiters: [] }
      boards.set(board, b)
      b.queued = { ...(b.queued ?? {}), ...changes } as T
      b.waiters.push({ resolve, reject })
      run(board)
    })
}
