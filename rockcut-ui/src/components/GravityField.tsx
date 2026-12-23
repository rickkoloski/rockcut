import { useState } from 'react'
import { Box, Button, TextField, Typography } from '@mui/material'
import { parseGravity, plato, platoEntry, platoText, sgEntry, sgText, type GravityUnit } from '../lib/gravity'

/**
 * D66 §8 (4987): a gravity typed in °P or SG, with the other beside it. The
 * unit button switches what the field is in (remembered per person, or per
 * device: `useGravityUnit`), and every number is read in that unit (Matt:
 * 1.059 typed in °P is refused with "switch to SG"; switching keeps what was
 * typed, so it then reads as SG). `onCommit` gets the SG to store (6 places:
 * `SG_PLACES`, so °P typed to 2 decimals comes back the same), or
 * null when the field was emptied; it runs on Enter and on leaving the field
 * when the text changed. D72 Stop 6a gap 12: it also gets what was typed and
 * the field's unit, so a caller that keeps °P as typed (7098, the turn's
 * readings) can send the °P itself.
 */
/** "14.22" as typed; ".5" → "0.5" and "-.5" → "-0.5" (a whole number before the point). */
export function typedNumber(text: string): string {
  const t = text.trim()
  return t.replace(/^(-?)\./, '$10.')
}

export default function GravityField(props: {
  /** The saved SG, or null. */
  value: string | number | null
  unit: GravityUnit
  onUnitChange: (u: GravityUnit) => void
  onCommit: (sg: number | null, typed?: { text: string; unit: GravityUnit }) => void
  label: string
  testId: string
  disabled?: boolean
}) {
  const { value, unit, testId } = props
  const saved = value == null || value === '' ? null : Number(value)
  const shown = (u: GravityUnit) => (saved == null ? '' : u === 'sg' ? sgEntry(saved) : platoEntry(plato(saved)))
  const [text, setText] = useState(shown(unit))
  const [fieldUnit, setFieldUnit] = useState(unit)
  const [error, setError] = useState<string | null>(null)
  const parsed = parseGravity(text, fieldUnit)
  const preview = parsed && 'sg' in parsed ? (fieldUnit === 'sg' ? platoText(plato(parsed.sg)) : `${sgText(parsed.sg)} SG`) : ''

  const commit = () => {
    if (text === shown(fieldUnit)) return
    if (parsed == null) {
      setError(null)
      props.onCommit(null)
      return
    }
    if ('error' in parsed) {
      setError(parsed.error)
      return
    }
    setError(null)
    props.onCommit(parsed.sg, { text: typedNumber(text), unit: fieldUnit })
  }

  const switchUnit = () => {
    const next: GravityUnit = fieldUnit === 'sg' ? 'plato' : 'sg'
    // A value that reads in the old unit is converted; one it refused (1.059
    // typed in °P) stays as typed, to be read in the new unit.
    const p = parseGravity(text, fieldUnit)
    setText(p && 'sg' in p ? (next === 'sg' ? sgEntry(p.sg) : platoEntry(plato(p.sg))) : text)
    setFieldUnit(next)
    setError(null)
    props.onUnitChange(next)
  }

  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, flexWrap: 'wrap' }}>
      <TextField
        size="small"
        label={props.label}
        value={text}
        disabled={props.disabled}
        error={!!error}
        helperText={error ?? undefined}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            commit()
          }
        }}
        sx={{ width: 110 }}
        slotProps={{ htmlInput: { inputMode: 'decimal', 'data-testid': testId } }}
      />
      <Button size="small" variant="outlined" onClick={switchUnit} disabled={props.disabled} sx={{ minWidth: 48, px: 1 }} aria-label={`Gravity in ${fieldUnit === 'sg' ? 'SG' : '°P'}; switch`} data-testid={`${testId}-unit`}>
        {fieldUnit === 'sg' ? 'SG' : '°P'}
      </Button>
      <Typography variant="caption" color="text.secondary" data-testid={`${testId}-other`}>
        {preview}
      </Typography>
    </Box>
  )
}
