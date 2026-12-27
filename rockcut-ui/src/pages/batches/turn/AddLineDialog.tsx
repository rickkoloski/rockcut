import { useState, type FormEvent } from 'react'
import { Alert, Autocomplete, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, TextField, Typography } from '@mui/material'
import { usePhoneBackCloses } from '../../../hooks/useBackCloses'
import useRecipeCatalog, { type CatalogOption } from '../../recipes/useRecipeCatalog'
import { LINE_SECTIONS, lineUseText } from '../../../lib/brewDay'
import type { SaltTiming } from './stages'
import useOptionInput from './useOptionInput'

// --- Add line (L8) --------------------------------------------------------------

// D72 Stop 3 (lead decision 4): Salt is a section of its own (water salts, D66's salt parts and kettle timings).
const SECTIONS = [...LINE_SECTIONS, { key: 'salt' as const, label: 'Salt', uses: [] as string[] }]
// D69 Stop 3 (decision 43): + Add addition in a fermentation day stage. No
// use or minutes: a dry hop, or anything else at the fermenter use.
const FERM_SECTIONS = [
  { key: 'hop_dry' as const, label: 'Dry hop', uses: [] as string[] },
  { key: 'sugar' as const, label: 'Sugar or fruit', uses: [] as string[] },
  { key: 'spice' as const, label: 'Spice', uses: [] as string[] },
  { key: 'process_aid' as const, label: 'Process aid', uses: [] as string[] },
]
type SectionKey = (typeof SECTIONS)[number]['key'] | 'hop_dry'

const SALT_TIMINGS: { key: SaltTiming; label: string }[] = [
  { key: 'mash', label: 'Mash' },
  { key: 'lauter', label: 'Lauter' },
  { key: 'kettle_fill', label: 'Kettle fill' },
  { key: 'flame_out', label: 'Flame out' },
]

/** D72 Stop 2 (decision 11): "+ Add addition" opens with its stage's section and use; Stop 3: and Salt's timing. */
export interface AddLinePreset {
  section: SectionKey
  use: string
  saltTiming?: SaltTiming
}

export default function AddLineDialog({
  onClose,
  onAdd,
  preset,
  ferm,
}: {
  onClose: () => void
  onAdd: (body: Record<string, unknown>) => Promise<string | null>
  preset?: AddLinePreset | null
  /** D69 decision 43: a fermentation day's + Add addition ("Add an addition · Day 9"). */
  ferm?: { title: string; help: string }
}) {
  usePhoneBackCloses(true, onClose)
  const sections: { key: SectionKey; label: string; uses: string[] }[] = ferm ? FERM_SECTIONS : SECTIONS
  const catalog = useRecipeCatalog()
  const [section, setSection] = useState<SectionKey>(preset?.section ?? 'grist')
  const [timing, setTiming] = useState<SaltTiming>(preset?.saltTiming ?? 'mash')
  const [pick, setPick] = useState<string | null>(null)
  const [amount, setAmount] = useState('')
  const [use, setUse] = useState(preset?.use ?? 'mash')
  const [minutes, setMinutes] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const s = sections.find((x) => x.key === section) ?? sections[0]
  const salt = section === 'salt'
  const options: CatalogOption[] = salt
    ? catalog.salts.map((x) => ({ key: `salt:${x.id}`, label: x.name, ingredientId: x.id }))
    : (catalog.options[section] ?? [])
  const chosen = options.find((o) => o.key === pick) ?? null
  const search = useOptionInput(chosen?.label ?? '')
  const hop = section === 'hop_brew_day' || section === 'hop_dry'
  const needsMinutes = section === 'hop_brew_day' && use !== 'first_wort'

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    if (!chosen) return setError('Pick what to add.')
    if (amount.trim() === '') return setError('Enter the amount.')
    setBusy(true)
    if (salt) {
      const err = await onAdd({ section, ingredient_id: chosen.ingredientId, amount_text: amount.trim(), timing })
      setBusy(false)
      if (err) setError(err)
      return
    }
    const body: Record<string, unknown> = ferm ? { section, amount_text: amount.trim() } : { section, amount_text: amount.trim(), use }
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
        <DialogTitle>{ferm?.title ?? 'Add a line'}</DialogTitle>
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
              const next = sections.find((x) => x.key === e.target.value)!
              setSection(next.key)
              setUse(next.uses[0] ?? '')
              setPick(null)
            }}
            slotProps={{ select: { SelectDisplayProps: { 'data-testid': 'turn-add-line-section' } as object } }}
          >
            {sections.map((x) => (
              <MenuItem key={x.key} value={x.key}>
                {x.label}
              </MenuItem>
            ))}
          </TextField>
          <Autocomplete
            options={options}
            value={chosen}
            {...search}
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
            renderInput={(params) => <TextField {...params} size="small" label={hop ? 'Hop' : salt ? 'Water salt' : 'Product'} slotProps={{ htmlInput: { ...params.inputProps, 'data-testid': 'turn-add-line-product' } }} />}
          />
          <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
            <TextField size="small" label={salt ? 'Amount (oz)' : 'Amount'} helperText={ferm ? ferm.help : salt ? 'In oz, as in the recipe' : 'In the line’s unit, as in the recipe: 55, 55 x 1.5, or 8 oz'} value={amount} onChange={(e) => setAmount(e.target.value)} sx={{ flex: '1 1 140px' }} slotProps={{ htmlInput: { 'data-testid': 'turn-add-line-amount' } }} />
            {salt && (
              <TextField select size="small" label="When" value={timing} onChange={(e) => setTiming(e.target.value as SaltTiming)} sx={{ flex: '1 1 120px' }} slotProps={{ select: { SelectDisplayProps: { 'data-testid': 'turn-add-line-timing' } as object } }}>
                {SALT_TIMINGS.map((t) => (
                  <MenuItem key={t.key} value={t.key}>
                    {t.label}
                  </MenuItem>
                ))}
              </TextField>
            )}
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
