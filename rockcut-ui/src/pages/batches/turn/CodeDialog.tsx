import { useState } from 'react'
import { Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle } from '@mui/material'
import StaffCodeField from '../../../components/StaffCodeField'
import { usePhoneBackCloses } from '../../../hooks/useBackCloses'

export type Asking = { title: string; helper: string; error: string | null; attempt: number; resolve: (code: string | null) => void }

export default function CodeDialog({ asking, onCancel, onSubmit }: { asking: Asking | null; onCancel: () => void; onSubmit: (code: string) => void }) {
  return (
    <Dialog open={!!asking} onClose={onCancel} maxWidth="xs" fullWidth data-testid="turn-code-dialog">
      {asking && <CodeForm key={asking.attempt} asking={asking} onCancel={onCancel} onSubmit={onSubmit} />}
    </Dialog>
  )
}

function CodeForm({ asking, onCancel, onSubmit }: { asking: Asking; onCancel: () => void; onSubmit: (code: string) => void }) {
  const [code, setCode] = useState('')
  const [fieldError, setFieldError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  usePhoneBackCloses(true, onCancel)
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        if (!/^\d{4}$/.test(code)) return setFieldError('Enter your 4-digit staff code')
        setFieldError(null)
        setBusy(true)
        onSubmit(code)
      }}
    >
      <DialogTitle>{asking.title}</DialogTitle>
      <DialogContent sx={{ pt: '8px !important' }}>
        <StaffCodeField value={code} onChange={setCode} error={fieldError ?? asking.error} helperText={asking.helper} testId="turn-staff-code" autoFocus />
      </DialogContent>
      <DialogActions>
        <Button onClick={onCancel} data-testid="turn-code-cancel">
          Cancel
        </Button>
        <Button type="submit" variant="contained" disabled={busy} data-testid="turn-code-submit">
          {busy ? <CircularProgress size={20} /> : 'Continue'}
        </Button>
      </DialogActions>
    </form>
  )
}
