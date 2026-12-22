import { create } from 'zustand'
import { actingExpired, startActing, touchActing, type ActingSession } from '../lib/acting'
import { TURN_HOLD_IDLE_MS } from '../lib/brewDay'

// D66 §6.2 (decision 16, L7): on the brewhouse device, the turn screen holds
// its brewer's staff code, in memory only, and sends it with every write
// until Finish, Hand over, or 30 idle minutes. One hold per turn ("12:2"), so
// a trip to the schedule and back keeps it; a reload forgets it. People act
// as themselves and never have one.

/** The idle time a hold lasts; a test sets a short one (`window.__rockcutTurnIdleMs`). */
export function holdIdleMs(): number {
  const override = (window as unknown as { __rockcutTurnIdleMs?: number }).__rockcutTurnIdleMs
  return typeof override === 'number' && override > 0 ? override : TURN_HOLD_IDLE_MS
}

interface TurnHoldState {
  holds: Record<string, ActingSession>
  /** The hold of `key`, or null once it has been idle too long (and then forgotten). */
  get: (key: string) => ActingSession | null
  hold: (key: string, code: string, name: string) => void
  /** A write went through: the hold lasts another 30 minutes from now. */
  touch: (key: string) => void
  forget: (key: string) => void
}

const useTurnHold = create<TurnHoldState>((set, get) => ({
  holds: {},
  get: (key) => {
    const s = get().holds[key]
    if (!s) return null
    if (actingExpired(s, Date.now())) {
      get().forget(key)
      return null
    }
    return s
  },
  hold: (key, code, name) => set((st) => ({ holds: { ...st.holds, [key]: startActing(code, name, Date.now(), holdIdleMs()) } })),
  touch: (key) =>
    set((st) => {
      const s = st.holds[key]
      if (!s) return st
      const next = touchActing(s, Date.now())
      const holds = { ...st.holds }
      if (next) holds[key] = next
      else delete holds[key]
      return { holds }
    }),
  forget: (key) =>
    set((st) => {
      if (!st.holds[key]) return st
      const holds = { ...st.holds }
      delete holds[key]
      return { holds }
    }),
}))

export default useTurnHold
