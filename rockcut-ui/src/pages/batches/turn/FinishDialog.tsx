import { useState } from 'react'
import { Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Typography } from '@mui/material'
import { usePhoneBackCloses } from '../../../hooks/useBackCloses'
import type { FinishPreview } from '../../../lib/brewDay'

export default function FinishDialog({ n, preview, onClose, onFinish }: { n: number; preview: FinishPreview; onClose: () => void; onFinish: () => void }) {
  const missing = preview.missing_lines.length > 0 || preview.missing.length > 0
  const [busy, setBusy] = useState(false)
  usePhoneBackCloses(true, onClose)
  return (
    <Dialog open onClose={onClose} maxWidth="xs" fullWidth data-testid="turn-finish-dialog">
      <DialogTitle>Finish turn {n}</DialogTitle>
      <DialogContent>
        {missing ? (
          <>
            {preview.missing_lines.length > 0 && (
              <>
                <Typography variant="body2">Not checked off:</Typography>
                <Box component="ul" sx={{ mt: 0.5, pl: 3 }} data-testid="turn-finish-missing-lines">
                  {preview.missing_lines.map((l) => (
                    <li key={l}>
                      <Typography variant="body2">{l}</Typography>
                    </li>
                  ))}
                </Box>
              </>
            )}
            {preview.missing.length > 0 && (
              <Typography variant="body2" data-testid="turn-finish-missing">
                No reading yet: {preview.missing.join(', ')}.
              </Typography>
            )}
          </>
        ) : (
          <Typography variant="body2">Every line is checked off.</Typography>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} data-testid="turn-finish-cancel">
          Cancel
        </Button>
        <Button
          variant="contained"
          disabled={busy}
          onClick={() => {
            setBusy(true)
            onFinish()
          }}
          data-testid="turn-finish-save"
        >
          {missing ? 'Finish anyway' : 'Finish'}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
