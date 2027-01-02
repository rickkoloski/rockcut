import type { ReactNode } from 'react'
import { Box, Button, TextField, Typography } from '@mui/material'
import GravityField from '../../../components/GravityField'
import useGravityUnit from '../../../hooks/useGravityUnit'
import { sgText } from '../../../lib/gravity'
import { previousTime, type TurnClock } from '../../../lib/turnTimes'
import TimeControls, { type TimeWrite } from './TimeControls'
import { UNIT_WORDS } from './refusedText'
import { LOST_SENTENCE } from './turnText'
import { RowNote } from './common'
import { useKeepInView } from '../../../lib/keepInView'
import type { RowEntry } from './readingQueue'
import useReadingText, { type EntryInfo, type RowStand } from './useReadingText'
import { numEntry, type ReadingRow, type TurnReading, type TurnScreen } from '../../../lib/brewDay'

// D66 Stop 3 (spec §5.4–5.7, §8; decisions 18–21; L2, L8, L9, L11–L13):
// the turn screen's readings in Brew Log order with the sheet's targets at
// the right, the targets bar, the hop swap, the sugar offer, the bittering
// default and Add line. Each reading saves on its own (TurnScreen's `save`,
// so the leave guard and Retry cover it); nothing here calculates beyond
// showing °P beside SG.

export type ReadingSave = { state: 'saving' | 'saved' | 'failed'; error?: string; retry?: () => void; /** The API refused it: no Retry. */ refused?: true }
/** null clears the reading. */
export type ReadingAttrs = { value?: string; unit?: 'plato' | 'sg' } | TimeWrite | null
export type ReadingWrite = (row: ReadingRow, attrs: ReadingAttrs, info: EntryInfo) => void
/** D73: what a time row needs: the screen's running clock, and each row's planned time (ISO). */
export interface TimeRows {
  clock: TurnClock
  planned: Record<string, string>
  /** Stop 7f: a row's box was left half filled, or it no longer is. */
  onHalf: (key: string, half: boolean) => void
}

function SaveNote({ save, testId }: { save?: ReadingSave; testId: string }) {
  const ref = useKeepInView<HTMLDivElement>(save?.state === 'failed' ? (save.error ?? 'Not saved') : null)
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
    <Box ref={ref} sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
      <Typography variant="caption" color="error.main" data-testid={`${testId}-not-saved`}>
        Not saved{save.error && save.error !== LOST_SENTENCE ? `: ${save.error}` : ''}
      </Typography>
      {!save.refused && (
        <Button size="small" onClick={save.retry} data-testid={`${testId}-retry`}>
          Retry
        </Button>
      )}
    </Box>
  )
}

/** A field that saves on Enter or on leaving it, when its text changed. */
function CommitField({ initial, stand, label, unit, testId, disabled, onCommit }: { initial: string; stand: RowStand; label: string; unit?: string; testId: string; disabled: boolean; onCommit: (attrs: ReadingAttrs, info: EntryInfo) => void }) {
  const entered = stand.entered
  const f = useReadingText(stand, entered === undefined ? initial : entered && 'value' in entered ? (entered.value ?? '') : '')
  const commit = () => {
    if (!f.typed) return
    const t = f.text.trim()
    f.done()
    onCommit(t === '' ? null : { value: t }, { base: f.base, back: t === initial })
  }
  return (
    <TextField
      size="small"
      label={label}
      value={f.text}
      disabled={disabled}
      onChange={(e) => f.type(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          commit()
        }
      }}
      sx={{ width: 100 }}
      slotProps={{
        input: unit ? { endAdornment: <Typography variant="caption" color="text.secondary">{unit}</Typography> } : undefined,
        htmlInput: { inputMode: 'decimal', 'data-testid': testId },
      }}
    />
  )
}

/** `note`: why the last save was refused (someone else's change, a planned time that moved), until the row is written again. */
function ReadingLine({ row, reading, entry, canWrite, save, note, onWrite, label, times }: { row: ReadingRow; note?: string; reading: TurnReading | undefined; entry?: RowEntry; canWrite: boolean; times?: TimeRows; save?: ReadingSave; onWrite: ReadingWrite; label?: string }) {
  const testId = `reading-${row.key}`
  const gravity = useGravityUnit()
  const name = label ?? row.label
  const stand: RowStand = { version: reading?.lock_version ?? null, ...entry }
  const write = (attrs: ReadingAttrs, info: EntryInfo) => onWrite(row, attrs, info)
  let field: ReactNode
  if (row.kind === 'time' && times) {
    field = (
      <TimeControls
        readingKey={row.key}
        testId={testId}
        clock={times.clock}
        anchor={previousTime(row.key, times.clock.times)}
        time={reading?.time ?? null}
        date={reading?.date ?? null}
        planned={times.planned[row.key] ?? null}
        canWrite={canWrite}
        stand={stand}
        onWrite={write}
        onHalf={(half) => times.onHalf(row.key, half)}
      />
    )
  } else if (row.kind === 'gravity') {
    field = (
      <GravityField
        value={reading?.value ?? null}
        unit={gravity.unit}
        onUnitChange={gravity.setUnit}
        // D72 Stop 6a gap 12 (7098, L10): °P goes as typed, with its unit, so the API keeps its decimals.
        stand={stand}
        onCommit={write}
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
        stand={stand}
        onCommit={write}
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
            {reading.on_schedule ? ' · on schedule' : ''}
          </Typography>
        )}
        <SaveNote save={save} testId={testId} />
        <RowNote text={note} testId={testId} />
      </Box>
      {field}
      <Typography variant="caption" color="text.secondary" sx={{ ml: 'auto', textAlign: 'right', minWidth: 64 }} data-testid={`${testId}-target`}>
        {target ?? ''}
      </Typography>
    </Box>
  )
}

/** One section's readings, in the sheet's order. */
export function Readings({ rows, screen, canWrite, saves, entries, notes, onWrite, times }: { entries: Record<string, RowEntry>; notes: Record<string, string>; rows: ReadingRow[]; screen: TurnScreen; canWrite: boolean; times: TimeRows; saves: Record<string, ReadingSave>; onWrite: ReadingWrite }) {
  return (
    <>
      {rows.map((row) => {
        const r = screen.readings[row.key]
        return <ReadingLine key={row.key} row={row} reading={r} entry={entries[row.key]} canWrite={canWrite} save={saves[`reading:${row.key}`]} note={notes[`reading:${row.key}`]} onWrite={onWrite} times={times} />
      })}
    </>
  )
}

const FILL_WORDS: Record<string, string> = { grant_ph: 'Grant pH', grant_gravity: 'Grant gravity', kettle_ph: 'Kettle pH', kettle_gravity: 'Kettle gravity' }

/** §5.4: the kettle fill readings, a block per barrel from the 3rd. */
export function KettleFill({ rows, screen, canWrite, saves, entries, notes, onWrite }: { entries: Record<string, RowEntry>; notes: Record<string, string>; rows: ReadingRow[]; screen: TurnScreen; canWrite: boolean; saves: Record<string, ReadingSave>; onWrite: ReadingWrite }) {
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
            return <ReadingLine key={row.key} row={row} reading={r} entry={entries[row.key]} canWrite={canWrite} save={saves[`reading:${row.key}`]} note={notes[`reading:${row.key}`]} onWrite={onWrite} label={FILL_WORDS[part] ?? row.label} />
          })}
        </Box>
      ))}
    </>
  )
}
