#!/usr/bin/env node
// D70 (spec §3.1): the E2E runner that keeps going. `pnpm e2e [playwright args]`
//
// Runs the Playwright projects in stages, one `npx playwright test` per stage.
// Every stage after 0 runs with `--no-deps`, so a failure in one stage never
// stops the next (today's `dependencies` chain skips everything after a failed
// project). The stage order keeps every guarantee the config's `dependencies`
// give: no project runs beside one it is kept apart from today.
//
// `npx playwright test` is unchanged: playwright.config.ts keeps its
// `dependencies`, and its comments point here.
//
// Output: each stage's line reporter streams straight through, under a
// `=== E2E stage <n>/<N>: <projects> ===` header. After the last stage comes
// `=== E2E SUMMARY ===` and the summary table, also written to
// test-results/e2e-<ts>/summary.md beside each stage's JSON results.
// Exit 1 if any test failed or didn't run, else 0.

import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// ---------------------------------------------------------------------------
// Stages. Order matters; projects in one stage run side by side.
// ---------------------------------------------------------------------------
const STAGES = [
  // Stage 0: mints the persona tokens once; every later stage reuses the auth
  // files (replaces every project's `dependencies: ['setup']`). Runs
  // unfiltered, as Playwright runs a dependency in full whatever the filter.
  { projects: ['setup'] },
  // Stage 1: projects that depend only on `setup` today and already run side
  // by side (each one-at-a-time project keeps its own `workers: 1`).
  { projects: ['chromium', 'production', 'idea-boards', 'owners', 'timeoff'] },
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

// Runner-owned flags. Reserved for Stop 2 (recorded test knowledge).
const STOP2_FLAGS = ['--changed', '--dry-run', '--full']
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
const TZ = 'America/Denver'

function die(msg) {
  console.error(`e2e: ${msg}`)
  process.exit(2)
}

// ---------------------------------------------------------------------------
// Arguments
// ---------------------------------------------------------------------------
function parseArgs(argv) {
  const pass = [] // everything, in order, for stages 1+
  const setupPass = [] // only the options stage 0 keeps
  let filtered = false // a file/folder filter or a grep
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--') continue
    const name = a.startsWith('-') ? a.split('=')[0] : null
    if (name && STOP2_FLAGS.includes(name)) die(`${name} comes in D70 Stop 2; not available yet.`)
    if (name && OWNED_FLAGS.includes(name)) die(`${name} is set by the runner per stage; run npx playwright test for that.`)
    if (!name) {
      pass.push(a)
      filtered = true
      continue
    }
    const takesValue = VALUE_OPTS.has(name) && !a.includes('=')
    const group = takesValue && i + 1 < argv.length ? [a, argv[++i]] : [a]
    pass.push(...group)
    if (['-g', '--grep', '--grep-invert'].includes(name)) filtered = true
    if (SETUP_OPTS.has(name)) setupPass.push(...group)
  }
  return { pass, setupPass, filtered }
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
      if (results.length === 0) continue
      p.ran++
      for (const r of results) {
        const st = Date.parse(r.startTime)
        if (!Number.isNaN(st)) {
          p.start = Math.min(p.start, st)
          p.end = Math.max(p.end, st + (r.duration || 0))
        }
      }
      const where = `${path.relative(ROOT, path.join(rootDir, spec.file))}:${spec.line}`
      const line = `${where}  ${titlePath.filter(Boolean).join(' › ')}  [${test.projectName}]`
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
let current = null
let interrupted = false
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    // The terminal sends Ctrl-C to the child too; just don't start more stages.
    interrupted = true
    if (current && sig === 'SIGTERM') current.kill(sig)
  })
}

function run(args, env, { quiet = false } = {}) {
  return new Promise((resolve) => {
    const child = spawn('npx', ['playwright', 'test', ...args], {
      cwd: ROOT,
      env: { ...process.env, ...env },
      stdio: quiet ? ['ignore', 'ignore', 'pipe'] : 'inherit',
    })
    current = child
    let stderr = ''
    child.stderr?.on('data', (d) => (stderr += d))
    child.on('close', (code, signal) => {
      current = null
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

async function main() {
  const { pass, setupPass, filtered } = parseArgs(process.argv.slice(2))
  const started = new Date()
  const t = stamp(started)
  const ts = `${t.year}${t.month}${t.day}-${t.hour}${t.minute}${t.second}`
  const outDir = path.join(ROOT, 'test-results', `e2e-${ts}`)
  mkdirSync(outDir, { recursive: true })

  if (Number(t.hour) >= 23 && !filtered) {
    console.log(`=== E2E WARNING: started ${t.hour}:${t.minute} ${TZ}; a full run may cross midnight and date-dependent tests may fail (5911) ===`)
  }

  const stages = STAGES.map((s, n) => ({ ...s, n })).filter((s) => !s.only || s.only())
  const N = stages[stages.length - 1].n
  const rows = [] // one per project
  const failed = []
  const flaky = []
  const problems = []
  const stageTimes = []

  for (const stage of stages) {
    const label = stage.projects.join(', ')
    const projArgs = stage.projects.map((p) => `--project=${p}`)
    const stageArgs = stage.n === 0 ? [...projArgs, ...setupPass] : [...projArgs, '--no-deps', ...pass]
    const rowFor = (p, extra) => ({ stage: stage.n, project: p, passed: 0, failed: 0, flaky: 0, skipped: 0, notRun: 0, min: '', note: '', ...extra })

    console.log(`=== E2E stage ${stage.n}/${N}: ${label} ===`)

    if (interrupted) {
      // Not listed: count what it would have run so the total stays honest.
      const listFile = path.join(outDir, `list-${stage.n}.json`)
      await run(['--list', ...stageArgs, '--reporter=json'], { PLAYWRIGHT_JSON_OUTPUT_NAME: listFile }, { quiet: true })
      const listed = listedPerProject(readJson(listFile) || {})
      for (const p of stage.projects) rows.push(rowFor(p, { notRun: listed[p] || 0, note: 'interrupted' }))
      console.log('(not run: interrupted)')
      continue
    }

    // List first, with the same filters: an empty stage is skipped, not failed.
    const listFile = path.join(outDir, `list-${stage.n}.json`)
    const list = await run(['--list', ...stageArgs, '--reporter=json'], { PLAYWRIGHT_JSON_OUTPUT_NAME: listFile }, { quiet: true })
    const listJson = readJson(listFile)
    if (!listJson) {
      process.stderr.write(list.stderr)
      problems.push(`stage ${stage.n} (${label}): --list failed, exit ${list.code}; stage not run`)
      for (const p of stage.projects) rows.push(rowFor(p, { note: `list failed, exit ${list.code}` }))
      continue
    }
    const listed = listedPerProject(listJson)
    const listedTotal = Object.values(listed).reduce((a, b) => a + b, 0)
    if (listedTotal === 0) {
      console.log('(skipped: no tests match)')
      for (const p of stage.projects) rows.push(rowFor(p, { note: 'stage skipped, no tests' }))
      stageTimes.push(`${stage.n} skipped`)
      continue
    }

    const jsonFile = path.join(outDir, `stage-${stage.n}.json`)
    const t0 = Date.now()
    const res = await run([...stageArgs, '--reporter=line,json'], { PLAYWRIGHT_JSON_OUTPUT_NAME: jsonFile })
    const stageMs = Date.now() - t0
    stageTimes.push(`${stage.n} ${mins(stageMs)}m`)
    const json = readJson(jsonFile)

    if (!json) {
      // A crash (config error, killed): everything listed is not run.
      problems.push(`stage ${stage.n} (${label}): Playwright exited ${res.code}${res.signal ? ` (${res.signal})` : ''} with no JSON results`)
      for (const p of stage.projects) rows.push(rowFor(p, { notRun: listed[p] || 0, note: `crashed, exit ${res.code}` }))
      continue
    }

    const r = resultsPerProject(json)
    failed.push(...r.failed)
    flaky.push(...r.flaky)
    for (const e of r.errors) {
      const where = e.location ? ` (${path.relative(ROOT, e.location.file)}:${e.location.line})` : ''
      problems.push(`stage ${stage.n}: ${(e.message || '').split('\n')[0]}${where}`)
    }
    for (const p of stage.projects) {
      const c = r.per[p] || { passed: 0, failed: 0, flaky: 0, skipped: 0, ran: 0, start: Infinity, end: 0 }
      const notRun = Math.max(0, (listed[p] || 0) - c.ran)
      rows.push(rowFor(p, {
        passed: c.passed, failed: c.failed, flaky: c.flaky, skipped: c.skipped, notRun,
        min: c.end > c.start ? mins(c.end - c.start) : (listed[p] ? '0.0' : ''),
        note: listed[p] ? '' : 'no tests',
      }))
    }
    const anyBad = rows.some((x) => x.stage === stage.n && (x.failed || x.notRun))
    if (res.code !== 0 && !anyBad && r.errors.length === 0) {
      problems.push(`stage ${stage.n} (${label}): Playwright exited ${res.code} with no failed test`)
    }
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
