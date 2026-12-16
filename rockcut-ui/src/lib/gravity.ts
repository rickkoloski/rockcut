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
/** Whether `text` typed in a field in `unit` is read as SG (§8: either is accepted). */
export function typedAsSg(text: string, unit: GravityUnit): boolean {
  const n = Number(text.trim())
  return unit === 'sg' ? n < 2 : n >= 0.95 && n <= 1.2
}

export function parseGravity(text: string, unit: GravityUnit): { sg: number } | { error: string } | null {
  const t = text.trim()
  if (t === '') return null
  if (!/^-?\d*\.?\d+$/.test(t)) return { error: 'Enter a number.' }
  const n = Number(t)
  const s = typedAsSg(t, unit) ? n : sg(n)
  if (!(s >= 0.95 && s <= 1.2)) return { error: 'Enter a gravity between 0.950 and 1.200 SG (about −12.8 to 45 °P).' }
  return { sg: Math.round(s * 10000) / 10000 }
}
