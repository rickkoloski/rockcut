// D70 Stop 2 (spec §3.12): `pnpm e2e --changed [range]` picks the specs a
// change needs from the recorded test knowledge in tests/impact.ts. Used by
// scripts/e2e.mjs; the steps are numbered as in tests/impact.ts's header.
// D73 Stop 1b: shared UI files by who imports them (the trail) and migrations
// that only add. Stop 2: a shared UI file whose compiled code didn't change.
// Tested by scripts/e2e-select.test.mjs.

import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import {
  ENTRIES, KNOWN_FLAKES, MAX_TRAIL_AREAS, MIGRATIONS, NO_TESTS, OWN_DATA_SPECS, SHARED, SHARED_STATE, TRACED,
  matches, unmatchedGlobs,
} from '../tests/impact.ts'
import { readMigration } from './e2e-migration.mjs'

const UI_DIR = 'rockcut-ui'
const TESTS_DIR = `${UI_DIR}/tests`

// Step 6 (D70 Stop 6): every --changed run adds the tests tagged @smoke, in
// every project (spec §3.2, §3.12). scripts/e2e.mjs adds each as file:line
// unless its whole file is selected already; a full-suite selection has them.
export const SMOKE_TAG = '@smoke'

function git(repoRoot, args) {
  return execFileSync('git', ['-C', repoRoot, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
}

/** Files in the tree: tracked, plus new files that aren't ignored. */
export function treeFiles(repoRoot) {
  return git(repoRoot, ['ls-files', '--cached', '--others', '--exclude-standard']).split('\n').filter(Boolean)
}

// ── The run-time import graph (src/ and tests/) ────────────────────────────
/**
 * A file's run-time imports, as written: `import type`, `export type` and
 * imports whose every name is `type` are left out. `unknown` is true when it
 * loads a module this can't name (`import(someVariable)`, `import.meta.glob`).
 */
export function runtimeImports(text, file = 'x.tsx') {
  const out = { imports: [], unknown: /import\.meta\.glob/.test(text) }
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, false, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const allTypes = (named) => named.elements.length > 0 && named.elements.every((e) => e.isTypeOnly)
  for (const st of sf.statements) {
    if (ts.isImportDeclaration(st)) {
      const c = st.importClause
      if (c && (c.isTypeOnly || (!c.name && c.namedBindings && ts.isNamedImports(c.namedBindings) && allTypes(c.namedBindings)))) continue
      out.imports.push(st.moduleSpecifier.text)
    } else if (ts.isExportDeclaration(st) && st.moduleSpecifier) {
      if (st.isTypeOnly || (st.exportClause && ts.isNamedExports(st.exportClause) && allTypes(st.exportClause))) continue
      out.imports.push(st.moduleSpecifier.text)
    }
  }
  if (/\bimport\s*\(/.test(text)) {
    const walk = (n) => {
      if (ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword) {
        const a = n.arguments[0]
        if (a && ts.isStringLiteralLike(a)) out.imports.push(a.text)
        else out.unknown = true
      }
      ts.forEachChild(n, walk)
    }
    walk(sf)
  }
  return out
}

function resolveImport(fromFile, spec, known) {
  if (!spec.startsWith('.')) return null
  const base = path.posix.normalize(path.posix.join(path.posix.dirname(fromFile), spec.replace(/\?.*$/, '')))
  for (const c of [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`]) if (known.has(c)) return c
  return null
}

const isUnitTest = (f) => /\.test\.tsx?$/.test(f)

/** { importers: file → the files that import it at run time, unknown: files that load a module by a computed name }. Vitest files are left out. */
export function importGraph(repoRoot, files = treeFiles(repoRoot)) {
  const code = files.filter((f) => (f.startsWith(`${UI_DIR}/src/`) || f.startsWith(`${TESTS_DIR}/`)) && /\.tsx?$/.test(f) && !isUnitTest(f))
  const known = new Set(files.filter((f) => f.startsWith(`${UI_DIR}/`)))
  const importers = new Map()
  const unknown = []
  for (const f of code) {
    const abs = path.join(repoRoot, f)
    if (!existsSync(abs)) continue
    const r = runtimeImports(readFileSync(abs, 'utf8'), f)
    if (r.unknown) unknown.push(f)
    for (const spec of r.imports) {
      const dep = resolveImport(f, spec, known)
      if (dep) (importers.get(dep) || importers.set(dep, new Set()).get(dep)).add(f)
    }
  }
  return { importers, unknown }
}

// ── Area files: entries' by-name paths inside the traced folders ──────────
const hasWildcard = (g) => /[*?]/.test(g)

/** The entries that list `p` by name (no wildcard): `p` is their area file. */
export function listedByName(p, entries = ENTRIES) {
  return entries.filter((e) => (e.when.paths || []).some((g) => !g.startsWith('!') && !hasWildcard(g) && matches(p, [g])))
}

/** An area file imported from code outside the entries that list it. */
function areaFileProblems(files, importers) {
  const bad = []
  for (const f of files.filter((x) => matches(x, TRACED))) {
    const owners = listedByName(f)
    if (!owners.length) continue
    for (const i of importers.get(f) || []) {
      if (i.startsWith(`${TESTS_DIR}/`) || owners.some((e) => matches(i, e.when.paths))) continue
      const theirs = matches(i, SHARED) ? 'SHARED' : ENTRIES.filter((e) => e.when.paths && matches(i, e.when.paths)).map((e) => e.id).join(', ') || 'no entry'
      bad.push(`${f} is listed under ${owners.map((e) => e.id).join(', ')} but imported by ${i} (${theirs}): take it out of the entry (its importers are followed then), or list it under that area too`)
    }
  }
  return bad
}

/** Each KNOWN_FLAKES entry must point at a spec in the tree, and at a test there. */
function flakeProblems(repoRoot, files) {
  const bad = []
  for (const k of KNOWN_FLAKES) {
    if (!files.includes(k.spec)) {
      bad.push(`KNOWN_FLAKES: ${k.spec} is not in the tree`)
      continue
    }
    const text = readFileSync(path.join(repoRoot, k.spec), 'utf8')
    if (k.line !== undefined && !/\b(test|describe)\b[\w.]*\(/.test(text.split('\n')[k.line - 1] || '')) {
      bad.push(`KNOWN_FLAKES: ${k.spec}:${k.line} is not a test or describe line`)
    }
    if (k.title !== undefined && !['\'', '"', '`'].some((q) => text.includes(q + k.title))) {
      bad.push(`KNOWN_FLAKES: no test titled "${k.title}…" in ${k.spec}`)
    }
  }
  for (const k of SHARED_STATE) if (!files.includes(k.spec)) bad.push(`SHARED_STATE: ${k.spec} is not in the tree`)
  return bad
}

/** impact.ts's self-check: globs, area files, known flakes. Returns the problems. */
export function selfCheck(repoRoot) {
  const files = treeFiles(repoRoot)
  return [...unmatchedGlobs(files), ...areaFileProblems(files, importGraph(repoRoot, files).importers), ...flakeProblems(repoRoot, files)]
}

/**
 * The changed paths: `git diff --name-only <range>`. With `workingTree` (the
 * default `--changed`, no range given), also the uncommitted changes (`git diff
 * --name-only HEAD`) and the untracked files that aren't ignored: a fix loop
 * selects for the change being worked on, committed or not. A moved file is
 * both its old path and its new one.
 */
export function changedPaths(repoRoot, range, { workingTree = false } = {}) {
  const lines = (args) => git(repoRoot, args).split('\n').filter(Boolean)
  const paths = lines(['diff', '--no-renames', '--name-only', range])
  if (workingTree) paths.push(...lines(['diff', '--no-renames', '--name-only', 'HEAD']), ...lines(['ls-files', '--others', '--exclude-standard']))
  return [...new Set(paths)].sort()
}

/** The commit a range starts from (for "is this migration new?"), or null. */
export function rangeStart(repoRoot, range) {
  try {
    const m = /^(.*?)(\.\.\.?)(.*)$/.exec(range)
    if (!m) return git(repoRoot, ['rev-parse', '--verify', `${range}^{commit}`]).trim()
    const [a, b] = [m[1] || 'HEAD', m[3] || 'HEAD']
    return git(repoRoot, m[2] === '...' ? ['merge-base', a, b] : ['rev-parse', '--verify', `${a}^{commit}`]).trim()
  } catch {
    return null
  }
}

/** The commit a range ends at, or null when it ends at the working tree (no dots). Undefined: it can't be read. */
export function rangeEnd(repoRoot, range) {
  const m = /^.*?\.\.\.?(.*)$/.exec(range)
  if (!m) return null
  try {
    return git(repoRoot, ['rev-parse', '--verify', `${m[1] || 'HEAD'}^{commit}`]).trim()
  } catch {
    return undefined
  }
}

// ── A change to types or comments only (step 2, D73 Stop 2) ───────────────
/**
 * A file compiled as the app's build compiles it (tsconfig.app.json: an import
 * stays unless it's written `import type`), without its comments. Null: it
 * doesn't parse.
 */
export function compiled(text, file) {
  const r = ts.transpileModule(text, {
    fileName: file,
    reportDiagnostics: true,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX, verbatimModuleSyntax: true, removeComments: true },
  })
  return r.diagnostics?.length ? null : r.outputText
}

/** True when both versions compile to the same JavaScript. False when either is missing or doesn't parse. */
export function sameCode(before, after, file) {
  if (before == null || after == null || !/\.tsx?$/.test(file)) return false
  const a = compiled(before, file)
  return a !== null && a === compiled(after, file)
}

/** The specs that import `helper`, directly or through other helpers. */
export function importingSpecs(importers, helper) {
  const specs = new Set()
  const seen = new Set([helper])
  const queue = [helper]
  while (queue.length) {
    for (const f of importers.get(queue.shift()) || []) {
      if (seen.has(f)) continue
      seen.add(f)
      if (f.endsWith('.spec.ts')) specs.add(f)
      else queue.push(f)
    }
  }
  return [...specs]
}

// ── Shared UI files: the trail of who imports them (step 2a) ──────────────
/**
 * Follows the importers of a file in src/lib, src/components or src/hooks up to
 * the files an entry covers. { full: why | null, entries, specs, users }.
 * `users`: the files that import it directly; `specs`: Playwright specs that do
 * (themselves or through a helper).
 */
export function trail(file, { importers, unknown = [] }, { entries = ENTRIES, maxAreas = MAX_TRAIL_AREAS } = {}) {
  const users = [...(importers.get(file) || [])]
  const hit = new Set()
  const specs = new Set()
  const done = (full) => ({ full, entries: [...hit], specs: [...specs], users })
  if (!/\.tsx?$/.test(file)) return done("its importers can't be followed (not a .ts or .tsx file)")
  if (unknown.length) return done(`${unknown[0]} loads modules by a computed name, so importers can't be followed`)
  const seen = new Set([file])
  const queue = [file]
  while (queue.length) {
    for (const i of importers.get(queue.shift()) || []) {
      if (seen.has(i)) continue
      seen.add(i)
      if (matches(i, NO_TESTS)) continue
      if (matches(i, SHARED)) return done(`it reaches ${short(i)}, which is shared`)
      if (i.endsWith('.spec.ts')) {
        specs.add(i)
        continue
      }
      if (i.startsWith(`${TESTS_DIR}/`)) {
        queue.push(i)
        continue
      }
      const owners = matches(i, TRACED) ? listedByName(i, entries) : entries.filter((e) => e.when.paths && matches(i, e.when.paths))
      if (owners.length) for (const e of owners) hit.add(e)
      else if (matches(i, TRACED)) queue.push(i)
      else return done(`it reaches ${short(i)}, which no entry covers`)
    }
  }
  const areas = [...hit].filter((e) => e.kind === 'area')
  if (areas.length > maxAreas) return done(`it reaches ${areas.length} areas (more than ${maxAreas}): ${areas.map((e) => e.id).join(', ')}`)
  return done(null)
}
const short = (f) => f.replace(`${UI_DIR}/`, '')

// ── Migrations that only add (step 2b) ─────────────────────────────────────
/** table → the files whose Ecto schema it is. */
export function schemaFiles(repoRoot, files) {
  const map = new Map()
  for (const f of files.filter((x) => x.startsWith('rockcut_api/lib/') && x.endsWith('.ex'))) {
    const abs = path.join(repoRoot, f)
    if (!existsSync(abs)) continue
    for (const m of readFileSync(abs, 'utf8').matchAll(/^\s*schema "(\w+)" do/gm)) (map.get(m[1]) || map.set(m[1], []).get(m[1])).push(f)
  }
  return map
}

/**
 * A changed migration: { full: why } or { entries, tables }. A table's entries
 * are the ones that cover its Ecto schema. A table a new column only points at
 * counts too (deleting its rows can be refused now), unless it's a shared one
 * (users, departments: nothing deletes them while they're in use).
 */
export function migrationImpact(repoRoot, file, { isNew, schemas, entries = ENTRIES }) {
  if (!isNew) return { full: 'an existing migration changed' }
  const abs = path.join(repoRoot, file)
  if (!existsSync(abs)) return { full: 'a migration was removed' }
  const m = readMigration(readFileSync(abs, 'utf8'))
  if (!m.additive) return { full: m.why }
  const hit = new Set()
  for (const t of [...m.tables, ...m.references]) {
    const touched = m.tables.includes(t)
    const fs = schemas.get(t) || []
    if (fs.some((f) => matches(f, SHARED))) {
      if (touched) return { full: `table ${t} is shared` }
      continue
    }
    const owners = fs.length && fs.every((f) => entries.some((e) => e.when.paths && matches(f, e.when.paths))) ? entries.filter((e) => e.when.paths && fs.some((f) => matches(f, e.when.paths))) : []
    if (!owners.length) return { full: `no entry covers table ${t}` }
    for (const e of owners) hit.add(e)
  }
  return { full: null, entries: [...hit], tables: m.tables }
}

const isSpec = (p) => p.startsWith(`${TESTS_DIR}/`) && p.endsWith('.spec.ts')

/**
 * The selection for a list of changed paths.
 * `testFiles` maps each spec (repo-root path) to its project, from `--list`.
 * `base`: the commit the range starts from; a migration that was there already isn't a new one.
 * `end`: the commit it ends at, null for the working tree (`rangeEnd`).
 */
export function select({ repoRoot, paths, testFiles, base = null, end = null }) {
  const files = treeFiles(repoRoot)
  let graph = null
  const imports = () => (graph ||= importGraph(repoRoot, files))
  let schemas = null
  const verdicts = [] // { path, verdict }
  const reasons = [] // why the full suite
  const projects = new Set()
  const specs = new Set()
  const changedSpecs = new Set() // specs changed in the range (step 3), not added by an entry
  const applied = new Map() // entry id → { entry, by: [...] }
  const apply = (e, by) => {
    const a = applied.get(e.id) || applied.set(e.id, { entry: e, by: [] }).get(e.id)
    a.by.push(by)
    for (const p of e.run.projects || []) projects.add(p)
    for (const g of e.run.specs || []) for (const f of Object.keys(testFiles)) if (matches(f, [g])) specs.add(f)
  }
  const full = (p, verdict, reason) => {
    verdicts.push({ path: p, verdict: `${verdict} (full suite)` })
    reasons.push(reason)
  }
  const names = (es) => es.map((e) => e.id).join(', ')
  const isNew = (p) => {
    if (!base) return false
    try {
      git(repoRoot, ['cat-file', '-e', `${base}:${p}`])
      return false
    } catch {
      return true
    }
  }

  // A file's text at a commit, or in the working tree (null); null when it isn't there.
  const textAt = (commit, p) => {
    try {
      return commit === null ? readFileSync(path.join(repoRoot, p), 'utf8') : git(repoRoot, ['show', `${commit}:${p}`])
    } catch {
      return null
    }
  }

  for (const p of paths) {
    // Step 2: NO_TESTS first (a Vitest file in src/lib isn't shared code), then SHARED.
    if (matches(p, NO_TESTS)) {
      verdicts.push({ path: p, verdict: 'no tests' })
      continue
    }
    if (matches(p, SHARED)) {
      full(p, 'SHARED', `shared: ${p}`)
      continue
    }
    // A shared UI file that compiles to the same code at both ends (typecheck covers its types).
    if (matches(p, TRACED) && base && end !== undefined && sameCode(textAt(base, p), textAt(end, p), p)) {
      verdicts.push({ path: p, verdict: 'types or comments only: no tests' })
      continue
    }
    // Step 2a: a shared UI file no entry names → the entries that cover whoever imports it.
    if (matches(p, TRACED) && !listedByName(p).length) {
      if (!existsSync(path.join(repoRoot, p))) {
        // Whatever imported it had to change too, or the app wouldn't build.
        verdicts.push({ path: p, verdict: 'gone: the files that imported it changed too' })
        continue
      }
      const t = trail(p, imports())
      const used = `used by ${t.users.length} file${t.users.length === 1 ? '' : 's'}`
      if (t.full) {
        full(p, `${used}; ${t.full}`, `${p}: ${t.full}`)
        continue
      }
      for (const e of t.entries) apply(e, p)
      const mine = t.specs.filter((f) => testFiles[f])
      for (const f of mine) specs.add(f)
      const to = [names(t.entries), mine.length ? `${mine.length} spec(s) importing it` : ''].filter(Boolean).join('; ')
      verdicts.push({ path: p, verdict: t.users.length ? `${used} → ${to || 'nothing the app runs'}` : 'no run-time importer: no tests' })
      continue
    }
    // Step 2b: a migration that only adds → the entries of its tables.
    if (matches(p, MIGRATIONS)) {
      schemas ||= schemaFiles(repoRoot, files)
      const m = migrationImpact(repoRoot, p, { isNew: isNew(p), schemas })
      if (m.full) full(p, `migration: ${m.full}`, `migration ${path.posix.basename(p)}: ${m.full}`)
      else {
        for (const e of m.entries) apply(e, p)
        verdicts.push({ path: p, verdict: `migration that only adds to ${m.tables.join(', ')} → ${names(m.entries)}` })
      }
      continue
    }
    // Step 3: specs and helpers under tests/.
    if (isSpec(p)) {
      if (testFiles[p]) {
        specs.add(p)
        changedSpecs.add(p)
        verdicts.push({ path: p, verdict: 'spec' })
      } else verdicts.push({ path: p, verdict: 'spec (gone or not in this run)' })
    } else if (p.startsWith(`${TESTS_DIR}/`)) {
      let found = p.endsWith('.ts') ? importingSpecs(imports().importers, p).filter((f) => testFiles[f]) : []
      let how = `helper → ${found.length} spec(s) importing it`
      if (found.length === 0) {
        const dir = path.posix.dirname(p)
        found = Object.keys(testFiles).filter((f) => f.startsWith(`${dir}/`))
        how = `helper → its folder (${found.length} spec(s))`
      }
      for (const f of found) {
        specs.add(f)
        changedSpecs.add(f)
      }
      verdicts.push({ path: p, verdict: how })
    }
    // Step 4: entries by path, applied to tests/ paths too (taproom specs → board-replace).
    const hits = ENTRIES.filter((e) => e.when.paths && matches(p, e.when.paths))
    for (const e of hits) apply(e, p)
    if (!p.startsWith(`${TESTS_DIR}/`)) {
      if (hits.length) verdicts.push({ path: p, verdict: `entry ${names(hits)}` })
      else full(p, 'no entry: add one', `no entry: ${p}`)
    } else if (hits.length) verdicts[verdicts.length - 1].verdict += `; entry ${names(hits)}`
  }

  // Step 5: project couplings until nothing new. A project counts as selected
  // when it's selected whole or one of its specs changed (a spec's data effects
  // can change with it), except the OWN_DATA_SPECS. A spec an entry only adds
  // runs unchanged, so it doesn't set off its project's couplings.
  const touched = () => new Set([...projects, ...[...changedSpecs].filter((f) => !matches(f, OWN_DATA_SPECS)).map((f) => testFiles[f])])
  for (let changed = true; changed; ) {
    changed = false
    const now = touched()
    for (const e of ENTRIES) {
      if (applied.has(e.id) || !e.when.projects) continue
      const by = e.when.projects.find((p) => now.has(p))
      if (by) {
        apply(e, `project ${by}`)
        changed = true
      }
    }
  }

  // A spec inside a whole selected project adds nothing.
  for (const f of [...specs]) if (projects.has(testFiles[f])) specs.delete(f)

  return {
    full: reasons.length > 0,
    reasons,
    verdicts,
    projects: [...projects].sort(),
    specs: [...specs].sort(),
    entries: [...applied.values()],
  }
}

/** Repo-root spec paths → filters Playwright takes from rockcut-ui/. */
export const toFilter = (f) => f.slice(UI_DIR.length + 1)
