#!/usr/bin/env node
// D70 Stop 7 (spec §3.7): refresh tests/SELECTOR_LOG.md from the code.
//
//   node scripts/selector-log.mjs           rewrite the log; print what changed
//   node scripts/selector-log.mjs --check   change nothing; exit 1 if the log is stale or has unmarked rows
//
// Lists, under tests/: every raw locator call (`locator`, `frameLocator`) with a
// CSS, text or XPath selector, and every `.nth()`, `.first()` and `.last()`.
// `getByText` isn't listed: role, label and text queries are fine (conv 80).
//
// Each item has a stable id: a hash of its file, kind, expression text and its
// occurrence index among identical expressions in that file. The line number is
// not in the id, so moving code keeps the row's mark and notes. Marks live in the
// log itself (the "testid", "component", "mark" and "notes" cells, read back on
// every refresh): record a classification once. An item gone from the code is
// dropped and the refresh names it; a new one comes in unmarked.

import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const TESTS = path.join(ROOT, 'tests')
const LOG = path.join(TESTS, 'SELECTOR_LOG.md')
const CHECK = process.argv.includes('--check')

// ── Files and projects ────────────────────────────────────────────────────
function walk(dir) {
  const out = []
  for (const name of readdirSync(dir)) {
    if (name.startsWith('.') || name === 'node_modules') continue
    const p = path.join(dir, name)
    if (statSync(p).isDirectory()) out.push(...walk(p))
    else if (name.endsWith('.ts')) out.push(p)
  }
  return out
}
const files = walk(TESTS).map((f) => path.relative(TESTS, f)).sort()

// A spec's project from playwright.config.ts's testMatch/testIgnore (same order of checks as the config).
function specProject(f) {
  if (f === 'auth.setup.ts') return 'setup'
  if (!f.endsWith('.spec.ts')) return null
  if (/^pwa-update\//.test(f)) return 'pwa-update'
  if (/beer-board-replace\.spec\.ts$/.test(f)) return 'board-replace'
  if (/task-board-.*\.spec\.ts$/.test(f)) return 'brewery-board'
  for (const [dir, p] of [['production', 'production'], ['ideas', 'idea-boards'], ['owners', 'owners'], ['d58', 'd58'], ['timeoff', 'timeoff'], ['ingredients', 'ingredients'], ['recipes', 'recipes']]) {
    if (f.startsWith(`regression/${dir}/`)) return p
  }
  return 'chromium'
}
// A helper's projects: those of the specs that import it, directly or through other helpers.
const imports = {}
for (const f of files) {
  const src = readFileSync(path.join(TESTS, f), 'utf8')
  imports[f] = [...src.matchAll(/from\s+['"](\.{1,2}\/[^'"]+)['"]/g)].map((m) => path.normalize(path.join(path.dirname(f), m[1])) + (m[1].endsWith('.ts') ? '' : '.ts')).filter((x) => files.includes(x))
}
function projectsOf(f) {
  const own = specProject(f)
  if (own) return [own]
  const seen = new Set([f])
  const out = new Set()
  const queue = [f]
  while (queue.length) {
    const h = queue.shift()
    for (const g of files) {
      if (!imports[g].includes(h) || seen.has(g)) continue
      seen.add(g)
      const p = specProject(g)
      if (p) out.add(p)
      else queue.push(g)
    }
  }
  return [...out].sort()
}

// ── Items ─────────────────────────────────────────────────────────────────
const squash = (s) => s.replace(/\s+/g, ' ').trim()
function selectorKind(arg) {
  if (!arg) return 'css'
  if (!ts.isStringLiteral(arg) && !ts.isNoSubstitutionTemplateLiteral(arg) && !ts.isTemplateExpression(arg)) return 'css (dynamic)'
  const text = arg.getText().slice(1, -1)
  if (/^(xpath=|\/\/|\.\.)/.test(text)) return 'xpath'
  if (/^text[=/]|:has-text\(|:text\(|:text-is\(/.test(text)) return 'text'
  return 'css'
}
function itemsOf(f) {
  const src = readFileSync(path.join(TESTS, f), 'utf8')
  const sf = ts.createSourceFile(f, src, ts.ScriptTarget.Latest, true)
  const out = []
  const visit = (node) => {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const name = node.expression.name.text
      const line = sf.getLineAndCharacterOfPosition(node.expression.name.getStart(sf)).line + 1
      if (['locator', 'frameLocator', '$', '$$'].includes(name) && node.arguments.length) {
        const arg = node.arguments[0]
        out.push({ kind: name === 'frameLocator' ? 'frameLocator' : selectorKind(arg), line, expr: squash(`${name}(${arg.getText(sf)})`) })
      } else if (['nth', 'first', 'last'].includes(name) && node.arguments.length <= 1) {
        out.push({ kind: name, line, expr: squash(node.getText(sf)) })
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(sf)
  const seen = {}
  return out.map((it) => {
    const k = `${it.kind}\u0000${it.expr}`
    seen[k] = (seen[k] || 0) + 1
    const id = createHash('sha1').update(`${f}\u0000${k}\u0000${seen[k]}`).digest('hex').slice(0, 8)
    return { ...it, file: f, id }
  })
}
const items = files.flatMap(itemsOf)
const projects = Object.fromEntries(files.map((f) => [f, projectsOf(f)]))

// ── The old log's marks ───────────────────────────────────────────────────
const cell = (s) => s.replace(/\|/g, '\\|')
const uncell = (s) => s.replace(/\\\|/g, '|').trim()
const old = {}
const oldText = existsSync(LOG) ? readFileSync(LOG, 'utf8') : ''
for (const line of oldText.split('\n')) {
  const m = line.match(/^\| `([0-9a-f]{8})` \|/)
  if (!m) continue
  const cells = line.slice(1, -1).split(/(?<!\\)\|/).map(uncell)
  // id, file:line, project, kind, selector, testid, component, mark, notes
  old[m[1]] = { location: cells[1], testid: cells[5], component: cells[6], mark: cells[7], notes: cells[8] ?? '' }
}

// ── Write ─────────────────────────────────────────────────────────────────
const markOf = (it) => old[it.id]?.mark || ''
const isStandIn = (m) => /^stand-in/.test(m)
const isIntentional = (m) => /^intentional/.test(m)
const count = (xs, key) => xs.reduce((a, x) => ((a[key(x)] = (a[key(x)] || 0) + 1), a), {})
const table = (obj, head) => [`| ${head} | items |`, '|---|---|', ...Object.entries(obj).sort((a, b) => b[1] - a[1]).map(([k, v]) => `| ${k} | ${v} |`)].join('\n')

const byKind = count(items, (x) => x.kind)
const byProject = count(items, (x) => projects[x.file].join(', ') || '(no spec imports it)')
const marks = { 'stand-in': 0, intentional: 0, unmarked: 0 }
for (const it of items) marks[isStandIn(markOf(it)) ? 'stand-in' : isIntentional(markOf(it)) ? 'intentional' : 'unmarked']++
const byComponent = count(items.filter((x) => isStandIn(markOf(x)) && old[x.id]?.component), (x) => old[x.id].component)

const gone = Object.entries(old).filter(([id]) => !items.some((x) => x.id === id))
const added = items.filter((x) => !old[x.id])
const moved = items.filter((x) => old[x.id] && old[x.id].location !== `${x.file}:${x.line}`)

const rows = items.map((it) => {
  const o = old[it.id] || {}
  return `| \`${it.id}\` | ${it.file}:${it.line} | ${projects[it.file].join(', ')} | ${it.kind} | \`${cell(it.expr.length > 120 ? `${it.expr.slice(0, 117)}…` : it.expr)}\` | ${cell(o.testid || '')} | ${cell(o.component || '')} | ${cell(o.mark || '')} | ${cell(o.notes || '')} |`
})

const out = `# Stand-in selector log (D70, spec §3.7)

Generated by \`node scripts/selector-log.mjs\` from the code under \`tests/\`; the **testid**, **component**,
**mark** and **notes** cells are hand-written and kept across refreshes by the row's id (file, kind,
expression and its occurrence in the file; not the line). How it's used: \`tests/RUNNING.md\`.

Listed: raw \`locator()\` / \`frameLocator()\` calls with a CSS, text or XPath selector, and every
\`.nth()\`, \`.first()\`, \`.last()\`. Not listed: \`getByRole\`, \`getByLabel\`, \`getByText\` and test ids
(fine as they are), and drags measured from an element found by test id.

Marks: **stand-in** (a test id should replace it; the testid and component cells say which) or
**intentional: because…**.

## Counts

**${items.length} items: ${marks['stand-in']} stand-in, ${marks.intentional} intentional, ${marks.unmarked} unmarked.**

${table(byKind, 'kind')}

${table(byProject, 'project')}

Stand-ins by the component that would carry the test id:

${Object.keys(byComponent).length ? table(byComponent, 'component') : '(none yet)'}

## Items

| id | file:line | project | kind | selector | testid it needs | component | mark | notes |
|---|---|---|---|---|---|---|---|---|
${rows.join('\n')}
`

const summary = [
  `${items.length} items: ${marks['stand-in']} stand-in, ${marks.intentional} intentional, ${marks.unmarked} unmarked`,
  `new (unmarked until read): ${added.length}`,
  ...added.slice(0, 50).map((x) => `  + ${x.id} ${x.file}:${x.line} ${x.expr.slice(0, 80)}`),
  `gone (dropped): ${gone.length}`,
  ...gone.map(([id, o]) => `  - ${id} ${o.location} (${o.mark || 'unmarked'})`),
  `moved (mark kept): ${moved.length}`,
  ...moved.slice(0, 20).map((x) => `  ~ ${x.id} ${old[x.id].location} → ${x.file}:${x.line}`),
  `unmarked: ${marks.unmarked}`,
  ...items.filter((x) => !markOf(x)).slice(0, 20).map((x) => `  ? ${x.id} ${x.file}:${x.line}`),
]
if (CHECK) {
  const stale = out !== oldText
  console.log(summary.join('\n'))
  console.log(stale ? 'STALE: run node scripts/selector-log.mjs' : 'up to date')
  process.exit(stale || marks.unmarked ? 1 : 0)
}
if (out === oldText) console.log(`${summary.join('\n')}\nno change`)
else {
  writeFileSync(LOG, out)
  console.log(`${summary.join('\n')}\nwrote ${path.relative(ROOT, LOG)}`)
}
