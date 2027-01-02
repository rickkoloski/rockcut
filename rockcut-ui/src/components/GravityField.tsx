import { useState } from 'react'
import { Box, Button, TextField, Typography } from '@mui/material'
import useReadingText, { type EntryInfo, type RowStand } from '../pages/batches/turn/useReadingText'
import { gravityReadingBody, parseGravity, plato, platoEntry, platoText, sgEntry, sgText, type GravityUnit } from '../lib/gravity'

/** `text` in another unit; as it is when it doesn't read in its own. */
function inUnit(text: string, from: GravityUnit, to: GravityUnit): string {
  const p = from === to ? null : parseGravity(text, from)
  return p && 'sg' in p ? (to === 'sg' ? sgEntry(p.sg) : platoEntry(plato(p.sg))) : text
}

/** `text` is a gravity in this unit. */
const reads = (text: string, unit: GravityUnit) => 'sg' in (parseGravity(text, unit) ?? {})

/**
 * D66 §8 (4987): a gravity typed in °P or SG, with the other beside it. The
 * unit button switches what the field is in (remembered per person, or per
 * device: `useGravityUnit`), and every number is read in that unit (Matt:
 * 1.059 typed in °P is refused with "switch to SG"; switching keeps what was
 * typed, so it then reads as SG). `onCommit` gets what was typed with the
 * field's unit (7098: °P goes as typed), or null when the field was emptied;
 * it runs on Enter and on leaving the field when the text changed. D73 Stop
 * 7e: a number that doesn't read in its unit goes too, and the API's refusal
 * shows at the row, as any other reading's; switching the unit then tries it
 * again when it reads in the other one. Stop 7d: `stand` is where the row is
 * (a save on its way, or not saved), and the field shows that entry until it's stored.
 */
export default function GravityField(props: {
  /** The saved SG, or null. */
  value: string | number | null
  unit: GravityUnit
  onUnitChange: (u: GravityUnit) => void
  onCommit: (attrs: { value: string; unit?: GravityUnit } | null, info: EntryInfo) => void
  stand: RowStand
  label: string
  testId: string
  disabled?: boolean
}) {
  const { value, unit, testId, stand } = props
  const saved = value == null || value === '' ? null : Number(value)
  const shown = (u: GravityUnit) => (saved == null ? '' : u === 'sg' ? sgEntry(saved) : platoEntry(plato(saved)))
  const entered = stand.entered
  const waiting = entered && 'value' in entered ? entered : null
  const typedIn = waiting?.unit ?? 'sg'
  // A refused number that doesn't read in its unit can't be converted: it's shown in that one.
  const showIn = waiting && !reads(waiting.value ?? '', typedIn) ? typedIn : unit
  const [fieldUnit, setFieldUnit] = useState(showIn)
  const f = useReadingText(stand, waiting ? inUnit(waiting.value ?? '', typedIn, showIn) : entered === null ? '' : shown(unit), () => setFieldUnit(showIn))
  const { text } = f
  const parsed = parseGravity(text, fieldUnit)
  const preview = parsed && 'sg' in parsed ? (fieldUnit === 'sg' ? platoText(plato(parsed.sg)) : `${sgText(parsed.sg)} SG`) : ''

  const send = (u: GravityUnit) => {
    f.done()
    props.onCommit(gravityReadingBody(text, u), { base: f.base, back: text.trim() === shown(u) })
  }
  const commit = () => {
    if (f.typed) send(fieldUnit)
  }

  const switchUnit = () => {
    const next: GravityUnit = fieldUnit === 'sg' ? 'plato' : 'sg'
    // A value that reads in the old unit is converted; one it refused (1.059
    // typed in °P) stays as typed, and is tried in the new unit if it reads there.
    f.replace(inUnit(text, fieldUnit, next))
    setFieldUnit(next)
    props.onUnitChange(next)
    if (text.trim() !== '' && !reads(text, fieldUnit) && reads(text, next)) send(next)
  }

  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, flexWrap: 'wrap' }}>
      <TextField
        size="small"
        label={props.label}
        value={text}
        disabled={props.disabled}
        onChange={(e) => f.type(e.target.value)}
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
