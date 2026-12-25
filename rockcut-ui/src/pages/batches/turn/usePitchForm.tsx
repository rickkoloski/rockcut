import { useState, type ReactNode } from 'react'
import { Box, FormControlLabel, Radio, RadioGroup, TextField, Typography } from '@mui/material'
import StrainSelect from './PitchStrainSelect'
import DecimalInput from '../../../components/DecimalInput'
import { readLb } from '../../../lib/yeast'
import { parseSource, sourceKey, type PitchSource as Source } from '../../../lib/pitchSource'
import { countUnit, num, pitchBrinkText, pitchStrainDefault, type TurnYeast } from '../../../lib/brewDay'

// D66 Stop 4 (spec §7.1): the Pitch form's fields, apart from the turn's
// Pitch section so D69's Add to pitch (Fermentation screen, Yeast stage,
// Dialogs panel 6) reuses them. The strain comes preselected; the source is
// a brink holding that strain, a purchased lot, or No record (marked Yeast
// source needed). On the turn screen the planned source and its weight are
// filled in (D72 §7.2); in `add` mode (D69 §8) nothing is filled in, the
// planned source is listed first, and the pitch day is asked (today).

export type PitchFormYeast = Pick<TurnYeast, 'strain_id' | 'strains' | 'brinks' | 'lots' | 'planned_source'>

/**
 * D72 Stop 4 (§7.2): the Pitch form's prefill from the planned source, when
 * it holds the strain picked: the brink and its weight, or the lot and its
 * count. Null otherwise (nothing chosen, as before).
 */
function plannedPrefill(yeast: PitchFormYeast | null | undefined, strainId: number | ''): { source: Source; amount: string } | null {
  const p = yeast?.planned_source
  if (!yeast || !p?.kind || p.id == null) return null
  if (p.kind === 'brink') {
    const b = yeast.brinks.find((x) => x.id === p.id && (strainId === '' || x.product_ids.includes(strainId)))
    return b ? { source: { kind: 'brink', id: b.id }, amount: b.lb != null ? String(b.lb) : '' } : null
  }
  const l = yeast.lots.find((x) => x.id === p.id && (strainId === '' || x.product_id === strainId))
  return l ? { source: { kind: 'lot', id: l.id }, amount: l.quantity != null ? String(l.quantity) : '1' } : null
}

export interface PitchFormOptions {
  /** `turn`: D66/D72 (prefilled); `add`: D69 Add to pitch (nothing filled in, the planned source first, the pitch day). */
  mode: 'turn' | 'add'
  /** The fields' test ids: `turn-pitch` (the turn screen), `ferm-pitch` (Add to pitch). */
  prefix: string
  /** `add`: the pitch day's default and latest ("YYYY-MM-DD", today). */
  today?: string
}

export interface PitchForm {
  fields: ReactNode
  /** The body to send, or null (the error is shown under the fields). */
  read: () => Record<string, unknown> | null
  reset: () => void
  chosen: boolean
  error: string | null
}

export function usePitchForm(yeast: PitchFormYeast | null | undefined, opts: PitchFormOptions): PitchForm {
  const add = opts.mode === 'add'
  const p = opts.prefix
  // The recipe's strain until one is picked; Stop 6a gap 7: the planned source's strain when it holds another.
  const [strainPick, setStrainId] = useState<number | '' | null>(null)
  const strainId: number | '' = strainPick ?? (yeast ? pitchStrainDefault(yeast) : '')
  // D72 Stop 4 (§7.2): the form opens with the planned source chosen and its weight or count filled in (not in Add to pitch).
  const prefill = add ? null : plannedPrefill(yeast, strainId)
  const [sourcePick, setSource] = useState<Source | null | undefined>(undefined)
  const source: Source | null = sourcePick === undefined ? (prefill?.source ?? null) : sourcePick
  const [amountTyped, setAmount] = useState<string | undefined>(undefined)
  const amount = amountTyped ?? (sourcePick === undefined ? (prefill?.amount ?? '') : '')
  const [note, setNote] = useState('')
  const [pitchedOn, setPitchedOn] = useState(opts.today ?? '')
  const [error, setError] = useState<string | null>(null)

  const brinksAll = yeast ? yeast.brinks.filter((b) => strainId === '' || b.product_ids.includes(strainId)) : []
  const lotsAll = yeast ? yeast.lots.filter((l) => strainId === '' || l.product_id === strainId) : []
  // D69 §8 (panel 6): the planned source first.
  const planned = yeast?.planned_source
  const isPlanned = (kind: 'brink' | 'lot', id: number) => add && planned?.kind === kind && planned.id === id
  const brinks = add ? [...brinksAll].sort((a, b) => Number(isPlanned('brink', b.id)) - Number(isPlanned('brink', a.id))) : brinksAll
  const lots = add ? [...lotsAll].sort((a, b) => Number(isPlanned('lot', b.id)) - Number(isPlanned('lot', a.id))) : lotsAll
  const lotFirst = add && planned?.kind === 'lot'
  const picked = source?.kind === 'brink' ? brinks.find((b) => b.id === source.id) : null
  const pickedLot = source?.kind === 'lot' ? lots.find((l) => l.id === source.id) : null
  const isLot = source?.kind === 'lot'
  const lb = readLb(amount, picked ? { max: Number(picked.on_hand_lb), brink: picked.name } : {})

  const choose = (k: string) => {
    const s = parseSource(k)
    setSource(s)
    setAmount(undefined)
    setError(null)
    // D69 §8: Add to pitch has nothing filled in.
    if (add) setAmount('')
    else if (s?.kind === 'brink') {
      const b = brinks.find((x) => x.id === s.id)
      setAmount(b?.lb != null ? String(b.lb) : '')
    } else if (s?.kind === 'lot') {
      const l = lots.find((x) => x.id === s.id)
      setAmount(l?.quantity != null ? String(l.quantity) : '1')
    } else setAmount('')
  }

  const read = (): Record<string, unknown> | null => {
    if (!source) return fail('Pick where the yeast came from')
    if (source.kind !== 'lot' && strainId === '') return fail('Pick the strain')
    if (isLot) {
      if (!/^[1-9]\d*$/.test(amount.trim())) return fail(add && !amount.trim() ? `Enter how many ${pickedLot?.unit ?? ''} were pitched`.replace('  ', ' ') : 'Enter a whole number')
    } else if (!lb.lb) return fail(lb.error ?? 'Enter the yeast weight in lb')
    if (add && (!/^\d{4}-\d{2}-\d{2}$/.test(pitchedOn) || (opts.today && pitchedOn > opts.today))) return fail(pitchedOn ? "The pitch day can't be in the future" : 'Enter the pitch day')
    setError(null)
    const base = { note: note.trim() || null, ...(add ? { pitched_on: pitchedOn } : {}) }
    return source.kind === 'brink'
      ? { ...base, source: 'brink', brink_id: source.id, product_id: strainId, lb: lb.lb, lock_version: picked?.lock_version }
      : source.kind === 'lot'
        ? { ...base, source: 'lot', lot_id: source.id, quantity: amount.trim() }
        : { ...base, source: 'none', product_id: strainId, lb: lb.lb }
  }
  function fail(text: string) {
    setError(text)
    return null
  }

  const reset = () => {
    setSource(null)
    setAmount(undefined)
    setNote('')
  }

  const brinkOptions = brinks.map((b) => (
    <FormControlLabel
      key={`b${b.id}`}
      value={`brink:${b.id}`}
      control={<Radio size="small" />}
      label={
        <Box>
          <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>
            {pitchBrinkText(b)}
          </Typography>
          {isPlanned('brink', b.id) && (
            <Typography variant="caption" color="text.secondary">
              The planned source
            </Typography>
          )}
        </Box>
      }
      data-testid={`${p}-brink-${b.id}`}
    />
  ))
  const lotOptions = lots.map((l) => (
    <FormControlLabel
      key={`l${l.id}`}
      value={`lot:${l.id}`}
      control={<Radio size="small" />}
      label={
        <Box>
          <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>{`${l.lot_number} · ${l.product ?? ''} · ${num(l.on_hand, 0)} ${countUnit(num(l.on_hand, 0), l.unit ?? '')} on hand`}</Typography>
          {isPlanned('lot', l.id) && (
            <Typography variant="caption" color="text.secondary">
              The planned source
            </Typography>
          )}
        </Box>
      }
      data-testid={`${p}-lot-${l.id}`}
    />
  ))

  const fields = yeast ? (
    <>
      {add ? (
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
          <StrainSelect yeast={yeast} value={strainId} prefix={p} onChange={(v) => (setStrainId(v), setSource(null), setAmount(''))} sx={{ flex: '2 1 200px' }} />
          <TextField
            size="small"
            type="date"
            label="Pitched on"
            value={pitchedOn}
            onChange={(e) => setPitchedOn(e.target.value)}
            sx={{ flex: '1 1 150px' }}
            slotProps={{ inputLabel: { shrink: true }, htmlInput: { max: opts.today, 'data-testid': `${p}-on` } }}
          />
        </Box>
      ) : (
        <StrainSelect yeast={yeast} value={strainId} prefix={p} onChange={(v) => (setStrainId(v), setSource(null), setAmount(''))} />
      )}
      {add && (
        <Typography variant="subtitle2" sx={{ mb: -1 }}>
          Source
        </Typography>
      )}
      <RadioGroup value={sourceKey(source)} onChange={(e) => choose(e.target.value)} data-testid={`${p}-source`}>
        {lotFirst ? [...lotOptions, ...brinkOptions] : [...brinkOptions, ...lotOptions]}
        <FormControlLabel value="none" control={<Radio size="small" />} label={<Typography variant="body2">No record (marked Yeast source needed)</Typography>} data-testid={`${p}-none`} />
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
              slotProps={{ htmlInput: { inputMode: 'numeric', 'data-testid': `${p}-amount` } }}
            />
          ) : (
            <DecimalInput
              size="small"
              decimals={2}
              label={add ? 'Weight (lb)' : 'Yeast weight (lb)'}
              value={amount}
              onChange={setAmount}
              // Add to pitch starts empty: no refusal until something is typed.
              error={!!lb.error && (!add || amount !== '')}
              helperText={(!add || amount !== '' ? lb.error : null) ?? (picked && !picked.count ? `No count for ${picked.name} yet` : undefined)}
              sx={{ flex: '1 1 140px' }}
              slotProps={{ htmlInput: { 'data-testid': `${p}-amount` } }}
            />
          )}
          <TextField size="small" label="Note" value={note} onChange={(e) => setNote(e.target.value)} sx={{ flex: '2 1 160px' }} slotProps={{ htmlInput: { maxLength: 500, 'data-testid': `${p}-note` } }} />
        </Box>
      )}
      {error && (
        <Typography variant="body2" color="error" data-testid={`${p}-error`}>
          {error}
        </Typography>
      )}
    </>
  ) : null

  return { fields, read, reset, chosen: !!source, error }
}
