import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { RECORD_FILE, headSha, readRecord, resolveBase, treeIsClean, whyNotRecorded, writeRecord } from './e2e-base.mjs'

// A throwaway repo per test: develop with one commit, then a branch.
let dir, repo, results
const git = (...args) => execFileSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@example.test', '-c', 'commit.gpgsign=false', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const commit = (name) => {
  writeFileSync(path.join(repo, name), name)
  git('add', '.')
  git('commit', '-qm', name)
  return headSha(repo)
}
const record = (sha) => writeRecord(results, { sha, at: '2026-12-31 11:00', what: 'full run, 10 passed' })
const base = (opts = {}) => resolveBase({ repoRoot: repo, resultsDir: results, ...opts })

beforeEach(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'e2e-base-'))
  repo = path.join(dir, 'repo')
  results = path.join(dir, 'results')
  execFileSync('git', ['init', '-q', '-b', 'develop', repo])
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

describe('the base of --changed with no range', () => {
  it('is the merge base with origin/develop, however old the local develop is', () => {
    commit('old')
    const fetched = commit('fetched')
    git('update-ref', 'refs/remotes/origin/develop', fetched)
    git('checkout', '-qb', 'work')
    git('branch', '-f', 'develop', 'HEAD~1')
    commit('work')
    const b = base()
    expect(b.sha).toBe(fetched)
    expect(b.why).toContain('origin/develop')
    expect(b.notes).toEqual([])
  })

  it('falls back to the local develop with a warning', () => {
    const d = commit('one')
    git('checkout', '-qb', 'work')
    commit('work')
    const b = base()
    expect(b.sha).toBe(d)
    expect(b.notes[0]).toMatch(/^warning: no origin\/develop/)
  })

  it('is the last passed run when its commit is on this branch', () => {
    commit('one')
    git('checkout', '-qb', 'work')
    const passed = commit('stop-1')
    commit('stop-2')
    record(passed)
    expect(base().sha).toBe(passed)
    expect(base().why).toContain('full run, 10 passed')
  })

  it('--from-develop and a DEV run skip the record', () => {
    const d = commit('one')
    git('checkout', '-qb', 'work')
    record(commit('stop-1'))
    expect(base({ fromDevelop: true })).toMatchObject({ sha: d, why: expect.stringContaining('--from-develop') })
    expect(base({ target: 'dev' })).toMatchObject({ sha: d, why: expect.stringContaining('dev run') })
  })

  it("ignores a record that isn't an ancestor of HEAD, and says so", () => {
    const d = commit('one')
    git('checkout', '-qb', 'other')
    record(commit('elsewhere'))
    git('checkout', '-q', 'develop')
    git('checkout', '-qb', 'work')
    commit('work')
    expect(base()).toMatchObject({ sha: d, why: expect.stringContaining("isn't an ancestor of HEAD") })
    record('0'.repeat(40))
    expect(base()).toMatchObject({ sha: d, why: expect.stringContaining("isn't an ancestor of HEAD") })
  })

  it('ignores a record older than the merge base, and one it cannot read', () => {
    record(commit('one'))
    const d = commit('two')
    git('checkout', '-qb', 'work')
    commit('work')
    expect(base()).toMatchObject({ sha: d, why: expect.stringContaining('is older') })
    writeFileSync(path.join(results, RECORD_FILE), '{oops')
    expect(readRecord(results)).toEqual({ bad: true })
    expect(base()).toMatchObject({ sha: d, why: expect.stringContaining("can't be read") })
  })

  it('treeIsClean: an untracked file counts, an ignored one does not', () => {
    writeFileSync(path.join(repo, '.gitignore'), 'out/\n*.log\n')
    commit('one')
    writeFileSync(path.join(repo, 'x.log'), '')
    expect(treeIsClean(repo)).toBe(true)
    writeFileSync(path.join(repo, 'new.ts'), '')
    expect(treeIsClean(repo)).toBe(false)
  })
})

describe('what a run may record', () => {
  const full = { ok: true, target: 'local', filtered: false, partial: false, changed: false, noRange: false, cleanBefore: true, cleanAfter: true, headBefore: 'a', headAfter: 'a', pwaSkipped: false }
  it('a passed full run and a passed --changed with no range', () => {
    expect(whyNotRecorded(full)).toBe(null)
    expect(whyNotRecorded({ ...full, changed: true, noRange: true })).toBe(null)
  })
  it.each([
    [{ ok: false }, "didn't pass"],
    [{ target: 'dev' }, 'dev run'],
    [{ filtered: true }, 'named files'],
    [{ partial: true }, '--shard'],
    [{ changed: true }, 'named range'],
    [{ cleanBefore: false }, 'uncommitted'],
    [{ cleanAfter: false }, 'uncommitted'],
    [{ headAfter: 'b' }, 'HEAD moved'],
    [{ pwaSkipped: true }, 'PWA_UPDATE'],
  ])('not with %o', (over, why) => {
    expect(whyNotRecorded({ ...full, ...over })).toContain(why)
  })
})
