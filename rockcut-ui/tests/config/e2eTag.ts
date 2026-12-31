import { appendFileSync } from 'node:fs'
import { relative, sep } from 'node:path'
import { test, type APIRequestContext } from '@playwright/test'
import { activeProfile } from './targets'

/**
 * D74 (spec §3.1): every API call a spec makes names the test that made it, in
 * `x-e2e-test: <spec path under tests/>:<line>`, so the API's request timing log
 * (`RockcutApiWeb.RequestTiming`, DEV and local only) can tie a slow request to
 * its test. Sent only to the `local` and `dev` profiles, never anywhere else.
 */
export const E2E_TAG_HEADER = 'x-e2e-test'

const TAGGED_PROFILES = new Set(['local', 'dev'])

/** The running test as `regression/production/d69.spec.ts:123`, or undefined outside a test (or off). */
export function currentTestTag(): string | undefined {
  if (!TAGGED_PROFILES.has(activeProfile().name)) return undefined
  try {
    const info = test.info()
    const file = relative(info.project.testDir, info.file).split(sep).join('/')
    return `${file}:${info.line}`
  } catch {
    return undefined
  }
}

/** `{ 'x-e2e-test': tag }` for the running test, or `{}`. */
export function testTagHeaders(): Record<string, string> {
  const tag = currentTestTag()
  return tag ? { [E2E_TAG_HEADER]: tag } : {}
}

/**
 * For the browser: `{ 'x-e2e-test': 'e2e-worker/<parallel index>:<worker index>' }` in a
 * Playwright worker (playwright.config.ts `use.extraHTTPHeaders`, read when the worker loads
 * the config), else `{}`. A per-test value would need a fixture in every spec; a worker runs
 * one test at a time, so the report (scripts/request-timing-report.mjs) finds the test from
 * the worker and the time. Local and DEV only.
 */
export function workerTagHeaders(): Record<string, string> {
  const worker = process.env.TEST_WORKER_INDEX
  if (worker === undefined || !TAGGED_PROFILES.has(activeProfile().name)) return {}
  return { [E2E_TAG_HEADER]: `e2e-worker/${process.env.TEST_PARALLEL_INDEX ?? 0}:${worker}` }
}

type Options = { headers?: Record<string, string>; method?: string } | undefined
const METHODS = new Set(['get', 'post', 'put', 'patch', 'delete', 'head', 'fetch'])

/**
 * D74 (Stop 6d): a connection dropped between the Mac and the server, before any answer
 * (DEV gate 2: `read ETIMEDOUT` in bursts, on the long-lived per-worker clients; none of
 * those calls reached the app). An HTTP answer of any status is never one.
 */
const DROPPED = /ETIMEDOUT|ECONNRESET|socket hang up/

/** The error's connection code (`ETIMEDOUT`, …), or null when it isn't a dropped connection. */
export function droppedConnection(err: unknown): string | null {
  const m = err instanceof Error ? DROPPED.exec(err.message) : null
  return m ? m[0] : null
}

/**
 * The path a retry log line names: no query string, and no credential in the path
 * (the calendar feed's `/api/calendar/<token>`).
 */
export function retryPath(url: unknown): string {
  const raw = typeof url === 'string' ? url : String((url as { url?: () => string })?.url?.() ?? url)
  let path: string
  try {
    path = new URL(raw, 'http://e2e.invalid').pathname
  } catch {
    path = raw.split('?')[0]
  }
  return path.replace(/\/calendar\/[^/]+/, '/calendar/[token]')
}

/** `[api-retry] POST /api/x after ETIMEDOUT · regression/…spec.ts:12` (no headers, no tokens). */
export function retryLine(method: string, url: unknown, code: string, tag: string | undefined): string {
  return `[api-retry] ${method} ${retryPath(url)} after ${code} · ${tag ?? 'outside a test'}`
}

/**
 * `ctx` with the running test's tag added to every call, read at call time: the
 * clients are cached per worker and serve many tests. A header the caller passes wins.
 * D74 (Stop 6d, Matt): a call whose connection drops (`DROPPED`) is made once more with
 * the same URL and options, and logged as one `[api-retry]` line on stdout (the runner
 * counts them); a second failure throws the second error unchanged.
 */
export function tagRequests(ctx: APIRequestContext): APIRequestContext {
  return new Proxy(ctx, {
    get(target, prop, receiver) {
      const value = Reflect.get(target, prop, receiver)
      if (typeof value !== 'function') return value
      // Every method runs on the real context (it may keep private state).
      if (typeof prop !== 'string' || !METHODS.has(prop)) return value.bind(target)
      return async (url: unknown, options?: Options) => {
        const tag = currentTestTag()
        const headers = { ...testTagHeaders(), ...options?.headers }
        const call = () => (value as (u: unknown, o?: Options) => Promise<unknown>).call(target, url, { ...options, headers })
        try {
          return await call()
        } catch (err) {
          const code = droppedConnection(err)
          if (!code) throw err
          const method = prop === 'fetch' ? (options?.method ?? (url as { method?: () => string })?.method?.() ?? 'GET').toUpperCase() : prop.toUpperCase()
          const line = retryLine(method, url, code, tag)
          console.log(line)
          // The runner (scripts/e2e.mjs) counts these for its summary.
          if (process.env.E2E_API_RETRY_LOG) appendFileSync(process.env.E2E_API_RETRY_LOG, `${line}\n`)
          return await call()
        }
      }
    },
  })
}
