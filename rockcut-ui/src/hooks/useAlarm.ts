import { useEffect, useState, useSyncExternalStore } from 'react'
import { clockTime, type TimerEvent } from '../lib/timers'
import { usePageVisible } from './useLiveRefresh'

// D72 Stop 3 (spec §6.3, §12; decisions 18–20; L7, L14): the in-page alarm,
// a building block D69 reuses. No server push (decision 18).
//
// - The tone: a Web Audio oscillator (no audio file), loud, three short beeps
//   repeating every 2 s until Dismiss (L14). Phones also vibrate
//   (`navigator.vibrate`, where the browser has it).
// - Browsers need a tap before sound: `unlockAlarmSound()` from a gesture
//   (Start, Join, any Check, the bell). Until then a sound-on setting shows
//   "Tap to turn on alarms" in the banner.
// - Once per event (L7): a ledger in sessionStorage per screen (`ledgerKey`),
//   by event id. A dismissed alarm doesn't ring again on refresh, on another
//   stage, or when the screen reopens in this tab; another person's screen
//   (another browser) keeps its own.
// - The wake lock (`useWakeLock`): asked for while wanted and the page is
//   visible, again when the page comes back, released on leave. Where the
//   browser refuses or lacks it the alarm still rings: it never blocks it.

export const REPEAT_MS = 2_000
export const VIBRATE_PATTERN = [400, 150, 400, 150, 400]

// --- The sound (one per page) ---------------------------------------------------

type Ctx = { state: string; currentTime: number; resume: () => Promise<void>; createOscillator: () => OscillatorNode; createGain: () => GainNode; destination: AudioNode }

let ctx: Ctx | null = null
let unlocked = false
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((l) => l())

function audioContext(): Ctx | null {
  if (ctx) return ctx
  const w = window as unknown as { AudioContext?: new () => Ctx; webkitAudioContext?: new () => Ctx }
  const C = w.AudioContext ?? w.webkitAudioContext
  if (!C) return null
  try {
    ctx = new C()
  } catch {
    ctx = null
  }
  return ctx
}

/** From a tap (Start, Join, a Check, the bell): browsers allow sound after one. */
export function unlockAlarmSound(): void {
  const c = audioContext()
  if (!c) return
  const done = () => {
    if (!unlocked) {
      unlocked = true
      notify()
    }
  }
  if (c.state === 'running') return done()
  c.resume().then(done, () => {})
}

/** Whether sound is allowed on this page yet (re-renders when it changes). */
export function useAlarmSoundUnlocked(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => unlocked,
    () => false,
  )
}

/** Three short, loud square-wave beeps (L14). */
function beep(): void {
  const c = audioContext()
  if (!c || c.state !== 'running') return
  const t0 = c.currentTime
  for (let i = 0; i < 3; i++) {
    const osc = c.createOscillator()
    const gain = c.createGain()
    osc.type = 'square'
    osc.frequency.value = 1_046
    gain.gain.value = 0.6
    osc.connect(gain)
    gain.connect(c.destination)
    osc.start(t0 + i * 0.25)
    osc.stop(t0 + i * 0.25 + 0.15)
  }
}

function vibrate(): void {
  const n = navigator as Navigator & { vibrate?: (p: number[]) => boolean }
  if (typeof n.vibrate === 'function') n.vibrate(VIBRATE_PATTERN)
}

// --- The ledger -------------------------------------------------------------------

/** The ids dismissed on this screen in this tab (L7). */
export function readLedger(key: string): string[] {
  try {
    const v = JSON.parse(sessionStorage.getItem(key) ?? '[]')
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []
  } catch {
    return []
  }
}

export function writeLedger(key: string, ids: string[]): void {
  try {
    sessionStorage.setItem(key, JSON.stringify(ids.slice(-200)))
  } catch {
    // Private mode or full: the alarm still works for this page.
  }
}

/** What rings now: the earliest event that has come due and wasn't dismissed; nothing with the bell off. */
export function pickRinging(events: TimerEvent[], now: number, dismissed: string[], enabled: boolean): TimerEvent | null {
  if (!enabled) return null
  return events.find((e) => e.at <= now && !dismissed.includes(e.id)) ?? null
}

/** The ledger after Dismiss: the id added once, newest last. */
export const withDismissed = (ids: string[], id: string) => [...ids.filter((x) => x !== id), id]

/** "Boil done 10:48" or "Add Dextrose Dry 20 lb at 10:33". */
export const bannerText = (e: Pick<TimerEvent, 'kind' | 'text' | 'time'>) => (e.kind === 'step_end' ? `${e.text} ${clockTime(e.time)}` : `${e.text} at ${clockTime(e.time)}`)

export interface AlarmOptions {
  /** One ledger per screen (the turn: `rockcut:turn-alarm:<batch>:<n>`). */
  ledgerKey: string
  events: TimerEvent[]
  now: number
  /** The bell on, and the screen working (the turn in progress). */
  enabled: boolean
}

export interface Alarm {
  /** The event ringing now (the earliest due and not dismissed), or null. */
  ringing: TimerEvent | null
  /** Its banner words. */
  text: string | null
  /** The bell is on but this page hasn't had its tap yet: "Tap to turn on alarms". */
  needsTap: boolean
  /** Whether the tone is sounding (the event rings and sound is unlocked). */
  sounding: boolean
  dismiss: () => void
  unlock: () => void
}

export default function useAlarm({ ledgerKey, events, now, enabled }: AlarmOptions): Alarm {
  const soundOn = useAlarmSoundUnlocked()
  const [dismissed, setDismissed] = useState<{ key: string; ids: string[] }>(() => ({ key: ledgerKey, ids: readLedger(ledgerKey) }))
  const ids = dismissed.key === ledgerKey ? dismissed.ids : readLedger(ledgerKey)

  const ringing = pickRinging(events, now, ids, enabled)
  const sounding = !!ringing && soundOn
  const ringId = ringing?.id ?? null

  // The tone and the vibration, now and every 2 s until Dismiss.
  useEffect(() => {
    if (!ringId || !soundOn) return
    beep()
    vibrate()
    const t = setInterval(() => {
      beep()
      vibrate()
    }, REPEAT_MS)
    return () => clearInterval(t)
  }, [ringId, soundOn])

  const dismiss = () => {
    if (!ringId) return
    const next = withDismissed(readLedger(ledgerKey), ringId)
    writeLedger(ledgerKey, next)
    setDismissed({ key: ledgerKey, ids: next })
    const n = navigator as Navigator & { vibrate?: (p: number) => boolean }
    if (typeof n.vibrate === 'function') n.vibrate(0)
  }

  return { ringing, text: ringing ? bannerText(ringing) : null, needsTap: enabled && !soundOn, sounding, dismiss, unlock: unlockAlarmSound }
}

// --- The wake lock -------------------------------------------------------------------

export type WakeState = 'off' | 'held' | 'unsupported' | 'refused'

interface Sentinel {
  release: () => Promise<void>
  addEventListener?: (type: 'release', fn: () => void) => void
}

type WakeApi = { request: (t: 'screen') => Promise<Sentinel> }
const wakeApi = (): WakeApi | null => {
  const wl = (navigator as Navigator & { wakeLock?: WakeApi }).wakeLock
  return wl && typeof wl.request === 'function' ? wl : null
}

/** The screen kept on while `want` and the page is visible (spec §6.3). */
export function useWakeLock(want: boolean): WakeState {
  const visible = usePageVisible()
  const active = want && visible
  const supported = wakeApi() != null
  // The last request's answer: `held`, `refused`, or `off` once the OS lets it go. Read only while active.
  const [answer, setAnswer] = useState<WakeState>('off')

  useEffect(() => {
    const wl = wakeApi()
    if (!active || !wl) return
    let sentinel: Sentinel | null = null
    let gone = false
    wl.request('screen').then(
      (s) => {
        if (gone) {
          void s.release().catch(() => {})
          return
        }
        sentinel = s
        setAnswer('held')
        // The OS can let it go (battery saver): the page asks again when it next shows.
        s.addEventListener?.('release', () => {
          if (!gone) setAnswer('off')
        })
      },
      () => {
        if (!gone) setAnswer('refused')
      },
    )
    return () => {
      gone = true
      if (sentinel) void sentinel.release().catch(() => {})
    }
  }, [active])

  if (!want) return 'off'
  if (!supported) return 'unsupported'
  if (!visible) return 'off'
  return answer
}
