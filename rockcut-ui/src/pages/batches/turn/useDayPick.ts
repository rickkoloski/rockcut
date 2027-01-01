import { useState } from 'react'
import { emptyDay, pickerOn, retypedDay, type TurnClock } from '../../../lib/turnTimes'

// D73 (spec §4.2): the day beside a turn's typed time. The day the person
// picked wins (on a saved time too: `retypedDay`); else the guess for what they typed; else the saved time's day;
// else the empty row's. The guess is made as they type only: a live refresh
// of another row never moves the day being looked at.

export interface DayPick {
  /** The picker shows: today is later than the brew date. */
  on: boolean
  day: string | null
  /** The day the person pressed, or null: `day` is only the one shown. */
  picked: string | null
  /** Null: back to the guess. */
  pick: (day: string | null) => void
  /** The time's text changed. */
  typed: (text: string) => void
  /** Back to the saved time's day. */
  reset: () => void
}

const NOT_SAVED = { time: null, day: null }

export default function useDayPick(clock: TurnClock, anchor: number | null, saved: { time: string | null; day: string | null } = NOT_SAVED): DayPick {
  const [picked, setPicked] = useState<string | null>(null)
  const [guess, setGuess] = useState<string | null>(null)
  return {
    on: pickerOn(clock),
    day: picked ?? guess ?? saved.day ?? emptyDay(clock, anchor),
    picked,
    pick: setPicked,
    typed: (text) => setGuess(retypedDay(clock, anchor, saved, text)),
    reset: () => {
      setPicked(null)
      setGuess(null)
    },
  }
}
