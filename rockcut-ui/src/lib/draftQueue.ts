// D68 Stop 3 (lead decisions 6): a recipe draft's saves. One write in flight
// per draft; later commits wait and each goes with the newest lock_version
// (the last answer's). A 409 shows the server's sentence, takes the draft in
// its body, and drops everything still waiting (those were edits of a draft
// that isn't there). A refusal (422) drops that write only and says why. A
// failed save (no answer: network) stops the queue and keeps the write at
// its head for Retry.

export interface DraftAnswer {
  lock_version: number
}

export interface DraftWrite<V extends DraftAnswer> {
  /** Send with this lock_version; resolve with the draft the server answers. */
  send: (lockVersion: number) => Promise<V>
}

export type QueueState = 'idle' | 'saving' | 'failed'

export interface DraftQueueHooks<V extends DraftAnswer> {
  /** The draft's lock_version as shown, used when nothing has answered yet. */
  lockVersion: () => number
  saved: (draft: V) => void
  conflict: (draft: V, sentence: string) => void
  refused: (error: unknown) => void
  state: (state: QueueState) => void
}

interface HttpError {
  response?: { status?: number; data?: { data?: unknown; errors?: { base?: string[] } } }
}

export interface DraftQueue<V extends DraftAnswer> {
  push: (write: DraftWrite<V>) => void
  retry: () => void
  /** Writes not yet answered (in flight included). */
  pending: () => number
}

export function draftQueue<V extends DraftAnswer>(hooks: DraftQueueHooks<V>): DraftQueue<V> {
  const waiting: DraftWrite<V>[] = []
  let busy = false
  let failed = false
  let lock: number | null = null

  const setState = () => hooks.state(failed ? 'failed' : busy || waiting.length > 0 ? 'saving' : 'idle')

  const run = async () => {
    if (busy || failed || waiting.length === 0) return setState()
    busy = true
    setState()
    const write = waiting[0]
    try {
      const draft = await write.send(lock ?? hooks.lockVersion())
      waiting.shift()
      lock = draft.lock_version
      hooks.saved(draft)
    } catch (err) {
      const res = (err as HttpError).response
      if (res?.status === 409 && res.data?.data) {
        waiting.length = 0
        const draft = res.data.data as V
        lock = draft.lock_version
        hooks.conflict(draft, res.data.errors?.base?.[0] ?? 'Someone else changed this draft. Here is the current one.')
      } else if (res?.status) {
        waiting.shift()
        hooks.refused(err)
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
      waiting.push(write)
      void run()
    },
    retry: () => {
      failed = false
      void run()
    },
    pending: () => waiting.length,
  }
}
