import { useState } from 'react'
import { Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Table, TableBody, TableCell, TableHead, TableRow, Typography, useMediaQuery, useTheme } from '@mui/material'
import { usePhoneBackCloses } from '../../hooks/useBackCloses'
import { needAmount, needDay, plannedNeedText, type PlannedNeed } from '../../lib/plannedNeed'

/**
 * D67 §5.3, §7: "Planned need: 42 lb over 3 batches", which opens the
 * batches behind it (batch, brew day, use day, amount). `label` replaces
 * the sentence (To order's cell shows just the amount). Nothing when no
 * planned batch needs it.
 */
export default function PlannedNeedButton({ need, title, label, testId = 'planned-need' }: { need: PlannedNeed | null | undefined; title: string; label?: string; testId?: string }) {
  const [open, setOpen] = useState(false)
  if (!need) return null
  return (
    <>
      <Button size="small" variant="text" onClick={() => setOpen(true)} sx={{ textTransform: 'none', px: 0.5, minWidth: 0 }} data-testid={testId}>
        {label ?? plannedNeedText(need)}
      </Button>
      {open && <PlannedNeedDialog need={need} title={title} onClose={() => setOpen(false)} />}
    </>
  )
}

function PlannedNeedDialog({ need, title, onClose }: { need: PlannedNeed; title: string; onClose: () => void }) {
  usePhoneBackCloses(true, onClose)
  const theme = useTheme()
  const phone = useMediaQuery(theme.breakpoints.down('sm'))
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm" fullScreen={phone} data-testid="planned-need-dialog">
      <DialogTitle sx={{ overflowWrap: 'anywhere' }}>Planned need: {title}</DialogTitle>
      <DialogContent dividers>
        <Typography variant="body2" sx={{ mb: 1 }} data-testid="planned-need-total">
          {plannedNeedText(need)}
        </Typography>
        <Box sx={{ overflowX: 'auto' }}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Batch</TableCell>
                <TableCell>Brew day</TableCell>
                <TableCell>Use day</TableCell>
                <TableCell align="right">Amount</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {need.batches.map((b, i) => (
                <TableRow key={`${b.batch_id}-${b.use_day}-${i}`} data-testid="planned-need-row" data-batch-id={b.batch_id}>
                  <TableCell>{b.label}</TableCell>
                  <TableCell>{needDay(b.brew_day)}</TableCell>
                  <TableCell>{needDay(b.use_day)}</TableCell>
                  <TableCell align="right">{needAmount(b.amount, need.unit)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Box>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} data-testid="planned-need-close">
          Close
        </Button>
      </DialogActions>
    </Dialog>
  )
}
