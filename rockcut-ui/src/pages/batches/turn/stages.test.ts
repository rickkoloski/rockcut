import { describe, expect, it } from 'vitest'
import type { ReadingRow, TurnCheck, TurnLine, TurnReading, TurnSalt, TurnScreen } from '../../../lib/brewDay'
import { ADD_PRESETS, KETTLE_TEMP_LABEL, buildStages, defaultOpen, keptOnMove, openNow, stagesStorageKey, type StageId } from './stages'

// D72 Stop 1 (spec §4.3, L2, L3): which lines and readings go in which stage,
// the chips, the summaries and the open rules. Made-up data only.

const check = (over: Partial<TurnCheck> = {}): TurnCheck => ({
  id: 1,
  amount: '10',
  unit: 'lb',
  source_needed: 'none',
  salt_timing: null,
  checked_at: '2026-12-22T16:00:00Z',
  time: '09:00',
  by: { id: 1, name: 'Test Brewer' },
  device: null,
  lock_version: 1,
  lots: [],
  ...over,
})

let ids = 0
const line = (group: TurnLine['group'], name: string, over: Partial<TurnLine> = {}): TurnLine => {
  ids += 1
  return {
    key: `line:${ids}`,
    id: ids,
    version_line_id: null,
    group,
    section: group === 'mash' ? 'grist' : 'hop_brew_day',
    use: group === 'mash' ? 'mash' : group,
    minutes: null,
    day: null,
    name,
    item: null,
    product_id: null,
    ingredient_id: null,
    form: null,
    unit: 'lb',
    planned: '10',
    amount_text: '10',
    skipped: false,
    added_on_brew_day: false,
    overridden: [],
    preferred_lot_id: null,
    expected_lot_id: null,
    pack_size: null,
    pack_name: null,
    bittering: false,
    check: null,
    ...over,
  }
}

const salt = (part: TurnSalt['salt_part'], name: string, c: TurnCheck | null = null): TurnSalt => ({ key: `salt:${name}:${part}`, salt_id: 1, salt_part: part, name, item: 'product:1', unit: 'g', planned: '5', check: c })

const row = (key: string, section: ReadingRow['section'], label = key): ReadingRow => ({ key, kind: 'time', unit: 'time', label, section, target: null, target_sg: null })

const reading = (key: string, time: string): TurnReading => ({ key, value: null, at: '2026-12-22T16:00:00Z', time, unit: 'time', entered_at: '2026-12-22T16:00:00Z', by: null, device: null, lock_version: 1 })

const ROWS: ReadingRow[] = [
  row('mash_in', 'mash', 'Mash-in'),
  row('strike_temp', 'mash'),
  row('vorlauf', 'mash', 'Vorlauf'),
  row('lauter_start', 'mash'),
  row('lauter_end', 'mash'),
  row('kettle_temp', 'mash', 'Kettle temp'),
  row('fill_3_grant_ph', 'kettle_fill'),
  row('fill_3_kettle_ph', 'kettle_fill'),
  row('boil', 'boil', 'Boil'),
  row('preboil_gravity', 'boil'),
  row('flame_out', 'flame_out'),
  row('whirlpool', 'whirlpool'),
  row('knockout_start', 'knockout'),
  row('pitch', 'pitch'),
]

function screen(over: { status?: TurnScreen['turn']['status']; lines?: TurnLine[]; salts?: TurnSalt[]; readings?: Record<string, TurnReading>; history?: TurnScreen['history']; notes?: string | null } = {}): TurnScreen {
  return {
    batch: { id: 1, label: '#1', number: '1', brand: '[TEST] Brand', status: 'brewing', turns: 2, packaged: false, no_brew_record: false, lock_version: 1 },
    turn: {
      id: 1,
      number: 1,
      of: 2,
      day: 0,
      status: over.status ?? 'in_progress',
      brew_date: '2026-12-22',
      started_at: null,
      started_by: null,
      finished_at: null,
      finished_by: null,
      holder: null,
      lock_version: 1,
      recipe_version_id: 1,
      recipe_label: '[TEST] Recipe 1.0',
      own_recipe: false,
      fixed: false,
      recipe_less: false,
    },
    editable: true,
    lines: over.lines ?? [],
    salts: over.salts ?? [],
    lots: {},
    check_off: null,
    history: over.history ?? [],
    viewer: { id: 1, device: false },
    readings: over.readings ?? {},
    rows: ROWS,
    targets: null,
    ledger: null,
    hops: null,
    swap: null,
    sugar: null,
    bittering_default: null,
    batch_ibu: null,
    notes: over.notes ?? null,
  }
}

const byId = (s: TurnScreen) => Object.fromEntries(buildStages(s).map((x) => [x.id, x]))

describe('buildStages: order and content', () => {
  it('orders the stages Turn log, Mash, Lauter, Boil, Post Boil, Notes, Later', () => {
    const s = screen({ lines: [line('mash', 'Grain A'), line('later', 'Dry hop A', { day: 5 })] })
    expect(buildStages(s).map((x) => x.name)).toEqual(['Turn log', 'Mash', 'Lauter', 'Boil', 'Post Boil', 'Notes', 'After brew day'])
  })

  it('leaves Later out when nothing comes after brew day', () => {
    expect(buildStages(screen()).map((x) => x.id)).not.toContain('later')
  })

  it('splits the mash readings at Vorlauf: Mash keeps mash-in and strike, Lauter the rest; the kettle fill rows close Lauter', () => {
    const st = byId(screen())
    expect(st.mash.blocks[0].readings.map((r) => r.key)).toEqual(['mash_in', 'strike_temp'])
    expect(st.lauter.blocks[0].readings.map((r) => r.key)).toEqual(['vorlauf', 'lauter_start', 'lauter_end', 'kettle_temp'])
    expect(st.lauter.fill.map((r) => r.key)).toEqual(['fill_3_grant_ph', 'fill_3_kettle_ph'])
  })

  it('labels the Lauter kettle_temp "Ending kettle temp (°F)" (decision 4)', () => {
    const kt = byId(screen()).lauter.blocks[0].readings.find((r) => r.key === 'kettle_temp')
    expect(kt?.label).toBe(KETTLE_TEMP_LABEL)
    expect(KETTLE_TEMP_LABEL).toBe('Ending kettle temp (°F)')
  })

  it('puts grist and mash salts in Mash, lauter salts in Lauter, boil lines in Boil (in boil order)', () => {
    const s = screen({
      lines: [line('mash', 'Grain A'), line('boil', 'Hop 10', { minutes: '10' }), line('boil', 'Hop 60', { minutes: '60' })],
      salts: [salt('mash', 'Salt M'), salt('lauter', 'Salt L')],
    })
    const st = byId(s)
    expect(st.mash.blocks[0].lines.map((l) => l.name)).toEqual(['Grain A'])
    expect(st.mash.blocks[0].salts.map((x) => x.name)).toEqual(['Salt M'])
    expect(st.lauter.blocks[0].salts.map((x) => x.name)).toEqual(['Salt L'])
    expect(st.boil.blocks[0].lines.map((l) => l.name)).toEqual(['Hop 60', 'Hop 10'])
    expect(st.boil.blocks[0].readings.map((r) => r.key)).toEqual(['boil', 'preboil_gravity'])
  })

  it('groups Post Boil under Flame out, Whirlpool and hop stand, Knockout and Pitch, with Whirlfloc and whirlpool hops', () => {
    const s = screen({ lines: [line('flame_out', 'Fining A', { unit: 'each' }), line('whirlpool', 'Hop W')] })
    const pb = byId(s).post_boil
    expect(pb.blocks.map((b) => b.title)).toEqual(['Flame out', 'Whirlpool and hop stand', 'Knockout', 'Pitch'])
    expect(pb.blocks[0].lines.map((l) => l.name)).toEqual(['Fining A'])
    expect(pb.blocks[1].lines.map((l) => l.name)).toEqual(['Hop W'])
    expect(pb.blocks.map((b) => b.readings.map((r) => r.key))).toEqual([['flame_out'], ['whirlpool'], ['knockout_start'], ['pitch']])
    expect(pb.pitch).toBe(true)
  })

  it('a turn with no salts: no salt anywhere', () => {
    expect(buildStages(screen()).flatMap((x) => x.blocks.flatMap((b) => b.salts))).toEqual([])
  })

  it('L3: kettle salts at kettle fill (or not checked yet) in Lauter, at flame out in Post Boil', () => {
    const s = screen({
      salts: [salt('kettle', 'Salt open'), salt('kettle', 'Salt fill', check({ salt_timing: 'kettle_fill' })), salt('kettle', 'Salt flame', check({ salt_timing: 'flame_out' }))],
    })
    const st = byId(s)
    expect(st.lauter.blocks[0].salts.map((x) => x.name)).toEqual(['Salt open', 'Salt fill'])
    expect(st.post_boil.blocks[0].salts.map((x) => x.name)).toEqual(['Salt flame'])
  })

  it('Stop 3: a salt added on brew day goes by its planned timing until checked; the check wins', () => {
    const added = (name: string, t: 'kettle_fill' | 'flame_out', c: TurnCheck | null = null): TurnSalt => ({ ...salt('kettle', name, c), added_on_brew_day: true, kettle_timing: t })
    const st = byId(screen({ salts: [added('Fill', 'kettle_fill'), added('Flame', 'flame_out'), added('Moved', 'flame_out', check({ salt_timing: 'kettle_fill' }))] }))
    expect(st.lauter.blocks[0].salts.map((x) => x.name)).toEqual(['Fill', 'Moved'])
    expect(st.post_boil.blocks[0].salts.map((x) => x.name)).toEqual(['Flame'])
  })

  it('Stop 3: Lauter adds a salt at kettle fill; Mash grist (Salt at mash); Post Boil hops (Salt at flame out)', () => {
    expect(ADD_PRESETS.lauter).toMatchObject({ section: 'salt', saltTiming: 'kettle_fill', block: 'lauter' })
    expect(ADD_PRESETS.mash).toMatchObject({ section: 'grist', saltTiming: 'mash' })
    expect(ADD_PRESETS.post_boil).toMatchObject({ section: 'hop_brew_day', saltTiming: 'flame_out' })
  })

  it('Later lists dry hop and fermenter lines with their day', () => {
    const st = byId(screen({ lines: [line('later', 'Dry hop A', { day: 5, planned: '4' })] }))
    expect(st.later.later.map((l) => l.name)).toEqual(['Dry hop A'])
    expect(st.later.summary).toBe('Dry hop A · 4 lb · day 5')
  })

  it('skipped lines are left out', () => {
    expect(byId(screen({ lines: [line('mash', 'Skipped', { skipped: true })] })).mash.blocks[0].lines).toEqual([])
  })
})

describe('chips and summaries', () => {
  it('a turn not started: Mash is Up next, nothing else has a chip', () => {
    const chips = buildStages(screen({ status: 'not_started' })).map((x) => [x.id, x.chip])
    expect(chips).toEqual([
      ['log', null],
      ['mash', 'next'],
      ['lauter', null],
      ['boil', null],
      ['post_boil', null],
      ['notes', null],
    ])
  })

  it('in progress with nothing recorded: Mash is Now, Lauter Up next', () => {
    const st = byId(screen())
    expect([st.mash.chip, st.lauter.chip, st.boil.chip]).toEqual(['now', 'next', null])
  })

  it('in progress during the boil: Mash and Lauter Done (all in), Boil Now, Post Boil Up next', () => {
    const all = (...keys: string[]) => Object.fromEntries(keys.map((k) => [k, reading(k, '08:00')]))
    const st = byId(screen({ lines: [line('mash', 'Grain A', { check: check() })], readings: all('mash_in', 'strike_temp', 'vorlauf', 'lauter_start', 'lauter_end', 'kettle_temp', 'boil') }))
    expect([st.mash.chip, st.lauter.chip, st.boil.chip, st.post_boil.chip, st.notes.chip, st.log.chip]).toEqual(['done', 'done', 'now', 'next', null, null])
  })

  // D72 Stop 6a gap 2: QA saw "Mash … Done" and "Lauter kettle fill 0 of 28 readings · 10 readings not recorded · Done".
  it('a stage with lines or readings left is not Done, in progress or finished; the kettle-fill grid does not count', () => {
    const during = byId(screen({ lines: [line('mash', 'Grain A', { check: check() }), line('mash', 'Grain B')], readings: { mash_in: reading('mash_in', '07:02'), lauter_start: reading('lauter_start', '08:15'), boil: reading('boil', '09:48') } }))
    expect([during.mash.chip, during.lauter.chip, during.boil.chip]).toEqual([null, null, 'now'])
    const without = (...keys: string[]) => Object.fromEntries(ROWS.filter((r) => !keys.includes(r.key)).map((r) => [r.key, reading(r.key, '09:00')]))
    const st = byId(screen({ status: 'finished', readings: without('vorlauf', 'fill_3_grant_ph', 'fill_3_kettle_ph'), lines: [line('boil', 'Hop 60', { check: check() }), line('boil', 'Hop 10')] }))
    expect([st.mash.chip, st.lauter.chip, st.boil.chip, st.post_boil.chip]).toEqual(['done', null, null, 'done'])
    expect(st.lauter.tag).toBe('1 reading not recorded')
  })

  it('one line in: "the 1 line in", not "all 1 lines in"', () => {
    const s = screen({ lines: [line('mash', 'Grain A', { planned: '380', check: check({ amount: '380' }) })] })
    expect(byId(s).mash.summary).toBe('Grist 380 lb · the 1 line in')
    const two = screen({ lines: [line('mash', 'Grain A', { check: check() }), line('mash', 'Grain B', { check: check() })] })
    expect(byId(two).mash.summary).toContain('all 2 lines in')
  })

  it('Stop 5 (§4.5): a finished turn tags what a stage is missing; a turn in progress tags nothing', () => {
    const without = (...keys: string[]) => Object.fromEntries(ROWS.filter((r) => !keys.includes(r.key)).map((r) => [r.key, reading(r.key, '09:00')]))
    const noPitch = without('pitch')
    const s = screen({ status: 'finished', readings: noPitch, lines: [line('boil', 'Hop 60', { check: check() }), line('boil', 'Hop 10'), line('boil', 'Hop 5')] })
    const st = byId(s)
    expect(st.post_boil.tag).toBe('1 reading not recorded')
    expect(st.boil.tag).toBe('2 lines not checked off')
    expect([st.mash.tag, st.lauter.tag, st.log.tag, st.notes.tag]).toEqual([null, null, null, null])
    // The kettle-fill grid doesn't count (a cell per bbl, most never used); Lauter's own rows do.
    expect(byId(screen({ status: 'finished', readings: without('pitch', 'fill_3_grant_ph', 'fill_3_kettle_ph') })).lauter.tag).toBeNull()
    expect(byId(screen({ status: 'finished', readings: without('vorlauf', 'kettle_temp') })).lauter.tag).toBe('2 readings not recorded')
    expect(byId(screen({ status: 'in_progress', readings: noPitch })).post_boil.tag).toBeNull()
  })

  it('a finished turn with everything in: every brewing stage Done', () => {
    const st = byId(screen({ status: 'finished', readings: Object.fromEntries(ROWS.map((r) => [r.key, reading(r.key, '09:00')])) }))
    expect([st.mash.chip, st.lauter.chip, st.boil.chip, st.post_boil.chip]).toEqual(['done', 'done', 'done', 'done'])
  })

  it('Boil: "Started 09:48 · 2 of 3 additions left · flame out 10:48"', () => {
    const s = screen({
      lines: [line('boil', 'Hop 60', { minutes: '60', check: check() }), line('boil', 'Sugar', { minutes: '15' }), line('boil', 'Hop 10', { minutes: '10' })],
      readings: { boil: reading('boil', '09:48'), flame_out: reading('flame_out', '10:48') },
    })
    expect(byId(s).boil.summary).toBe('Started 09:48 · 2 of 3 additions left · flame out 10:48')
  })

  it('Mash: the grist total, what is left and mash-in', () => {
    const s = screen({ lines: [line('mash', 'Grain A', { planned: '380', check: check({ amount: '380' }) }), line('mash', 'Grain B', { planned: '20' })], readings: { mash_in: reading('mash_in', '07:02') } })
    expect(byId(s).mash.summary).toBe('Grist 400 lb · 1 of 2 lines left · mash-in 07:02')
  })

  it('Notes and Turn log summaries', () => {
    const s = screen({
      notes: 'First line\nsecond',
      history: [
        { id: 1, kind: 'start', payload: {}, text: 'Started turn 1', at: '2026-12-22T14:00:00Z', time: '07:00', by: null, device: null },
        { id: 2, kind: 'check', payload: {}, text: 'Checked Grain A', at: '2026-12-22T14:05:00Z', time: '07:05', by: null, device: null },
      ],
    })
    const st = byId(s)
    expect(st.notes.summary).toBe('First line')
    expect(st.log.summary).toBe('2 entries · last 07:05 · Checked Grain A')
    expect(st.log.events.map((e) => e.id)).toEqual([2, 1])
    expect(byId(screen()).notes.summary).toBe('No notes yet')
  })
})

describe('the open rules', () => {
  it('in progress: the Now stage; not started: Mash; finished: none', () => {
    const during = screen({ readings: { boil: reading('boil', '09:48') } })
    expect(defaultOpen(during, buildStages(during))).toEqual(['boil'])
    const before = screen({ status: 'not_started' })
    expect(defaultOpen(before, buildStages(before))).toEqual(['mash'])
    const after = screen({ status: 'finished' })
    expect(defaultOpen(after, buildStages(after))).toEqual([])
  })

  it("the person's opens and closes win over the default", () => {
    const open = openNow(['boil'], { boil: false, mash: true } as Partial<Record<StageId, boolean>>)
    expect([...open].sort()).toEqual(['mash'])
    expect([...openNow(['boil'], {})]).toEqual(['boil'])
  })

  it('is kept per person or device and turn', () => {
    expect(stagesStorageKey({ id: 3, device: false }, 9, 2)).toBe('rockcut:turn-stages:user:3:9:2')
    expect(stagesStorageKey({ id: 3, device: true }, 9, 2)).toBe('rockcut:turn-stages:device:3:9:2')
  })
})

describe('keptOnMove (D72 Stop 6b gap 9)', () => {
  it('keeps the stage that was Now open when Now moves on', () => {
    expect(keptOnMove('boil', 'post_boil', [])).toEqual(['boil'])
    expect(keptOnMove('mash', 'lauter', ['log'])).toEqual(['log', 'mash'])
  })
  it('changes nothing when Now stays, is new, or ends', () => {
    expect(keptOnMove('boil', 'boil', [])).toEqual([])
    expect(keptOnMove(null, 'mash', [])).toEqual([])
    expect(keptOnMove('boil', null, ['mash'])).toEqual(['mash'])
    expect(keptOnMove('boil', 'post_boil', ['boil'])).toEqual(['boil'])
  })
})
