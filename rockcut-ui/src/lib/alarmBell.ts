import type { TurnAlarm } from './meRefresh'

// D72 Stop 3 (spec §6.3, decision 20): the bell's states. Pure.

/** The next state a press gives: outline bell (alarm) → filled bell (alarm, screen on) → slashed bell (off). */
export const nextTurnAlarm = (v: TurnAlarm): TurnAlarm => (v === 'alarm' ? 'alarm_wake' : v === 'alarm_wake' ? 'off' : 'alarm')

const LABELS: Record<TurnAlarm, string> = {
  off: 'Alarm off',
  alarm: 'Alarm on',
  alarm_wake: 'Alarm on, screen kept on',
}

/** The aria label and the desktop tooltip: the state, and where the screen may sleep anyway. */
export function bellLabel(v: TurnAlarm, wake: 'off' | 'held' | 'unsupported' | 'refused'): string {
  if (v === 'alarm_wake' && (wake === 'unsupported' || wake === 'refused')) return `${LABELS[v]} (the screen may sleep on this browser)`
  return LABELS[v]
}
