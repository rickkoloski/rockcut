import { useState } from 'react'
import { Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, TextField, Typography } from '@mui/material'
import { usePhoneBackCloses } from '../../../hooks/useBackCloses'
import type { TurnLine } from '../../../lib/brewDay'
import type { TurnClock } from '../../../lib/turnTimes'
import { DialogSave } from '../fermentation/DialogSave'
import { checkOffHelp, plannedStart } from './addedAt'
import { DayPicker } from './TimeControls'
import useAddedAt from './useAddedAt'

/**
 * D73 Stop 2 (spec §4.4): on a turn entered later, a boil or flame out line's
 * Check asks when it went in, starting from its planned time. What it starts
 * from is read once, as it opens: a refresh never changes it. Left empty, the
 * line has no time and its IBU uses the recipe's minutes.
 */
export default function CheckOffDialog({
  line,
  amount,
  clock,
  anchor,
  onClose,
  onSave,
}: {
  line: TurnLine
  /** "2 lb", as the row has it. */
  amount: string
  clock: TurnClock
  anchor: number | null
  onClose: () => void
  /** Added at's part of the check. Null when saved (or a code wasn't given); else the refusal. */
  onSave: (added: Record<string, unknown>) => Promise<string | null>
}) {
  const [help] = useState(() => checkOffHelp(line, line.planned_added_at != null, clock.times.boil != null))
  const [start] = useState(() => plannedStart(line.planned_added_at))
  const added = useAddedAt(clock, anchor, start)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // Stop 7b (gap 10): open until the save is answered.
  usePhoneBackCloses(true, onClose, () => busy)
  const submit = async () => {
    if (busy || !added.ready()) return
    setBusy(true)
    setError(null)
    const refusal = await onSave(added.body())
    setBusy(false)
    setError(refusal)
  }
  return (
    <Dialog open onClose={() => !busy && onClose()} maxWidth="xs" fullWidth data-testid="turn-check-dialog">
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <DialogTitle sx={{ pb: 0.5 }}>
          Check off {line.name}, {amount}
        </DialogTitle>
        <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <Typography variant="body2" color="text.secondary" data-testid="turn-check-help">
            {help}
          </Typography>
          <DialogSave busy={busy} error={error} onRetry={() => void submit()} testId="turn-check" />
          <Box>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
              <TextField
                size="small"
                label="Added at"
                placeholder="HH:MM"
                autoFocus={start.text === ''}
                value={added.text}
                error={!!added.error}
                onChange={(e) => added.setText(e.target.value)}
                sx={{ width: 110 }}
                slotProps={{ inputLabel: { shrink: true }, htmlInput: { inputMode: 'numeric', 'aria-label': 'Time added', 'data-testid': 'turn-check-added-at' } }}
              />
              {added.dayOn && <DayPicker days={clock.days} value={added.day} onPick={added.pressDay} testId="turn-check-added" />}
            </Box>
            {added.error && (
              <Typography variant="caption" color="error.main" component="div" role="alert" sx={{ mt: 0.5 }} data-testid="turn-check-added-error">
                {added.error}
              </Typography>
            )}
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose} disabled={busy} data-testid="turn-check-cancel">
            Cancel
          </Button>
          <Button type="submit" variant="contained" autoFocus={start.text !== ''} disabled={busy} data-testid="turn-check-save">
            {busy ? <CircularProgress size={20} /> : 'Check off'}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  )
}
