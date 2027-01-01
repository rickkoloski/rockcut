import { useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, TextField, Typography } from '@mui/material'
import { usePhoneBackCloses } from '../../../hooks/useBackCloses'
import type { FermAbv } from '../../../lib/fermentation'
import { DialogSave } from './DialogSave'
import { backText, calculatedLines, listedLine, noteError, nowListed, nowRecorded, offWarning, parseAbv, pct, targetText } from './fermAbv'

// D73 Stop 4 (spec §5.1–5.2, the mock's AbvDialogs screen): Record actual ABV
// and Change listed ABV. Each keeps the numbers it opened with (a live
// refresh doesn't change them) until a save is refused as stale: then it
// shows the sentence and the new numbers beside what was typed, and the
// next Save is on top of those.

export interface AbvBody {
  abv?: string
  note?: string
  use_calculated?: true
  use_suggested?: true
  /** The listed write: the actual the dialog showed (null: none). */
  actual?: number | null
  lock_version: number
}

/** null error: saved (the caller closes the dialog), or the staff code was cancelled. `abv`: the numbers now, after a 409. */
export type AbvSave = (body: AbvBody) => Promise<{ error: string | null; abv?: FermAbv }>

/** "Target 5.0%" beside a title: 13 px, bold, in the warning color (a lighter shade on dark). */
export function AbvTarget({ abv, testId }: { abv: Pick<FermAbv, 'target'>; testId: string }) {
  const text = targetText(abv)
  if (!text) return null
  return (
    <Typography component="span" sx={{ fontSize: 13, fontWeight: 700, whiteSpace: 'nowrap', color: (t) => (t.palette.mode === 'dark' ? t.palette.warning.light : t.palette.warning.dark) }} data-testid={testId}>
      {text}
    </Typography>
  )
}

interface DialogProps {
  abv: FermAbv
  onClose: () => void
  onSave: AbvSave
}

/** The numbers a dialog works from, and its save: one at a time, with Retry for whichever button was pressed. */
function useAbvSave(opened: FermAbv, onSave: AbvSave) {
  const [first] = useState(opened)
  const [base, setBase] = useState(opened)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const sending = useRef(false)
  const send = async (body: Omit<AbvBody, 'lock_version'>) => {
    if (sending.current) return
    sending.current = true
    setBusy(true)
    setError(null)
    const r = await onSave({ ...body, lock_version: base.lock_version })
    sending.current = false
    setBusy(false)
    if (r.abv) setBase(r.abv)
    setError(r.error)
  }
  return { first, base, error, setError, busy, send }
}

function Shell({ title, abv, busy, error, onRetry, onClose, onSubmit, save, testId, children }: { title: string; abv: FermAbv; busy: boolean; error: string | null; onRetry: () => void; onClose: () => void; onSubmit: () => void; save: string; testId: string; children: ReactNode }) {
  // Stop 7b (gap 10): open until the save is answered.
  usePhoneBackCloses(true, onClose, () => busy)
  return (
    <Dialog open onClose={() => !busy && onClose()} maxWidth="xs" fullWidth data-testid={`${testId}-dialog`}>
      <Box
        component="form"
        noValidate
        onSubmit={(e: FormEvent) => {
          e.preventDefault()
          onSubmit()
        }}
      >
        <DialogTitle sx={{ display: 'flex', alignItems: 'baseline', flexWrap: 'wrap', columnGap: 1 }}>
          {title}
          <AbvTarget abv={abv} testId={`${testId}-target`} />
        </DialogTitle>
        <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '8px !important' }}>
          <DialogSave busy={busy} error={error} onRetry={onRetry} testId={testId} />
          {children}
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose} disabled={busy} data-testid={`${testId}-cancel`}>
            Cancel
          </Button>
          <Button type="submit" variant="contained" disabled={busy} data-testid={`${testId}-save`}>
            {save}
          </Button>
        </DialogActions>
      </Box>
    </Dialog>
  )
}

function BackButton({ text, busy, onClick, testId }: { text: string | null; busy: boolean; onClick: () => void; testId: string }) {
  if (!text) return null
  return (
    <Button disabled={busy} onClick={onClick} sx={{ alignSelf: 'flex-start', px: 0.5, textDecoration: 'underline', '&:hover': { textDecoration: 'underline' } }} data-testid={testId}>
      {text}
    </Button>
  )
}

export function RecordAbvDialog({ abv, hasFg, onClose, onSave }: DialogProps & { hasFg: boolean }) {
  const s = useAbvSave(abv, onSave)
  const [text, setText] = useState(abv.actual.recorded && abv.actual.value != null ? pct(abv.actual.value).slice(0, -1) : '')
  const [note, setNote] = useState(abv.actual.recorded?.note ?? '')
  const [last, setLast] = useState<'save' | 'back'>('save')

  const save = () => {
    setLast('save')
    const p = parseAbv(text, 'actual ABV')
    const wrong = 'error' in p ? p.error : noteError(note)
    if (wrong || 'error' in p) return s.setError(wrong)
    void s.send({ abv: p.value.toFixed(1), note: note.trim() })
  }
  const back = () => {
    setLast('back')
    void s.send({ use_calculated: true })
  }
  const [what, then] = calculatedLines(s.base, hasFg)
  return (
    <Shell title="Record actual ABV" abv={s.base} busy={s.busy} error={s.error} onRetry={last === 'back' ? back : save} onClose={onClose} onSubmit={save} save="Save" testId="ferm-abv-record">
      <Typography variant="body2" color="text.secondary" data-testid="ferm-abv-record-help">
        {what}
        <br />
        {then}
      </Typography>
      <TextField size="small" label="Actual ABV (%)" value={text} onChange={(e) => setText(e.target.value)} autoFocus helperText={nowRecorded(s.first, s.base)} slotProps={{ htmlInput: { inputMode: 'decimal', autoComplete: 'off', 'data-testid': 'ferm-abv-record-value' }, formHelperText: { 'data-testid': 'ferm-abv-record-now' } as object }} />
      <TextField size="small" label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} slotProps={{ htmlInput: { 'data-testid': 'ferm-abv-record-note' } }} />
      <BackButton text={s.base.actual.recorded ? (s.base.actual.calculated == null ? 'Clear the recorded ABV' : 'Use the calculated ABV instead') : null} busy={s.busy} onClick={back} testId="ferm-abv-record-back" />
    </Shell>
  )
}

export function ListAbvDialog({ abv, packaged, onClose, onSave }: DialogProps & { packaged: boolean }) {
  const s = useAbvSave(abv, onSave)
  const [text, setText] = useState(abv.listed.value == null ? '' : pct(abv.listed.value).slice(0, -1))
  const [note, setNote] = useState((abv.listed.source === 'brewer' && abv.listed.saved?.note) || '')
  const [last, setLast] = useState<'save' | 'back'>('save')
  const p = parseAbv(text, 'listed ABV')
  const off = 'value' in p ? offWarning(p.value, s.base) : null
  const actual = s.base.actual.value

  const save = () => {
    setLast('save')
    const wrong = 'error' in p ? p.error : noteError(note)
    if (wrong || 'error' in p) return s.setError(wrong)
    void s.send({ abv: p.value.toFixed(1), note: note.trim(), actual })
  }
  const back = () => {
    setLast('back')
    void s.send({ use_suggested: true, actual })
  }
  return (
    <Shell title="Change listed ABV" abv={s.base} busy={s.busy} error={s.error} onRetry={last === 'back' ? back : save} onClose={onClose} onSubmit={save} save={'value' in p ? `List at ${pct(p.value)}` : 'List'} testId="ferm-abv-list">
      <Typography variant="body2" color="text.secondary" data-testid="ferm-abv-list-help">
        {listedLine(s.base)}
      </Typography>
      <TextField size="small" label="Listed ABV (%)" value={text} onChange={(e) => setText(e.target.value)} autoFocus helperText={nowListed(s.first, s.base)} slotProps={{ htmlInput: { inputMode: 'decimal', autoComplete: 'off', 'data-testid': 'ferm-abv-list-value' }, formHelperText: { 'data-testid': 'ferm-abv-list-now' } as object }} />
      {off && (
        <Alert icon={false} severity="warning" data-testid="ferm-abv-list-warning">
          {off}
        </Alert>
      )}
      <TextField size="small" label="Note (optional)" placeholder="Why this number" value={note} onChange={(e) => setNote(e.target.value)} slotProps={{ htmlInput: { 'data-testid': 'ferm-abv-list-note' } }} />
      <BackButton text={backText(s.base, packaged)} busy={s.busy} onClick={back} testId="ferm-abv-list-back" />
    </Shell>
  )
}
