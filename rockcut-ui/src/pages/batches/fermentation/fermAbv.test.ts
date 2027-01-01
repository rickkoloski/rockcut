import { describe, expect, it } from 'vitest'
import type { FermAbv, FermAbvSaved, FermLogEntry, FermScreen } from '../../../lib/fermentation'
import { abvHistory, actualUnder, backText, calculatedLines, eogAtFg, isPackaged, listedFrom, listedLine, noteError, nowListed, nowRecorded, offWarning, packagedText, parseAbv, pct, savedText, shortNote, targetText } from './fermAbv'

// D73 Stop 4 (spec §5.1–5.3; the mock's Abv and AbvDialogs screens): the words.

const jake: FermAbvSaved = { note: null, at: '2027-01-12T17:00:00Z', date: '2027-01-12', time: '10:00', by: { id: 1, name: 'Jake Brewer' }, device: null }
const abv = (o: { actual?: Partial<FermAbv['actual']>; listed?: Partial<FermAbv['listed']>; target?: number | null; tolerance?: number } = {}): FermAbv => ({
  lock_version: 3,
  target: o.target === undefined ? 5 : o.target,
  tolerance: o.tolerance ?? 0.3,
  actual: { value: 5.5, source: 'calculated', calculated: 5.5, recorded: null, history: [], ...o.actual },
  listed: { value: 5.2, source: 'suggested', suggested: 5.2, flag: null, text: null, accepted: false, accepted_text: null, saved: null, history: [], ...o.listed },
  can: { record: true, list: true },
})
const none = { value: null, source: null, calculated: null }
const screen = (a: FermAbv, o: object = {}) => ({ abv: a, eog: 12.9, fg: { plato: '2.6', set_at: '2027-01-10T18:00:00Z' }, batch: { status: 'conditioning', parts: [] }, steps: [], ...o }) as unknown as FermScreen

describe('the box', () => {
  it('the target, or nothing', () => {
    expect(targetText(abv())).toBe('Target 5.0%')
    expect(targetText(abv({ target: null }))).toBeNull()
    expect(pct(5.25)).toBe('5.3%')
  })

  it('under the actual: the eOG and FG, the calculated one a recorded one replaces, or nothing', () => {
    expect(actualUnder(screen(abv()), 'plato')).toBe('eOG 12.9 °P, FG 2.6 °P')
    expect(actualUnder(screen(abv()), 'sg')).toMatch(/^eOG 1\.05\d SG, FG 1\.010 SG$/)
    const recorded = { value: 4.2, source: 'recorded' as const, recorded: jake }
    expect(actualUnder(screen(abv({ actual: { ...recorded, calculated: 7.4 } })), 'plato')).toBe('Calculated: 7.4%')
    expect(actualUnder(screen(abv({ actual: { ...recorded, calculated: null } })), 'plato')).toBe('Nothing calculated')
    // Typed before D69: no FG behind it. Not known yet: nothing.
    expect(actualUnder(screen(abv(), { fg: null }), 'plato')).toBeNull()
    expect(actualUnder(screen(abv({ actual: none })), 'plato')).toBeNull()
  })

  it('the eOG is the one in force when the FG was set', () => {
    const timeline = [
      { at: '2027-01-01T18:00:00Z', eog: 12.4 },
      { at: '2027-01-11T18:00:00Z', eog: 12.9 },
    ]
    expect(eogAtFg(screen(abv(), { og_ledger: { timeline } }))).toBe(12.4)
    expect(eogAtFg(screen(abv(), { og_ledger: { timeline: [timeline[1]] } }))).toBeNull()
    expect(actualUnder(screen(abv(), { og_ledger: { timeline: [timeline[1]] } }), 'plato')).toBe('FG 2.6 °P')
  })

  it('the note with who and when', () => {
    expect(savedText({ ...jake, note: 'Blended with water and another beer.' })).toBe('“Blended with water and another beer.” Jake Brewer, 1/12')
    expect(savedText(jake)).toBe('Jake Brewer, 1/12')
  })

  it('a long note is shortened, an emoji never cut in half (Stop 7b gap 5)', () => {
    expect(shortNote('a'.repeat(120))).toBeNull()
    expect(shortNote('a'.repeat(121))).toBe(`${'a'.repeat(120)}…`)
    expect(shortNote(`${'a'.repeat(119)}🍺🍺`)).toBe(`${'a'.repeat(119)}🍺…`)
  })

  it('where the listed number came from', () => {
    expect(listedFrom(abv({ actual: { value: 5.2 }, listed: { value: 5 } }))).toBe('The brand target')
    expect(listedFrom(abv())).toBe('Suggested: 0.3 below the actual')
    expect(listedFrom(abv({ actual: { value: 4.4 }, listed: { value: 4.7 } }))).toBe('Suggested: 0.3 above the actual')
    expect(listedFrom(abv({ target: null, listed: { value: 5.5 } }))).toBe('Suggested: the same as the actual')
    expect(listedFrom(abv({ listed: { value: 5, source: 'packaged', saved: jake } }))).toBe('Saved at packaging')
    expect(listedFrom(abv({ listed: { value: 5, source: 'brewer', saved: jake } }))).toBe('Overridden by Jake Brewer, 1/12')
    expect(listedFrom(abv({ listed: { value: null, source: null } }))).toBeNull()
  })

  it('packaged', () => {
    const steps = [
      { behavior: 'package', done_on: '2027-01-11' },
      { behavior: 'package', done_on: '2027-01-12' },
      { behavior: 'gravity', done_on: '2027-01-13' },
    ]
    const done = { batch: { status: 'completed', parts: [] }, steps }
    expect(packagedText(screen(abv({ listed: { value: 5 } }), done))).toBe('Packaged 1/12. Listed stays 5.0% unless a brewer changes it.')
    expect(packagedText(screen(abv({ listed: { value: null } }), done))).toBe('Packaged 1/12.')
    expect(packagedText(screen(abv({ listed: { value: 5 } }), { ...done, steps: [] }))).toBe('Packaged. Listed stays 5.0% unless a brewer changes it.')
    expect(packagedText(screen(abv(), { ...done, batch: { status: 'conditioning', parts: [] } }))).toBeNull()
    // A split's parent is completed once its Split step is checked off; nothing was packaged.
    const parent = { status: 'completed', parts: [{ id: 2, label: '#9.1', status: 'conditioning' }] }
    expect(packagedText(screen(abv({ listed: { value: null } }), { batch: parent, steps: [] }))).toBeNull()
    expect(isPackaged({ ...parent, parts: [] })).toBe(true)
  })

  it('History: both, newest first', () => {
    const e = (id: number, at: string) => ({ id, at }) as FermLogEntry
    const a = abv({ actual: { history: [e(4, '2027-01-12T10:00:00Z'), e(1, '2027-01-10T10:00:00Z')] }, listed: { history: [e(5, '2027-01-12T10:00:00Z'), e(2, '2027-01-11T10:00:00Z')] } })
    expect(abvHistory(a).map((x) => x.id)).toEqual([5, 4, 2, 1])
  })
})

describe('the dialogs', () => {
  it("a field: the API's limits and words, before sending", () => {
    for (const [text, value] of [['4.2', 4.2], [' 5 ', 5], ['.5', 0.5], ['5.', 5], ['4.20', 4.2], ['0', 0], ['100', 100]] as const) expect(parseAbv(text, 'listed ABV'), text).toEqual({ value })
    expect(parseAbv(' ', 'actual ABV')).toEqual({ error: 'Enter the actual ABV.' })
    for (const bad of ['5,2', 'five', '1e1', '5%', '.', '4.2.1']) expect(parseAbv(bad, 'listed ABV'), bad).toEqual({ error: 'Enter the listed ABV as a number.' })
    for (const bad of ['-0.1', '100.1', '101']) expect(parseAbv(bad, 'listed ABV'), bad).toEqual({ error: 'The listed ABV must be between 0 and 100 %.' })
    for (const bad of ['4.25', '4.05', '4.201']) expect(parseAbv(bad, 'actual ABV'), bad).toEqual({ error: 'Enter the actual ABV with one decimal at most, like 4.2.' })
    expect(noteError('x'.repeat(2000))).toBeNull()
    expect(noteError(`${'x'.repeat(2001)}`)).toBe('Keep the note to 2,000 characters.')
  })

  it('the warning: under, at, and over the tolerance, on whole tenths', () => {
    // 5.5 − 5.2 is 0.2999… in floats, and 5.8 − 5.5 is 0.2999… too.
    for (const within of [5.2, 5.3, 5.5, 5.8]) expect(offWarning(within, abv()), String(within)).toBeNull()
    expect(offWarning(5.1, abv())).toBe('5.1% is 0.4 from the actual, more than the 0.3 allowed. You can still save it.')
    expect(offWarning(5, abv())).toBe('5.0% is 0.5 from the actual, more than the 0.3 allowed. You can still save it.')
    expect(offWarning(5.9, abv())).toContain('0.4 from the actual')
    expect(offWarning(5.4, abv({ tolerance: 0 }))).toBe('5.4% is 0.1 from the actual, more than the 0.0 allowed. You can still save it.')
    expect(offWarning(9, abv({ actual: none }))).toBeNull()
  })

  it('the lines on top', () => {
    expect(calculatedLines(abv({ actual: { calculated: 7.4 } }), true)).toEqual(['Calculated from eOG and FG: 7.4%.', 'Your number replaces it everywhere.'])
    expect(calculatedLines(abv({ actual: { calculated: 7.4 } }), false)[0]).toBe('Calculated: 7.4%.')
    expect(calculatedLines(abv({ actual: none }), false)[0]).toBe('Nothing is calculated yet.')
    expect(listedLine(abv())).toBe('Actual 5.5%. Brand target 5.0%. Suggested 5.2%.')
    expect(listedLine(abv({ target: null, listed: { suggested: 5.5 } }))).toBe('Actual 5.5%. Suggested 5.5%.')
    expect(listedLine(abv({ actual: none, listed: { suggested: null } }))).toBe("The actual ABV isn't known yet. You can still save a number. Brand target 5.0%.")
  })

  it('Use the suggested: only when it would change something', () => {
    const brewer = { value: 5, source: 'brewer' as const, saved: jake }
    expect(backText(abv(), false)).toBeNull()
    expect(backText(abv({ listed: brewer }), false)).toBe('Use the suggested 5.2%')
    expect(backText(abv({ listed: { ...brewer, suggested: null } }), false)).toBe('Clear the listed ABV')
    expect(backText(abv({ listed: brewer }), true)).toBe('Use the suggested 5.2%')
    expect(backText(abv({ listed: { value: 5, source: 'packaged' } }), true)).toBe('Use the suggested 5.2%')
    expect(backText(abv({ listed: { value: 5.2, source: 'packaged' } }), true)).toBeNull()
    expect(backText(abv({ listed: { value: null, source: null } }), true)).toBe('Use the suggested 5.2%')
    expect(backText(abv({ listed: { ...brewer, suggested: null } }), true)).toBeNull()
  })

  it('beside the field after a 409: what is saved now, when it changed', () => {
    const opened = abv()
    expect([nowRecorded(opened, opened), nowListed(opened, opened)]).toEqual([null, null])
    expect(nowRecorded(opened, abv({ actual: { value: 4.4, source: 'recorded', recorded: jake } }))).toBe('Now: 4.4%, Jake Brewer, 1/12')
    expect(nowRecorded(abv({ actual: { value: 4.4, source: 'recorded', recorded: jake } }), opened)).toBe('Now: not recorded')
    expect(nowListed(opened, abv({ listed: { value: 5.3, source: 'brewer', saved: jake } }))).toBe('Now: 5.3%. Overridden by Jake Brewer, 1/12')
    expect(nowListed(opened, abv({ listed: { value: null, source: null } }))).toBe('Now: not set')
  })
})
