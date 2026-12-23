import { useState, type ReactNode } from 'react'
import { Box, Button, TextField, Typography } from '@mui/material'
import GravityField from '../../../components/GravityField'
import useGravityUnit from '../../../hooks/useGravityUnit'
import { gravityReadingBody, sgText } from '../../../lib/gravity'
import { numEntry, type ReadingRow, type TurnReading, type TurnScreen } from '../../../lib/brewDay'

// D66 Stop 3 (spec §5.4–5.7, §8; decisions 18–21; L2, L8, L9, L11–L13):
// the turn screen's readings in Brew Log order with the sheet's targets at
// the right, the targets bar, the hop swap, the sugar offer, the bittering
// default and Add line. Each reading saves on its own (TurnScreen's `save`,
// so the leave guard and Retry cover it); nothing here calculates beyond
// showing °P beside SG.

export type ReadingSave = { state: 'saving' | 'saved' | 'failed'; error?: string; retry?: () => void }
/** null clears the reading. */
export type ReadingWrite = (row: ReadingRow, attrs: { value?: string; at?: string; unit?: 'plato' | 'sg' } | null) => void

const UNIT_WORDS: Record<string, string> = { f: '°F', bbl: 'bbl', ph: 'pH' }

function SaveNote({ save, testId }: { save?: ReadingSave; testId: string }) {
  if (!save) return null
  if (save.state === 'saving')
    return (
      <Typography variant="caption" color="text.secondary" data-testid={`${testId}-saving`}>
        Saving…
      </Typography>
    )
  if (save.state === 'saved')
    return (
      <Typography variant="caption" color="success.main" data-testid={`${testId}-saved`}>
        Saved
      </Typography>
    )
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
      <Typography variant="caption" color="error.main" data-testid={`${testId}-not-saved`}>
        Not saved{save.error ? `: ${save.error}` : ''}
      </Typography>
      <Button size="small" onClick={save.retry} data-testid={`${testId}-retry`}>
        Retry
      </Button>
    </Box>
  )
}

/** A field that saves on Enter or on leaving it, when its text changed. */
function CommitField({ initial, label, unit, testId, disabled, onCommit, type }: { initial: string; label: string; unit?: string; testId: string; disabled: boolean; onCommit: (text: string) => void; type?: 'time' }) {
  const [text, setText] = useState(initial)
  const commit = () => {
    if (text.trim() !== initial) onCommit(text.trim())
  }
  return (
    <TextField
      size="small"
      label={label}
      type={type}
      value={text}
      disabled={disabled}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          commit()
        }
      }}
      sx={{ width: type === 'time' ? 120 : 100 }}
      slotProps={{
        inputLabel: type === 'time' ? { shrink: true } : undefined,
        input: unit ? { endAdornment: <Typography variant="caption" color="text.secondary">{unit}</Typography> } : undefined,
        htmlInput: { inputMode: type === 'time' ? undefined : 'decimal', 'data-testid': testId },
      }}
    />
  )
}

function ReadingLine({ row, reading, canWrite, save, onWrite, label }: { row: ReadingRow; reading: TurnReading | undefined; canWrite: boolean; save?: ReadingSave; onWrite: ReadingWrite; label?: string }) {
  const testId = `reading-${row.key}`
  const gravity = useGravityUnit()
  const name = label ?? row.label
  let field: ReactNode
  if (row.kind === 'time') {
    field = (
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
        <CommitField initial={reading?.time ?? ''} label="Time" type="time" testId={testId} disabled={!canWrite} onCommit={(t) => onWrite(row, t === '' ? null : { at: t })} />
        {canWrite && (
          <Button size="small" variant="outlined" onClick={() => onWrite(row, { at: 'now' })} data-testid={`${testId}-now`}>
            Now
          </Button>
        )}
      </Box>
    )
  } else if (row.kind === 'gravity') {
    field = (
      <GravityField
        value={reading?.value ?? null}
        unit={gravity.unit}
        onUnitChange={gravity.setUnit}
        // D72 Stop 6a gap 12 (7098, L10): °P goes as typed, with its unit, so the API keeps its decimals.
        onCommit={(sg, typed) => onWrite(row, gravityReadingBody(sg, typed))}
        label="Gravity"
        testId={testId}
        disabled={!canWrite}
      />
    )
  } else {
    field = (
      <CommitField
        initial={reading?.value != null ? numEntry(reading.value, 2) : ''}
        label={row.kind === 'ph' ? 'pH' : row.kind === 'temp' ? 'Temp' : 'Volume'}
        unit={row.kind === 'ph' ? undefined : UNIT_WORDS[row.unit]}
        testId={testId}
        disabled={!canWrite}
        onCommit={(t) => onWrite(row, t === '' ? null : { value: t })}
      />
    )
  }
  const target = row.kind === 'gravity' && row.target_sg != null ? `${row.target} (${sgText(row.target_sg)})` : row.target
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', py: 0.75, borderTop: '1px solid', borderColor: 'divider' }} data-testid={`${testId}-row`}>
      <Box sx={{ flex: '1 1 120px', minWidth: 0 }}>
        <Typography variant="body2" sx={{ fontWeight: 600 }}>
          {name}
        </Typography>
        {reading?.by && (
          <Typography variant="caption" color="text.secondary" component="div" data-testid={`${testId}-by`}>
            {reading.by.name}
            {reading.device ? ` · on ${reading.device}` : ''}
          </Typography>
        )}
        <SaveNote save={save} testId={testId} />
      </Box>
      {field}
      <Typography variant="caption" color="text.secondary" sx={{ ml: 'auto', textAlign: 'right', minWidth: 64 }} data-testid={`${testId}-target`}>
        {target ?? ''}
      </Typography>
    </Box>
  )
}

/** One section's readings, in the sheet's order. */
export function Readings({ rows, screen, canWrite, saves, onWrite }: { rows: ReadingRow[]; screen: TurnScreen; canWrite: boolean; saves: Record<string, ReadingSave>; onWrite: ReadingWrite }) {
  return (
    <>
      {rows.map((row) => {
        const r = screen.readings[row.key]
        // A new value from the server (or someone else) resets the field.
        return <ReadingLine key={`${row.key}:${r?.lock_version ?? 0}:${r ? 1 : 0}`} row={row} reading={r} canWrite={canWrite} save={saves[`reading:${row.key}`]} onWrite={onWrite} />
      })}
    </>
  )
}

const FILL_WORDS: Record<string, string> = { grant_ph: 'Grant pH', grant_gravity: 'Grant gravity', kettle_ph: 'Kettle pH', kettle_gravity: 'Kettle gravity' }

/** §5.4: the kettle fill readings, a block per barrel from the 3rd. */
export function KettleFill({ rows, screen, canWrite, saves, onWrite }: { rows: ReadingRow[]; screen: TurnScreen; canWrite: boolean; saves: Record<string, ReadingSave>; onWrite: ReadingWrite }) {
  const byBbl = new Map<number, ReadingRow[]>()
  for (const row of rows) {
    const m = /^fill_(\d+)_(.+)$/.exec(row.key)
    if (!m) continue
    const bbl = Number(m[1])
    byBbl.set(bbl, [...(byBbl.get(bbl) ?? []), row])
  }
  return (
    <>
      {[...byBbl].map(([bbl, list]) => (
        <Box key={bbl} sx={{ mt: 1 }} data-testid={`reading-fill-${bbl}`}>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {bbl} bbl
          </Typography>
          {list.map((row) => {
            const r = screen.readings[row.key]
            const part = /^fill_\d+_(.+)$/.exec(row.key)?.[1] ?? ''
            return <ReadingLine key={`${row.key}:${r?.lock_version ?? 0}:${r ? 1 : 0}`} row={row} reading={r} canWrite={canWrite} save={saves[`reading:${row.key}`]} onWrite={onWrite} label={FILL_WORDS[part] ?? row.label} />
          })}
        </Box>
      ))}
    </>
  )
}
