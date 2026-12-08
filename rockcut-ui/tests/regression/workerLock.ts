import { test } from '@playwright/test'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

/**
 * D71: cross-worker locks for the few things every worker shares and a test can
 * only check whole (the tank order, the Brewery board's Daily card). Tests that
 * change or count one take turns; the rest of their project runs in parallel.
 * A lock is a directory in the OS temp dir holding its holder's pid; one left by
 * a worker that died is taken over. Waiting for a lock doesn't use up the test's
 * own time: the wait is added to its timeout.
 */
const dirOf = (name: string) => path.join(tmpdir(), `rockcut-e2e-${name}.lock`)

const alive = (pid: number) => {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

export async function acquireWorkerLock(name: string) {
  const dir = dirOf(name)
  const pidFile = path.join(dir, 'pid')
  const waitStart = Date.now()
  // D71 (probe 1): no timeout while waiting (a queue of other workers' tests can take
  // longer than a test's own time); the test's time starts again once it's held.
  const info = test.info()
  const timeout = info.timeout
  info.setTimeout(0)
  for (;;) {
    try {
      mkdirSync(dir)
      writeFileSync(pidFile, String(process.pid))
      break
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err
      let holder = 0
      try {
        holder = Number(readFileSync(pidFile, 'utf8'))
      } catch {
        // Just made; its pid is on the way.
      }
      // A worker runs one test at a time, so a lock its own process holds is one an earlier
      // test didn't release (Playwright skips the remaining afterEach hooks once a test's
      // time is up): taken over, as one whose holder died.
      if (holder && (holder === process.pid || !alive(holder))) rmSync(dir, { recursive: true, force: true })
      else await new Promise((r) => setTimeout(r, 200))
    }
  }
  info.setTimeout(timeout + (Date.now() - waitStart))
}

export const releaseWorkerLock = (name: string) => rmSync(dirOf(name), { recursive: true, force: true })

/** Run `fn` holding the lock `name`. */
export async function withWorkerLock<T>(name: string, fn: () => Promise<T>): Promise<T> {
  await acquireWorkerLock(name)
  try {
    return await fn()
  } finally {
    releaseWorkerLock(name)
  }
}

/**
 * Hold the lock `name` around each test of the file or describe they're called in:
 * `lockBeforeEach` before the scope's other beforeEach hooks, `unlockAfterEach`
 * after its other afterEach hooks (Playwright runs a scope's hooks in the order
 * they're declared), so a test's own restores finish before another worker goes.
 */
export const lockBeforeEach = (name: string) => test.beforeEach(() => acquireWorkerLock(name))
export const unlockAfterEach = (name: string) => test.afterEach(() => releaseWorkerLock(name))
/** The same around a whole (serial) describe: `lockBeforeAll` first among its beforeAll hooks, `unlockAfterAll` last among its afterAll hooks. */
export const lockBeforeAll = (name: string) => test.beforeAll(() => acquireWorkerLock(name))
export const unlockAfterAll = (name: string) => test.afterAll(() => releaseWorkerLock(name))

/** The Brewery board's Daily card (its items, their order and cap, each day's ticks): one per board. */
export const BREWERY_DAILY = 'brewery-daily'

/**
 * The brewhouse tablet (`breweryDevice`): one shared device, not copied per worker. Its staff-code
 * "Acting as" window and its wrong-code limit (StaffCodes.RateLimiter, per device) are its own,
 * so the tests that use it take turns (D71 probe 1).
 */
export const BREWERY_DEVICE = 'brewery-device'
