import { abvText, platoText, sgText } from '../../../lib/gravity'
import { num, type TurnTargets } from '../../../lib/brewDay'

// D72 Stop 1: the targets table's words and differences (TargetsTable.tsx);
// the numbers are the API's (D66 §5.5), only the differences from the recipe here.

export const dash = '—'
export const ibuText = (v: number | null | undefined) => (v == null ? dash : num(v, 1))
// D69 QA fix 2: ABV one way everywhere (`abvText`, "6.0 %").
export const pct = (v: number | null | undefined) => (v == null ? dash : abvText(v))
export const srmText = (v: number | null | undefined) => (v == null ? dash : num(v, 1))
export const bbl = (v: number | null | undefined) => (v == null ? dash : `${num(v, 2)} bbl`)

/** "0.5 under recipe", "0.2 over recipe", or null when on it (or unknown). */
function off(value: number | null | undefined, recipe: number | null | undefined, places: number, unit = ''): { text: string; warn: boolean } | null {
  if (value == null || recipe == null) return null
  const d = Math.round((value - recipe) * 10 ** places) / 10 ** places
  if (d === 0) return { text: 'on recipe', warn: false }
  return { text: `${num(Math.abs(d), places)}${unit} ${d < 0 ? 'under' : 'over'} recipe`, warn: true }
}

/**
 * D72 Stop 6a gap 1: the IBU difference is from the recipe's expected IBU
 * (the Recipe expected row), never the brand target (its own row above).
 * Inside the brewery's IBU tolerance it stays green.
 */
function ibuOff(t: TurnTargets): { text: string; warn: boolean } | null {
  const o = off(t.ibu_projected, t.ibu_recipe, 1)
  if (!o || !o.warn) return o
  const d = Math.abs(t.ibu_projected - (t.ibu_recipe as number))
  if (t.ibu_tolerance != null && d <= t.ibu_tolerance + 1e-9) return { text: `${o.text}, within tolerance`, warn: false }
  return o
}

interface Figures {
  og: { recorded: string; projected: string; off: ReturnType<typeof off> }
  abv: { recorded: string; projected: string; off: ReturnType<typeof off> }
  ibu: { recorded: string; projected: string; off: ReturnType<typeof off> }
  srm: { recorded: string; projected: string }
  vol: { recorded: string; projected: string }
}

export function figures(t: TurnTargets): Figures {
  return {
    og: { recorded: t.og_measured ? 'OG measured' : 'Expected', projected: `${platoText(t.expected_og)} (${sgText(t.expected_og_sg)})`, off: off(t.expected_og, t.og, 1) },
    abv: { recorded: t.og_measured ? 'From the measured OG' : 'Not measured yet', projected: pct(t.abv), off: off(t.abv, t.recipe?.abv, 1) },
    ibu: { recorded: `${ibuText(t.ibu_turn)} added so far`, projected: ibuText(t.ibu_projected), off: ibuOff(t) },
    srm: { recorded: 'With every line', projected: srmText(t.srm) },
    vol: { recorded: t.volume_measured ? 'Measured' : 'Expected', projected: bbl(t.volume_expected) },
  }
}

/** The closed form: one line of the current turn's projections. */
export function projectionsText(t: TurnTargets, short = false): string {
  const f = figures(t)
  const og = `OG ${platoText(t.expected_og)}${f.og.off && f.og.off.warn ? ` (${f.og.off.text.replace(' recipe', '')})` : ''}`
  if (short) return [`OG → ${platoText(t.expected_og)}${f.og.off && f.og.off.warn ? ` ${f.og.off.text.replace(' recipe', '')}` : ''}`, `IBU ${f.ibu.projected}`, f.vol.projected].join(' · ')
  return `Current turn, projected: ${[og, `ABV ${f.abv.projected}`, `IBU ${f.ibu.projected}`, `SRM ${f.srm.projected}`, f.vol.projected].join(' · ')}`
}

