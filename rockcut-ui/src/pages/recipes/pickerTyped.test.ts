import { describe, expect, it } from 'vitest'
import { nextTyped } from './pickerTyped'

// D74 (Stop 6e): a line's name box keeps what was typed when its value changes under it.
const base = { value: '[SEED] Sample 2-Row', typed: 'Cry', empty: false, focused: true, picked: false }

describe('nextTyped', () => {
  it('keeps the typed text on a reset while focused (the catalog arrived, or another save)', () => {
    expect(nextTyped({ ...base, reason: 'reset' })).toBe('Cry')
  })
  it('a pick resets it to the name', () => {
    expect(nextTyped({ ...base, reason: 'reset', picked: true })).toBeNull()
  })
  it('not focused: the name comes back', () => {
    expect(nextTyped({ ...base, reason: 'reset', focused: false })).toBeNull()
  })
  it('nothing typed: the name comes back', () => {
    expect(nextTyped({ ...base, reason: 'reset', typed: null })).toBeNull()
  })
  it('typing and other reasons take the new text', () => {
    expect(nextTyped({ ...base, reason: 'input', value: 'Crys' })).toBe('Crys')
    expect(nextTyped({ ...base, reason: 'blur', value: 'x' })).toBe('x')
  })
  it('the Add box (empty) takes the value as before', () => {
    expect(nextTyped({ ...base, reason: 'reset', empty: true, value: '' })).toBe('')
  })
})
