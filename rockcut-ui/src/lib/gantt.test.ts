import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  assignTracks,
  badgeText,
  buildParts,
  clampRange,
  dayLabel,
  dayWidth,
  daysBetween,
  defaultRange,
  dotState,
  dragHint,
  expandMode,
  flagChip,
  followingIds,
  moveRefusal,
  preBrewKind,
  beforeBrewKind,
  finishedAfterRefusal,
  shiftRefusal,
  finishedPreBrewRefusal,
  labelBatch,
  labelChoices,
  layoutRows,
  monthLabels,
  partDots,
  rowDotSlots,
  partFlags,
  partLabel,
  phaseAt,
  rangeForZoom,
  scheduleParts,
  splitLocked,
  treeRefusal,
  readPrefs,
  GANTT_BOARD,
  cleanGanttSettings,
  clearLocalGanttView,
  ganttCarryOver,
  ganttView,
  missingLocalGanttView,
  readLocalGanttView,
  segments,
  shiftRange,
  showInitials,
  STEP_ROW_H,
  STEP_ROW_H_FINE,
  TRACK_H,
  writePref,
  type Part,
} from './gantt'
import { dayWord, templateDayLabel, type Flag, type SchedBatch, type SchedStep, type Tank } from './production'
import { dayN, shiftMessage, stepStatus } from '../pages/production/Gantt/scheduleText'

const step = (s: Partial<SchedStep>): SchedStep => ({
  id: 0,
  batch_id: 1,
  tank_id: null,
  step_type_id: 1,
  marker: false,
  name: 'x',
  type_name: 'x',
  full_name: null,
  behavior: 'plain',
  first_brew: false,
  pre_brew: false,
  phase_id: null,
  vessel_index: 0,
  detail: null,
  temperature: null,
  split_method: null,
  cip_method: null,
  package_partial: false,
  notes: null,
  on_task_list: true,
  position: 1,
  due_on: '2026-10-21',
  done_on: null,
  done_by: null,
  assignee_id: null,
  assignee: null,
  added: false,
  ramp_group: null,
  has_result: false,
  result: null,
  retest_days: 2,
  retest_of_id: null,
  ...s,
})

const batch = (b: Partial<SchedBatch>): SchedBatch => ({
  id: 1,
  brand_id: 1,
  brand_name: 'Fest',
  batch_number: '38',
  p_number: null,
  pencilled: false,
  label: 'Fest #38',
  status: 'fermenting',
  volume_bbl: 20,
  template_id: 1,
  template_name: 'Lager',
  brew_two_days: false,
  split_parent_id: null,
  part_number: null,
  split_step_id: null,
  split_stays: false,
  vessels: [{ vessel_index: 0, tank_id: 7 }],
  steps: [],
  links: [],
  // D67 Stop 2: a batch carries its recipe (none here).
  recipe_version_id: null,
  recipe_id: null,
  recipe_name: null,
  recipe_version_label: null,
  recipe_label: null,
  target_yield_bbl: null,
  turns: null,
  day_one_turns: null,
  turns_by_day: null,
  recipe_from_parent: false,
  share: null,
  recipe_editable: false,
  ...b,
})

const tank = (id: number, name: string): Tank => ({
  id,
  name,
  abbreviation: null,
  kind: 'unitank',
  capacity_bbl: 20,
  location: 'brewhouse',
  position: id,
  notes: null,
  retired_at: null,
  outages: [],
})

// Fest: brewed Oct 1 in FV7 (Brew day phase 10), Fermentation (11) from a
// marker Oct 3, Transfer into Serving 2 on Oct 20 with FV7's CIP that day,
// Carb (12) Oct 22, Package and CIP Oct 25 in Serving 2.
const fest = batch({
  vessels: [
    { vessel_index: 0, tank_id: 7 },
    { vessel_index: 1, tank_id: 9 },
  ],
  steps: [
    step({ id: 1, behavior: 'brew', name: 'Brew day', due_on: '2026-10-01', done_on: '2026-10-01', phase_id: 10, first_brew: true }),
    step({ id: 2, marker: true, step_type_id: null, behavior: null, name: 'Fermentation', due_on: '2026-10-03', phase_id: 11, on_task_list: false }),
    step({ id: 3, behavior: 'transfer', name: 'Transfer', due_on: '2026-10-20', vessel_index: 1 }),
    step({ id: 4, behavior: 'cip', name: 'CIP & Sanitize', due_on: '2026-10-20', vessel_index: 0, position: 2 }),
    step({ id: 5, name: 'Carb', due_on: '2026-10-22', vessel_index: 1, phase_id: 12 }),
    step({ id: 6, behavior: 'package', name: 'Package', due_on: '2026-10-25', vessel_index: 1 }),
    step({ id: 7, behavior: 'cip', name: 'CIP & Sanitize', due_on: '2026-10-25', vessel_index: 1, position: 2 }),
  ],
})

describe('days', () => {
  it('counts, labels and finds the months', () => {
    expect(daysBetween('2026-10-21', '2026-11-02')).toBe(12)
    expect(daysBetween('2026-11-02', '2026-10-21')).toBe(-12)
    expect(daysBetween('2026-03-07', '2026-03-09')).toBe(2) // across the DST change
    expect(dayLabel('2026-10-27')).toBe('Tue Oct 27')
    expect(monthLabels('2026-10-28', 40)).toEqual([
      { index: 0, label: 'Oct 2026' },
      { index: 4, label: 'Nov' },
      { index: 34, label: 'Dec' },
    ])
    expect(monthLabels('2026-12-30', 3).map((m) => m.label)).toEqual(['Dec 2026', 'Jan 2027'])
  })
})

describe('range and zoom', () => {
  it('keeps 7–730 days, moves by 4 weeks, goes back to today', () => {
    expect(clampRange({ from: '2026-10-21', to: '2026-10-22' })).toEqual({ from: '2026-10-21', to: '2026-10-27' })
    expect(clampRange({ from: '2026-01-01', to: '2029-01-01' })).toEqual({ from: '2026-01-01', to: '2027-12-31' })
    expect(shiftRange({ from: '2026-10-14', to: '2027-01-06' }, -28)).toEqual({ from: '2026-09-16', to: '2026-12-09' })
  })

  it('Today: a week back plus the zoom’s weeks; a new zoom keeps the start (P118)', () => {
    expect(defaultRange('2026-10-21', 6)).toEqual({ from: '2026-10-14', to: '2026-12-02' })
    expect(defaultRange('2026-10-21', 2)).toEqual({ from: '2026-10-14', to: '2026-11-04' })
    expect(defaultRange('2026-10-21', 12)).toEqual({ from: '2026-10-14', to: '2027-01-13' })
    // The same as Today after switching: start kept, a week plus the zoom.
    expect(rangeForZoom(defaultRange('2026-10-21', 6), 2)).toEqual(defaultRange('2026-10-21', 2))
    expect(rangeForZoom({ from: '2026-09-01', to: '2026-09-10' }, 12)).toEqual({ from: '2026-09-01', to: '2026-12-01' })
  })

  it('the expand switch follows the open rows (P119)', () => {
    const keys = ['7', '9', 'unassigned']
    expect(expandMode(keys, new Set())).toBe('collapse')
    expect(expandMode(keys, new Set(['7']))).toBe('mine')
    expect(expandMode(keys, new Set(['7', '9', 'unassigned']))).toBe('expand')
    // A retired tank's key left in the set doesn't count.
    expect(expandMode(keys, new Set(['42']))).toBe('collapse')
    expect(expandMode([], new Set())).toBe('collapse')
  })

  it('fits the zoom’s weeks into the width; initials need 14 px', () => {
    expect(dayWidth(840, 6)).toBe(20)
    expect(dayWidth(840, 12)).toBe(10)
    expect(dayWidth(300, 12)).toBe(10)
    expect(showInitials(13)).toBe(false)
    expect(showInitials(14)).toBe(true)
  })
})

describe('parts', () => {
  it('a transfer makes two parts; each runs from its fill to its CIP', () => {
    const [first, second] = buildParts(fest)
    expect(first).toMatchObject({ key: '1.0', tankId: 7, start: '2026-10-01', end: '2026-10-20', planned: false })
    expect(first.exit?.id).toBe(3)
    expect(first.cip?.id).toBe(4)
    expect(second).toMatchObject({ key: '1.1', tankId: 9, start: '2026-10-20', end: '2026-10-25' })
    expect(second.fill?.id).toBe(3)
    expect(second.exit?.id).toBe(6)
    expect(partLabel(first)).toBe('Fest #38 · 20 bbl')
    expect(partLabel(second)).toBe('Fest #38 · 20 bbl · after transfer')
  })

  it('a partial Package isn’t the exit', () => {
    const b = batch({
      steps: [
        step({ id: 1, behavior: 'brew', due_on: '2026-10-01' }),
        step({ id: 2, behavior: 'package', package_partial: true, due_on: '2026-10-10' }),
        step({ id: 3, behavior: 'package', due_on: '2026-10-20' }),
      ],
    })
    expect(buildParts(b)[0].exit?.id).toBe(3)
  })

  it('colors each day by the phase in force, CIP days hatched, clipped to the view', () => {
    const [first, second] = buildParts(fest)
    const at = phaseAt(fest)
    expect(at('2026-10-02')).toBe(10)
    expect(at('2026-10-03')).toBe(11)
    expect(at('2026-10-23')).toBe(12)
    // View from Oct 15 for 10 days.
    expect(segments(first, '2026-10-15', 10, at)).toEqual([
      { from: 0, to: 4, fill: 11 },
      { from: 5, to: 5, fill: 'cip' },
    ])
    expect(segments(second, '2026-10-15', 10, at)).toEqual([
      { from: 5, to: 6, fill: 11 },
      { from: 7, to: 9, fill: 12 },
    ])
  })

  it('dots: task-list steps and CIPs, side by side on one day; states', () => {
    const [first] = buildParts(fest)
    expect(partDots(first).map((d) => [d.step.id, d.slot, d.of])).toEqual([
      [1, 0, 1],
      [3, 0, 2],
      [4, 1, 2],
    ])
    expect(dotState(step({ done_on: '2026-10-20' }), '2026-10-21')).toBe('done')
    expect(dotState(step({ due_on: '2026-10-20' }), '2026-10-21')).toBe('late')
    expect(dotState(step({ due_on: '2026-10-21' }), '2026-10-21')).toBe('today')
    expect(dotState(step({ due_on: '2026-10-22' }), '2026-10-21')).toBe('planned')
  })

  it('row dots (D52, task 4949): same-day dots on one track spread across parts; other tracks don’t count', () => {
    const [a] = buildParts(batch({ id: 2, steps: [step({ id: 21, batch_id: 2, behavior: 'brew', due_on: '2026-10-05' })] }))
    const [b] = buildParts(batch({ id: 3, steps: [step({ id: 31, batch_id: 3, behavior: 'brew', due_on: '2026-10-05' })] }))
    expect(rowDotSlots([a, b], () => 0)).toEqual(
      new Map([
        [21, { slot: 0, of: 2 }],
        [31, { slot: 1, of: 2 }],
      ]),
    )
    expect(rowDotSlots([a, b], (p) => (p === a ? 0 : 1))).toEqual(
      new Map([
        [21, { slot: 0, of: 1 }],
        [31, { slot: 0, of: 1 }],
      ]),
    )
  })
})

describe('a done exit (D47 QA M3)', () => {
  // Fest's Package done early, Oct 21: Carb (Oct 22) is left after it, the CIP (Oct 25) still to come.
  const early = batch({
    ...fest,
    status: 'completed',
    steps: fest.steps.map((s) => (s.id === 3 ? { ...s, done_on: s.due_on } : s.id === 6 ? { ...s, due_on: '2026-10-21', done_on: '2026-10-21' } : s)),
  })

  it('the bar ends at the exit; later unfinished steps are stranded, red; the leftover CIP holds no lane (N4)', () => {
    const second = buildParts(early)[1]
    expect(second.end).toBe('2026-10-21')
    expect([...second.stranded]).toEqual([5])
    expect(second.reach).toBe('2026-10-22')
    const carb = second.steps.find((s) => s.id === 5)!
    expect(dotState(carb, '2026-10-21', second)).toBe('stranded')
    expect(dotState(carb, '2026-10-21')).toBe('planned')
    expect(segments(second, '2026-10-20', 6, phaseAt(early))).toEqual([{ from: 0, to: 1, fill: 11 }])
    // The CIP (Oct 25) is still a dot on its day.
    expect(partDots(second).map((d) => d.step.id)).toContain(7)
    // Without the stranded Carb, the next batch from Oct 23 shares the lane despite the leftover CIP on Oct 25.
    const plain = buildParts(batch({ ...early, steps: early.steps.filter((s) => s.id !== 5) }))[1]
    expect(plain.reach).toBe('2026-10-21')
    const next = buildParts(batch({ id: 2, vessels: [{ vessel_index: 0, tank_id: 9 }], steps: [step({ id: 20, batch_id: 2, behavior: 'brew', due_on: '2026-10-23' })] }))[0]
    expect(layoutRows([tank(9, 'Serving 2')], [plain, next], [], new Set())[0].tracks).toBe(1)
  })

  it('with its CIP done the bar still ends at the exit; stranded steps reach past it', () => {
    const cleaned = batch({ ...early, steps: early.steps.map((s) => (s.id === 7 ? { ...s, due_on: '2026-10-21', done_on: '2026-10-21' } : s)) })
    const second = buildParts(cleaned)[1]
    expect(second.end).toBe('2026-10-21')
    expect(second.reach).toBe('2026-10-22')
    // The track is held to the stranded dot: nothing else draws over it.
    const other = buildParts(batch({ id: 2, vessels: [{ vessel_index: 0, tank_id: 9 }], steps: [step({ id: 20, batch_id: 2, behavior: 'brew', due_on: '2026-10-22' })] }))[0]
    expect(layoutRows([tank(9, 'Serving 2')], [second, other], [], new Set())[0].tracks).toBe(2)
  })

  it('not done: as before', () => {
    expect(buildParts(fest)[1]).toMatchObject({ end: '2026-10-25', reach: '2026-10-25' })
    expect(buildParts(fest)[1].stranded.size).toBe(0)
  })
})

describe('drag hint (lead decisions 4, addition)', () => {
  const fv7 = tank(7, 'FV7')
  const s2 = tank(9, 'Serving 2')
  const fv6 = { ...tank(6, 'FV6'), outages: [{ id: 1, tank_id: 6, starts_on: '2026-10-10', ends_on: '2026-10-12', reason: null, state: 'coming', label: '' }] } as Tank
  const linked = batch({ ...fest, links: [{ id: 1, from_step_id: 3, to_step_id: 5, default_answer: 'move_all' }, { id: 2, from_step_id: 5, to_step_id: 6, default_answer: 'move_only' }] })
  const [first, second] = buildParts(linked)
  const other = buildParts(batch({ id: 2, label: 'Enos P1', vessels: [{ vessel_index: 0, tank_id: 6 }], steps: [step({ id: 30, batch_id: 2, behavior: 'brew', due_on: '2026-09-25' }), step({ id: 31, batch_id: 2, due_on: '2026-10-05' })] }))[0]
  const base = { over: true, tanks: [fv6, fv7, s2], parts: [first, second, other] }

  it('outside the chart: release over it', () => {
    expect(dragHint({ ...base, over: false, kind: 'bar', days: 3, part: first })).toEqual({ text: 'Release over the chart to move', warn: true })
  })

  it('sideways: the new first day and the days; nothing yet at 0', () => {
    // Brewed: brew day stays (D56 decision 28), so the hint says so instead of a new first day.
    expect(dragHint({ ...base, kind: 'bar', days: 2, part: first })).toEqual({ text: '+2 days · brew day stays on Thu Oct 1', warn: false })
    expect(dragHint({ ...base, kind: 'bar', days: 0, part: first })).toBeNull()
    expect(dragHint({ ...base, kind: 'cip', days: -1, step: step({ id: 40, behavior: 'cip', tank_id: 7, due_on: '2026-10-21' }) })).toEqual({ text: 'Tue Oct 20 · −1 day', warn: false })
  })

  it('another row: its name; red when it is out of service or another batch is in it then', () => {
    expect(dragHint({ ...base, kind: 'bar', days: 0, part: second, toRow: null })).toEqual({ text: '→ Unassigned', warn: false })
    expect(dragHint({ ...base, kind: 'bar', days: 0, part: first, toRow: fv6 })).toEqual({
      text: '→ FV6 · FV6 is out of service Oct 10–12 · overlaps Enos P1 in FV6',
      warn: true,
    })
  })

  it('another row: red when it is the tank the beer comes from or goes into next (D48 DEV QA N1)', () => {
    expect(dragHint({ ...base, kind: 'bar', days: 0, part: second, toRow: fv7 })).toMatchObject({ text: '→ FV7 · the beer is already in FV7', warn: true })
    const transfer = linked.steps.find((s) => s.behavior === 'transfer')!
    expect(dragHint({ ...base, kind: 'bar', days: 0, part: first, toRow: s2 })).toMatchObject({ text: `→ Serving 2 · the beer goes into Serving 2 next, on ${dayLabel(transfer.due_on)}`, warn: true })
  })

  it('a completed part holds its tank only to its exit: no overlap for a batch before its leftover CIP (N4)', () => {
    // Fest's Package done Oct 21 in Serving 2, its CIP still planned Oct 25; Enos dragged to Oct 23.
    const done = buildParts(batch({ ...fest, status: 'completed', steps: fest.steps.filter((s) => s.id !== 5).map((s) => (s.id === 3 ? { ...s, done_on: s.due_on } : s.id === 6 ? { ...s, due_on: '2026-10-21', done_on: '2026-10-21' } : s)) }))
    const enos = buildParts(batch({ id: 2, label: 'Enos P1', vessels: [{ vessel_index: 0, tank_id: 9 }], steps: [step({ id: 30, batch_id: 2, behavior: 'brew', due_on: '2026-10-20' }), step({ id: 31, batch_id: 2, due_on: '2026-10-30' })] }))[0]
    expect(dragHint({ ...base, parts: [...done, enos], kind: 'bar', days: 3, part: enos })).toEqual({ text: 'Fri Oct 23 · +3 days', warn: false })
    // Before the exit, it does overlap.
    expect(dragHint({ ...base, parts: [...done, enos], kind: 'bar', days: -1, part: enos })!.text).toMatch(/overlaps Fest #38 in Serving 2$/)
  })

  it('a fill or exit dot checks the new stay; any other dot its own day (N6)', () => {
    // FV7 holds Fest's first part Oct 1–20; FV7 out Oct 22–24.
    const fv7out = { ...fv7, outages: [{ id: 2, tank_id: 7, starts_on: '2026-10-22', ends_on: '2026-10-24', reason: null, state: 'coming', label: '' }] } as Tank
    const t = { ...base, tanks: [fv6, fv7out, s2] }
    const transfer = first.exit!
    // The exit 5 days later (Oct 25): the day is past the outage, but the stay now covers it.
    // Transfer → Carb is "move all", the default: being after Carb only matters if moved alone, a neutral note.
    expect(dragHint({ ...t, kind: 'dot', days: 5, part: first, step: transfer })).toEqual({
      text: 'Sun Oct 25 · +5 days · FV7 is out of service Oct 22–24',
      warn: true,
      note: 'If you move only this step: after Carb, which follows it',
    })
    // Another step (the CIP on Oct 20, a dot of this part) only its own day.
    const cip = first.steps.find((s) => s.id === 4)!
    expect(dragHint({ ...t, kind: 'dot', days: 5, part: first, step: cip })).toEqual({ text: 'Sun Oct 25 · +5 days', warn: false })
  })

  it('a fill dot checks the stay as the default answer leaves it (lead decisions 6)', () => {
    // FV7: Fest's first part Oct 1–20 (Brew day Oct 1 → the marker, "move all"); out Oct 21–22, just after it.
    const out = { ...fv7, outages: [{ id: 3, tank_id: 7, starts_on: '2026-10-21', ends_on: '2026-10-22', reason: null, state: 'coming', label: '' }] } as Tank
    const all = buildParts(batch({ ...fest, links: [{ id: 9, from_step_id: 1, to_step_id: 2, default_answer: 'move_all' }] }))[0]
    const brew = all.fill!
    // Move all (the default): the whole stay shifts to Oct 3–22, into the outage: red.
    expect(dragHint({ ...base, tanks: [out], parts: [all], kind: 'dot', days: 2, part: all, step: brew })).toEqual({ text: 'Sat Oct 3 · +2 days · FV7 is out of service Oct 21–22', warn: true })
    // Move only by default: only the start moves (Oct 3–20): clear.
    const only = buildParts(batch({ ...fest, links: [{ id: 9, from_step_id: 1, to_step_id: 2, default_answer: 'move_only' }] }))[0]
    expect(dragHint({ ...base, tanks: [out], parts: [only], kind: 'dot', days: 2, part: only, step: only.fill! })).toEqual({ text: 'Sat Oct 3 · +2 days', warn: false })
  })

  it('a dot before the step it follows, or past one that follows it', () => {
    const carb = second.steps.find((s) => s.id === 5)!
    expect(dragHint({ ...base, kind: 'dot', days: -3, part: second, step: carb })).toEqual({ text: 'Mon Oct 19 · −3 days · before Transfer, the step it follows', warn: true })
    // Carb → Package is "move only", the default: past Package is a problem with it, red.
    expect(dragHint({ ...base, kind: 'dot', days: 4, part: second, step: carb })).toEqual({ text: 'Mon Oct 26 · +4 days · after Package, which follows it', warn: true })
    expect(dragHint({ ...base, kind: 'dot', days: 1, part: second, step: carb })).toEqual({ text: 'Fri Oct 23 · +1 day', warn: false })
  })
})

describe('stacking and rows', () => {
  it('overlapping parts take separate tracks; sharing a day counts', () => {
    const a = { start: '2026-10-01', end: '2026-10-10' }
    const b = { start: '2026-10-10', end: '2026-10-20' }
    const c = { start: '2026-10-11', end: '2026-10-12' }
    const { tracks, count } = assignTracks([b, a, c])
    expect([tracks.get(a), tracks.get(b), tracks.get(c)]).toEqual([0, 1, 0])
    expect(count).toBe(2)
  })

  it('tanks in order, then Unassigned; expanded rows add a line per step', () => {
    const parts = buildParts(fest)
    const unassigned = buildParts(batch({ id: 2, label: 'Enos P2', vessels: [{ vessel_index: 0, tank_id: null }], steps: [step({ id: 20, batch_id: 2, behavior: 'brew' })] }))
    const cip = step({ id: 30, batch_id: null, tank_id: 9, behavior: 'cip', due_on: '2026-10-22' })
    const rows = layoutRows([tank(7, 'FV7'), tank(9, 'Serving 2')], [...parts, ...unassigned], [cip], new Set(['7']))
    expect(rows.map((r) => r.tank?.name ?? 'Unassigned')).toEqual(['FV7', 'Serving 2', 'Unassigned'])
    expect(rows[0]).toMatchObject({ tracks: 1, top: 0, height: TRACK_H + 4 * STEP_ROW_H })
    expect(rows[0].stepRows.map((r) => r.step.id)).toEqual([1, 2, 3, 4])
    // Serving 2: the CIP block on Oct 22 overlaps Fest's part there.
    expect(rows[1]).toMatchObject({ tracks: 2, top: TRACK_H + 4 * STEP_ROW_H, height: 2 * TRACK_H })
    expect(rows[2].parts.map((p) => p.key)).toEqual(['2.0'])
    // With a mouse, step rows are 20 px (P121).
    const fine = layoutRows([tank(7, 'FV7'), tank(9, 'Serving 2')], [...parts, ...unassigned], [cip], new Set(['7']), STEP_ROW_H_FINE)
    expect(fine[0].height).toBe(TRACK_H + 4 * 20)
    expect(fine[1].top).toBe(TRACK_H + 4 * 20)
  })
})

describe('flags', () => {
  const flag = (f: Partial<Flag>): Flag => ({
    key: 'k',
    kind: 'too_big',
    message: '',
    signature: 's',
    batch_ids: [1],
    tank_id: null,
    signed_off: false,
    muted: false,
    was_signed_off: false,
    signoff: null,
    ...f,
  })

  it('a bar shows its batch’s flags about its tank; the chip counts them', () => {
    const [first, second] = buildParts(fest)
    const flags = [flag({ key: 'a', tank_id: 7 }), flag({ key: 'b', tank_id: 9, signed_off: true }), flag({ key: 'c' }), flag({ key: 'd', batch_ids: [2] })]
    expect(partFlags(first, flags).map((f) => f.key)).toEqual(['a', 'c'])
    expect(badgeText(partFlags(first, flags))).toBe('!2')
    expect(badgeText([flags[1]])).toBe('✓')
    expect(badgeText([])).toBeNull()
    expect(badgeText(partFlags(second, flags))).toBe('!')
    expect(flagChip(flags)).toBe('4 flags · 1 signed off')
    expect(flagChip([flags[0]])).toBe('1 flag')
  })

  it('D49: muted flags (a pencilled batch’s) are left out of the chip and the badge', () => {
    const flags = [flag({ key: 'a' }), flag({ key: 'b', muted: true }), flag({ key: 'c', muted: true, signed_off: true })]
    expect(flagChip(flags)).toBe('1 flag')
    expect(badgeText([flags[1]])).toBeNull()
    expect(badgeText(flags)).toBe('!')
  })
})

describe('remembered per person', () => {
  let store: Map<string, string>
  beforeEach(() => {
    store = new Map()
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    })
  })
  afterEach(() => vi.unstubAllGlobals())

  it('defaults to 6 weeks, names-only on a phone; keeps each user’s own', () => {
    expect(readPrefs(4, false)).toEqual({ range: null, zoom: 6, collapsed: false })
    expect(readPrefs(4, true).collapsed).toBe(true)
    writePref(4, 'zoom', 12)
    writePref(4, 'collapsed', false)
    writePref(4, 'range', { from: '2026-10-01', to: '2026-10-02' })
    expect(store.get('rockcut.production.4.zoom')).toBe('12')
    expect(readPrefs(4, true)).toEqual({ range: { from: '2026-10-01', to: '2026-10-07' }, zoom: 12, collapsed: false })
    expect(readPrefs(5, false).zoom).toBe(6)
    store.set('rockcut.production.4.range', 'not json')
    expect(readPrefs(4, false).range).toBeNull()
  })

  it('works without storage (a private window)', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('denied')
      },
      setItem: () => {
        throw new Error('denied')
      },
    })
    expect(readPrefs(4, false).zoom).toBe(6)
    expect(() => writePref(4, 'zoom', 2)).not.toThrow()
  })
})

describe('expanded tanks and Label by on the account (D56 decision 18)', () => {
  let store: Map<string, string>
  beforeEach(() => {
    store = new Map()
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    })
  })
  afterEach(() => vi.unstubAllGlobals())
  const old = (expanded?: unknown, labelBy?: unknown, mix?: unknown) => {
    if (expanded !== undefined) store.set('rockcut.production.4.expanded', JSON.stringify(expanded))
    if (labelBy !== undefined) store.set('rockcut.production.4.labelBy', JSON.stringify(labelBy))
    if (mix !== undefined) store.set('rockcut.production.4.mix', JSON.stringify(mix))
  }

  it('reads the server’s settings, keeping only rows and batch ids the API takes', () => {
    expect(GANTT_BOARD).toBe('production')
    expect(ganttView(undefined)).toEqual({ expanded: [], labelBy: {}, mix: [] })
    expect(ganttView({ expanded: ['7', 'unassigned'], label_by: { '7': 3007 }, mix: ['7'] })).toEqual({ expanded: ['7', 'unassigned'], labelBy: { '7': 3007 }, mix: ['7'] })
    expect(cleanGanttSettings({ expanded: ['7', 'FV3', 8], label_by: { '7': 3007, x: 1, '8': '2', '9': 0 }, mix: ['8', 'FV1', null], span: 7 })).toEqual({
      expanded: ['7'],
      label_by: { '7': 3007 },
      mix: ['8'],
    })
    expect(cleanGanttSettings({ expanded: 'x', label_by: [1], mix: 'x' })).toEqual({})
    expect(cleanGanttSettings(null)).toEqual({})
  })

  it('the server’s value wins over this browser’s old one; the old one fills what it lacks', () => {
    expect(ganttView({ expanded: ['1'] }, { expanded: ['7'], label_by: { '7': 3 }, mix: ['7'] })).toEqual({ expanded: ['1'], labelBy: { '7': 3 }, mix: ['7'] })
    expect(ganttView({ mix: ['2'] }, { mix: ['7'] }).mix).toEqual(['2'])
    expect(ganttView({ expanded: [] }, { expanded: ['7'] }).expanded).toEqual([])
  })

  it('reads this browser’s old values, per person; none is null', () => {
    expect(readLocalGanttView(4)).toBeNull()
    old(['7', 'unassigned'], { '7': 3007 })
    expect(readLocalGanttView(4)).toEqual({ expanded: ['7', 'unassigned'], label_by: { '7': 3007 } })
    expect(readLocalGanttView(5)).toBeNull()
    store.set('rockcut.production.4.labelBy', 'not json')
    expect(readLocalGanttView(4)).toEqual({ expanded: ['7', 'unassigned'], label_by: {} })
  })

  it('Your selection carries over too, on its own (decision 19)', async () => {
    old(undefined, undefined, ['7', '9'])
    expect(readLocalGanttView(4)).toEqual({ mix: ['7', '9'] })
    const save = vi.fn().mockResolvedValue(undefined)
    // The server has the expanded tanks but no mix: only the mix goes.
    expect(await ganttCarryOver(4, { expanded: ['1'] }, save)).toBe('saved')
    expect(save).toHaveBeenCalledWith({ mix: ['7', '9'] })
    expect(store.has('rockcut.production.4.mix')).toBe(false)
    // Already on the server: cleared without a save.
    old(undefined, undefined, ['3'])
    expect(await ganttCarryOver(4, { mix: [] }, save)).toBe('server')
    expect(save).toHaveBeenCalledTimes(1)
    expect(store.size).toBe(0)
  })

  it('carries over only what the server lacks, then stops using local storage', async () => {
    old(['7'], { '7': 3007 })
    const save = vi.fn().mockResolvedValue(undefined)
    expect(missingLocalGanttView(4, { label_by: { '9': 1 } })).toEqual({ expanded: ['7'] })
    expect(await ganttCarryOver(4, { label_by: { '9': 1 } }, save)).toBe('saved')
    expect(save).toHaveBeenCalledWith({ expanded: ['7'] })
    expect(store.has('rockcut.production.4.expanded')).toBe(false)
    expect(store.has('rockcut.production.4.labelBy')).toBe(false)
    expect(await ganttCarryOver(4, {}, save)).toBe('none')
    expect(save).toHaveBeenCalledTimes(1)
  })

  it('with the server holding both, clears without a save', async () => {
    old(['7'])
    const save = vi.fn()
    expect(await ganttCarryOver(4, { expanded: [] }, save)).toBe('server')
    expect(save).not.toHaveBeenCalled()
    expect(store.size).toBe(0)
  })

  it('a failed save keeps the old values for next time', async () => {
    old(['7'], {})
    expect(await ganttCarryOver(4, undefined, () => Promise.reject(new Error('offline')))).toBe('failed')
    expect(readLocalGanttView(4)).toEqual({ expanded: ['7'], label_by: {} })
  })

  it('range, zoom and names-only stay in the browser', () => {
    old(['7'], undefined, ['7'])
    writePref(4, 'zoom', 12)
    clearLocalGanttView(4)
    expect(store.get('rockcut.production.4.zoom')).toBe('12')
    expect(readLocalGanttView(4)).toBeNull()
  })
})

describe('split lanes (D48 lead decisions 1)', () => {
  // Galactic in FV2 (tank 9): Brew day Oct 1, Split Oct 10. Part 1 stays in FV2 from the Split; another batch fills FV2 that day too.
  const parent = batch({
    id: 40,
    label: 'Galactic #40',
    vessels: [{ vessel_index: 0, tank_id: 9 }],
    steps: [
      step({ id: 401, batch_id: 40, behavior: 'brew', first_brew: true, due_on: '2026-10-01' }),
      step({ id: 402, batch_id: 40, behavior: 'split', split_method: 'transfer', due_on: '2026-10-10' }),
    ],
  })
  const part = batch({
    id: 41,
    label: 'Galactic #40.1',
    split_parent_id: 40,
    part_number: 1,
    split_step_id: 402,
    vessels: [{ vessel_index: 0, tank_id: 9 }],
    steps: [step({ id: 411, batch_id: 41, due_on: '2026-10-14' })],
  })
  const other = batch({
    id: 50,
    label: 'Enos #41',
    vessels: [{ vessel_index: 0, tank_id: 9 }],
    steps: [step({ id: 501, batch_id: 50, behavior: 'brew', first_brew: true, due_on: '2026-10-10' })],
  })

  it('the part that stays shares its parent’s lane; a different batch filling that day does not', () => {
    const parts = scheduleParts([parent, part])
    expect(parts.find((p) => p.batch.id === 41)!.start).toBe('2026-10-10')
    const [row] = layoutRows([tank(9, 'FV2')], parts, [], new Set())
    expect(row.tracks).toBe(1)
    expect(row.height).toBe(TRACK_H)

    const [busy] = layoutRows([tank(9, 'FV2')], scheduleParts([parent, other]), [], new Set())
    expect(busy.tracks).toBe(2)
  })
})

describe('a split tree (DEV QA fix cycle 4, X2)', () => {
  const tanks = [tank(1, 'FV1'), tank(9, 'FV9'), tank(10, 'FV10')]
  const parent = batch({ id: 40, vessels: [{ vessel_index: 0, tank_id: 1 }] })
  const part = (id: number, n: number, tankId: number, stays = false) =>
    batch({ id, split_parent_id: 40, part_number: n, split_stays: stays, vessels: [{ vessel_index: 0, tank_id: tankId }, { vessel_index: 1, tank_id: null }] })
  const stays = [parent, part(41, 1, 1, true), part(42, 2, 9)]

  it('the parent’s tanks and the staying part’s first one are locked (Matt)', () => {
    expect(splitLocked(stays, parent, 0)).toBe(true)
    expect(splitLocked(stays, stays[1], 0)).toBe(true)
    expect(splitLocked(stays, stays[1], 1)).toBe(false)
    expect(splitLocked(stays, stays[2], 0)).toBe(false)
    expect(treeRefusal(stays, parent, 0, 10, tanks)).toBe('Undo the split first to change it.')
    expect(splitLocked([parent], parent, 0)).toBe(false)
  })

  it('part 2 into the tank part 1 stays in; its later tank along its own path', () => {
    expect(treeRefusal(stays, stays[2], 0, 1, tanks)).toBe("Part 2 can't go into FV1: part 1 stays there.")
    expect(treeRefusal(stays, stays[2], 0, 10, tanks)).toBeNull()
    expect(treeRefusal(stays, stays[2], 1, 9, tanks)).toBe('Part 2: The beer is already in FV9.')
  })

  it('nothing stays: no shared tank, not back into the parent’s', () => {
    const none = [parent, part(41, 1, 9), part(42, 2, 10)]
    expect(treeRefusal(none, none[2], 0, 9, tanks)).toBe("Part 2 can't go into FV9: part 1 goes there.")
    expect(treeRefusal(none, none[2], 0, 1, tanks)).toBe('Part 2: The beer is already in FV1.')
    expect(treeRefusal(none, none[2], 0, null, tanks)).toBeNull()
  })

  it('a batch that isn’t split: nothing to say', () => {
    expect(treeRefusal([parent], parent, 0, 9, tanks)).toBeNull()
  })
})

describe('D56 pre-brew steps', () => {
  const fv7 = tank(7, 'FV7')
  // Galactic: Prepare grain Tue Dec 1, brew day Wed Dec 2 in FV7, FDH Dec 9,
  // Set temp Dec 12, Package Dec 22 (stays by default).
  const galactic = batch({
    id: 5,
    label: 'Galactic P1',
    status: 'planned',
    batch_number: null,
    steps: [
      step({ id: 51, batch_id: 5, name: 'Prepare grain', type_name: 'Prepare grain', due_on: '2026-12-01', pre_brew: true }),
      step({ id: 50, batch_id: 5, name: 'Brew day', type_name: 'Brew day', behavior: 'brew', first_brew: true, due_on: '2026-12-02' }),
      step({ id: 52, batch_id: 5, name: 'FDH', type_name: 'FDH', due_on: '2026-12-09' }),
      step({ id: 53, batch_id: 5, name: 'Set temp - 58°', type_name: 'Set temp', behavior: 'set_temp', due_on: '2026-12-12' }),
      step({ id: 54, batch_id: 5, name: 'Package', type_name: 'Package', behavior: 'package', due_on: '2026-12-22' }),
    ],
    links: [
      { id: 1, from_step_id: 50, to_step_id: 52, default_answer: 'move_all' },
      { id: 2, from_step_id: 52, to_step_id: 53, default_answer: 'move_all' },
      { id: 3, from_step_id: 53, to_step_id: 54, default_answer: 'move_only' },
    ],
  })
  // Altruism leaves FV7 the day before: Package and its CIP on Dec 1.
  const altruism = batch({
    id: 6,
    label: 'Altruism #12',
    steps: [
      step({ id: 60, batch_id: 6, behavior: 'brew', first_brew: true, due_on: '2026-11-11', done_on: '2026-11-11' }),
      step({ id: 61, batch_id: 6, behavior: 'package', due_on: '2026-12-01' }),
      step({ id: 62, batch_id: 6, behavior: 'cip', due_on: '2026-12-01' }),
    ],
  })
  const [part] = buildParts(galactic)
  const parts = [...buildParts(altruism), part]

  it('the bar starts on brew day; the dot is before it', () => {
    expect(part).toMatchObject({ start: '2026-12-02', first: '2026-12-01' })
    expect(partDots(part).map((d) => d.step.id)).toContain(51)
  })

  it('no tank time: one track with the batch leaving the day before; that day’s dots share slots', () => {
    const [row] = layoutRows([fv7], parts, [], new Set())
    expect(row.tracks).toBe(1)
    const slots = rowDotSlots(row.parts, (p) => row.track.get(p)!)
    expect([61, 62, 51].map((id) => slots.get(id))).toEqual([
      { slot: 0, of: 3 },
      { slot: 1, of: 3 },
      { slot: 2, of: 3 },
    ])
  })

  it('no first tank: on the Unassigned row; expanded rows list it first', () => {
    const [unassigned] = buildParts({ ...galactic, vessels: [{ vessel_index: 0, tank_id: null }] })
    const rows = layoutRows([fv7], [unassigned], [], new Set(['unassigned']))
    expect(rows[1].parts).toEqual([unassigned])
    expect(rows[1].stepRows[0].step.id).toBe(51)
  })

  it('day labels', () => {
    expect(dayWord(-1)).toBe('day −1')
    expect(dayWord(7, true)).toBe('Day 7')
    expect(templateDayLabel(-2)).toBe('Day −2 (before brew day)')
    expect(templateDayLabel(0)).toBe('Day 0 (brew day)')
    expect(dayN(galactic.steps[0], galactic)).toBe('day −1')
  })

  it('a late check-off says the planned day (decision 11)', () => {
    expect(stepStatus({ ...galactic.steps[0], done_on: '2026-12-02' }, '2026-12-05')).toBe('Done Wed Dec 2 (planned Tue Dec 1)')
  })

  const base = { over: true, tanks: [fv7], parts }

  it('drag hint: a pre-brew step stays before brew day', () => {
    const grain = galactic.steps[0]
    expect(dragHint({ ...base, kind: 'dot', days: 1, part, step: grain })).toEqual({ text: 'Wed Dec 2 · +1 day · A pre-brew step stays before brew day', warn: true })
    expect(dragHint({ ...base, kind: 'dot', days: -2, part, step: grain })).toEqual({ text: 'Sun Nov 29 · −2 days', warn: false })
  })

  it('drag hint: only plain and custom steps before brew day (decision 13)', () => {
    const setTemp = galactic.steps[3]
    expect(dragHint({ ...base, kind: 'dot', days: -11, part, step: setTemp })).toMatchObject({ text: "Tue Dec 1 · −11 days · before FDH, the step it follows · A Set temp can't be before brew day", warn: true })
    // FDH alone may go there; Move all (its default) takes Set temp along.
    const fdh = galactic.steps[2]
    expect(dragHint({ ...base, kind: 'dot', days: -12, part, step: fdh })).toMatchObject({
      text: "Fri Nov 27 · −12 days · before Brew day, the step it follows · A Set temp can't be before brew day (Move only works)",
      warn: true,
    })
  })

  it('drag hint for a selection: the reason a selected step is refused, whichever dot is dragged (DEV gap 2)', () => {
    const [grain, , , setTemp, pkg] = galactic.steps
    // Package dragged +2 with the pre-brew dot selected: the pre-brew step lands after brew day.
    expect(dragHint({ ...base, kind: 'dot', days: 2, part, step: pkg })).toEqual({ text: 'Thu Dec 24 · +2 days', warn: false })
    expect(dragHint({ ...base, kind: 'dot', days: 2, part, step: pkg, selection: [51, 54] })).toEqual({
      text: 'Thu Dec 24 · +2 days · A pre-brew step stays before brew day',
      warn: true,
    })
    // The pre-brew dot dragged −11 with Set temp selected: Set temp lands before brew day.
    expect(dragHint({ ...base, kind: 'dot', days: -11, part, step: grain, selection: [51, 53] })?.text).toContain("A Set temp can't be before brew day")
    expect(dragHint({ ...base, kind: 'dot', days: -11, part, step: grain })?.warn).toBe(false)
    // Nothing selected but the dot: as before.
    expect(dragHint({ ...base, kind: 'dot', days: 1, part, step: grain, selection: [51] })).toEqual(dragHint({ ...base, kind: 'dot', days: 1, part, step: grain }))
    expect(setTemp.id).toBe(53)
  })

  it('brew day not before a finished pre-brew step; the same day is fine (decision 21, DEV gaps 3, 9)', () => {
    // Prepare grain ticked early: done (and due) Mon Nov 30.
    const done = { ...galactic, steps: galactic.steps.map((x) => (x.id === 51 ? { ...x, due_on: '2026-11-30', done_on: '2026-11-30' } : x)) }
    const msg = "Prepare grain was done Mon Nov 30; brew day can't be before it."
    for (const answer of ['move_all', 'move_only'] as const) {
      expect(moveRefusal([done], [50], -3, answer)).toBe(msg)
      expect(moveRefusal([done], [50], -2, answer)).toBeNull()
    }
    expect(moveRefusal([done], [50, 52], -4, 'move_only')).toBe(msg)
    expect(finishedPreBrewRefusal(done.steps, done.steps[1], '2026-11-29')).toBe(msg)
    expect(finishedPreBrewRefusal(done.steps, done.steps[1], '2026-11-30')).toBeNull()
    // The hints: brew day's dot, and the whole bar.
    const [dpart] = buildParts(done)
    const dparts = [...buildParts(altruism), dpart]
    const hint = { over: true, tanks: [fv7], parts: dparts }
    expect(dragHint({ ...hint, kind: 'dot', days: -3, part: dpart, step: done.steps[1] })).toMatchObject({ warn: true, text: expect.stringContaining(msg.slice(0, -1)) })
    expect(dragHint({ ...hint, kind: 'dot', days: -2, part: dpart, step: done.steps[1] })?.text ?? '').not.toContain('was done')
    expect(dragHint({ ...hint, kind: 'bar', days: -3, part: dpart })).toMatchObject({ warn: true, text: expect.stringContaining(msg.slice(0, -1)) })
    expect(dragHint({ ...hint, kind: 'bar', days: -2, part: dpart })?.text ?? '').not.toContain('was done')
  })

  it('gap 9: a pre-brew step ticked late (after brew day, kept on its day): brew day can move to that day, not short of it', () => {
    // Prepare grain due Tue Dec 1, done Fri Dec 4; brew day Wed Dec 2.
    const late = { ...galactic, steps: galactic.steps.map((x) => (x.id === 51 ? { ...x, done_on: '2026-12-04' } : x)) }
    const msg = "Prepare grain was done Fri Dec 4; brew day can't be before it."
    expect(moveRefusal([late], [50], 1, 'move_all')).toBe(msg)
    expect(moveRefusal([late], [50], 2, 'move_all')).toBeNull()
    const [lpart] = buildParts(late)
    const hint = { over: true, tanks: [fv7], parts: [...buildParts(altruism), lpart] }
    expect(dragHint({ ...hint, kind: 'bar', days: 1, part: lpart })).toMatchObject({ warn: true, text: expect.stringContaining(msg.slice(0, -1)) })
    expect(dragHint({ ...hint, kind: 'bar', days: 2, part: lpart })?.text ?? '').not.toContain('was done')
  })

  it('decision 22 (DEV gap 11): a step left before brew day that wasn’t planned there isn’t pre-brew', () => {
    // FDH (not pre-brew) dated Nov 30, before brew day: it stays when brew day moves, and isn't "a pre-brew step".
    const left = { ...galactic, steps: galactic.steps.map((x) => (x.id === 52 ? { ...x, due_on: '2026-11-30' } : x)) }
    expect(moveRefusal([left], [50], 2, 'move_only')).toBeNull()
    // The planned one still can't land on brew day.
    expect(moveRefusal([left], [51], 1, 'move_only')).toBe('A pre-brew step stays before brew day.')
    // Done there, it isn't "a finished pre-brew step" either.
    const done = { ...left, steps: left.steps.map((x) => (x.id === 52 ? { ...x, done_on: '2026-11-30' } : x)) }
    expect(finishedPreBrewRefusal(done.steps, done.steps[1], '2026-11-25')).toBeNull()
  })

  it('decision 23: brew day not on or after a finished step that follows it; dot, selection and prompt', () => {
    // FDH done on its day (Wed Dec 9) on the planned batch.
    const done = { ...galactic, steps: galactic.steps.map((x) => (x.id === 52 ? { ...x, done_on: '2026-12-09' } : x)) }
    const msg = "FDH was done Wed Dec 9; brew day can't be after it."
    expect(finishedAfterRefusal(done.steps, '2026-12-09')).toBe(msg)
    expect(finishedAfterRefusal(done.steps, '2026-12-08')).toBeNull()
    for (const answer of ['move_all', 'move_only'] as const) {
      expect(moveRefusal([done], [50], 7, answer)).toBe(msg)
      expect(moveRefusal([done], [50], 6, answer)).toBeNull()
    }
    expect(moveRefusal([done], [50, 53], 8, 'move_only')).toBe(msg)
    const [dpart] = buildParts(done)
    const hint = { over: true, tanks: [fv7], parts: [...buildParts(altruism), dpart] }
    expect(dragHint({ ...hint, kind: 'dot', days: 7, part: dpart, step: done.steps[1] })).toMatchObject({ warn: true, text: expect.stringContaining(msg.slice(0, -1)) })
    expect(dragHint({ ...hint, kind: 'dot', days: 6, part: dpart, step: done.steps[1] })?.text ?? '').not.toContain('was done')
  })

  it('decision 26 (lead): a pre-brew test’s retest, done, doesn’t hold brew day back (decision 23 leaves it out)', () => {
    // Prepare grain failed, its retest done Fri Dec 4; FDH done Wed Dec 9.
    const steps = [
      ...galactic.steps.map((x) => (x.id === 51 ? { ...x, done_on: '2026-11-30', result: 'fail' as const } : x)),
      step({ id: 55, batch_id: 5, name: 'Prepare grain - retest', due_on: '2026-12-04', done_on: '2026-12-04', retest_of_id: 51 }),
      step({ id: 56, batch_id: 5, name: 'Prepare grain - retest 2', due_on: '2026-12-05', done_on: '2026-12-05', retest_of_id: 55 }),
    ]
    expect(beforeBrewKind(steps, steps.find((s) => s.id === 56)!)).toBe(true)
    expect(beforeBrewKind(steps, steps.find((s) => s.id === 52)!)).toBe(false)
    expect(finishedAfterRefusal(steps, '2026-12-06')).toBeNull()
  })

  it('decision 30 (DEV gap 17): the bar-drag message counts what really moved', () => {
    expect(shiftMessage('Galactic P1', 3, { moved: 9, planned_moved: 0, kept: 0 })).toBe('Galactic P1: every step 3 days later.')
    // QA's planned batch with a finished retest: its planned day moved too.
    expect(shiftMessage('Galactic P1', 3, { moved: 9, planned_moved: 1, kept: 0 })).toBe("Galactic P1: 9 unfinished steps and 1 finished step's planned day moved 3 days later.")
    // A brewed batch: brew day and an unticked pre-brew step stay.
    expect(shiftMessage('Fest #45', 5, { moved: 5, planned_moved: 2, kept: 2 })).toBe(
      "Fest #45: 5 unfinished steps and 2 finished steps' planned days moved 5 days later. 2 steps stay where they are.",
    )
    expect(shiftMessage('Fest #45', -1, { moved: 1, planned_moved: 0, kept: 1 })).toBe('Fest #45: 1 unfinished step moved 1 day earlier. 1 step stays where it is.')
  })

  it('DEV gap 19: a brewed bar dragged earlier can’t put a Set temp before brew day; a planned one isn’t checked', () => {
    const brewed = { ...galactic, status: 'fermenting', steps: galactic.steps.map((x) => (x.id === 50 ? { ...x, done_on: '2026-12-02' } : x)) } as SchedBatch
    expect(shiftRefusal([brewed], brewed, -10)).toBeNull()
    expect(shiftRefusal([brewed], brewed, -11)).toBe("A Set temp can't be before brew day.")
    expect(shiftRefusal([galactic], galactic, -11)).toBeNull()
    // D66 Stop 0 (5910): a finished Set temp's planned day doesn't refuse it; an unfinished Package still does.
    const setTempDone = { ...brewed, steps: brewed.steps.map((x) => (x.id === 53 ? { ...x, done_on: '2026-12-12' } : x)) } as SchedBatch
    expect(shiftRefusal([setTempDone], setTempDone, -11)).toBeNull()
    expect(shiftRefusal([setTempDone], setTempDone, -21)).toBe("A Package can't be before brew day.")
    const [bpart] = buildParts(brewed)
    const hint = { over: true, tanks: [fv7], parts: [...buildParts(altruism), bpart] }
    expect(dragHint({ ...hint, kind: 'bar', days: -11, part: bpart })).toMatchObject({ warn: true, text: expect.stringContaining("A Set temp can't be before brew day") })
    // A two-day brew: "2 of 2" (Thu Dec 3) not before "1 of 2" (Matt's wording).
    const twoDay = { ...brewed, steps: [...brewed.steps, step({ id: 58, batch_id: 5, name: 'Brew day - 2 of 2', type_name: 'Brew day', behavior: 'brew', due_on: '2026-12-03' })] } as SchedBatch
    expect(shiftRefusal([twoDay], twoDay, -2)).toBe("Brew day 2 of 2 can't be before 1 of 2.")
    expect(shiftRefusal([twoDay], twoDay, -1)).toBeNull()
    // A split part of a brewed batch: not before the Split.
    const parent = { ...brewed, steps: [...brewed.steps, step({ id: 57, batch_id: 5, behavior: 'split', name: 'Split - Transfer', due_on: '2026-12-13' })] } as SchedBatch
    const part = batch({ id: 9, split_parent_id: 5, status: 'fermenting', steps: [step({ id: 91, batch_id: 9, name: 'Carb', behavior: 'plain', due_on: '2026-12-16' })] })
    expect(shiftRefusal([parent, part], part, -4)).toBe("A step can't come before the split.")
    expect(shiftRefusal([parent, part], part, -3)).toBeNull()
  })

  it('decision 28: a brewed batch’s bar hint says brew day stays', () => {
    const brewed = { ...galactic, status: 'fermenting', steps: galactic.steps.map((x) => (x.id === 50 ? { ...x, done_on: '2026-12-02' } : x)) }
    const [bpart] = buildParts(brewed as SchedBatch)
    const hint = { over: true, tanks: [fv7], parts: [...buildParts(altruism), bpart] }
    expect(dragHint({ ...hint, kind: 'bar', days: 5, part: bpart })?.text).toMatch(/^\+5 days · brew day stays on Wed Dec 2/)
    expect(dragHint({ ...hint, kind: 'bar', days: 5, part })?.text).toMatch(/^Mon Dec 7 · \+5 days/)
  })

  it('moveRefusal: brew day moved past a Set temp works only with Move all; it takes the pre-brew step', () => {
    expect(moveRefusal([galactic], [50], 11, 'move_only')).toBe("A Set temp can't be before brew day.")
    expect(moveRefusal([galactic], [50], 11, 'move_all')).toBeNull()
    expect(moveRefusal([galactic], [50], -3, 'move_only')).toBeNull()
    expect(followingIds(galactic.steps, galactic.links, [50])).toEqual(new Set([52, 53, 54]))
    expect(preBrewKind(step({ step_type_id: null, behavior: null, name: 'Mill' }))).toBe(true)
    expect(preBrewKind(step({ step_type_id: null, behavior: null, marker: true }))).toBe(false)
  })
})

describe('Label by (D56 §3.3)', () => {
  const part = (id: number, first: string, start: string, end: string, reach = end) =>
    ({ batch: batch({ id, label: `B${id}` }), first, start, end, reach }) as unknown as Part
  const a = part(1, '2026-11-01', '2026-11-01', '2026-11-10')
  const b = part(2, '2026-11-12', '2026-11-12', '2026-11-30')
  const c = part(3, '2026-12-20', '2026-12-20', '2026-12-31')
  const row = { parts: [b, a, c] }

  it('lists the batches shown in the range, by start', () => {
    expect(labelChoices(row, '2026-11-01', '2026-11-30').map((x) => x.id)).toEqual([1, 2])
    expect(labelChoices(row, '2026-11-15', '2026-11-30').map((x) => x.id)).toEqual([2])
  })

  it('offers no picker with fewer than two', () => {
    expect(labelBatch(row, '2026-11-15', '2026-11-30', '2026-11-16', undefined)).toBeNull()
  })

  it('defaults to the batch in the tank today, else the next, else the first', () => {
    expect(labelBatch(row, '2026-11-01', '2026-12-31', '2026-11-05', undefined)).toBe(1)
    expect(labelBatch(row, '2026-11-01', '2026-12-31', '2026-11-11', undefined)).toBe(2)
    expect(labelBatch(row, '2026-11-01', '2026-11-30', '2027-01-05', undefined)).toBe(1)
  })

  it('keeps the pick while that batch is shown', () => {
    expect(labelBatch(row, '2026-11-01', '2026-12-31', '2026-11-05', 3)).toBe(3)
    expect(labelBatch(row, '2026-11-01', '2026-11-30', '2026-11-05', 3)).toBe(1)
  })
})
