import { create } from 'zustand'
import { actingExpired, startActing, touchActing, type ActingSession } from '../lib/acting'
import { TURN_HOLD_IDLE_MS } from '../lib/brewDay'
import { TURN_HOLDS_KEY } from '../lib/device'

// D66 §6.2 (decision 16, L7): on the brewhouse device, the turn screen holds
// its brewer's staff code and sends it with every write until Finish, Hand
// over, or 30 idle minutes. One hold per account and turn ("7:12:2"), so a
// trip to the schedule and back keeps it. People act as themselves and never
// have one.
//
// D72 Stop 7b gap 8: a reload in the same tab keeps it too, within the same
// 30 minutes. The holds are kept in **sessionStorage** (this tab only, gone
// when the tab closes; never localStorage, never logged), read back at load
// with the expired ones dropped. The idle clock is wall-clock time from the
// last write, so a reload doesn't restart it. Unpairing clears them
// (`markUnpaired`).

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

const isSession = (v: unknown): v is ActingSession => {
  const s = v as ActingSession
  return !!s && typeof s.code === 'string' && typeof s.name === 'string' && typeof s.lastActivity === 'number'
}

/** The holds kept in this tab that haven't been idle too long. */
export function loadHolds(now = Date.now()): Record<string, ActingSession> {
  try {
    const raw = window.sessionStorage.getItem(TURN_HOLDS_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as Record<string, unknown>
    const out: Record<string, ActingSession> = {}
    for (const [k, v] of Object.entries(parsed ?? {})) if (isSession(v) && !actingExpired(v, now)) out[k] = v
    return out
  } catch {
    return {}
  }
}

function saveHolds(holds: Record<string, ActingSession>) {
  try {
    if (Object.keys(holds).length === 0) window.sessionStorage.removeItem(TURN_HOLDS_KEY)
    else window.sessionStorage.setItem(TURN_HOLDS_KEY, JSON.stringify(holds))
  } catch {
    // Storage full or blocked: the hold still lasts in memory.
  }
}

const useTurnHold = create<TurnHoldState>((set, get) => ({
  holds: loadHolds(),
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

useTurnHold.subscribe((st, prev) => {
  if (st.holds !== prev.holds) saveHolds(st.holds)
})

export default useTurnHold
