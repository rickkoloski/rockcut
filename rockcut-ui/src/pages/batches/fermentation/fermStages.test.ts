import { describe, expect, it } from 'vitest'
import type { FermLine, FermRemovedLine, FermScreen, FermStep } from '../../../lib/fermentation'
import {
  amountsText,
  beforeSplitText,
  buildFermStages,
  checkButtonText,
  dateText,
  defaultFermOpen,
  drawLotsText,
  dueLinesText,
  groupDoneText,
  heldText,
  inDaysText,
  nextBox,
  noExtractText,
  notReadyText,
  perTurnText,
  removedWords,
  removeLabel,
  removeMessage,
  todayBox,
} from './fermStages'

// D69 Stop 2: the Fermentation screen's stages, groups, open rules, red names, summaries and box words.

const step = (o: Partial<FermStep>): FermStep => ({
  id: 1,
  name: 'FDH',
  type: 'FDH',
  full_name: 'Final Dry Hop',
  behavior: 'addition',
  phase: null,
  temperature: null,
  due_on: '2026-12-23',
  done_on: null,
  day: 8,
  in_days: 0,
  state: 'due',
  done_by: null,
  done_device: null,
  batch_id: 57,
  ...o,
})

const line = (o: Partial<FermLine>): FermLine => ({
  key: 'dry_hop:8:hop-1-T90',
  recipe_day: 8,
  day: 8,
  on: '2026-12-23',
  kind: 'dry_hop',
  group: 'dry_hop',
  section: 'hop_dry',
  use: null,
  name: 'Citra T90',
  form: 'T90',
  item: 'hop:1:T90',
  amount: '6',
  unit: 'lb',
  per_turn: [
    { turn: 1, amount: '3' },
    { turn: 2, amount: '3' },
  ],
  step_id: 1,
  attached: true,
  preferred_lot_id: null,
  state: 'due',
  short: null,
  draws: [],
  check: null,
  ...o,
})

const check = (o: Record<string, unknown> = {}) =>
  ({
    id: 9,
    amount: '3',
    unit: 'lb',
    source_needed: '0',
    salt_timing: null,
    checked_at: '2026-12-18T16:14:00Z',
    time: '09:10',
    added_at: '2026-12-18T16:10:00Z',
    added_time: '09:10',
    added_on: '2026-12-18',
    by: { id: 2, name: 'Staff 2' },
    device: 'Brewhouse',
    lock_version: 1,
    lots: [],
    group_key: 'g1',
    ...o,
  }) as FermLine['check']

const screen = (o: Partial<FermScreen> = {}): FermScreen => ({
  batch: { id: 57, number: '#57', label: 'Crusher #57', brand: 'Crusher', recipe: 'Crusher 2.1', status: 'fermenting', packaged: false, brewed_on: '2026-12-15', tank: { id: 3, name: 'FV3', abbreviation: null }, lock_version: 1, part: null, parts: [] },
  available: true,
  read_only: false,
  today: '2026-12-23',
  day: 8,
  add_types: { dry_hop: 4, other: 11 },
  phase: { id: 3, name: 'Diacetyl rest' },
  set_temp: 70,
  next: step({ id: 5, name: 'Set temp - 34°', type: 'Set temp', full_name: null, behavior: 'set_temp', phase: 'Crash', temperature: 34, due_on: '2026-12-26', day: 11, in_days: 3, state: 'later' }),
  steps: [
    step({ id: 2, name: 'PDH', full_name: 'Primary Dry Hop', due_on: '2026-12-18', day: 3, done_on: '2026-12-18', state: 'done' }),
    step({}),
    step({ id: 4, name: 'Rouse', type: 'Rouse', full_name: null, behavior: 'plain', due_on: '2026-12-24', day: 9, in_days: 1, state: 'later' }),
    step({ id: 5, name: 'Set temp - 34°', type: 'Set temp', full_name: null, behavior: 'set_temp', phase: 'Crash', temperature: 34, due_on: '2026-12-26', day: 11, in_days: 3, state: 'later' }),
  ],
  lines: [
    line({ key: 'dry_hop:3:a', day: 3, step_id: 2, name: 'Citra T90', amount: '3', state: 'done', check: check() }),
    line({ key: 'dry_hop:3:b', day: 3, step_id: 2, name: 'El Dorado T90', amount: '2', state: 'done', check: check({ amount: '2' }) }),
    line({}),
    line({ key: 'dry_hop:8:m', name: 'Mosaic T90', amount: '4', per_turn: [{ turn: 1, amount: '2' }, { turn: 2, amount: '2' }] }),
    line({ key: 'dry_hop:8:e', name: 'El Dorado T90', amount: '2' }),
    line({ key: 'other:6:dx', kind: 'other', group: 'fermentables', section: 'sugar', name: 'Dextrose', amount: '40', day: 6, on: '2026-12-21', step_id: null, attached: false, state: 'overdue' }),
    line({ key: 'other:6:amylo', kind: 'other', group: 'process_aid', section: 'process_aid', name: 'Amylo', amount: '2', unit: 'oz', day: 6, on: '2026-12-21', step_id: null, attached: false, state: 'overdue' }),
  ],
  log: [],
  knockouts: [
    { turn: 1, brew_date: '2026-12-15', og: 15.3, og_measured: true, volume: 14.8, volume_measured: true },
    { turn: 2, brew_date: '2026-12-15', og: 15.1, og_measured: true, volume: 14.8, volume_measured: true },
  ],
  pitches: [{ id: 1, turn: 1, source: 'brink', source_needed: false, strain: 'US-05', product: 'US-05', lb: '36.5', quantity: null, unit: null, brink: 'YB2', lot_number: null, pitched_on: '2026-12-15', by: null }],
  ...o,
})

describe('buildFermStages', () => {
  it('orders Log, Readings, Yeast, then the day stages by day', () => {
    expect(buildFermStages(screen()).map((s) => s.name)).toEqual(['Log', 'Readings', 'Yeast', 'Day 3 · PDH', 'Day 6 · Additions', 'Day 8 · FDH', 'Day 9 · Rouse', 'Day 11 · Crash'])
  })

  it('groups a day: dry hops under the step full name, fermentables, and each process aid alone', () => {
    const s = buildFermStages(screen())
    const d8 = s.find((x) => x.id === 'day:8')!
    expect(d8.groups.map((g) => [g.title, g.lines.length, g.step?.id])).toEqual([['Final dry hop', 3, 1]])
    const d6 = s.find((x) => x.id === 'day:6')!
    expect(d6.groups.map((g) => [g.group, g.step])).toEqual([['fermentables', null]])
    expect(d6.aids.map((l) => l.name)).toEqual(['Amylo'])
  })

  it('DEV fix 3 (gap 4): PDH and FDH checked on one day stay two groups, each with its own lines', () => {
    const sc = screen({
      steps: [step({ id: 2, name: 'PDH', full_name: 'Primary Dry Hop', day: 8, done_on: '2026-12-23', state: 'done' }), step({ day: 8, done_on: '2026-12-23', state: 'done' })],
      lines: [
        line({ key: 'dry_hop:3:a', day: 8, step_id: 2, name: 'Citra T90', check: check() }),
        line({ key: 'dry_hop:3:b', day: 8, step_id: 2, name: 'Mosaic T90', check: check() }),
        line({ key: 'dry_hop:8:a', step_id: 1, name: 'Citra T90', check: check() }),
        line({ key: 'dry_hop:8:b', step_id: 1, name: 'Mosaic T90', check: check() }),
        line({ key: 'dry_hop:8:c', step_id: 1, name: 'Cascade T90', check: check() }),
      ],
    })
    const d8 = buildFermStages(sc).find((x) => x.id === 'day:8')!
    expect(d8.groups.map((g) => [g.key, g.title, g.step?.id, g.lines.map((l) => l.key)])).toEqual([
      ['8:dry_hop-2', 'Primary dry hop', 2, ['dry_hop:3:a', 'dry_hop:3:b']],
      ['8:dry_hop-1', 'Final dry hop', 1, ['dry_hop:8:a', 'dry_hop:8:b', 'dry_hop:8:c']],
    ])
  })

  it('chips: Readings and today Now; a stage all done Done; the first later one Up next', () => {
    const s = buildFermStages(screen())
    const chips = Object.fromEntries(s.map((x) => [x.id, x.chip]))
    expect(chips).toMatchObject({ readings: 'now', 'day:3': 'done', 'day:8': 'now', 'day:9': 'next', 'day:11': null })
  })

  it('red names (decision 27): due today or overdue, not done', () => {
    const alerts = Object.fromEntries(buildFermStages(screen()).map((x) => [x.id, x.alert]))
    expect(alerts).toMatchObject({ 'day:3': false, 'day:6': true, 'day:8': true, 'day:9': false })
  })

  it('summaries', () => {
    const s = Object.fromEntries(buildFermStages(screen()).map((x) => [x.id, x.summary]))
    expect(s['day:3']).toBe('Fri 12/18 · dry hop, 2 hops, 5 lb, checked')
    expect(s['day:8']).toBe('Today · dry hop, 3 hops, 12 lb, to go')
    expect(s['day:9']).toBe('Thu 12/24 · no additions · step only')
    expect(s['day:11']).toBe('Sat 12/26 · set 34°F · no additions')
    expect(s.readings).toBe('2 knockouts from the turns')
    expect(s.yeast).toBe('Pitched 36.5 lb from YB2')
    expect(s.log).toBe('Nothing yet')
  })

  it("D69 Stop 8: the Log's newest entry in the viewer's unit (text_sg for SG)", () => {
    const entry = { source: 'batch', id: 1, at: '', turn: null, kind: 'fg_set', payload: {}, text: 'Set FG 3.0 °P · 6.2 % ABV', text_sg: 'Set FG 1.012 SG · 6.2 % ABV', by: { id: 1, name: 'Jake' }, device: null, date: '2026-12-23', time: '09:05' }
    const sc = screen({ log: [entry] as unknown as FermScreen['log'] })
    const log = (unit?: 'plato' | 'sg') => buildFermStages(sc, unit).find((x) => x.id === 'log')!.summary
    expect(log()).toBe('Newest: 09:05, Jake, Set FG 3.0 °P · 6.2 % ABV')
    expect(log('sg')).toBe('Newest: 09:05, Jake, Set FG 1.012 SG · 6.2 % ABV')
  })

  it('open by default: Readings and today', () => {
    expect(defaultFermOpen(buildFermStages(screen()))).toEqual(['readings', 'day:8'])
  })
})

describe('the words', () => {
  it('per turn: "2 turns × 2 lb", or "2 + 2.5 lb"; one turn says nothing', () => {
    expect(perTurnText({ unit: 'lb', per_turn: [{ turn: 1, amount: '2' }, { turn: 2, amount: '2' }] })).toBe('2 turns × 2 lb')
    expect(perTurnText({ unit: 'lb', per_turn: [{ turn: 1, amount: '2' }, { turn: 2, amount: '2.5' }] })).toBe('2 + 2.5 lb')
    expect(perTurnText({ unit: 'lb', per_turn: [{ turn: 1, amount: '2' }] })).toBe('')
  })

  it('amounts by unit', () => {
    expect(amountsText([{ amount: '6', unit: 'lb' }, { amount: '0.5', unit: 'lb' }, { amount: '2', unit: 'gal' }])).toBe('6.5 lb + 2 gal')
  })

  it('the countdown words', () => {
    expect([0, 1, 4, -1, -3].map(inDaysText)).toEqual(['today', 'tomorrow', 'in 4 days', 'yesterday', '3 days ago'])
    expect(dateText('2026-12-26')).toBe('Sat 12/26')
  })

  it('the today box', () => {
    expect(todayBox(screen(), false)).toEqual({ label: 'DAY 8 · DIACETYL REST · 70°F SET', value: 'FDH due today', sub: 'Citra 6 · Mosaic 4 · El Dorado 2 lb' })
    expect(todayBox(screen(), true).sub).toBe('3 hops · 12 lb')
    const quiet = screen({ steps: [], lines: [] })
    expect(todayBox(quiet, false).value).toBe('Nothing due today')
  })

  it('the NEXT box', () => {
    expect(nextBox(screen(), false)).toEqual({ label: 'NEXT', value: 'Crash · Sat 12/26', sub: 'day 11 · set 34°F · in 3 days' })
    expect(nextBox(screen(), true)).toEqual({ label: 'NEXT', value: 'Crash 12/26', sub: 'in 3 days' })
  })

  it('the group Check counts down as lines are unticked', () => {
    const open = [{ amount: '6', unit: 'lb' }, { amount: '4', unit: 'lb' }, { amount: '2', unit: 'lb' }]
    expect(checkButtonText(open, 3)).toBe('Check all 3 · 12 lb')
    expect(checkButtonText([open[0], open[2]], 3)).toBe('Check 2 · 8 lb')
  })

  it('the done line, and the held sentence', () => {
    const lines = [line({ check: check() }), line({ key: 'x', check: check() }), line({ key: 'y', check: check() })]
    expect(groupDoneText(lines)).toBe('✓ All 3 added 12/18 09:10 · Staff 2 on Brewhouse')
    expect(groupDoneText([line({})])).toBeNull()
    expect(dueLinesText([], false)).toBeNull()
    expect(heldText([{ name: 'FDH', message: 'Check off PDH first.' }])).toBe('Checked. FDH stays open: Check off PDH first.')
  })
})

describe('QA fix 4: a split part’s line dated before the split', () => {
  it('names the parent’s step and whether it’s still open; the date alone with no step', () => {
    const b = { split_on: '2026-12-26', parent_label: '#51', parent_step: 'PDH', parent_step_done: false }
    expect(beforeSplitText(b)).toBe("Before the split (12/26) · #51's PDH is still open")
    expect(beforeSplitText({ ...b, parent_step_done: true })).toBe("Before the split (12/26) · #51's PDH is checked off")
    expect(beforeSplitText({ ...b, parent_step: null })).toBe('Before the split (12/26)')
  })
})

describe('DEV fix 3', () => {
  it('gap 12: a lot drawn from two places shows once, with what isn’t ready', () => {
    const l = line({
      unit: 'lb',
      state: 'overdue',
      draws: [
        { lot_id: 5, lot_number: 'QWH-A', location: 'On-site', ready: true, amount: '2' },
        { lot_id: 5, lot_number: 'QWH-A', location: 'Warehouse', ready: false, amount: '3' },
      ],
    })
    expect(drawLotsText(l.draws)).toBe('QWH-A')
    expect(notReadyText(l)).toBe('3 lb in the Warehouse, not ready to use')
    expect(notReadyText(line({ draws: [{ lot_id: 5, lot_number: 'A', location: 'On-site', ready: true, amount: '2' }] }))).toBe('')
    expect(notReadyText({ ...l, check: check() })).toBe('')
    // Not yet due: the Gantt doesn't flag it before its lead days, so the screen doesn't either.
    expect(notReadyText({ ...l, state: 'later' })).toBe('')
    expect(notReadyText({ ...l, state: 'due' })).toBe('3 lb in the Warehouse, not ready to use')
  })

  it('gap 1: an open or checked sugar with no extract says the eOG is unchanged', () => {
    expect(noExtractText(line({ no_extract: { product_id: 7, kind: 'sugar' } }))).toBe('No extract set, so eOG is unchanged')
    expect(noExtractText(line({ no_extract: { product_id: 7, kind: 'fruit' } }))).toBe('No Brix set, so eOG is unchanged')
    expect(noExtractText(line({}))).toBe('')
  })
})

// D73 §6: Remove from this batch, on a part too, and its Undo.
describe('removed lines', () => {
  const removed = (o: Partial<FermRemovedLine> = {}): FermRemovedLine => ({
    key: 'dry_hop:8:hop-2-T90',
    recipe_day: 8,
    day: 8,
    on: '2026-12-23',
    kind: 'dry_hop',
    group: 'dry_hop',
    name: 'Mosaic T90',
    amount: '2.5000',
    unit: 'lb',
    step_id: 1,
    date: '2026-12-22',
    time: '09:10',
    by: { id: 2, name: 'Staff 2' },
    device: null,
    ...o,
  })
  const screenOf = (o: Partial<FermScreen>) => ({ available: true, read_only: false, today: '2026-12-23', day: 8, steps: [step({})], lines: [line({})], ...o }) as unknown as FermScreen
  const days = (o: Partial<FermScreen>) => buildFermStages(screenOf(o)).filter((s) => s.day != null)

  it('the menu and the confirmation say part on a part, batch elsewhere; only the added part where there is one', () => {
    expect(removeLabel(line({}), true)).toBe('Remove from this part')
    expect(removeLabel(line({}), false)).toBe('Remove from this batch')
    expect(removeLabel(line({ added: { id: 1, amount: '1' } }), true)).toBe('Remove the 1 lb added')
    expect(removeMessage(line({}), true)).toBe("It comes off this part only. The other parts and the recipe don't change.")
    expect(removeMessage(line({}), false)).toBe("It comes off this batch's own recipe, so it no longer counts as need. The recipe itself doesn't change.")
    expect(removeMessage(line({ added: { id: 1, amount: '1' } }), true)).toBe("Takes off only the 1 lb added to this part; the recipe's amount stays.")
  })

  it('its words: the line and amount, what happened, who and when', () => {
    expect(removedWords(removed(), true)).toEqual({ line: 'Mosaic T90 · 2.5 lb', what: 'Removed from this part', who: 'Staff 2 · 12/22 09:10' })
    expect(removedWords(removed({ device: 'Brewhouse', amount: null }), false)).toEqual({ line: 'Mosaic T90', what: 'Removed from this batch', who: 'Staff 2 on Brewhouse · 12/22 09:10' })
    expect(removedWords(removed({ by: null }), false).who).toBe('12/22 09:10')
  })

  it('stays in its day stage, out of the counts, the states, and the groups', () => {
    const [s] = days({ removed_lines: [removed()] })
    expect(s.removed.map((l) => l.key)).toEqual(['dry_hop:8:hop-2-T90'])
    expect(s.groups.flatMap((g) => g.lines)).toHaveLength(1)
    expect(s.summary).toBe('Today · dry hop, 1 hop, 6 lb, to go · 1 removed')
    const [done] = days({ day: 9, steps: [step({ state: 'done' })], lines: [line({ state: 'done', check: check() })], removed_lines: [removed()] })
    expect(done.chip).toBe('done')
  })

  it('a day with only removed lines still shows, and is never red or Up next', () => {
    const [s, later] = days({ day: 5, steps: [step({ id: 2, day: 10, due_on: '2026-12-25', state: 'later' })], lines: [], removed_lines: [removed({ step_id: null })] })
    expect(s.name).toBe('Day 8 · Dry hop')
    expect(s.summary).toBe('Wed 12/23 · no additions · 1 removed')
    expect([s.chip, s.alert, s.groups.length]).toEqual([null, false, 0])
    expect(later.chip).toBe('next')
  })
})
