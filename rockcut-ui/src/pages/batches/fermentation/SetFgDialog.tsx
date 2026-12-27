import { useState, type FormEvent } from 'react'
import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Radio, Table, TableBody, TableCell, TableHead, TableRow, TextField, Typography } from '@mui/material'
import { DialogSave } from './DialogSave'
import useLayout from '../../../hooks/useLayout'
import { usePhoneBackCloses } from '../../../hooks/useBackCloses'
import { abvText, parseGravity, plato as toPlato, platoEntry, sgEntry, type GravityUnit } from '../../../lib/gravity'
import type { FermFg, FermReading } from '../../../lib/fermentation'
import { abv, differText, gravityNumber, md, platoShown, readingGravity, typedPlato } from './fermReadings'

// D69 Stop 3 (spec §6.3, Dialogs panel 1; decisions 8, 9, 39, L12): Set FG…
// The last readings (a note when the last two differ), the latest filled in
// (or the one an FG check's Pass offered), the brewer may type their own, an
// optional note, and the ABV it will save: on the eOG in force now (L12 as
// amended in QA fix 1: a picked reading's too). Saving sets FG and ABV
// on the batch; changeable until packaged.

export interface SetFgBody {
  reading_id?: number
  gravity?: string
  gravity_unit?: GravityUnit
  note?: string
}

export default function SetFgDialog(props: {
  title: string
  readings: FermReading[]
  fg: FermFg | null | undefined
  eog: number | null | undefined
  expectedFg?: number | null
  unit: GravityUnit
  onUnitChange: (u: GravityUnit) => void
  /** The reading to fill in (an FG check's); else the latest. */
  presetId?: number | null
  onClose: () => void
  onSave: (body: SetFgBody) => Promise<string | null>
}) {
  usePhoneBackCloses(true, props.onClose)
  const phone = useLayout() === 'phone'
  const withGravity = props.readings.filter((r) => r.gravity_plato != null)
  const last = withGravity.slice(-3).reverse()
  const preset = withGravity.find((r) => r.id === props.presetId) ?? withGravity.at(-1) ?? null
  const [unit, setUnit] = useState<GravityUnit>(props.unit)
  const [picked, setPicked] = useState<FermReading | null>(preset)
  const [text, setText] = useState(preset ? gravityNumber(readingGravity(preset), props.unit) : '')
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const differ = differText(props.readings, unit)
  // Typed when the field no longer says the picked reading's gravity.
  const fromReading = picked != null && text.trim() === gravityNumber(readingGravity(picked), unit)
  const p = typedPlato(text, unit)
  // L12 as amended (QA fix 1, GAP 6): from a reading or typed, the ABV is on the eOG in force now.
  const eog = props.eog
  const willAbv = abv(eog, p)

  const pick = (r: FermReading) => {
    setPicked(r)
    setText(gravityNumber(readingGravity(r), unit))
  }

  const switchUnit = () => {
    const next: GravityUnit = unit === 'sg' ? 'plato' : 'sg'
    if (fromReading && picked) setText(gravityNumber(readingGravity(picked), next))
    else {
      const parsed = parseGravity(text, unit)
      setText(parsed && 'sg' in parsed ? (next === 'sg' ? sgEntry(parsed.sg) : platoEntry(toPlato(parsed.sg))) : text)
    }
    setUnit(next)
    props.onUnitChange(next)
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    void save()
  }

  const save = async () => {
    if (busy) return
    if (text.trim() === '') return setError('Pick a reading or enter the FG.')
    const parsed = parseGravity(text, unit)
    if (parsed && 'error' in parsed) return setError(parsed.error)
    const body: SetFgBody = fromReading && picked ? { reading_id: picked.id } : { gravity: text.trim(), gravity_unit: unit }
    if (note.trim()) body.note = note.trim()
    setBusy(true)
    setError(null)
    const err = await props.onSave(body)
    setBusy(false)
    if (err) setError(err)
  }

  const g = (r: FermReading) => gravityNumber(readingGravity(r), unit)

  return (
    <Dialog open onClose={props.onClose} maxWidth="sm" fullWidth data-testid="ferm-set-fg-dialog">
      <Box component="form" onSubmit={submit} noValidate>
        <DialogTitle>{props.title}</DialogTitle>
        <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '8px !important' }}>
          {/* DEV fix 3 (gaps 8, 9): Saving…, then Not saved with a Retry that sends it again. */}
          <DialogSave busy={busy} error={error} onRetry={() => void save()} testId="ferm-set-fg" />
          {last.length > 0 ? (
            <Box sx={{ overflowX: 'auto' }}>
              {/* DEV fix 3 (gap 7): on a phone, Atten. and By go under the reading's day, so the table fits. */}
              <Table size="small" data-testid="ferm-set-fg-readings" sx={phone ? { '& td, & th': { px: 0.75 } } : undefined}>
                <TableHead>
                  <TableRow>
                    <TableCell padding="checkbox" />
                    <TableCell>Last readings</TableCell>
                    <TableCell align="right">Gravity</TableCell>
                    <TableCell align="right">ABV</TableCell>
                    {!phone && <TableCell align="right">Atten.</TableCell>}
                    {!phone && <TableCell>By</TableCell>}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {last.map((r) => (
                    <TableRow key={r.id} hover onClick={() => pick(r)} sx={{ cursor: 'pointer' }} data-testid={`ferm-set-fg-reading-${r.id}`}>
                      <TableCell padding="checkbox">
                        <Radio size="small" checked={fromReading && picked?.id === r.id} onChange={() => pick(r)} />
                      </TableCell>
                      <TableCell>
                        Day {r.day ?? '—'} · {md(r.date)} {r.time}
                        {phone && (
                          <Typography component="div" variant="caption" color="text.secondary" data-testid={`ferm-set-fg-reading-${r.id}-more`}>
                            {[r.attenuation != null ? `${r.attenuation} % atten.` : null, r.by?.name ?? r.device].filter(Boolean).join(' · ')}
                          </Typography>
                        )}
                      </TableCell>
                      <TableCell align="right" sx={{ fontWeight: 700 }}>
                        {g(r)}
                      </TableCell>
                      <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                        {abvText(r.abv)}
                      </TableCell>
                      {!phone && <TableCell align="right">{r.attenuation != null ? `${r.attenuation} %` : '—'}</TableCell>}
                      {!phone && <TableCell>{r.by?.name ?? r.device ?? ''}</TableCell>}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Box>
          ) : (
            <Typography variant="body2" color="text.secondary" data-testid="ferm-set-fg-none">
              No readings with a gravity yet. Type the FG.
            </Typography>
          )}
          {differ && (
            <Alert severity="info" data-testid="ferm-set-fg-differ">
              {differ}
            </Alert>
          )}
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
            <TextField size="small" label={`FG (${unit === 'sg' ? 'SG' : '°P'})`} value={text} onChange={(e) => setText(e.target.value)} autoFocus sx={{ flex: 1 }} slotProps={{ htmlInput: { inputMode: 'decimal', 'data-testid': 'ferm-set-fg-value' } }} />
            <Button size="small" onClick={switchUnit} sx={{ minWidth: 48 }} data-testid="ferm-set-fg-unit">
              {unit === 'sg' ? '°P' : 'SG'}
            </Button>
          </Box>
          <Typography variant="caption" color="text.secondary" sx={{ mt: -1.5 }} data-testid="ferm-set-fg-from">
            {fromReading && picked ? `From the reading of ${md(picked.date)} ${picked.time}.` : text.trim() ? 'Typed by you.' : ''}
            {props.expectedFg != null ? ` Expected ${platoShown(props.expectedFg, unit)}.` : ''}
          </Typography>
          <TextField size="small" label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} slotProps={{ htmlInput: { 'data-testid': 'ferm-set-fg-note', maxLength: 2000 } }} />
          <Alert severity={willAbv != null ? 'success' : 'info'} data-testid="ferm-set-fg-abv">
            {willAbv != null ? `ABV ${abvText(willAbv)} (eOG ${platoShown(eog, unit)} → FG ${platoShown(p, unit)}). Saved on the batch: FG and ABV.` : 'Saved on the batch: FG, and ABV once the OG is known.'}
          </Alert>
        </DialogContent>
        <DialogActions>
          <Button onClick={props.onClose}>Cancel</Button>
          <Button type="submit" variant="contained" disabled={busy} data-testid="ferm-set-fg-save">
            Set FG
          </Button>
        </DialogActions>
      </Box>
    </Dialog>
  )
}
