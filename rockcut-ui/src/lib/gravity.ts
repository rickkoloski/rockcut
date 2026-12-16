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

/** "14.5 °P" (1 decimal). */
export const platoText = (p: number | null | undefined) => (p == null || !Number.isFinite(p) ? '' : `${p.toFixed(1)} °P`)

/** "1.059" (3 decimals). */
export const sgText = (s: number | null | undefined) => (s == null || !Number.isFinite(s) ? '' : s.toFixed(3))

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
 * What a gravity field's text means: `{sg}` to store (4 places), an error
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
    return { sg: Math.round(sg(n) * 10000) / 10000 }
  }
  if (!(n >= 0.95 && n <= 1.2)) return { error: SG_REFUSAL }
  return { sg: Math.round(n * 10000) / 10000 }
}
