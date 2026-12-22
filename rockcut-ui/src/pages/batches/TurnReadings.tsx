import { useState, type FormEvent, type ReactNode } from 'react'
import { Link as RouterLink } from 'react-router-dom'
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Paper,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material'
import GravityField from '../../components/GravityField'
import useGravityUnit from '../../hooks/useGravityUnit'
import { usePhoneBackCloses } from '../../hooks/useBackCloses'
import useRecipeCatalog from '../recipes/useRecipeCatalog'
import { platoText, sgText, sgToSend } from '../../lib/gravity'
import { LINE_SECTIONS, lineUseText, num, type Aim, type BitteringDefault, type BitteringDraft, type HopSwap, type ReadingRow, type SugarOffer, type TurnReading, type TurnScreen, type TurnTargets } from '../../lib/brewDay'

// D66 Stop 3 (spec §5.4–5.7, §8; decisions 18–21; L2, L8, L9, L11–L13):
// the turn screen's readings in Brew Log order with the sheet's targets at
// the right, the targets bar, the hop swap, the sugar offer, the bittering
// default and Add line. Each reading saves on its own (TurnPage's `save`,
// so the leave guard and Retry cover it); nothing here calculates beyond
// showing °P beside SG.

export type ReadingSave = { state: 'saving' | 'saved' | 'failed'; error?: string; retry?: () => void }
/** null clears the reading. */
export type ReadingWrite = (row: ReadingRow, attrs: { value?: string; at?: string } | null) => void

const UNIT_WORDS: Record<string, string> = { f: '°F', bbl: 'bbl', ph: 'pH' }

function SaveNote({ save, testId }: { save?: ReadingSave; testId: string }) {
  if (!save) return null
  if (save.state === 'saving')
    return (
      <Typography variant="caption" color="text.secondary" data-testid={`${testId}-saving`}>
        Saving…
      </Typography>
    )
  if (save.state === 'saved')
    return (
      <Typography variant="caption" color="success.main" data-testid={`${testId}-saved`}>
        Saved
      </Typography>
    )
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
      <Typography variant="caption" color="error.main" data-testid={`${testId}-not-saved`}>
        Not saved{save.error ? `: ${save.error}` : ''}
      </Typography>
      <Button size="small" onClick={save.retry} data-testid={`${testId}-retry`}>
        Retry
      </Button>
    </Box>
  )
}

/** A field that saves on Enter or on leaving it, when its text changed. */
function CommitField({ initial, label, unit, testId, disabled, onCommit, type }: { initial: string; label: string; unit?: string; testId: string; disabled: boolean; onCommit: (text: string) => void; type?: 'time' }) {
  const [text, setText] = useState(initial)
  const commit = () => {
    if (text.trim() !== initial) onCommit(text.trim())
  }
  return (
    <TextField
      size="small"
      label={label}
      type={type}
      value={text}
      disabled={disabled}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          commit()
        }
      }}
      sx={{ width: type === 'time' ? 120 : 100 }}
      slotProps={{
        inputLabel: type === 'time' ? { shrink: true } : undefined,
        input: unit ? { endAdornment: <Typography variant="caption" color="text.secondary">{unit}</Typography> } : undefined,
        htmlInput: { inputMode: type === 'time' ? undefined : 'decimal', 'data-testid': testId },
      }}
    />
  )
}

function ReadingLine({ row, reading, canWrite, save, onWrite, label }: { row: ReadingRow; reading: TurnReading | undefined; canWrite: boolean; save?: ReadingSave; onWrite: ReadingWrite; label?: string }) {
  const testId = `reading-${row.key}`
  const gravity = useGravityUnit()
  const name = label ?? row.label
  let field: ReactNode
  if (row.kind === 'time') {
    field = (
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
        <CommitField initial={reading?.time ?? ''} label="Time" type="time" testId={testId} disabled={!canWrite} onCommit={(t) => onWrite(row, t === '' ? null : { at: t })} />
        {canWrite && (
          <Button size="small" variant="outlined" onClick={() => onWrite(row, { at: 'now' })} data-testid={`${testId}-now`}>
            Now
          </Button>
        )}
      </Box>
    )
  } else if (row.kind === 'gravity') {
    field = (
      <GravityField
        value={reading?.value ?? null}
        unit={gravity.unit}
        onUnitChange={gravity.setUnit}
        onCommit={(sg) => onWrite(row, sg == null ? null : { value: sgToSend(sg) })}
        label="Gravity"
        testId={testId}
        disabled={!canWrite}
      />
    )
  } else {
    field = (
      <CommitField
        initial={reading?.value != null ? num(reading.value, 2) : ''}
        label={row.kind === 'ph' ? 'pH' : row.kind === 'temp' ? 'Temp' : 'Volume'}
        unit={row.kind === 'ph' ? undefined : UNIT_WORDS[row.unit]}
        testId={testId}
        disabled={!canWrite}
        onCommit={(t) => onWrite(row, t === '' ? null : { value: t })}
      />
    )
  }
  const target = row.kind === 'gravity' && row.target_sg != null ? `${row.target} (${sgText(row.target_sg)})` : row.target
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', py: 0.75, borderTop: '1px solid', borderColor: 'divider' }} data-testid={`${testId}-row`}>
      <Box sx={{ flex: '1 1 120px', minWidth: 0 }}>
        <Typography variant="body2" sx={{ fontWeight: 600 }}>
          {name}
        </Typography>
        {reading?.by && (
          <Typography variant="caption" color="text.secondary" component="div" data-testid={`${testId}-by`}>
            {reading.by.name}
            {reading.device ? ` · on ${reading.device}` : ''}
          </Typography>
        )}
        <SaveNote save={save} testId={testId} />
      </Box>
      {field}
      <Typography variant="caption" color="text.secondary" sx={{ ml: 'auto', textAlign: 'right', minWidth: 64 }} data-testid={`${testId}-target`}>
        {target ?? ''}
      </Typography>
    </Box>
  )
}

/** One section's readings, in the sheet's order. */
export function Readings({ rows, screen, canWrite, saves, onWrite }: { rows: ReadingRow[]; screen: TurnScreen; canWrite: boolean; saves: Record<string, ReadingSave>; onWrite: ReadingWrite }) {
  return (
    <>
      {rows.map((row) => {
        const r = screen.readings[row.key]
        // A new value from the server (or someone else) resets the field.
        return <ReadingLine key={`${row.key}:${r?.lock_version ?? 0}:${r ? 1 : 0}`} row={row} reading={r} canWrite={canWrite} save={saves[`reading:${row.key}`]} onWrite={onWrite} />
      })}
    </>
  )
}

const FILL_WORDS: Record<string, string> = { grant_ph: 'Grant pH', grant_gravity: 'Grant gravity', kettle_ph: 'Kettle pH', kettle_gravity: 'Kettle gravity' }

/** §5.4: the kettle fill readings, a block per barrel from the 3rd. */
export function KettleFill({ rows, screen, canWrite, saves, onWrite }: { rows: ReadingRow[]; screen: TurnScreen; canWrite: boolean; saves: Record<string, ReadingSave>; onWrite: ReadingWrite }) {
  const byBbl = new Map<number, ReadingRow[]>()
  for (const row of rows) {
    const m = /^fill_(\d+)_(.+)$/.exec(row.key)
    if (!m) continue
    const bbl = Number(m[1])
    byBbl.set(bbl, [...(byBbl.get(bbl) ?? []), row])
  }
  return (
    <>
      {[...byBbl].map(([bbl, list]) => (
        <Box key={bbl} sx={{ mt: 1 }} data-testid={`reading-fill-${bbl}`}>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {bbl} bbl
          </Typography>
          {list.map((row) => {
            const r = screen.readings[row.key]
            const part = /^fill_\d+_(.+)$/.exec(row.key)?.[1] ?? ''
            return <ReadingLine key={`${row.key}:${r?.lock_version ?? 0}:${r ? 1 : 0}`} row={row} reading={r} canWrite={canWrite} save={saves[`reading:${row.key}`]} onWrite={onWrite} label={FILL_WORDS[part] ?? row.label} />
          })}
        </Box>
      ))}
    </>
  )
}

// --- The targets bar (§5.5, §5.6) ---------------------------------------------

function Figure({ label, children, testId }: { label: string; children: ReactNode; testId: string }) {
  return (
    <Box sx={{ minWidth: 0 }} data-testid={testId}>
      <Typography variant="caption" color="text.secondary" component="div">
        {label}
      </Typography>
      <Typography variant="body2" sx={{ fontWeight: 600 }}>
        {children}
      </Typography>
    </Box>
  )
}

const ibu = (v: number | null | undefined) => (v == null ? '—' : num(v, 1))

export function TargetsBar({ targets, recipeLess }: { targets: TurnTargets | null; recipeLess: boolean }) {
  if (!targets) {
    return (
      <Paper variant="outlined" sx={{ p: 1.5, mb: 2, color: 'text.secondary' }} data-testid="turn-targets">
        <Typography variant="body2">{recipeLess ? 'No recipe on this turn, so there are no targets. Readings are kept as entered.' : 'No targets yet.'}</Typography>
      </Paper>
    )
  }
  const t = targets
  return (
    <Paper variant="outlined" sx={{ p: 1.5, mb: 2, display: 'grid', gridTemplateColumns: { xs: '1fr 1fr', sm: 'repeat(4, 1fr)' }, gap: 1.5 }} data-testid="turn-targets">
      <Figure label="Target OG" testId="turn-targets-og">
        {platoText(t.og)} ({sgText(t.og_sg)})
      </Figure>
      <Figure label={t.og_measured ? 'OG measured' : 'Expected OG'} testId="turn-targets-expected-og">
        {platoText(t.expected_og)} ({sgText(t.expected_og_sg)})
      </Figure>
      <Figure label="IBU target · this turn · batch" testId="turn-targets-ibu">
        {ibu(t.ibu_target)} · {ibu(t.ibu_turn)} · {ibu(t.ibu_batch)}
      </Figure>
      <Figure label="SRM" testId="turn-targets-srm">
        {t.srm == null ? '—' : num(t.srm, 1)}
      </Figure>
      <Figure label={t.volume_measured ? 'Into fermenter (measured)' : 'Into fermenter'} testId="turn-targets-volume">
        {num(t.volume_expected, 2)} bbl
        {!t.volume_measured && Math.abs(t.volume_expected - t.volume_target) > 0.005 ? ` (target ${num(t.volume_target, 2)})` : ''}
      </Figure>
      <Figure label="IBU with every hop in" testId="turn-targets-ibu-projected">
        {ibu(t.ibu_projected)}
      </Figure>
      {t.fg != null && (
        <Figure label="Expected FG" testId="turn-targets-fg">
          {platoText(t.fg)}
        </Figure>
      )}
      {t.abv != null && (
        <Figure label="Expected ABV" testId="turn-targets-abv">
          {num(t.abv, 1)}%
        </Figure>
      )}
    </Paper>
  )
}

// --- The hop swap (decision 19) ---------------------------------------------------

const lb = (v: number) => `${num(v, 2)} lb`

export function SwapPrompt({ swap, aim, onAim, onSuggest }: { swap: HopSwap | null; aim: Aim; onAim: (a: Aim) => void; onSuggest: (lineId: number, lb: number) => void }) {
  if (!swap) return null
  const showAim = swap.aims.length > 0
  const off = swap.status === 'over' || swap.status === 'under'
  if (!showAim && !off) return null
  return (
    <Alert severity={off ? 'warning' : 'info'} sx={{ mb: 2 }} data-testid="turn-swap">
      {showAim && (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', mb: off ? 1 : 0 }}>
          <Typography variant="body2">Aim for:</Typography>
          <ToggleButtonGroup size="small" exclusive value={aim} onChange={(_, v: Aim | null) => v && onAim(v)} data-testid="turn-aim">
            <ToggleButton value="recipe" data-testid="turn-aim-recipe">
              Recipe target
            </ToggleButton>
            <ToggleButton value="batch_average" data-testid="turn-aim-batch">
              Bring the batch average back
            </ToggleButton>
          </ToggleButtonGroup>
          {swap.aim_target != null && (
            <Typography variant="caption" data-testid="turn-aim-target">
              This turn aims for {num(swap.aim_target, 1)} IBU
            </Typography>
          )}
        </Box>
      )}
      {off && (
        <Typography variant="body2" data-testid="turn-swap-status">
          {num(swap.total, 1)} IBU with these hops: {swap.status === 'over' ? 'over' : 'under'} the aim of {num(swap.aim_target ?? 0, 1)}.
          {swap.suggestions.length === 0 && (swap.status === 'over' ? ' Every hop that could change is in.' : ' The hops left can’t bring it up.')}
        </Typography>
      )}
      {swap.suggestions.map((s) => (
        <Box key={`${s.kind}-${s.line_id}`} sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', mt: 0.5 }} data-testid={`turn-swap-${s.kind}`}>
          <Typography variant="body2">
            {s.kind === 'bittering' ? 'Bittering' : s.kind === 'reduce_line' ? 'Then' : 'Next addition'}: {s.name ?? 'the hop'}, {lb(s.lb)} instead of {lb(s.from_lb)}.
          </Typography>
          {s.choices ? (
            s.choices.map((c) => (
              <Button key={c.kind} size="small" variant="outlined" onClick={() => onSuggest(s.line_id, c.lb)} data-testid={`turn-swap-${c.kind}`}>
                {c.kind === 'skip' ? 'Skip it' : c.kind === 'keep' ? `Keep ${lb(c.lb)}` : `Use ${lb(c.lb)}`}
              </Button>
            ))
          ) : (
            <Button size="small" variant="outlined" onClick={() => onSuggest(s.line_id, s.lb)} data-testid={`turn-swap-use-${s.line_id}`}>
              Use {lb(s.lb)}
            </Button>
          )}
        </Box>
      ))}
    </Alert>
  )
}

// --- The sugar offer (decision 18, L9) ----------------------------------------------

export function SugarPrompt({ offer, canWrite, onAdd }: { offer: SugarOffer | null; canWrite: boolean; onAdd: (o: SugarOffer['options'][number]) => void }) {
  const [hidden, setHidden] = useState<string | null>(null)
  if (!offer || !canWrite) return null
  const id = `${offer.expected}:${offer.target}`
  if (hidden === id) return null
  return (
    <Alert severity="warning" sx={{ mb: 2 }} onClose={() => setHidden(id)} data-testid="turn-sugar-offer">
      <Typography variant="body2">
        Expected OG {platoText(offer.expected)} is {num(offer.target - offer.expected, 1)} °P under the target {platoText(offer.target)}. Add sugar to the kettle?
      </Typography>
      {offer.options.length === 0 ? (
        <Typography variant="body2">No sugar with an extract value is in the library.</Typography>
      ) : (
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mt: 0.5 }}>
          {offer.options.map((o) => (
            <Button key={o.product_id} size="small" variant="outlined" onClick={() => onAdd(o)} data-testid={`turn-sugar-add-${o.product_id}`}>
              Add {lb(o.lb)} {o.name}
            </Button>
          ))}
        </Box>
      )}
    </Alert>
  )
}

// --- The bittering default (decision 20) ---------------------------------------------

/**
 * The bittering default's question (D66 decision 20). D72 7094 (decisions
 * 25–26): answered once on the server. While an answer is saving both
 * buttons wait (no second draft from a double tap); after Yes it says
 * "Draft 2 made · Open"; after No it's gone, also after a reload.
 */
export function BitteringPrompt({
  offer,
  drafts,
  onYes,
  onNo,
}: {
  offer: BitteringDefault | null
  drafts: BitteringDraft[]
  onYes: (o: BitteringDefault) => Promise<void>
  onNo: () => Promise<void>
}) {
  const [busy, setBusy] = useState(false)
  const answer = async (fn: () => Promise<void>) => {
    if (busy) return
    setBusy(true)
    try {
      await fn()
    } finally {
      setBusy(false)
    }
  }
  if (!offer)
    return drafts.length ? (
      <>
        {drafts.map((d) => (
          <Alert key={d.version_id} severity="success" sx={{ mb: 2 }} data-testid="turn-bittering-made">
            Draft {d.label} made ·{' '}
            <RouterLink to={`/recipes/${d.recipe_id}/versions/${d.version_id}`} data-testid="turn-bittering-open">
              Open
            </RouterLink>
          </Alert>
        ))}
      </>
    ) : null
  return (
    <Alert
      severity="info"
      sx={{ mb: 2 }}
      data-testid="turn-bittering-default"
      action={
        <Box sx={{ display: 'flex', gap: 0.5 }}>
          <Button size="small" disabled={busy} onClick={() => void answer(() => onYes(offer))} data-testid="turn-bittering-yes">
            Yes
          </Button>
          <Button size="small" disabled={busy} onClick={() => void answer(onNo)} data-testid="turn-bittering-no">
            No
          </Button>
        </Box>
      }
    >
      The hops checked off have a different alpha than {offer.recipe} {offer.version_label} expects. Make a draft with the bittering hop at {lb(offer.suggested_lb)} (now {lb(offer.current_lb)})? The published version doesn’t change.
    </Alert>
  )
}

// --- Add line (L8) --------------------------------------------------------------

const SECTIONS = LINE_SECTIONS

export function AddLineDialog({ onClose, onAdd }: { onClose: () => void; onAdd: (body: Record<string, unknown>) => Promise<string | null> }) {
  usePhoneBackCloses(true, onClose)
  const catalog = useRecipeCatalog()
  const [section, setSection] = useState<(typeof SECTIONS)[number]['key']>('grist')
  const [pick, setPick] = useState<string | null>(null)
  const [amount, setAmount] = useState('')
  const [use, setUse] = useState('mash')
  const [minutes, setMinutes] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const s = SECTIONS.find((x) => x.key === section)!
  const options = catalog.options[section] ?? []
  const chosen = options.find((o) => o.key === pick) ?? null
  const hop = section === 'hop_brew_day'
  const needsMinutes = hop && use !== 'first_wort'

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    if (!chosen) return setError('Pick what to add.')
    if (amount.trim() === '') return setError('Enter the amount.')
    setBusy(true)
    const body: Record<string, unknown> = { section, amount_text: amount.trim(), use }
    if (chosen.productId) body.product_id = chosen.productId
    if (chosen.ingredientId) {
      body.ingredient_id = chosen.ingredientId
      body.form = chosen.form
    }
    if (needsMinutes && minutes.trim() !== '') body.minutes = minutes.trim()
    const err = await onAdd(body)
    setBusy(false)
    if (err) setError(err)
  }

  return (
    <Dialog open onClose={onClose} maxWidth="xs" fullWidth data-testid="turn-add-line-dialog">
      <Box component="form" onSubmit={submit} noValidate>
        <DialogTitle>Add a line</DialogTitle>
        <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '8px !important' }}>
          {error && (
            <Alert severity="error" data-testid="turn-add-line-error">
              {error}
            </Alert>
          )}
          <TextField
            select
            size="small"
            label="Section"
            value={section}
            onChange={(e) => {
              const next = SECTIONS.find((x) => x.key === e.target.value)!
              setSection(next.key)
              setUse(next.uses[0])
              setPick(null)
            }}
            slotProps={{ select: { SelectDisplayProps: { 'data-testid': 'turn-add-line-section' } as object } }}
          >
            {SECTIONS.map((x) => (
              <MenuItem key={x.key} value={x.key}>
                {x.label}
              </MenuItem>
            ))}
          </TextField>
          <Autocomplete
            options={options}
            value={chosen}
            loading={catalog.loading}
            onChange={(_, o) => setPick(o?.key ?? null)}
            getOptionLabel={(o) => o.label}
            getOptionKey={(o) => o.key}
            isOptionEqualToValue={(a, b) => a.key === b.key}
            renderOption={(props, o) => (
              <li {...props} key={o.key}>
                <Box>
                  <Typography variant="body2">{o.label}</Typography>
                  {o.detail && (
                    <Typography variant="caption" color="text.secondary">
                      {o.detail}
                    </Typography>
                  )}
                </Box>
              </li>
            )}
            renderInput={(params) => <TextField {...params} size="small" label={hop ? 'Hop' : 'Product'} slotProps={{ htmlInput: { ...params.inputProps, 'data-testid': 'turn-add-line-product' } }} />}
          />
          <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
            <TextField size="small" label="Amount" helperText="In the line’s unit, as in the recipe: 55, 55 x 1.5, or 8 oz" value={amount} onChange={(e) => setAmount(e.target.value)} sx={{ flex: '1 1 140px' }} slotProps={{ htmlInput: { 'data-testid': 'turn-add-line-amount' } }} />
            {s.uses.length > 1 && (
              <TextField select size="small" label="Use" value={use} onChange={(e) => setUse(e.target.value)} sx={{ flex: '1 1 120px' }} slotProps={{ select: { SelectDisplayProps: { 'data-testid': 'turn-add-line-use' } as object } }}>
                {s.uses.map((u) => (
                  <MenuItem key={u} value={u}>
                    {lineUseText(u)}
                  </MenuItem>
                ))}
              </TextField>
            )}
            {needsMinutes && <TextField size="small" label="Minutes" value={minutes} onChange={(e) => setMinutes(e.target.value)} sx={{ width: 100 }} slotProps={{ htmlInput: { inputMode: 'decimal', 'data-testid': 'turn-add-line-minutes' } }} />}
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="contained" disabled={busy} data-testid="turn-add-line-save">
            Add
          </Button>
        </DialogActions>
      </Box>
    </Dialog>
  )
}
