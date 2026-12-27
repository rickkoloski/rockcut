import { useState } from 'react'
import { Box, Button, TextField, Typography } from '@mui/material'
import FormDialog from '../../../components/FormDialog'
import { denverNow } from '../../../lib/batchPage'
import type { FermLogEntry } from '../../../lib/fermentation'
import type { GravityUnit } from '../../../lib/gravity'
import { DialogSave } from './DialogSave'
import { shortDate } from './fermStages'

// D69 Stop 2 (spec §4.3): the Log stage's body: the batch's notes and
// events since brew day, newest first ("12/18 09:10 · Checked Citra T90
// 6 lb · Staff 2 on Brewhouse"). D69 Stop 3: a sentence with gravities
// shows in the viewer's unit (`text_sg` for SG). D69 Stop 6 (decision 42):
// + Add note at the top, on every layout: D66's batch Add note (the same
// Log entry as the batch page's), never a reading.

export default function FermLog({ entries, unit = 'plato' }: { entries: FermLogEntry[]; unit?: GravityUnit }) {
  if (entries.length === 0)
    return (
      <Typography variant="body2" color="text.secondary" data-testid="ferm-log-empty">
        Nothing logged yet.
      </Typography>
    )
  return (
    <Box component="ol" sx={{ listStyle: 'none', m: 0, p: 0, display: 'flex', flexDirection: 'column', gap: 0.5 }} data-testid="ferm-log">
      {entries.map((e) => (
        <Box component="li" key={`${e.source}:${e.id}`} sx={{ display: 'grid', gridTemplateColumns: '92px minmax(0, 1fr)', columnGap: 1, fontSize: 14 }} data-testid="ferm-log-entry">
          <Typography component="span" variant="body2" color="text.secondary" sx={{ fontVariantNumeric: 'tabular-nums' }}>
            {[shortDate(e.date), e.time].filter(Boolean).join(' ')}
          </Typography>
          <Typography component="span" variant="body2" sx={{ overflowWrap: 'anywhere' }}>
            {unit === 'sg' && e.text_sg ? e.text_sg : e.text}
            {(e.by || e.device) && (
              <Typography component="span" variant="body2" color="text.secondary">
                {' · '}
                {[e.by?.name, e.device ? `on ${e.device}` : null].filter(Boolean).join(' ')}
              </Typography>
            )}
          </Typography>
        </Box>
      ))}
    </Box>
  )
}

/** D69 Stop 6 (decision 42): + Add note at the top of the Log stage. */
export function AddNoteButton({ onClick, tablet }: { onClick: () => void; tablet: boolean }) {
  return (
    <Box sx={{ mb: 1 }}>
      <Button variant="outlined" sx={{ borderStyle: 'dashed', minHeight: tablet ? 48 : undefined }} onClick={onClick} data-testid="ferm-add-note">
        + Add note
      </Button>
    </Box>
  )
}

/**
 * The note (a note about the beer, no reading), the Colorado date and time
 * (now by default). The brewhouse device's staff code comes from the
 * screen's acting session on Save (5 idle minutes), not a field here.
 */
export function FermNoteDialog({ title, phone, onClose, onSave }: { title: string; phone: boolean; onClose: () => void; onSave: (notes: string, at: string) => Promise<string | null> }) {
  const [now] = useState(denverNow)
  const [notes, setNotes] = useState('')
  const [date, setDate] = useState(now.date)
  const [time, setTime] = useState(now.time)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const save = async () => {
    if (busy) return
    setError(null)
    if (!notes.trim()) return setError('Write the note first.')
    // Left at its default, "now" (to the second), so the note sorts after what was just logged.
    const unchanged = date === now.date && time === now.time
    setBusy(true)
    const e = await onSave(notes.trim(), unchanged || !date || !time ? 'now' : `${date} ${time}`)
    setBusy(false)
    if (e) setError(e)
  }
  return (
    <FormDialog open onClose={onClose} title={title} onSubmit={save} submitLabel="Add note" testId="ferm-note-dialog" phone={phone}>
      {/* DEV fix 3 (gaps 8, 9): Saving…, then Not saved with a Retry that sends it again; a refusal's sentence. */}
      <DialogSave busy={busy} error={error} onRetry={() => void save()} testId="ferm-note" />
      <TextField
        fullWidth
        multiline
        minRows={3}
        label="Note"
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        sx={{ mt: 1 }}
        helperText="A note about the beer, on the batch Log. A gravity goes in Add reading."
        slotProps={{ htmlInput: { maxLength: 2000, 'data-testid': 'ferm-note-text' } }}
        autoFocus
      />
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mt: 2 }}>
        <TextField type="date" size="small" label="Date" value={date} onChange={(e) => setDate(e.target.value)} slotProps={{ inputLabel: { shrink: true }, htmlInput: { 'data-testid': 'ferm-note-date' } }} />
        <TextField type="time" size="small" label="Time (Colorado)" value={time} onChange={(e) => setTime(e.target.value)} slotProps={{ inputLabel: { shrink: true }, htmlInput: { 'data-testid': 'ferm-note-time' } }} />
      </Box>
    </FormDialog>
  )
}
