import { useState } from 'react'
import { Alert, Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, TextField, Typography } from '@mui/material'
import { usePhoneBackCloses } from '../../../hooks/useBackCloses'
import { checkText, num, numEntry, scaledSplit, type ItemLot, type TurnCheck } from '../../../lib/brewDay'
import { clockTime } from '../../../lib/timers'
import { nowOn, todayOf, type TurnClock } from '../../../lib/turnTimes'
import { DayPicker } from './TimeControls'
import useDayPick from './useDayPick'
import { AUTO, LotSelect } from './TurnLines'

/** The Fermentation screen's: no day buttons (its Added at names its own day). */
const NO_CLOCK: TurnClock = { days: [], startedAt: null, times: {}, now: 0 }

export default function CorrectDialog({
  name,
  unit,
  check,
  lots,
  onClose,
  onSave,
  added,
  turn,
}: {
  name: string
  unit: string | null
  check: TurnCheck
  lots: ItemLot[]
  onClose: () => void
  onSave: (body: Record<string, unknown>) => Promise<string | null>
  /** D69 Stop 2: the Fermentation screen's Added at, a day as well ("2026-12-18 09:10"); the turn's is HH:MM. */
  added?: { shown: string; helper: string }
  /** D73: the turn screen's clock and what Added at is measured from: its day buttons and Now, once the brew date has passed. */
  turn?: { clock: TurnClock; anchor: number | null }
}) {
  const [amount, setAmount] = useState(numEntry(check.amount, 4))
  const [lot, setLot] = useState(AUTO)
  // D72 §5.1: when it went in ("09:50"); sent only when changed.
  const shownAdded = added?.shown ?? check.added_time ?? check.time ?? ''
  const [addedAt, setAddedAt] = useState(shownAdded)
  const day = useDayPick(turn?.clock ?? NO_CLOCK, turn?.anchor ?? null, check.added_date ?? null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const valid = amount.trim() !== '' && Number.isFinite(Number(amount)) && Number(amount) >= 0
  // D72 Stop 6c gap 25: a split check keeps its split, scaled, unless a lot is picked. Shown before Save; a lot
  // that can't cover its share (what's on hand plus what this check drew from it) asks for a pick.
  const splitCheck = new Set(check.lots.map((l) => l.lot_id)).size > 1
  const shares = splitCheck && lot === AUTO && valid ? scaledSplit(check, amount) : null
  const available = (lotId: number) => {
    const it = lots.find((l) => l.id === lotId)
    if (!it || it.on_hand == null) return null
    return Number(it.on_hand) + check.lots.filter((l) => l.lot_id === lotId).reduce((t, l) => t + Number(l.amount), 0)
  }
  const shortShare = shares?.find((sh) => {
    const has = available(sh.lot_id)
    return has != null && sh.amount > has + 1e-9
  })
  usePhoneBackCloses(true, onClose)
  return (
    <Dialog open onClose={onClose} maxWidth="xs" fullWidth data-testid="turn-correct-dialog">
      <form
        noValidate
        onSubmit={async (e) => {
          e.preventDefault()
          if (busy || !valid || shortShare) return
          setBusy(true)
          const body: Record<string, unknown> = { amount }
          if (lot !== AUTO) body.lots = [{ lot_id: Number(lot), amount }]
          const dayChanged = day.on && day.day != null && day.day !== check.added_date
          if (addedAt.trim() !== '' && (addedAt.trim() !== shownAdded || dayChanged)) {
            body.added_at = addedAt.trim()
            if (day.on && day.day) body.added_day = day.day
          }
          const err = await onSave(body)
          setBusy(false)
          setError(err)
        }}
      >
        <DialogTitle>Change {name}</DialogTitle>
        <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '8px !important' }}>
          <Typography variant="body2" color="text.secondary">
            Checked: {checkText(check)}. Changing it puts back what it took and takes the new amount.
          </Typography>
          {error && (
            <Alert severity="error" data-testid="turn-correct-error">
              {error}
            </Alert>
          )}
          <TextField label={`Amount (${unit ?? ''})`} value={amount} onChange={(e) => setAmount(e.target.value)} slotProps={{ htmlInput: { inputMode: 'decimal', 'data-testid': 'turn-correct-amount' } }} />
          {lots.length > 0 && <LotSelect lots={lots} value={lot} onChange={setLot} testId="turn-correct-lot" unit={unit} autoLabel={splitCheck ? 'Same lots, scaled' : undefined} />}
          {shares && !shortShare && (
            <Typography variant="body2" data-testid="turn-correct-draws">
              Draws {shares.map((sh) => `${sh.lot_number} ${num(sh.amount)} ${unit ?? ''}`.trim()).join(' + ')}: the same split, scaled.
            </Typography>
          )}
          {shortShare && (
            <Alert severity="warning" data-testid="turn-correct-short">
              Lot {shortShare.lot_number} has {num(available(shortShare.lot_id))} {unit}, less than its share of the new amount ({num(shortShare.amount)} {unit}). Pick the lot to draw from.
            </Alert>
          )}
          <TextField label="Added at" helperText={added?.helper ?? 'HH:MM, when it went in'} value={addedAt} onChange={(e) => (setAddedAt(e.target.value), day.typed(e.target.value))} slotProps={{ htmlInput: { inputMode: 'numeric', 'data-testid': 'turn-correct-added-at' } }} />
          {turn && day.on && (
            <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap' }}>
              <DayPicker days={turn.clock.days} value={day.day} onPick={day.pick} testId="turn-correct-added" />
              {nowOn(turn.clock) && (
                <Button
                  size="small"
                  variant="outlined"
                  onClick={() => {
                    setAddedAt(clockTime(turn.clock.now))
                    day.pick(todayOf(turn.clock))
                  }}
                  data-testid="turn-correct-added-now"
                >
                  Now
                </Button>
              )}
            </Box>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose} data-testid="turn-correct-cancel">
            Cancel
          </Button>
          <Button type="submit" variant="contained" disabled={busy || !valid || !!shortShare} data-testid="turn-correct-save">
            {busy ? <CircularProgress size={20} /> : 'Save'}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  )
}
