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
// and a stage's lanes run at the same time (stage 1 only: `production` gets a
// lane of its own so it starts at t = 0). The next stage starts when every
// lane has finished.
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
// Exit 1 if any test failed or didn't run, else 0.
//
// `--changed [range]` (Stop 2, spec §3.12; default develop...HEAD) runs only
// what tests/impact.ts says the range's changes need, through the same stages
// (scripts/e2e-select.mjs). It prints `=== E2E CHANGED: … ===`, one line per
// changed path, `=== E2E SELECTION: … ===` and the entries applied, each with
// its why and source. `--dry-run` prints the selection and the stages it would
// run, then `=== E2E DRY RUN: nothing run ===`, and runs nothing. Both check
// impact.ts first: a glob that matches no file, an area file imported from
// another area, or a known flake that points at no test stops the runner (exit 2).
// In the summary, a failed or flaky test in KNOWN_FLAKES ends with
// `known flake: <depends on>` (it still counts).
// `--changed` refuses a file filter or a --grep (the selection is the filter).

import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { DEFAULT_RANGE, SMOKE_TAG, changedPaths, select, selfCheck, toFilter } from './e2e-select.mjs'
import { knownFlake } from '../tests/impact.ts'

// ---------------------------------------------------------------------------
// Stages. Order matters; projects in one stage run side by side. `lanes`
// (optional) splits a stage into children that run at the same time; a lane
// with `workers` gets that many, and the stage's other lanes share the rest.
// ---------------------------------------------------------------------------
const STAGES = [
  // Stage 0: mints the persona tokens once; every later stage reuses the auth
  // files (replaces every project's `dependencies: ['setup']`). Runs
  // unfiltered, as Playwright runs a dependency in full whatever the filter.
  { projects: ['setup'] },
  // Stage 1: projects that depend only on `setup` today and already run side
  // by side (each one-at-a-time project keeps its own `workers: 1`).
  // Two lanes: `production` (about 20 min one at a time, the longest link in
  // the chain) in a child of its own so it starts at t = 0; in one child,
  // Playwright ran the other projects' tests first and production started
  // ~5½ min late (G2, 2026-12-02). Workers: production's lane gets 1 (its
  // config `workers: 1`), the other lane the run's total minus 1 (min 1), so
  // the machine runs as many browsers at once as a single child would.
  {
    projects: ['chromium', 'production', 'idea-boards', 'owners', 'timeoff'],
    lanes: [
      { id: 'a', projects: ['production'], workers: 1 },
      { id: 'b', projects: ['chromium', 'idea-boards', 'owners', 'timeoff'] },
    ],
  },
  // Stage 2: `brewery-board` after `production` (D49: production steps are
  // tasks on the Brewery board); `board-replace` after `chromium` (D37: Import
  // → Replace clears the whole shared Buy-a-Beer board).
  { projects: ['brewery-board', 'board-replace'] },
  // Stage 3: `ingredients` after `brewery-board` (D64: its specs brew batches
  // and make Brewery board tasks, which the schedule and board specs' seed
  // checks would see).
  { projects: ['ingredients'] },
  // Stage 4: `recipes` after `ingredients` (D68: changes the Brewery settings
  // that ingredients' d63-stop-3 reads); `d58` after `ingredients` (D58: same
  // personas' board settings and the Brewery board; D64 put it last so its
  // load flakes (5911) can't skip ingredients).
  { projects: ['recipes', 'd58'] },
  // Stage 5: `pwa-update` (D45), only with PWA_UPDATE=1, as in the config.
  // Last, alone: it serves two builds on :4173 and its S177 adds a task to
  // the Brewery board.
  { projects: ['pwa-update'], only: () => !!process.env.PWA_UPDATE },
]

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
  let changed = null // --changed [range]
  let dryRun = false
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
      else changed = DEFAULT_RANGE
      continue
    }
    if (name && OWNED_FLAGS.includes(name)) die(`${name} is set by the runner per stage; run npx playwright test for that.`)
    if (!name) {
      pass.push(a)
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
    if (['-g', '--grep', '--grep-invert'].includes(name)) filtered = true
    if (SETUP_OPTS.has(name)) setupPass.push(...group)
  }
  if (changed && filtered) {
    die('--changed picks the specs itself; it takes no file filter or --grep. Run without --changed to filter by hand.')
  }
  return { pass, setupPass, workers, output, filtered, changed, dryRun }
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
      const known = knownFlake(path.relative(path.resolve(ROOT, '..'), path.join(rootDir, spec.file)), spec.line, titlePath)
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

// ---------------------------------------------------------------------------
// --changed and --dry-run (Stop 2)
// ---------------------------------------------------------------------------
// One `--list` of every project: each spec's project and test count.
async function listAll(outDir, filters) {
  const file = path.join(outDir, 'list-all.json')
  const res = await run(['--list', ...filters, '--reporter=json'], { PLAYWRIGHT_JSON_OUTPUT_NAME: file }, { quiet: true })
  const json = readJson(file)
  if (!json) {
    process.stderr.write(res.stderr)
    die(`--list of the whole suite failed (exit ${res.code})`)
  }
  const rootDir = json.config?.rootDir || path.join(ROOT, 'tests')
  const testFiles = {} // repo path → project
  const counts = {} // repo path → tests
  const smoke = [] // { f, line, project } per test tagged SMOKE_TAG (the JSON drops the '@')
  for (const s of json.suites || []) {
    for (const { spec, test } of walkTests(s)) {
      if (test.projectName === 'setup') continue
      const f = path.relative(REPO, path.join(rootDir, spec.file))
      testFiles[f] = test.projectName
      counts[f] = (counts[f] || 0) + 1
      if ((spec.tags || []).includes(SMOKE_TAG.replace(/^@/, ''))) smoke.push({ f, line: spec.line, project: test.projectName })
    }
  }
  return { testFiles, counts, smoke }
}

async function selection({ changed, dryRun, pass, outDir, stages }) {
  if (!changed && !dryRun) return {}
  const bad = selfCheck(REPO)
  if (bad.length) {
    die(`tests/impact.ts self-check: ${bad.length} problem(s); fix them first:\n  ${bad.join('\n  ')}`)
  }
  const out = { range: changed || null }
  let perProject = {} // project → tests that would run
  let filters = null

  if (changed) {
    const { testFiles, counts, smoke } = await listAll(outDir, [])
    let paths
    try {
      paths = changedPaths(REPO, changed)
    } catch (e) {
      die(`git diff --name-only ${changed} failed: ${(e.stderr || e.message || '').toString().trim()}`)
    }
    const r = select({ repoRoot: REPO, paths, testFiles })
    console.log(`=== E2E CHANGED: ${changed}: ${paths.length} paths ===`)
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
    // --dry-run alone: the stages the given arguments would run.
    const { testFiles, counts } = await listAll(outDir, pass)
    for (const f of Object.keys(testFiles)) perProject[testFiles[f]] = (perProject[testFiles[f]] || 0) + counts[f]
    out.line = `${Object.values(perProject).reduce((a, b) => a + b, 0)} tests (no --changed)`
    console.log(`=== E2E SELECTION: ${out.line} ===`)
  }

  if (dryRun) {
    console.log('Stages:')
    for (const st of stages) {
      for (const l of st.lanes || [{ id: '', projects: st.projects }]) {
        const parts = l.projects.map((p) => `${p} ${st.n === 0 ? 1 : perProject[p] || 0}`)
        console.log(`  stage ${st.n}${l.id ? ` lane ${l.id}` : ''}: ${parts.join(', ')}`)
      }
    }
    console.log(`Selection: ${path.relative(ROOT, path.join(outDir, changed ? 'selection.json' : 'list-all.json'))}`)
    console.log('=== E2E DRY RUN: nothing run (exit 0) ===')
    process.exit(0)
  }
  return { ...out, filters }
}

async function main() {
  const { pass, setupPass, workers, output, filtered, changed, dryRun } = parseArgs(process.argv.slice(2))
  const started = new Date()
  const t = stamp(started)
  const ts = `${t.year}${t.month}${t.day}-${t.hour}${t.minute}${t.second}`
  // Not under test-results/: each Playwright run clears its outputDir.
  const outDir = path.join(ROOT, 'e2e-results', ts)
  mkdirSync(outDir, { recursive: true })
  // Each stage's or lane's Playwright outputDir (traces, screenshots,
  // error-context) lives under this, one folder each: a run clears only its own.
  const outputBase = output ? path.resolve(ROOT, output) : outDir

  // ---- --changed / --dry-run: the selection (Stop 2) ----
  const stages = STAGES.map((s, n) => ({ ...s, n })).filter((s) => !s.only || s.only())
  const sel = await selection({ changed, dryRun, pass, outDir, stages })
  if (sel.filters) pass.push(...sel.filters)

  if (Number(t.hour) >= 23 && !filtered && !sel.filters) {
    console.log(`=== E2E WARNING: started ${t.hour}:${t.minute} ${TZ}; a full run may cross midnight and date-dependent tests may fail (5911) ===`)
  }

  const N = stages[stages.length - 1].n
  const rows = [] // one per project
  const failed = []
  const flaky = []
  const problems = []
  const stageTimes = []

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

    // List each lane first, one after another, with the same filters: an
    // empty lane or stage is skipped, not failed, and "not run" = listed minus
    // the tests with results.
    for (const lane of lanes) {
      const w = stage.n === 0 ? [] : workers
      lane.list = await run(['--list', ...lane.args, ...w, '--reporter=json'], { PLAYWRIGHT_JSON_OUTPUT_NAME: lane.listFile }, { quiet: true })
      const listJson = readJson(lane.listFile)
      lane.listed = listJson ? listedPerProject(listJson) : null
      lane.total = lane.listed ? Object.values(lane.listed).reduce((a, b) => a + b, 0) : 0
      lane.configWorkers = listJson?.config?.workers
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

    if (interrupted) {
      for (const lane of lanes) for (const p of lane.projects) rows.push(rowFor(p, { notRun: lane.listed?.[p] || 0, note: 'interrupted' }))
      console.log('(not run: interrupted)')
      continue
    }

    for (const lane of lanes.filter((l) => !l.listed)) {
      process.stderr.write(lane.list.stderr)
      problems.push(`stage ${lane.name} (${lane.label}): --list failed, exit ${lane.list.code}; not run`)
      for (const p of lane.projects) rows.push(rowFor(p, { note: `list failed, exit ${lane.list.code}` }))
    }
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

    // Workers: with more than one lane running, a lane with its own `workers`
    // keeps them and the others share what's left of the run's total (the
    // requested --workers, else the config's default), at least 1 each.
    if (active.length > 1) {
      const totalWorkers = active[0].configWorkers || 1
      const fixed = active.filter((l) => l.workers).reduce((a, l) => a + l.workers, 0)
      const free = active.filter((l) => !l.workers)
      const share = Math.max(1, Math.floor((totalWorkers - fixed) / Math.max(1, free.length)))
      for (const lane of active) {
        lane.useWorkers = lane.workers || share
        lane.extra = [`--workers=${lane.useWorkers}`]
        console.log(`--- E2E stage ${stage.n} lane ${lane.id}: ${lane.label} · workers ${lane.useWorkers} ---`)
      }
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
        problems.push(`stage ${lane.name} (${lane.label}): Playwright exited ${res.code}${res.signal ? ` (${res.signal})` : ''} with no JSON results`)
        for (const p of lane.projects) rows.push(rowFor(p, { notRun: listed[p] || 0, note: `crashed, exit ${res.code}` }))
        continue
      }
      const r = resultsPerProject(json)
      failed.push(...r.failed)
      flaky.push(...r.flaky)
      for (const e of r.errors) {
        const where = e.location ? ` (${path.relative(ROOT, e.location.file)}:${e.location.line})` : ''
        problems.push(`stage ${lane.name}: ${(e.message || '').split('\n')[0]}${where}`)
      }
      const laneRows = []
      for (const p of lane.projects) {
        const c = r.per[p] || { passed: 0, failed: 0, flaky: 0, skipped: 0, ran: 0, start: Infinity, end: 0 }
        const notRun = Math.max(0, (listed[p] || 0) - c.ran)
        laneRows.push(rowFor(p, {
          passed: c.passed, failed: c.failed, flaky: c.flaky, skipped: c.skipped, notRun,
          min: c.end > c.start ? mins(c.end - c.start) : (listed[p] ? '0.0' : ''),
          note: listed[p] ? '' : 'no tests',
        }))
      }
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
  const wallMs = Date.now() - started.getTime()
  const sum = (k) => rows.reduce((a, x) => a + (x[k] || 0), 0)
  const tot = { passed: sum('passed'), failed: sum('failed'), flaky: sum('flaky'), skipped: sum('skipped'), notRun: sum('notRun') }
  const total = tot.passed + tot.failed + tot.flaky + tot.skipped + tot.notRun
  const head = ['stage', 'project', 'passed', 'failed', 'flaky', 'skipped', 'not run', 'min', 'note']
  const body = rows.map((x) => [x.stage, x.project, x.passed, x.failed, x.flaky, x.skipped, x.notRun, x.min, x.note])
  body.push(['', 'TOTAL', tot.passed, tot.failed, tot.flaky, tot.skipped, tot.notRun, mins(wallMs), `${total} tests`])
  const table = [head, head.map(() => '---'), ...body].map((r) => `| ${r.join(' | ')} |`)

  const ok = tot.failed === 0 && tot.notRun === 0 && problems.length === 0 && !interrupted
  const lines = [
    '=== E2E SUMMARY ===',
    '',
    ...table,
    '',
    `Totals: ${total} tests: ${tot.passed} passed, ${tot.failed} failed, ${tot.flaky} flaky, ${tot.skipped} skipped, ${tot.notRun} not run`,
    `Wall clock: ${mins(wallMs)} min (stages: ${stageTimes.join(', ') || 'none'})`,
    `Started: ${t.year}-${t.month}-${t.day} ${t.hour}:${t.minute} ${TZ} · args: ${process.argv.slice(2).join(' ') || '(none)'} · target: ${process.env.E2E_TARGET || 'local'}`,
    ...(sel.line ? [`Selection: ${sel.line}`] : []),
    `Results: ${path.relative(ROOT, outDir)}/`,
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
  const text = lines.join('\n')
  console.log(`\n${text}`)
  writeFileSync(path.join(outDir, 'summary.md'), `${text}\n`)
  process.exit(ok ? 0 : 1)
}

main().catch((e) => {
  console.error(e)
  process.exit(2)
})
