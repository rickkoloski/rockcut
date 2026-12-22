import { describe, expect, it } from 'vitest'
import { eventText, pitchBrinkText, pitchText, type PitchBrink, type TurnEvent, type TurnPitch } from './brewDay'

// D66 Stop 4 (§7.1): the Pitch section's words and the History lines.

const brink = (over: Partial<PitchBrink> = {}): PitchBrink => ({
  id: 2,
  name: 'YB2',
  record_id: 9,
  lock_version: 1,
  generation: 2,
  coferment: false,
  product_ids: [1],
  strains: ['US-05'],
  on_hand_lb: '38',
  count: { counted_on: '2026-12-12', viable_millions_per_ml: '1410' },
  lb: 24.5,
  ...over,
})

const pitch = (over: Partial<TurnPitch> = {}): TurnPitch => ({
  id: 1,
  turn: 1,
  source: 'brink',
  source_needed: false,
  product_id: 1,
  strain: 'US-05',
  product: 'Fermentis US-05',
  lb: '30',
  quantity: null,
  unit: null,
  brink: 'YB2',
  brink_id: 2,
  lot_id: null,
  lot_number: null,
  cells_billions: '1000',
  pitched_on: '2026-12-16',
  by: null,
  device: null,
  note: null,
  lock_version: 1,
  ...over,
})

const event = (kind: string, payload: Record<string, unknown>): TurnEvent => ({ id: 1, kind, payload, at: '', time: null, by: null, device: null })

describe('the Pitch section', () => {
  it('names a brink with its count, the day it was counted, and what is on hand', () => {
    expect(pitchBrinkText(brink())).toBe('YB2 · 1,410 M/mL · counted 12/12 · 38 lb on hand')
    expect(pitchBrinkText(brink({ count: null }))).toBe('YB2 · no count yet · 38 lb on hand')
  })

  it('says each pitch in plain words', () => {
    expect(pitchText(pitch())).toBe('30 lb US-05 from YB2')
    expect(pitchText(pitch({ source: 'lot', lb: null, quantity: '2', unit: 'pouches', strain: 'WLP001', lot_number: 'Y-3' }))).toBe('2 pouches WLP001 from Y-3')
    expect(pitchText(pitch({ source: 'none', source_needed: true, lb: '25', brink: null }))).toBe('25 lb US-05')
  })
})

describe('History', () => {
  it('reads pitches, changes, links and notes', () => {
    const p = { source: 'brink', strain: 'US-05', lb: '30', brink: 'YB2' }
    expect(eventText(event('pitched', p))).toBe('Pitched 30 lb US-05 from YB2')
    expect(eventText(event('pitch_removed', { ...p, source: 'none' }))).toBe('Removed the pitch: 30 lb US-05 (Yeast source needed)')
    expect(eventText(event('pitch_corrected', { old: p, new: { ...p, lb: '25' } }))).toBe('Changed the pitch: 30 lb US-05 from YB2 → 25 lb US-05 from YB2')
    expect(eventText(event('source_linked', { source: 'lot', strain: 'WLP001', quantity: '2', unit: 'pouches', lot: 'Y-3' }))).toBe('Linked a source: 2 pouches WLP001 from Y-3')
    expect(eventText(event('notes', { old: null, new: 'Slow lauter' }))).toBe('Notes: Slow lauter')
    expect(eventText(event('notes', { old: 'x', new: null }))).toBe('Cleared the notes')
  })
})
