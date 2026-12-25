import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FIT_CLIP, HOP_FONT_MIN, fitAt, type FitCell } from './brewLogFit'
import { countUnit, pitchText, type TurnPitch } from './brewDay'

// D72 Stop 7b (the DEV QA's gaps 6, 8 and 9) in the UI's pure parts. Made-up values only.

describe('gap 9: one pitchable', () => {
  it('a count word is singular for exactly 1', () => {
    expect(countUnit(1, 'pitchables')).toBe('pitchable')
    expect(countUnit('1', 'bricks')).toBe('brick')
    expect(countUnit(2, 'pitchables')).toBe('pitchables')
    expect(countUnit(1, 'lb')).toBe('lb')
  })

  it('the pitch row: "1 pitchable WLP001 from Y-1", "2 pitchables …"', () => {
    const p = { source: 'lot', lb: null, quantity: '1', unit: 'pitchables', strain: 'WLP001', lot_number: 'Y-1' } as unknown as TurnPitch
    expect(pitchText(p)).toBe('1 pitchable WLP001 from Y-1')
    expect(pitchText({ ...p, quantity: '2' })).toBe('2 pitchables WLP001 from Y-1')
  })
})

describe('gap 6: a long hop name is shortened, never its form', () => {
  // A Hop cell of 91 px: "Hallertau Mittelfrüh Special Reserve T90" needs 0.55 em a character.
  const hopCell = (chars: number, width: number) => {
    const c = {
      start: 12,
      size: null as number | null,
      clipped: false,
      min: HOP_FONT_MIN,
      setFontSize(px: number | null) {
        c.size = px
      },
      overflows: () => !c.clipped && chars * 0.55 * (c.size ?? 12) > width,
      clip: () => {
        c.clipped = true
      },
    }
    return c
  }
  const sheet = (cells: FitCell[]) => ({ setRowHeight: () => {}, overflows: () => false, cells: () => cells })

  it('fits by shrinking first: no shortening when 7 px or more is enough', () => {
    const c = hopCell(20, 91)
    fitAt(sheet([c]), 24)
    expect(c.size).toBeGreaterThanOrEqual(HOP_FONT_MIN)
    expect(c.clipped).toBe(false)
  })

  it('stops at 7 px (not the 6 px floor), then shortens the name', () => {
    const c = hopCell(40, 91)
    fitAt(sheet([c]), 24)
    expect(c.size).toBe(HOP_FONT_MIN)
    expect(c.clipped).toBe(true)
  })

  it('a cell with no clip still goes to 6 px as before', () => {
    const c = { start: 12, size: null as number | null, setFontSize: (px: number | null) => (c.size = px), overflows: () => true }
    fitAt(sheet([c]), 24)
    expect(c.size).toBe(6)
    expect(FIT_CLIP).toBe('fit-clip')
  })
})

describe('gap 8: the held staff code survives a reload in the same tab, for 30 minutes', () => {
  const store = new Map<string, string>()
  const sessionStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  }
  const localStorage = { getItem: () => null, setItem: vi.fn(), removeItem: vi.fn() }

  beforeEach(() => {
    store.clear()
    vi.resetModules()
    vi.stubGlobal('window', { sessionStorage, localStorage })
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  const load = async () => (await import('../hooks/useTurnHold')).default

  it('a hold is kept in sessionStorage and read back by a fresh load (a reload)', async () => {
    const first = await load()
    first.getState().hold('7:12:1', '1234', 'Ana')
    expect(JSON.parse(store.get('rockcut:turn-holds')!)['7:12:1'].name).toBe('Ana')
    expect(localStorage.setItem).not.toHaveBeenCalled()

    vi.resetModules()
    const again = await load()
    expect(again.getState().get('7:12:1')?.code).toBe('1234')
    // Another account's key (another device paired in this tab) has no hold.
    expect(again.getState().get('8:12:1')).toBeNull()
  })

  it('30 minutes without a change: gone after a reload too; Finish or Hand over forgets it', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-24T10:00:00Z'))
    const first = await load()
    first.getState().hold('7:12:1', '1234', 'Ana')
    first.getState().hold('7:12:2', '5678', 'Ben')
    first.getState().forget('7:12:2')
    expect(Object.keys(JSON.parse(store.get('rockcut:turn-holds')!))).toEqual(['7:12:1'])

    vi.setSystemTime(new Date('2026-12-24T10:31:00Z'))
    vi.resetModules()
    const again = await load()
    expect(again.getState().holds).toEqual({})
    expect(again.getState().get('7:12:1')).toBeNull()
  })

  it('unpairing clears every hold in the tab', async () => {
    vi.stubGlobal('sessionStorage', sessionStorage)
    vi.stubGlobal('localStorage', localStorage)
    const hold = await load()
    hold.getState().hold('7:12:1', '1234', 'Ana')
    expect(store.has('rockcut:turn-holds')).toBe(true)
    const { markUnpaired } = await import('./device')
    markUnpaired()
    expect(store.has('rockcut:turn-holds')).toBe(false)
  })
})
