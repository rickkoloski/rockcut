// D68 Stop 3 (lead decisions 5): a recipe line's amount as typed, read the
// way the API reads it (`RockcutApi.Recipes.Amount`; its moduledoc table is
// the contract, and amountExpr.test.ts runs every case of it). The editor
// shows the parsed value at once and the sentence on a bad entry; the
// server's answer wins.
//
// Numbers with + − x × * / ( ) (`-` and `−` subtract; `x`, `X`, `×`, `*`
// multiply), then an optional unit converted to the line's unit, kept to 4
// decimals (half up). A blank clears.

export const BAD_AMOUNT = 'Use numbers with + − x / ( ), such as 55 x 1.5'
export const NEGATIVE_AMOUNT = "Amounts can't be negative."
/** Stop 7 gap 3: a line's amount can't be cleared (✕ removes the line). */
export const EMPTY_AMOUNT = 'Enter an amount. To remove the line, use ✕.'

// Stop 7 gap 19: 10,000 lb on one line, in the line's unit (volumes as
// water), as `Recipes.Amount.max/1`.
const MAX: Record<string, number> = { lb: 10_000, oz: 160_000, g: 4_536_000, kg: 4_536, mL: 4_536_000, L: 4_536, 'fl oz': 153_000, gal: 1_198, each: 10_000 }
export const maxAmount = (unit: string) => MAX[unit] ?? 10_000
export const maxMessage = (unit: string) => `Use at most ${maxAmount(unit).toLocaleString('en-US')} ${unit} on one line.`
/** Stop 7 gap 20: nothing non-zero is stored as 0. */
export const smallestMessage = (unit: string) => `The smallest amount is 0.0001 ${unit}.`

export type AmountResult = { ok: true; value: string | null } | { ok: false; error: string }

const ALIASES: Record<string, string> = {
  lb: 'lb',
  lbs: 'lb',
  pound: 'lb',
  pounds: 'lb',
  oz: 'oz',
  ounce: 'oz',
  ounces: 'oz',
  g: 'g',
  gram: 'g',
  grams: 'g',
  kg: 'kg',
  ml: 'mL',
  l: 'L',
  'fl oz': 'fl oz',
  gal: 'gal',
  each: 'each',
  ea: 'each',
  tablet: 'each',
  tablets: 'each',
}

const G_PER_LB = 453.59237
const WEIGHT_LB: Record<string, number> = { lb: 1, oz: 1 / 16, g: 1 / G_PER_LB, kg: 1000 / G_PER_LB }
const VOLUME_ML: Record<string, number> = { mL: 1, L: 1000, 'fl oz': 29.5735295625, gal: 3.785411784 * 1000 }

/** `amount` from one unit to another of the same kind; null when they don't convert. */
export function convertUnits(amount: number, from: string, to: string): number | null {
  if (from === to) return amount
  if (from in WEIGHT_LB && to in WEIGHT_LB) return (amount * WEIGHT_LB[from]) / WEIGHT_LB[to]
  if (from in VOLUME_ML && to in VOLUME_ML) return (amount * VOLUME_ML[from]) / VOLUME_ML[to]
  return null
}

type Token = { kind: 'num'; value: number } | { kind: 'op'; op: '+' | '-' | '*' | '/' } | { kind: 'open' } | { kind: 'close' }

function tokenize(expr: string): Token[] | null {
  const tokens: Token[] = []
  let i = 0
  while (i < expr.length) {
    const c = expr[i]
    if (c === ' ' || c === '\t' || c === ' ') {
      i += 1
    } else if (c === '+') {
      tokens.push({ kind: 'op', op: '+' })
      i += 1
    } else if (c === '-' || c === '−') {
      tokens.push({ kind: 'op', op: '-' })
      i += 1
    } else if (c === 'x' || c === 'X' || c === '*' || c === '×') {
      tokens.push({ kind: 'op', op: '*' })
      i += 1
    } else if (c === '/') {
      tokens.push({ kind: 'op', op: '/' })
      i += 1
    } else if (c === '(') {
      tokens.push({ kind: 'open' })
      i += 1
    } else if (c === ')') {
      tokens.push({ kind: 'close' })
      i += 1
    } else {
      const m = /^(\d+(?:\.\d*)?|\.\d+)/.exec(expr.slice(i))
      if (!m) return null
      tokens.push({ kind: 'num', value: Number(m[1]) })
      i += m[1].length
    }
  }
  return tokens
}

// Recursive descent: sum of products of signed factors.
function evaluate(tokens: Token[]): number | null {
  let pos = 0
  const peek = () => tokens[pos]
  const factor = (): number => {
    const t = tokens[pos]
    if (!t) throw new Error('bad')
    if (t.kind === 'op' && t.op === '-') {
      pos += 1
      return -factor()
    }
    if (t.kind === 'op' && t.op === '+') {
      pos += 1
      return factor()
    }
    if (t.kind === 'num') {
      pos += 1
      return t.value
    }
    if (t.kind === 'open') {
      pos += 1
      const v = sum()
      const close = tokens[pos]
      if (!close || close.kind !== 'close') throw new Error('bad')
      pos += 1
      return v
    }
    throw new Error('bad')
  }
  const product = (): number => {
    let left = factor()
    for (let t = peek(); t && t.kind === 'op' && (t.op === '*' || t.op === '/'); t = peek()) {
      pos += 1
      const right = factor()
      if (t.op === '/' && right === 0) throw new Error('bad')
      left = t.op === '*' ? left * right : left / right
    }
    return left
  }
  const sum = (): number => {
    let left = product()
    for (let t = peek(); t && t.kind === 'op' && (t.op === '+' || t.op === '-'); t = peek()) {
      pos += 1
      const right = product()
      left = t.op === '+' ? left + right : left - right
    }
    return left
  }
  try {
    const v = sum()
    return pos === tokens.length ? v : null
  } catch {
    return null
  }
}

/** Half up to 4 decimals, as a plain string ("82.5", "0.2205"). */
function plain(n: number): string {
  const r = Math.round((n + Number.EPSILON) * 10000) / 10000
  return String(Number(r.toFixed(4)))
}

/**
 * `text` as an amount in `lineUnit`. `label` is the product's own unit word
 * ("tablets", "bricks"), read as `each`.
 */
export function parseAmount(text: string | null | undefined, lineUnit: string, label?: string | null): AmountResult {
  const t = (text ?? '').trim()
  if (t === '') return { ok: true, value: null }
  if (t.includes(',')) return { ok: false, error: BAD_AMOUNT }
  const m = /^(.*[\d)])\s*([^\d)]*)$/s.exec(t)
  if (!m) return { ok: false, error: BAD_AMOUNT }
  const [, expr, rawUnit] = m
  let unit = lineUnit
  const word = rawUnit.trim().toLowerCase().replace(/\s+/g, ' ')
  if (word !== '') {
    const alias = ALIASES[word] ?? (label && word === label.toLowerCase() ? 'each' : undefined)
    if (!alias || (alias === 'each' && lineUnit !== 'each')) return { ok: false, error: BAD_AMOUNT }
    unit = alias
  }
  const tokens = tokenize(expr)
  if (!tokens) return { ok: false, error: BAD_AMOUNT }
  const value = evaluate(tokens)
  if (value === null || !Number.isFinite(value)) return { ok: false, error: BAD_AMOUNT }
  if (value < 0) return { ok: false, error: NEGATIVE_AMOUNT }
  const converted = convertUnits(value, unit, lineUnit)
  if (converted === null) return { ok: false, error: BAD_AMOUNT }
  if (converted > maxAmount(lineUnit)) return { ok: false, error: maxMessage(lineUnit) }
  if (converted > 0 && plain(converted) === '0') return { ok: false, error: smallestMessage(lineUnit) }
  return { ok: true, value: plain(converted) }
}
