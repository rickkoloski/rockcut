import { FormControl, InputLabel, MenuItem, Select } from '@mui/material'
import { WRAP_ITEM, WRAP_SELECT } from '../../../lib/ingredientFeatures'
import type { PitchFormYeast } from './usePitchForm'

/** D66 Stop 4: the Pitch form's Strain select (usePitchForm). */
export default function StrainSelect({ yeast, value, prefix, onChange, sx }: { yeast: PitchFormYeast; value: number | ''; prefix: string; onChange: (v: number) => void; sx?: object }) {
  return (
    <FormControl fullWidth size="small" sx={sx}>
      <InputLabel id={`${prefix}-strain-label`}>Strain</InputLabel>
      <Select labelId={`${prefix}-strain-label`} label="Strain" value={value} onChange={(e) => onChange(e.target.value as number)} sx={WRAP_SELECT} data-testid={`${prefix}-strain`}>
        {yeast.strains.map((s) => (
          <MenuItem key={s.id} value={s.id} sx={WRAP_ITEM} data-testid={`${prefix}-strain-option-${s.id}`}>
            {s.label ?? s.code}
          </MenuItem>
        ))}
      </Select>
    </FormControl>
  )
}
