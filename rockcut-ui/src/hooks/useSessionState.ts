import { useCallback, useState } from 'react'

// D72 Stop 1 (L2): a value kept for the browser session (sessionStorage),
// never on the server: the turn screen's open stages and Targets, per person
// or device. A storage that throws (private mode, full) keeps it in memory.

export function readSession<T>(key: string, fallback: T): T {
  try {
    const raw = window.sessionStorage.getItem(key)
    return raw == null ? fallback : (JSON.parse(raw) as T)
  } catch {
    return fallback
  }
}

export function writeSession(key: string, value: unknown) {
  try {
    window.sessionStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Kept in memory only.
  }
}

export default function useSessionState<T>(key: string, fallback: T): [T, (next: T | ((prev: T) => T)) => void] {
  const [state, setState] = useState<{ key: string; value: T }>(() => ({ key, value: readSession(key, fallback) }))
  // A new key (another turn or viewer): read its own value.
  const current = state.key === key ? state.value : readSession(key, fallback)
  if (state.key !== key) setState({ key, value: current })
  const set = useCallback(
    (next: T | ((prev: T) => T)) => {
      setState((s) => {
        const prev = s.key === key ? s.value : readSession(key, fallback)
        const value = typeof next === 'function' ? (next as (p: T) => T)(prev) : next
        writeSession(key, value)
        return { key, value }
      })
    },
    // `fallback` is read only when the key changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key],
  )
  return [current, set]
}
