import { execFileSync } from 'node:child_process'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { test as setup, expect } from '@playwright/test'
import { activePersonaKeys, authFileOf, personas, workerCopyKeys } from './config/test-env'
import { activeProfile } from './config/targets'
import { tagRequests } from './config/e2eTag'
import { SPARE_CLAIMS_DIR, SPARES_FILE } from './regression/auth/spares'
import { resetToken } from './regression/boardSettings'

type Minted = Record<string, { email: string; token: string }> & { spares?: { email: string; tokens: string[] } }

/**
 * Mint a short-lived token for every active persona in ONE call and write a
 * Playwright storageState per persona — no UI login, no password (D30).
 *   local: `mix rockcut.synthetic.token --all` in ../rockcut_api
 *   dev:   `fly ssh console` → RockcutApi.Release.mint_tokens_json()
 *   E2E_TOKENS_JSON: pre-minted JSON, for agents without mix/fly access.
 */
function mintAll(source: 'mix' | 'fly'): Minted {
  if (process.env.E2E_TOKENS_JSON) return JSON.parse(process.env.E2E_TOKENS_JSON)

  const out =
    source === 'mix'
      ? execFileSync('mix', ['rockcut.synthetic.token', '--all'], { cwd: '../rockcut_api', encoding: 'utf8' })
      : execFileSync(
          'fly',
          ['ssh', 'console', '-a', 'rockcut-api-dev', '-C', "/app/bin/rockcut_api eval 'RockcutApi.Release.mint_tokens_json()'"],
          { encoding: 'utf8' },
        )

  const json = out.trim().split('\n').reverse().find((line) => line.startsWith('{'))
  if (!json) throw new Error(`No token JSON in output:\n${out}`)
  return JSON.parse(json)
}

setup('mint persona tokens', async ({ request: plain }) => {
  // D74 (Stop 6d): tagged, with one retry on a dropped connection, like the specs' clients.
  const request = tagRequests(plain)
  const profile = activeProfile()
  const minted = mintAll(profile.tokenSource)
  mkdirSync('tests/.playwright-auth', { recursive: true })

  // D34: spare sessions for specs that sign a session out (claimSpare()).
  if (minted.spares) {
    writeFileSync(SPARES_FILE, JSON.stringify(minted.spares))
    rmSync(SPARE_CLAIMS_DIR, { recursive: true, force: true })
    mkdirSync(SPARE_CLAIMS_DIR, { recursive: true })
  }

  // D71: the suite's persona list (worker copies included) matches the API's.
  const mintedKeys = Object.keys(minted).filter((k) => k !== 'spares').sort()
  expect(mintedKeys, 'minted personas differ from tests/config/test-env.ts').toEqual([...activePersonaKeys].sort())
  for (const key of workerCopyKeys) expect(minted[key]?.email, `worker copy ${key}`).toBe(personas[key].email)

  for (const key of activePersonaKeys) {
    const entry = minted[key]
    expect(entry, `no token minted for ${key}`).toBeTruthy()
    expect(entry.email).toBe(personas[key].email)

    // The token must be accepted by the target API before we rely on it.
    const me = await request.get(`${profile.apiUrl}/api/me`, { headers: { Authorization: `Bearer ${entry.token}` } })
    expect(me.status(), `token for ${key} rejected by ${profile.apiUrl}`).toBe(200)

    // D58: board settings are on the server and would carry over from the
    // last run. The mint clears them (mix and fly); pre-minted tokens
    // (E2E_TOKENS_JSON) may be older than a run, so put any left back to the
    // defaults through the API.
    if (Object.keys((await me.json()).board_settings ?? {}).length > 0) await resetToken(entry.token)

    writeFileSync(
      authFileOf(key),
      JSON.stringify({
        cookies: [],
        origins: [
          {
            origin: new URL(profile.uiUrl).origin,
            localStorage: [
              { name: 'rockcut_token', value: entry.token },
              { name: 'rockcut_email', value: entry.email },
            ],
          },
        ],
      }),
    )
  }
})
