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

type Options = { headers?: Record<string, string> } | undefined
const METHODS = new Set(['get', 'post', 'put', 'patch', 'delete', 'head', 'fetch'])

/**
 * `ctx` with the running test's tag added to every call, read at call time: the
 * clients are cached per worker and serve many tests. A header the caller passes wins.
 */
export function tagRequests(ctx: APIRequestContext): APIRequestContext {
  return new Proxy(ctx, {
    get(target, prop, receiver) {
      const value = Reflect.get(target, prop, receiver)
      if (typeof value !== 'function') return value
      // Every method runs on the real context (it may keep private state).
      if (typeof prop !== 'string' || !METHODS.has(prop)) return value.bind(target)
      return (url: unknown, options?: Options) => {
        const tag = testTagHeaders()
        const headers = { ...tag, ...options?.headers }
        return (value as (u: unknown, o?: Options) => unknown).call(target, url, { ...options, headers })
      }
    },
  })
}
