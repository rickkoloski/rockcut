import { Fragment, useState } from 'react'
import { newClientId } from '../../lib/brewDay'
import { abvNowText } from './fermentation/fermReadings'
import { useQueryClient } from '@tanstack/react-query'
import useCheckOff from '../../hooks/useCheckOff'
import { Box, Button, Chip, Collapse, IconButton, Link, Paper, Table, TableBody, TableCell, TableHead, TableRow, TextField, Typography } from '@mui/material'
import { ExpandLess, ExpandMore } from '@mui/icons-material'
import FormDialog from '../../components/FormDialog'
import StaffCodeField from '../../components/StaffCodeField'
import parseApiError from '../../lib/parseApiError'
import { staffCodeFailure } from '../../lib/acting'
import { NO_RECIPE } from '../../lib/batchRecipe'
import { drawText, needAmount, needDayText, notCountedText, shortText } from '../../lib/plannedNeed'
import useGravityUnit from '../../hooks/useGravityUnit'
import { OgSummaryCell, TypedBefore } from './BatchFermentationSection'
import { eogCell, fgCell, nextText, ogLabel, actualAbvCell, attenuationCell, listedAbvCell, phaseText } from './batchFerm'
import {
  addNote,
  amountText,
  batchPageKey,
  dayText,
  denverNow,
  ibuText,
  lineTurnText,
  logMeta,
  logText,
  volumeText,
  type BatchPage,
  type PageLine,
} from '../../lib/batchPage'

// D66 Stop 5 (spec §9, decision 25, 26): the batch page's sections, each
// drawn from the page's one read (`GET /api/production/batches/:id/page`).
// Nothing here asks the API for more; a write reads the page again.

const WRAP = { overflowWrap: 'anywhere' } as const

function Field({ label, children, testId }: { label: string; children: React.ReactNode; testId: string }) {
  return (
    <Box sx={{ minWidth: 0 }} data-testid={testId}>
      <Typography variant="caption" color="text.secondary" component="div">
        {label}
      </Typography>
      <Typography variant="body2" component="div" sx={WRAP}>
        {children}
      </Typography>
    </Box>
  )
}

/**
 * D72 Stop 4 (§10, L15): "Brew day not checked off · Check off" until the
 * step is checked, through the Gantt's check-off (`useCheckOff`; the page
 * sits in a `FlowsProvider`), on its brew date (D73 Stop 7g). The device checks off with a staff code.
 */
function BrewDayUnchecked({ page }: { page: BatchPage }) {
  const { checkOffBrewDay } = useCheckOff()
  const qc = useQueryClient()
  const [error, setError] = useState<string | null>(null)
  const steps = page.batch.brew_day_unchecked ?? []
  if (steps.length === 0) return null
  return (
    <Box sx={{ mb: 1.5 }}>
      {steps.map((s) => (
        <Typography key={s.step_id} variant="body2" sx={{ color: 'warning.main', fontWeight: 600 }} data-testid="batch-brew-day-unchecked">
          {`${s.name} not checked off`}
          {page.can.check_off && (
            <>
              {' · '}
              <Link
                component="button"
                type="button"
                variant="body2"
                sx={{ fontWeight: 600, verticalAlign: 'baseline' }}
                onClick={async () => {
                  const r = await checkOffBrewDay({ id: s.step_id, name: s.name, batch_id: page.batch.id, brewed_on: s.brewed_on }, page.batch.label)
                  setError(r && !r.ok && r.error ? r.error : null)
                  if (r?.ok) void qc.invalidateQueries({ queryKey: batchPageKey(page.batch.id) })
                }}
                data-testid="batch-brew-day-check-off"
              >
                Check off
              </Link>
            </>
          )}
        </Typography>
      ))}
      {error && (
        <Typography variant="body2" color="error" role="alert" data-testid="batch-brew-day-error">
          {error}
        </Typography>
      )}
    </Box>
  )
}

function Note({ children, testId, warn }: { children: React.ReactNode; testId: string; warn?: boolean }) {
  return (
    <Typography component="span" variant="body2" sx={{ color: warn ? (t) => (t.palette.mode === 'dark' ? t.palette.warning.light : t.palette.warning.dark) : 'text.secondary', fontWeight: warn ? 600 : undefined }} data-testid={testId}>
      {' '}
      {children}
    </Typography>
  )
}

/**
 * Summary: number, brand, status, D69's Phase, tanks, brew dates, recipe,
 * turns, then OG (the ledger's; a tap opens it), eOG, volume, IBU, FG and
 * the actual and listed ABV (D73), Attenuation and Next (D69 Stop 6,
 * spec §9), in the viewer's gravity unit; flags; Edit Batch's old typed values.
 */
export function SummarySection({ page }: { page: BatchPage }) {
  const { batch, summary, recipe, turns } = page
  const { unit } = useGravityUnit()
  const eog = eogCell(summary, unit)
  const fg = fgCell(summary, unit)
  const abv = actualAbvCell(summary)
  const listed = listedAbvCell(summary)
  const abvNow = page.fermentation && page.fermentation.state !== 'not_yet' ? abvNowText(page.fermentation.fg, false) : null
  const att = attenuationCell(summary)
  const rb = recipe.batch
  const recipeText = rb.recipe_version_id == null ? 'No recipe yet' : rb.own_recipe ? (rb.own_recipe_label ?? 'Own recipe') : (rb.recipe_label ?? '—')
  const finished = turns.filter((t) => t.status === 'finished').length
  return (
    <Paper sx={{ p: 2, mb: 3 }} data-testid="batch-page-summary">
      <BrewDayUnchecked page={page} />
      {(batch.source_needed || batch.yeast_source_needed || batch.no_brew_record) && (
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mb: 1.5 }} data-testid="batch-flags">
          {batch.source_needed && <Chip size="small" color="warning" label="Source needed" data-testid="batch-flag-source" />}
          {batch.yeast_source_needed && <Chip size="small" color="warning" label="Yeast source needed" data-testid="batch-flag-yeast-source" />}
          {batch.no_brew_record && <Chip size="small" label="No brew record" data-testid="batch-flag-no-record" />}
        </Box>
      )}
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', sm: 'repeat(4, minmax(0, 1fr))' }, gap: 1.5 }}>
        <Field label="Batch" testId="batch-summary-number">
          {batch.label}
        </Field>
        <Field label="Brand" testId="batch-summary-brand">
          {batch.brand?.name ?? '—'}
        </Field>
        <Field label="Status" testId="batch-summary-status">
          {batch.status}
        </Field>
        <Field label="Phase" testId="batch-summary-phase">
          {phaseText(summary.phase, summary.day)}
        </Field>
        <Field label="Tanks" testId="batch-summary-tanks">
          {summary.tanks.length ? summary.tanks.map((t) => t.abbreviation || t.name).join(', ') : '—'}
        </Field>
        <Field label="Brew dates" testId="batch-summary-dates">
          {summary.brew_dates.length ? summary.brew_dates.map(dayText).join(', ') : '—'}
        </Field>
        <Field label="Recipe" testId="batch-summary-recipe">
          {recipeText}
        </Field>
        <Field label="Turns" testId="batch-summary-turns">
          {turns.length ? `${finished} of ${turns.length} brewed` : '—'}
        </Field>
        <Field label={ogLabel(summary)} testId="batch-summary-og">
          <OgSummaryCell page={page} unit={unit} />
        </Field>
        <Field label="eOG" testId="batch-summary-eog">
          {eog.value}
          {eog.note && <Note testId="batch-summary-eog-note">{eog.note}</Note>}
        </Field>
        <Field label="Volume" testId="batch-summary-volume">
          {volumeText(summary.volume)}
        </Field>
        <Field label="IBU" testId="batch-summary-ibu">
          {ibuText(summary.ibu)}
        </Field>
        <Field label="FG" testId="batch-summary-fg">
          {fg.value}
          {fg.note && <Note testId="batch-summary-fg-note">{fg.note}</Note>}
          {/* QA fix 1 (GAP 6): the stored ABV stays; what the FG gives on the eOG now. D73: beside the FG's own ABV, never a recorded one. */}
          {abvNow && <Note testId="batch-summary-abv-now">{abvNow}</Note>}
        </Field>
        <Field label="Actual ABV" testId="batch-summary-abv">
          {abv.value}
          {abv.note && <Note testId="batch-summary-abv-note">{abv.note}</Note>}
        </Field>
        <Field label="Listed ABV" testId="batch-summary-listed-abv">
          {listed.value}
          {listed.note && (
            <Note testId="batch-summary-listed-abv-note" warn={listed.flagged}>
              {listed.note}
            </Note>
          )}
        </Field>
        <Field label="Attenuation" testId="batch-summary-attenuation">
          {att.value}
          {att.note && <Note testId="batch-summary-attenuation-note">{att.note}</Note>}
        </Field>
        <Field label="Next" testId="batch-summary-next">
          {nextText(summary.next)}
        </Field>
      </Box>
      <TypedBefore page={page} />
    </Paper>
  )
}

/** Recipe: each line planned against used; turn by turn on expand. Skipped and added marked. */
export function RecipeLinesSection({ lines }: { lines: PageLine[] }) {
  const [open, setOpen] = useState<Record<string, boolean>>({})
  if (lines.length === 0) return null
  return (
    <Paper sx={{ border: '1px solid', borderColor: 'divider', mb: 3, overflowX: 'auto' }}>
      <Table size="small" data-testid="batch-page-lines">
        <TableHead>
          <TableRow>
            <TableCell sx={{ width: 32, px: 0.5 }} />
            <TableCell>Line</TableCell>
            <TableCell align="right">Planned</TableCell>
            <TableCell align="right">Used</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {lines.map((l) => {
            const expanded = !!open[l.key]
            const sourceNeeded = l.source_needed != null && Number(l.source_needed) > 0
            return (
              <Fragment key={l.key}>
                <TableRow hover data-testid="batch-page-line" data-line-key={l.key} sx={l.skipped ? { opacity: 0.6 } : undefined}>
                  <TableCell sx={{ px: 0.5 }}>
                    <IconButton size="small" aria-label={`${l.name} by turn`} onClick={() => setOpen((o) => ({ ...o, [l.key]: !expanded }))} data-testid="batch-page-line-expand">
                      {expanded ? <ExpandLess fontSize="small" /> : <ExpandMore fontSize="small" />}
                    </IconButton>
                  </TableCell>
                  <TableCell sx={WRAP}>
                    <span data-testid="batch-page-line-name">{l.name}</span>
                    {l.skipped && <Chip size="small" label="Skipped" sx={{ ml: 1 }} data-testid="batch-page-line-skipped" />}
                    {l.added && <Chip size="small" variant="outlined" label="Added" sx={{ ml: 1 }} data-testid="batch-page-line-added" />}
                    {sourceNeeded && <Chip size="small" color="warning" label="Source needed" sx={{ ml: 1 }} data-testid="batch-page-line-source" />}
                  </TableCell>
                  <TableCell align="right" sx={{ whiteSpace: 'nowrap' }} data-testid="batch-page-line-planned">
                    {l.skipped ? 'Skipped' : amountText(l.planned, l.unit)}
                  </TableCell>
                  <TableCell align="right" sx={{ whiteSpace: 'nowrap' }} data-testid="batch-page-line-used">
                    {amountText(l.used, l.unit)}
                  </TableCell>
                </TableRow>
                {expanded && (
                  <TableRow>
                    <TableCell />
                    <TableCell colSpan={3} sx={{ py: 0.5 }}>
                      {l.turns.map((t) => (
                        <Typography key={t.number} variant="body2" color="text.secondary" sx={WRAP} data-testid={`batch-page-line-turn-${t.number}`}>
                          {lineTurnText(t, l.unit)}
                        </Typography>
                      ))}
                    </TableCell>
                  </TableRow>
                )}
              </Fragment>
            )
          })}
        </TableBody>
      </Table>
    </Paper>
  )
}

/**
 * Log: notes, the turns' events and (D69) the fermentation entries in time
 * order (Denver wall clock, 4986), newest first, and Add note. The same
 * sentences as the Fermentation screen's Log stage (L19), gravities in the
 * viewer's unit.
 */
export function LogSection({ page }: { page: BatchPage }) {
  const [adding, setAdding] = useState(false)
  const { unit } = useGravityUnit()
  const log = [...page.log].reverse()
  return (
    <Box sx={{ mb: 3 }} data-testid="batch-page-log">
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1 }}>
        <Typography variant="h5">Log</Typography>
        {page.can.add_note && (
          <Button variant="outlined" size="small" onClick={() => setAdding(true)} data-testid="batch-log-add">
            Add note
          </Button>
        )}
      </Box>
      <Paper sx={{ p: 1.5, border: '1px solid', borderColor: 'divider', display: 'flex', flexDirection: 'column', gap: 1 }}>
        {log.length === 0 && (
          <Typography variant="body2" color="text.secondary" data-testid="batch-log-none">
            Nothing logged yet.
          </Typography>
        )}
        {log.map((e) => (
          <Box key={`${e.source}-${e.id}`} data-testid="batch-log-entry" data-source={e.source} sx={{ borderBottom: 1, borderColor: 'divider', pb: 0.5 }}>
            <Typography variant="body2" sx={WRAP} data-testid="batch-log-text">
              {logText(e, unit)}
            </Typography>
            <Typography variant="caption" color="text.secondary" data-testid="batch-log-meta">
              {logMeta(e)}
            </Typography>
          </Box>
        ))}
      </Paper>
      {adding && <AddNoteDialog batchId={page.batch.id} device={page.can.device} onClose={() => setAdding(false)} />}
    </Box>
  )
}

/** Add note: the text, the Denver date and time (now by default), and on the device a staff code. */
function AddNoteDialog({ batchId, device, onClose }: { batchId: number; device: boolean; onClose: () => void }) {
  const qc = useQueryClient()
  const now = denverNow()
  const [notes, setNotes] = useState('')
  const [date, setDate] = useState(now.date)
  const [time, setTime] = useState(now.time)
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [codeError, setCodeError] = useState<string | null>(null)
  // QA fix 1 (GAP 10): one client_id while the dialog is open, so Save again after a lost answer adds one note.
  const [clientId] = useState(newClientId)
  const save = async () => {
    setError(null)
    setCodeError(null)
    if (!notes.trim()) return setError('Write the note first.')
    if (device && !/^\d{4}$/.test(code)) return setCodeError('Enter your 4-digit staff code')
    try {
      await addNote(batchId, notes.trim(), date && time ? `${date} ${time}` : '', device ? code : null, clientId)
      await qc.invalidateQueries({ queryKey: batchPageKey(batchId) })
      onClose()
    } catch (err) {
      const f = staffCodeFailure(err)
      if (f) {
        setCode('')
        setCodeError(f.message)
      } else setError(parseApiError(err))
    }
  }
  return (
    <FormDialog open onClose={onClose} title="Add note" onSubmit={save} error={error} submitLabel="Add note" testId="batch-note-dialog" phone>
      <TextField
        fullWidth
        multiline
        minRows={3}
        label="Note"
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        sx={{ mt: 1 }}
        slotProps={{ htmlInput: { maxLength: 2000, 'data-testid': 'batch-note-text' } }}
        autoFocus
      />
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mt: 2 }}>
        <TextField type="date" size="small" label="Date" value={date} onChange={(e) => setDate(e.target.value)} slotProps={{ inputLabel: { shrink: true }, htmlInput: { 'data-testid': 'batch-note-date' } }} />
        <TextField type="time" size="small" label="Time (Colorado)" value={time} onChange={(e) => setTime(e.target.value)} slotProps={{ inputLabel: { shrink: true }, htmlInput: { 'data-testid': 'batch-note-time' } }} />
      </Box>
      {device && (
        <Box sx={{ mt: 2 }}>
          <StaffCodeField value={code} onChange={setCode} error={codeError} helperText="Records the note as yours." testId="batch-note-code" />
        </Box>
      )}
    </FormDialog>
  )
}

/** Need (D67 §5.3): each line on its day, the lots it would draw, and Short. Read only here. */
export function NeedListSection({ page }: { page: BatchPage }) {
  const [open, setOpen] = useState(false)
  const need = page.need
  const noRecipe = !need.has_recipe
  return (
    <Box sx={{ mb: 3 }} data-testid="batch-page-need">
      <Button onClick={() => setOpen((o) => !o)} endIcon={open ? <ExpandLess /> : <ExpandMore />} data-testid="batch-page-need-toggle" sx={{ px: 0 }}>
        <Typography variant="h5" component="span">
          Need
        </Typography>
        {need.lines_short > 0 && (
          <Typography component="span" variant="caption" color="error" sx={{ ml: 1 }} data-testid="batch-page-need-short-count">
            {need.lines_short} {need.lines_short === 1 ? 'line' : 'lines'} short
          </Typography>
        )}
      </Button>
      <Collapse in={open} unmountOnExit>
        <Paper sx={{ p: 1.5, border: '1px solid', borderColor: 'divider', display: 'flex', flexDirection: 'column', gap: 0.75 }}>
          {noRecipe ? (
            <Typography variant="body2" color="text.secondary">
              {NO_RECIPE}
            </Typography>
          ) : need.entries.length === 0 ? (
            <Typography variant="body2" color="text.secondary" data-testid="batch-page-need-none">
              {page.batch.status === 'planned' ? 'No lines to count.' : 'Nothing left to draw: brew-day lines are checked off on the turns.'}
            </Typography>
          ) : (
            <>
              {need.reason === 'pencilled' && (
                <Typography variant="body2" color="text.secondary">
                  Pencilled: this need is not counted.
                </Typography>
              )}
              {need.entries.map((e, i) => {
                const short = shortText(e)
                const why = need.reason === 'pencilled' ? null : notCountedText(e)
                return (
                  <Box key={`${e.line_id}-${e.turn_day ?? 0}-${i}`} sx={{ borderBottom: 1, borderColor: 'divider', pb: 0.25, ...WRAP }} data-testid="batch-page-need-line">
                    <Typography variant="body2">
                      <b>{e.substitute_for ? `${e.substitute_for} → ${e.name ?? 'Unknown ingredient'} (substitute)` : (e.name ?? 'Unknown ingredient')}</b>{' '}
                      {e.unit_mismatch ? 'its unit doesn’t convert to the product’s' : e.no_amount ? 'no amount' : needAmount(e.amount, e.unit)} · {needDayText(e, page.batch.brew_two_days ?? false)}
                    </Typography>
                    {e.draws.length > 0 && (
                      <Typography variant="caption" color="text.secondary" component="div">
                        {e.draws.map((d) => drawText(d, e.unit)).join(', ')}
                      </Typography>
                    )}
                    {why && (
                      <Typography variant="caption" color="text.secondary" component="div">
                        {why}
                      </Typography>
                    )}
                    {short && (
                      <Typography variant="body2" color="error" data-testid="batch-page-need-short">
                        {short}
                      </Typography>
                    )}
                  </Box>
                )
              })}
            </>
          )}
        </Paper>
      </Collapse>
    </Box>
  )
}
