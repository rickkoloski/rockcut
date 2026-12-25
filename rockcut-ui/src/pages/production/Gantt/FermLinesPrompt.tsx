import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Typography } from '@mui/material'
import { usePhoneBackCloses } from '../../../hooks/useBackCloses'
import { noAmount, notReady, openLineText, type OpenLine } from '../../../lib/fermentation'

export type LinesAnswer = 'all' | 'step'

/**
 * D69 §5.1 (Dialogs panel 3): checking off an addition step with lines
 * still to do. **Check all N as planned** checks them with the step (their
 * planned amounts, drawn as shown, added now); **Check off the step only**
 * leaves them to do.
 */
export default function FermLinesPrompt({
  name,
  lines,
  onCancel,
  onAnswer,
}: {
  name: string
  lines: OpenLine[]
  onCancel: () => void
  onAnswer: (a: LinesAnswer) => void
}) {
  usePhoneBackCloses(true, onCancel)
  const missing = noAmount(lines)
  const waiting = notReady(lines)
  const n = lines.length
  return (
    <Dialog open onClose={onCancel} maxWidth="sm" fullWidth data-testid="ferm-lines-prompt">
      <DialogTitle>
        {name}: {n === 1 ? '1 line' : `${n} lines`} to check
      </DialogTitle>
      <DialogContent>
        <Box component="ul" sx={{ m: 0, mb: 1.5, pl: 3, fontSize: 14 }} data-testid="ferm-lines">
          {lines.map((l) => (
            <li key={l.key} data-testid="ferm-line" style={{ overflowWrap: 'anywhere' }}>
              {openLineText(l)}
            </li>
          ))}
        </Box>
        {waiting.length > 0 && (
          <Alert severity="warning" sx={{ mb: 1 }} data-testid="ferm-lines-not-ready">
            {waiting.map((l) => l.name).join(', ')}: drawn from a location that isn't ready for use.
          </Alert>
        )}
        {missing.length > 0 && (
          <Typography variant="body2" color="text.secondary" data-testid="ferm-lines-no-amount">
            {missing.map((l) => l.name).join(', ')} {missing.length === 1 ? 'has' : 'have'} no planned amount, so only the step can be checked off here.
          </Typography>
        )}
        {/* TODO(D69 Stop 2): "Open the Fermentation screen" (Dialogs panel 3), once the screen exists. */}
      </DialogContent>
      <DialogActions sx={{ flexWrap: 'wrap', gap: 1 }}>
        <Button onClick={onCancel} data-testid="ferm-lines-cancel">
          Cancel
        </Button>
        <Button onClick={() => onAnswer('step')} data-testid="ferm-lines-step-only">
          Check off the step only
        </Button>
        <Button variant="contained" autoFocus disabled={missing.length > 0} onClick={() => onAnswer('all')} data-testid="ferm-lines-all">
          Check all {n} as planned
        </Button>
      </DialogActions>
    </Dialog>
  )
}
