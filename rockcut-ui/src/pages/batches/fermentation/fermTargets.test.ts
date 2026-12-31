import { describe, expect, it } from 'vitest'
import type { FermBatchTargets, FermOgLedger, FermReading, FermScreen } from '../../../lib/fermentation'
import { eogNote, fermTargetRows, fermTargetsLine, ogLedgerLines, ogNote, turnsText } from './fermTargets'

// D69 Stop 5 (§4.2, §7): Targets "This batch" and the OG ledger's rows,
// from the mock's #57 (dextrose on day 6) and #61 (turn 3 the next day).

const batchRow = (o: Partial<FermBatchTargets> = {}): FermBatchTargets => ({
  og: 15.2,
  eog: 15.6,
  fg: 3.0,
  abv: 6.9,
  ibu: 64.1,
  volume: 29.6,
  og_measured: true,
  og_turns: [1, 2],
  eog_additions: [{ name: 'Dextrose', day: 6, amount: '40', unit: 'lb' }],
  fg_latest: true,
  abv_source: 'latest',
  ...o,
})

const ledger61: FermOgLedger = {
  og: 15.0,
  eog: 15.0,
  volume: 44.6,
  turns: [1, 2, 3],
  measured: true,
  additions: [],
  rows: [
    { kind: 'turn', turn: 1, at: '2026-12-15T16:05:00Z', date: '2026-12-15', time: '09:05', plato: 15.3, volume: 14.8, extract: 621.6 },
    { kind: 'turn', turn: 2, at: '2026-12-15T18:52:00Z', date: '2026-12-15', time: '11:52', plato: 15.1, volume: 14.8, extract: 612.9 },
    { kind: 'turn', turn: 3, at: '2026-12-16T17:40:00Z', date: '2026-12-16', time: '10:40', plato: 14.6, volume: 15.0, extract: 600.2 },
  ],
  blend: { plato: 15.0, volume: 44.6, extract: 1834.7, turns: 3 },
  eog_row: null,
  timeline: [],
}

const screen = (b: FermBatchTargets, o: Partial<FermScreen> = {}): FermScreen =>
  ({
    batch: { brand: 'Crusher', recipe: 'Crusher 1.0' },
    targets: { brand: { og: null, eog: 15.8, fg: null, abv: 7.0, ibu: 65, volume: null }, recipe: { og: 15.0, eog: 15.4, fg: 2.4, abv: 7.0, ibu: 63.5, volume: 30 }, batch: b },
    readings: [{ gravity_plato: '3.0' } as FermReading],
    ...o,
  }) as unknown as FermScreen

describe('This batch (§4.2)', () => {
  it('OG: "measured" for one turn, "turns 1–3" for more', () => {
    expect(ogNote(batchRow({ og_turns: [1] }))).toBe('measured')
    expect(ogNote(batchRow({ og_turns: [1, 2] }))).toBe('turns 1–2')
    expect(ogNote(batchRow({ og_turns: [3, 1, 2] }))).toBe('turns 1–3')
    expect(turnsText([1, 3])).toBe('turns 1, 3')
    expect(ogNote(batchRow({ og: null }))).toBeNull()
  })

  it('eOG: "+ dextrose day 6" when an addition raised it, nothing otherwise', () => {
    expect(eogNote(batchRow())).toBe('+ dextrose day 6')
    expect(eogNote(batchRow({ eog_additions: [] }))).toBeNull()
    expect(eogNote(batchRow({ eog_additions: [{ name: 'Dextrose', day: 6, amount: '40', unit: 'lb' }, { name: 'Strawberry', day: 8, amount: '50', unit: 'lb' }] }))).toBe('+ dextrose day 6, + strawberry day 8')
  })

  it('the row: OG, eOG, FG "latest · FG not set", ABV "on latest", volume; °P or SG', () => {
    const cells = fermTargetRows(screen(batchRow({ og_turns: [1] })), 'plato')[2].cells
    expect([cells.og.text, cells.og.note]).toEqual(['15.2 °P', 'measured'])
    expect([cells.eog.text, cells.eog.note]).toEqual(['15.6 °P', '+ dextrose day 6'])
    expect([cells.fg.text, cells.fg.note]).toEqual(['3.0 °P', 'latest · FG not set'])
    expect([cells.abv.text, cells.abv.note]).toEqual(['6.9 %', 'on latest'])
    expect(cells.volume.text).toBe('29.6 bbl')

    const set = fermTargetRows(screen(batchRow({ fg: 2.5, abv: 7.1, fg_latest: false, abv_source: 'calculated' })), 'sg')[2].cells
    expect([set.fg.text, set.fg.note, set.abv.note]).toEqual(['1.010', null, null])
    expect(set.og.text).toBe('1.062')

    const none = fermTargetRows(screen(batchRow({ og: null, eog: null, fg: null, abv: null, og_turns: [], eog_additions: [], fg_latest: false, abv_source: null })), 'plato')[2].cells
    expect([none.og.text, none.og.note, none.eog.note, none.fg.note, none.abv.text]).toEqual(['—', null, null, 'FG not set', '—'])
  })

  it('closed: the mock\'s line', () => {
    expect(fermTargetsLine(screen(batchRow()), 'plato')).toBe('OG 15.2 °P · eOG 15.6 °P (with 40 lb dextrose) · now 3.0 °P · expected FG 2.4 °P · ABV 6.9 % (on latest) · 29.6 bbl')
    expect(fermTargetsLine(screen(batchRow({ eog_additions: [] }), { readings: [] }), 'plato')).toBe('OG 15.2 °P · eOG 15.6 °P · expected FG 2.4 °P · ABV 6.9 % (on latest) · 29.6 bbl')
  })
})

describe('the OG ledger (§7, Dialogs panel 9)', () => {
  it('#61: each knockout, then Blended', () => {
    const lines = ogLedgerLines(ledger61, 'plato')
    expect(lines.map((l) => [l.label, l.when, l.gravity, l.volume, l.extract])).toEqual([
      ['Turn 1 knockout', '12/15 09:05', '15.3 °P', '14.8 bbl', '622 lb'],
      ['Turn 2 knockout', '12/15 11:52', '15.1 °P', '14.8 bbl', '613 lb'],
      ['Turn 3 knockout', '12/16 10:40', '14.6 °P', '15 bbl', '600 lb'],
      ['Blended', '', '15.0 °P', '44.6 bbl', '1,835 lb'],
    ])
  })

  it('#57: the addition and an eOG row; SG', () => {
    const l: FermOgLedger = {
      ...ledger61,
      rows: [...ledger61.rows.slice(0, 2), { kind: 'addition', check_id: 9, name: 'Dextrose', day: 6, amount: '40', unit: 'lb', lb: 40, at: '2026-12-21T22:00:00Z', date: '2026-12-21', time: '15:00', extract: 36.52 }],
      blend: { plato: 15.2, volume: 29.6, extract: 1234.5, turns: 2 },
      eog_row: { plato: 15.6, extract: 1271, added_extract: 36.52, added_lb: 40 },
      volume: 29.6,
    }
    const lines = ogLedgerLines(l, 'sg')
    expect(lines[2]).toMatchObject({ label: 'Dextrose 40 lb', when: '12/21 15:00', gravity: '—', extract: '37 lb' })
    expect(lines.slice(-2).map((x) => [x.label, x.gravity])).toEqual([
      ['Blended', '1.062'],
      ['eOG', '1.064'],
    ])
  })
})

describe('DEV fix 3', () => {
  it('gap 1: a checked sugar or fruit with no extract set says it isn’t counted', () => {
    const none = [
      { check_id: 1, product_id: 7, kind: 'sugar' as const, name: 'Dextrose', day: 3, amount: '10', unit: 'lb' },
      { check_id: 2, product_id: 8, kind: 'fruit' as const, name: 'Raspberry Puree', day: 5, amount: '20', unit: 'lb' },
    ]
    expect(eogNote(batchRow({ eog_additions: [], eog_no_extract: none }))).toBe('dextrose day 3 not counted: no extract set, raspberry Puree day 5 not counted: no Brix set')
    expect(eogNote(batchRow({ eog_no_extract: [none[0]] }))).toBe('+ dextrose day 6 · dextrose day 3 not counted: no extract set')
    expect(fermTargetRows(screen(batchRow({ eog_additions: [], eog_no_extract: [none[0]] })), 'plato')[2].cells.eog.note).toBe('dextrose day 3 not counted: no extract set')
  })

  it('gap 11: the ABV cell and the closed line say "now" when the stored FG gives another ABV', () => {
    const fg = { abv: '6.3', abv_now: 6.4 } as FermScreen['fg']
    const s = screen(batchRow({ fg: 3.1, abv: 6.3, fg_latest: false, abv_source: 'calculated' }), { fg })
    const cells = fermTargetRows(s, 'plato')[2].cells
    expect([cells.abv.text, cells.abv.note]).toEqual(['6.3 %', 'now 6.4 %'])
    expect(fermTargetsLine(s, 'plato')).toContain('ABV 6.3 % (now 6.4 %)')
    const same = screen(batchRow({ fg: 3.1, abv: 6.3, fg_latest: false, abv_source: 'calculated' }), { fg: { abv: '6.3', abv_now: null } as FermScreen['fg'] })
    expect(fermTargetRows(same, 'plato')[2].cells.abv.note).toBeNull()
  })
})

describe('D73 §5.3: where the ABV came from', () => {
  const fg = { abv: '7.4', abv_now: 7.5 } as FermScreen['fg']
  const at = (b: Partial<FermBatchTargets>, o: Partial<FermScreen> = {}) => {
    const s = screen(batchRow(b), o)
    return [fermTargetRows(s, 'plato')[2].cells.abv.note, fermTargetsLine(s, 'plato').match(/ABV [^·]+/)![0].trim()]
  }
  it('recorded, with or without an FG: never "on latest", never "now"', () => {
    expect(at({ abv: 4.2, abv_source: 'recorded' })).toEqual(['recorded', 'ABV 4.2 % (recorded)'])
    expect(at({ abv: 4.2, abv_source: 'recorded', fg: 2.6, fg_latest: false }, { fg })).toEqual(['recorded', 'ABV 4.2 % (recorded)'])
  })
  it('typed before D69, with only a latest reading for the FG: nothing to say', () => {
    expect(at({ abv: 5.9, abv_source: 'calculated' })).toEqual([null, 'ABV 5.9 %'])
  })
  it('"now" only beside a calculated number', () => {
    expect(at({ abv: 7.4, abv_source: 'calculated', fg: 2.6, fg_latest: false }, { fg })).toEqual(['now 7.5 %', 'ABV 7.4 % (now 7.5 %)'])
    expect(at({ abv: null, abv_source: null, fg: 2.6, fg_latest: false }, { fg: { ...fg, abv: null } as FermScreen['fg'] })).toEqual([null, 'ABV —'])
  })
})
