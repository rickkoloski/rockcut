import { test, expect, type Page } from '@playwright/test'
import { authFile } from '../../config/test-env'
import { apiAs } from './helpers'
import { today, templateId } from './schedule'
import { NeedRecipes } from './need'
import { retireCoded, staffWithCode, type Coded } from './device'
import { cleanupIngredients, makeD65Ingredient, makeHopLot, makeHopProduct, makeLot, makeProduct } from '../ingredients/helpers'
import { openTurnStages } from './turn'

// D72 Stop 7b, the DEV QA's gaps on screen (d72_dev_qa_report.md):
//   * gap 4: a turn not started (no saved Change) shows the recipe's salt lines;
//   * gap 5: the Brew Log's split gravity box shows "16.25 °P" and "1.0577 SG" whole;
//   * gap 6: a long hop name is shortened on the Brew Log, never its form ("T90"); one Letter page;
//   * gap 10: at 360 px the title keeps "#N · Turn 1 of 1"; the long brand name shortens;
//   * gap 8: on the brewhouse device a reload in the same tab keeps the held code;
//   * gap 11: after the 30-minute hold a new code makes that person the turn's holder on the server
//     (the "joined" line), so every screen names the same brewer.
// Worker-safe (D71): the test's own [TEST-TEMP] products, brands, recipes, batches and coded people;
// clean-up by exact id (checks un-checked, readings cleared, the start undone by a Brewery manager,
// then the batch deleted). Staff codes are never printed.

const P = '/api/production'
const ALE = '[SEED] Standard ale'
const DEVICE = 'Brewhouse tablet'
const recipes = new NeedRecipes()
const batches: number[] = []
// Stop 8 (the D72 salt leak): each test's published 1.1, the one with the salt. Deleted once its
// batch is gone, so the salt is on no recipe and `cleanupIngredients` can delete it.
const published: number[] = []

interface Check {
  id: number
  lock_version: number
}
interface Screen {
  turn: { status: string; lock_version: number; holder: { id: number; name: string } | null }
  batch: { number: string }
  lines: { id: number; name: string; section: string; planned: string | null; check: Check | null }[]
  salts: { salt_id: number; salt_part: string; check: Check | null }[]
  readings: Record<string, { lock_version: number } | null> | { key: string; lock_version: number }[]
  history: { kind: string; by: { name: string } | null }[]
}

const ok = async (res: Awaited<ReturnType<Awaited<ReturnType<typeof apiAs>>['get']>>, status = 200) => {
  expect(res.status(), await res.text()).toBe(status)
  return (await res.json()) as { data: unknown }
}

test.beforeEach(() => test.slow())
test.afterEach(async () => {
  const api = await apiAs('brewer1')
  const mgr = await apiAs('breweryMgr')
  for (const id of batches.splice(0)) {
    const res = await api.get(`${P}/batches/${id}/turns/1`)
    if (res.status() === 200) {
      const screen = (await res.json()).data as Screen
      for (const c of [...screen.lines.map((l) => l.check), ...screen.salts.map((s) => s.check)].filter((c): c is Check => c != null)) {
        const del = await api.delete(`${P}/turn_checks/${c.id}`, { data: { lock_version: c.lock_version } })
        expect(del.status(), await del.text()).toBe(200)
      }
      const readings = Array.isArray(screen.readings)
        ? screen.readings.map((r) => [r.key, r] as const)
        : Object.entries(screen.readings ?? {}).filter((e): e is [string, { lock_version: number }] => e[1] != null)
      for (const [key, r] of readings) {
        const del = await api.delete(`${P}/batches/${id}/turns/1/readings/${key}`, { data: { lock_version: r.lock_version } })
        expect(del.status(), await del.text()).toBe(200)
      }
      if (screen.turn.status !== 'not_started') {
        const again = ((await (await api.get(`${P}/batches/${id}/turns/1`)).json()).data as Screen).turn
        const undo = await mgr.post(`${P}/batches/${id}/turns/1/undo_start`, { data: { lock_version: again.lock_version } })
        expect(undo.status(), await undo.text()).toBe(200)
      }
    }
    const del = await api.delete(`${P}/batches/${id}`)
    expect(del.ok(), await del.text()).toBe(true)
  }
  for (const vid of published.splice(0)) {
    const del = await api.delete(`/api/recipe_versions/${vid}/published`)
    expect(del.ok(), await del.text()).toBe(true)
  }
  await recipes.cleanup()
  await cleanupIngredients()
})

/**
 * A 1-turn batch on its own brand: 300 lb malt, a 1 lb boil hop of variety `hopLabel`, gypsum in the
 * mash (4 oz), lauter (1 oz) and kettle (1 oz) on a 1.1 draft.
 */
async function setup(label: string, opts: { hopLabel?: string; brand?: string } = {}) {
  const api = await apiAs('brewer1')
  const grain = await makeProduct(`${label} malt`)
  await makeLot(grain, 12, 30)
  const hop = await makeHopProduct(opts.hopLabel ?? `${label} hop`)
  const hopLot = await makeHopLot(hop, '10', 30, '12')
  const salt = await makeD65Ingredient(`${label} gypsum`, 'Water Salts')
  const brand = await recipes.brand(opts.brand ?? label)
  const r = await recipes.recipe(brand.id, `${label} recipe`, [
    { section: 'grist', product_id: grain.id, amount: 300 },
    { section: 'hop_brew_day', ingredient_id: hop.ingredient_id!, form: 'T90 Pellet', amount: 1 },
  ])
  const draft = (await ok(await api.post(`/api/recipe_versions/${r.v10}/drafts`, { data: {} }), 201)).data as { id: number }
  const vid = draft.id
  const v0 = (await (await api.get(`/api/recipe_versions/${vid}`)).json()).data as { lock_version: number }
  await ok(await api.put(`/api/recipe_versions/${vid}/salts`, { data: { salts: [{ ingredient_id: salt.id, mash_oz: '4', lauter_oz: '1', kettle_oz: '1' }], lock_version: v0.lock_version } }))
  const v = (await (await api.get(`/api/recipe_versions/${vid}`)).json()).data as { lock_version: number }
  const pub = (await ok(await api.post(`/api/recipe_versions/${vid}/publish`, { data: { kind: 'minor', lock_version: v.lock_version } }))).data as { id: number }
  published.push(pub.id)
  const made = await ok(
    await api.post(`${P}/batches`, { data: { brand_id: brand.id, template_id: await templateId(ALE), brew_on: today(), volume_bbl: 7, tank_ids: [], recipe_version_id: pub.id, turns: 1 } }),
    201,
  )
  const batchId = (made.data as { batches: { id: number }[] }).batches[0].id
  batches.push(batchId)
  return { batchId, brand, hopLot }
}

const screenOf = async (batchId: number) => (await ok(await (await apiAs('brewer1')).get(`${P}/batches/${batchId}/turns/1`))).data as Screen

test.describe('brewer1, desktop', () => {
  test.use({ storageState: authFile('brewer1'), viewport: { width: 1440, height: 1100 } })

  test('gap 4: a turn not started shows the recipe’s salt lines (mash, lauter, kettle)', async ({ page }) => {
    const s = await setup('D72 7b salts')
    const screen = await screenOf(s.batchId)
    expect(screen.turn.status).toBe('not_started')
    expect(screen.salts.map((x) => x.salt_part).sort()).toEqual(['kettle', 'lauter', 'mash'])

    await page.goto(`/batches/${s.batchId}/turns/1`)
    await openTurnStages(page)
    for (const x of screen.salts) await expect(page.getByTestId(`turn-salt-${x.salt_id}-${x.salt_part}-amount-text`)).toHaveText(x.salt_part === 'mash' ? '4 oz' : '1 oz')
  })

  test('gaps 5 and 6: the split gravity box shows "16.25 °P" and "1.0577 SG" whole; a long hop name shortens, "T90" stays; one page', async ({ page }) => {
    // About 40 characters before the form: past what the Hop cell holds at 7 px.
    const s = await setup('D72 7b log', { hopLabel: 'D72 7b Hallertau Mittelfrueh Special Reserve' })
    const api = await apiAs('brewer1')
    const base = `${P}/batches/${s.batchId}/turns/1`
    await ok(await api.post(`${base}/start`, { data: {} }))
    await ok(await api.post(`${base}/readings`, { data: { key: 'first_gravity', value: '16.25', unit: 'plato' } }))
    await ok(await api.post(`${base}/readings`, { data: { key: 'first_ph', value: '5.25' } }))
    await ok(await api.post(`${base}/readings`, { data: { key: 'last_gravity', value: '1.0577', unit: 'sg' } }))
    await ok(await api.post(`${base}/readings`, { data: { key: 'last_ph', value: '5.45' } }))

    await page.goto(`${'/batches/'}${s.batchId}/turns/1/brew-log`)
    const sheet = page.getByTestId('brew-log-sheet')
    await expect(sheet).toHaveAttribute('data-fits', 'true')

    const halves = async (label: string) => {
      const row = page.getByTestId(/^brew-log-step-\d+$/).filter({ has: page.getByText(label, { exact: true }) })
      return row.getByTestId(/^brew-log-step-\d+-value$/).evaluate((el) => Array.from(el.querySelectorAll('.halves > span')).map((e) => ({ text: e.textContent, over: e.scrollWidth - e.clientWidth })))
    }
    for (const media of ['screen', 'print'] as const) {
      await page.emulateMedia({ media })
      expect(await halves('First gravity / pH'), media).toEqual([
        { text: '16.25 °P', over: 0 },
        { text: '5.25', over: 0 },
      ])
      expect(await halves('Last gravity / pH'), media).toEqual([
        { text: '1.0577 SG', over: 0 },
        { text: '5.45', over: 0 },
      ])
    }
    await page.emulateMedia({ media: 'screen' })

    const cell = page.getByTestId('brew-log-hop-0-hop')
    await expect(cell).toHaveText(/Hallertau Mittelfrueh Special Reserve hop.* T90$/)
    const form = cell.getByTestId('brew-log-hop-form')
    await expect(form).toHaveText(' T90')
    const m = await cell.evaluate((el) => {
      const name = el.querySelector<HTMLElement>('[data-testid="brew-log-hop-name"]')!
      const f = el.querySelector<HTMLElement>('[data-testid="brew-log-hop-form"]')!
      const c = el.getBoundingClientRect()
      const fr = f.getBoundingClientRect()
      return {
        cellOver: el.scrollWidth - el.clientWidth,
        formInside: fr.left >= c.left && fr.right <= c.right + 0.5,
        nameShortened: name.scrollWidth > name.clientWidth,
        ellipsis: getComputedStyle(name).textOverflow,
        px: parseFloat(getComputedStyle(el).fontSize),
      }
    })
    expect(m).toEqual({ cellOver: 0, formInside: true, nameShortened: true, ellipsis: 'ellipsis', px: 7 })
  })
})

test.describe('brewer2, phone (360 px)', () => {
  test.use({ storageState: authFile('brewer2'), viewport: { width: 360, height: 780 } })

  test('gap 10: a long brand name shortens; "#N · Turn 1 of 1" always shows', async ({ page }) => {
    const s = await setup('D72 7b phone', { brand: 'D72 7b A Very Long Brand Name For The Phone Title' })
    const api = await apiAs('brewer1')
    await ok(await api.post(`${P}/batches/${s.batchId}/turns/1/start`, { data: {} }))
    const number = (await screenOf(s.batchId)).batch.number
    expect(number).toMatch(/^#\d+$/)

    await page.goto(`/batches/${s.batchId}/turns/1`)
    const title = page.getByTestId('turn-title')
    await expect(page.getByTestId('turn-title-number')).toHaveText(` ${number}`)
    await expect(page.getByTestId('turn-title-turn')).toHaveText(' · Turn 1 of 1')
    const m = await title.evaluate((el) => {
      const box = el.getBoundingClientRect()
      const inside = (id: string) => {
        const r = el.querySelector(`[data-testid="${id}"]`)!.getBoundingClientRect()
        return r.width > 0 && r.left >= box.left - 0.5 && r.right <= box.right + 0.5
      }
      const brand = el.querySelector<HTMLElement>('[data-testid="turn-title-brand"]')!
      return { number: inside('turn-title-number'), turn: inside('turn-title-turn'), brandShortened: brand.scrollWidth > brand.clientWidth, sideways: document.documentElement.scrollWidth > window.innerWidth }
    })
    expect(m).toEqual({ number: true, turn: true, brandShortened: true, sideways: false })
  })
})

test.describe('the brewhouse device', () => {
  test.use({ storageState: authFile('breweryDevice'), viewport: { width: 1280, height: 800 } })
  let ana: Coded | null = null
  let ben: Coded | null = null
  test.beforeAll(async () => {
    ana = await staffWithCode('D72 7b Ana')
    ben = await staffWithCode('D72 7b Ben')
  })
  test.afterAll(async () => retireCoded([ana, ben]))

  const enter = async (page: Page, code: string) => {
    await expect(page.getByTestId('turn-code-dialog')).toBeVisible()
    await page.getByTestId('turn-staff-code').fill(code)
    await page.getByTestId('turn-code-submit').click()
    await expect(page.getByTestId('turn-code-dialog')).toHaveCount(0)
  }
  const startTurn = async (page: Page) => {
    await page.getByTestId('turn-start').click()
    await expect(page.getByTestId('turn-start-number')).not.toHaveValue('')
    await page.getByTestId('turn-start-number').fill('')
    await page.getByTestId('turn-start-save').click()
  }
  const grainRow = async (batchId: number) => `turn-line-${(await screenOf(batchId)).lines.find((l) => l.section === 'grist')!.id}`
  const hopRow = async (batchId: number) => `turn-line-${(await screenOf(batchId)).lines.find((l) => l.section === 'hop_brew_day')!.id}`

  test('gap 8: a reload in the same tab keeps the held code (no question, recorded as the holder)', async ({ page }) => {
    const s = await setup('D72 7b reload')
    await page.goto(`/batches/${s.batchId}/turns/1`)
    await openTurnStages(page)
    await startTurn(page)
    await enter(page, ana!.code)
    await expect(page.getByTestId('turn-brewer')).toHaveText(`Brewing: ${ana!.person.name} on ${DEVICE}`)
    // Never in localStorage.
    expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.includes('turn-hold')))).toEqual([])

    await page.reload()
    await openTurnStages(page)
    await expect(page.getByTestId('turn-brewer')).toHaveText(`Brewing: ${ana!.person.name} on ${DEVICE}`)
    const g = await grainRow(s.batchId)
    await page.getByTestId(`${g}-check`).click()
    await expect(page.getByTestId(`${g}-checked`)).toContainText(`· ${ana!.person.name.split(' ')[0]}`)
    await expect(page.getByTestId('turn-code-dialog')).toHaveCount(0)
  })

  test('gap 11: after the 30-minute hold a new code makes that person the holder everywhere, with a "joined" line', async ({ page, browser }) => {
    await page.clock.install()
    const s = await setup('D72 7b holder')
    await page.goto(`/batches/${s.batchId}/turns/1`)
    await openTurnStages(page)
    await startTurn(page)
    await enter(page, ana!.code)
    expect((await screenOf(s.batchId)).turn.holder?.name).toBe(ana!.person.name)

    await page.clock.fastForward('31:00')
    const g = await grainRow(s.batchId)
    await page.getByTestId(`${g}-check`).click()
    await enter(page, ben!.code)
    await expect(page.getByTestId(`${g}-checked`)).toContainText(`· ${ben!.person.name.split(' ')[0]}`)
    await expect(page.getByTestId('turn-brewer')).toHaveText(`Brewing: ${ben!.person.name} on ${DEVICE}`)

    // The server agrees, and the Turn log says who joined.
    await expect.poll(async () => (await screenOf(s.batchId)).turn.holder?.name).toBe(ben!.person.name)
    const history = (await screenOf(s.batchId)).history
    expect(history.filter((e) => e.kind === 'joined' && e.by?.name === ben!.person.name).length).toBe(1)

    // Another screen (brewer2's phone) names the same brewer.
    const ctx = await browser.newContext({ storageState: authFile('brewer2'), viewport: { width: 360, height: 780 } })
    try {
      const other = await ctx.newPage()
      await other.goto(`/batches/${s.batchId}/turns/1`)
      await expect(other.getByTestId('turn-brewer')).toHaveText(`Brewing: ${ben!.person.name} on ${DEVICE}`)
    } finally {
      await ctx.close()
    }

    // The next write needs no code (Ben holds it now), and Ben on the same device doesn't join again.
    const h = await hopRow(s.batchId)
    await page.getByTestId(`${h}-check`).click()
    await expect(page.getByTestId(`${h}-checked`)).toContainText(`· ${ben!.person.name.split(' ')[0]}`)
    await expect(page.getByTestId('turn-code-dialog')).toHaveCount(0)
    expect((await screenOf(s.batchId)).history.filter((e) => e.kind === 'joined').length).toBe(1)
  })
})
