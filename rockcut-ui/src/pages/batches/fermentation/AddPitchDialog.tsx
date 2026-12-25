import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Alert, CircularProgress, Typography } from '@mui/material'
import FormDialog from '../../../components/FormDialog'
import useLayout from '../../../hooks/useLayout'
import { fetchPitchForm, pitchFormKey } from '../../../lib/fermentationApi'
import { usePitchForm } from '../turn/usePitchForm'
import { apiError } from '../turn/turnText'

// D69 Stop 4 (spec §8, decision 21, Dialogs panel 6): + Add to pitch. D66's
// Pitch form (usePitchForm.tsx) with nothing filled in: the strain, the pitch
// day (today), the source (the planned source first; any brink with yeast,
// a purchased lot, or No record), the amount and a note. Saved on the
// batch, not a turn (L15); drawn as a brew-day pitch is.

export default function AddPitchDialog({ batchId, title, today, help, onClose, onSave }: { batchId: number; title: string; today: string; help: string | null; onClose: () => void; onSave: (body: Record<string, unknown>) => Promise<string | null> }) {
  const phone = useLayout() === 'phone'
  const q = useQuery({ queryKey: pitchFormKey(batchId), queryFn: () => fetchPitchForm(batchId), staleTime: 0 })
  const form = usePitchForm(q.data, { mode: 'add', prefix: 'ferm-pitch', today })
  const [error, setError] = useState<string | null>(null)

  const submit = async () => {
    const body = form.read()
    if (!body) return
    setError(await onSave(body))
  }

  return (
    <FormDialog open phone={phone} onClose={onClose} title={title} onSubmit={submit} error={error} submitLabel="Pitch" submitDisabled={!q.data} testId="ferm-pitch-dialog">
      {q.isLoading && <CircularProgress size={24} />}
      {q.error && <Alert severity="error">{apiError(q.error).message}</Alert>}
      {form.fields}
      {help && (
        <Typography variant="body2" color="text.secondary" data-testid="ferm-pitch-help">
          {help}
        </Typography>
      )}
    </FormDialog>
  )
}
