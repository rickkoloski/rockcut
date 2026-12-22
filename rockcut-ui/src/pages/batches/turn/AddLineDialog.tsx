import { useState, type FormEvent } from 'react'
import { Alert, Autocomplete, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, TextField, Typography } from '@mui/material'
import { usePhoneBackCloses } from '../../../hooks/useBackCloses'
import useRecipeCatalog from '../../recipes/useRecipeCatalog'
import { LINE_SECTIONS, lineUseText } from '../../../lib/brewDay'

// --- Add line (L8) --------------------------------------------------------------

const SECTIONS = LINE_SECTIONS

/** D72 Stop 2 (decision 11): "+ Add addition" opens with its stage's section and use. */
export interface AddLinePreset {
  section: (typeof SECTIONS)[number]['key']
  use: string
}

export default function AddLineDialog({ onClose, onAdd, preset }: { onClose: () => void; onAdd: (body: Record<string, unknown>) => Promise<string | null>; preset?: AddLinePreset | null }) {
  usePhoneBackCloses(true, onClose)
  const catalog = useRecipeCatalog()
  const [section, setSection] = useState<(typeof SECTIONS)[number]['key']>(preset?.section ?? 'grist')
  const [pick, setPick] = useState<string | null>(null)
  const [amount, setAmount] = useState('')
  const [use, setUse] = useState(preset?.use ?? 'mash')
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
