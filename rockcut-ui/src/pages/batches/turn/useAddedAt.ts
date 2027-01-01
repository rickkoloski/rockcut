import { useState } from 'react'
import type { TurnClock } from '../../../lib/turnTimes'
import { addedBody, DAY_NEEDS_TIME, dayNeedsTime, pressDay } from './addedAt'
import useDayPick from './useDayPick'

// D73: Added at's text and day together, for a line, a salt, the Check off
// dialog, and the Change dialog.

export interface AddedAt {
  text: string
  setText: (text: string) => void
  /** The day buttons show. */
  dayOn: boolean
  day: string | null
  pressDay: (day: string) => void
  /** A time and its day set together (Now). */
  set: (text: string, day: string) => void
  /** Why Check didn't save: a day was pressed and there's no time. */
  error: string | null
  /** False, with `error`, when a pressed day has no time. */
  ready: () => boolean
  body: () => Record<string, unknown>
}

export default function useAddedAt(clock: TurnClock, anchor: number | null, start: { text: string; day: string | null } = { text: '', day: null }): AddedAt {
  const [text, setText] = useState(start.text)
  const day = useDayPick(clock, anchor, { time: start.text, day: start.day })
  const [asked, setAsked] = useState(false)
  const missing = day.on && dayNeedsTime(day.picked, text)
  return {
    text,
    setText: (t) => {
      setText(t)
      day.typed(t)
      setAsked(false)
    },
    dayOn: day.on,
    day: day.day,
    pressDay: (d) => {
      day.pick(pressDay(day.picked, d, text))
      setAsked(false)
    },
    set: (t, d) => {
      setText(t)
      day.pick(d)
      setAsked(false)
    },
    error: asked && missing ? DAY_NEEDS_TIME : null,
    ready: () => {
      setAsked(missing)
      return !missing
    },
    body: () => addedBody(text, day.on ? day.day : null),
  }
}
