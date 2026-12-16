/**
 * Synthetic test identities (D30) — the single source of truth for which users
 * an agent or spec may act as. Keys, emails and names match
 * rockcut_api/lib/rockcut_api/seeds/synthetic.ex.
 *
 * Policy (docs/process/test-credentials-policy.md):
 *   - Only these fictional @rockcut-test.com personas, only on allowlisted hosts
 *     (e2e-targets.json). Never a real person's account.
 *   - Log in with a minted token (tests/auth.setup.ts). The shared seed password
 *     is a secret with NO default here; only login-flow specs read it, from
 *     SEED_PASSWORD (rockcut-ui/.env.test.local locally, gitignored).
 */
import { test } from '@playwright/test'

/** The named personas (D30 on); D71's worker copies are generated from three of them below. */
export type BasePersonaKey =
  | 'owner'
  | 'breweryMgr'
  | 'barMgr'
  | 'brewer1'
  | 'brewer2'
  | 'bartender1'
  | 'bartender2'
  | 'office1'
  | 'floater'
  | 'newhire'
  | 'inactive'
  | 'hidden'
  | 'dualMgr'
  | 'splitRole'
  | 'noDept'
  | 'owner2'
  | 'sales1'
  | 'ownersAsst'
  | 'taproomDevice'
  | 'breweryDevice'

/**
 * D71: one copy per Playwright worker of the people whose settings the parallel
 * lanes change. Mirrors `worker_copies/0` in seeds/synthetic.ex (auth.setup.ts
 * checks the mint returned exactly this list).
 */
export const WORKER_COPY_OF = ['brewer1', 'brewer2', 'breweryMgr'] as const
export type CopiedPersonaKey = (typeof WORKER_COPY_OF)[number]
export const WORKER_COUNT = 4
export type WorkerCopyKey = `${CopiedPersonaKey}W${1 | 2 | 3 | 4}`

export type PersonaKey = BasePersonaKey | WorkerCopyKey

export interface Persona {
  email: string
  name: string
  /** Department key → role; empty for owners and noDept. */
  memberships: Record<string, 'manager' | 'employee'>
  isOwner?: boolean
  active?: boolean
  mustResetPassword?: boolean
  /** D33: a shared-device account (no password, no memberships; a `dev_` tablet token). */
  device?: { home: string }
  /** False for `hidden` and the D71 worker copies (off the roster and the Scheduler). */
  schedulable?: boolean
  /** D71: the persona a worker copy copies, and its worker (1–4). */
  copyOf?: { key: CopiedPersonaKey; worker: number }
}

const basePersonas: Record<BasePersonaKey, Persona> = {
  owner: { email: 'owner@rockcut-test.com', name: 'Olivia Owner', memberships: {}, isOwner: true },
  breweryMgr: { email: 'brewery.manager@rockcut-test.com', name: 'Morgan Mash', memberships: { brewery: 'manager' } },
  barMgr: { email: 'bar.manager@rockcut-test.com', name: 'Casey Tap', memberships: { bar: 'manager' } },
  brewer1: { email: 'brewer1@rockcut-test.com', name: 'Jake Brewer', memberships: { brewery: 'employee' } },
  brewer2: { email: 'brewer2@rockcut-test.com', name: 'Riley Wort', memberships: { brewery: 'employee' } },
  bartender1: { email: 'bartender1@rockcut-test.com', name: 'Sam Pour', memberships: { bar: 'employee' } },
  bartender2: { email: 'bartender2@rockcut-test.com', name: 'Alex Draft', memberships: { bar: 'employee' } },
  office1: { email: 'office1@rockcut-test.com', name: 'Pat Ledger', memberships: { office: 'employee' } },
  floater: { email: 'floater@rockcut-test.com', name: 'Jordan Float', memberships: { bar: 'employee', brewery: 'employee' } },
  newhire: { email: 'newhire@rockcut-test.com', name: 'Taylor New', memberships: { bar: 'employee' }, mustResetPassword: true },
  inactive: { email: 'inactive@rockcut-test.com', name: 'Drew Gone', memberships: {}, active: false },
  hidden: { email: 'hidden@rockcut-test.com', name: 'Quinn Hidden', memberships: { office: 'employee' }, schedulable: false },
  dualMgr: { email: 'dual.manager@rockcut-test.com', name: 'Dana Dual', memberships: { bar: 'manager', office: 'manager' } },
  splitRole: { email: 'split.role@rockcut-test.com', name: 'Rowan Split', memberships: { bar: 'manager', brewery: 'employee' } },
  noDept: { email: 'nodept@rockcut-test.com', name: 'Nico None', memberships: {} },
  owner2: { email: 'owner2@rockcut-test.com', name: 'Avery Owner', memberships: {}, isOwner: true },
  sales1: { email: 'sales1@rockcut-test.com', name: 'Robin Pitch', memberships: { sales: 'employee' } },
  // D59: an Office employee the owners added to Owners.
  ownersAsst: { email: 'owners.asst@rockcut-test.com', name: 'Ellis Assist', memberships: { office: 'employee', owners: 'employee' } },
  taproomDevice: { email: 'taproom.device@rockcut-test.com', name: 'Taproom tablets', memberships: {}, device: { home: 'bar' } },
  // D40: the brewhouse tablet (the Brewery's task board).
  breweryDevice: { email: 'brewery.device@rockcut-test.com', name: 'Brewhouse tablet', memberships: {}, device: { home: 'brewery' } },
}

/** D71: `brewer1W1` … `breweryMgrW4`: `<name> W<n>`, `<local>.w<n>@rockcut-test.com`, the original's memberships. */
const workerCopies = Object.fromEntries(
  WORKER_COPY_OF.flatMap((key) =>
    Array.from({ length: WORKER_COUNT }, (_, i) => {
      const n = i + 1
      const original = basePersonas[key]
      const [local, domain] = original.email.split('@')
      const copy: Persona = {
        email: `${local}.w${n}@${domain}`,
        name: `${original.name} W${n}`,
        memberships: { ...original.memberships },
        schedulable: false,
        copyOf: { key, worker: n },
      }
      return [`${key}W${n}`, copy]
    }),
  ),
) as Record<WorkerCopyKey, Persona>

export const personas: Record<PersonaKey, Persona> = { ...basePersonas, ...workerCopies }

export const personaKeys = Object.keys(personas) as PersonaKey[]

/** D71: the worker copies' keys. */
export const workerCopyKeys = Object.keys(workerCopies) as WorkerCopyKey[]

/**
 * D71: a worker copy's name (`Jake Brewer W1`) or email (`brewer1.w1@rockcut-test.com`).
 * The one test for "is this a copy": a bare " W" would also match "Riley Wort".
 */
export function isWorkerCopy(nameOrEmail: string | null | undefined): boolean {
  if (!nameOrEmail) return false
  return / W[1-4]$/.test(nameOrEmail) || /\.w[1-4]@rockcut-test\.com$/.test(nameOrEmail)
}

/**
 * D71: the projects whose specs act as their worker's copy, by the files they
 * run. playwright.config.ts uses these same patterns for the projects'
 * `testMatch`, and every spec file belongs to exactly one project, so a spec's
 * path says whether it copies.
 *
 * Why the file and not a project option or an env var: `test.use({ storageState:
 * authFile('brewer1') })` runs while the worker loads the spec file, before any
 * fixture or `test.info()` exists, and Playwright tells a worker its parallel
 * index (TEST_PARALLEL_INDEX) but not its project. An env var set per runner
 * child doesn't work either: `npx playwright test` runs every project in one
 * run, and the runner's `brewery-board` stage runs it beside `board-replace`.
 */
export const COPYING_PROJECTS = {
  production: /regression\/production\/.*\.spec\.ts/,
  'brewery-board': /task-board-.*\.spec\.ts/,
  // D66 Stop 0 (6711): not ingredients-solo/ (Brewery settings, Ready to use: one worker, originals).
  ingredients: /regression\/ingredients\/.*\.spec\.ts/,
} as const

/** The spec file that is running (in a test or hook) or loading (at the file's top level), if any. */
function currentSpecFile(): string | undefined {
  try {
    return test.info().file
  } catch {
    // Loading: no test.info(). The spec file is on the stack (helpers it calls through come first).
    for (const line of (new Error().stack ?? '').split('\n')) {
      const m = line.match(/(\/[^():]+\.spec\.ts):\d+/)
      if (m) return m[1]
    }
    return undefined
  }
}

/** Whether the current spec belongs to a project in COPYING_PROJECTS. Outside a spec: false. */
export function usesWorkerCopies(): boolean {
  const file = currentSpecFile()
  return !!file && Object.values(COPYING_PROJECTS).some((re) => re.test(file))
}

/**
 * D71: the persona a spec acts as. In a copying project, `brewer1`, `brewer2`
 * and `breweryMgr` become the worker's copy (TEST_PARALLEL_INDEX 0–3 → W1–W4);
 * everything else, and every other project, keeps the key. Specs pass the
 * original's key; they never name a W key.
 */
export function resolvePersona(key: PersonaKey): PersonaKey {
  if (!(WORKER_COPY_OF as readonly string[]).includes(key) || !usesWorkerCopies()) return key
  // Unset outside a worker (the runner's main process loads spec files to list them).
  const index = Number(process.env.TEST_PARALLEL_INDEX ?? 0)
  if (!Number.isInteger(index) || index < 0 || index >= WORKER_COUNT)
    throw new Error(
      `D71: worker parallel index ${process.env.TEST_PARALLEL_INDEX} has no copy of ${key} (copies W1–W${WORKER_COUNT}); ` +
        `run copying projects with at most ${WORKER_COUNT} workers or add copies in seeds/synthetic.ex and test-env.ts`,
    )
  return `${key}W${index + 1}` as WorkerCopyKey
}

/** D71: the name the UI shows for `key` in this spec (`Jake Brewer`, or `Jake Brewer W1` in a copying project). */
export const personaName = (key: PersonaKey) => personas[resolvePersona(key)].name

/**
 * D71: the initials the board and the Gantt show for `key` in this spec, by the
 * app's rule (`initials()` in src/lib/tasks.ts: first and last word): `JB`, or
 * `JW` for `Jake Brewer W1`.
 */
export const personaInitials = (key: PersonaKey) => initialsOf(personaName(key))

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/)
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase()
}

/**
 * D71 (Matt, choice A): the task boards' assignee picker is the department's
 * roster, which leaves out the copies (`schedulable: false`). A test that
 * picks brewer1 / brewer2 there picks the original; these give its name and
 * initials. In a copying project no other worker signs in as an original.
 */
export const originalName = (key: PersonaKey) => personas[key].name

/** D71: the original's initials (`JB`), as `originalName`. */
export const originalInitials = (key: PersonaKey) => initialsOf(originalName(key))

/** D71: the email of `key` in this spec, resolved as `personaName`. */
export const personaEmail = (key: PersonaKey) => personas[resolvePersona(key)].email

/** Active personas — the ones tokens are minted for. */
export const activePersonaKeys = personaKeys.filter((k) => personas[k].active !== false)

/** The seed password, for login-flow specs only. Undefined when not configured. */
export const seedPassword: string | undefined = process.env.SEED_PASSWORD || undefined

/**
 * Path of a persona's Playwright storageState (written by auth.setup.ts, gitignored).
 * D71: resolved through `resolvePersona`, so every `apiAs` and `storageState`
 * in a copying project gets its worker's copy.
 */
export const authFile = (key: PersonaKey) => `tests/.playwright-auth/${resolvePersona(key)}.json`

/** The storageState path of exactly `key`, unresolved (auth.setup.ts writes these). */
export const authFileOf = (key: PersonaKey) => `tests/.playwright-auth/${key}.json`
