#!/usr/bin/env node
// D74 (spec §3.1, G2): where a test run's API time went, from the API's request
// timing log (RockcutApiWeb.RequestTiming) and the run's Playwright JSON results.
//
//   node scripts/request-timing-report.mjs <log> <results dir> [--all]
//
// <log> is request_timing.log (its rotated `.1` is read too, if there). On DEV,
// copy both off first: `fly ssh sftp get -a rockcut-api-dev /data/request_timing.log`.
// <results dir> is the run's e2e-results/<ts>/ (every Playwright JSON results
// file in it, and one folder down, is read). Writes <results dir>/request-timing.md:
//   - a header: the run window, total requests, and the share of request time in
//     the connection queue, in queries, and outside the database;
//   - per route: count, p50, p95 and max ms, max queue ms, errors;
//   - the slowest 20 requests with their test;
//   - per failed or flaky test: its requests from 10 s before to 2 s after each
//     failure, slowest first. A request's test comes from its x-e2e-test header:
//     the spec:line from an API client, or the browser's worker (the test that
//     worker was running then); requests with neither are listed apart.
// Only log lines inside the run's window are counted, unless --all.
// Node only, no dependencies.
import fs from 'node:fs'
import path from 'node:path'

const HELP = `Usage: node scripts/request-timing-report.mjs <log> <results dir> [--all]

  <log>          the API's request_timing.log (its .1 is read too)
  <results dir>  the run's e2e-results/<ts>/ folder (Playwright JSON results)
  --all          count every log line, not only those inside the run's window

Writes <results dir>/request-timing.md.`

const BEFORE_MS = 10_000
const AFTER_MS = 2_000
const MARGIN_MS = 5_000

function main(argv) {
  if (argv.includes('--help') || argv.includes('-h')) return console.log(HELP)
  const all = argv.includes('--all')
  const [logPath, resultsDir] = argv.filter((a) => !a.startsWith('--'))
  if (!logPath || !resultsDir) {
    console.error(HELP)
    process.exit(2)
  }
  if (!fs.existsSync(logPath)) fail(`No log at ${logPath}`)
  if (!fs.existsSync(resultsDir) || !fs.statSync(resultsDir).isDirectory()) fail(`No results folder at ${resultsDir}`)

  const run = readResults(resultsDir)
  let lines = readLog(logPath)
  const read = lines.length
  if (!all && run.start !== null) lines = lines.filter((l) => l.t >= run.start - MARGIN_MS && l.t <= run.end + MARGIN_MS)
  attribute(lines, run)

  const md = report(lines, run, { read, all, logPath, resultsDir })
  const out = path.join(resultsDir, 'request-timing.md')
  fs.writeFileSync(out, md)
  console.log(`Wrote ${out} (${lines.length} requests${all ? '' : ` of ${read} in the log`})`)
}

function fail(msg) {
  console.error(msg)
  process.exit(1)
}

// ---------------------------------------------------------------------------
// Input
// ---------------------------------------------------------------------------
function readLog(logPath) {
  const out = []
  let bad = 0
  for (const file of [`${logPath}.1`, logPath]) {
    if (!fs.existsSync(file)) continue
    for (const raw of fs.readFileSync(file, 'utf8').split('\n')) {
      if (!raw.trim()) continue
      try {
        const l = JSON.parse(raw)
        const t = Date.parse(l.at)
        if (Number.isNaN(t)) throw new Error('no time')
        out.push({ ...l, t, end: t + (l.ms || 0) })
      } catch {
        bad++
      }
    }
  }
  if (bad) console.warn(`Skipped ${bad} unreadable log line(s)`)
  return out.sort((a, b) => a.t - b.t)
}

/** Every test result in the folder's Playwright JSON files. */
function readResults(dir) {
  const files = []
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isFile() && e.name.endsWith('.json')) files.push(p)
    else if (e.isDirectory()) {
      for (const f of fs.readdirSync(p)) if (f.endsWith('.json')) files.push(path.join(p, f))
    }
  }
  const tests = []
  let start = null
  let end = null
  for (const file of files) {
    let json
    try {
      json = JSON.parse(fs.readFileSync(file, 'utf8'))
    } catch {
      continue
    }
    if (!json?.suites || !json?.stats) continue
    const s = Date.parse(json.stats.startTime)
    if (!Number.isNaN(s)) {
      start = start === null ? s : Math.min(start, s)
      end = Math.max(end ?? 0, s + (json.stats.duration || 0))
    }
    for (const suite of json.suites) walk(suite, [], (spec, test, titles) => tests.push(toTest(spec, test, titles)))
  }
  return { start, end, tests: tests.filter((t) => t.results.length) }
}

function walk(suite, titles, fn) {
  const here = suite.title ? [...titles, suite.title] : titles
  for (const spec of suite.specs || []) for (const test of spec.tests || []) fn(spec, test, [...here, spec.title])
  for (const child of suite.suites || []) walk(child, here, fn)
}

function toTest(spec, test, titles) {
  const results = (test.results || [])
    .filter((r) => r.status !== 'interrupted' || r.duration)
    .map((r) => {
      const s = Date.parse(r.startTime)
      return { status: r.status, retry: r.retry, worker: r.parallelIndex ?? r.workerIndex, workerIndex: r.workerIndex, start: s, end: s + (r.duration || 0) }
    })
    .filter((r) => !Number.isNaN(r.start))
  const name = titles.slice(1).filter(Boolean).join(' › ')
  return { tag: `${spec.file}:${spec.line}`, name, project: test.projectName, status: test.status, results }
}

/**
 * Each line's test: `owner` (a spec:line) and `via`. API contexts send their test's tag
 * (`api`); the browser sends `e2e-worker/<parallel>:<worker index>` (playwright.config.ts),
 * and a worker runs one test at a time, so the test is the one that worker was running
 * when the request started (`browser`).
 */
function attribute(lines, run) {
  const byWorker = new Map()
  for (const t of run.tests) {
    for (const r of t.results) {
      if (!byWorker.has(r.workerIndex)) byWorker.set(r.workerIndex, [])
      byWorker.get(r.workerIndex).push({ start: r.start, end: r.end, tag: t.tag })
    }
  }
  for (const l of lines) {
    l.owner = null
    l.via = null
    const w = /^e2e-worker\/\d+:(\d+)$/.exec(l.test || '')
    if (w) {
      const hit = (byWorker.get(Number(w[1])) || []).find((r) => l.t >= r.start && l.t <= r.end)
      if (hit) {
        l.owner = hit.tag
        l.via = 'browser'
      }
    } else if (l.test) {
      l.owner = l.test
      l.via = 'api'
    }
  }
}

// ---------------------------------------------------------------------------
// Numbers
// ---------------------------------------------------------------------------
const sum = (xs) => xs.reduce((a, b) => a + b, 0)
function pct(sorted, p) {
  if (!sorted.length) return 0
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))]
}
const n1 = (x) => (Math.round((x || 0) * 10) / 10).toFixed(1)
const share = (part, whole) => (whole > 0 ? `${Math.round((100 * part) / whole)} %` : '—')
const isError = (l) => l.error !== null && l.error !== undefined
const routeOf = (l) => `${l.method} ${l.route ?? '(no route)'}`
const when = (t) => new Date(t).toISOString().replace('T', ' ').replace(/\.\d+Z$/, 'Z')
const whenMs = (t) => new Date(t).toISOString().slice(11, 23)
const cell = (s) => String(s ?? '—').replaceAll('|', '\\|')

function report(lines, run, { read, all, logPath, resultsDir }) {
  const out = []
  const totalMs = sum(lines.map((l) => l.ms || 0))
  const queueMs = sum(lines.map((l) => l.queue_ms || 0))
  const dbMs = sum(lines.map((l) => l.db_ms || 0))
  const outside = Math.max(0, totalMs - queueMs - dbMs)
  const tagged = lines.filter((l) => l.owner).length
  const browser = lines.filter((l) => l.via === 'browser').length
  const errors = lines.filter(isError).length

  out.push('# Request timing', '')
  out.push(`Log \`${logPath}\` · results \`${resultsDir}\`.`, '')
  const windowText =
    run.start === null
      ? 'No Playwright results were found, so every log line is counted'
      : `The run went from ${when(run.start)} to ${when(run.end)} (${n1((run.end - run.start) / 60000)} min)`
  out.push(
    `${windowText}; ${lines.length} API requests${all || run.start === null ? '' : ` (of ${read} in the log)`}, ` +
      `${tagged} of them tied to their test (${tagged - browser} from the specs' API clients, ${browser} from the browser), ${errors} with an error. Of ${n1(totalMs / 1000)} s of request time, ` +
      `${share(queueMs, totalMs)} was waiting for the database connection (queue), ${share(dbMs, totalMs)} in queries, and ` +
      `${share(outside, totalMs)} outside the database (the app's own work, JSON, the machine).`,
    '',
  )

  // Per route.
  const byRoute = new Map()
  for (const l of lines) {
    const k = routeOf(l)
    if (!byRoute.has(k)) byRoute.set(k, [])
    byRoute.get(k).push(l)
  }
  const routes = [...byRoute.entries()]
    .map(([route, ls]) => {
      const ms = ls.map((l) => l.ms || 0).sort((a, b) => a - b)
      return {
        route,
        count: ls.length,
        p50: pct(ms, 50),
        p95: pct(ms, 95),
        max: ms[ms.length - 1],
        maxQueue: Math.max(...ls.map((l) => l.queue_ms || 0)),
        errors: ls.filter(isError).length,
        total: sum(ms),
      }
    })
    .sort((a, b) => b.total - a.total)
  out.push('## Per route', '', 'By total time, most first.', '')
  out.push('| Route | Count | p50 ms | p95 ms | Max ms | Max queue ms | Errors |', '|---|---:|---:|---:|---:|---:|---:|')
  for (const r of routes) out.push(`| \`${cell(r.route)}\` | ${r.count} | ${n1(r.p50)} | ${n1(r.p95)} | ${n1(r.max)} | ${n1(r.maxQueue)} | ${r.errors} |`)
  out.push('')

  // Slowest 20.
  out.push('## Slowest 20 requests', '')
  out.push(requestTable([...lines].sort((a, b) => b.ms - a.ms).slice(0, 20)), '')

  // Failed and flaky tests.
  const bad = run.tests.filter((t) => t.status === 'unexpected' || t.status === 'flaky')
  out.push('## Failed and flaky tests', '')
  if (!bad.length) out.push('None in this run.', '')
  for (const t of bad) {
    out.push(`### ${t.status === 'flaky' ? 'Flaky' : 'Failed'}: \`${t.tag}\` ${t.name} [${t.project}]`, '')
    for (const r of t.results.filter((r) => r.status !== 'passed' && r.status !== 'skipped')) {
      const from = r.end - BEFORE_MS
      const to = r.end + AFTER_MS
      const inWindow = lines.filter((l) => l.t <= to && l.end >= from)
      const own = inWindow.filter((l) => l.owner === t.tag).sort((a, b) => b.ms - a.ms)
      const untagged = inWindow.filter((l) => !l.owner).sort((a, b) => b.ms - a.ms)
      const others = run.tests.filter((o) => o !== t && o.results.some((x) => x.start <= to && x.end >= from)).length
      out.push(
        `Try ${r.retry + 1} (${r.status}, worker ${r.worker}) ended ${when(r.end)}; ` +
          `requests from 10 s before to 2 s after: ${own.length} from this test, ${untagged.length} from no known test ` +
          `(${others} other test(s) were running then).`,
        '',
      )
      if (own.length) out.push('From this test:', '', requestTable(own), '')
      if (untagged.length) out.push('From no known test, in the window:', '', requestTable(untagged.slice(0, 20)), '')
    }
  }
  return out.join('\n')
}

function requestTable(ls) {
  const rows = ['| At (UTC) | Route | Status | ms | db ms | queue ms | Queries | Slowest | Error | Test |', '|---|---|---:|---:|---:|---:|---:|---|---|---|']
  for (const l of ls) {
    rows.push(
      `| ${whenMs(l.t)} | \`${cell(routeOf(l))}\` | ${l.status ?? '—'} | ${n1(l.ms)} | ${n1(l.db_ms)} | ${n1(l.queue_ms)} | ${l.queries ?? 0} | ${cell(l.slowest)} | ${cell(l.error)} | ${l.owner ? `\`${cell(l.owner)}\`${l.via === 'browser' ? ' (browser)' : ''}` : '—'} |`,
    )
  }
  return rows.join('\n')
}

main(process.argv.slice(2))
