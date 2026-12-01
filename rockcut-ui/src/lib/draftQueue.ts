// D68 Stop 3 (lead decisions 6): a recipe draft's saves. One write in flight
// per draft; later commits wait and each goes with the newest lock_version
// (the last answer's). A 409 shows the server's sentence, takes the draft in
// its body, and drops everything still waiting (those were edits of a draft
// that isn't there). A failed save (no answer: network) stops the queue and
// keeps the write at its head for Retry.
//
// Stop 7 (gaps 7, 11, 13): a refusal (422) drops that write from the line
// but keeps it aside, and the state stays "failed" (Not saved, with Retry)
// until it's sent again, replaced, or dropped: the indicator never says
// Saved while a part of a save didn't go. A write from a cell carries the
// cell's `key`; a newer write from the same cell replaces one still waiting
// or refused. A 404 is the draft gone (discarded by someone else): the queue
// stops for good and says so.

export interface DraftAnswer {
  lock_version: number
}

export interface DraftWrite<V extends DraftAnswer> {
  /** Send with this lock_version; resolve with the draft the server answers. */
  send: (lockVersion: number) => Promise<V>
  /** The cell it came from: a newer write from it replaces this one. */
  key?: string
  /** This write was saved. */
  onSaved?: () => void
  /** This write was refused (its cell shows why); without it, `hooks.refused`. */
  onRefused?: (error: unknown) => void
}

export type QueueState = 'idle' | 'saving' | 'failed'

export interface DraftQueueHooks<V extends DraftAnswer> {
  /** The draft's lock_version as shown, used when nothing has answered yet. */
  lockVersion: () => number
  saved: (draft: V) => void
  conflict: (draft: V, sentence: string) => void
  refused: (error: unknown) => void
  state: (state: QueueState) => void
  /** The draft is gone (404): nothing more is sent. */
  gone?: () => void
}

interface HttpError {
  response?: { status?: number; data?: { data?: unknown; errors?: { base?: string[] } } }
}

export interface DraftQueue<V extends DraftAnswer> {
  push: (write: DraftWrite<V>) => void
  /** Send again what failed (network) and what was refused. */
  retry: () => void
  /** Forget the waiting or refused write from cell `key` (Esc put the cell back). */
  drop: (key: string) => void
  /** Writes not yet answered (in flight included). */
  pending: () => number
}

export function draftQueue<V extends DraftAnswer>(hooks: DraftQueueHooks<V>): DraftQueue<V> {
  const waiting: DraftWrite<V>[] = []
  const refused: DraftWrite<V>[] = []
  let busy = false
  let failed = false
  let gone = false
  let lock: number | null = null

  const setState = () => hooks.state(failed || refused.length > 0 ? 'failed' : busy || waiting.length > 0 ? 'saving' : 'idle')

  const without = (list: DraftWrite<V>[], key: string, from = 0) => {
    for (let i = list.length - 1; i >= from; i--) if (list[i].key === key) list.splice(i, 1)
  }

  const run = async () => {
    if (gone || busy || failed || waiting.length === 0) return setState()
    busy = true
    setState()
    const write = waiting[0]
    try {
      const draft = await write.send(lock ?? hooks.lockVersion())
      waiting.shift()
      lock = draft.lock_version
      write.onSaved?.()
      hooks.saved(draft)
    } catch (err) {
      const res = (err as HttpError).response
      if (res?.status === 409 && res.data?.data) {
        waiting.length = 0
        refused.length = 0
        const draft = res.data.data as V
        lock = draft.lock_version
        hooks.conflict(draft, res.data.errors?.base?.[0] ?? 'Someone else changed this draft. Here is the current one.')
      } else if (res?.status === 404) {
        gone = true
        waiting.length = 0
        refused.length = 0
        hooks.gone?.()
      } else if (res?.status) {
        waiting.shift()
        refused.push(write)
        if (write.onRefused) write.onRefused(err)
        else hooks.refused(err)
      } else {
        failed = true
      }
    }
    busy = false
    setState()
    void run()
  }

  return {
    push: (write) => {
      if (gone) return
      if (write.key) {
        // The head may be in flight; only what waits behind it is replaced.
        without(waiting, write.key, busy ? 1 : 0)
        without(refused, write.key)
      }
      waiting.push(write)
      void run()
    },
    retry: () => {
      failed = false
      waiting.push(...refused.splice(0))
      void run()
    },
    drop: (key) => {
      without(waiting, key, busy ? 1 : 0)
      without(refused, key)
      setState()
    },
    pending: () => waiting.length,
  }
}
