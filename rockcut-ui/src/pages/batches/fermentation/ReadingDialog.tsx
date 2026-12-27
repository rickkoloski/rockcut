import { useState, type FormEvent } from 'react'
import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, Radio, RadioGroup, TextField, Typography } from '@mui/material'
import { DialogSave } from './DialogSave'
import { usePhoneBackCloses } from '../../../hooks/useBackCloses'
import { parseGravity, plato as toPlato, platoEntry, sgEntry, type GravityUnit } from '../../../lib/gravity'
import { denverNow } from '../../../lib/batchPage'
import { RETEST_MAX, RETEST_MIN, retestDays, type Outcome } from '../../../lib/testResults'
import type { FermReading } from '../../../lib/fermentation'
import type { ReadingBody } from '../../../lib/fermentationApi'
import { aboveEog, gravityNumber, gravityShown, liveLine, md, platoShown, readingGravity, typedPlato } from './fermReadings'

// D69 Stop 3 (spec §6.1, §6.4; Dialogs panels 2 and 10; decisions 10, 17,
// 18, 41, L10, L11): one form for a reading. `add` (+ Add reading), `change`
// (a reading's ⋮), `gravity_check` (the step's check-off: a reading is
// required, saving checks it off) and `fg_check` (Pass / Fail required, with
// "Retest in [2] days" on a Fail; the reading optional, the latest shown as
// context). Gravity in the viewer's unit, kept as typed; the unit button
// switches it (and is remembered, `useGravityUnit`). Temperature (°F), pH,
// Taken at (now by default; YYYY-MM-DD HH:MM) and a note. The live line:
// "ABV 7.1 % · attenuation 83 %".

export type ReadingMode = 'add' | 'change' | 'gravity_check' | 'fg_check'

export interface ReadingSave {
  /** Null: no reading (an FG check left empty). */
  reading: ReadingBody | null
  outcome?: Outcome
  /** The Taken at date (YYYY-MM-DD), the check-off's day. */
  date: string
}

export default function ReadingDialog(props: {
  title: string
  mode: ReadingMode
  unit: GravityUnit
  onUnitChange: (u: GravityUnit) => void
  eog: number | null | undefined
  expectedFg?: number | null
  /** FG check (decision 41): the latest reading, as context. */
  latest?: FermReading | null
  /** FG check: whether a Fail may retest, and the default days. */
  retest?: { allowed: boolean; days: number }
  initial?: FermReading | null
  onClose: () => void
  onSave: (s: ReadingSave) => Promise<string | null>
}) {
  const { mode, initial } = props
  usePhoneBackCloses(true, props.onClose)
  const [unit, setUnit] = useState<GravityUnit>(props.unit)
  const [gravity, setGravity] = useState(initial ? gravityNumber(readingGravity(initial), props.unit) : '')
  const [temp, setTemp] = useState(initial?.temp_f ?? '')
  const [ph, setPh] = useState(initial?.ph ?? '')
  const now = denverNow()
  const shownAt = initial ? `${initial.date} ${initial.time}` : `${now.date} ${now.time}`
  const [at, setAt] = useState(shownAt)
  const [note, setNote] = useState(initial?.note ?? '')
  const [result, setResult] = useState<'pass' | 'fail' | ''>('')
  const [action, setAction] = useState<'retest' | 'continue' | ''>(props.retest?.allowed ? '' : 'continue')
  const [days, setDays] = useState(String(props.retest?.days ?? 2))
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // QA fix 1 (GAP 5): a gravity above the eOG asks once; the same gravity pressed again saves.
  const [aboveOk, setAboveOk] = useState<string | null>(null)
  const fg = mode === 'fg_check'
  const n = retestDays(days)

  const gPlato = typedPlato(gravity, unit)
  const live = liveLine(props.eog, gPlato)

  const switchUnit = () => {
    const next: GravityUnit = unit === 'sg' ? 'plato' : 'sg'
    const p = parseGravity(gravity, unit)
    setGravity(p && 'sg' in p ? (next === 'sg' ? sgEntry(p.sg) : platoEntry(toPlato(p.sg))) : gravity)
    setUnit(next)
    props.onUnitChange(next)
  }

  const outcome: Outcome | null =
    result === 'pass'
      ? { result: 'pass' }
      : result === 'fail' && action === 'continue'
        ? { result: 'fail', action: 'continue' }
        : result === 'fail' && action === 'retest' && n != null
          ? { result: 'fail', action: 'retest', days: n }
          : null

  const submit = (e: FormEvent) => {
    e.preventDefault()
    void save()
  }

  const save = async () => {
    if (busy) return
    const g = gravity.trim()
    const parsed = g === '' ? null : parseGravity(g, unit)
    if (parsed && 'error' in parsed) return setError(parsed.error)
    const empty = g === '' && temp.trim() === ''
    if (empty && (mode !== 'fg_check' || ph.trim() !== '' || note.trim() !== ''))
      return setError(ph.trim() !== '' ? "Enter a gravity or a temperature. pH alone isn't a reading; add a note instead." : 'Enter a gravity or a temperature.')
    if (fg && !outcome) return setError(result === 'fail' ? 'Choose Retest or Continue as planned.' : 'Record Pass or Fail.')
    if (aboveEog(props.eog, gPlato) && aboveOk !== `${g} ${unit}`) {
      setAboveOk(`${g} ${unit}`)
      return setError(`Above the eOG (${platoShown(props.eog, unit)}). Save anyway?`)
    }
    const date = /^\d{4}-\d{2}-\d{2}/.test(at.trim()) ? at.trim().slice(0, 10) : now.date
    const reading: ReadingBody | null = empty
      ? null
      : {
          ...(mode === 'change' || g !== '' ? { gravity: g, gravity_unit: unit } : {}),
          temp_f: temp.trim(),
          ph: ph.trim(),
          note: note.trim(),
          ...(at.trim() !== shownAt || mode === 'change' ? { at: at.trim() } : {}),
        }
    setBusy(true)
    setError(null)
    const err = await props.onSave({ reading, outcome: outcome ?? undefined, date })
    setBusy(false)
    if (err) setError(err)
  }

  const saveLabel = mode === 'gravity_check' || mode === 'fg_check' ? 'Save and check off' : mode === 'change' ? 'Save' : 'Save reading'

  return (
    <Dialog open onClose={props.onClose} maxWidth="xs" fullWidth data-testid="ferm-reading-dialog" data-mode={mode}>
      <Box component="form" onSubmit={submit} noValidate>
        <DialogTitle>{props.title}</DialogTitle>
        <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '8px !important' }}>
          {/* DEV fix 3 (gaps 8, 9): Saving…, then Not saved with a Retry that sends it again. */}
          <DialogSave busy={busy} error={error} onRetry={() => void save()} testId="ferm-reading" />
          {fg && (
            <Typography variant="body2" color="text.secondary" data-testid="ferm-reading-latest">
              {props.latest
                ? `Latest: ${gravityShown(readingGravity(props.latest), props.unit)} · ${md(props.latest.date)} ${props.latest.time}${props.latest.by ? ` · ${props.latest.by.name}` : ''}`
                : 'No readings yet.'}{' '}
              Leave the reading empty when the readings already show it.
            </Typography>
          )}
          <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'flex-start' }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, flex: '1 1 150px' }}>
              <TextField
                size="small"
                label={`Gravity (${unit === 'sg' ? 'SG' : '°P'})`}
                value={gravity}
                onChange={(e) => setGravity(e.target.value)}
                autoFocus
                sx={{ flex: 1 }}
                slotProps={{ htmlInput: { inputMode: 'decimal', 'data-testid': 'ferm-reading-gravity' } }}
              />
              <Button size="small" onClick={switchUnit} sx={{ minWidth: 48 }} data-testid="ferm-reading-unit">
                {unit === 'sg' ? '°P' : 'SG'}
              </Button>
            </Box>
            <TextField size="small" label="Temp (°F)" value={temp} onChange={(e) => setTemp(e.target.value)} sx={{ flex: '1 1 100px' }} slotProps={{ htmlInput: { inputMode: 'decimal', 'data-testid': 'ferm-reading-temp' } }} />
          </Box>
          <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
            <TextField size="small" label="pH (optional)" value={ph} onChange={(e) => setPh(e.target.value)} sx={{ flex: '1 1 100px' }} slotProps={{ htmlInput: { inputMode: 'decimal', 'data-testid': 'ferm-reading-ph' } }} />
            <TextField
              size="small"
              label="Taken at"
              value={at}
              onChange={(e) => setAt(e.target.value)}
              helperText="YYYY-MM-DD HH:MM"
              sx={{ flex: '1 1 160px' }}
              slotProps={{ htmlInput: { 'data-testid': 'ferm-reading-at' } }}
            />
          </Box>
          <Typography variant="body2" color="text.secondary" data-testid="ferm-reading-live">
            {[live || null, props.expectedFg != null ? `Expected FG ${platoShown(props.expectedFg, unit)}, for reference only` : null].filter(Boolean).join('. ') || ' '}
          </Typography>
          <TextField size="small" label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} multiline minRows={1} slotProps={{ htmlInput: { 'data-testid': 'ferm-reading-note', maxLength: 2000 } }} />
          {fg && (
            <Box data-testid="ferm-reading-result">
              <RadioGroup row value={result} onChange={(e) => setResult(e.target.value as 'pass' | 'fail')}>
                <FormControlLabel value="pass" control={<Radio slotProps={{ input: { 'data-testid': 'ferm-reading-pass' } as object }} />} label="Pass" />
                <FormControlLabel value="fail" control={<Radio slotProps={{ input: { 'data-testid': 'ferm-reading-fail' } as object }} />} label="Fail" />
              </RadioGroup>
              {result === 'fail' && (
                <RadioGroup value={action} onChange={(e) => setAction(e.target.value as 'retest' | 'continue')}>
                  {props.retest?.allowed && (
                    <FormControlLabel
                      value="retest"
                      control={<Radio slotProps={{ input: { 'data-testid': 'ferm-reading-retest' } as object }} />}
                      label={
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                          Retest after
                          <TextField
                            size="small"
                            type="number"
                            value={days}
                            onChange={(e) => {
                              setDays(e.target.value)
                              setAction('retest')
                            }}
                            error={action === 'retest' && n == null}
                            sx={{ width: 72 }}
                            slotProps={{ htmlInput: { min: RETEST_MIN, max: RETEST_MAX, 'aria-label': 'Retest after days', 'data-testid': 'ferm-reading-retest-days' } }}
                          />
                          days
                        </Box>
                      }
                    />
                  )}
                  <FormControlLabel value="continue" control={<Radio slotProps={{ input: { 'data-testid': 'ferm-reading-continue' } as object }} />} label="Continue as planned" />
                </RadioGroup>
              )}
            </Box>
          )}
          {mode === 'gravity_check' && (
            <Alert severity="info" data-testid="ferm-reading-checks-off">
              Saves the reading to the batch&apos;s Readings and checks off the step.
            </Alert>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={props.onClose}>Cancel</Button>
          <Button type="submit" variant="contained" disabled={busy} data-testid="ferm-reading-save">
            {saveLabel}
          </Button>
        </DialogActions>
      </Box>
    </Dialog>
  )
}
