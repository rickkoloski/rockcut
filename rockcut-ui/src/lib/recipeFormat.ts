// D68 §2.18 (Stop 3): numbers in the recipe editor. Volumes always 2
// decimals; mash efficiency 1; pounds and salt ounces at least 1 decimal,
// more when typed (330.0, 0.25); quantities line up on the decimal point
// (`splitDecimal` gives the two halves a cell aligns).

const num = (v: number | string | null | undefined): number | null => {
  if (v === null || v === undefined || v === '') return null
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? n : null
}

const fixed = (v: number | string | null | undefined, places: number): string => {
  const n = num(v)
  return n === null ? '' : n.toFixed(places)
}

/** Volumes (bbl): always 2 decimals. */
export const fmtVolume = (v: number | string | null | undefined) => fixed(v, 2)

/** Mash efficiency (%): 1 decimal. */
export const fmtEfficiency = (v: number | string | null | undefined) => fixed(v, 1)

/** °P, IBU, SRM, ABV and the like: 1 decimal. */
export const fmtOne = (v: number | string | null | undefined) => fixed(v, 1)

/** Places a stored amount was typed with ("82.5" → 1, "0.25" → 2), at most 4. */
export const typedPlaces = (stored: number | string | null | undefined): number => {
  if (stored === null || stored === undefined) return 0
  const text = String(stored)
  const dot = text.indexOf('.')
  return dot < 0 ? 0 : Math.min(4, text.length - dot - 1)
}

/** Pounds and salt ounces: at least 1 decimal, more when the stored amount has more. */
export const fmtWeight = (v: number | string | null | undefined, stored?: number | string | null) =>
  fixed(v, Math.max(1, typedPlaces(stored ?? v)))

/** Any other amount (g, mL, tablets): as stored, no padding. */
export const fmtPlain = (v: number | string | null | undefined): string => {
  const n = num(v)
  return n === null ? '' : String(Number(n.toFixed(4)))
}

/** "82.5" → ["82", ".5"]; "16" → ["16", ""]: the halves a decimal-aligned cell shows. */
export function splitDecimal(text: string): [string, string] {
  const dot = text.indexOf('.')
  return dot < 0 ? [text, ''] : [text.slice(0, dot), text.slice(dot)]
}
