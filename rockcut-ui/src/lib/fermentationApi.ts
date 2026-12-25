// D69 Stop 2: the Fermentation screen's reads and writes. Kept apart from
// lib/fermentation.ts (the Gantt's prompt imports its words; no axios there).

import api from './api'
import { codedApi } from './codedApi'
import { prodPath } from './production'
import type { FermScreen, FermWrite } from './fermentation'

export async function fetchFerm(batchId: number): Promise<FermScreen> {
  const res = await api.get<{ data: FermScreen }>(prodPath('batches', batchId, 'fermentation'))
  return res.data.data
}

/** One write, with the brewhouse device's staff code in the body (`code` undefined for people). */
export const fermApi = (code: string | undefined) => {
  const a = codedApi(code)
  return {
    check: (batchId: number, body: { lines: { key: string; amount?: string; lots?: { lot_id: number; amount: string }[] }[]; added_at?: string; client_id: string; group?: string }) =>
      a.post<FermWrite>(prodPath('batches', batchId, 'fermentation', 'checks'), body),
    correct: (checkId: number, body: Record<string, unknown>) => a.patch<FermWrite>(prodPath('fermentation_checks', checkId), body),
    uncheck: (checkId: number, lockVersion: number) =>
      api.delete<FermWrite>(prodPath('fermentation_checks', checkId), { data: { lock_version: lockVersion, ...(code ? { staff_code: code } : {}) } }),
    remove: (batchId: number, key: string) => a.delete<FermWrite>(prodPath('batches', batchId, 'fermentation', 'lines', encodeURIComponent(key))),
    /** L5: + Add to the Gantt: D48's add step (a Dry hop or Addition step that day; Undo as on the Gantt). */
    addStep: (batchId: number, stepTypeId: number, dueOn: string) =>
      a.post<{ data: unknown; undo_token?: string; recorded_as?: string }>(prodPath('batches', batchId, 'steps'), { step_type_id: stepTypeId, due_on: dueOn }),
  }
}
