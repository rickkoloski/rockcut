import { describe, expect, it } from 'vitest'
import { brewOffered, brewTarget, inBrewWindow } from './brewDay'

// D66 spec §5.1, "Added at the gate" (Matt, 2026-12-16): the Brew button's
// window (the brew day, and the day before or after) and where it goes.
describe('inBrewWindow', () => {
  it('the brew day and one day either side', () => {
    expect(inBrewWindow('2026-12-16', '2026-12-16')).toBe(true)
    expect(inBrewWindow('2026-12-16', '2026-12-15')).toBe(true)
    expect(inBrewWindow('2026-12-16', '2026-12-17')).toBe(true)
    expect(inBrewWindow('2026-12-16', '2026-12-18')).toBe(false)
    expect(inBrewWindow('2026-12-16', '2026-12-14')).toBe(false)
    // Across a month and a DST change.
    expect(inBrewWindow('2026-03-08', '2026-03-09')).toBe(true)
    expect(inBrewWindow('2026-11-30', '2026-12-01')).toBe(true)
    expect(inBrewWindow(null, '2026-12-16')).toBe(false)
  })
})

describe('brewOffered', () => {
  const day = { done: false, day: '2026-12-16' }
  it('planned or brewing, not done, in the window', () => {
    expect(brewOffered(day, 'planned', '2026-12-16')).toBe(true)
    expect(brewOffered(day, 'brewing', '2026-12-17')).toBe(true)
    expect(brewOffered(day, 'fermenting', '2026-12-16')).toBe(false)
    expect(brewOffered({ ...day, done: true }, 'brewing', '2026-12-16')).toBe(false)
    expect(brewOffered(day, 'planned', '2026-12-18')).toBe(false)
  })
  it('never a pencilled batch or a split part', () => {
    expect(brewOffered(day, 'planned', '2026-12-16', { pencilled: true })).toBe(false)
    expect(brewOffered(day, 'brewing', '2026-12-16', { part: true })).toBe(false)
  })
})

describe('brewTarget', () => {
  it('a turn not started opens with Start; one brewing opens as it is; none left, the batch page', () => {
    expect(brewTarget(7, { number: 1, status: 'not_started' })).toEqual({ to: '/batches/7/turns/1', state: { start: true } })
    expect(brewTarget(7, { number: 2, status: 'in_progress' })).toEqual({ to: '/batches/7/turns/2', state: undefined })
    expect(brewTarget(7, null)).toEqual({ to: '/batches/7' })
  })
})
