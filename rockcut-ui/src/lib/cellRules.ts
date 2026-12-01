// D68 Stop 7 (gaps 4, 19): the editor's number cells check what's typed the
// way amounts do, against the API's own limits (`Recipes.Line`, `Step`,
// `Salt`, `Version` changesets): a sentence, the cell red, nothing sent, the
// typed text kept. Blank clears unless `required`.

export interface NumberRule {
  min: number
  max: number
  /** Decimal places allowed (0: whole numbers). */
  places: number
  /** More than `min`, not equal to it. */
  aboveMin?: boolean
  required?: boolean
  /** The sentence for a value out of range ("Minutes run from 0 to 600."). */
  range: string
}

const fmt = (n: number) => n.toLocaleString('en-US')

/** The sentence for `text` under `rule`, or null when it's fine. */
export function checkNumber(text: string, rule: NumberRule): string | null {
  const t = text.trim()
  if (t === '') return rule.required ? 'Enter a number.' : null
  if (!/^(\d+(\.\d*)?|\.\d+)$/.test(t)) return t.startsWith('-') && /^-\d/.test(t) ? rule.range : 'Use a number, such as 12 or 12.5.'
  const n = Number(t)
  if (n < rule.min || n > rule.max || (rule.aboveMin && n <= rule.min)) return rule.range
  const decimals = t.includes('.') ? t.split('.')[1].length : 0
  if (decimals > rule.places) return rule.places === 0 ? 'Use a whole number.' : `Use at most ${rule.places} ${rule.places === 1 ? 'decimal' : 'decimals'}.`
  return null
}

const rule = (min: number, max: number, places: number, range: string, extra: Partial<NumberRule> = {}): NumberRule => ({ min, max, places, range, ...extra })

export const RULES = {
  /** A line's or a mash step's minutes (0–600, 1 decimal). */
  minutes: rule(0, 600, 1, 'Minutes run from 0 to 600.'),
  /** A fermenter addition's day (0–365, whole). */
  day: rule(0, 365, 0, 'Day runs from 0 to 365.'),
  /** A mash step's temperature (°F). */
  stepTemp: rule(32, 212, 1, 'Use a temperature from 32 to 212 °F.'),
  /** A salt in one place (gap 19: 10 lb). */
  saltOz: rule(0, 160, 3, 'Use at most 160 oz (10 lb) of a salt in one place.'),
  pitchRate: rule(0.1, 5, 2, 'Pitch rate runs from 0.1 to 5.'),
  yield: rule(0, 100, 2, 'Target yield is more than 0 and at most 100 bbl.', { aboveMin: true, required: true }),
  loss: rule(0, 20, 2, 'Use from 0 to 20 bbl.', { required: true }),
  efficiency: rule(0, 100, 1, 'Mash efficiency is more than 0 and at most 100%.', { aboveMin: true, required: true }),
  boil: rule(0, 600, 0, 'Boil time runs from 0 to 600 minutes.', { required: true }),
  temp: rule(32, 212, 1, 'Use a temperature from 32 to 212 °F.'),
  restMin: rule(0, 600, 0, 'Use from 0 to 600 minutes.'),
} satisfies Record<string, NumberRule>

export { fmt as formatNumber }
