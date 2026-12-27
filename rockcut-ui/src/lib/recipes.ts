// D68 Stop 3: recipes as the API answers them (`RockcutApiWeb.RecipeJSON`),
// their calls, and the editor's sections. Every number shown comes from
// `calc` (spec §6.6); the editor does no math but the amount preview.

import api from './api'

export interface Ref {
  id: number
  label: string
  /** D67 §9.2: "1.2 · Citra short" (number · name); a draft's name. */
  display_label?: string
  /** Stop 7c (gap 28): a base in another recipe (a copied recipe's) names it. */
  recipe?: { id: number; name: string }
}

export interface Person {
  id: number
  name: string
}

export interface RecipeListItem {
  id: number
  name: string
  status: 'in_use' | 'retired'
  position: number
  brand: { id: number; name: string }
  in_use: Ref | null
  /** D67 §4.2: published versions, newest first (the batch dialogs' Recipe picker). */
  published?: { id: number; label: string; display_label: string; target_yield_bbl: number | null }[]
  drafts: number
  last_changed_at: string
}

export interface DraftRef {
  id: number
  name: string
  based_on: Ref | null
  based_on_published: Ref | null
  lock_version: number
  updated_at: string
  updated_by: Person | null
}

export interface PublishedRef {
  id: number
  label: string
  /** D67 §9.2: a published version keeps its name; "1.2 · Citra short". */
  name: string | null
  display_label: string
  major: number
  minor: number
  published_at: string
  published_by: Person | null
}

export interface Recipe {
  id: number
  name: string
  status: 'in_use' | 'retired'
  position: number
  brand: { id: number; name: string }
  in_use: Ref | null
  drafts: DraftRef[]
  published: PublishedRef[]
  /** D67 §9.3: "1.2 deleted by Jake Brewer, Dec 9, 2026", newest first. */
  notes?: { id: number; text: string; inserted_at: string }[]
  /** D67 QA gap 10: the planned batches on any of its versions ("P7", "X3"), which Retire names first. */
  planned_batches?: string[]
}

/** D67 QA gap 10: "Used by P7, P8, and X3: they keep this recipe until you change them." */
export function retireUsedText(labels: string[] | undefined): string | null {
  const l = labels ?? []
  if (l.length === 0) return null
  const list = l.length === 1 ? l[0] : l.length === 2 ? `${l[0]} and ${l[1]}` : `${l.slice(0, -1).join(', ')}, and ${l[l.length - 1]}`
  return `Used by ${list}: ${l.length === 1 ? 'it keeps' : 'they keep'} this recipe until you change ${l.length === 1 ? 'it' : 'them'}.`
}

export type Section = 'grist' | 'sugar' | 'hop_brew_day' | 'hop_dry' | 'process_aid' | 'spice' | 'yeast'

export interface LineStats {
  maker: string | null
  extract_pct: number | null
  lovibond: number | null
  lintner: string | null
  alpha_pct: number | null
  brix: number | null
  brix_typical: boolean
  kind: 'sugar' | 'fruit' | null
  ferm_temp_f: { low: string | null; high: string | null } | null
  lots: (string | null)[] | null
  short: boolean
  preference: 'used' | 'used_up' | null
}

export interface Line {
  id: number
  section: Section
  position: number
  product: { id: number; name: string; short_name: string | null; unit: string; unit_label: string; form: string | null; ingredient_id: number } | null
  ingredient: { id: number; name: string } | null
  form: string | null
  amount: string | null
  unit: string | null
  amount_text: string | null
  use: string | null
  minutes: string | null
  day: number | null
  note: string | null
  bittering: boolean
  auto: boolean
  pitch_rate: string | null
  preferred_lot_id: number | null
  /** Stop 7 gap 18: its product (or hop variety + form) is no longer active. */
  inactive?: boolean
  stats: LineStats
  // D66 Stop 1: a batch's own recipe (`GET /api/production/batches/:id/recipe`).
  /** Kept on the batch but not used (✕ on a line from the recipe). */
  skipped?: boolean
  /** The recipe's line it was copied from (null: added on the batch). */
  source_line_id?: number | null
  /** The batch's own line (null until the batch has its own copy). */
  batch_line_id?: number | null
  /** The recipe's amount, where the batch's differs. */
  planned_amount?: string | null
  overridden?: string[]
  added_on_brew_day?: boolean
}

export interface Step {
  id: number
  type: 'infusion_rest' | 'mash_step' | 'vorlauf' | 'lauter' | 'boil' | 'whirlpool' | 'hop_stand'
  position: number
  temp_f: string | null
  minutes: string | null
  note: string | null
  kept: boolean
  /** D66 Stop 5: on a batch's recipe, the copy's step id once the batch has its own copy. */
  batch_step_id?: number | null
}

export interface Salt {
  id: number
  ingredient: { id: number; name: string }
  mash_oz: string
  lauter_oz: string
  kettle_oz: string
}

export type Equation = 'rc_2026' | 'tinseth' | 'modified_tinseth'

export interface Ibus {
  rc_2026: number
  tinseth: number
  modified_tinseth: number
}

export interface CalcLine {
  id: number
  section: Section
  lb: number | null
  extract_lb: number | null
  ibu: Ibus | null
  alpha_pct: number | null
  auto_amount: number | null
  notes: string[]
}

export interface Calc {
  volumes: {
    target_yield: number
    wort_to_fermenter: number
    water_to_fermenter: number
    knockout: number
    shrinkage: number
    end_of_boil: number
    preboil: number
    evaporation_bbl_per_hr: number
  }
  gravity: { og: number; eog: number; fg: number | null; preboil: number; og_kettle: number }
  attenuation_pct: number | null
  abv: number | null
  ibu: Ibus & { equation: Equation; default: number }
  srm: number
  ions: Record<string, number>
  yeast: { pitch_rate: number; slurry_lb: number; slurry_billion_cells_per_ml?: number }
  knockout_temp_f: number | null
  whirlpool_rest_min: number
  hop_stand_rest_min: number
  /** Where a value the version doesn't set comes from ("brand", "Ale", "settings"); null when it sets it. */
  inherited?: { knockout_temp_f: string | null; whirlpool_min: string | null; hop_stand_min: string | null }
  hop_stand: boolean
  bittering: {
    line_id: number
    target: number | null
    tolerance: number
    equation: Equation
    current_lb: number | null
    suggested_lb: number | null
    status: 'within' | 'suggest' | 'still_over' | 'no_target' | 'no_alpha'
  } | null
  targets: { ibu: number | null; abv: number | null; srm: number | null; eog?: number | null; off: ('ibu' | 'abv' | 'srm' | 'eog')[] }
  lines: CalcLine[]
}

export interface Version {
  id: number
  recipe: {
    id: number
    name: string
    status: string
    brand: {
      id: number
      name: string
      target_ibu: string | null
      target_abv: string | null
      target_srm: string | null
      target_eog?: string | null
      attenuation_low_pct: string | null
      attenuation_typical_pct: string | null
      attenuation_high_pct: string | null
      knockout_temp_f: string | null
      category: { id: number; name: string } | null
    }
  }
  status: 'draft' | 'published'
  label: string
  /** D67 §9.2: "1.2 · Citra short"; a draft's name. */
  display_label?: string
  name: string | null
  major: number | null
  minor: number | null
  based_on: Ref | null
  based_on_published: Ref | null
  latest_published: Ref | null
  lock_version: number
  target_yield_bbl: string
  fermenter_loss_bbl: string
  water_to_fermenter_bbl: string
  kettle_loss_bbl: string
  mash_efficiency_pct: string
  boil_min: number
  ferm_temp_f: string | null
  knockout_temp_f: string | null
  whirlpool_min: number | null
  hop_stand_min: number | null
  notes: string | null
  published_at: string | null
  published_by: Person | null
  updated_at: string
  updated_by: Person | null
  lines: Line[]
  steps: Step[]
  salts: Salt[]
  calc: Calc
}

export const EQUATIONS: { value: Equation; label: string }[] = [
  { value: 'rc_2026', label: 'RC 2026' },
  { value: 'tinseth', label: 'Tinseth' },
  { value: 'modified_tinseth', label: 'Modified Tinseth' },
]

export const equationLabel = (e: Equation) => EQUATIONS.find((x) => x.value === e)?.label ?? e

/** §4.1 lead decisions 2: "Based on 1.0; 1.1 has been published since", or null when current. */
export function staleBase(v: Pick<Version, 'status' | 'based_on_published' | 'latest_published'>): string | null {
  if (v.status !== 'draft' || !v.based_on_published || !v.latest_published) return null
  // Stop 7c (gap 28): a copy's base is another recipe's; only this recipe's versions count.
  const from = v.based_on_published.recipe
  if (from) return `Copied from ${from.name} ${v.based_on_published.label}; this recipe's ${v.latest_published.label} has been published since`
  if (v.based_on_published.id === v.latest_published.id) return null
  return `Based on ${v.based_on_published.label}; ${v.latest_published.label} has been published since`
}

/**
 * Stop 7 gap 15: "based on 1.0", or for a draft copied from a draft,
 * `based on "Citra short" (from 1.0)`; empty without a base. Stop 7c (gap
 * 28): a base in another recipe names it: `based on "Trail Pale" 1.0`.
 */
export function basedOnText(
  basedOn: string | null | undefined,
  fromDraft: boolean,
  published: string | null | undefined,
  recipes: { basedOn?: string | null; published?: string | null } = {},
): string {
  if (!basedOn) return ''
  const named = (label: string, recipe: string | null | undefined, quote: boolean) => `${recipe ? `"${recipe}" ` : ''}${quote ? `"${label}"` : label}`
  if (!fromDraft) return `based on ${named(basedOn, recipes.basedOn, false)}`
  const base = `based on ${named(basedOn, recipes.basedOn, true)}`
  return published ? `${base} (from ${named(published, recipes.published, false)})` : base
}

/** A version or draft ref's base as `basedOnText` words it (a ref's label is a draft's name or "x.y"). */
export function refBasedOn(v: { based_on: Ref | null; based_on_published: Ref | null }): string {
  if (!v.based_on) return ''
  // A published base is its own nearest published version; a draft base isn't.
  const fromDraft = !v.based_on_published || v.based_on.id !== v.based_on_published.id
  return basedOnText(v.based_on.label, fromDraft, v.based_on_published?.label, { basedOn: v.based_on.recipe?.name, published: v.based_on_published?.recipe?.name })
}

/** §6.4: the numbers a publish takes now, from the latest published x.y ("1.0" → ["1.1", "2.0"]). */
export function nextNumbers(latest: Ref | null): { minor: string; major: string } {
  if (!latest) return { minor: '1.0', major: '1.0' }
  const [major, minor] = latest.label.split('.').map(Number)
  return { minor: `${major}.${minor + 1}`, major: `${major + 1}.0` }
}

/** The first "Draft n" no draft has (the API's default too). */
export function nextDraftName(drafts: { name: string }[]): string {
  const names = new Set(drafts.map((d) => d.name.toLowerCase()))
  let n = 1
  while (names.has(`draft ${n}`)) n += 1
  return `Draft ${n}`
}

// ── Calls ──

const versionPath = (id: number) => `/api/recipe_versions/${id}`

export async function getVersion(id: number): Promise<Version> {
  return (await api.get<{ data: Version }>(versionPath(id))).data.data
}

/** A draft write: answers the whole draft (409 carries the current one). */
export type DraftCall = (lockVersion: number) => Promise<Version>

const write =
  (method: 'patch' | 'post' | 'put' | 'delete', path: string, body: Record<string, unknown> = {}): DraftCall =>
  async (lock) => {
    const data = { ...body, lock_version: lock }
    const res =
      method === 'delete' ? await api.delete<{ data: Version }>(path, { data }) : await api[method]<{ data: Version }>(path, data)
    return res.data.data
  }

export const draftCalls = {
  values: (id: number, attrs: Record<string, unknown>) => write('patch', versionPath(id), attrs),
  addLine: (id: number, attrs: Record<string, unknown>) => write('post', `${versionPath(id)}/lines`, attrs),
  updateLine: (id: number, lineId: number, attrs: Record<string, unknown>) => write('patch', `${versionPath(id)}/lines/${lineId}`, attrs),
  removeLine: (id: number, lineId: number) => write('delete', `${versionPath(id)}/lines/${lineId}`),
  orderLines: (id: number, section: Section, ids: number[]) => write('put', `${versionPath(id)}/lines/order`, { section, ids }),
  addStep: (id: number, attrs: Record<string, unknown>) => write('post', `${versionPath(id)}/steps`, attrs),
  updateStep: (id: number, stepId: number, attrs: Record<string, unknown>) => write('patch', `${versionPath(id)}/steps/${stepId}`, attrs),
  removeStep: (id: number, stepId: number) => write('delete', `${versionPath(id)}/steps/${stepId}`),
  orderSteps: (id: number, ids: number[]) => write('put', `${versionPath(id)}/steps/order`, { ids }),
  salts: (id: number, salts: Record<string, unknown>[]) => write('put', `${versionPath(id)}/salts`, { salts }),
  /** D66 Stop 5 (6712.2): Scale ingredients by `ratio` in one write. */
  scale: (id: number, ratio: number) => write('post', `${versionPath(id)}/scale`, { ratio }),
}

/**
 * D66 Stop 1: the writes of a recipe editor, bound to what it edits: a
 * version (`versionCalls`) or a batch's own recipe (`batchCalls`). Each
 * answers the version as the editor shows it.
 */
export interface RecipeCalls {
  values: (attrs: Record<string, unknown>) => DraftCall
  addLine: (attrs: Record<string, unknown>) => DraftCall
  updateLine: (line: Line, attrs: Record<string, unknown>) => DraftCall
  removeLine: (line: Line) => DraftCall
  orderLines: (section: Section, ids: number[], lines: Line[]) => DraftCall
  splitLine?: (line: Line, attrs: Record<string, unknown>) => DraftCall
  addStep: (attrs: Record<string, unknown>) => DraftCall
  updateStep: (step: Step, attrs: Record<string, unknown>) => DraftCall
  removeStep: (step: Step) => DraftCall
  orderSteps: (ids: number[], steps?: Step[]) => DraftCall
  salts: (salts: Record<string, unknown>[]) => DraftCall
}

export const versionCalls = (id: number): RecipeCalls => ({
  values: (attrs) => draftCalls.values(id, attrs),
  addLine: (attrs) => draftCalls.addLine(id, attrs),
  updateLine: (line, attrs) => draftCalls.updateLine(id, line.id, attrs),
  removeLine: (line) => draftCalls.removeLine(id, line.id),
  orderLines: (section, ids) => draftCalls.orderLines(id, section, ids),
  addStep: (attrs) => draftCalls.addStep(id, attrs),
  updateStep: (step, attrs) => draftCalls.updateStep(id, step.id, attrs),
  removeStep: (step) => draftCalls.removeStep(id, step.id),
  orderSteps: (ids) => draftCalls.orderSteps(id, ids),
  salts: (salts) => draftCalls.salts(id, salts),
})

/** A turn of a batch, as its recipe body lists it. */
export interface BatchTurnRow {
  id: number
  number: number
  status: 'not_started' | 'in_progress' | 'finished'
  recipe_version_id: number | null
  version_id: number | null
  label: string | null
  own_pick: boolean
  copied: boolean
  fixed: boolean
  lock_version: number
}

export interface TurnOption {
  recipe_id: number
  name: string
  brand_id: number
  brand: string
  own_brand: boolean
  versions: { id: number; label: string }[]
}

/** `GET /api/production/batches/:id/recipe` (and every write's answer). */
export interface BatchRecipeBody {
  /** The batch's recipe as a version (its own copy once it has one); null with `?view=summary` or no recipe. */
  data: Version | null
  copied: boolean | null
  batch: {
    id: number
    label: string
    number: string
    status: string
    recipe_version_id: number | null
    recipe_label: string | null
    own_recipe: boolean
    own_recipe_label: string | null
    mixed: boolean
    turns: number | null
    lock_version: number
    editable: boolean
    part: boolean
  }
  turns: BatchTurnRow[]
  turn_options: TurnOption[]
}

const batchRecipePath = (batchId: number) => `/api/batches/${batchId}/recipe`

export async function getBatchRecipe(batchId: number, summary = false): Promise<BatchRecipeBody> {
  return (await api.get<BatchRecipeBody>(`/api/production/batches/${batchId}/recipe${summary ? '?view=summary' : ''}`)).data
}

const notHere = (): DraftCall => async () => {
  throw new Error("A batch's recipe values are changed on the recipe.")
}

/**
 * A batch's own recipe: the whole batch (Stop 2 adds This turn / All
 * remaining turns on the turn screen). A line not yet copied goes by the
 * recipe's line id with `of: "version"`, and that first write makes the copy.
 */
export const batchCalls = (batchId: number): RecipeCalls => {
  const of = (line: Line) => (line.batch_line_id == null ? { of: 'version' } : {})
  const stepOf = (step: Step) => (step.batch_step_id == null ? { of: 'version' } : {})
  return {
    values: notHere,
    addLine: (attrs) => write('post', `${batchRecipePath(batchId)}/lines`, attrs),
    updateLine: (line, attrs) => write('patch', `${batchRecipePath(batchId)}/lines/${line.id}`, { ...attrs, ...of(line) }),
    removeLine: (line) => write('delete', `${batchRecipePath(batchId)}/lines/${line.id}`, of(line)),
    orderLines: (section, ids, lines) =>
      write('put', `${batchRecipePath(batchId)}/lines/order`, { section, ids, ...(lines.some((l) => l.batch_line_id == null) ? { of: 'version' } : {}) }),
    splitLine: (line, attrs) => write('post', `${batchRecipePath(batchId)}/lines/${line.id}/split`, { ...attrs, ...of(line) }),
    // Stop 5 (Stop 1 lead answer 4): the batch's own mash steps; a step not
    // yet copied goes by the recipe's step id, and that write makes the copy.
    addStep: (attrs) => write('post', `${batchRecipePath(batchId)}/steps`, attrs),
    updateStep: (step, attrs) => write('patch', `${batchRecipePath(batchId)}/steps/${step.id}`, { ...attrs, ...stepOf(step) }),
    removeStep: (step) => write('delete', `${batchRecipePath(batchId)}/steps/${step.id}`, stepOf(step)),
    orderSteps: (ids, steps) =>
      write('put', `${batchRecipePath(batchId)}/steps/order`, { ids, ...((steps ?? []).some((st) => st.batch_step_id == null) ? { of: 'version' } : {}) }),
    salts: (salts) => write('put', `${batchRecipePath(batchId)}/salts`, { salts }),
  }
}

/** A turn's own recipe (null: the batch's). Answers the body without the version. */
export async function setTurnRecipe(batchId: number, number: number, versionId: number | null, lockVersion: number): Promise<BatchRecipeBody> {
  return (await api.put<BatchRecipeBody>(`/api/batches/${batchId}/turns/${number}/recipe`, { recipe_version_id: versionId, lock_version: lockVersion })).data
}

/** Make a draft recipe from this batch: turn `turn`'s lines on its recipe. */
export async function makeBatchDraft(batchId: number, turn: number, name?: string): Promise<Version> {
  return (await api.post<{ data: Version }>(`/api/batches/${batchId}/recipe/draft`, { turn, name })).data.data
}

/** D67 §4.3: an unbrewed batch on an earlier version of the recipe just published. */
export interface MoveCandidate {
  batch_id: number
  /** "P2", "X1" */
  label: string
  brand: string | null
  brew_on: string | null
  /** The version it's on now ("1.0"). */
  version_label: string
  pencilled: boolean
}

/** Publish a draft; D67 §4.3: also the batches it may move (`move_batches`). */
export async function publish(id: number, kind: 'minor' | 'major', lockVersion: number): Promise<{ version: Version; moveBatches: MoveCandidate[] }> {
  const body = (await api.post<{ data: Version; move_batches?: MoveCandidate[] }>(`${versionPath(id)}/publish`, { kind, lock_version: lockVersion })).data
  return { version: body.data, moveBatches: body.move_batches ?? [] }
}

/** D67 §4.3: move the ticked batches to version `id`; the ids moved. */
export async function moveBatches(id: number, batchIds: number[]): Promise<number[]> {
  return (await api.post<{ data: { moved: number[] } }>(`${versionPath(id)}/move_batches`, { batch_ids: batchIds })).data.data.moved
}

export async function newDraft(fromId: number, name: string): Promise<Version> {
  return (await api.post<{ data: Version }>(`${versionPath(fromId)}/drafts`, { name })).data.data
}

/** Stop 7 gap 16: retire a recipe, or put it back in use. */
export async function setRecipeStatus(id: number, status: 'in_use' | 'retired'): Promise<Recipe> {
  return (await api.patch<{ data: Recipe }>(`/api/recipes/${id}`, { status })).data.data
}

/** D67 §9.2: rename any version (a published one's name may be cleared). */
export async function renameVersion(id: number, name: string): Promise<Version> {
  return (await api.put<{ data: Version }>(`${versionPath(id)}/name`, { name })).data.data
}

/** D67 §9.3: delete a published version no batch uses (refused with a sentence otherwise). */
export async function deletePublished(id: number): Promise<void> {
  await api.delete(`${versionPath(id)}/published`)
}

export async function discardDraft(id: number, lockVersion: number): Promise<void> {
  await api.delete(versionPath(id), { data: { lock_version: lockVersion } })
}

// ── Sections (§2.13) ──

export const SECTIONS: { key: Section; title: string }[] = [
  { key: 'grist', title: 'Grist' },
  { key: 'sugar', title: 'Sugar and fruit' },
  { key: 'hop_brew_day', title: 'Hops, brew day' },
  { key: 'hop_dry', title: 'Hops, dry hop' },
  { key: 'process_aid', title: 'Process aids' },
  { key: 'spice', title: 'Spices' },
  { key: 'yeast', title: 'Yeast' },
]

export const USES: Record<Section, { value: string; label: string }[]> = {
  grist: [{ value: 'mash', label: 'Mash' }],
  sugar: [
    { value: 'kettle', label: 'Kettle' },
    { value: 'flame_out', label: 'Flame out' },
    { value: 'whirlpool', label: 'Whirlpool' },
    { value: 'fermenter', label: 'Fermenter' },
  ],
  hop_brew_day: [
    // D67 §9.1: listed first.
    { value: 'first_wort', label: 'First Wort' },
    { value: 'boil', label: 'Boil' },
    { value: 'whirlpool', label: 'Whirlpool' },
    { value: 'hop_stand', label: 'Hop stand' },
  ],
  hop_dry: [],
  process_aid: [
    { value: 'mash', label: 'Mash' },
    { value: 'kettle', label: 'Kettle' },
    { value: 'whirlpool', label: 'Whirlpool' },
    { value: 'fermenter', label: 'Fermenter' },
  ],
  spice: [
    { value: 'mash', label: 'Mash' },
    { value: 'kettle', label: 'Kettle' },
    { value: 'flame_out', label: 'Flame out' },
    { value: 'whirlpool', label: 'Whirlpool' },
    { value: 'fermenter', label: 'Fermenter' },
  ],
  yeast: [],
}

/** A new line's first use (§6.3 defaults). */
export const DEFAULT_USE: Partial<Record<Section, string>> = {
  grist: 'mash',
  sugar: 'kettle',
  hop_brew_day: 'boil',
  process_aid: 'kettle',
  spice: 'kettle',
  yeast: 'pitch',
}

export const STEP_TYPES: { value: Step['type']; label: string }[] = [
  { value: 'infusion_rest', label: 'Infusion rest' },
  { value: 'mash_step', label: 'Mash Step' },
  { value: 'vorlauf', label: 'Vorlauf' },
  { value: 'lauter', label: 'Lauter' },
]

export const stepLabel = (t: Step['type']) =>
  ({ infusion_rest: 'Infusion rest', mash_step: 'Mash Step', vorlauf: 'Vorlauf', lauter: 'Lauter', boil: 'Boil', whirlpool: 'Whirlpool', hop_stand: 'Hop stand' })[t]

// §5.5: the ions, in the order the screens show them.
export const IONS: [string, string][] = [
  ['ca', 'Ca'],
  ['mg', 'Mg'],
  ['na', 'Na'],
  ['co3', 'CO₃'],
  ['hco3', 'HCO₃'],
  ['so4', 'SO₄'],
  ['cl', 'Cl'],
]

/** Water's folded summary (§2.14): the ppm calc gives. */
export const ionSummary = (v: Version) => `ppm: ${IONS.map(([k, l]) => `${l} ${Math.round(v.calc.ions[k] ?? 0)}`).join(' · ')}`

/**
 * A refusal as the recipe screens say it: the API's sentences are whole
 * ("This recipe already has a draft with that name"), so the first one is
 * shown without its field name; anything else as `parseApiError` says it.
 */
export function recipeError(err: unknown, fallback: (e: unknown) => string): string {
  const errors = (err as { response?: { data?: { errors?: Record<string, unknown> } } }).response?.data?.errors
  if (errors && typeof errors === 'object') {
    for (const [field, value] of Object.entries(errors)) {
      // QA fix 1 (GAP 3): `base` and `detail` are whole sentences (one may start with a name: "[Hop] is already
      // checked…"), shown alone, never "Base …" with a stop added after its own.
      if (Array.isArray(value) && typeof value[0] === 'string' && (field === 'base' || field === 'detail' || /^[A-Z]/.test(value[0]))) return value[0]
    }
    // Stop 7 gap 4: a field's own words ("must be between 0 and 600") as a
    // plain sentence ("Minutes must be between 0 and 600."), never "minutes: …".
    for (const [field, value] of Object.entries(errors)) {
      if (Array.isArray(value) && typeof value[0] === 'string') return `${fieldName(field)} ${value[0].replace(/\.$/, '')}.`
    }
  }
  return fallback(err)
}

const FIELD_NAMES: Record<string, string> = { amount_text: 'The amount', temp_f: 'The temperature', pitch_rate: 'The pitch rate', mash_oz: 'The mash amount', lauter_oz: 'The lauter amount', kettle_oz: 'The kettle amount' }

function fieldName(field: string): string {
  const words = FIELD_NAMES[field] ?? field.replace(/_(bbl|pct|min|f)$/, '').replace(/_/g, ' ')
  return words.charAt(0).toUpperCase() + words.slice(1)
}

/** What a batch turn recorded for a grist, hop or addition row (D66 Stop 5); null until checked. */
export interface BrewLogRecorded {
  lot?: string
  lb?: string | null
  /** A hop line's actual IBU. */
  ibu?: string | null
  amount?: string | null
  /** lb that had no lot to come from ("Source needed"), or false. */
  source_needed?: string | false | null
}

/**
 * D68 §7 (Stop 4), D66 Stop 5 (6712): the Brew Log sheet, already worded and
 * rounded. A batch turn's carries what was recorded (`recorded`, `values`,
 * the header's Batch #, Date, Brewer and actual IBU).
 */
export interface BrewLog {
  header: {
    /** Null on a recipe-less turn's sheet (D66 Stop 5, LEAD 3). */
    recipe: string | null
    version: string | null
    recipe_less?: boolean
    draft: boolean
    based_on: string | null
    /** Stop 7 gap 15: the base is a draft; then its nearest published version. */
    based_on_draft?: boolean
    based_on_published?: string | null
    /** Stop 7c (gap 28): that base's recipe, when it's another recipe (a copy's). */
    based_on_recipe?: string | null
    based_on_published_recipe?: string | null
    turn: number
    yield: string | null
    efficiency: string | null
    og: string | null
    eog: string | null
    /** D72 Stop 6e §3: the brand's Effective OG target, °P. */
    eog_target?: string | null
    ibu: string | null
    ibu_target: string | null
    ibu_equation: string
    srm: string | null
    srm_target: string | null
    abv: string | null
    notes: string | null
    batch_number?: string | null
    date?: string | null
    brewer?: string | null
    ibu_actual?: string | null
  }
  /** `recorded`: a batch turn's amounts checked, by step (D72 Stop 6e gap 33). */
  salts: { salt_id?: number; name: string; mash: string | null; lauter: string | null; kettle: string | null; recorded?: Partial<Record<'mash' | 'lauter' | 'kettle', string | null>> }[]
  water: { ion: string; ppm: string | null }[]
  grist: { line_id?: number; malt: string | null; lot: string | null; lb: string | null; extract: string | null; recorded?: BrewLogRecorded | null }[]
  total_grist: string | null
  additions: { line_id?: number; item: string | null; unit: string | null; amount: string | null; when: string; recorded?: BrewLogRecorded | null }[]
  /** `calc_ibu`: the line's IBU as planned (D72 Stop 6e §4); `recorded.ibu` its actual. */
  hops: { line_id?: number; lot: string | null; hop: string; hop_form?: string | null; lb: string | null; when: string; calc_ibu?: string | null; recorded?: BrewLogRecorded | null }[]
  /** D72 Stop 6e §4: the hops' total weight (used where checked, else the plan). */
  hop_total_lb?: string | null
  kettle_fill: number[]
  /** A batch turn's kettle fill readings by bbl: grant gravity, grant pH, kettle gravity, kettle pH (D72 Stop 6e). */
  kettle_fill_values?: Record<string, (string | null)[]>
  steps: { kind: 'time' | 'reading'; label: string; target: string | null; split: boolean; keys?: string[] | null; values?: (string | null)[] }[]
  /** A batch turn's own notes. */
  turn_notes?: string | null
  recorded?: boolean
}

/** D66 Stop 5 (6712.1): `GET /api/brew_log`: the sheet and everything the page shows, in one read. */
export interface BrewLogRead {
  /** Null for a batch turn with no recipe. */
  data: BrewLog | null
  recipe: Recipe | null
  version: { id: number; recipe_id: number; label: string; own_recipe: boolean } | null
  batch: { id: number; label: string; title: string; turns: { number: number; status: string }[] } | null
  turn: { number: number; of: number | null; status: string | null; brew_date: string | null; recorded: boolean; recipe_less: boolean }
  settings: { ibu_equation: string; ibu_tolerance: string | number | null }
}

export type BrewLogSource = { versionId: number; turn: number } | { batchId: number; turn: number }

export async function getBrewLog(src: BrewLogSource): Promise<BrewLogRead> {
  const params = 'versionId' in src ? { version_id: src.versionId, turn: src.turn } : { batch_id: src.batchId, turn: src.turn }
  return (await api.get<BrewLogRead>('/api/brew_log', { params })).data
}
