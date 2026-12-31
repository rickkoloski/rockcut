import { describe, expect, it } from 'vitest'
import type { FermFg, FermReading } from '../../../lib/fermentation'
import {
  aboveEog,
  axisStep,
  abvNowText,
  abv,
  attenuation,
  CHART_REACH,
  chartData,
  chartTip,
  differText,
  fgBoxText,
  gravityNumber,
  gravityShown,
  gravityStep,
  knockoutDay,
  knockoutWhen,
  labelWidth,
  liveLine,
  nearestDot,
  niceRange,
  placeStepLabels,
  readingsSummary,
  stepMark,
  tableRows,
  TICK_GAP,
  tempStep,
  ticks,
  tipPlace,
  typedPlato,
  whenText,
} from './fermReadings'
import { addedText, removeLabel } from './fermStages'

// D69 Stop 3: the Readings stage's numbers, words and chart shaping.

const reading = (o: Partial<FermReading>): FermReading => ({
  id: 1,
  at: '2026-12-22T15:12:00Z',
  date: '2026-12-22',
  time: '08:12',
  day: 7,
  gravity_plato: '3.0',
  typed_unit: 'plato',
  typed_text: '3.0',
  temp_f: '70.0',
  ph: null,
  note: null,
  eog: 15.6,
  abv: 6.9,
  attenuation: 81,
  step: null,
  by: { id: 1, name: 'Ana' },
  device: null,
  lock_version: 1,
  ...o,
})

const fg = (o: Partial<FermFg> = {}): FermFg => ({
  plato: '2.5',
  typed_unit: 'plato',
  typed_text: '2.5',
  abv: '6.9',
  reading_id: null,
  note: null,
  set_at: '2026-12-21T18:00:00Z',
  date: '2026-12-21',
  time: '11:00',
  by: { id: 1, name: 'Ana' },
  device: null,
  history: [],
  ...o,
})

describe('gravity in the viewer unit (decision 17)', () => {
  it('shows a gravity as typed in that unit, converted in the other', () => {
    expect(gravityNumber({ plato: '3.05', typed_unit: 'plato', typed_text: '3.05' }, 'plato')).toBe('3.05')
    expect(gravityNumber({ plato: '3.0683', typed_unit: 'sg', typed_text: '1.012' }, 'sg')).toBe('1.012')
    expect(gravityNumber({ plato: '3.0683', typed_unit: 'sg', typed_text: '1.012' }, 'plato')).toBe('3.1')
    expect(gravityNumber({ plato: '2.5', typed_unit: 'plato', typed_text: '2.5' }, 'sg')).toBe('1.010')
    expect(gravityShown({ plato: '2.5' }, 'plato')).toBe('2.5 °P')
    expect(gravityShown({ plato: '2.5' }, 'sg')).toBe('1.010 SG')
    expect(gravityShown({ plato: null }, 'sg')).toBe('—')
  })

  it('reads a typed gravity in either unit, inside the ranges', () => {
    expect(typedPlato('2.5', 'plato')).toBe(2.5)
    expect(typedPlato('1.012', 'sg')).toBeCloseTo(3.068, 3)
    expect(typedPlato('1.5', 'sg')).toBeNull()
    expect(typedPlato('50', 'plato')).toBeNull()
    expect(typedPlato('abc', 'plato')).toBeNull()
  })
})

describe('ABV and attenuation (Recipes.Calc.abv/2, decisions 13 and 16)', () => {
  it('matches the API formula, 1 decimal', () => {
    // Recipes.Calc.abv(15.6, 2.5) = 7.114…, (15.2, 3.0) = 6.623…
    expect(abv(15.6, 2.5)).toBe(7.1)
    expect(abv(15.2, 3.0)).toBe(6.6)
    expect(abv(null, 2.5)).toBeNull()
    expect(abv(15.6, null)).toBeNull()
  })

  it('attenuation is whole', () => {
    expect(attenuation(15.6, 2.6)).toBe(83)
    expect(attenuation(0, 2.6)).toBeNull()
  })

  it('the live line waits for both', () => {
    expect(liveLine(15.6, 2.6)).toBe('ABV 7.1 % · attenuation 83 %')
    expect(liveLine(15.6, null)).toBe('')
    expect(liveLine(null, 2.6)).toBe('')
  })
})

describe('the summary, the FG box and Set FG words', () => {
  it('§6.2 summary', () => {
    const rs = [reading({ id: 1, date: '2026-12-20', time: '08:00', gravity_plato: '6.0', typed_text: '6.0' }), reading({ id: 2 })]
    expect(readingsSummary(rs, 2, null, 'plato', '2026-12-23')).toBe('2 readings + 2 knockouts · latest 3.0 °P, 6.9 % ABV, 81 % attenuation, 70°F, yesterday 08:12 · FG not set')
    expect(readingsSummary([], 0, null, 'plato', '2026-12-23')).toBe('No readings yet · FG not set')
    expect(readingsSummary([reading({ temp_f: null })], 1, fg(), 'plato', '2026-12-22')).toBe('1 reading + 1 knockout · latest 3.0 °P, 6.9 % ABV, 81 % attenuation, today 08:12 · FG 2.5 °P')
  })

  it('a temperature-only reading says only what it has', () => {
    const r = reading({ gravity_plato: null, typed_unit: null, typed_text: null, abv: null, attenuation: null })
    expect(readingsSummary([r], 0, null, 'sg', '2026-12-25')).toBe('1 reading · latest 70°F, 12/22 08:12 · FG not set')
  })

  it('whenText', () => {
    expect(whenText('2026-12-23', '08:10', '2026-12-23')).toBe('today 08:10')
    expect(whenText('2026-12-19', '08:10', '2026-12-23')).toBe('12/19 08:10')
  })

  it('decision 15 FG box', () => {
    expect(fgBoxText(null, 2.4, 'plato')).toBe('FG not set · expected 2.4 °P')
    expect(fgBoxText(null, null, 'plato')).toBe('FG not set')
    expect(fgBoxText(fg(), 2.4, 'plato')).toBe('FG 2.5 °P · 6.9 % ABV · Ana 12/21')
    // D73: another ABV is recorded as the actual.
    expect(fgBoxText(fg(), 2.4, 'plato', true)).toBe('FG 2.5 °P · calculated 6.9 % ABV · Ana 12/21')
    expect(fgBoxText(fg({ abv: null }), 2.4, 'plato', true)).toBe('FG 2.5 °P · Ana 12/21')
    expect(fgBoxText(fg({ by: null, device: 'Brewhouse' }), 2.4, 'sg')).toBe('FG 1.010 SG · 6.9 % ABV · Brewhouse 12/21')
  })

  it('Set FG says when the last two differ', () => {
    const rs = [reading({ id: 1, gravity_plato: '2.6' }), reading({ id: 2, gravity_plato: '2.4' })]
    expect(differText(rs, 'plato')).toBe('The last two readings differ by 0.2 °P. Use the latest, or type your own.')
    expect(differText([rs[0]], 'plato')).toBeNull()
    expect(differText([rs[0], reading({ id: 3, gravity_plato: '2.6' })], 'plato')).toBeNull()
  })

  it('DEV fix 3 (gap 7): a 0.1 °P difference in SG is never "0.000 SG"', () => {
    const rs = [reading({ id: 1, gravity_plato: '3.2' }), reading({ id: 2, gravity_plato: '3.1' })]
    expect(differText(rs, 'sg')).toBe('The last two readings differ by 0.0004 SG (0.1 °P). Use the latest, or type your own.')
    expect(differText([reading({ id: 1, gravity_plato: '3.0' }), reading({ id: 2, gravity_plato: '2.0' })], 'sg')).toBe('The last two readings differ by 0.004 SG (1.0 °P). Use the latest, or type your own.')
    expect(differText(rs, 'plato')).toBe('The last two readings differ by 0.1 °P. Use the latest, or type your own.')
  })

  it('step marks', () => {
    expect(stepMark(reading({}))).toBeNull()
    expect(stepMark(reading({ step: { id: 4, name: 'Gravity check', behavior: 'gravity_check', result: null } }))).toBe('Gravity check')
    expect(stepMark(reading({ step: { id: 5, name: 'FG check', behavior: 'fg_check', result: 'pass' } }))).toBe('FG check · Pass')
  })
})

describe('the table rows (decision 19)', () => {
  it('readings and knockouts, newest first; knockouts with no OG left out', () => {
    const rows = tableRows(
      [reading({ id: 1, date: '2026-12-16', time: '08:00' }), reading({ id: 2, date: '2026-12-18', time: '08:00' })],
      [
        { turn: 1, brew_date: '2026-12-15', og: 15.3, og_measured: true, volume: 14.8 },
        { turn: 2, brew_date: '2026-12-15', og: 15.1, og_measured: true, volume: 14.8 },
        { turn: 3, brew_date: '2026-12-15', og: null, og_measured: false, volume: null },
      ],
    )
    expect(rows.map((r) => (r.kind === 'reading' ? `r${r.reading.id}` : `k${r.knockout.turn}`))).toEqual(['r2', 'r1', 'k2', 'k1'])
  })
})

describe('the chart data', () => {
  const base = {
    knockouts: [{ turn: 1, brew_date: '2026-12-15', og: 15.2, og_measured: true, volume: 30 }],
    steps: [
      { day: 0, name: 'Brew day' },
      { day: 8, name: 'FDH' },
      { day: 11, name: 'Crash', starts_crash: true },
      { day: 25, name: 'Package' },
    ],
    brewedOn: '2026-12-15',
    today: '2026-12-23',
    expectedFg: 2.4,
    eog: 15.6,
  }

  it('puts points at their day with the time as a fraction, knockouts at brew day, steps after it, through the crash', () => {
    const d = chartData({ ...base, readings: [reading({ date: '2026-12-22', time: '12:00' })], unit: 'plato' })
    expect(d.points.map((p) => [p.x, p.gravity, p.knockout])).toEqual([
      [0, 15.2, true],
      [7.5, 3, false],
    ])
    expect(d.steps).toEqual([
      { x: 8, name: 'FDH' },
      { x: 11, name: 'Crash' },
    ])
    expect(d.today).toBe(8)
    // A day past the crash; Package (day 25) is off the chart.
    expect(d.xMax).toBe(12.5)
    expect(d.gRange).toEqual([0, 16])
    expect(d.tRange).toEqual([65, 75])
    expect(d.expectedFg).toBe(2.4)
  })

  it('in SG, every gravity and the expected FG convert; the range is on SG', () => {
    const d = chartData({ ...base, readings: [reading({})], unit: 'sg' })
    expect(d.points[0].gravity).toBeCloseTo(1.0619, 3)
    expect(d.points[1].gravity).toBe(1.012)
    expect(d.expectedFg).toBeCloseTo(1.0094, 3)
    expect(d.gRange).toEqual([1, 1.07])
  })

  it('no temperatures: no temperature panel', () => {
    const d = chartData({ ...base, readings: [reading({ temp_f: null })], unit: 'plato' })
    expect(d.tRange).toBeNull()
  })

  it('ranges and ticks', () => {
    expect(niceRange([], 0, 16, 2)).toEqual([0, 16])
    expect(niceRange([18.3, -1], 0, 16, 2)).toEqual([-2, 20])
    expect(ticks([0, 16], 4)).toEqual([0, 4, 8, 12, 16])
    expect(ticks([1, 1.02], 0.01)).toEqual([1, 1.01, 1.02])
  })
})

describe('DEV fix 4 (gap 13): axis steps from the span and the height', () => {
  // The chart's panel heights: temperature 70 (desktop) / 56 (phone), gravity 150 / 120.
  const gapOf = (range: [number, number], step: number, px: number) => (px * step) / (range[1] - range[0])

  it('a crash, readings 36–66 °F (range 30–75): no labels closer than TICK_GAP at either height', () => {
    // As chartData makes it: 5° beyond the readings, on 5s.
    const range = niceRange([66, 36], 36 - 5, 66 + 5, 5)
    expect(range).toEqual([30, 75])
    expect(tempStep(range, 70)).toBe(10)
    expect(ticks(range, tempStep(range, 70))).toEqual([30, 40, 50, 60, 70])
    expect(tempStep(range, 56)).toBe(15)
    expect(ticks(range, tempStep(range, 56))).toEqual([30, 45, 60, 75])
    for (const px of [56, 70]) expect(gapOf(range, tempStep(range, px), px)).toBeGreaterThanOrEqual(TICK_GAP - 0.01)
  })

  it('a narrow span keeps the old 5° step', () => {
    expect(tempStep([60, 75], 56)).toBe(5)
    expect(tempStep([60, 75], 70)).toBe(5)
  })

  it('gravity: the usual ranges keep their steps; a wide one steps up', () => {
    expect(gravityStep('sg', [1, 1.06], 120)).toBe(0.01)
    expect(gravityStep('sg', [1, 1.03], 120)).toBe(0.005)
    expect(gravityStep('plato', [0, 16], 120)).toBe(4)
    expect(gravityStep('plato', [0, 12], 120)).toBe(2)
    // A big beer in SG: 1.000–1.120 over 120 px would be 10 px apart at 0.01.
    expect(gravityStep('sg', [1, 1.12], 120)).toBe(0.02)
    expect(gravityStep('plato', [0, 30], 120)).toBe(4)
    for (const [unit, range, px] of [['sg', [1, 1.12], 120], ['sg', [0.99, 1.1], 150], ['plato', [-2, 30], 120], ['plato', [0, 40], 120]] as const)
      expect(gapOf(range as [number, number], gravityStep(unit, range as [number, number], px), px)).toBeGreaterThanOrEqual(TICK_GAP - 0.01)
  })

  it('axisStep: the least step that fits, at least min; the largest when none does', () => {
    expect(axisStep(45, 56, [5, 10, 15], 5)).toBe(15)
    expect(axisStep(45, 56, [5, 10, 15], 20)).toBe(20)
    expect(axisStep(1000, 56, [5, 10, 15], 5)).toBe(15)
    expect(axisStep(0, 56, [5, 10], 5)).toBe(5)
  })
})

describe('an added line (lead decision 3_1 #2)', () => {
  const line = { unit: 'lb', per_turn: [{ turn: 1, amount: '1.5' }, { turn: 2, amount: '1.5' }], added: { id: 3, amount: '1' }, recipe: true }
  it('says the recipe part and the added part', () => {
    expect(addedText(line)).toBe('2 turns × 1.5 lb + 1 lb added')
    expect(addedText({ ...line, per_turn: [{ turn: 1, amount: '3' }] })).toBe('+ 1 lb added')
    expect(addedText({ ...line, per_turn: [], recipe: false })).toBe('Added to this batch')
    expect(addedText({ ...line, added: null })).toBe('')
  })
  it('Remove takes only the added part on a recipe line', () => {
    expect(removeLabel(line)).toBe('Remove the 1 lb added')
    expect(removeLabel({ ...line, recipe: false })).toBe('Remove from this batch')
    expect(removeLabel({ ...line, added: null })).toBe('Remove from this batch')
  })
})

describe('the chart step labels (lead decisions 3_2 #2)', () => {
  const plot = { left: 40, right: 296 }
  const extent = (l: { x: number; anchor: 'start' | 'end' }, name: string) => (l.anchor === 'start' ? [l.x, l.x + labelWidth(name)] : [l.x - labelWidth(name), l.x])

  it('never overlaps two labels in a row, at any width', () => {
    const names = ['FDH', 'Set temp - 48°', 'Gravity check', 'Crash', 'Set temp - 34°']
    for (const right of [296, 646, 696]) {
      for (const gap of [4, 12, 30, 60]) {
        const marks = names.map((name, i) => ({ x: 60 + i * gap, name }))
        const out = placeStepLabels(marks, { left: 40, right })
        for (const a of out)
          for (const b of out) {
            if (a === b || a.row !== b.row) continue
            const [al, ar] = extent(a, names[a.index])
            const [bl, br] = extent(b, names[b.index])
            expect(al < br && ar > bl).toBe(false)
          }
      }
    }
  })

  it('puts a near-edge label left of its mark, and staggers then skips crowded ones', () => {
    // The 360 px case: FDH just left of a Set temp near the right edge.
    const out = placeStepLabels(
      [
        { x: 250, name: 'FDH' },
        { x: 262, name: 'Set temp - 48°' },
      ],
      plot,
    )
    expect(out).toHaveLength(2)
    expect(out.find((l) => l.index === 1)!.anchor).toBe('end')
    expect(new Set(out.map((l) => l.row)).size).toBe(2)
    const crowded = placeStepLabels([0, 1, 2, 3].map((i) => ({ x: 100 + i, name: 'Set temp - 48°' })), plot)
    expect(crowded.map((l) => l.index)).toEqual([0, 1])
  })

  it('labels every step when there is room', () => {
    const out = placeStepLabels(
      [
        { x: 100, name: 'FDH' },
        { x: 300, name: 'Crash' },
      ],
      { left: 46, right: 596 },
    )
    expect(out.map((l) => [l.index, l.row, l.anchor])).toEqual([
      [0, 0, 'start'],
      [1, 0, 'start'],
    ])
  })
})

describe('knockouts by their time (D69 Stop 5, Dialogs panel 9)', () => {
  it('#61: turn 3 knocked out the next day sits between the readings; Day 1, "12/16 10:40"', () => {
    const k = (turn: number, date: string, time: string) => ({ turn, brew_date: date, date, time, og: 15, og_measured: true, volume: 15 })
    const rows = tableRows(
      [reading({ id: 1, date: '2026-12-16', time: '08:00' }), reading({ id: 2, date: '2026-12-16', time: '16:00' })],
      [k(1, '2026-12-15', '09:05'), k(2, '2026-12-15', '11:52'), k(3, '2026-12-16', '10:40')],
    )
    expect(rows.map((r) => (r.kind === 'reading' ? `r${r.reading.id}` : `k${r.knockout.turn}`))).toEqual(['r2', 'k3', 'r1', 'k2', 'k1'])
    const t3 = k(3, '2026-12-16', '10:40')
    expect([knockoutDay(t3, '2026-12-15'), knockoutWhen(t3)]).toEqual([1, '12/16 10:40'])
    expect(knockoutWhen({ ...t3, date: null, time: null })).toBe('12/16')
  })
})

describe('the FG box ABV now line (lead decisions 5_2 #2)', () => {
  it('says the ABV now only when it differs from the stored one', () => {
    expect(abvNowText({ abv: '6.9', abv_now: 6.8 })).toBe('ABV now 6.8 % · Change… to update')
    expect(abvNowText({ abv: '6.9', abv_now: 6.8 }, false)).toBe('ABV now 6.8 %')
    expect(abvNowText({ abv: '6.9', abv_now: null })).toBeNull()
    expect(abvNowText({ abv: '6.9', abv_now: 6.9 })).toBeNull()
    expect(abvNowText(null)).toBeNull()
  })
})

describe('one rounding for a stored FG (D69 QA fix 1, GAP 4)', () => {
  it('SG 3 places and °P 1 place, half up, whatever the float; as typed in the typed unit', async () => {
    const { fixedHalfUp, plato, sg } = await import('../../../lib/gravity')
    const p = plato(1.0115)
    // The preview read 1.011 (toFixed on 1.01149…); Targets and the list 1.012.
    expect(gravityNumber({ plato: p }, 'sg')).toBe('1.012')
    expect(gravityNumber({ plato: p, typed_unit: 'sg', typed_text: '1.0115' }, 'sg')).toBe('1.0115')
    expect(fixedHalfUp(sg(p), 3)).toBe('1.012')
    expect(fixedHalfUp(2.25, 1)).toBe('2.3')
    expect(fixedHalfUp(1.0005, 3)).toBe('1.001')
    expect(fixedHalfUp(-0.05, 1)).toBe('-0.1')
  })
})

describe('a reading above the eOG (D69 QA fix 1, GAP 5)', () => {
  it('asks, and gives no ABV or attenuation rather than a negative one', () => {
    expect(aboveEog(14.5, 40)).toBe(true)
    expect(aboveEog(14.5, 14.5)).toBe(false)
    expect(aboveEog(null, 40)).toBe(false)
    expect(abv(14.5, 40)).toBeNull()
    expect(attenuation(14.5, 40)).toBeNull()
    expect(liveLine(14.5, 40)).toBe('')
    expect(abv(14.5, 3)).not.toBeNull()
  })
})

// D73 Stop 0, task 7248: the chart's hover and tap pick the dot nearest the
// pointer (across and up, in screen px), and its tooltip names that reading.
describe('the chart pick (7248)', () => {
  const dot = (key: string, cx: number, cy: number, x = 3.4, seq = Number(key.slice(1))) => ({ key, x, seq, cx, cy })
  // Three readings on one day (the same x), at different heights; each also has a temperature dot lower down.
  const day = [dot('r1', 100, 40), dot('r1', 100, 200), dot('r2', 100, 60), dot('r2', 100, 210), dot('r3', 100, 80), dot('r3', 100, 220)]

  it('picks by distance across and up, so dots on one day are told apart', () => {
    expect(nearestDot(day, { x: 100, y: 41 })?.key).toBe('r1')
    expect(nearestDot(day, { x: 104, y: 58 })?.key).toBe('r2')
    expect(nearestDot(day, { x: 96, y: 83 })?.key).toBe('r3')
  })

  it('either of a reading’s dots picks it, gravity or temperature', () => {
    expect(nearestDot(day, { x: 100, y: 199 })?.key).toBe('r1')
    expect(nearestDot(day, { x: 101, y: 221 })?.key).toBe('r3')
  })

  it('keeps about the old reach (28 px); outside it, nothing', () => {
    expect(CHART_REACH).toBe(28)
    expect(nearestDot([dot('r1', 100, 100)], { x: 127, y: 100 })?.key).toBe('r1')
    expect(nearestDot([dot('r1', 100, 100)], { x: 119, y: 119 })?.key).toBe('r1')
    expect(nearestDot([dot('r1', 100, 100)], { x: 120, y: 120 })).toBeNull()
    expect(nearestDot([dot('r1', 100, 100)], { x: 100, y: 129 })).toBeNull()
    expect(nearestDot([], { x: 0, y: 0 })).toBeNull()
  })

  it('two dots in the same place: the later reading, every time, in either order', () => {
    const a = dot('r7', 50, 50)
    const b = dot('r9', 50, 50)
    expect(nearestDot([a, b], { x: 52, y: 51 })?.key).toBe('r9')
    expect(nearestDot([b, a], { x: 52, y: 51 })?.key).toBe('r9')
    // A later day wins over a later id; a reading over a knockout in the same place.
    expect(nearestDot([dot('r9', 50, 50, 2), dot('r3', 50, 50, 2.5)], { x: 50, y: 50 })?.key).toBe('r3')
    expect(nearestDot([dot('r2', 50, 50, 0), dot('k1', 50, 50, 0, 1 - 1e6)], { x: 50, y: 50 })?.key).toBe('r2')
  })

  it('the tooltip: day and time, gravity in the viewer’s unit, temperature, ABV; a missing value left out', () => {
    const base = {
      knockouts: [{ turn: 1, brew_date: '2026-12-15', og: 15.2, og_measured: true, volume: 30 }],
      steps: [],
      brewedOn: '2026-12-15',
      today: '2026-12-23',
      expectedFg: null,
      eog: 15.6,
    }
    const r = reading({ id: 4, date: '2026-12-18', time: '09:12', gravity_plato: '6.0', typed_text: '6.0', temp_f: '66', abv: 5.1 })
    const noTemp = reading({ id: 5, date: '2026-12-18', time: '10:00', temp_f: null, abv: null })
    const tempOnly = reading({ id: 6, date: '2026-12-18', time: '11:30', gravity_plato: null, typed_text: null, typed_unit: null, abv: null })
    const d = chartData({ ...base, readings: [r, noTemp, tempOnly], unit: 'plato' })
    const tip = (key: string) => chartTip(d.points.find((p) => p.key === key)!)
    expect(tip('r4')).toEqual({ title: 'Day 3 · 09:12 · Reading', values: '6.0 °P · 66°F · 5.1 % ABV' })
    expect(tip('r5')).toEqual({ title: 'Day 3 · 10:00 · Reading', values: '3.0 °P' })
    expect(tip('r6')).toEqual({ title: 'Day 3 · 11:30 · Reading', values: '70°F' })
    // An untimed knockout: no time.
    expect(tip('k1')).toEqual({ title: 'Day 0 · Turn 1 knockout', values: '15.2 °P' })
    // In SG for an SG viewer.
    const sg = chartData({ ...base, readings: [r], unit: 'sg' })
    expect(chartTip(sg.points.find((p) => p.key === 'r4')!).values).toMatch(/^1\.02\d SG · 66°F · 5\.1 % ABV$/)
  })

  it('the tooltip stays inside the chart: centred, below a dot in the top half, above one in the bottom half', () => {
    const box = { w: 120, h: 40, boxW: 288, boxH: 215 }
    expect(tipPlace({ ...box, dotX: 150, dotY: 50 })).toEqual({ left: 90, top: 62 })
    expect(tipPlace({ ...box, dotX: 150, dotY: 180 })).toEqual({ left: 90, top: 128 })
    // At the edges: kept in.
    expect(tipPlace({ ...box, dotX: 5, dotY: 50 }).left).toBe(0)
    expect(tipPlace({ ...box, dotX: 285, dotY: 50 }).left).toBe(168)
    expect(tipPlace({ ...box, dotX: 150, dotY: 210 }).top).toBe(158)
    // Wider than the box: from its left edge.
    expect(tipPlace({ ...box, w: 300, dotX: 150, dotY: 50 }).left).toBe(0)
  })
})
