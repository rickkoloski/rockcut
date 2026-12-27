import { Alert, Button, Typography } from '@mui/material'
import { LOST_SENTENCE } from '../turn/turnText'

// D69 DEV fix 3 (gaps 8 and 9): a Fermentation screen dialog's save line, as
// Check's (D72's pattern): "Saving…" while the save is out (a slow network
// shows it), then the dialog closes and the screen says "Saved". An answer
// that never came is "Not saved" with a real Retry button, which sends the
// same save again (the same client_id, so it writes once). A refusal shows
// its sentence.

export function DialogSave({ busy, error, onRetry, testId }: { busy: boolean; error: string | null; onRetry: () => void; testId: string }) {
  if (busy)
    return (
      <Typography variant="body2" color="text.secondary" role="status" data-testid={`${testId}-saving`}>
        Saving…
      </Typography>
    )
  if (!error) return null
  const lost = error === LOST_SENTENCE
  return (
    <Alert
      severity="error"
      data-testid={`${testId}-error`}
      action={
        lost ? (
          <Button color="inherit" size="small" onClick={onRetry} sx={{ minHeight: 36 }} data-testid={`${testId}-retry`}>
            Retry
          </Button>
        ) : undefined
      }
    >
      {lost ? 'Not saved' : error}
    </Alert>
  )
}
