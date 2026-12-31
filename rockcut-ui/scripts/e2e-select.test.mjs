import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ENTRIES, matches } from '../tests/impact.ts'
import { changedPaths, importGraph, migrationImpact, rangeEnd, rangeStart, runtimeImports, sameCode, schemaFiles, select, trail, treeFiles } from './e2e-select.mjs'

const UI = 'rockcut-ui/src'
const T = 'rockcut-ui/tests/regression'
const REPO = path.resolve(import.meta.dirname, '../..')
const ids = (es) => es.map((e) => e.id)

describe('run-time imports', () => {
  it('leaves out what is only a type', () => {
    const r = runtimeImports(`
      import type { A } from './a'
      import { type B, type C } from './b'
      import { type D, e } from './d'
      import F, { type G } from './f'
      import * as H from './h'
      import './side'
      export type { I } from './i'
      export { type J } from './j'
      export { k } from './k'
      export * from './l'
      // import { no } from './comment'
      const text = "import x from './string'"
      const P = lazy(() => import('./page'))
      const el = <a>import {'{'} x {'}'} from './jsx'</a>`)
    expect(r.imports.sort()).toEqual(['./d', './f', './h', './k', './l', './page', './side'])
    expect(r.unknown).toBe(false)
  })
  it('says when it cannot name a module', () => {
    expect(runtimeImports('const m = await import(name)').unknown).toBe(true)
    expect(runtimeImports("const m = import.meta.glob('./*.ts')").unknown).toBe(true)
  })
})

describe('the trail', () => {
  const area = (id, ...paths) => ({ id, kind: 'area', when: { paths }, run: {} })
  const entries = [area('a', `${UI}/pages/a/**`), area('b', `${UI}/pages/b/**`), area('c', `${UI}/pages/c/**`), area('named', `${UI}/lib/named.ts`)]
  /** { file: [its importers] } → the graph. */
  const graph = (o, unknown = []) => ({ importers: new Map(Object.entries(o).map(([k, v]) => [k, new Set(v)])), unknown })
  const run = (o, max = 2, unknown) => trail(`${UI}/lib/x.ts`, graph(o, unknown), { entries, maxAreas: max })

  it('stops at the first covered file on each way up', () => {
    const t = run({
      [`${UI}/lib/x.ts`]: [`${UI}/lib/y.ts`, `${UI}/pages/a/P.tsx`],
      [`${UI}/lib/y.ts`]: [`${UI}/components/Z.tsx`, `${UI}/lib/x.ts`],
      [`${UI}/components/Z.tsx`]: [`${UI}/pages/b/Q.tsx`],
      [`${UI}/pages/a/P.tsx`]: [`${UI}/App.tsx`],
      [`${UI}/pages/b/Q.tsx`]: [`${UI}/App.tsx`],
    })
    expect(t.full).toBe(null)
    expect(ids(t.entries).sort()).toEqual(['a', 'b'])
    expect(t.users).toHaveLength(2)
  })
  it('a file an entry lists by name stands for its importers', () => {
    const t = run({ [`${UI}/lib/x.ts`]: [`${UI}/lib/named.ts`], [`${UI}/lib/named.ts`]: [`${UI}/App.tsx`] })
    expect(t).toMatchObject({ full: null })
    expect(ids(t.entries)).toEqual(['named'])
  })
  it('is full at the app shell, at sign-in, and at a file no entry covers', () => {
    for (const [i, why] of [['App.tsx', 'shared'], ['hooks/useAuth.ts', 'shared'], ['lib/api.ts', 'shared'], ['pages/new/New.tsx', 'no entry covers']]) {
      expect(run({ [`${UI}/lib/x.ts`]: [`${UI}/lib/y.ts`], [`${UI}/lib/y.ts`]: [`${UI}/${i}`] }).full).toContain(why)
    }
  })
  it('is full past the limit of areas', () => {
    const o = { [`${UI}/lib/x.ts`]: [`${UI}/pages/a/P.tsx`, `${UI}/pages/b/Q.tsx`, `${UI}/pages/c/R.tsx`] }
    expect(run(o, 3).full).toBe(null)
    expect(run(o, 2).full).toContain('3 areas (more than 2)')
  })
  it('is full when it cannot be followed', () => {
    expect(trail(`${UI}/components/x.css`, graph({}), { entries }).full).toContain("can't be followed")
    expect(run({}, 2, [`${UI}/lib/loader.ts`]).full).toContain('computed name')
  })
  it('counts the specs that import it, themselves or through a helper', () => {
    const t = run({ [`${UI}/lib/x.ts`]: [`${T}/a/helpers.ts`, `${T}/b/two.spec.ts`], [`${T}/a/helpers.ts`]: [`${T}/a/one.spec.ts`] })
    expect(t.specs.sort()).toEqual([`${T}/a/one.spec.ts`, `${T}/b/two.spec.ts`])
  })
})

describe('on this tree', () => {
  const files = treeFiles(REPO)
  const testFiles = Object.fromEntries(files.filter((f) => f.startsWith(`${T}/`) && f.endsWith('.spec.ts')).map((f) => [f, f.split('/')[3]]))
  const pick = (...paths) => select({ repoRoot: REPO, paths, testFiles })

  it('turnTimes.ts → the turn, and says its trail', () => {
    const r = pick(`${UI}/lib/turnTimes.ts`)
    expect(r.full).toBe(false)
    expect(r.projects).toEqual([])
    expect(r.specs).toContain(`${T}/production/d73-turn-times.spec.ts`)
    expect(r.verdicts[0].verdict).toMatch(/^used by \d+ files → .*turn-screen-shell/)
  })
  it('a Fermentation screen file runs named specs, not whole projects', () => {
    const r = pick(`${UI}/pages/batches/fermentation/FermChart.tsx`)
    expect(r).toMatchObject({ full: false, projects: [] })
    expect(r.specs).toContain(`${T}/production/d69-readings.spec.ts`)
    expect(r.specs).not.toContain(`${T}/production/tanks.spec.ts`)
  })
  it('a schedule file still runs production, the boards and the ingredients', () => {
    expect(pick('rockcut_api/lib/rockcut_api/production/steps.ex').projects).toEqual(expect.arrayContaining(['production', 'brewery-board', 'ingredients']))
    expect(pick('rockcut_api/lib/rockcut_api/fermentation/links.ex').projects).toContain('production')
  })
  it('always full: sign-in, the API client, the form dialog, a CSS file, a path with no entry', () => {
    for (const p of ['hooks/useAuth.ts', 'lib/api.ts', 'components/FormDialog.tsx', 'index.css', 'pages/brand-new/Page.tsx']) expect(pick(`${UI}/${p}`).full).toBe(true)
  })
  it("a changed brew-day spec runs alone; another production spec brings its project's couplings", () => {
    expect(pick(`${T}/production/d73-turn-times.spec.ts`).specs).toEqual([`${T}/production/d73-turn-times.spec.ts`])
    expect(pick(`${T}/production/tanks.spec.ts`).projects).toContain('brewery-board')
  })
  it('every import graph file resolves: BrewDay code has importers', () => {
    expect(importGraph(REPO, files).unknown).toEqual([])
  })
  it('a table is covered by the entries of its schema', () => {
    const schemas = schemaFiles(REPO, files)
    const file = 'rockcut_api/priv/repo/migrations/20261231120000_d73_brew_turn_reading_on_schedule.exs'
    const m = migrationImpact(REPO, file, { isNew: true, schemas })
    expect(m.full).toBe(null)
    expect(ids(m.entries)).toContain('area-brew-day')
    expect(migrationImpact(REPO, file, { isNew: false, schemas }).full).toContain('existing migration')
    expect(migrationImpact(REPO, file, { isNew: true, schemas: new Map() }).full).toContain('no entry covers table')
    expect(migrationImpact(REPO, 'rockcut_api/priv/repo/migrations/20260921120001_add_schedule_fields_to_users.exs', { isNew: true, schemas }).full).toContain('users is shared')
  })
})

describe('a change to types or comments only', () => {
  const before = `import { type A } from './a'
import { b } from './b'
/** What it does. */
export interface Row { id: number }
export const LIMIT = 3
export const f = (r: Row): A => b(r, LIMIT)
`
  const same = (from, to) => sameCode(before, before.replace(from, to), 'x.ts')
  it('a new field on an interface, a comment', () => {
    expect(same('id: number', 'id: number; name?: string')).toBe(true)
    expect(same('/** What it does. */', '// Something else.\n// Two lines.')).toBe(true)
  })
  it('a changed constant', () => expect(same('LIMIT = 3', 'LIMIT = 4')).toBe(false))
  it('a value import turned into `import type` is a change: the module is no longer loaded', () => {
    const v = "import { A } from './a'\nexport const x: A = 1\n"
    expect(sameCode(v, v.replace('import {', 'import type {'), 'x.ts')).toBe(false)
  })
  it('a new file, one that does not parse, and one that is not TypeScript', () => {
    expect(sameCode(null, before, 'x.ts')).toBe(false)
    expect(sameCode('export const = 1', 'export const = 1', 'x.ts')).toBe(false)
    expect(sameCode('a {}', 'a {}', 'x.css')).toBe(false)
  })
  it('select asks both ends of the range', () => {
    const repo = mkdtempSync(path.join(os.tmpdir(), 'e2e-types-'))
    const git = (...args) => execFileSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@example.test', '-c', 'commit.gpgsign=false', ...args], { encoding: 'utf8' }).trim()
    const file = `${UI}/lib/zz.ts`
    const save = (text, msg) => {
      writeFileSync(path.join(repo, file), text)
      git('add', '.')
      git('commit', '-qm', msg)
      return git('rev-parse', 'HEAD')
    }
    try {
      git('init', '-q', '-b', 'develop')
      mkdirSync(path.join(repo, `${UI}/lib`), { recursive: true })
      const one = save(before, 'one')
      const typed = save(before.replace('id: number', 'id: string'), 'types')
      const code = save(before.replace('LIMIT = 3', 'LIMIT = 4'), 'code')
      const verdict = (base, end, paths = [file]) => select({ repoRoot: repo, paths, testFiles: {}, base, end }).verdicts[0].verdict
      expect(verdict(one, typed)).toBe('types or comments only: no tests')
      // The working tree and the last commit hold the changed constant.
      for (const end of [code, null]) expect(verdict(one, end)).toBe('no run-time importer: no tests')
      expect(verdict(null, typed)).toBe('no run-time importer: no tests')
      expect(verdict(one, undefined)).toBe('no run-time importer: no tests')
      expect(rangeEnd(repo, `${one}..${typed}`)).toBe(typed)
      expect(rangeEnd(repo, `${one}..`)).toBe(code)
      expect(rangeEnd(repo, one)).toBe(null)
      expect(rangeEnd(repo, `${one}..nope`)).toBe(undefined)
    } finally {
      rmSync(repo, { recursive: true, force: true })
    }
  })
})

describe('globs', () => {
  it('!glob takes a path out', () => {
    expect(matches('a/x.ts', ['a/**', '!a/{x,y}.ts'])).toBe(false)
    expect(matches('a/z.ts', ['a/**', '!a/{x,y}.ts'])).toBe(true)
    expect(matches('b.ts', ['!a/**'])).toBe(false)
  })
  it('brew-day files are not production files', () => {
    const production = ENTRIES.find((e) => e.id === 'area-production').when.paths
    expect(matches('rockcut_api/lib/rockcut_api/production/turn_times.ex', production)).toBe(false)
    expect(matches('rockcut_api/lib/rockcut_api/production/steps.ex', production)).toBe(true)
  })
})

describe('the changed paths', () => {
  let repo
  const git = (...args) => execFileSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@example.test', '-c', 'commit.gpgsign=false', ...args], { encoding: 'utf8' }).trim()
  beforeAll(() => {
    repo = mkdtempSync(path.join(os.tmpdir(), 'e2e-select-'))
    git('init', '-q', '-b', 'develop')
    mkdirSync(path.join(repo, 'lib'))
    writeFileSync(path.join(repo, 'lib/old.ts'), 'export const a = 1\n'.repeat(20))
    git('add', '.')
    git('commit', '-qm', 'one')
    git('mv', 'lib/old.ts', 'lib/new.ts')
    git('commit', '-qm', 'two')
    writeFileSync(path.join(repo, 'untracked.ts'), '')
  })
  afterAll(() => rmSync(repo, { recursive: true, force: true }))

  it('a moved file is its old path and its new one; the working tree only when asked', () => {
    expect(changedPaths(repo, 'HEAD~1..HEAD')).toEqual(['lib/new.ts', 'lib/old.ts'])
    expect(changedPaths(repo, 'HEAD~1', { workingTree: true })).toEqual(['lib/new.ts', 'lib/old.ts', 'untracked.ts'])
  })
  it('a range starts at its left side, or at the merge base for three dots', () => {
    const first = git('rev-parse', 'HEAD~1')
    for (const r of ['HEAD~1..HEAD', 'HEAD~1...HEAD', 'HEAD~1']) expect(rangeStart(repo, r)).toBe(first)
    expect(rangeStart(repo, 'nope..HEAD')).toBe(null)
  })
})
