import { useCallback, useEffect, useRef } from 'react'
import { prodPath, type SchedBatch } from '../../../lib/production'
import type { Result } from './flows'
import { useFlows } from './flowsContext'

type Body = Record<string, unknown>

/**
 * D66 Stop 0 (6895): the batch dialog's writes to the batch (brand,
 * template, number, volume, recipe and turns) go one at a time, each with
 * the `lock_version` the previous reply gave. Two Saves tapped before the
 * first answers (a slow network) both land; neither is refused as stale.
 * A refresh (another person's change, a 409) can only raise it: a batch's
 * `lock_version` only grows (Undo leaves it alone, D67 QA gap 8).
 */
export function useBatchSave(batch: SchedBatch) {
  const flows = useFlows()
  const lock = useRef(batch.lock_version)
  const chain = useRef<Promise<unknown>>(Promise.resolve())

  useEffect(() => {
    if (batch.lock_version != null && batch.lock_version > (lock.current ?? -1)) lock.current = batch.lock_version
  }, [batch.lock_version])

  const id = batch.id
  return useCallback(
    <T extends Body = Body>(body: Body, message: string | ((data: T & { batches?: SchedBatch[] }) => string)): Promise<Result<T & { batches?: SchedBatch[] }>> => {
      const next = chain.current.then(async () => {
        const r = await flows.write<T & { batches?: SchedBatch[] }>((a) => a.patch(prodPath('batches', id), { ...body, lock_version: lock.current }), message)
        const mine = r.ok ? r.data.batches?.find((b) => b.id === id) : undefined
        if (mine?.lock_version != null && mine.lock_version > (lock.current ?? -1)) lock.current = mine.lock_version
        return r
      })
      chain.current = next.catch(() => undefined)
      return next
    },
    [flows, id],
  )
}

export type BatchSave = ReturnType<typeof useBatchSave>
