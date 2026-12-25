import { useMemo, useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Box,
  Button,
  Checkbox,
  Chip,
  FormControl,
  FormControlLabel,
  InputLabel,
  MenuItem,
  Radio,
  RadioGroup,
  Select,
  TextField,
  Typography,
} from '@mui/material'
import FormDialog from '../../../components/FormDialog'
import ConfirmDialog from '../../../components/ConfirmDialog'
import DecimalInput from '../../../components/DecimalInput'
import api from '../../../lib/api'
import { WRAP_ITEM, WRAP_SELECT } from '../../../lib/ingredientFeatures'
import { readLb } from '../../../lib/yeast'
import { countUnit, linkRecordsText, num, numEntry, pitchBrinkText, pitchStrainDefault, pitchText, plannedPitchText, type PitchBrink, type PitchLot, type TurnPitch, type TurnScreen } from '../../../lib/brewDay'
import type { YeastBrink } from '../../../lib/types'
import AddYeastDialog, { type AddYeastLot, type AddYeastStrain } from '../../ingredients/AddYeastDialog'
import PlannedSourcePicker, { PlannedSourceLine } from '../../../components/PlannedSourcePicker'

// D66 Stop 4 (spec §7.1, decisions 22, 23; L10): the turn's Pitch section.
// The strain comes preselected from the recipe's yeast line; the source is a
// brink holding that strain ("YB2 · 1,410 M/mL · counted 12/12 · 38 lb on
// hand"), a purchased lot, or No record (saved and marked Yeast source
// needed; nothing drawn). The weight starts at what the batch still needs,
// from the brink's count on or before the pitch day, and stays editable; a
// later pitch offers what is left. Pitches on the batch's other turns are
// listed too. Link a source, Change, and Remove go through D64's rules.

type Source = { kind: 'brink'; id: number } | { kind: 'lot'; id: number } | { kind: 'none' }
const sourceKey = (s: Source | null) => (s == null ? '' : s.kind === 'none' ? 'none' : `${s.kind}:${s.id}`)
const parseSource = (k: string): Source | null => {
  if (k === 'none') return { kind: 'none' }
  const [kind, id] = k.split(':')
  return kind === 'brink' || kind === 'lot' ? { kind, id: Number(id) } : null
}

const billions = (v: number) => `${Math.round(v).toLocaleString('en-US')} billion cells`

/** The batch's need line: "Needs 1,980 billion cells · pitched 990 · 990 to go". */
function needText(need: NonNullable<TurnScreen['yeast']>['need']): string | null {
  if (!need || !need.needed) return null
  if (need.left <= 0) return `Needs ${billions(need.needed)} · all pitched`
  return `Needs ${billions(need.needed)} · pitched ${Math.round(need.pitched).toLocaleString('en-US')} · ${Math.round(need.left).toLocaleString('en-US')} to go`
}

export function PitchSection(props: {
  screen: TurnScreen
  canWrite: boolean
  saveLine: ReactNode
  readings: ReactNode
  onPitch: (body: Record<string, unknown>) => void
  onRemove: (p: TurnPitch) => Promise<void>
  onCorrect: (p: TurnPitch, body: Record<string, unknown>) => Promise<string | null>
  onLink: (p: TurnPitch, body: Record<string, unknown>) => Promise<string | null>
  /** D72 Stop 4 (§7.1): change the planned source from the Post Boil pitch line; null: no link. */
  onPlannedSource?: ((key: string) => Promise<string | null>) | null
}) {
  const { screen, canWrite } = props
  const yeast = screen.yeast
  const n = screen.turn.number
  // The recipe's strain until one is picked; Stop 6a gap 7: the planned source's strain when it holds another.
  const [strainPick, setStrainId] = useState<number | '' | null>(null)
  const strainId: number | '' = strainPick ?? (yeast ? pitchStrainDefault(yeast) : '')
  // D72 Stop 4 (§7.2): the form opens with the planned source chosen and its weight or count filled in.
  const prefill = plannedPrefill(yeast, strainId)
  const [sourcePick, setSource] = useState<Source | null | undefined>(undefined)
  const source: Source | null = sourcePick === undefined ? (prefill?.source ?? null) : sourcePick
  const [amountTyped, setAmount] = useState<string | undefined>(undefined)
  const amount = amountTyped ?? (sourcePick === undefined ? (prefill?.amount ?? '') : '')
  const [pickingPlanned, setPickingPlanned] = useState(false)
  const [note, setNote] = useState('')
  const [removing, setRemoving] = useState<TurnPitch | null>(null)
  const [correcting, setCorrecting] = useState<TurnPitch | null>(null)
  const [linking, setLinking] = useState<TurnPitch | null>(null)
  const [error, setError] = useState<string | null>(null)

  if (!yeast) return null
  const brinks = yeast.brinks.filter((b) => strainId === '' || b.product_ids.includes(strainId))
  const lots = yeast.lots.filter((l) => strainId === '' || l.product_id === strainId)
  const picked = source?.kind === 'brink' ? brinks.find((b) => b.id === source.id) : null
  const pickedLot = source?.kind === 'lot' ? lots.find((l) => l.id === source.id) : null
  const isLot = source?.kind === 'lot'
  const lb = readLb(amount, picked ? { max: Number(picked.on_hand_lb), brink: picked.name } : {})
  const mine = yeast.pitches.filter((p) => p.turn === n)
  const others = yeast.pitches.filter((p) => p.turn !== n)

  const choose = (k: string) => {
    const s = parseSource(k)
    setSource(s)
    setAmount(undefined)
    setError(null)
    if (s?.kind === 'brink') {
      const b = brinks.find((x) => x.id === s.id)
      setAmount(b?.lb != null ? String(b.lb) : '')
    } else if (s?.kind === 'lot') {
      const l = lots.find((x) => x.id === s.id)
      setAmount(l?.quantity != null ? String(l.quantity) : '1')
    } else setAmount('')
  }

  const submit = () => {
    if (!source) return setError('Pick where the yeast came from')
    if (source.kind !== 'lot' && strainId === '') return setError('Pick the strain')
    if (isLot) {
      if (!/^[1-9]\d*$/.test(amount.trim())) return setError('Enter a whole number')
    } else if (!lb.lb) return setError(lb.error ?? 'Enter the yeast weight in lb')
    setError(null)
    const base = { note: note.trim() || null }
    const body =
      source.kind === 'brink'
        ? { ...base, source: 'brink', brink_id: source.id, product_id: strainId, lb: lb.lb, lock_version: picked?.lock_version }
        : source.kind === 'lot'
          ? { ...base, source: 'lot', lot_id: source.id, quantity: amount.trim() }
          : { ...base, source: 'none', product_id: strainId, lb: lb.lb }
    props.onPitch(body)
    setSource(null)
    setAmount(undefined)
    setNote('')
  }

  const pitchRow = (p: TurnPitch, other: boolean) => (
    <Box key={p.id} sx={{ py: 0.75, borderBottom: 1, borderColor: 'divider', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1 }} data-testid={`turn-pitch-${p.id}`}>
      <Box sx={{ flex: '1 1 200px', minWidth: 0 }}>
        <Typography variant="body2" sx={{ overflowWrap: 'anywhere', color: other ? 'text.secondary' : undefined }}>
          {other ? `Turn ${p.turn}: ` : ''}
          {pitchText(p)}
        </Typography>
        <Typography variant="caption" color="text.secondary" component="div">
          {[shortDate(p.pitched_on), p.by?.name, p.device ? `on ${p.device}` : null, p.note].filter(Boolean).join(' · ')}
        </Typography>
        {/* D72 Stop 4 (decision 36): someone else linked the source. */}
        {p.linked_by && (
          <Typography variant="caption" color="text.secondary" component="div" data-testid={`turn-pitch-linked-by-${p.id}`}>
            {linkedByText(p)}
          </Typography>
        )}
      </Box>
      {p.source_needed && <Chip size="small" color="warning" label="Yeast source needed" data-testid={`turn-pitch-needed-${p.id}`} />}
      {canWrite && !other && (
        <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap' }}>
          {p.source_needed && (
            <Button size="small" variant="outlined" onClick={() => setLinking(p)} data-testid={`turn-pitch-link-${p.id}`}>
              Link a source
            </Button>
          )}
          <Button size="small" onClick={() => setCorrecting(p)} data-testid={`turn-pitch-change-${p.id}`}>
            Change
          </Button>
          <Button size="small" color="error" onClick={() => setRemoving(p)} data-testid={`turn-pitch-remove-${p.id}`}>
            Remove
          </Button>
        </Box>
      )}
    </Box>
  )

  const need = needText(yeast.need)
  const planned = yeast.planned_source
  return (
    <>
      {planned ? (
        <Box sx={{ mb: 0.5 }} data-testid="turn-pitch-planned-line">
          <Typography variant="body2" sx={{ overflowWrap: 'anywhere', fontWeight: 600 }} data-testid="turn-pitch-planned" data-state={planned.state}>
            {/* Lead decision 2 (Stop 4): none planned but something pitched → the weight on what was pitched. */}
            {!planned.key && yeast.pitched_text && yeast.planned ? plannedPitchText(yeast.planned) : `To pitch: ${planned.detail}`}
          </Typography>
          <PlannedSourceLine planned={planned} onChange={props.onPlannedSource ? () => setPickingPlanned(true) : null} testId="turn-pitch-planned-source" />
          {yeast.pitched_text && (
            <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }} data-testid="turn-pitch-pitched">
              {yeast.pitched_text}
            </Typography>
          )}
        </Box>
      ) : (
        yeast.planned && (
          <Typography variant="body2" sx={{ mb: 0.5 }} data-testid="turn-pitch-planned">
            {plannedPitchText(yeast.planned)}
          </Typography>
        )
      )}
      {pickingPlanned && props.onPlannedSource && (
        <PlannedSourcePicker batchId={screen.batch.id} current={planned?.key ?? null} onClose={() => setPickingPlanned(false)} onPick={props.onPlannedSource} />
      )}
      {need && (
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }} data-testid="turn-pitch-need">
          {need}
        </Typography>
      )}
      {mine.map((p) => pitchRow(p, false))}
      {others.map((p) => pitchRow(p, true))}
      {canWrite && (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5, mt: 1.5 }} data-testid="turn-pitch-form">
          <FormControl fullWidth size="small">
            <InputLabel id="turn-pitch-strain-label">Strain</InputLabel>
            <Select
              labelId="turn-pitch-strain-label"
              label="Strain"
              value={strainId}
              onChange={(e) => {
                setStrainId(e.target.value as number)
                setSource(null)
                setAmount('')
              }}
              sx={WRAP_SELECT}
              data-testid="turn-pitch-strain"
            >
              {yeast.strains.map((s) => (
                <MenuItem key={s.id} value={s.id} sx={WRAP_ITEM}>
                  {s.label ?? s.code}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          <RadioGroup value={sourceKey(source)} onChange={(e) => choose(e.target.value)} data-testid="turn-pitch-source">
            {brinks.map((b) => (
              <FormControlLabel key={`b${b.id}`} value={`brink:${b.id}`} control={<Radio size="small" />} label={<Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>{pitchBrinkText(b)}</Typography>} data-testid={`turn-pitch-brink-${b.id}`} />
            ))}
            {lots.map((l) => (
              <FormControlLabel
                key={`l${l.id}`}
                value={`lot:${l.id}`}
                control={<Radio size="small" />}
                label={<Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>{`${l.lot_number} · ${l.product ?? ''} · ${num(l.on_hand, 0)} ${countUnit(num(l.on_hand, 0), l.unit ?? '')} on hand`}</Typography>}
                data-testid={`turn-pitch-lot-${l.id}`}
              />
            ))}
            <FormControlLabel value="none" control={<Radio size="small" />} label={<Typography variant="body2">No record (marked Yeast source needed)</Typography>} data-testid="turn-pitch-none" />
          </RadioGroup>
          {source && (
            <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'flex-start' }}>
              {isLot ? (
                <TextField
                  size="small"
                  label={`How many (${pickedLot?.unit ?? 'each'})`}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value.replace(/\D/g, ''))}
                  sx={{ flex: '1 1 140px' }}
                  slotProps={{ htmlInput: { inputMode: 'numeric', 'data-testid': 'turn-pitch-amount' } }}
                />
              ) : (
                <DecimalInput
                  size="small"
                  decimals={2}
                  label="Yeast weight (lb)"
                  value={amount}
                  onChange={setAmount}
                  error={!!lb.error}
                  helperText={lb.error ?? (picked && !picked.count ? `No count for ${picked.name} yet` : undefined)}
                  sx={{ flex: '1 1 140px' }}
                  slotProps={{ htmlInput: { 'data-testid': 'turn-pitch-amount' } }}
                />
              )}
              <TextField size="small" label="Note" value={note} onChange={(e) => setNote(e.target.value)} sx={{ flex: '2 1 160px' }} slotProps={{ htmlInput: { maxLength: 500, 'data-testid': 'turn-pitch-note' } }} />
            </Box>
          )}
          {error && (
            <Typography variant="body2" color="error" data-testid="turn-pitch-error">
              {error}
            </Typography>
          )}
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
            <Button variant="contained" size="small" onClick={submit} disabled={!source} data-testid="turn-pitch-save">
              Pitch
            </Button>
            {props.saveLine}
          </Box>
        </Box>
      )}
      {props.readings}
      <ConfirmDialog
        open={!!removing}
        onClose={() => setRemoving(null)}
        title="Remove the pitch?"
        message={removing ? `${pitchText(removing)}${removing.source === 'none' ? '' : ' goes back'}.` : ''}
        confirmLabel="Remove"
        onConfirm={async () => {
          const p = removing!
          setRemoving(null)
          await props.onRemove(p)
        }}
        testId="turn-pitch-remove-dialog"
      />
      {correcting && <CorrectPitchDialog pitch={correcting} onClose={() => setCorrecting(null)} onSave={(body) => props.onCorrect(correcting, body)} />}
      {linking && <LinkSourceDialog screen={screen} pitch={linking} onClose={() => setLinking(null)} onLink={(body) => props.onLink(linking, body)} />}
    </>
  )
}

/** "linked by Staff 2 · 12/22 14:05 · on Brewhouse" (decision 36). */
function linkedByText(p: TurnPitch): string {
  const at = p.linked_at ? new Date(p.linked_at) : null
  const when = at ? at.toLocaleString('en-US', { timeZone: 'America/Denver', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).replace(',', '') : null
  return [`linked by ${p.linked_by?.name ?? 'someone'}`, when, p.linked_device ? `on ${p.linked_device}` : null].filter(Boolean).join(' · ')
}

/**
 * D72 Stop 4 (§7.2): the Pitch form's prefill from the planned source, when
 * it holds the strain picked: the brink and its weight, or the lot and its
 * count. Null otherwise (nothing chosen, as before).
 */
function plannedPrefill(yeast: TurnScreen['yeast'], strainId: number | ''): { source: Source; amount: string } | null {
  const p = yeast?.planned_source
  if (!yeast || !p?.kind || p.id == null) return null
  if (p.kind === 'brink') {
    const b = yeast.brinks.find((x) => x.id === p.id && (strainId === '' || x.product_ids.includes(strainId)))
    return b ? { source: { kind: 'brink', id: b.id }, amount: b.lb != null ? String(b.lb) : '' } : null
  }
  const l = yeast.lots.find((x) => x.id === p.id && (strainId === '' || x.product_id === strainId))
  return l ? { source: { kind: 'lot', id: l.id }, amount: l.quantity != null ? String(l.quantity) : '1' } : null
}

const shortDate = (iso: string) => {
  const [, m, d] = iso.split('-')
  return `${Number(m)}/${Number(d)}`
}

function CorrectPitchDialog({ pitch, onClose, onSave }: { pitch: TurnPitch; onClose: () => void; onSave: (body: Record<string, unknown>) => Promise<string | null> }) {
  const byCount = pitch.source === 'lot' || (pitch.lb == null && pitch.quantity != null)
  const [amount, setAmount] = useState(byCount ? numEntry(pitch.quantity, 0) : numEntry(pitch.lb))
  const [note, setNote] = useState(pitch.note ?? '')
  const [error, setError] = useState<string | null>(null)
  const lb = readLb(amount)
  const submit = async () => {
    if (byCount ? !/^[1-9]\d*$/.test(amount.trim()) : !lb.lb) return setError(byCount ? 'Enter a whole number' : (lb.error ?? 'Enter the yeast weight in lb'))
    const res = await onSave({ ...(byCount ? { quantity: amount.trim() } : { lb: lb.lb }), note: note.trim() || null, lock_version: pitch.lock_version })
    if (res) setError(res)
    else onClose()
  }
  return (
    <FormDialog open phone onClose={onClose} title="Change the pitch" onSubmit={submit} error={error} testId="turn-pitch-change-dialog">
      <Typography variant="body2">{pitchText(pitch)}</Typography>
      {byCount ? (
        <TextField label={`How many (${pitch.unit ?? 'each'})`} value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ''))} fullWidth slotProps={{ htmlInput: { inputMode: 'numeric', 'data-testid': 'turn-pitch-change-amount' } }} />
      ) : (
        <DecimalInput decimals={2} label="Yeast weight (lb)" value={amount} onChange={setAmount} fullWidth error={!!lb.error} helperText={lb.error ?? undefined} slotProps={{ htmlInput: { 'data-testid': 'turn-pitch-change-amount' } }} />
      )}
      <TextField label="Note" value={note} onChange={(e) => setNote(e.target.value)} fullWidth slotProps={{ htmlInput: { maxLength: 500, 'data-testid': 'turn-pitch-change-note' } }} />
    </FormDialog>
  )
}

interface BrinksReply {
  data: YeastBrink[]
  strains?: AddYeastStrain[]
  lots?: AddYeastLot[]
}

/**
 * §7.1: a Yeast source needed pitch gets its source: a brink holding the
 * strain or a purchased lot, drawn on the pitch day (D64's backdating
 * checks; a refusal is a sentence). Add yeast first when the yeast never got
 * a record (decision 24); the new record is then offered here.
 */
function LinkSourceDialog({ screen, pitch, onClose, onLink }: { screen: TurnScreen; pitch: TurnPitch; onClose: () => void; onLink: (body: Record<string, unknown>) => Promise<string | null> }) {
  const qc = useQueryClient()
  const yeast = screen.yeast!
  const strain = pitch.product_id
  const brinks: PitchBrink[] = yeast.brinks.filter((b) => strain == null || b.product_ids.includes(strain))
  const lots: PitchLot[] = yeast.lots.filter((l) => strain == null || l.product_id === strain)
  const [key, setKey] = useState('')
  // D72 7096 (L13): the amount in the source's unit, never filled in for the brewer.
  const [amount, setAmount] = useState('')
  const [sourceCells, setSourceCells] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [added, setAdded] = useState<number | null>(null)
  const source = parseSource(key)

  // Add yeast's lists come from the brinks route (the device reads it too).
  const brinksQ = useQuery<BrinksReply>({ queryKey: ['yeast_brinks'], queryFn: async () => (await api.get<BrinksReply>('/api/yeast/brinks')).data, enabled: adding })

  // After Add yeast, the turn refetches; the new brink is picked when it shows.
  if (added != null && brinks.some((b) => b.id === added)) {
    setKey(`brink:${added}`)
    setAdded(null)
  }

  const submit = async () => {
    if (!source || source.kind === 'none') return setError('Pick the brink or lot')
    let body: Record<string, unknown>
    if (source.kind === 'brink') {
      const b = brinks.find((x) => x.id === source.id)
      body = { source: 'brink', brink_id: source.id, record_lock_version: b?.lock_version, lock_version: pitch.lock_version }
    } else {
      const unit = lots.find((x) => x.id === source.id)?.unit ?? 'each'
      if (!amount.trim()) return setError(`Enter how many ${unit} were pitched`)
      if (!/^[1-9]\d*$/.test(amount.trim())) return setError('Enter a whole number')
      body = { source: 'lot', lot_id: source.id, quantity: amount.trim(), lock_version: pitch.lock_version }
    }
    if (sourceCells) body.cells = 'source'
    const res = await onLink(body)
    if (res) setError(res)
    else onClose()
  }

  const strainsFor = useMemo(() => brinksQ.data?.strains ?? yeast.strains, [brinksQ.data, yeast.strains])

  return (
    <>
      <FormDialog open phone onClose={onClose} title="Link a source" onSubmit={submit} error={error} submitLabel="Link" testId="turn-pitch-link-dialog">
        <Typography variant="body2">{`${pitchText(pitch)} · pitched ${shortDate(pitch.pitched_on)}`}</Typography>
        <Typography variant="body2" color="text.secondary">
          Nothing recorded changes unless you say so here.
        </Typography>
        <RadioGroup value={key} onChange={(e) => setKey(e.target.value)} data-testid="turn-pitch-link-source">
          {brinks.map((b) => (
            <FormControlLabel key={`b${b.id}`} value={`brink:${b.id}`} control={<Radio size="small" />} label={<Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>{pitchBrinkText(b)}</Typography>} data-testid={`turn-pitch-link-brink-${b.id}`} />
          ))}
          {lots.map((l) => (
            <FormControlLabel key={`l${l.id}`} value={`lot:${l.id}`} control={<Radio size="small" />} label={<Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>{`${l.lot_number} · ${l.product ?? ''} · ${num(l.on_hand, 0)} ${countUnit(num(l.on_hand, 0), l.unit ?? '')} on hand`}</Typography>} data-testid={`turn-pitch-link-lot-${l.id}`} />
          ))}
        </RadioGroup>
        {brinks.length === 0 && lots.length === 0 && (
          <Typography variant="body2" color="text.secondary">
            No brink or lot holds this strain. Add yeast first.
          </Typography>
        )}
        {source && source.kind !== 'none' && (
          <Typography variant="body2" data-testid="turn-pitch-link-records">
            {linkRecordsText(pitch, source.kind === 'brink' ? brinks.find((b) => b.id === source.id)?.name ?? 'the brink' : lots.find((l) => l.id === source.id)?.lot_number ?? 'the lot', source.kind, lots.find((l) => l.id === source.id)?.unit ?? null, sourceCells)}
          </Typography>
        )}
        {source?.kind === 'lot' && (
          <TextField
            label={`How many (${lots.find((l) => l.id === source.id)?.unit ?? 'each'})`}
            value={amount}
            required
            onChange={(e) => setAmount(e.target.value.replace(/\D/g, ''))}
            fullWidth
            slotProps={{ htmlInput: { inputMode: 'numeric', 'data-testid': 'turn-pitch-link-amount' } }}
          />
        )}
        {source && source.kind !== 'none' && pitch.cells_billions != null && (
          <FormControlLabel
            control={<Checkbox size="small" checked={sourceCells} onChange={(e) => setSourceCells(e.target.checked)} slotProps={{ input: { 'data-testid': 'turn-pitch-link-source-cells' } as Record<string, string> }} />}
            label={<Typography variant="body2">Count the cells from this source instead</Typography>}
          />
        )}
        <Box>
          <Button size="small" variant="outlined" onClick={() => setAdding(true)} data-testid="turn-pitch-link-add-yeast">
            Add yeast first
          </Button>
        </Box>
      </FormDialog>
      {adding && brinksQ.data && (
        <AddYeastDialog
          brinks={brinksQ.data.data}
          strains={strainsFor}
          lots={brinksQ.data.lots ?? []}
          productId={pitch.product_id}
          sourceBatchId={null}
          onClose={() => setAdding(false)}
          onAdded={(a) => {
            setAdded(a.brinkId)
            void qc.invalidateQueries({ queryKey: ['turn', screen.batch.id] })
          }}
        />
      )}
    </>
  )
}

/** §5.4-style notes for the turn: saved when the box loses focus (Saving / Saved / Not saved + Retry), with History. */
export function NotesSection({ screen, canWrite, saveLine, onSave, onHistory }: { screen: TurnScreen; canWrite: boolean; saveLine: ReactNode; onSave: (text: string, previous: string) => void; onHistory: () => void }) {
  const saved = screen.notes ?? ''
  const [text, setText] = useState(saved)
  const [focused, setFocused] = useState(false)
  const [seen, setSeen] = useState(saved)
  // Someone else's save shows unless this box is being typed in.
  if (saved !== seen) {
    setSeen(saved)
    if (!focused) setText(saved)
  }
  return (
    <>
      <TextField
        multiline
        minRows={2}
        fullWidth
        placeholder={canWrite ? 'Anything to remember about this turn' : 'No notes'}
        value={text}
        disabled={!canWrite}
        onFocus={() => setFocused(true)}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          setFocused(false)
          if (text.trim() !== saved.trim()) onSave(text, saved)
        }}
        slotProps={{ htmlInput: { maxLength: 4000, 'data-testid': 'turn-notes-text' } }}
      />
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 0.5, flexWrap: 'wrap' }}>
        {saveLine}
        <Box sx={{ flex: 1 }} />
        <Button size="small" onClick={onHistory} data-testid="turn-notes-history">
          History
        </Button>
      </Box>
    </>
  )
}
