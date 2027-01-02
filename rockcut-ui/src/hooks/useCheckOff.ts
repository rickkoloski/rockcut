import { useCallback } from 'react'
import { useFlows, type StepRef } from '../pages/production/Gantt/flowsContext'
import { coloradoToday } from '../lib/tasks'
import type { Result } from '../pages/production/Gantt/flows'

/** The day Brew day is checked off on: its brew date, or today with none. */
export const brewDayDoneOn = (step: { brewed_on?: string | null }) => step.brewed_on ?? coloradoToday()

/**
 * D72 Stop 4 (spec §10, decision 31): the one brew-day check-off, for the
 * Gantt's step dialog and the turn screen's Check off now. Both go through
 * the schedule flows (`FlowsProvider`): the early or late question, the
 * batch-number prompt, No brew record, the move prompt, and the Undo
 * snackbar. The turn screen wraps itself in a `FlowsProvider` given its own
 * request runner (the hold's staff code on the brewhouse device); the Gantt
 * and the boards use the provider's default (`useActing`).
 *
 * `checkOff(step, doneOn, batchLabel)` checks off on `doneOn`;
 * `checkOffNow(step, batchLabel)` on today (Colorado). Null when cancelled.
 *
 * D73 Stop 7g (gap 20): the turn screen and the batch page check Brew day off
 * with `checkOffBrewDay`, on the day it was brewed (the API's `brewed_on`: its
 * day's first turn's brew date), however much later it's pressed.
 */
export default function useCheckOff() {
  const flows = useFlows()
  const checkOff = useCallback(
    (step: StepRef, doneOn: string, batchLabel: string | null): Promise<Result | null> => flows.checkOff(step, doneOn, batchLabel),
    [flows],
  )
  const checkOffNow = useCallback((step: StepRef, batchLabel: string | null) => checkOff(step, coloradoToday(), batchLabel), [checkOff])
  const checkOffBrewDay = useCallback(
    (step: StepRef & { brewed_on?: string | null }, batchLabel: string | null) => checkOff(step, brewDayDoneOn(step), batchLabel),
    [checkOff],
  )
  return { checkOff, checkOffNow, checkOffBrewDay }
}
