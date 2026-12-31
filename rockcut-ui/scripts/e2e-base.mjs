// D73 Stop 1b: where a `pnpm e2e --changed` with no range starts from, and the
// record of the last run that passed. Used by scripts/e2e.mjs; tested by
// scripts/e2e-base.test.mjs.
//
// The record (e2e-results/last-passed.json, which git ignores) holds one commit:
// everything up to it has passed a local run. The next `--changed` with no range
// starts there, so a branch's later runs aren't full because an early stop
// touched shared code.

import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

export const RECORD_FILE = 'last-passed.json'

function git(repoRoot, args) {
  return execFileSync('git', ['-C', repoRoot, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
}
function gitOk(repoRoot, args) {
  try {
    return git(repoRoot, args)
  } catch {
    return null
  }
}

export const headSha = (repoRoot) => git(repoRoot, ['rev-parse', 'HEAD'])
/** Clean: nothing uncommitted, and no untracked file that isn't ignored. */
export const treeIsClean = (repoRoot) => git(repoRoot, ['status', '--porcelain']) === ''
const isAncestor = (repoRoot, a, b) => gitOk(repoRoot, ['merge-base', '--is-ancestor', a, b]) !== null
/** "1a2b3c4d (2026-12-31)": a commit as the runner prints it. */
export const describeCommit = (repoRoot, sha) => git(repoRoot, ['show', '-s', '--format=%h (%cs)', '--abbrev=8', sha])

export function readRecord(resultsDir) {
  const file = path.join(resultsDir, RECORD_FILE)
  if (!existsSync(file)) return null
  try {
    const r = JSON.parse(readFileSync(file, 'utf8'))
    return /^[0-9a-f]{40}$/.test(r?.sha || '') ? r : { bad: true }
  } catch {
    return { bad: true }
  }
}

export function writeRecord(resultsDir, record) {
  mkdirSync(resultsDir, { recursive: true })
  writeFileSync(path.join(resultsDir, RECORD_FILE), `${JSON.stringify(record, null, 2)}\n`)
}

/**
 * The base for `--changed` with no range: { sha, why, notes }.
 * The last passed run's commit when it can be used, else the merge base with
 * origin/develop (never fetched), else with the local develop.
 */
export function resolveBase({ repoRoot, resultsDir, fromDevelop = false, target = 'local' }) {
  const notes = []
  let remote = 'origin/develop'
  let mergeBase = gitOk(repoRoot, ['merge-base', remote, 'HEAD'])
  if (!mergeBase) {
    remote = 'develop'
    mergeBase = gitOk(repoRoot, ['merge-base', remote, 'HEAD'])
    if (!mergeBase) throw new Error('no merge base with origin/develop or develop; name a range: --changed <range>')
    notes.push('warning: no origin/develop here, so the local develop is used; it may be old')
  }
  const develop = (why) => ({ sha: mergeBase, why: `merge base with ${remote}${why ? `: ${why}` : ''}`, notes })

  if (fromDevelop) return develop('--from-develop')
  if (target !== 'local') return develop(`a ${target} run never uses the local record`)
  const rec = readRecord(resultsDir)
  if (!rec) return develop('no passed run recorded')
  if (rec.bad) return develop(`${RECORD_FILE} can't be read, so it's ignored`)
  const short = rec.sha.slice(0, 8)
  if (!isAncestor(repoRoot, rec.sha, 'HEAD')) return develop(`the recorded run's commit ${short} isn't an ancestor of HEAD, so it's ignored`)
  if (rec.sha !== mergeBase && isAncestor(repoRoot, rec.sha, mergeBase)) return develop(`the recorded run's commit ${short} is older`)
  return { sha: rec.sha, why: `last passed run: ${rec.what}, ${rec.at}`, notes }
}

/**
 * May this finished run be recorded? null when yes, else why not. Only a run
 * that covered everything changed since its own base: a full run, or a
 * `--changed` with no range.
 */
export function whyNotRecorded({ ok, target, filtered, partial, changed, noRange, cleanBefore, cleanAfter, headBefore, headAfter, pwaSkipped }) {
  if (target !== 'local') return `a ${target} run`
  if (filtered) return 'a run of named files or a --grep'
  if (partial) return 'a --shard run'
  if (changed && !noRange) return 'a --changed run of a named range'
  if (!ok) return "the run didn't pass"
  if (!cleanBefore || !cleanAfter) return 'the working tree had uncommitted or untracked files'
  if (headBefore !== headAfter) return 'HEAD moved during the run'
  if (pwaSkipped) return 'the service worker changed, and pwa-update runs only with PWA_UPDATE=1'
  return null
}
