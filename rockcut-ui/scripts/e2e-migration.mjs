// D73 Stop 1b: can a new migration be read as "only adds"? Used by
// scripts/e2e-select.mjs; tested by scripts/e2e-migration.test.mjs.
//
// It reads the statements of `change` (or `up`) one by one and knows only the
// ones listed here: a new table, an index, and a column that is nullable or has
// a default. Any other statement makes it not additive, so a migration this
// can't read with certainty is a full run.

/** The code without its comments; a `#` inside a string stays. */
function stripComments(text) {
  return text.split('\n').map((line) => {
    let quoted = false
    for (let i = 0; i < line.length; i++) {
      if (line[i] === '\\') i++
      else if (line[i] === '"') quoted = !quoted
      else if (line[i] === '#' && !quoted) return line.slice(0, i)
    }
    return line
  }).join('\n')
}

/** Statements, one string each: a line that ends inside brackets or after a comma or operator goes on. */
function statements(body) {
  const out = []
  let cur = ''
  for (const raw of body.split('\n')) {
    const line = raw.trim()
    if (!line) continue
    cur = cur ? `${cur} ${line}` : line
    const bare = cur.replace(/"(?:\\.|[^"\\])*"/g, '""')
    const depth = (bare.match(/[([{]/g) || []).length - (bare.match(/[)\]}]/g) || []).length
    if (depth > 0 || /(?:,|\|>|<>|=)$/.test(bare)) continue
    out.push(cur)
    cur = ''
  }
  if (cur) out.push(cur)
  return out
}

const CREATE_TABLE = /^create(?:_if_not_exists)?(?: |\()table\(:(\w+)(?:, [^()]*)?\)\)?( do)?$/
const INDEX = /^create(?:_if_not_exists)?(?: |\()(?:unique_)?index\(:(\w+), .*\)$/
const ALTER = /^alter(?: |\()table\(:(\w+)\)\)? do$/
const ADD = /^add(?:_if_not_exists)?(?: |\():\w+, .+$/

/**
 * { additive: true, tables, references } or { additive: false, why }.
 * `tables`: created, altered or indexed. `references`: tables a new column
 * points at (deleting a row there can be refused now).
 */
export function readMigration(source) {
  const no = (why) => ({ additive: false, why })
  const text = stripComments(source.replace(/^ *@moduledoc """\n[\s\S]*?^ *"""$/gm, ''))
  const defs = [...text.matchAll(/^( *)def (change|up)\b(.*)$/gm)]
  if (defs.length !== 1) return no(defs.length ? 'more than one change/up' : 'no change or up')
  const [head, indent, name, rest] = defs[0]
  if (rest.trim() !== 'do') return no(`def ${name} isn't a plain do block`)
  const after = text.slice(defs[0].index + head.length)
  const end = after.search(new RegExp(`^${indent}end\\s*$`, 'm'))
  if (end < 0) return no(`the end of ${name} wasn't found`)
  if (/"""|~[a-zA-Z]/.test(after.slice(0, end))) return no(`${name} holds a heredoc or a sigil`)

  const tables = new Set()
  const references = new Set()
  let block = null // 'create' | 'alter'
  for (const s of statements(after.slice(0, end))) {
    const unknown = () => no(`it has more than additions: ${s.slice(0, 80)}`)
    if (/\b(?:fragment|execute)\b|\|>|;/.test(s)) return unknown()
    if (block) {
      if (s === 'end') {
        block = null
        continue
      }
      if (/^timestamps\(.*\)$/.test(s)) {
        if (block === 'alter') return unknown()
        continue
      }
      if (!ADD.test(s)) return unknown()
      // An existing row has no value for a required column with no default.
      if (block === 'alter' && /\bnull: false\b/.test(s) && !/\bdefault: (?!nil\b)/.test(s)) return unknown()
      for (const m of s.matchAll(/\breferences\(:?"?(\w+)/g)) references.add(m[1])
      continue
    }
    const m = CREATE_TABLE.exec(s)
    if (m) {
      tables.add(m[1])
      if (m[2]) block = 'create'
      continue
    }
    const i = INDEX.exec(s)
    if (i) {
      tables.add(i[1])
      continue
    }
    const a = ALTER.exec(s)
    if (!a) return unknown()
    tables.add(a[1])
    block = 'alter'
  }
  if (block) return no('a block never ends')
  if (!tables.size) return no('it touches no table this can read')
  return { additive: true, tables: [...tables], references: [...references].filter((t) => !tables.has(t)) }
}
