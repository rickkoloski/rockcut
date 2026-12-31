import type { TurnScreen } from '../../../lib/brewDay'

// D72 Stop 6a gap 9 (§9, L11): a live refresh applies everything but what
// someone is in the middle of here: the reading being typed in, and each
// reading, line or salt part that is Saving or Not saved (and the Pitch
// section while a pitch is). Those keep what the screen showed, so typing
// isn't replaced and a stale write still meets its own lock_version (409).

export interface Pins {
  /** Reading keys ("og", "strike_temp"). */
  readings: Set<string>
  /** Line and salt-part keys ("line:12", "salt:3:mash"). */
  lines: Set<string>
  /** The Pitch section while a pitch is Saving or Not saved. */
  pitch: boolean
}

/** What a turn screen's save keys and the focused reading pin. */
export function pinsOf(saves: Record<string, { state: string }>, focusedReading: string | null): Pins {
  const pins: Pins = { readings: new Set(focusedReading ? [focusedReading] : []), lines: new Set(), pitch: false }
  for (const [k, s] of Object.entries(saves)) {
    if (s.state === 'saved') continue
    if (k.startsWith('reading:')) pins.readings.add(k.slice('reading:'.length))
    else if (k === 'pitch') pins.pitch = true
    else pins.lines.add(k)
  }
  return pins
}

/** A string that changes when what's pinned does. */
export const pinsKeyOf = (p: Pins) => [[...p.readings].sort().join(','), [...p.lines].sort().join(','), p.pitch ? 'pitch' : ''].join('|')

export const pinsEmpty = (p: Pins) => p.readings.size === 0 && p.lines.size === 0 && !p.pitch

/** The newest screen with the pinned parts as `shown` has them. */
export function pinTurn(newest: TurnScreen, shown: TurnScreen, pins: Pins): TurnScreen {
  if (pinsEmpty(pins)) return newest
  const readings = { ...newest.readings }
  for (const k of pins.readings) {
    if (shown.readings[k]) readings[k] = shown.readings[k]
    else delete readings[k]
  }
  const keep = <T extends { key: string }>(list: T[], old: T[]): T[] => {
    if (pins.lines.size === 0) return list
    const before = new Map(old.map((x) => [x.key, x]))
    return list.map((x) => (pins.lines.has(x.key) && before.has(x.key) ? before.get(x.key)! : x))
  }
  return {
    ...newest,
    readings,
    lines: keep(newest.lines, shown.lines),
    salts: keep(newest.salts, shown.salts),
    yeast: pins.pitch ? shown.yeast : newest.yeast,
  }
}

/**
 * The reading a focused element types into (`reading-<key>`; its Now button and unit toggle aren't typing).
 * D73: its day buttons are, so a time and its day are pinned together.
 */
export function readingOf(el: EventTarget | null): string | null {
  if (!(el instanceof HTMLElement)) return null
  const day = el.getAttribute('data-reading-day')
  if (day) return day
  if (el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA') return null
  if (el.closest('[role="dialog"]')) return null
  const id = el.getAttribute('data-testid') ?? ''
  const m = /^reading-(.+)$/.exec(id)
  return m ? m[1] : null
}

/** Focus inside a dialog (a portal, its own buttons too): that holds the whole refresh (L11). */
export function inDialog(el: EventTarget | null): boolean {
  return el instanceof HTMLElement && el.closest('[role="dialog"]') != null
}
