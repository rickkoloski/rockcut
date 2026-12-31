#!/usr/bin/env node
// D70 (spec §3.1): the E2E runner that keeps going. `pnpm e2e [playwright args]`
//
// Runs the Playwright projects in stages. Every stage after 0 runs with
// `--no-deps`, so a failure in one stage never stops the next (today's
// `dependencies` chain skips everything after a failed project). The stage
// order keeps every guarantee the config's `dependencies` give: no project
// runs beside one it is kept apart from today.
//
// A stage is one or more lanes; each lane is one `npx playwright test` child,
// and a stage's lanes run at the same time (`production` gets a lane of its
// own so it starts at t = 0; D71: `brewery-board` one too, for the index rule
// below). The next stage starts when every lane has finished. Stage 1's layout:
// E2E_LAYOUT=a|b|c, default c (see stagesFor).
//
// `npx playwright test` is unchanged: playwright.config.ts keeps its
// `dependencies`, and its comments point here.
//
// Output: each child's line reporter streams straight through, under a
// `=== E2E stage <n>/<N>: <projects> ===` header; a stage with more than one
// lane then prints one `--- E2E stage <n> lane <id>: <projects> · workers <w> ---`
// line per lane, and the lanes' lines interleave (each has its own [n/N]).
// After the last stage comes `=== E2E SUMMARY ===` and the summary table.
// The run's files (each stage's or lane's JSON results, the `--list` files and
// summary.md) go to e2e-results/<ts>/, outside test-results/, which every
// Playwright run clears. Each stage, and each lane of a multi-lane stage, gets
// its own `--output` there too (e2e-results/<ts>/stage-<n>[<lane>]/), so no
// stage's start clears another's traces and screenshots. A `--output <dir>`
// given to the runner becomes the parent instead: <dir>/stage-<n>[<lane>]/.
// Exit 1 if any test failed or didn't run, else 0. A lane whose `--list`
// fails (a spec that doesn't load) isn't an empty lane: its projects count as
// not run, the error goes under Problems, the later stages still run, and the
// run exits 1. A child that crashes while running says so on a `(stage …)`
// line and in its rows' note. A file filter or --grep that matches no test:
// `e2e: no tests match …`, exit 1. Ctrl-C: summary.md is written before the
// summary is printed (under `| tee`, use `tee -i` to keep the log going), and
// later stages aren't listed: their counts come from the up-front list.
//
// Every run first checks tests/impact.ts (a glob that matches no file, an area
// file imported from another area, or a known flake that points at no test
// stops the runner, exit 2), then lists the whole suite once (`--list
// --no-deps`, with the run's filters) for the dry run, the counts and "no tests
// match".
//
// `--changed [range]` (Stop 2, spec §3.12) runs only what tests/impact.ts says
// the changes need, through the same stages (scripts/e2e-select.mjs). With no
// range (D73 Stop 1b, scripts/e2e-base.mjs): from the last passed run's commit,
// else the merge base with origin/develop, plus the working tree (uncommitted
// and untracked files); a range given is exactly that range. `--from-develop`
// (with --changed and no range) skips the last passed run. It prints
// `=== E2E BASE: … ===` (the commit and why), `=== E2E CHANGED: … ===`, one line per changed path, `=== E2E SELECTION: … · from <what> ===`
// and the entries applied, each with its why and source. `--dry-run` prints
// the selection and the stages it would run, then `=== E2E DRY RUN: nothing
// run ===`, and runs nothing. In the summary, a failed or flaky test in
// KNOWN_FLAKES ends with `known flake: <depends on>` (it still counts).
// `--changed` refuses a file filter or a --grep (the selection is the filter),
// and anything that isn't a commit or a range.
//
// `--prune <days>` (alone) deletes e2e-results/<ts>/ run folders older than
// that, never the newest-named one and never one written in the last 24 hours
// (a run still going in another terminal keeps its folder).
//
// `--mark-passed "<reason>"` (alone) records HEAD as passed by hand. A passed
// full run, or a passed --changed with no range, records itself (local runs on
// a clean tree only): e2e-results/last-passed.json.

import { execFileSync, spawn } from 'node:child_process'
import os from 'node:os'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { SMOKE_TAG, changedPaths, rangeEnd, rangeStart, select, selfCheck, toFilter } from './e2e-select.mjs'
import { RECORD_FILE, describeCommit, headSha, resolveBase, treeIsClean, whyNotRecorded, writeRecord } from './e2e-base.mjs'
import { knownFlake } from '../tests/impact.ts'
import { COPYING_PROJECTS, WORKER_COUNT } from '../tests/config/test-env.ts'

// ---------------------------------------------------------------------------
// Stages. Order matters; projects in one stage run side by side. `lanes`
// (optional) splits a stage into children that run at the same time; a lane
// with `workers` gets that many (or the run's --workers, if fewer), and the
// stage's other lanes share the rest.
//
// D71 Stop 5: `production` and `brewery-board` run in parallel, each worker as
// its own copies of brewer1, brewer2 and breweryMgr, picked by
// TEST_PARALLEL_INDEX, which is numbered across one `npx playwright test`
// child. So any child that runs one of them has at most WORKER_COUNT (4)
// workers in all: those lanes have fixed workers, and `checkIndexRule` stops the
// run (and --dry-run) before anything starts if a layout or --workers breaks it.
// Stage 1's layout, E2E_LAYOUT=a|b|c (D71 Stop 5 measured all three):
//   c (the default): `production` in a stage of its own at 4, then the projects
//     that depend only on `setup` as stage 2, and every later stage one higher;
//   a: `production` lane 2 workers beside a lane of the others (the run's total minus 2);
//   b: `production` lane 4 beside the others at 3 (7 browsers at once).
// Full runs, each after a reseed (2026-12-08): c 60.0 min, green; a 61.9 min, 1
// failure; b 61.2 min, 14 failures, nearly all timeouts from 7 browsers at once.
// c is the fastest, the only green one, and has no lane beside `production`. a and b
// stay for comparison (COMPLETE doc, D71 Stop 5).
// ---------------------------------------------------------------------------
const DEFAULT_LAYOUT = 'c'
const LAYOUTS = ['a', 'b', 'c']
const STAGE1_REST = ['chromium', 'idea-boards', 'owners', 'timeoff']

function stagesFor(layout) {
  const stage1 =
    layout === 'c'
      ? [
          // `production` first and alone, at 4 (D71 layout c, the default).
          { projects: ['production'], lanes: [{ id: '', projects: ['production'], workers: 4 }] },
          // Then the projects that depend only on `setup` and already run side by side.
          { projects: STAGE1_REST },
        ]
      : [
          // Projects that depend only on `setup` and run side by side, in two lanes:
          // `production` (the longest link in the chain) in a child of its own so it starts at
          // t = 0 (in one child Playwright ran the others first and production started ~5½ min
          // late, G2 2026-12-02), and the rest. D71: production's lane 2 workers (a) or 4 (b);
          // not the default since D71 Stop 5 (see above).
          {
            projects: ['chromium', 'production', 'idea-boards', 'owners', 'timeoff'],
            lanes: [
              { id: 'a', projects: ['production'], workers: layout === 'b' ? 4 : 2 },
              layout === 'b' ? { id: 'b', projects: STAGE1_REST, workers: 3 } : { id: 'b', projects: STAGE1_REST },
            ],
          },
        ]
  return [
    // Stage 0: mints the persona tokens once; every later stage reuses the auth
    // files (replaces every project's `dependencies: ['setup']`). Runs
    // unfiltered, as Playwright runs a dependency in full whatever the filter.
    { projects: ['setup'] },
    ...stage1,
    // `brewery-board` after `production` (D49: production steps are tasks on the
    // Brewery board); `board-replace` after `chromium` (D37: Import → Replace clears
    // the whole shared Buy-a-Beer board). D71: `brewery-board` in a lane of its own at
    // 4, so its child's index rule is simply its own workers.
    {
      projects: ['brewery-board', 'board-replace'],
      lanes: [
        { id: 'a', projects: ['brewery-board'], workers: 4 },
        { id: 'b', projects: ['board-replace'] },
      ],
    },
    // `ingredients` after `brewery-board` (D64: its specs brew batches and make
    // Brewery board tasks, which the schedule and board specs' seed checks would see).
    // D66 Stop 0 (6711): at 4, each worker as its own copies, in a lane of its own (the index rule).
    { projects: ['ingredients'], lanes: [{ id: '', projects: ['ingredients'], workers: 4 }] },
    // `ingredients-solo`, alone (6711): the one Brewery settings row (d63-stop-3; recipes'
    // d67-additions changes it too) and the one Ready to use set (d67-locations; the
    // production flags read it, and its batches put tasks on the Brewery board).
    { projects: ['ingredients-solo'] },
    // `recipes` after `ingredients-solo` (D68: changes the Brewery settings that
    // d63-stop-3 reads); `d58` after `ingredients` (D58: same personas'
    // board settings and the Brewery board; D64 put it last so its load flakes (5911)
    // can't skip ingredients); `production-solo` after `ingredients` (D71: P13 renames
    // the built-in Transfer step type, so it never runs beside production,
    // brewery-board or ingredients; recipes and d58 don't read step types).
    { projects: ['recipes', 'd58', 'production-solo'] },
    // `brewery-solo`, alone (D71): S20/S21, S23h and S23i act on a whole shared
    // Brewery board list (every overdue task, every Future task); after the stage
    // above and not beside d58, which reads the Brewery board and the same personas.
    { projects: ['brewery-solo'] },
    // `pwa-update` (D45), only with PWA_UPDATE=1, as in the config. Last, alone: it
    // serves two builds on :4173 and its S177 adds a task to the Brewery board.
    { projects: ['pwa-update'], only: () => !!process.env.PWA_UPDATE },
  ]
}

const COPYING = Object.keys(COPYING_PROJECTS)

/** The run's total workers: --workers / -j as given (a number or a percentage of the cores), else Playwright's default (half the cores). */
function totalWorkers(workers) {
  const cores = os.cpus().length
  if (!workers.length) return Math.max(1, Math.floor(cores / 2))
  const v = workers.length === 2 ? workers[1] : workers[0].slice(workers[0].indexOf('=') + 1)
  if (/^\d+%$/.test(v)) return Math.max(1, Math.floor((cores * Number(v.slice(0, -1))) / 100))
  if (/^\d+$/.test(v)) return Math.max(1, Number(v))
  die(`--workers ${v}: a number or a percentage`)
}

/** Each lane's workers when `lanes` run together on `total`: fixed ones keep theirs (capped by the total), the rest share what's left, at least 1 each. */
function laneWorkers(lanes, total) {
  if (lanes.length === 1) return [lanes[0].workers ? Math.min(lanes[0].workers, total) : total]
  const fixed = lanes.filter((l) => l.workers).reduce((a, l) => a + Math.min(l.workers, total), 0)
  const free = lanes.filter((l) => !l.workers).length
  const share = Math.max(1, Math.floor((total - fixed) / Math.max(1, free)))
  return lanes.map((l) => (l.workers ? Math.min(l.workers, total) : share))
}

/** D71: a child that runs a copying project has at most WORKER_COUNT workers (TEST_PARALLEL_INDEX picks the copy). */
function checkIndexRule(stages, total) {
  const bad = []
  for (const st of stages) {
    if (st.n === 0) continue
    const lanes = st.lanes || [{ id: '', projects: st.projects }]
    laneWorkers(lanes, total).forEach((w, k) => {
      const copying = lanes[k].projects.filter((p) => COPYING.includes(p))
      if (copying.length && w > WORKER_COUNT)
        bad.push(`stage ${st.n}${lanes[k].id ? ` lane ${lanes[k].id}` : ''} (${lanes[k].projects.join(', ')}): ${w} workers`)
    })
  }
  if (bad.length)
    die(
      `a child that runs ${COPYING.join(' or ')} may have at most ${WORKER_COUNT} workers in all: ` +
        `TEST_PARALLEL_INDEX (numbered across the child) picks each worker's copy, W1–W${WORKER_COUNT} ` +
        `(tests/config/test-env.ts). Over it:\n  ${bad.join('\n  ')}\n` +
        `Give those lanes fixed workers of ${WORKER_COUNT} or fewer in STAGES, or run with a smaller --workers.`,
    )
}

// Flags the runner sets itself per stage.
const OWNED_FLAGS = ['--project', '--no-deps', '--reporter', '--list', '--only-changed']
// Playwright options that take a value (so their value isn't a file filter).
const VALUE_OPTS = new Set([
  '-c', '--config', '-g', '--grep', '--grep-invert', '-j', '--workers', '--repeat-each', '--retries',
  '--timeout', '--global-timeout', '--max-failures', '--shard', '--output', '--trace', '--tsconfig',
  '--update-snapshots', '-u', '--update-source-method',
])
// Options that stage 0 (setup) keeps; the rest only filter or tune the tests.
const SETUP_OPTS = new Set(['-c', '--config', '--tsconfig'])

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const REPO = path.resolve(ROOT, '..')
const TZ = 'America/Denver'

function die(msg) {
  console.error(`e2e: ${msg}`)
  process.exit(2)
}

// ---------------------------------------------------------------------------
// Arguments
// ---------------------------------------------------------------------------
function parseArgs(argv) {
  const pass = [] // everything but --workers, in order, for stages 1+
  const setupPass = [] // only the options stage 0 keeps
  let workers = [] // --workers / -j as given (a lane may set its own)
  let output = null // --output as given: the parent of every stage's outputDir
  let filtered = false // a file/folder filter or a grep
  const fileFilters = [] // the file/folder filters, as given
  const filterText = [] // the filters as given, for "no tests match …"
  let changed = null // --changed [range]
  let noRange = false // --changed with no range: from the last passed run or develop, plus the working tree
  let fromDevelop = false // --from-develop: skip the last passed run
  let mark = null // --mark-passed "<reason>"
  let dryRun = false
  let prune = null // --prune <days>
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--') continue
    const name = a.startsWith('-') ? a.split('=')[0] : null
    if (name === '--dry-run') {
      dryRun = true
      continue
    }
    if (name === '--changed') {
      // The range is `--changed=<range>` or the next argument when it isn't an option.
      if (a.includes('=')) changed = a.slice(a.indexOf('=') + 1)
      else if (i + 1 < argv.length && !argv[i + 1].startsWith('-')) changed = argv[++i]
      else {
        changed = 'HEAD' // main() puts the base in
        noRange = true
      }
      continue
    }
    if (name === '--from-develop') {
      fromDevelop = true
      continue
    }
    if (name === '--mark-passed') {
      mark = (a.includes('=') ? a.slice(a.indexOf('=') + 1) : argv[++i] || '').trim()
      if (!mark || mark.startsWith('-')) die('--mark-passed takes a reason: pnpm e2e --mark-passed "the 2 failures passed alone"')
      continue
    }
    if (name === '--prune') {
      const v = a.includes('=') ? a.slice(a.indexOf('=') + 1) : argv[++i]
      if (!/^\d+$/.test(v || '')) die('--prune takes a number of days: pnpm e2e --prune 14')
      prune = Number(v)
      continue
    }
    if (name && OWNED_FLAGS.includes(name)) die(`${name} is set by the runner per stage; run npx playwright test for that.`)
    if (!name) {
      pass.push(a)
      fileFilters.push(a)
      filterText.push(a)
      filtered = true
      continue
    }
    const takesValue = VALUE_OPTS.has(name) && !a.includes('=')
    const group = takesValue && i + 1 < argv.length ? [a, argv[++i]] : [a]
    if (['-j', '--workers'].includes(name)) {
      workers = group
      continue
    }
    if (name === '--output') {
      output = group.length === 2 ? group[1] : a.slice(a.indexOf('=') + 1)
      continue
    }
    pass.push(...group)
    if (['-g', '--grep', '--grep-invert'].includes(name)) {
      filtered = true
      filterText.push(group.join(' '))
    }
    if (SETUP_OPTS.has(name)) setupPass.push(...group)
  }
  if (prune !== null && (pass.length || workers.length || output || changed || dryRun)) {
    die('--prune runs alone: pnpm e2e --prune <days>')
  }
  if (mark !== null && (pass.length || workers.length || output || changed || dryRun || prune !== null || fromDevelop)) {
    die('--mark-passed runs alone: pnpm e2e --mark-passed "<reason>"')
  }
  if (fromDevelop && !noRange) die('--from-develop goes with --changed and no range')
  if (changed && filtered) {
    die('--changed picks the specs itself; it takes no file filter or --grep. Run without --changed to filter by hand.')
  }
  return { pass, setupPass, workers, output, filtered, fileFilters, filterText, changed, noRange, fromDevelop, mark, dryRun, prune }
}

// `--changed <x>`: x must be a commit or a range (a..b, a...b). A path gets the
// runner's own refusal, not git's "ambiguous argument".
function checkRange(range) {
  const sides = range.split(/\.\.\.?/).filter(Boolean)
  const ok = sides.length > 0 && sides.every((s) => {
    try {
      execFileSync('git', ['-C', REPO, 'rev-parse', '--verify', '--quiet', `${s}^{commit}`], { stdio: 'ignore' })
      return true
    } catch {
      return false
    }
  })
  if (ok) return
  if (existsSync(path.resolve(process.cwd(), range)) || existsSync(path.resolve(ROOT, range)) || existsSync(path.resolve(REPO, range))) {
    die(`--changed picks the specs itself; it takes no file filter (${range} is a path, not a git range). Run without --changed to filter by hand.`)
  }
  die(`--changed ${range}: not a commit or a git range (a..b, a...b)`)
}

// ---------------------------------------------------------------------------
// Playwright JSON
// ---------------------------------------------------------------------------
function* walkTests(suite, titles = []) {
  // The top-level suite's title is the file; describes add their titles.
  const here = suite.file && suite.title === suite.file ? titles : [...titles, suite.title]
  for (const spec of suite.specs || []) {
    for (const t of spec.tests || []) {
      yield { spec, test: t, titlePath: [...here, spec.title] }
    }
  }
  for (const s of suite.suites || []) yield* walkTests(s, here)
}

function readJson(file) {
  if (!existsSync(file)) return null
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    return null
  }
}

function listedPerProject(json) {
  const counts = {}
  for (const s of json.suites || []) {
    for (const { test } of walkTests(s)) counts[test.projectName] = (counts[test.projectName] || 0) + 1
  }
  return counts
}

// A `--list` child's outcome. Playwright exits 1 with errors[] "No tests found."
// when the filters match nothing in the listed projects: that's an empty lane,
// not a failure. Any other error (a spec that doesn't load: syntax error, bad
// import), a non-zero exit with no such error, or no JSON at all: the list failed.
const NO_TESTS_FOUND = /^Error: No tests found/
function listOutcome(res, json) {
  const errors = json?.errors || []
  const loadErrors = errors.filter((e) => !NO_TESTS_FOUND.test(e.message || ''))
  const empty = errors.length > 0 && loadErrors.length === 0
  const failed = !json || loadErrors.length > 0 || (res.code !== 0 && !empty)
  return { failed, empty, loadErrors }
}
const errorLine = (e) => {
  const where = e.location ? ` (${path.relative(ROOT, e.location.file)}:${e.location.line})` : ''
  return `${(e.message || e.value || 'unknown error').split('\n')[0]}${where}`
}

// The config's projects as the JSON gives them: testMatch/testIgnore are
// "/regex/flags" strings, matched against a spec's absolute path.
function projectMatchers(json) {
  const re = (s) => {
    const m = /^\/(.*)\/([a-z]*)$/s.exec(s)
    return m ? new RegExp(m[1], m[2]) : { test: (f) => f.includes(s) }
  }
  return Object.fromEntries((json?.config?.projects || []).map((p) => [p.name, {
    dir: p.testDir,
    match: (p.testMatch || []).map(re),
    ignore: (p.testIgnore || []).map(re),
  }]))
}
function walkFiles(dir) {
  const out = []
  if (!existsSync(dir)) return out
  for (const name of readdirSync(dir)) {
    if (name.startsWith('.') || name === 'node_modules') continue
    const p = path.join(dir, name)
    if (statSync(p).isDirectory()) out.push(...walkFiles(p))
    else if (/\.[cm]?[jt]sx?$/.test(name)) out.push(p)
  }
  return out
}
// A file filter as Playwright reads it: a regex over the absolute path, with an optional :line[:col].
function parseFilter(f) {
  const m = /^(.*?)((?::\d+){1,2})?$/.exec(f)
  const slash = /^\/(.*)\/([gi]*)$/.exec(m[1])
  return { re: slash ? new RegExp(slash[1], slash[2].replace('g', '')) : new RegExp(m[1], 'i'), suffix: m[2] || '' }
}
// About how many tests a file that won't load holds: its test( calls (at least 1).
function staticCount(abs) {
  try {
    return Math.max(1, (readFileSync(abs, 'utf8').match(/^\s*test(?:\.(?:only|skip|fixme|fail|slow))?\s*\(/gm) || []).length)
  } catch {
    return 1
  }
}

// A lane whose --list failed: count what it would have run, so its projects
// show as not run (never 0). List the lane again without the files that don't
// load (a few rounds, in case more than one is broken), and add each broken
// file's own test( count. Returns { counts, broken } or null when an error has
// no file to leave out.
async function recount(lane, listJson, opts, fileFilters, outDir) {
  const matchers = projectMatchers(listJson)
  const broken = new Set()
  let errors = listOutcome(lane.list, listJson).loadErrors
  for (let round = 0; round < 5; round++) {
    if (errors.some((e) => !e.location?.file)) return null
    for (const e of errors) broken.add(e.location.file)
    const files = [] // { abs, project, filter }
    for (const p of lane.projects) {
      const m = matchers[p]
      if (!m) continue
      for (const abs of walkFiles(m.dir)) {
        if (!m.match.some((r) => r.test(abs)) || m.ignore.some((r) => r.test(abs))) continue
        const rel = path.relative(ROOT, abs)
        if (!fileFilters.length) files.push({ abs, project: p, filter: rel })
        for (const f of fileFilters) {
          const { re, suffix } = parseFilter(f)
          if (re.test(abs)) files.push({ abs, project: p, filter: `${rel}${suffix}` })
        }
      }
    }
    const counts = {}
    for (const x of files.filter((x) => broken.has(x.abs))) counts[x.project] = (counts[x.project] || 0) + (x.filter.includes(':') ? 1 : staticCount(x.abs))
    const rest = [...new Set(files.filter((x) => !broken.has(x.abs)).map((x) => x.filter))]
    if (!rest.length) return { counts, broken: [...broken] }
    const file = path.join(outDir, `list-${lane.name}-recount.json`)
    const res = await run(['--list', ...lane.projects.map((p) => `--project=${p}`), '--no-deps', ...opts, ...rest, '--reporter=json'], { PLAYWRIGHT_JSON_OUTPUT_NAME: file }, { quiet: true })
    const json = readJson(file)
    const o = listOutcome(res, json)
    if (!o.failed) {
      for (const [p, n] of Object.entries(o.empty ? {} : listedPerProject(json))) counts[p] = (counts[p] || 0) + n
      return { counts, broken: [...broken] }
    }
    if (!o.loadErrors.length) return null
    errors = o.loadErrors
  }
  return null
}

// status (Playwright's own): expected | unexpected | flaky | skipped.
// A test with no results never ran (e.g. interrupted, --max-failures).
function resultsPerProject(json) {
  const rootDir = json.config?.rootDir || path.join(ROOT, 'tests')
  const per = {}
  const failed = []
  const flaky = []
  for (const s of json.suites || []) {
    for (const { spec, test, titlePath } of walkTests(s)) {
      const p = (per[test.projectName] ||= { passed: 0, failed: 0, flaky: 0, skipped: 0, ran: 0, start: Infinity, end: 0 })
      const results = test.results || []
      // Cut off by Ctrl-C: Playwright says `skipped`, with a last result
      // `interrupted`. It didn't run to the end, so it counts as not run.
      if (results.length === 0 || results[results.length - 1].status === 'interrupted') continue
      p.ran++
      for (const r of results) {
        const st = Date.parse(r.startTime)
        if (!Number.isNaN(st)) {
          p.start = Math.min(p.start, st)
          p.end = Math.max(p.end, st + (r.duration || 0))
        }
      }
      const where = `${path.relative(ROOT, path.join(rootDir, spec.file))}:${spec.line}`
      // A test in tests/impact.ts KNOWN_FLAKES says so; it still counts as failed.
      const known = knownFlake(path.relative(path.resolve(ROOT, '..'), path.join(rootDir, spec.file)), spec.line, titlePath, process.env.E2E_TARGET || 'local')
      const line = `${where}  ${titlePath.filter(Boolean).join(' › ')}  [${test.projectName}]${known ? `  known flake: ${known.dependsOn}` : ''}`
      if (test.status === 'expected') p.passed++
      else if (test.status === 'flaky') {
        p.flaky++
        flaky.push(line)
      } else if (test.status === 'skipped') p.skipped++
      else {
        p.failed++
        failed.push(line)
      }
    }
  }
  return { per, failed, flaky, errors: json.errors || [] }
}

// ---------------------------------------------------------------------------
// Children
// ---------------------------------------------------------------------------
const children = new Set()
let interrupted = false
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    // The terminal sends Ctrl-C to every child (one process group), so a
    // SIGINT isn't forwarded (a second one makes Playwright quit without
    // cleaning up); a SIGTERM is. Either way no further stage starts.
    interrupted = true
    if (sig === 'SIGTERM') for (const c of children) c.kill(sig)
  })
}
// Under `pnpm e2e … | tee log`, Ctrl-C reaches `tee` too and it exits; the
// next write to the closed pipe is an EPIPE. Ignore it: the runner still
// finishes and writes summary.md (`tee -i` keeps the log going: RUNNING.md).
for (const s of [process.stdout, process.stderr]) {
  s.on('error', (e) => {
    if (e.code !== 'EPIPE') throw e
  })
}

function run(args, env, { quiet = false } = {}) {
  return new Promise((resolve) => {
    const child = spawn('npx', ['playwright', 'test', ...args], {
      cwd: ROOT,
      env: { ...process.env, ...env },
      stdio: quiet ? ['ignore', 'ignore', 'pipe'] : 'inherit',
    })
    children.add(child)
    let stderr = ''
    child.stderr?.on('data', (d) => (stderr += d))
    child.on('close', (code, signal) => {
      children.delete(child)
      resolve({ code: code ?? (signal ? 128 : 1), signal, stderr })
    })
  })
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
// D69 Stop 8: `mix rockcut.synthetic.leftovers` on the local API (its last line is the JSON), or
// null on DEV (E2E_TARGET), with E2E_NO_LEFTOVERS set, or when it can't run.
const LEFTOVER_KEYS = ['products', 'ingredients', 'water_salts', 'recipes']
function leftovers() {
  if ((process.env.E2E_TARGET || 'local') !== 'local' || process.env.E2E_NO_LEFTOVERS) return null
  try {
    const out = execFileSync('mix', ['rockcut.synthetic.leftovers'], {
      cwd: path.resolve(ROOT, '..', 'rockcut_api'),
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 120_000,
    })
    const json = JSON.parse(out.trim().split('\n').filter((l) => l.startsWith('{')).pop())
    return LEFTOVER_KEYS.every((k) => Number.isInteger(json[k])) ? json : null
  } catch {
    console.log('(leftovers: `mix rockcut.synthetic.leftovers` did not answer; no before/after count)')
    return null
  }
}

function stamp(d) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    }).formatToParts(d).map((p) => [p.type, p.value]),
  )
  return parts
}

const mins = (ms) => (ms / 60000).toFixed(1)

/** D74 (Stop 6d): the `[api-retry]` lines the run's workers wrote (0 when none). */
function apiRetries(file) {
  if (!existsSync(file)) return 0
  return readFileSync(file, 'utf8').split('\n').filter((l) => l.startsWith('[api-retry] ')).length
}

// ---------------------------------------------------------------------------
// --changed and --dry-run (Stop 2)
// ---------------------------------------------------------------------------
// One `--list --no-deps` of every project, with the run's filters (as the
// stages list them): each spec's project and test count. `ok` is false when the
// list failed (a spec that doesn't load); `total` leaves out setup.
async function listAll(outDir, filters) {
  const file = path.join(outDir, 'list-all.json')
  const res = await run(['--list', '--no-deps', ...filters, '--reporter=json'], { PLAYWRIGHT_JSON_OUTPUT_NAME: file }, { quiet: true })
  const json = readJson(file)
  const o = listOutcome(res, json)
  const testFiles = {} // repo path → project
  const counts = {} // repo path → tests
  const perProject = {} // project → tests
  const smoke = [] // { f, line, project } per test tagged SMOKE_TAG (the JSON drops the '@')
  if (o.failed) return { ok: false, res, errors: o.loadErrors, testFiles, counts, perProject, smoke, total: 0 }
  const rootDir = json.config?.rootDir || path.join(ROOT, 'tests')
  for (const s of json.suites || []) {
    for (const { spec, test } of walkTests(s)) {
      if (test.projectName === 'setup') continue
      const f = path.relative(REPO, path.join(rootDir, spec.file))
      testFiles[f] = test.projectName
      counts[f] = (counts[f] || 0) + 1
      perProject[test.projectName] = (perProject[test.projectName] || 0) + 1
      if ((spec.tags || []).includes(SMOKE_TAG.replace(/^@/, ''))) smoke.push({ f, line: spec.line, project: test.projectName })
    }
  }
  const total = Object.values(perProject).reduce((a, b) => a + b, 0)
  return { ok: true, res, errors: [], testFiles, counts, perProject, smoke, total }
}

function listFailedText(all) {
  return all.errors.length ? all.errors.map(errorLine).join('\n  ') : `exit ${all.res.code}${all.res.stderr ? `: ${all.res.stderr.trim().split('\n')[0]}` : ''}`
}

// A filter that matches no test: one clear line, exit 1 (plain Playwright says "No tests found").
function noTestsMatch(outDir, filterText) {
  const text = `e2e: no tests match ${filterText.join(' ')}\n\n=== E2E RESULT: FAIL (exit 1) ===`
  writeFileSync(path.join(outDir, 'summary.md'), `${text}\n`)
  console.log(text)
  process.exit(1)
}

async function selection({ changed, noRange, dryRun, pass, filtered, filterText, outDir, stages, all, layout, runWorkers }) {
  const out = { range: changed || null }
  let perProject = {} // project → tests that would run
  let filters = null

  if (changed) {
    if (!all.ok) die(`--changed: --list of the whole suite failed, so nothing can be selected; fix it first:\n  ${listFailedText(all)}`)
    const { testFiles, counts, smoke } = all
    let paths
    try {
      paths = changedPaths(REPO, changed, { workingTree: noRange })
    } catch (e) {
      die(`git diff --name-only ${changed} failed: ${(e.stderr || e.message || '').toString().trim()}`)
    }
    const from = noRange ? `${changed.slice(0, 8)}..HEAD + the working tree (uncommitted and untracked)` : changed
    out.from = from
    const r = select({ repoRoot: REPO, paths, testFiles, base: rangeStart(REPO, changed), end: rangeEnd(REPO, changed) })
    console.log(`=== E2E CHANGED: ${from}: ${paths.length} paths ===`)
    for (const v of r.verdicts) console.log(`  ${v.path}  → ${v.verdict}`)
    const files = r.full ? Object.keys(testFiles) : Object.keys(testFiles).filter((f) => r.projects.includes(testFiles[f]) || r.specs.includes(f))
    for (const f of files) perProject[testFiles[f]] = (perProject[testFiles[f]] || 0) + counts[f]
    // Step 6: smoke. A smoke test whose file is selected whole is in already; the rest run as file:line.
    // Nothing to run (every path needs no tests) stays nothing: smoke comes with a change that needs tests.
    const smokeAdded = r.full || files.length === 0 ? [] : smoke.filter((t) => !files.includes(t.f))
    for (const t of smokeAdded) perProject[t.project] = (perProject[t.project] || 0) + 1
    const smokeLine = r.full
      ? `${smoke.length} ${SMOKE_TAG} tests, all in the full suite`
      : files.length === 0
        ? `none (nothing to run)`
        : `${smoke.length} ${SMOKE_TAG} tests: ${smoke.length - smokeAdded.length} in the selected files already, ${smokeAdded.length} added`
    const total = Object.values(perProject).reduce((a, b) => a + b, 0)
    if (r.full) {
      out.line = `full suite (${r.reasons.length} reason${r.reasons.length === 1 ? '' : 's'}: ${r.reasons.slice(0, 3).join('; ')}${r.reasons.length > 3 ? '; …' : ''})`
    } else if (files.length === 0) {
      out.line = 'nothing to run (every path needs no tests)'
    } else {
      const extra = r.specs.length ? `; ${r.specs.length} more spec${r.specs.length === 1 ? '' : 's'}` : ''
      out.line = `${total} tests: projects ${r.projects.join(', ') || 'none'}${extra}; smoke +${smokeAdded.length}`
      filters = [...files.map(toFilter).sort(), ...smokeAdded.map((t) => `${toFilter(t.f)}:${t.line}`)]
      out.expected = perProject
    }
    out.line += ` · from ${from}`
    console.log(`=== E2E SELECTION: ${out.line} ===`)
    if (r.entries.length) {
      console.log(`Entries applied (${r.entries.length}):`)
      for (const { entry, by } of r.entries) {
        console.log(`  ${entry.id} [${entry.source}] (by ${[...new Set(by)].slice(0, 3).join(', ')}${by.length > 3 ? ', …' : ''}): ${entry.why}`)
      }
    }
    if (!r.full && r.specs.length) for (const f of r.specs) console.log(`  + ${f}`)
    console.log(`Smoke: ${smokeLine}`)
    if (smokeAdded.length) for (const t of smokeAdded) console.log(`  + ${t.f}:${t.line} (${t.project})`)
    if (perProject['pwa-update'] === undefined && r.projects.includes('pwa-update')) {
      console.log('Note: pwa-update is selected but runs only with PWA_UPDATE=1')
    }
    Object.assign(out, { full: r.full, reasons: r.reasons, verdicts: r.verdicts, projects: r.projects, specs: r.specs, files, smoke: { total: smoke.length, added: smokeAdded.map((t) => `${t.f}:${t.line}`) }, entries: r.entries.map((a) => ({ id: a.entry.id, by: a.by })) })
    writeFileSync(path.join(outDir, 'selection.json'), JSON.stringify(out, null, 2))
    if (!r.full && files.length === 0) {
      console.log(dryRun ? '=== E2E DRY RUN: nothing run (exit 0) ===' : '=== E2E RESULT: PASS (exit 0) ===')
      process.exit(0)
    }
  } else {
    // --dry-run alone: the stages the given arguments would run (listed --no-deps, as the stages are).
    if (!all.ok) {
      console.log(`=== E2E SELECTION: --list failed ===\n  ${listFailedText(all)}`)
      console.log('=== E2E DRY RUN: --list failed, nothing run (exit 1) ===')
      process.exit(1)
    }
    if (filtered && all.total === 0) noTestsMatch(outDir, filterText)
    perProject = all.perProject
    out.line = `${all.total} tests (no --changed)`
    console.log(`=== E2E SELECTION: ${out.line} ===`)
  }

  if (dryRun) {
    console.log(`Stages (layout ${layout}, ${runWorkers} workers in all):`)
    for (const st of stages) {
      const lanes = st.lanes || [{ id: '', projects: st.projects }]
      const w = st.n === 0 ? lanes.map(() => 1) : laneWorkers(lanes, runWorkers)
      lanes.forEach((l, k) => {
        const parts = l.projects.map((p) => `${p} ${st.n === 0 ? 1 : perProject[p] || 0}`)
        console.log(`  stage ${st.n}${l.id ? ` lane ${l.id}` : ''}: ${parts.join(', ')} · workers ${w[k]}`)
      })
    }
    console.log(`Selection: ${path.relative(ROOT, path.join(outDir, changed ? 'selection.json' : 'list-all.json'))}`)
    console.log('=== E2E DRY RUN: nothing run (exit 0) ===')
    process.exit(0)
  }
  return { ...out, filters }
}

// `--prune <days>`: delete e2e-results/<ts>/ run folders last written (the
// newest mtime of anything in them) more than <days> days ago. Always kept,
// whatever <days> is: the newest-named run, and any folder written in the last
// 24 hours (a run still going in another terminal, started before the newest).
const PRUNE_RECENT_MS = 24 * 3600000

function lastWritten(p) {
  const st = statSync(p)
  if (!st.isDirectory()) return st.mtimeMs
  return readdirSync(p).reduce((m, n) => Math.max(m, lastWritten(path.join(p, n))), st.mtimeMs)
}

function prune(days) {
  const dir = path.join(ROOT, 'e2e-results')
  const runs = existsSync(dir) ? readdirSync(dir).filter((n) => /^\d{8}-\d{6}$/.test(n) && statSync(path.join(dir, n)).isDirectory()).sort() : []
  const now = Date.now()
  const cutoff = now - days * 86400000
  const newest = runs[runs.length - 1]
  const gone = []
  const recent = []
  for (const n of runs.slice(0, -1)) {
    const t = lastWritten(path.join(dir, n))
    if (t >= cutoff) continue
    if (t >= now - PRUNE_RECENT_MS) recent.push(n)
    else gone.push(n)
  }
  for (const n of gone) rmSync(path.join(dir, n), { recursive: true, force: true })
  console.log(`e2e: pruned ${gone.length} run folder(s) older than ${days} day(s) from ${path.relative(ROOT, dir)}/; kept ${runs.length - gone.length}`)
  for (const n of gone) console.log(`  - ${n}`)
  if (newest) console.log(`  kept ${newest}: the newest run, always`)
  for (const n of recent) console.log(`  kept ${n}: written in the last 24 hours (it may be a run still going), always`)
  process.exit(0)
}

const RESULTS = path.join(ROOT, 'e2e-results')

// `--mark-passed "<reason>"`: HEAD counts as passed, by hand (a run whose failures passed alone).
function markPassed(reason) {
  if (!treeIsClean(REPO)) die('--mark-passed needs a clean working tree: it records HEAD, and uncommitted or untracked files are not in it')
  const sha = headSha(REPO)
  const at = localTime(new Date())
  writeRecord(RESULTS, { sha, at, what: `marked by hand (${reason})`, how: 'marked', reason })
  console.log(`e2e: recorded ${describeCommit(REPO, sha)} as passed: ${reason}\n  (${path.relative(ROOT, path.join(RESULTS, RECORD_FILE))}; the next --changed with no range starts there)`)
  process.exit(0)
}

function localTime(d) {
  const t = stamp(d)
  return `${t.year}-${t.month}-${t.day} ${t.hour}:${t.minute}`
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const { pass, setupPass, workers, output, filtered, fileFilters, filterText, noRange, fromDevelop, dryRun, prune: pruneDays } = args
  let { changed } = args
  if (pruneDays !== null) prune(pruneDays)
  if (args.mark !== null) markPassed(args.mark)
  const target = process.env.E2E_TARGET || 'local'
  // The base: where the changes are counted from, said first.
  if (noRange) {
    let base
    try {
      base = resolveBase({ repoRoot: REPO, resultsDir: RESULTS, fromDevelop, target })
    } catch (e) {
      die(`--changed: ${e.message}`)
    }
    for (const n of base.notes) console.log(`(${n})`)
    console.log(`=== E2E BASE: ${describeCommit(REPO, base.sha)} · ${base.why} ===`)
    changed = base.sha
  } else if (changed) {
    checkRange(changed)
    const start = rangeStart(REPO, changed)
    console.log(`=== E2E BASE: ${start ? describeCommit(REPO, start) : changed} · the range given: ${changed} ===`)
  }
  // What a passed run may record at its end (never a dry run, a DEV run or a run of named files).
  const headBefore = headSha(REPO)
  const cleanBefore = treeIsClean(REPO)
  // tests/impact.ts's self-check, on every run (it's fast): a glob that matches
  // no file, an area file imported from another area, a known flake that
  // points at no test.
  const bad = selfCheck(REPO)
  if (bad.length) {
    die(`tests/impact.ts self-check: ${bad.length} problem(s); fix them first:\n  ${bad.join('\n  ')}`)
  }
  const started = new Date()
  const t = stamp(started)
  const ts = `${t.year}${t.month}${t.day}-${t.hour}${t.minute}${t.second}`
  // Not under test-results/: each Playwright run clears its outputDir.
  const outDir = path.join(ROOT, 'e2e-results', ts)
  mkdirSync(outDir, { recursive: true })
  // Each stage's or lane's Playwright outputDir (traces, screenshots,
  // error-context) lives under this, one folder each: a run clears only its own.
  const outputBase = output ? path.resolve(ROOT, output) : outDir
  // D74 (Stop 6d): each `[api-retry]` line (tests/config/e2eTag.ts) is also appended here by the
  // workers, which inherit it from this process; the summary counts them.
  const retryLog = path.join(outDir, 'api-retries.log')
  process.env.E2E_API_RETRY_LOG = retryLog

  // ---- The whole run's list, then --changed / --dry-run (Stop 2) ----
  // One --list --no-deps up front (with the run's filters; unfiltered for
  // --changed, which picks its own): the selection, the dry run's counts, a
  // filter that matches nothing, and the counts of stages an interrupt skips.
  const layout = process.env.E2E_LAYOUT || DEFAULT_LAYOUT
  if (!LAYOUTS.includes(layout)) die(`E2E_LAYOUT=${layout}: one of ${LAYOUTS.join(', ')} (stage 1's layout, D71)`)
  const stages = stagesFor(layout)
    .filter((s) => !s.only || s.only())
    .map((s, n) => ({ ...s, n }))
  // D71: before anything runs (and in --dry-run): no child that runs a copying project over WORKER_COUNT.
  const runWorkers = totalWorkers(workers)
  checkIndexRule(stages, runWorkers)
  const all = await listAll(outDir, changed ? [] : pass)
  const sel = changed || dryRun ? await selection({ changed, noRange, dryRun, pass, filtered, filterText, outDir, stages, all, layout, runWorkers }) : {}
  if (!changed && filtered && all.ok && all.total === 0) noTestsMatch(outDir, filterText)
  if (sel.filters) {
    pass.push(...sel.filters)
    fileFilters.push(...sel.filters)
  }
  // Each project's planned count, for a stage an interrupt skips (null: unknown).
  const planned = sel.expected || (all.ok && !sel.filters ? all.perProject : null)
  const opts = pass.filter((a) => !fileFilters.includes(a)) // pass without its file filters

  if (Number(t.hour) >= 23 && !filtered && !sel.filters) {
    console.log(`=== E2E WARNING: started ${t.hour}:${t.minute} ${TZ}; a full run may cross midnight and date-dependent tests may fail (5911) ===`)
  }

  // D69 Stop 8 (the D72 water-salt leak): [TEST-TEMP] rows on the local dev DB before the run.
  const leftBefore = leftovers()

  const N = stages[stages.length - 1].n
  const rows = [] // one per project
  const failed = []
  const flaky = []
  const problems = []
  const stageTimes = []
  let anyListed = false // a stage after setup listed a test (or failed to list)

  for (const stage of stages) {
    const label = stage.projects.join(', ')
    const rowFor = (p, extra) => ({ stage: stage.n, project: p, passed: 0, failed: 0, flaky: 0, skipped: 0, notRun: 0, min: '', note: '', ...extra })
    // One lane unless the stage names its lanes; a lane's files are
    // stage-<n><id>.json / list-<n><id>.json (stage-<n>.json with one lane).
    const lanes = (stage.lanes || [{ id: '', projects: stage.projects }]).map((l) => {
      const name = `${stage.n}${l.id}`
      const projArgs = l.projects.map((p) => `--project=${p}`)
      const args = stage.n === 0 ? [...projArgs, ...setupPass] : [...projArgs, '--no-deps', ...pass]
      return { ...l, name, args, label: l.projects.join(', '), listFile: path.join(outDir, `list-${name}.json`), jsonFile: path.join(outDir, `stage-${name}.json`) }
    })

    console.log(`=== E2E stage ${stage.n}/${N}: ${label} ===`)

    // After Ctrl-C, a later stage isn't listed (that takes seconds per lane):
    // its projects count as not run from the up-front list.
    const skipInterrupted = () => {
      for (const lane of lanes) {
        for (const p of lane.projects) {
          const n = stage.n === 0 ? 1 : planned ? planned[p] || 0 : lane.listed?.[p]
          rows.push(rowFor(p, { notRun: n || 0, note: n === undefined ? 'interrupted, count unknown' : 'interrupted' }))
        }
      }
      console.log('(not run: interrupted)')
    }
    if (interrupted) {
      skipInterrupted()
      continue
    }

    // List each lane first, one after another, with the same filters: an
    // empty lane or stage is skipped, not failed, and "not run" = listed minus
    // the tests with results. A list that fails (a spec that doesn't load)
    // isn't an empty lane: its projects count as not run, and the run fails.
    for (const lane of lanes) {
      if (interrupted) break
      const w = stage.n === 0 ? [] : workers
      lane.list = await run(['--list', ...lane.args, ...w, '--reporter=json'], { PLAYWRIGHT_JSON_OUTPUT_NAME: lane.listFile }, { quiet: true })
      const listJson = readJson(lane.listFile)
      const o = listOutcome(lane.list, listJson)
      lane.listFailed = o.failed
      lane.listed = o.failed ? null : o.empty ? {} : listedPerProject(listJson)
      lane.total = lane.listed ? Object.values(lane.listed).reduce((a, b) => a + b, 0) : 0
      lane.configWorkers = listJson?.config?.workers
      if (o.failed && !interrupted) {
        // Count what the lane would have run: the up-front list if it worked, else a recount without the broken files.
        const rc = all.ok && !sel.filters ? { counts: all.perProject, broken: [] } : await recount(lane, listJson, stage.n === 0 ? setupPass : [...opts, ...w], stage.n === 0 ? [] : fileFilters, outDir)
        lane.failedCounts = rc?.counts || null
        const why = o.loadErrors.length ? o.loadErrors.map(errorLine) : [`exit ${lane.list.code}${lane.list.stderr ? `: ${lane.list.stderr.trim().split('\n')[0]}` : ''}`]
        console.log(`(stage ${lane.name}: --list failed, exit ${lane.list.code}: ${why[0]}${why.length > 1 ? ` (+${why.length - 1} more)` : ''}; ${lane.label} not run)`)
        for (const l of why) problems.push(`stage ${lane.name} (${lane.label}): --list failed, exit ${lane.list.code}: ${l}`)
      }
    }
    if (interrupted) {
      skipInterrupted()
      continue
    }

    // A --changed selection knows how many tests each project should list; a
    // file filter that matched more or less than meant shows up here.
    if (sel.expected && stage.n > 0) {
      const want = stage.projects.reduce((a, p) => a + (sel.expected[p] || 0), 0)
      const got = lanes.reduce((a, l) => a + l.total, 0)
      if (want !== got) {
        const msg = `stage ${stage.n}: the selection meant ${want} tests, --list found ${got}`
        console.log(`(warning: ${msg})`)
        problems.push(msg)
      }
    }

    for (const lane of lanes.filter((l) => l.listFailed)) {
      for (const p of lane.projects) {
        const n = lane.failedCounts ? lane.failedCounts[p] || 0 : undefined
        rows.push(rowFor(p, { notRun: n || 0, note: `list failed, exit ${lane.list.code}${n === undefined ? ', count unknown' : ''}` }))
      }
    }
    if (stage.n > 0) anyListed ||= lanes.some((l) => l.total > 0 || l.listFailed)
    const active = lanes.filter((l) => l.listed && l.total > 0)
    for (const lane of lanes.filter((l) => l.listed && l.total === 0)) {
      for (const p of lane.projects) rows.push(rowFor(p, { note: lanes.length > 1 ? 'lane skipped, no tests' : 'stage skipped, no tests' }))
    }
    if (active.length === 0) {
      if (lanes.every((l) => l.listed)) {
        console.log('(skipped: no tests match)')
        stageTimes.push(`${stage.n} skipped`)
      }
      continue
    }

    // Workers: a lane with its own `workers` keeps them (or the run's total, if
    // fewer); with more than one lane running, the others share what's left of the
    // run's total (the requested --workers, else Playwright's default), at least 1
    // each. D71: the index rule again, on the lanes that actually run.
    if (active.length > 1 || (active[0].workers && stage.n > 0)) {
      const w = laneWorkers(active, runWorkers)
      active.forEach((lane, k) => {
        lane.useWorkers = w[k]
        if (lane.projects.some((p) => COPYING.includes(p)) && lane.useWorkers > WORKER_COUNT) die(`stage ${stage.n} lane ${lane.id}: ${lane.useWorkers} workers for ${lane.label}; at most ${WORKER_COUNT} (TEST_PARALLEL_INDEX, D71)`)
        lane.extra = [`--workers=${lane.useWorkers}`]
        if (active.length > 1) console.log(`--- E2E stage ${stage.n} lane ${lane.id}: ${lane.label} · workers ${lane.useWorkers} ---`)
      })
    } else {
      active[0].extra = stage.n === 0 ? [] : workers
    }
    // Every child its own outputDir (Playwright clears it when the run starts).
    for (const lane of active) lane.extra.push(`--output=${path.relative(ROOT, path.join(outputBase, `stage-${lane.name}`))}`)

    const t0 = Date.now()
    await Promise.all(active.map(async (lane) => {
      lane.res = await run([...lane.args, ...lane.extra, '--reporter=line,json'], { PLAYWRIGHT_JSON_OUTPUT_NAME: lane.jsonFile })
      lane.ms = Date.now() - t0
    }))
    const stageMs = Date.now() - t0
    stageTimes.push(`${stage.n} ${mins(stageMs)}m${active.length > 1 ? ` (${active.map((l) => `${l.id} ${mins(l.ms)}m`).join(', ')})` : ''}`)

    for (const lane of active) {
      const { res, listed } = lane
      const json = readJson(lane.jsonFile)
      if (!json) {
        // A crash (config error, killed): everything listed in the lane is not run.
        // After Ctrl-C (under `| tee`, a child can die on the closed pipe) it's the interrupt, not a crash.
        const what = interrupted ? 'interrupted' : `crashed, exit ${res.code}`
        console.log(`(stage ${lane.name}: Playwright exit ${res.code}${res.signal ? ` (${res.signal})` : ''}, ${interrupted ? 'interrupted' : 'crashed'} with no JSON results; ${lane.label} not run)`)
        problems.push(`stage ${lane.name} (${lane.label}): Playwright exited ${res.code}${res.signal ? ` (${res.signal})` : ''} with no JSON results${interrupted ? ' (after Ctrl-C)' : ''}`)
        for (const p of lane.projects) rows.push(rowFor(p, { notRun: listed[p] || 0, note: what }))
        continue
      }
      const r = resultsPerProject(json)
      failed.push(...r.failed)
      flaky.push(...r.flaky)
      for (const e of r.errors) problems.push(`stage ${lane.name} (${lane.label}): Playwright exited ${res.code}: ${errorLine(e)}`)
      // Errors outside any test (a spec that throws at load while running): a crash.
      const crashed = r.errors.length > 0 && res.code !== 0 && !interrupted
      if (crashed) console.log(`(stage ${lane.name}: Playwright exit ${res.code}, crashed: ${errorLine(r.errors[0])}${r.errors.length > 1 ? ` (+${r.errors.length - 1} more)` : ''})`)
      const laneRows = []
      for (const p of lane.projects) {
        const c = r.per[p] || { passed: 0, failed: 0, flaky: 0, skipped: 0, ran: 0, start: Infinity, end: 0 }
        const notRun = Math.max(0, (listed[p] || 0) - c.ran)
        laneRows.push(rowFor(p, {
          passed: c.passed, failed: c.failed, flaky: c.flaky, skipped: c.skipped, notRun,
          min: c.end > c.start ? mins(c.end - c.start) : (listed[p] ? '0.0' : ''),
          note: listed[p] ? (notRun && interrupted ? 'interrupted' : crashed && notRun ? `crashed, exit ${res.code}` : '') : 'no tests',
        }))
      }
      // A crash that left no test unrun still says so on the lane's first row.
      if (crashed && !interrupted && !laneRows.some((x) => x.note.startsWith('crashed'))) laneRows[0].note = `crashed, exit ${res.code}`
      rows.push(...laneRows)
      const anyBad = laneRows.some((x) => x.failed || x.notRun)
      if (res.code !== 0 && !anyBad && r.errors.length === 0) {
        problems.push(`stage ${lane.name} (${lane.label}): Playwright exited ${res.code} with no failed test`)
      }
    }
    // Rows in the stage's own project order, whatever order the lanes finished.
    const order = (x) => (x.stage === stage.n ? stage.projects.indexOf(x.project) : -1)
    const mine = rows.filter((x) => x.stage === stage.n).sort((a, b) => order(a) - order(b))
    rows.splice(rows.length - mine.length, mine.length, ...mine)
  }

  // ---- Summary ----
  // A filter that matched nothing in any stage (the up-front list usually stops this first).
  if (filtered && !anyListed && !interrupted) problems.push(`no tests match ${filterText.join(' ')}`)
  const wallMs = Date.now() - started.getTime()
  const sum = (k) => rows.reduce((a, x) => a + (x[k] || 0), 0)
  const tot = { passed: sum('passed'), failed: sum('failed'), flaky: sum('flaky'), skipped: sum('skipped'), notRun: sum('notRun') }
  const total = tot.passed + tot.failed + tot.flaky + tot.skipped + tot.notRun
  const head = ['stage', 'project', 'passed', 'failed', 'flaky', 'skipped', 'not run', 'min', 'note']
  const body = rows.map((x) => [x.stage, x.project, x.passed, x.failed, x.flaky, x.skipped, x.notRun, x.min, x.note])
  body.push(['', 'TOTAL', tot.passed, tot.failed, tot.flaky, tot.skipped, tot.notRun, mins(wallMs), `${total} tests`])
  const table = [head, head.map(() => '---'), ...body].map((r) => `| ${r.join(' | ')} |`)

  // D69 Stop 8: what the run left. A new [TEST-TEMP] water salt is a problem (a spec's clean-up
  // leaves its salts: recipes/stop7's 2-page Brew Log grows); the rest is a count to watch.
  const leftAfter = leftBefore && !interrupted ? leftovers() : null
  const leftLine = leftAfter
    ? `Left on the dev DB ([TEST-TEMP], before → after): ${LEFTOVER_KEYS.map((k) => `${k.replace('_', ' ')} ${leftBefore[k]} → ${leftAfter[k]}`).join(', ')}`
    : null
  if (leftAfter && leftAfter.water_salts > leftBefore.water_salts) {
    problems.push(`[TEST-TEMP] water salts left: ${leftBefore.water_salts} → ${leftAfter.water_salts} (a spec's clean-up leaves its salts)`)
  }
  const ok = tot.failed === 0 && tot.notRun === 0 && problems.length === 0 && !interrupted
  const lines = [
    '=== E2E SUMMARY ===',
    '',
    ...table,
    '',
    `Totals: ${total} tests: ${tot.passed} passed, ${tot.failed} failed, ${tot.flaky} flaky, ${tot.skipped} skipped, ${tot.notRun} not run`,
    `API retries: ${apiRetries(retryLog)}`,
    `Wall clock: ${mins(wallMs)} min (stages: ${stageTimes.join(', ') || 'none'})`,
    `Started: ${t.year}-${t.month}-${t.day} ${t.hour}:${t.minute} ${TZ} · args: ${process.argv.slice(2).join(' ') || '(none)'} · target: ${process.env.E2E_TARGET || 'local'}`,
    ...(sel.line ? [`Selection: ${sel.line}`] : []),
    `Results: ${path.relative(ROOT, outDir)}/`,
    ...(leftLine ? [leftLine] : []),
    '',
    `Failed (${failed.length}):`,
    ...(failed.length ? failed.map((l) => `  ${l}`) : ['  none']),
    `Flaky (${flaky.length}):`,
    ...(flaky.length ? flaky.map((l) => `  ${l}`) : ['  none']),
    ...(problems.length ? ['Problems:', ...problems.map((l) => `  ${l}`)] : []),
    ...(interrupted ? ['Interrupted: later stages not run.'] : []),
    '',
    `=== E2E RESULT: ${ok ? 'PASS' : 'FAIL'} (exit ${ok ? 0 : 1}) ===`,
  ]
  // The last passed run: the next --changed with no range starts from its commit.
  // (A full run doesn't select, so it asks here whether the service worker changed since its base.)
  const picked = () => {
    if (sel.projects) return sel.projects
    const base = resolveBase({ repoRoot: REPO, resultsDir: RESULTS, target }).sha
    return select({ repoRoot: REPO, paths: changedPaths(REPO, base), testFiles: {}, base }).projects
  }
  const pwaSkipped = ok && target === 'local' && !filtered && !process.env.PWA_UPDATE && picked().includes('pwa-update')
  const whyNot = whyNotRecorded({
    ok, target, filtered, changed: !!changed, noRange, pwaSkipped,
    partial: pass.some((a) => a.split('=')[0] === '--shard'),
    cleanBefore, cleanAfter: treeIsClean(REPO), headBefore, headAfter: headSha(REPO),
  })
  if (!whyNot) {
    const what = `${changed ? '--changed' : 'full'} run, ${tot.passed} passed`
    writeRecord(RESULTS, { sha: headBefore, at: `${t.year}-${t.month}-${t.day} ${t.hour}:${t.minute}`, what, how: changed ? 'changed' : 'full', run: path.relative(ROOT, outDir) })
  }
  lines.splice(lines.length - 2, 0, whyNot ? `Not recorded as the last passed run: ${whyNot}` : `Recorded as the last passed run: ${describeCommit(REPO, headBefore)}`)
  const text = lines.join('\n')
  // summary.md first: after Ctrl-C under `| tee`, stdout may be a closed pipe.
  writeFileSync(path.join(outDir, 'summary.md'), `${text}\n`)
  console.log(`\n${text}`)
  // Let stdout drain (to a pipe it's asynchronous) before exiting.
  process.exitCode = ok ? 0 : 1
  process.stdout.write('', () => process.exit(ok ? 0 : 1))
}

main().catch((e) => {
  console.error(e)
  process.exit(2)
})
