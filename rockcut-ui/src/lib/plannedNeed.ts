// D67 §5.3, §7: planned need as the API sends it, and its sentences.

/** The Gantt's summary on each batch (`need` on a schedule batch). */
export interface NeedSummary {
  has_recipe: boolean
  counted: boolean
  lines: number
  lines_short: number
}

/** One batch behind a product's (or hop variety + form's) planned need. */
export interface NeedBatch {
  batch_id: number
  label: string
  brew_day: string
  use_day: string
  /** In the product's unit, at its display places. */
  amount: string
}

/** A product's (or hop variety + form's) planned need. */
export interface PlannedNeed {
  total: string
  unit: string
  batch_count: number
  batches: NeedBatch[]
}

export interface NeedDraw {
  lot_id: number
  lot_number: string | null
  location_id: number
  location: string | null
  amount: string
}

/** One recipe line on one day, on a batch's Need section. */
export interface NeedEntry {
  line_id: number
  section: string
  use: string | null
  name: string | null
  unit: string | null
  type_key: string | null
  amount: string
  use_day: string
  brew_day: string
  /** 1 or 2 for a brew-day line (two-day brews), null after brew day. */
  turn_day: number | null
  counted: boolean
  /** "pencilled", "brewed", "used", "packaged", "on_parent" when not counted. */
  reason: string | null
  on_parent: boolean
  no_amount: boolean
  unit_mismatch: boolean
  preference: 'used' | 'used_up' | null
  /** D67 Stop 5: the recipe's own product's name when a substitute takes its place (`name` is the substitute's). */
  substitute_for?: string | null
  short: string
  on_order: string | null
  draws: NeedDraw[]
}

export interface BatchNeed {
  batch_id: number
  has_recipe: boolean
  counted: boolean
  reason: string | null
  lines_short: number
  entries: NeedEntry[]
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "Mar 3" from "2027-03-03". */
export function needDay(iso: string): string {
  const [, m, d] = iso.split('-')
  return `${MONTHS[Number(m) - 1]} ${Number(d)}`
}

/** "42 lb", "1,234.5 lb", "3 each" (the API rounds; this adds thousands). */
export function needAmount(amount: string, unit: string | null): string {
  const n = Number(amount)
  const text = Number.isFinite(n) ? n.toLocaleString('en-US', { maximumFractionDigits: 2 }) : amount
  return unit ? `${text} ${unit}` : text
}

/** "Planned need: 42 lb over 3 batches" (1 batch: "over 1 batch"). */
export function plannedNeedText(need: PlannedNeed): string {
  return `Planned need: ${needAmount(need.total, need.unit)} over ${need.batch_count} ${need.batch_count === 1 ? 'batch' : 'batches'}`
}

const SECTION_DAY: Record<string, string> = {
  hop_dry: 'Dry hop',
}

/** "Brew day · Mar 3", "Brew day 2 of 2 · Mar 4", "Dry hop · Mar 10", "Fermenter · Mar 10". */
export function needDayText(e: Pick<NeedEntry, 'section' | 'use' | 'use_day' | 'turn_day'>, twoDays = false): string {
  let what: string
  if (e.turn_day == null) what = SECTION_DAY[e.section] ?? (e.use === 'fermenter' ? 'Fermenter' : 'Later')
  else what = twoDays ? `Brew day ${e.turn_day} of 2` : 'Brew day'
  return `${what} · ${needDay(e.use_day)}`
}

/** "Short 0.75 lb (2 lb on order)"; null when covered. */
export function shortText(e: Pick<NeedEntry, 'short' | 'unit' | 'on_order'>): string | null {
  if (!(Number(e.short) > 0)) return null
  const onOrder = e.on_order ? ` (${needAmount(e.on_order, e.unit)} on order)` : ''
  return `Short ${needAmount(e.short, e.unit)}${onOrder}`
}

/** "L-1 · Warehouse 4 lb", "On-site 2 lb" (a lot with no number by location only). */
export function drawText(d: NeedDraw, unit: string | null): string {
  const where = [d.lot_number, d.location].filter(Boolean).join(' · ')
  return `${where} ${needAmount(d.amount, unit)}`.trim()
}

/** Why a line isn't counted, as the Need section says it (null when it counts). */
export function notCountedText(e: Pick<NeedEntry, 'counted' | 'reason'>): string | null {
  if (e.counted) return null
  switch (e.reason) {
    case 'pencilled':
      return 'not counted (pencilled)'
    case 'on_parent':
      return 'counted on the parent (brewed before the split)'
    case 'brewed':
      return 'used on brew day'
    case 'checked':
      return 'checked off on brew day'
    case 'no_record':
      return 'not counted (No brew record)'
    case 'used':
      return 'its day has passed'
    case 'packaged':
      return 'packaged'
    default:
      return 'not counted'
  }
}

/** The bar tooltip's line: "Need: 2 lines short", null when nothing is short. */
export function needTooltip(need: NeedSummary | null | undefined): string | null {
  if (!need || !need.has_recipe || need.lines_short === 0) return null
  return `Need: ${need.lines_short} ${need.lines_short === 1 ? 'line' : 'lines'} short`
}

/** "2 sacks" / "0.5 boxes" from packs and a pack name (Copy and the To order cell). */
export function needPacks(packs: number | null | undefined, packName: string | null | undefined): string {
  if (packs == null) return ''
  const name = packName ?? 'pack'
  const plural = name === 'box' ? 'boxes' : `${name}s`
  return `${packs.toLocaleString('en-US', { maximumFractionDigits: 2 })} ${packs === 1 ? name : plural}`
}
