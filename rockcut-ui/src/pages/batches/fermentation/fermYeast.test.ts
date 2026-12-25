import { describe, expect, it } from 'vitest'
import type { FermYeast, FermYeastPitch, FermYeastStep } from '../../../lib/fermentation'
import { dayOf, harvestText, pitchAmount, pitchRow, stepDoneText, stepRow, yeastAlert, yeastSummary, yeastTag } from './fermYeast'
import { dateText } from './fermStages'

// D69 Stop 4 (spec §8, the mock's Yeast stage): the rows and the summary.

const pitch = (over: Partial<FermYeastPitch>): FermYeastPitch => ({
  id: 1,
  turn: 1,
  source: 'brink',
  source_needed: false,
  product_id: 5,
  strain: 'US-05',
  product: 'Fermentis US-05',
  lb: '36.5',
  quantity: null,
  unit: null,
  brink: 'YB2',
  brink_id: 2,
  lot_id: null,
  lot_number: null,
  cells_billions: null,
  pitched_on: '2026-12-15',
  by: { id: 1, name: 'Ana' },
  device: null,
  note: null,
  lock_version: 1,
  time: '11:58',
  ...over,
})

const step = (over: Partial<FermYeastStep>): FermYeastStep => ({
  id: 10,
  name: 'Plug dump',
  behavior: 'plug_dump',
  batch_id: 57,
  due_on: '2026-12-18',
  day: 3,
  state: 'done',
  done_on: '2026-12-18',
  done_time: '08:40',
  done_by: { id: 2, name: 'Ana' },
  done_device: null,
  added: false,
  detail: null,
  outcome: null,
  note: null,
  harvest: null,
  ...over,
})

const yeast = (over: Partial<FermYeast> = {}): FermYeast => ({ pitches: [], added: [], planned_source: null, steps: [], types: { plug_dump: 8, yeast_harvest: 9 }, ...over })

describe('pitch rows', () => {
  it('the brew-day pitch: Brew, its turn, the brink, who and when', () => {
    const r = pitchRow(pitch({}), '2026-12-15', false)
    expect(r).toMatchObject({ when: 'Brew', name: 'Pitch · US-05', det: 'Turn 1', lot: 'YB2', amt: '36.5 lb', done: true, ok: 'Pitched 12/15 11:58 · Ana' })
  })

  it('an Add to pitch: its day, "Added after brew day" with the note, the device', () => {
    const p = pitch({ id: 2, turn: null, lb: '12', brink: 'YB4', pitched_on: '2026-12-16', time: '16:40', by: { id: 3, name: 'Ben' }, device: 'Brewhouse', note: 'slow start' })
    expect(pitchRow(p, '2026-12-15', true)).toMatchObject({ when: 'Day 1', name: 'Add to pitch · US-05', det: 'Added after brew day · on Brewhouse · "slow start"', lot: 'YB4', amt: '12 lb', ok: 'Pitched 12/16 16:40 · Ben' })
  })

  it('a lot counts in its unit; No record says so; a backdated one has no clock', () => {
    expect(pitchAmount({ source: 'lot', lb: null, quantity: '2', unit: 'pitchables' })).toBe('2 pitchables')
    const none = pitchRow(pitch({ source: 'none', source_needed: true, brink: null, time: null, pitched_on: '2026-12-17' }), '2026-12-15', true)
    expect(none.lot).toBe('Yeast source needed')
    expect(none.ok).toBe('Pitched 12/17 · Ana')
  })

  it('dayOf counts from the first brew day', () => {
    expect(dayOf('2026-12-25', '2026-12-15')).toBe(10)
    expect(dayOf('2026-12-15', null)).toBeNull()
  })
})

describe('plug dumps and harvests', () => {
  it('a done plug dump: "Dumped 12/18 08:40 · Ana", nothing weighed', () => {
    const r = stepRow(step({}), dateText)
    expect(r).toMatchObject({ when: 'Day 3', name: 'Plug dump', lot: '—', amt: '—', done: true, ok: 'Dumped 12/18 08:40 · Ana' })
  })

  it('a harvest to do: due, the brink chosen at harvest', () => {
    const r = stepRow(step({ id: 11, name: 'Yeast harvest', behavior: 'yeast_harvest', state: 'later', due_on: '2026-12-25', day: 10, done_on: null, done_by: null, done_time: null }), dateText)
    expect(r).toMatchObject({ when: 'Day 10', name: 'Yeast harvest', det: 'Gantt step · due Fri 12/25 · brink chosen at harvest', lot: 'Brink chosen at harvest', done: false, ok: null })
    expect(stepRow(step({ behavior: 'yeast_harvest', state: 'due', done_on: null }), dateText).det).toContain('due today')
  })

  it('a harvest done: the result row (the mock: YB3 · 38 lb · US-05 gen 4 · ✓ Harvested 12/25 09:20 · Ana)', () => {
    const s = step({ name: 'Yeast harvest', behavior: 'yeast_harvest', outcome: 'harvested', done_on: '2026-12-25', done_time: '09:20', day: 10, harvest: { brink: 'YB3', lb: '38', strains: ['US-05'], generation: 4, occurred_on: '2026-12-25' } })
    expect(harvestText(s.harvest!)).toBe('YB3 · 38 lb · US-05 gen 4')
    expect(stepRow(s, dateText)).toMatchObject({ det: 'Gantt step · US-05 gen 4', lot: 'YB3', amt: '38 lb', ok: 'Harvested 12/25 09:20 · Ana' })
    expect(stepDoneText({ ...s, outcome: 'dumped', harvest: null })).toBe('Yeast dumped 12/25 09:20 · Ana')
  })
})

describe('the stage', () => {
  const y = yeast({
    pitches: [pitch({})],
    added: [pitch({ id: 2, turn: null, lb: '12', brink: 'YB4' })],
    steps: [
      step({ id: 1, day: 3 }),
      step({ id: 2, day: 5 }),
      step({ id: 3, name: 'Yeast harvest', behavior: 'yeast_harvest', state: 'later', day: 10, done_on: null }),
      step({ id: 4, name: 'Yeast harvest', behavior: 'yeast_harvest', state: 'later', day: 14, done_on: null }),
    ],
  })

  it("the summary: the mock's words", () => {
    expect(yeastSummary(y, '')).toBe('Pitched 36.5 lb YB2 + 12 lb YB4 · 2 plug dumps · harvests due days 10 and 14')
    expect(yeastSummary(yeast(), '')).toBe('Nothing pitched yet')
    expect(yeastSummary(undefined, 'before')).toBe('before')
  })

  it('the tag names the next undone step; the name is red when one is due or overdue', () => {
    expect(yeastTag(y)).toBe('Harvest day 10')
    expect(yeastTag(yeast())).toBeNull()
    expect(yeastAlert(y)).toBe(false)
    expect(yeastAlert(yeast({ steps: [step({ state: 'overdue', done_on: null })] }))).toBe(true)
    expect(yeastAlert(yeast({ steps: [step({ state: 'due', done_on: null })] }))).toBe(true)
  })

  it('a harvest done and a plug dump due', () => {
    const z = yeast({
      steps: [
        step({ state: 'due', done_on: null, day: 4 }),
        step({ id: 9, name: 'Yeast harvest', behavior: 'yeast_harvest', outcome: 'harvested', harvest: { brink: 'YB3', lb: '38', strains: ['US-05'], generation: 4, occurred_on: '2026-12-25' } }),
      ],
    })
    expect(yeastSummary(z, '')).toBe('Nothing pitched yet · plug dump due day 4 · harvested YB3 · 38 lb · US-05 gen 4')
    expect(yeastTag(z)).toBe('Plug dump day 4')
  })
})
