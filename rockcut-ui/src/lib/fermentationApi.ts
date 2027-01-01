// D69 Stop 2: the Fermentation screen's reads and writes. Kept apart from
// lib/fermentation.ts (the Gantt's prompt imports its words; no axios there).

import api, { SAVE_TIMEOUT_MS } from './api'
import { codedApi } from './codedApi'
import { prodPath } from './production'
import type { FermReadings, FermScreen, FermWrite, FermYeastPitch } from './fermentation'
import type { TurnYeast } from './brewDay'

/** Stop 7b (gap 10): a dialog's save. It ends even with no answer; the re-read after it too. */
const ENDS = { timeout: SAVE_TIMEOUT_MS }

export async function fetchFerm(batchId: number): Promise<FermScreen> {
  const res = await api.get<{ data: FermScreen }>(prodPath('batches', batchId, 'fermentation'), ENDS)
  return res.data.data
}

/** D69 Stop 3: a batch's readings and FG, for the dialogs off the screen (the Gantt, the board). */
export async function fetchReadings(batchId: number): Promise<FermReadings> {
  const res = await api.get<{ data: FermReadings }>(prodPath('batches', batchId, 'fermentation', 'readings'))
  return res.data.data
}

export const pitchFormKey = (batchId: number) => ['fermentation', batchId, 'pitch_form'] as const

/** D69 Stop 4 (§8, panel 6): the Pitch form's sources for Add to pitch (today), read when the dialog opens. */
export async function fetchPitchForm(batchId: number): Promise<TurnYeast> {
  const res = await api.get<{ data: TurnYeast }>(prodPath('batches', batchId, 'fermentation', 'pitch_form'))
  return res.data.data
}

/** A reading as the API takes it (`Fermentation.Readings`). */
export interface ReadingBody {
  gravity?: string
  gravity_unit?: 'plato' | 'sg'
  temp_f?: string
  ph?: string
  at?: string
  note?: string
  client_id?: string
  lock_version?: number
}

/** One write, with the brewhouse device's staff code in the body (`code` undefined for people). */
export const fermApi = (code: string | undefined) => {
  const a = codedApi(code)
  return {
    check: (batchId: number, body: { lines: { key: string; amount?: string; lots?: { lot_id: number; amount: string }[] }[]; added_at?: string; client_id: string; group?: string }) =>
      a.post<FermWrite>(prodPath('batches', batchId, 'fermentation', 'checks'), body),
    correct: (checkId: number, body: Record<string, unknown>) => a.patch<FermWrite>(prodPath('fermentation_checks', checkId), body, ENDS),
    uncheck: (checkId: number, lockVersion: number) =>
      api.delete<FermWrite>(prodPath('fermentation_checks', checkId), { data: { lock_version: lockVersion, ...(code ? { staff_code: code } : {}) } }),
    remove: (batchId: number, key: string) => a.delete<FermWrite>(prodPath('batches', batchId, 'fermentation', 'lines', encodeURIComponent(key)), ENDS),
    /** D73 §6: a removed line's Undo. */
    putBack: (batchId: number, key: string) => a.post<FermWrite>(prodPath('batches', batchId, 'fermentation', 'lines', encodeURIComponent(key), 'put_back'), {}, ENDS),
    /** L5: + Add to the Gantt: D48's add step (a Dry hop or Addition step that day; Undo as on the Gantt). */
    addStep: (batchId: number, stepTypeId: number, dueOn: string) =>
      a.post<{ data: unknown; undo_token?: string; recorded_as?: string }>(prodPath('batches', batchId, 'steps'), { step_type_id: stepTypeId, due_on: dueOn }),
    // D69 Stop 3: readings, Set FG and + Add addition.
    addReading: (batchId: number, body: ReadingBody) => a.post<FermWrite & { reading_id: number }>(prodPath('batches', batchId, 'fermentation', 'readings'), body),
    changeReading: (readingId: number, body: ReadingBody) => a.patch<FermWrite>(prodPath('fermentation_readings', readingId), body),
    removeReading: (readingId: number, lockVersion: number) =>
      api.delete<FermWrite>(prodPath('fermentation_readings', readingId), { data: { lock_version: lockVersion, ...(code ? { staff_code: code } : {}) } }),
    /** D69 Stop 6 (decision 42): + Add note is D66's batch Add note (the same Log entry on both screens). */
    addNote: (batchId: number, body: { notes: string; at: string; client_id?: string }) => a.post<FermWrite>(prodPath('batches', batchId, 'log_entries'), body),
    setFg: (batchId: number, body: { reading_id?: number; gravity?: string; gravity_unit?: 'plato' | 'sg'; note?: string }) =>
      a.post<FermWrite>(prodPath('batches', batchId, 'fermentation', 'fg'), body),
    // D73 §5: the actual and the listed ABV, after packaging too.
    recordAbv: (batchId: number, body: object) => a.put<FermWrite>(prodPath('batches', batchId, 'fermentation', 'recorded_abv'), body, ENDS),
    listAbv: (batchId: number, body: object) => a.put<FermWrite>(prodPath('batches', batchId, 'fermentation', 'listed_abv'), body, ENDS),
    addLine: (batchId: number, body: Record<string, unknown>) => a.post<FermWrite & { key: string }>(prodPath('batches', batchId, 'fermentation', 'added_lines'), body),
    // D69 Stop 4 (§8): Add to pitch, its change, removal and Link a source.
    addPitch: (batchId: number, body: Record<string, unknown>) => a.post<FermWrite & { data: { pitch: FermYeastPitch } }>(prodPath('batches', batchId, 'fermentation', 'pitches'), body),
    correctPitch: (pitchId: number, body: Record<string, unknown>) => a.patch<FermWrite>(prodPath('fermentation_pitches', pitchId), body),
    removePitch: (pitchId: number, lockVersion: number) =>
      api.delete<FermWrite>(prodPath('fermentation_pitches', pitchId), { data: { lock_version: lockVersion, ...(code ? { staff_code: code } : {}) } }),
    linkPitch: (pitchId: number, body: Record<string, unknown>) => a.post<FermWrite>(prodPath('fermentation_pitches', pitchId, 'link'), body),
  }
}
