import { useState, type FormEvent } from 'react'
import { Box, Button, Chip, CircularProgress, FormControlLabel, MenuItem, Radio, RadioGroup, TextField, Typography } from '@mui/material'
import ConfirmDialog from '../../../components/ConfirmDialog'
import { PART_WORDS, checkText, lbToSacks, lineUseText, num, sacksToLb, sourceNeededText, weightedAlpha, type ItemLot, type TurnCheck, type TurnLine, type TurnSalt } from '../../../lib/brewDay'
import { SaveLine, type SaveState } from './common'

// D72 Stop 1: the line and salt rows, moved from TurnPage.tsx as they were (Stop 2 redesigns them).

function CheckedLine({ check, lots, unit, canEdit, onUncheck, onCorrect, testId }: { check: TurnCheck; lots: ItemLot[]; unit: string | null; canEdit: boolean; onUncheck: () => void; onCorrect: () => void; testId: string }) {
  const short = sourceNeededText(check)
  const alpha = weightedAlpha(check, lots)
  const [asking, setAsking] = useState(false)
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
      <Typography variant="body2" color="success.main" data-testid={`${testId}-checked`}>
        {checkText(check)}
        {check.device ? ` · on ${check.device}` : ''}
        {alpha != null && check.lots.length > 1 ? ` · ${alpha}% AA` : ''}
        {check.salt_timing ? ` · ${check.salt_timing === 'kettle_fill' ? 'at kettle fill' : 'at flame out'}` : ''}
      </Typography>
      {short && <Chip size="small" color="warning" label={short} data-testid={`${testId}-source-needed`} />}
      {canEdit && (
        <Box sx={{ ml: 'auto', display: 'flex', gap: 0.5 }}>
          <Button size="small" onClick={onCorrect} data-testid={`${testId}-correct`}>
            Change
          </Button>
          <Button size="small" color="error" onClick={() => setAsking(true)} data-testid={`${testId}-uncheck`}>
            Un-check
          </Button>
        </Box>
      )}
      <ConfirmDialog
        open={asking}
        onClose={() => setAsking(false)}
        onConfirm={() => {
          setAsking(false)
          onUncheck()
        }}
        title="Un-check"
        message={`Un-check ${num(check.amount)} ${unit ?? ''}? What it took goes back into stock.`}
        confirmLabel="Un-check"
        testId={`${testId}-uncheck-confirm`}
      />
    </Box>
  )
}

export const AUTO = ''

export function LotSelect({ lots, value, onChange, testId, unit }: { lots: ItemLot[]; value: string; onChange: (v: string) => void; testId: string; unit: string | null }) {
  return (
    <TextField
      select
      size="small"
      label="Lot"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      sx={{ minWidth: 150 }}
      slotProps={{ select: { SelectDisplayProps: { 'data-testid': testId } as object } }}
    >
      <MenuItem value={AUTO}>Use order</MenuItem>
      {lots.map((l) => (
        <MenuItem key={l.id} value={String(l.id)}>
          {l.lot_number}
          {l.on_hand != null ? ` · ${num(l.on_hand)} ${unit ?? ''} on hand` : ''}
          {l.alpha != null ? ` · ${num(l.alpha, 1)}% AA` : ''}
        </MenuItem>
      ))}
    </TextField>
  )
}

export function LineRow(props: {
  line: TurnLine
  lots: ItemLot[]
  canCheck: boolean
  canChange: boolean
  save?: SaveState
  switched: string | null
  onCheck: (body: Record<string, unknown>) => void
  onUncheck: (c: TurnCheck) => void
  onCorrect: (c: TurnCheck) => void
  onChange: () => void
  /** L8: an unchecked line added on brew day can be taken off again. */
  onRemove?: () => void
  /** Decision 19: the hop swap's amount, set by its prompt. */
  suggested?: number
}) {
  const { line, lots, canCheck, canChange, save } = props
  const testId = `turn-line-${line.id ?? line.version_line_id}`
  const grain = line.unit === 'lb' && Number(line.pack_size) > 0
  const planned = props.suggested ?? Number(line.planned ?? 0)
  const first = lbToSacks(planned, line.pack_size)
  const [amount, setAmount] = useState(props.suggested != null ? num(props.suggested, 4) : line.planned != null ? num(line.planned, 4) : '')
  const [removing, setRemoving] = useState(false)
  const [sacks, setSacks] = useState(String(first.sacks))
  const [loose, setLoose] = useState(num(first.loose, 2))
  const [lot, setLot] = useState(line.preferred_lot_id && lots.some((l) => l.id === line.preferred_lot_id) ? String(line.preferred_lot_id) : AUTO)
  const [split, setSplit] = useState(false)
  const [parts, setParts] = useState<Record<number, string>>({})
  const busy = save?.state === 'saving'
  const total = grain ? sacksToLb(sacks, loose, line.pack_size) : amount.trim() === '' ? null : Number(amount)
  const valid = total != null && Number.isFinite(total) && total >= 0

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!valid || busy) return
    const body: Record<string, unknown> = grain ? { sacks: sacks || '0', loose: loose || '0' } : { amount: String(total) }
    if (split) {
      const chosen = Object.entries(parts).filter(([, v]) => v.trim() !== '' && Number(v) > 0)
      body.lots = chosen.map(([id, v]) => ({ lot_id: Number(id), amount: v }))
    } else if (lot !== AUTO) body.lot_id = Number(lot)
    props.onCheck(body)
  }

  return (
    <Box sx={{ py: 1, borderTop: '1px solid', borderColor: 'divider' }} data-testid={testId}>
      <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1, flexWrap: 'wrap' }}>
        <Typography variant="body2" sx={{ fontWeight: 600 }} data-testid={`${testId}-name`}>
          {line.name}
        </Typography>
        <Typography variant="caption" color="text.secondary">
          {[line.use && line.group !== 'mash' ? lineUseText(line.use) : null, line.minutes != null ? `${num(line.minutes)} min` : null, line.planned != null ? `planned ${num(line.planned)} ${line.unit ?? ''}` : null]
            .filter(Boolean)
            .join(' · ')}
        </Typography>
        {line.added_on_brew_day && <Chip size="small" variant="outlined" label="Added on brew day" data-testid={`${testId}-added`} />}
        {props.suggested != null && !line.check && <Chip size="small" color="info" variant="outlined" label={`Swap: ${num(props.suggested, 2)} ${line.unit ?? ''}`} data-testid={`${testId}-suggested`} />}
        {props.onRemove && (
          <Button size="small" color="error" sx={{ ml: 'auto' }} onClick={() => setRemoving(true)} data-testid={`${testId}-remove`}>
            Remove
          </Button>
        )}
        {line.overridden.length > 0 && <Chip size="small" variant="outlined" label="Changed this turn" data-testid={`${testId}-overridden`} />}
        {canChange && (
          <Button size="small" sx={{ ml: 'auto' }} onClick={props.onChange} data-testid={`${testId}-change`}>
            Change…
          </Button>
        )}
      </Box>
      {line.check ? (
        <CheckedLine
          check={line.check}
          lots={lots}
          unit={line.unit}
          canEdit={canCheck}
          onUncheck={() => props.onUncheck(line.check!)}
          onCorrect={() => props.onCorrect(line.check!)}
          testId={testId}
        />
      ) : canCheck ? (
        <Box component="form" onSubmit={submit} sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center', mt: 0.5 }} noValidate>
          {grain ? (
            <>
              <TextField size="small" label={line.pack_name ?? 'Sacks'} value={sacks} onChange={(e) => setSacks(e.target.value)} sx={{ width: 90 }} slotProps={{ htmlInput: { inputMode: 'decimal', 'data-testid': `${testId}-sacks` } }} />
              <TextField size="small" label="Loose lb" value={loose} onChange={(e) => setLoose(e.target.value)} sx={{ width: 100 }} slotProps={{ htmlInput: { inputMode: 'decimal', 'data-testid': `${testId}-loose` } }} />
              <Typography variant="caption" color="text.secondary" data-testid={`${testId}-lb`}>
                {valid ? `= ${num(total)} lb` : ''}
              </Typography>
            </>
          ) : (
            <TextField size="small" label={line.unit ?? 'Amount'} value={amount} onChange={(e) => setAmount(e.target.value)} sx={{ width: 110 }} slotProps={{ htmlInput: { inputMode: 'decimal', 'data-testid': `${testId}-amount` } }} />
          )}
          {lots.length > 0 && !split && <LotSelect lots={lots} value={lot} onChange={setLot} testId={`${testId}-lot`} unit={line.unit} />}
          {lots.length > 1 && (
            <Button size="small" onClick={() => setSplit((s) => !s)} data-testid={`${testId}-split`}>
              {split ? 'One lot' : 'Split lots'}
            </Button>
          )}
          <Button type="submit" variant="contained" size="small" disabled={!valid || busy} data-testid={`${testId}-check`}>
            {busy ? <CircularProgress size={18} /> : 'Check'}
          </Button>
          {split && (
            <Box sx={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 1 }} data-testid={`${testId}-split-lots`}>
              {lots.map((l) => (
                <TextField
                  key={l.id}
                  size="small"
                  label={`${l.lot_number} (${num(l.on_hand)} on hand)`}
                  value={parts[l.id] ?? ''}
                  onChange={(e) => setParts((p) => ({ ...p, [l.id]: e.target.value }))}
                  slotProps={{ htmlInput: { inputMode: 'decimal', 'data-testid': `${testId}-split-${l.id}` } }}
                />
              ))}
            </Box>
          )}
        </Box>
      ) : (
        <Typography variant="body2" color="text.secondary">
          {line.planned != null ? `${num(line.planned)} ${line.unit ?? ''}` : '—'}
        </Typography>
      )}
      {props.switched && (
        <Typography variant="caption" color="info.main" component="div" data-testid={`${testId}-switched`}>
          {props.switched}
        </Typography>
      )}
      <SaveLine save={save} />
      <ConfirmDialog
        open={removing}
        onClose={() => setRemoving(false)}
        onConfirm={() => {
          setRemoving(false)
          props.onRemove?.()
        }}
        title="Remove line"
        message={`Remove ${line.name} from this turn?`}
        confirmLabel="Remove"
        testId={`${testId}-remove-confirm`}
      />
    </Box>
  )
}

export function SaltRow(props: { salt: TurnSalt; lots: ItemLot[]; canCheck: boolean; save?: SaveState; onCheck: (body: Record<string, unknown>) => void; onUncheck: (c: TurnCheck) => void; onCorrect: (c: TurnCheck) => void }) {
  const { salt, canCheck, save } = props
  const testId = `turn-salt-${salt.salt_id}-${salt.salt_part}`
  const [amount, setAmount] = useState(salt.planned != null ? num(salt.planned, 4) : '')
  const [timing, setTiming] = useState<'kettle_fill' | 'flame_out'>('kettle_fill')
  const busy = save?.state === 'saving'
  const valid = amount.trim() !== '' && Number.isFinite(Number(amount)) && Number(amount) >= 0
  return (
    <Box sx={{ py: 1, borderTop: '1px solid', borderColor: 'divider' }} data-testid={testId}>
      <Typography variant="body2" sx={{ fontWeight: 600 }}>
        {salt.name} · {PART_WORDS[salt.salt_part]}
        <Typography component="span" variant="caption" color="text.secondary">
          {salt.planned != null ? ` · planned ${num(salt.planned)} ${salt.unit}` : ''}
        </Typography>
      </Typography>
      {salt.check ? (
        <CheckedLine check={salt.check} lots={props.lots} unit={salt.unit} canEdit={canCheck} onUncheck={() => props.onUncheck(salt.check!)} onCorrect={() => props.onCorrect(salt.check!)} testId={testId} />
      ) : canCheck ? (
        <Box
          component="form"
          noValidate
          onSubmit={(e: FormEvent) => {
            e.preventDefault()
            if (!valid || busy) return
            props.onCheck({ amount, ...(salt.salt_part === 'kettle' ? { salt_timing: timing } : {}) })
          }}
          sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center', mt: 0.5 }}
        >
          <TextField size="small" label={salt.unit} value={amount} onChange={(e) => setAmount(e.target.value)} sx={{ width: 110 }} slotProps={{ htmlInput: { inputMode: 'decimal', 'data-testid': `${testId}-amount` } }} />
          {salt.salt_part === 'kettle' && (
            <RadioGroup row value={timing} onChange={(e) => setTiming(e.target.value as 'kettle_fill' | 'flame_out')}>
              <FormControlLabel value="kettle_fill" control={<Radio size="small" />} label="Kettle fill" />
              <FormControlLabel value="flame_out" control={<Radio size="small" />} label="Flame out" />
            </RadioGroup>
          )}
          <Button type="submit" variant="contained" size="small" disabled={!valid || busy} data-testid={`${testId}-check`}>
            {busy ? <CircularProgress size={18} /> : 'Check'}
          </Button>
        </Box>
      ) : null}
      <SaveLine save={save} />
    </Box>
  )
}
