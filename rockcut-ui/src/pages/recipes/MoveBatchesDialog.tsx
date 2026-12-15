import { useState } from 'react'
import { Alert, Checkbox, FormControlLabel, Typography, Box } from '@mui/material'
import ConfirmDialog from '../../components/ConfirmDialog'
import parseApiError from '../../lib/parseApiError'
import { dayLabel } from '../../lib/gantt'
import { moveBatches, type MoveCandidate } from '../../lib/recipes'

interface Props {
  /** The version just published ("1.1"). */
  versionId: number
  versionLabel: string
  batches: MoveCandidate[]
  onClose: (moved: number) => void
}

/**
 * D67 §4.3 (decision 2): after a publish, the unbrewed batches on the
 * recipe's earlier versions, one row each (label, brand, brew day, version
 * now). Planned ones start ticked, pencilled ones unticked. **Move** moves
 * the ticked ones; **Not now** moves none. Phone Back closes it (ConfirmDialog).
 */
export default function MoveBatchesDialog({ versionId, versionLabel, batches, onClose }: Props) {
  const [ticked, setTicked] = useState<Set<number>>(() => new Set(batches.filter((b) => !b.pencilled).map((b) => b.batch_id)))
  const [error, setError] = useState<string | null>(null)

  const toggle = (id: number) =>
    setTicked((s) => {
      const next = new Set(s)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  const move = async () => {
    if (ticked.size === 0) return onClose(0)
    try {
      const moved = await moveBatches(versionId, [...ticked])
      onClose(moved.length)
    } catch (e) {
      setError(parseApiError(e))
    }
  }

  return (
    <ConfirmDialog
      open
      onClose={() => onClose(0)}
      onConfirm={move}
      title={`Move batches to ${versionLabel}?`}
      message="These batches haven’t been brewed and use an earlier version of this recipe. Tick the ones to move."
      confirmLabel="Move"
      confirmColor="primary"
      cancelLabel="Not now"
      testId="move-batches-dialog"
    >
      <Box sx={{ display: 'flex', flexDirection: 'column', mt: 1 }}>
        {batches.map((b) => (
          <FormControlLabel
            key={b.batch_id}
            sx={{ alignItems: 'flex-start', mr: 0 }}
            control={
              <Checkbox
                checked={ticked.has(b.batch_id)}
                onChange={() => toggle(b.batch_id)}
                slotProps={{ input: { 'data-testid': `move-batch-${b.batch_id}`, 'aria-label': `${b.brand ?? ''} ${b.label}` } as object }}
              />
            }
            label={
              <Box sx={{ pt: 1 }}>
                <Typography variant="body2" component="span" sx={{ fontWeight: 600 }}>
                  {b.brand} {b.label}
                </Typography>
                <Typography variant="body2" component="span" color="text.secondary">
                  {' · '}
                  {[b.brew_on && `brew day ${dayLabel(b.brew_on)}`, `on ${b.version_label}`, b.pencilled && 'pencilled in'].filter(Boolean).join(' · ')}
                </Typography>
              </Box>
            }
          />
        ))}
      </Box>
      {error && (
        <Alert severity="error" sx={{ mt: 1 }} data-testid="move-batches-error">
          {error}
        </Alert>
      )}
    </ConfirmDialog>
  )
}
