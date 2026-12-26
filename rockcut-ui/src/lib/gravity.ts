// D66 §8 (4987): °Plato and specific gravity. The same cubic as the API's
// `Recipes.Calc.plato/1` and `sg/1` (the workbook's); no other conversion is
// used anywhere. Both sides are tested against one table
// (`rockcut_api/test/fixtures/d66/gravity_table.json`).

/** °P from SG: the workbook's cubic. */
export function plato(sg: number): number {
  return -616.868 + 1111.14 * sg - 630.272 * sg * sg + 135.997 * sg * sg * sg
}

/** SG from °P: the cubic solved by Newton's method from 1 + P/250. */
export function sg(p: number): number {
  let x = 1 + p / 250
  for (let i = 0; i < 50; i++) {
    const f = plato(x) - p
    const d = 1111.14 - 2 * 630.272 * x + 3 * 135.997 * x * x
    const next = x - f / d
    if (Math.abs(next - x) < 1e-12) return next
    x = next
  }
  return x
}

export type GravityUnit = 'plato' | 'sg'

/**
 * D69 QA fix 1 (GAP 4): `x` to `places` decimals, half up, as the API rounds:
 * SG 3, °P 1. `toFixed` alone works on the float, so 1.0115 converted to °P
 * and back (1.01149999…) read 1.011 in one place and 1.012 in another.
 */
export function fixedHalfUp(x: number, places: number): string {
  const f = 10 ** places
  const clean = Number(x.toPrecision(12))
  return (Math.sign(clean) * Math.round(Math.abs(clean) * f) / f).toFixed(places)
}

/**
 * D69 QA fix 2: ABV, one way everywhere: one decimal, half up, a space
 * before the sign ("6.0 %", "6.5 %"); "—" when unknown.
 */
export function abvText(n: number | string | null | undefined): string {
  const v = n == null || n === '' ? NaN : Number(n)
  return Number.isFinite(v) ? `${fixedHalfUp(v, 1)} %` : '—'
}

/** "14.5 °P" (1 decimal). */
export const platoText = (p: number | null | undefined) => (p == null || !Number.isFinite(p) ? '' : `${fixedHalfUp(p, 1)} °P`)

/**
 * D66 local QA gap 4: a gravity as a field shows it, so what was typed comes
 * back: °P to at most 2 decimals ("14.22", "14.2"), SG to at most 4 and at
 * least 3 ("1.059", "1.0578"). Stored SG has 6 places, enough for both.
 */
export const platoEntry = (p: number) => String(Math.round(p * 100) / 100)
export function sgEntry(s: number): string {
  const t = String(Math.round(s * 10000) / 10000)
  const decimals = t.includes('.') ? t.length - t.indexOf('.') - 1 : 0
  return decimals >= 3 ? t : s.toFixed(3)
}

/** Stored SG: 6 places (°P to 2 decimals round-trips). */
export const SG_PLACES = 6
const roundSg = (s: number) => Math.round(s * 1e6) / 1e6
/** The SG as a gravity field's callers send it. */
export const sgToSend = (s: number) => s.toFixed(SG_PLACES)

/** "1.059" (3 decimals). */
export const sgText = (s: number | null | undefined) => (s == null || !Number.isFinite(s) ? '' : fixedHalfUp(s, 3))

/** "14.5 °P (1.059)": °P with SG beside it, from an SG. */
export function gravityText(sgValue: number | string | null | undefined): string {
  if (sgValue == null || sgValue === '') return ''
  const s = Number(sgValue)
  if (!Number.isFinite(s)) return ''
  return `${platoText(plato(s))} (${sgText(s)})`
}

/**
 * What a gravity field's text means: `{sg}` stored, or an error sentence.
 * `unit` is what the field is in; a number from 0.95 to 1.2 typed in °P is
 * read as SG and one over 2 typed in SG as °P ("SG accepted", §8). The API's
 * range is SG 0.950–1.200.
 */
/** °P from −13.5 to 43.9 is SG 0.950–1.200, the API's range. */
export const PLATO_MIN = -13.5
export const PLATO_MAX = 43.9

/** The API's sentences, word for word. */
export const PLATO_REFUSAL = 'Enter °P from −13.5 to 43.9 with up to two decimals. For an SG like 1.059, switch to SG.'
export const SG_REFUSAL = 'Enter SG from 0.950 to 1.200. For °P like 14.5, switch to °P.'

/**
 * What a gravity field's text means: `{sg}` to store (6 places), an error
 * sentence, or null when empty. Matt (D66 Stop 3): the unit is the field's
 * toggle, never a guess. In °P every number is °P (−13.5 to 43.9, up to
 * two decimals as typed, so 1.0, 1.05 and 14.25 are °P and 1.059 or 1.050
 * is refused with "switch to SG"); in SG every number is SG (0.950–1.200).
 */
export function parseGravity(text: string, unit: GravityUnit): { sg: number } | { error: string } | null {
  const t = text.trim()
  if (t === '') return null
  if (!/^-?\d*\.?\d+$/.test(t)) return { error: 'Enter a number.' }
  const n = Number(t)
  if (unit === 'plato') {
    const decimals = t.includes('.') ? t.length - t.indexOf('.') - 1 : 0
    if (n < PLATO_MIN || n > PLATO_MAX || decimals > 2) return { error: PLATO_REFUSAL }
    return { sg: roundSg(sg(n)) }
  }
  if (!(n >= 0.95 && n <= 1.2)) return { error: SG_REFUSAL }
  return { sg: roundSg(n) }
}

/**
 * D72 Stop 6a gap 12 (7098, L10): a turn reading's body from a gravity
 * field's commit. °P goes as typed with `unit: 'plato'` (the API converts
 * it and keeps the decimals typed, so 14.22 stays 14.22 and 14.2 stays
 * 14.2 in every log). Stop 6b gap 12: SG goes as typed with `unit: 'sg'`
 * (1.0577 stays 1.0577 in every log); with nothing typed, the SG. Null clears
 * the reading.
 */
export function gravityReadingBody(sgValue: number | null, typed?: { text: string; unit: GravityUnit }): { value: string; unit?: GravityUnit } | null {
  if (sgValue == null) return null
  if (typed) return { value: typed.text, unit: typed.unit }
  return { value: sgToSend(sgValue) }
}

/** "14.22" as typed; ".5" → "0.5" and "-.5" → "-0.5" (a whole number before the point). D72 Stop 6a gap 12. */
export function typedNumber(text: string): string {
  return text.trim().replace(/^(-?)\./, '$10.')
}
