import { useState } from 'react'
import { Alert, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, TextField, Typography } from '@mui/material'
import { usePhoneBackCloses } from '../../../hooks/useBackCloses'
import { checkText, num, type ItemLot, type TurnCheck } from '../../../lib/brewDay'
import { AUTO, LotSelect } from './TurnLines'

export default function CorrectDialog({ name, unit, check, lots, onClose, onSave }: { name: string; unit: string | null; check: TurnCheck; lots: ItemLot[]; onClose: () => void; onSave: (body: Record<string, unknown>) => Promise<string | null> }) {
  const [amount, setAmount] = useState(num(check.amount, 4))
  const [lot, setLot] = useState(AUTO)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const valid = amount.trim() !== '' && Number.isFinite(Number(amount)) && Number(amount) >= 0
  usePhoneBackCloses(true, onClose)
  return (
    <Dialog open onClose={onClose} maxWidth="xs" fullWidth data-testid="turn-correct-dialog">
      <form
        noValidate
        onSubmit={async (e) => {
          e.preventDefault()
          if (busy || !valid) return
          setBusy(true)
          const body: Record<string, unknown> = { amount }
          if (lot !== AUTO) body.lots = [{ lot_id: Number(lot), amount }]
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
          {lots.length > 0 && <LotSelect lots={lots} value={lot} onChange={setLot} testId="turn-correct-lot" unit={unit} />}
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose} data-testid="turn-correct-cancel">
            Cancel
          </Button>
          <Button type="submit" variant="contained" disabled={busy || !valid} data-testid="turn-correct-save">
            {busy ? <CircularProgress size={20} /> : 'Save'}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  )
}
