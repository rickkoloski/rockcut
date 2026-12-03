// D70 Stop 2 (spec §3.12): `pnpm e2e --changed [range]` picks the specs a
// change needs from the recorded test knowledge in tests/impact.ts. Used by
// scripts/e2e.mjs; the steps are numbered as in tests/impact.ts's header.

import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { ENTRIES, NO_TESTS, SHARED, matches, unmatchedGlobs } from '../tests/impact.ts'

export const DEFAULT_RANGE = 'develop...HEAD'
const UI_DIR = 'rockcut-ui'
const TESTS_DIR = `${UI_DIR}/tests`

// Stop 6 hook: once the @smoke tag exists, every --changed run adds the smoke
// tests (step 6). Until then the selection is the changed specs and entries only.
export const SMOKE_TAG = null // Stop 6: '@smoke'

function git(repoRoot, args) {
  return execFileSync('git', ['-C', repoRoot, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
}

/** Files in the tree: tracked, plus new files that aren't ignored. */
export function treeFiles(repoRoot) {
  return git(repoRoot, ['ls-files', '--cached', '--others', '--exclude-standard']).split('\n').filter(Boolean)
}

/** impact.ts's self-check: every glob must match a file. Returns the bad ones. */
export function selfCheck(repoRoot) {
  return unmatchedGlobs(treeFiles(repoRoot))
}

export function changedPaths(repoRoot, range) {
  return git(repoRoot, ['diff', '--name-only', range]).split('\n').filter(Boolean)
}

// ── Helpers under tests/: which specs import them (step 3) ────────────────
const IMPORT_RE = /(?:from\s+|import\s*\(\s*|import\s+)['"](\.{1,2}\/[^'"]+)['"]/g

function resolveImport(fromFile, spec, known) {
  const base = path.posix.normalize(path.posix.join(path.posix.dirname(fromFile), spec))
  for (const c of [base, `${base}.ts`, `${base}/index.ts`]) if (known.has(c)) return c
  return null
}

/** The specs that import `helper`, directly or through other helpers. */
export function importingSpecs(repoRoot, helper, files) {
  const tsFiles = files.filter((f) => f.startsWith(`${TESTS_DIR}/`) && f.endsWith('.ts'))
  const known = new Set(tsFiles)
  const importers = new Map() // file → files that import it
  for (const f of tsFiles) {
    const abs = path.join(repoRoot, f)
    if (!existsSync(abs)) continue
    for (const m of readFileSync(abs, 'utf8').matchAll(IMPORT_RE)) {
      const dep = resolveImport(f, m[1], known)
      if (dep) (importers.get(dep) || importers.set(dep, []).get(dep)).push(f)
    }
  }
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

const isSpec = (p) => p.startsWith(`${TESTS_DIR}/`) && p.endsWith('.spec.ts')

/**
 * The selection for a list of changed paths.
 * `testFiles` maps each spec (repo-root path) to its project, from `--list`.
 */
export function select({ repoRoot, paths, testFiles }) {
  const files = treeFiles(repoRoot)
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

  for (const p of paths) {
    // Step 2: NO_TESTS first (a Vitest file in src/lib isn't shared code), then SHARED.
    if (matches(p, NO_TESTS)) {
      verdicts.push({ path: p, verdict: 'no tests' })
      continue
    }
    if (matches(p, SHARED)) {
      verdicts.push({ path: p, verdict: 'SHARED: full suite' })
      reasons.push(`shared: ${p}`)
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
      let found = p.endsWith('.ts') ? importingSpecs(repoRoot, p, files).filter((f) => testFiles[f]) : []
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
      if (hits.length) verdicts.push({ path: p, verdict: `entry ${hits.map((e) => e.id).join(', ')}` })
      else {
        verdicts.push({ path: p, verdict: 'no entry: add one (full suite)' })
        reasons.push(`no entry: ${p}`)
      }
    } else if (hits.length) verdicts[verdicts.length - 1].verdict += `; entry ${hits.map((e) => e.id).join(', ')}`
  }

  // Step 5: project couplings until nothing new. A project counts as selected
  // when it's selected whole or one of its specs changed (a spec's data effects
  // can change with it). A spec an entry only adds runs unchanged, so it
  // doesn't set off its project's couplings.
  const touched = () => new Set([...projects, ...[...changedSpecs].map((f) => testFiles[f])])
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
