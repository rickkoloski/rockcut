import { useRef, type MouseEvent } from 'react'
import { Box, Button, TextField, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material'
import useLayout from '../../../hooks/useLayout'
import { clockTime } from '../../../lib/timers'
import { clockValue, dayLabel, nowOn, type TurnClock } from '../../../lib/turnTimes'
import { isPress } from './readingQueue'
import useDayPick from './useDayPick'
import useReadingText, { type EntryInfo, type RowStand } from './useReadingText'

// D73 Stop 1 (spec §4.2, §4.3): a turn's time: the field, the day picker once
// the brew date has passed, Now, and On schedule. The screen sends the day it
// shows; the API has the last word (`Production.TurnTimes`).

/** A press keeps the focus where it is, so the time being typed isn't saved on its own first. */
const keepFocus = (e: MouseEvent) => e.preventDefault()

/** The turn's two days ("Thu 1/7 | Fri 1/8"), one picked. `readingKey`: the time row it belongs to (`livePins`). */
export function DayPicker({ days, value, onPick, testId, disabled, readingKey }: { days: string[]; value: string | null; onPick: (day: string) => void; testId: string; disabled?: boolean; readingKey?: string }) {
  const tablet = useLayout() === 'tablet'
  return (
    <ToggleButtonGroup size="small" exclusive value={value} aria-label="Day" disabled={disabled} data-testid={`${testId}-days`} sx={{ flexShrink: 0 }}>
      {days.map((d, i) => (
        <ToggleButton key={d} value={d} onMouseDown={keepFocus} onClick={() => onPick(d)} data-testid={`${testId}-day-${i}`} data-reading-day={readingKey} sx={{ px: 1, whiteSpace: 'nowrap', textTransform: 'none', minHeight: tablet ? 48 : 40 }}>
          {dayLabel(d)}
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  )
}

export type TimeWrite = { at: string; day?: string; on_schedule?: true }

export interface TimeControlsProps {
  readingKey: string
  testId: string
  clock: TurnClock
  /** The step before's time (ms), for the day's guess. */
  anchor: number | null
  time: string | null
  date: string | null
  /** The row's planned time (ISO), or null. */
  planned: string | null
  canWrite: boolean
  stand: RowStand
  /** null clears the time. */
  onWrite: (attrs: TimeWrite | null, info: EntryInfo) => void
}

export default function TimeControls({ readingKey, testId, clock, anchor, time, date, planned, canWrite, stand, onWrite }: TimeControlsProps) {
  const phone = useLayout() === 'phone'
  const initial = time ?? ''
  // The newest time typed and not stored yet, else the stored one (Now and On schedule type nothing).
  const { entered } = stand
  const waiting = entered !== undefined && !isPress(entered)
  const sent = waiting ? (entered as TimeWrite | null) : null
  const shown = waiting ? { time: sent?.at ?? '', day: sent?.day ?? date } : { time: initial, day: date }
  const day = useDayPick(clock, anchor, shown)
  const f = useReadingText(stand, shown.time, day.reset)
  const picker = canWrite && day.on
  const input = useRef<HTMLInputElement>(null)

  const typedTime = (d: string | null): TimeWrite | null => {
    const t = f.text.trim()
    return t === '' ? null : { at: t, ...(picker && d ? { day: d } : {}) }
  }
  const send = (attrs: TimeWrite | null) => {
    f.done()
    onWrite(attrs, { base: f.base, back: (attrs?.at ?? '') === initial && (attrs?.day == null || attrs.day === date) })
  }
  const commit = () => {
    if (!f.typed) return
    // The stored time typed again, with nothing on its way: its day isn't guessed again.
    if (entered === undefined && f.text.trim() === initial) return f.done()
    send(typedTime(day.day))
  }
  const pickDay = (d: string) => {
    day.pick(d)
    // Nothing typed yet: the day waits for the time.
    if (!clockValue(f.text)) input.current?.focus()
    else send(typedTime(d))
  }
  const press = (attrs: TimeWrite) => {
    const draft = f.typed && f.text.trim() !== initial ? { draft: typedTime(day.day) } : {}
    f.done(initial)
    day.reset()
    onWrite(attrs, { base: f.base, back: false, ...draft })
  }

  const plannedMs = planned ? Date.parse(planned) : null
  const due = plannedMs != null && plannedMs <= clock.now
  const field = (
    <TextField
      size="small"
      label="Time"
      type="time"
      value={f.text}
      disabled={!canWrite}
      inputRef={input}
      onChange={(e) => {
        f.type(e.target.value)
        day.typed(e.target.value)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          commit()
        }
      }}
      // D73 Stop 4: a 12-hour clock's "11:50 PM" and its icon need 106 px inside; on the phone the padding gives way, so the days still fit beside it.
      sx={{ width: phone ? 124 : 136, '& input': phone ? { px: 1 } : undefined }}
      slotProps={{ inputLabel: { shrink: true }, htmlInput: { 'data-testid': testId } }}
    />
  )
  const buttons = canWrite && (
    <>
      {nowOn(clock) && (
        <Button size="small" variant="outlined" onMouseDown={keepFocus} onClick={() => press({ at: 'now' })} data-testid={`${testId}-now`}>
          Now
        </Button>
      )}
      {planned && (
        <Button size="small" variant="outlined" disabled={!due} onMouseDown={keepFocus} onClick={() => press({ at: planned, on_schedule: true })} data-testid={`${testId}-on-schedule`} sx={{ whiteSpace: 'nowrap' }}>
          On schedule {clockTime(plannedMs!)}
        </Button>
      )}
    </>
  )
  const days = picker ? (
    <DayPicker days={clock.days} value={day.day} onPick={pickDay} testId={testId} readingKey={readingKey} />
  ) : date && clock.days.length > 0 && date !== clock.days[0] ? (
    // No picker (a turn that isn't being changed): the day after is still named.
    <Typography variant="caption" color="text.secondary" data-testid={`${testId}-day`}>
      {dayLabel(date)}
    </Typography>
  ) : null

  return (
    <Box
      // Leaving the field saves what was typed; going to its day buttons doesn't yet.
      onBlur={(e) => {
        const to = e.relatedTarget
        if (to instanceof HTMLElement && to.dataset.readingDay === readingKey) return
        commit()
      }}
      sx={{ display: 'flex', flexDirection: phone && picker ? 'column' : 'row', alignItems: phone && picker ? 'flex-start' : 'center', gap: phone && picker ? 0.75 : 0.5, flexWrap: 'wrap' }}
      data-testid={`${testId}-controls`}
    >
      {phone && picker ? (
        <>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
            {field}
            {days}
          </Box>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, '&:empty': { display: 'none' } }}>{buttons}</Box>
        </>
      ) : (
        <>
          {field}
          {days}
          {buttons}
        </>
      )}
    </Box>
  )
}
