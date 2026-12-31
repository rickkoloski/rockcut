import { turnTimeText } from '../../../lib/turnTimes'
import { boilOrder, num, type ReadingRow, type TurnEvent, type TurnLine, type TurnSalt, type TurnScreen } from '../../../lib/brewDay'

// D72 Stop 1 (spec §4.3, decisions 2–5, 15; L2, L3): which lines and readings
// go in which stage of the turn screen, the stages' one-line summaries and
// chips, and which start open. Pure: the turn's data in, the stages out.
//
// Order: Turn log → Mash → Lauter (its kettle-fill grid last) → Boil → Post
// Boil (Flame out, Whirlpool and hop stand, Knockout, Pitch) → Notes → Later.
// Inside each stage, lines first, then readings.

export type StageId = 'log' | 'mash' | 'lauter' | 'boil' | 'post_boil' | 'notes' | 'later'
export type StageChip = 'done' | 'now' | 'next' | null

/** A run of a stage's content, under an optional subheading (Post Boil's four). */
export interface StageBlock {
  key: string
  title: string | null
  lines: TurnLine[]
  salts: TurnSalt[]
  readings: ReadingRow[]
}

export interface TurnStage {
  id: StageId
  name: string
  summary: string
  chip: StageChip
  blocks: StageBlock[]
  /** Lauter: the kettle-fill bbl rows, under KETTLE FILL after the lauter readings. */
  fill: ReadingRow[]
  /** Post Boil: the Pitch block holds the pitch section. */
  pitch: boolean
  /** Turn log: the events, newest first. */
  events: TurnEvent[]
  /** After brew day (was "Later (D69)"): dry hop and fermenter lines, checked on the Fermentation screen. */
  later: TurnLine[]
  /** D72 Stop 5 (§4.5): on a finished turn, what the stage is missing ("1 reading not recorded"); else null. */
  tag: string | null
}

export const STAGE_NAMES: Record<StageId, string> = {
  log: 'Turn log',
  mash: 'Mash',
  lauter: 'Lauter',
  boil: 'Boil',
  post_boil: 'Post Boil',
  notes: 'Notes',
  later: 'After brew day',
}

/** The mash readings end where the lauter's begin (Vorlauf); these keys are the lauter's. */
const LAUTER_KEYS = new Set(['vorlauf', 'lauter_start', 'lauter_end', 'first_gravity', 'first_ph', 'max_temp', 'last_gravity', 'last_ph', 'kettle_temp'])

/** Decision 4: the key stays `kettle_temp`; the screen says what it is. */
export const KETTLE_TEMP_LABEL = 'Ending kettle temp (°F)'

/** The stages that hold the brew's steps, in order; the chips walk these. */
const WORK: StageId[] = ['mash', 'lauter', 'boil', 'post_boil']

const relabel = (r: ReadingRow): ReadingRow => (r.key === 'kettle_temp' ? { ...r, label: KETTLE_TEMP_LABEL } : r)

/**
 * L3: a kettle salt checked "at flame out" sits in Post Boil; otherwise (at kettle fill, or not checked yet) in
 * Lauter. D72 Stop 3: before its check, a salt added on brew day goes by its planned timing.
 */
export const kettleSaltStage = (s: TurnSalt): 'lauter' | 'post_boil' => ((s.check?.salt_timing ?? s.kettle_timing) === 'flame_out' ? 'post_boil' : 'lauter')

const block = (key: string, title: string | null, lines: TurnLine[] = [], salts: TurnSalt[] = [], readings: ReadingRow[] = []): StageBlock => ({ key, title, lines, salts, readings })

/** D73: with its day when it isn't on the brew date ("flame out Fri 1/8 00:50"). */
const timeOf = (screen: TurnScreen, key: string) => turnTimeText(screen.readings[key]?.time, screen.readings[key]?.date, screen.turn.brew_date) || null

function itemsLeft(blocks: StageBlock[]): { left: number; all: number } {
  const lines = blocks.flatMap((b) => b.lines)
  const salts = blocks.flatMap((b) => b.salts)
  const all = lines.length + salts.length
  const done = lines.filter((l) => l.check).length + salts.filter((s) => s.check).length
  return { left: all - done, all }
}

// D72 Stop 6a gap 2: one line is "the 1 line in", never "all 1 lines in".
const leftText = ({ left, all }: { left: number; all: number }, word: string) =>
  all === 0 ? null : left === 0 ? (all === 1 ? `the 1 ${word.replace(/s$/, '')} in` : `all ${all} ${word} in`) : `${left} of ${all} ${word} left`

const join = (parts: (string | null | undefined | false)[]) => parts.filter(Boolean).join(' · ')

/** Something happened in the stage: a line or salt checked, or a reading recorded. */
function active(screen: TurnScreen, s: { blocks: StageBlock[]; fill: ReadingRow[] }): boolean {
  const rows = [...s.blocks.flatMap((b) => b.readings), ...s.fill]
  return s.blocks.some((b) => b.lines.some((l) => l.check) || b.salts.some((x) => x.check)) || rows.some((r) => screen.readings[r.key] != null)
}

/**
 * The chips (§4.3). In progress: the Now stage is the last one where
 * something has happened (Mash before anything has) and the one after it Up
 * next. Not started: Mash is Up next. D72 Stop 6a gap 2: a stage before Now
 * (or any stage of a finished turn) is Done only when its lines, salts and
 * readings are in (`missingText`: the kettle-fill grid doesn't count);
 * otherwise it has no chip, and its summary (or tag) says what's left.
 */
export function chipsFor(screen: TurnScreen, work: Record<string, { blocks: StageBlock[]; fill: ReadingRow[] }>): Partial<Record<StageId, StageChip>> {
  const status = screen.turn.status
  const done = (id: StageId): StageChip | null => (missingText(screen, work[id]) == null ? 'done' : null)
  if (status === 'finished') return Object.fromEntries(WORK.map((id) => [id, done(id)]))
  if (status === 'not_started') return { mash: 'next' }
  let now = 0
  WORK.forEach((id, i) => {
    if (active(screen, work[id])) now = i
  })
  return Object.fromEntries(WORK.map((id, i) => [id, i < now ? done(id) : i === now ? 'now' : i === now + 1 ? 'next' : null]))
}

/** The turn's stages, in order, with what each holds. */
export function buildStages(screen: TurnScreen): TurnStage[] {
  const lines = screen.lines.filter((l) => !l.skipped)
  const group = (g: TurnLine['group']) => {
    const list = lines.filter((l) => l.group === g)
    return g === 'boil' ? [...list].sort(boilOrder) : list
  }
  const rows = (screen.rows ?? []).map(relabel)
  const rowsOf = (section: ReadingRow['section']) => rows.filter((r) => r.section === section)
  const saltsOf = (pred: (s: TurnSalt) => boolean) => screen.salts.filter(pred)

  const mashRows = rowsOf('mash')
  const lauterFrom = mashRows.findIndex((r) => LAUTER_KEYS.has(r.key))
  const [mashOnly, lauterRows] = lauterFrom < 0 ? [mashRows, []] : [mashRows.slice(0, lauterFrom), mashRows.slice(lauterFrom)]

  const mash = [block('mash', null, group('mash'), saltsOf((s) => s.salt_part === 'mash'), mashOnly)]
  const lauter = [block('lauter', null, [], saltsOf((s) => s.salt_part === 'lauter' || (s.salt_part === 'kettle' && kettleSaltStage(s) === 'lauter')), lauterRows)]
  const fill = rowsOf('kettle_fill')
  const boil = [block('boil', null, group('boil'), [], rowsOf('boil'))]
  const post = [
    block('flame_out', 'Flame out', group('flame_out'), saltsOf((s) => s.salt_part === 'kettle' && kettleSaltStage(s) === 'post_boil'), rowsOf('flame_out')),
    block('whirlpool', 'Whirlpool and hop stand', group('whirlpool'), [], rowsOf('whirlpool')),
    block('knockout', 'Knockout', [], [], rowsOf('knockout')),
    block('pitch', 'Pitch', [], [], rowsOf('pitch')),
  ]
  const later = lines.filter((l) => l.group === 'later')
  const events = [...screen.history].sort((a, b) => (a.at === b.at ? b.id - a.id : a.at < b.at ? 1 : -1))

  const work = { mash: { blocks: mash, fill: [] }, lauter: { blocks: lauter, fill }, boil: { blocks: boil, fill: [] }, post_boil: { blocks: post, fill: [] } }
  const chips = chipsFor(screen, work)
  const t = (k: string) => timeOf(screen, k)

  const grist = group('mash').filter((l) => l.unit === 'lb')
  const gristLb = grist.reduce((sum, l) => sum + Number(l.check?.amount ?? l.planned ?? 0), 0)
  const firstLog = events[0]
  const notes = (screen.notes ?? '').trim()
  const fillDone = fill.filter((r) => screen.readings[r.key] != null).length

  const summaries: Record<StageId, string> = {
    log: events.length === 0 ? 'Nothing yet' : join([`${events.length} ${events.length === 1 ? 'entry' : 'entries'}`, firstLog?.time ? `last ${firstLog.time}` : null, firstLog?.text ?? null]),
    mash: join([grist.length ? `Grist ${num(gristLb, 1)} lb` : null, leftText(itemsLeft(mash), 'lines'), t('mash_in') && `mash-in ${t('mash_in')}`]),
    lauter: join([
      leftText(itemsLeft(lauter), 'salts'),
      t('lauter_start') && (t('lauter_end') ? `${t('lauter_start')}–${t('lauter_end')}` : `started ${t('lauter_start')}`),
      fill.length ? `kettle fill ${fillDone} of ${fill.length} readings` : null,
    ]),
    boil: join([t('boil') && `Started ${t('boil')}`, leftText(itemsLeft(boil), 'additions'), t('flame_out') && `flame out ${t('flame_out')}`]),
    post_boil: join([t('flame_out') && `Flame out ${t('flame_out')}`, leftText(itemsLeft(post), 'lines'), t('knockout_end') ? `knockout ${t('knockout_end')}` : t('knockout_start') && `knockout started ${t('knockout_start')}`, t('pitch') && `pitched ${t('pitch')}`]),
    notes: notes === '' ? 'No notes yet' : notes.split('\n')[0],
    later: later.length === 0 ? 'Nothing after brew day' : later.map((l) => join([l.name, l.planned != null ? `${num(l.planned)} ${l.unit ?? ''}`.trim() : null, l.day != null ? `day ${l.day}` : null])).join(' · '),
  }

  const finished = screen.turn.status === 'finished'
  const tags: Partial<Record<StageId, string | null>> = finished
    ? Object.fromEntries(Object.entries(work).map(([id, w]) => [id, missingText(screen, w)]))
    : {}

  const stage = (id: StageId, rest: Partial<TurnStage> = {}): TurnStage => ({
    id,
    name: STAGE_NAMES[id],
    summary: summaries[id],
    chip: chips[id] ?? null,
    blocks: [],
    fill: [],
    pitch: false,
    events: [],
    later: [],
    tag: tags[id] ?? null,
    ...rest,
  })

  return [
    stage('log', { events }),
    stage('mash', { blocks: mash }),
    stage('lauter', { blocks: lauter, fill }),
    stage('boil', { blocks: boil }),
    stage('post_boil', { blocks: post, pitch: true }),
    stage('notes'),
    ...(later.length ? [stage('later', { later })] : []),
  ]
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/**
 * D72 Stop 5 (§4.5, decision 15): what a finished turn's stage is missing: the
 * readings the stage asks for (its rows) with nothing recorded, and its lines
 * and salts never checked off ("1 reading not recorded · 2 lines not checked
 * off"). Not the kettle-fill grid: a cell per bbl filled, most never used; the
 * Lauter summary already says "kettle fill 0 of 28 readings". Null when nothing
 * is missing.
 */
export function missingText(screen: TurnScreen, s: { blocks: StageBlock[] }): string | null {
  const rows = s.blocks.flatMap((b) => b.readings)
  const readings = rows.filter((r) => screen.readings[r.key] == null).length
  const lines = s.blocks.reduce((t, b) => t + b.lines.filter((l) => !l.check).length + b.salts.filter((x) => !x.check).length, 0)
  return join([readings > 0 && `${plural(readings, 'reading', 'readings')} not recorded`, lines > 0 && `${plural(lines, 'line', 'lines')} not checked off`]) || null
}

/** §4.3: in progress, the Now stage; not started, Mash; finished, none. */
export function defaultOpen(screen: TurnScreen, stages: TurnStage[]): StageId[] {
  if (screen.turn.status === 'finished') return []
  if (screen.turn.status === 'not_started') return ['mash']
  const now = stages.find((s) => s.chip === 'now')
  return [now?.id ?? 'mash']
}

/** The Now stage of a turn in progress (null otherwise). */
export function nowStage(screen: TurnScreen | undefined): StageId | null {
  if (!screen || screen.turn.status !== 'in_progress') return null
  return buildStages(screen).find((s) => s.chip === 'now')?.id ?? null
}

/**
 * D72 Stop 6b gap 9: Now is the last stage where something happened, so
 * someone else's check or reading in a later stage moves it. The stage that
 * was Now (open by default) stays open while the screen is, so what was being
 * looked at doesn't close under the person and hide that change. The person's
 * own close still wins (`openNow`); a reload starts from the defaults again.
 */
export function keptOnMove<Id extends string = StageId>(prev: Id | null, next: Id | null, kept: Id[]): Id[] {
  if (prev == null || next == null || prev === next || kept.includes(prev)) return kept
  return [...kept, prev]
}

/** The stages open now: the default, with the person's own opens and closes over it (L2). */
export function openNow<Id extends string = StageId>(defaults: Id[], overrides: Partial<Record<Id, boolean>>): Set<Id> {
  const open = new Set(defaults)
  for (const [id, isOpen] of Object.entries(overrides) as [Id, boolean][]) {
    if (isOpen) open.add(id)
    else open.delete(id)
  }
  return open
}

/** L2: kept for the browser session, per person or device and turn (never the server). */
export const stagesStorageKey = (viewer: { id: number; device: boolean }, batchId: number, n: number) => `rockcut:turn-stages:${viewer.device ? 'device' : 'user'}:${viewer.id}:${batchId}:${n}`

export type SaltTiming = 'mash' | 'lauter' | 'kettle_fill' | 'flame_out'

/**
 * D72 Stop 2 (decision 11): "+ Add addition" at the bottom of a stage's lines
 * opens Add line with the stage's section and use: Mash grain in the mash;
 * Lauter a salt (Stop 3, lead decision 4); Boil a boil hop; Post Boil a
 * whirlpool hop. `saltTiming` is the timing Salt starts on in that stage
 * (Mash → mash, Lauter → kettle fill, Post Boil → flame out; L3 places it).
 */
export const ADD_PRESETS: Partial<Record<StageId, { section: 'grist' | 'sugar' | 'hop_brew_day' | 'process_aid' | 'spice' | 'salt'; use: string; block: string; saltTiming: SaltTiming }>> = {
  mash: { section: 'grist', use: 'mash', block: 'mash', saltTiming: 'mash' },
  lauter: { section: 'salt', use: '', block: 'lauter', saltTiming: 'kettle_fill' },
  boil: { section: 'hop_brew_day', use: 'boil', block: 'boil', saltTiming: 'kettle_fill' },
  post_boil: { section: 'hop_brew_day', use: 'whirlpool', block: 'whirlpool', saltTiming: 'flame_out' },
}
