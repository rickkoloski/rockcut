import { describe, expect, it } from 'vitest'
import { logText, type LogEntry, type PageFermentation } from '../../lib/batchPage'
import type { FermLine, FermStep } from '../../lib/fermentation'
import { actualAbvCell, attenuationCell, countsText, dueText, eogCell, fgCell, latestReadingText, listedAbvCell, nextText, ogCell, ogLabel, phaseText, sectionFgText, typedRows } from './batchFerm'

// D69 Stop 6 (spec §9; lead decisions 5_2 #1): the batch page's fermentation words.

type Section = Exclude<PageFermentation, { state: 'not_yet' }>

const step = (o: Partial<FermStep> = {}): FermStep => ({
  id: 1,
  name: 'FDH',
  type: 'FDH',
  full_name: 'Final dry hop',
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

const line = (name: string, amount: string, o: Partial<FermLine> = {}) =>
  ({ key: name, name, form: null, kind: 'dry_hop', amount, unit: 'lb', state: 'due', per_turn: [], added: null, recipe: true, ...o }) as unknown as FermLine

const section = (o: Partial<Section> = {}): Section => ({
  state: 'fermenting',
  phase: 'Diacetyl rest',
  day: 8,
  of_days: 21,
  latest_reading: { id: 1, date: '2026-12-22', time: '08:12', day: 7, gravity_plato: '3', typed_unit: 'plato', typed_text: '3.0', temp_f: '70', ph: null, abv: 6.9, attenuation: 81 },
  fg: null,
  expected_fg: 2.4,
  due_steps: [step()],
  due_lines: [line('Citra', '6', { step_id: 1 }), line('Mosaic', '4', { step_id: 1 }), line('El Dorado', '2', { step_id: 1 })],
  counts: { addition_days: 4, addition_days_done: 3, readings: 7, pitches: 2, plug_dumps: 2, plug_dumps_done: 2, harvests: 2, harvests_done: 0 },
  ...o,
})

describe('the Summary cells (§9)', () => {
  it('Phase with its day; "—" before brew day', () => {
    expect(phaseText('Diacetyl rest', 8)).toBe('Diacetyl rest · day 8')
    expect(phaseText('Diacetyl rest', 8, 21)).toBe('Diacetyl rest · day 8 of 21')
    expect(phaseText(null, 3)).toBe('day 3')
    expect(phaseText(null, null)).toBe('—')
    expect(phaseText('Brewing', -2)).toBe('Brewing')
  })

  it('OG from the ledger, "—" when unknown (the reason shows under it); blended label', () => {
    expect(ogCell({ og: 15.2 }, 'plato')).toBe('15.2 °P')
    expect(ogCell({ og: 15.2 }, 'sg')).toMatch(/^1\.06\d SG$/)
    expect(ogCell({ og: null }, 'plato')).toBe('—')
    expect(ogLabel({ blended_turns: 2 })).toBe('OG (2 turns blended)')
    expect(ogLabel({ blended_turns: 1 })).toBe('OG')
  })

  it('eOG with what raised it', () => {
    expect(eogCell({ eog: 15.6, eog_additions: [{ name: 'Dextrose', day: 6, amount: 40, unit: 'lb' }] }, 'plato')).toEqual({ value: '15.6 °P', note: '+ dextrose day 6' })
    expect(eogCell({ eog: 15.2, eog_additions: [] }, 'plato')).toEqual({ value: '15.2 °P', note: null })
    expect(eogCell({ eog: null }, 'plato').value).toBe('—')
  })

  it('FG from Set FG; else "Not set · latest"; ABV and attenuation "on latest"', () => {
    expect(fgCell({ fg: 2.9, fg_typed_unit: 'plato', fg_typed_text: '2.9', fg_latest: false }, 'plato')).toEqual({ value: '2.9 °P', note: null })
    expect(fgCell({ fg: 3, fg_typed_unit: 'plato', fg_typed_text: '3.0', fg_latest: true }, 'plato')).toEqual({ value: 'Not set', note: '· latest 3.0 °P' })
    expect(fgCell({ fg: null, fg_latest: false }, 'plato').value).toBe('Not set')
    expect(actualAbvCell({ abv: 6.9, abv_source: 'latest' })).toEqual({ value: '6.9 %', note: 'on latest' })
    expect(attenuationCell({ attenuation: 81, fg_latest: true })).toEqual({ value: '81 %', note: 'on latest' })
    expect(attenuationCell({ attenuation: null, fg_latest: true }).value).toBe('—')
  })

  // QA fix 2 (GAP 18): a typed FG shows as typed only in the FG box; the Summary rounds it (SG 3 dp, °P 1).
  it('QA fix 2: a typed FG is rounded in the Summary', async () => {
    const { plato } = await import('../../lib/gravity')
    const typed = { fg: plato(1.0115), fg_typed_unit: 'sg' as const, fg_typed_text: '1.0115', fg_latest: false }
    expect(fgCell(typed, 'sg')).toEqual({ value: '1.012 SG', note: null })
    expect(fgCell({ fg: 2.95, fg_typed_unit: 'plato', fg_typed_text: '2.95', fg_latest: false }, 'plato')).toEqual({ value: '3.0 °P', note: null })
  })

  // QA fix 2: ABV one way everywhere: one decimal ("6.0 %").
  it('QA fix 2: ABV with one decimal, attenuation whole', async () => {
    const { abvText } = await import('../../lib/gravity')
    expect(actualAbvCell({ abv: 6, abv_source: 'calculated' }).value).toBe('6.0 %')
    expect(abvText(6)).toBe('6.0 %')
    expect(abvText('6.45')).toBe('6.5 %')
    expect(abvText(null)).toBe('—')
    expect(attenuationCell({ attenuation: 81, fg_latest: false })).toEqual({ value: '81 %', note: null })
  })

  it('D73: Actual ABV says where it came from; Listed ABV has the API’s words', () => {
    expect(actualAbvCell({ abv: 4.2, abv_source: 'recorded' })).toEqual({ value: '4.2 %', note: 'Recorded' })
    expect(actualAbvCell({ abv: 5.5, abv_source: 'calculated' })).toEqual({ value: '5.5 %', note: 'Calculated' })
    expect(actualAbvCell({ abv: null, abv_source: null })).toEqual({ value: '—', note: null })
    const flag = 'Actual is 0.5 over target. Listed at 5.2%.'
    const accepted = 'Listed is 0.5 from the actual. Jake Brewer chose this.'
    expect(listedAbvCell({ listed_abv: 5.2, listed_abv_flag: flag })).toEqual({ value: '5.2 %', note: flag, flagged: true })
    expect(listedAbvCell({ listed_abv: 5, listed_abv_flag: null, listed_abv_accepted_text: accepted })).toEqual({ value: '5.0 %', note: accepted, flagged: false })
    expect(listedAbvCell({ listed_abv: 5 })).toEqual({ value: '5.0 %', note: null, flagged: false })
    expect(listedAbvCell({ listed_abv: null, listed_abv_text: 'Not set' }).value).toBe('Not set')
    // A dumped batch, or the parent of a split.
    expect(listedAbvCell({ listed_abv: null, listed_abv_text: null }).value).toBe('—')
  })

  it('Next: today’s steps, then the next one', () => {
    expect(
      nextText([
        { name: 'FDH', due_on: '2026-12-23', today: true },
        { name: 'Crash', due_on: '2026-12-26', today: false },
      ]),
    ).toBe('FDH today · Crash Sat 12/26')
    expect(nextText([])).toBe('—')
  })
})

describe('the Fermentation section (§9, the mock)', () => {
  it('the latest reading, the FG and what is due (red when due)', () => {
    const s = section()
    expect(latestReadingText(s.latest_reading, 'plato', '2026-12-23')).toBe('3.0 °P · 70°F · yesterday 08:12')
    expect(latestReadingText(s.latest_reading, 'plato', '2026-12-25')).toBe('3.0 °P · 70°F · 12/22 08:12')
    expect(latestReadingText(null, 'plato', '2026-12-25')).toBe('None yet')
    expect(sectionFgText(s, 'plato')).toBe('Not set · expected 2.4 °P')
    expect(sectionFgText({ fg: { plato: '2.9', typed_unit: 'plato', typed_text: '2.9', abv: '6.9', date: '2026-12-24' } as Section['fg'], expected_fg: 2.4 }, 'plato')).toBe('2.9 °P · 6.9 % ABV · set 12/24')
    expect(sectionFgText({ fg: { plato: '2.9', typed_unit: 'plato', typed_text: '2.9', abv: '7.4', date: '2026-12-24' } as Section['fg'], expected_fg: 2.4 }, 'plato', true)).toBe('2.9 °P · calculated 7.4 % ABV · set 12/24')
    expect(dueText(s)).toEqual({ text: 'FDH today: 3 hops · 12 lb', due: true })
    expect(dueText(section({ due_steps: [step({ state: 'overdue', name: 'Rouse' })], due_lines: [] }))).toEqual({ text: 'Rouse overdue', due: true })
    expect(dueText(section({ due_steps: [], due_lines: [] }))).toEqual({ text: 'Nothing due today', due: false })
    expect(dueText(section({ state: 'packaged' }))).toBeNull()
    // QA fix 1: another step's lines aren't credited to the Gravity check.
    const amylo = (n: string) => line(n, '1', { kind: 'other', step_id: 9 })
    expect(dueText(section({ due_steps: [step({ id: 2, name: 'Gravity check', type: 'Gravity check', full_name: 'Gravity check', behavior: 'gravity_check' })], due_lines: [amylo('A'), amylo('B'), amylo('C'), amylo('D')] }))?.text).toBe(
      'Gravity check today · 4 additions · 4 lb due',
    )
  })

  it('one line of counts per stage', () => {
    expect(countsText(section().counts)).toBe('3 of 4 addition days done · 7 readings · 2 pitches · 2 plug dumps · 2 harvests due')
    expect(countsText({ addition_days: 0, addition_days_done: 0, readings: 1, pitches: 1, plug_dumps: 1, plug_dumps_done: 0, harvests: 0, harvests_done: 0 })).toBe('1 reading · 1 pitch · 1 plug dump due')
  })
})

describe('typed before D69 (L16)', () => {
  it('only the values set, in the old dialog order, read-only', () => {
    expect(typedRows({ ferm_temp: '66', actual_fg: '1.012', ferm_start_date: '2026-11-02' })).toEqual([
      ['Actual FG', '1.012'],
      ['Ferm Start Date', 'Mon 11/2'],
      ['Ferm Temp', '66°F'],
    ])
    expect(typedRows({})).toEqual([])
    expect(typedRows(undefined)).toEqual([])
  })
})

describe('the batch page Log says what the Log stage says (L19)', () => {
  const entry = (o: Partial<LogEntry>): LogEntry => ({ source: 'batch', id: 1, at: '', turn: null, kind: 'ferm_reading_added', payload: {}, text: 'Reading: 3.0 °P, 70°F', text_sg: 'Reading: 1.012 SG, 70°F', gravity: null, temperature: null, ph: null, by: null, device: null, date: null, time: null, ...o })
  it('a fermentation entry is its sentence, gravities in the viewer’s unit', () => {
    expect(logText(entry({}))).toBe('Reading: 3.0 °P, 70°F')
    expect(logText(entry({}), 'sg')).toBe('Reading: 1.012 SG, 70°F')
    expect(logText(entry({ source: 'step', kind: 'step_checked', text: 'Checked off Crash', text_sg: null }), 'sg')).toBe('Checked off Crash')
    expect(logText(entry({ source: 'ledger', kind: 'eog_changed', text: 'eOG 15.2 → 15.6 °P · Dextrose day 6', text_sg: 'eOG 1.062 → 1.064 SG · Dextrose day 6' }), 'sg')).toBe('eOG 1.062 → 1.064 SG · Dextrose day 6')
  })
})

describe('DEV fix 3 (gap 1)', () => {
  it('the Summary eOG says what isn’t counted', () => {
    const none = [{ check_id: 1, product_id: 7, kind: 'sugar' as const, name: 'Molasses', day: 3, amount: '10', unit: 'lb' }]
    expect(eogCell({ eog: 15.2, eog_additions: [], eog_no_extract: none }, 'plato')).toEqual({ value: '15.2 °P', note: 'molasses day 3 not counted: no extract set' })
  })
})
