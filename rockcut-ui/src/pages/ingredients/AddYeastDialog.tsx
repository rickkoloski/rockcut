import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import {
  Checkbox,
  FormControl,
  FormControlLabel,
  FormHelperText,
  InputLabel,
  ListItemText,
  MenuItem,
  Radio,
  RadioGroup,
  Select,
  TextField,
  Typography,
} from '@mui/material'
import FormDialog from '../../components/FormDialog'
import ConfirmDialog from '../../components/ConfirmDialog'
import DecimalInput from '../../components/DecimalInput'
import StaffCodeField from '../../components/StaffCodeField'
import useIsDevice from '../../hooks/useIsDevice'
import { useApiList } from '../../hooks/useApiQuery'
import api from '../../lib/api'
import { staffCodeFailure, withCode } from '../../lib/acting'
import parseApiError from '../../lib/parseApiError'
import { FUTURE_DATE } from '../../lib/inventory'
import { WRAP_ITEM, WRAP_SELECT } from '../../lib/ingredientFeatures'
import { coloradoToday } from '../../lib/tasks'
import { BRINK_KEYS, lbText, readLb } from '../../lib/yeast'
import type { YeastBatch, YeastBrink } from '../../lib/types'

// D66 Stop 4 (spec §7.2, decision 24): yeast put in a brink by hand, from a
// lab or purchased lot, another brewery, a starter, or a batch (its strains
// and generation come from the batch's pitches when left blank). Where the
// record goes is the server's (`Yeast.Backdating`): dated before a record it
// is history, "replaced by" that one; inside the open record with nothing
// after, it asks whether that yeast was dumped and replaced; a later count or
// pitch refuses it with a sentence. A purchased lot asks "Draw down lot Y-3
// by 2 bricks?" (Yes writes a `used` movement, No writes none; L19).

export type SourceKind = 'lab' | 'brewery' | 'starter' | 'batch'

export interface AddYeastStrain {
  id: number
  code: string
  label: string | null
}

export interface AddYeastLot {
  id: number
  lot_number: string
  product_id: number
  product: string | null
  unit: string | null
  on_hand: string
}

const SOURCES: { value: SourceKind; label: string }[] = [
  { value: 'lab', label: 'Lab or purchased' },
  { value: 'brewery', label: 'Another brewery' },
  { value: 'starter', label: 'A starter' },
  { value: 'batch', label: 'A batch' },
]

type Question = { kind: 'dirty' | 'replace'; message: string; recordId: number | null; recordLock: number | null }

/** The added record, for the caller (Link a source goes on with it). */
export interface AddedYeast {
  brinkId: number
  recordId: number
  status: string
}

export default function AddYeastDialog({
  brinks,
  strains,
  lots,
  brinkId: fixedBrink,
  productId,
  sourceBatchId,
  onClose,
  onAdded,
}: {
  brinks: YeastBrink[]
  strains: AddYeastStrain[]
  lots: AddYeastLot[]
  /** From a brink's menu: that brink. */
  brinkId?: number
  /** From Link a source: the pitch's strain, preselected. */
  productId?: number | null
  sourceBatchId?: number | null
  onClose: () => void
  onAdded?: (added: AddedYeast) => void
}) {
  const qc = useQueryClient()
  const device = useIsDevice()
  const { data: batches = [] } = useApiList<YeastBatch>(['yeast_batches'], '/api/yeast/batches')
  const [brinkId, setBrinkId] = useState<number | ''>(fixedBrink ?? '')
  const [date, setDate] = useState(coloradoToday())
  const [lbText_, setLb] = useState('')
  const [kind, setKind] = useState<SourceKind>(sourceBatchId ? 'batch' : 'lab')
  const [batchId, setBatchId] = useState<number | ''>(sourceBatchId ?? '')
  const [name, setName] = useState('')
  const [lotId, setLotId] = useState<number | ''>('')
  const [drawQty, setDrawQty] = useState('1')
  const [productIds, setProductIds] = useState<number[]>(productId ? [productId] : [])
  const [generation, setGeneration] = useState('')
  const [note, setNote] = useState('')
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const [question, setQuestion] = useState<Question | null>(null)
  const [drawAsk, setDrawAsk] = useState(false)
  const [answers, setAnswers] = useState<Record<string, unknown>>({})

  const lb = readLb(lbText_)
  const lot = lots.find((l) => l.id === lotId) ?? null
  const brink = brinks.find((b) => b.id === brinkId) ?? null
  const unit = lot?.unit ?? 'each'

  const firstError = (): string | null => {
    if (brinkId === '') return 'Pick the brink'
    if (date > coloradoToday()) return FUTURE_DATE
    if (!lb.lb) return lb.error ?? 'Enter the yeast weight in lb'
    if (kind === 'batch' && batchId === '') return 'Pick the batch'
    if (kind === 'brewery' && !name.trim()) return 'Enter the brewery'
    if (kind !== 'batch' && productIds.length === 0) return 'Pick the strain'
    if (generation.trim() && !/^\d+$/.test(generation.trim())) return 'The generation is a whole number, 0 or more'
    if (lot && !/^[1-9]\d*$/.test(drawQty.trim())) return 'Enter a whole number'
    if (device && code.length !== 4) return 'Enter your staff code'
    return null
  }

  const body = (extra: Record<string, unknown>): Record<string, unknown> => ({
    brink_id: brinkId,
    occurred_on: date,
    lb: lb.lb,
    source_kind: kind,
    source_batch_id: kind === 'batch' ? batchId : null,
    source_name: kind === 'brewery' ? name.trim() : null,
    source_lot_id: kind === 'lab' && lot ? lot.id : null,
    product_ids: productIds,
    generation: generation.trim() === '' ? null : Number(generation),
    note: note.trim() || null,
    ...answers,
    ...extra,
  })

  const send = async (extra: Record<string, unknown>) => {
    setPending(true)
    setError(null)
    try {
      const res = await api.post<{ data: YeastBrink; record_id: number; status: string }>('/api/production/yeast/add', withCode(body(extra), device ? code : undefined))
      await Promise.all(BRINK_KEYS.map((queryKey) => qc.invalidateQueries({ queryKey })))
      onAdded?.({ brinkId: brinkId as number, recordId: res.data.record_id, status: res.data.status })
      onClose()
    } catch (err) {
      const status = (err as { response?: { status?: number; data?: Record<string, unknown> } }).response?.status
      const data = (err as { response?: { data?: Record<string, unknown> } }).response?.data
      if (status === 409 && (data?.question === 'dirty' || data?.question === 'replace')) {
        setAnswers((a) => ({ ...a, ...extra }))
        setQuestion({
          kind: data.question as Question['kind'],
          message: String(data.message ?? ''),
          recordId: (data.record_id as number | null) ?? null,
          recordLock: (data.record_lock_version as number | null) ?? null,
        })
        return
      }
      const f = staffCodeFailure(err)
      setError(f ? f.message : parseApiError(err))
    } finally {
      setPending(false)
    }
  }

  const submit = async () => {
    const e = firstError()
    if (e) return setError(e)
    // L19: a purchased lot asks before drawing it down; no lot, no question.
    if (kind === 'lab' && lot) return setDrawAsk(true)
    await send({})
  }

  const drawn = (yes: boolean) => {
    setDrawAsk(false)
    const extra = yes ? { draw_down: true, draw_quantity: drawQty.trim() } : { draw_down: false }
    setAnswers((a) => ({ ...a, ...extra }))
    return send(extra)
  }

  const strainPicker = (
    <FormControl fullWidth required={kind !== 'batch'}>
      <InputLabel id="add-yeast-strains-label">Strain</InputLabel>
      <Select
        labelId="add-yeast-strains-label"
        label="Strain"
        multiple
        value={productIds}
        onChange={(e) => setProductIds(e.target.value as number[])}
        renderValue={(ids) => (ids as number[]).map((id) => strains.find((s) => s.id === id)?.code ?? id).join(' + ')}
        sx={WRAP_SELECT}
        data-testid="add-yeast-strains"
      >
        {strains.map((s) => (
          <MenuItem key={s.id} value={s.id} sx={WRAP_ITEM}>
            <Checkbox size="small" checked={productIds.includes(s.id)} />
            <ListItemText primary={s.label ?? s.code} />
          </MenuItem>
        ))}
      </Select>
      {kind === 'batch' && <FormHelperText>Blank: the strains pitched into the batch</FormHelperText>}
    </FormControl>
  )

  return (
    <>
      <FormDialog open phone onClose={onClose} title={brink && fixedBrink ? `Add yeast to ${brink.name}` : 'Add yeast'} onSubmit={submit} loading={pending} error={error} submitLabel="Add yeast" submitDisabled={!!lb.error} testId="add-yeast-dialog">
        {!fixedBrink && (
          <FormControl fullWidth required>
            <InputLabel id="add-yeast-brink-label">Brink</InputLabel>
            <Select labelId="add-yeast-brink-label" label="Brink" value={brinkId} onChange={(e) => setBrinkId(e.target.value as number)} sx={WRAP_SELECT} data-testid="add-yeast-brink">
              {brinks
                .filter((b) => b.active)
                .map((b) => (
                  <MenuItem key={b.id} value={b.id} sx={WRAP_ITEM}>
                    {b.yeast ? `${b.name} · ${lbText(b.yeast.on_hand_lb)} ${b.yeast.strains.join(' + ')}` : `${b.name} · ${b.dirty ? 'dirty' : 'empty'}`}
                  </MenuItem>
                ))}
            </Select>
          </FormControl>
        )}
        <TextField
          label="Date"
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          required
          fullWidth
          helperText="An earlier date puts it in the brink's history."
          slotProps={{ inputLabel: { shrink: true }, htmlInput: { max: coloradoToday(), 'data-testid': 'add-yeast-date' } }}
        />
        <DecimalInput decimals={2} label="Yeast weight (lb)" value={lbText_} onChange={setLb} required fullWidth error={!!lb.error} helperText={lb.error ?? undefined} slotProps={{ htmlInput: { 'data-testid': 'add-yeast-lb' } }} />
        <FormControl>
          <Typography variant="body2" color="text.secondary">
            Where it came from
          </Typography>
          <RadioGroup value={kind} onChange={(e) => setKind(e.target.value as SourceKind)} data-testid="add-yeast-source">
            {SOURCES.map((s) => (
              <FormControlLabel key={s.value} value={s.value} control={<Radio size="small" />} label={s.label} data-testid={`add-yeast-source-${s.value}`} />
            ))}
          </RadioGroup>
        </FormControl>
        {kind === 'batch' && (
          <FormControl fullWidth required>
            <InputLabel id="add-yeast-batch-label">Batch</InputLabel>
            <Select labelId="add-yeast-batch-label" label="Batch" value={batchId} onChange={(e) => setBatchId(e.target.value as number)} sx={WRAP_SELECT} data-testid="add-yeast-batch">
              {batches.map((b) => (
                <MenuItem key={b.id} value={b.id} sx={WRAP_ITEM}>
                  {b.label}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        )}
        {kind === 'brewery' && <TextField label="Brewery" value={name} onChange={(e) => setName(e.target.value)} required fullWidth slotProps={{ htmlInput: { maxLength: 120, 'data-testid': 'add-yeast-brewery' } }} />}
        {kind === 'lab' && (
          <FormControl fullWidth>
            <InputLabel id="add-yeast-lot-label">Purchased lot</InputLabel>
            <Select
              labelId="add-yeast-lot-label"
              label="Purchased lot"
              value={lotId}
              onChange={(e) => {
                const id = e.target.value as number | ''
                setLotId(id)
                const l = lots.find((x) => x.id === id)
                if (l) setProductIds([l.product_id])
              }}
              sx={WRAP_SELECT}
              data-testid="add-yeast-lot"
            >
              <MenuItem value="">No lot</MenuItem>
              {lots.map((l) => (
                <MenuItem key={l.id} value={l.id} sx={WRAP_ITEM}>
                  {`${l.lot_number} · ${l.product ?? ''} · ${Number(l.on_hand).toLocaleString('en-US')} ${l.unit ?? ''} on hand`}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        )}
        {kind === 'lab' && lot && (
          <TextField
            label={`How many (${unit})`}
            value={drawQty}
            onChange={(e) => setDrawQty(e.target.value.replace(/\D/g, ''))}
            fullWidth
            slotProps={{ htmlInput: { inputMode: 'numeric', 'data-testid': 'add-yeast-draw-qty' } }}
          />
        )}
        {strainPicker}
        <TextField
          label="Generation"
          value={generation}
          onChange={(e) => setGeneration(e.target.value.replace(/\D/g, ''))}
          fullWidth
          helperText={kind === 'batch' ? 'Blank: one more than the batch’s yeast' : 'Blank: 0 (the Mother) for lab yeast'}
          slotProps={{ htmlInput: { inputMode: 'numeric', 'data-testid': 'add-yeast-generation' } }}
        />
        <TextField label="Note" value={note} onChange={(e) => setNote(e.target.value)} fullWidth slotProps={{ htmlInput: { maxLength: 500, 'data-testid': 'add-yeast-note' } }} />
        {device && <StaffCodeField value={code} onChange={setCode} testId="add-yeast-code" />}
      </FormDialog>
      <ConfirmDialog
        open={drawAsk}
        onClose={() => setDrawAsk(false)}
        title="Draw down the lot?"
        message={lot ? `Draw down lot ${lot.lot_number} by ${drawQty} ${unit}?` : ''}
        confirmLabel="Yes"
        confirmColor="primary"
        cancelLabel="No"
        onConfirm={() => drawn(true)}
        onCancel={() => drawn(false)}
        testId="add-yeast-draw-dialog"
      />
      <ConfirmDialog
        open={!!question}
        onClose={() => setQuestion(null)}
        title={question?.kind === 'dirty' ? 'The brink is dirty' : 'Dumped and replaced?'}
        message={question?.message ?? ''}
        confirmLabel={question?.kind === 'dirty' ? 'Add anyway' : 'Yes, dumped and replaced'}
        confirmColor="primary"
        onConfirm={() => {
          const q = question!
          setQuestion(null)
          const extra = q.kind === 'dirty' ? { dirty_ok: true } : { replace_answer: 'dumped', record_id: q.recordId, record_lock_version: q.recordLock }
          return send(extra)
        }}
        testId="add-yeast-question"
      />
    </>
  )
}
