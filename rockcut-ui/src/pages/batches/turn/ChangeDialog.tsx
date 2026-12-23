import { useState } from 'react'
import { Alert, Autocomplete, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, MenuItem, Radio, RadioGroup, TextField } from '@mui/material'
import { usePhoneBackCloses } from '../../../hooks/useBackCloses'
import useRecipeCatalog from '../../recipes/useRecipeCatalog'
import { LINE_SECTIONS, lineUseText, numEntry, type ItemLot, type TurnLine } from '../../../lib/brewDay'
import { AUTO, LotSelect } from './TurnLines'
import useOptionInput from './useOptionInput'

export default function ChangeDialog({
  line,
  lots,
  lastTurn,
  onClose,
  onSave,
}: {
  line: TurnLine
  lots: ItemLot[]
  lastTurn: boolean
  onClose: () => void
  onSave: (scope: 'turn' | 'remaining', changes: Record<string, unknown>) => Promise<string | null>
}) {
  const [amount, setAmount] = useState(line.amount_text ?? (line.planned != null ? numEntry(line.planned, 4) : ''))
  const [lot, setLot] = useState(line.preferred_lot_id ? String(line.preferred_lot_id) : AUTO)
  const [minutes, setMinutes] = useState(line.minutes != null ? numEntry(line.minutes) : '')
  const [scope, setScope] = useState<'turn' | 'remaining'>('turn')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // Local QA gap 3 (spec §4.2): the product and the Use, too.
  const catalog = useRecipeCatalog()
  const section = LINE_SECTIONS.find((x) => x.key === line.section)
  const options = section ? (catalog.options[section.key] ?? []) : []
  const current = options.find((o) => (o.productId != null && o.productId === line.product_id) || (o.ingredientId != null && o.ingredientId === line.ingredient_id && o.form === line.form)) ?? null
  const [pick, setPick] = useState<string | null>(null)
  const chosen = pick == null ? current : (options.find((o) => o.key === pick) ?? null)
  const productChanged = pick != null && chosen != null && chosen.key !== current?.key
  const search = useOptionInput(chosen?.label ?? '')
  const [use, setUse] = useState(line.use ?? '')
  const hop = line.section === 'hop_brew_day'
  const boil = hop ? use !== 'first_wort' : line.group === 'boil' || line.group === 'whirlpool'
  usePhoneBackCloses(true, onClose)
  return (
    <Dialog open onClose={onClose} maxWidth="xs" fullWidth data-testid="turn-change-dialog">
      <form
        noValidate
        onSubmit={async (e) => {
          e.preventDefault()
          if (busy) return
          const changes: Record<string, unknown> = {}
          if (amount !== (line.amount_text ?? '')) changes.amount_text = amount
          if (productChanged && chosen) {
            if (chosen.productId) changes.product_id = chosen.productId
            if (chosen.ingredientId) {
              changes.ingredient_id = chosen.ingredientId
              changes.form = chosen.form
            }
            // Another product's lots: the lot goes back to the use order.
            changes.preferred_lot_id = null
          } else if (lot !== (line.preferred_lot_id ? String(line.preferred_lot_id) : AUTO)) changes.preferred_lot_id = lot === AUTO ? null : Number(lot)
          if (section && use !== '' && use !== (line.use ?? '')) changes.use = use
          if (boil && minutes !== (line.minutes != null ? numEntry(line.minutes) : '')) changes.minutes = minutes === '' ? null : minutes
          if (Object.keys(changes).length === 0) return onClose()
          setBusy(true)
          const err = await onSave(scope, changes)
          setBusy(false)
          setError(err)
        }}
      >
        <DialogTitle>Change {line.name}</DialogTitle>
        <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '8px !important' }}>
          {error && (
            <Alert severity="error" data-testid="turn-change-error">
              {error}
            </Alert>
          )}
          <TextField label={`Amount (${line.unit ?? ''})`} value={amount} onChange={(e) => setAmount(e.target.value)} slotProps={{ htmlInput: { 'data-testid': 'turn-change-amount' } }} />
          {section && (
            <Autocomplete
              options={options}
              value={chosen}
              {...search}
              loading={catalog.loading}
              disableClearable={chosen != null}
              onChange={(_, o) => setPick(o?.key ?? null)}
              getOptionLabel={(o) => o.label}
              getOptionKey={(o) => o.key}
              isOptionEqualToValue={(a, b) => a.key === b.key}
              renderInput={(params) => <TextField {...params} size="small" label={hop ? 'Hop' : 'Product'} slotProps={{ htmlInput: { ...params.inputProps, 'data-testid': 'turn-change-product' } }} />}
            />
          )}
          {lots.length > 0 && !productChanged && <LotSelect lots={lots} value={lot} onChange={setLot} testId="turn-change-lot" unit={line.unit} />}
          {section && section.uses.length > 1 && (
            <TextField select size="small" label="Use" value={use} onChange={(e) => setUse(e.target.value)} slotProps={{ select: { SelectDisplayProps: { 'data-testid': 'turn-change-use' } as object } }}>
              {section.uses.map((u) => (
                <MenuItem key={u} value={u}>
                  {lineUseText(u)}
                </MenuItem>
              ))}
            </TextField>
          )}
          {boil && <TextField label="Minutes" value={minutes} onChange={(e) => setMinutes(e.target.value)} slotProps={{ htmlInput: { inputMode: 'decimal', 'data-testid': 'turn-change-minutes' } }} />}
          {!lastTurn && (
            <RadioGroup value={scope} onChange={(e) => setScope(e.target.value as 'turn' | 'remaining')}>
              <FormControlLabel value="turn" control={<Radio />} label="This turn" data-testid="turn-change-scope-turn" />
              <FormControlLabel value="remaining" control={<Radio />} label="All remaining turns" data-testid="turn-change-scope-remaining" />
            </RadioGroup>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose} data-testid="turn-change-cancel">
            Cancel
          </Button>
          <Button type="submit" variant="contained" disabled={busy} data-testid="turn-change-save">
            {busy ? <CircularProgress size={20} /> : 'Save'}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  )
}
