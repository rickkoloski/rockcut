import { test, expect, type Page } from '@playwright/test'
import { authFile } from '../../config/test-env'
import { apiAs } from './helpers'
import { today, templateId } from './schedule'
import { NeedRecipes } from './need'
import { plato } from '../../../src/lib/gravity'
import { retireCoded, staffWithCode, type Coded } from './device'
import { cleanupIngredients, makeD65Ingredient, makeD65Lot, makeD65Product, makeHopLot, makeHopProduct, makeLot, makeProduct, movementsOf } from '../ingredients/helpers'
import { openTurnStages } from './turn'

// D66 Stop 3, spec §15 "Brewing a turn" (readings, gravity, IBU; §5.4–5.7,
// §8; decisions 18–21; L2, L8, L9), on the turn screen:
//   * pre-boil 13.2 °P at 8.3 bbl → the sugar offer → accept → the kettle
//     sugar line ("Added on brew day") → check it off → the expected OG goes up;
//   * end-of-boil 1.059 SG typed in a °P field → 14.5 °P beside it, stored as SG;
//   * turn 2: "Aim for: Recipe target / Bring the batch average back";
//   * the brewhouse device enters a reading with the held staff code (who and
//     the device shown);
//   * Add line on a recipe-less turn, checked off with a movement;
//   * 360 px: the readings in one column, no sideways scroll.
// Worker-safe (D71): products, lots, brands, recipes and batches are the
// test's own [TEST-TEMP] ones. Cleanup clears every reading, un-checks every
// check, undoes each start as a Brewery manager and deletes each batch, all
// by exact id.

const P = '/api/production'
const ALE = '[SEED] Standard ale'
const recipes = new NeedRecipes()
const batches: number[] = []

interface Check {
  id: number
  lock_version: number
}
interface Screen {
  turn: { status: string; lock_version: number; recipe_less: boolean }
  lines: { id: number | null; name: string; product_id: number | null; ingredient_id: number | null; added_on_brew_day: boolean; check: Check | null }[]
  salts: { check: Check | null }[]
  readings: Record<string, { value: string | null; unit: string; lock_version: number; by: { name: string } | null; device: string | null }>
  targets: { og: number; expected_og: number; expected_og_sg: number } | null
  sugar: { expected: number; target: number; options: { product_id: number; name: string; lb: number }[] } | null
  swap: { aims: string[]; aim_target: number | null } | null
}

/** brewer1's gravity fields open in °P (a test that switches to SG saves it on the account). */
async function platoFields() {
  const res = await (await apiAs('brewer1')).put('/api/me/board_settings/ingredients', { data: { gravity_unit: 'plato' } })
  expect(res.ok(), await res.text()).toBe(true)
}

test.beforeEach(async () => {
  test.slow()
  await platoFields()
})
test.afterEach(async () => {
  await platoFields()
  const api = await apiAs('brewer1')
  const mgr = await apiAs('breweryMgr')
  for (const id of batches.splice(0)) {
    for (const n of [2, 1]) {
      const res = await api.get(`${P}/batches/${id}/turns/${n}`)
      if (res.status() !== 200) continue
      const screen = (await res.json()).data as Screen
      for (const [key, r] of Object.entries(screen.readings ?? {})) {
        const del = await api.delete(`${P}/batches/${id}/turns/${n}/readings/${key}`, { data: { lock_version: r.lock_version } })
        expect(del.status(), await del.text()).toBe(200)
      }
      for (const l of [...screen.lines, ...screen.salts]) {
        if (!l.check) continue
        const del = await api.delete(`${P}/turn_checks/${l.check.id}`, { data: { lock_version: l.check.lock_version } })
        expect(del.status(), await del.text()).toBe(200)
      }
      if (screen.turn.status === 'not_started') continue
      const again = ((await (await api.get(`${P}/batches/${id}/turns/${n}`)).json()).data as Screen).turn
      const undo = await mgr.post(`${P}/batches/${id}/turns/${n}/undo_start`, { data: { lock_version: again.lock_version } })
      expect(undo.status(), await undo.text()).toBe(200)
    }
    const del = await api.delete(`${P}/batches/${id}`)
    expect(del.ok(), await del.text()).toBe(true)
  }
  await recipes.cleanup()
  await cleanupIngredients()
})

async function screenOf(batchId: number, n = 1): Promise<Screen> {
  const res = await (await apiAs('brewer1')).get(`${P}/batches/${batchId}/turns/${n}`)
  expect(res.status(), await res.text()).toBe(200)
  return (await res.json()).data as Screen
}

async function plan(brandId: number, versionId: number | null, turns = 2): Promise<number> {
  const res = await (await apiAs('brewer1')).post(`${P}/batches`, {
    data: { brand_id: brandId, template_id: await templateId(ALE), brew_on: today(), volume_bbl: 14, tank_ids: [], ...(versionId ? { recipe_version_id: versionId, turns } : {}) },
  })
  expect(res.status(), await res.text()).toBe(201)
  const id = ((await res.json()).data.batches[0] as { id: number }).id
  batches.push(id)
  return id
}

/**
 * A strong recipe (600 lb grain and a 2 lb boil hop a turn, so the target OG
 * is well above 13.2 °P), its own dextrose (91 % extract) with a lot, and a
 * batch on it today in 2 turns.
 */
async function setup(label: string) {
  const grain = await makeProduct(`${label} malt`)
  await makeLot(grain, 12, 30)
  const hop = await makeHopProduct(`${label} hop`)
  await makeHopLot(hop, '10', 30, '12')
  const dex = await makeD65Ingredient(`${label} Dextrose`, 'sugars')
  const dextrose = await makeD65Product(dex.id, 'Dry', null, { features: { extract_fgdb: '91' } })
  await makeD65Lot(dextrose, '200')
  const brand = await recipes.brand(label)
  const r = await recipes.recipe(brand.id, `${label} recipe`, [
    { section: 'grist', product_id: grain.id, amount: 600 },
    { section: 'hop_brew_day', ingredient_id: hop.ingredient_id!, form: 'T90 Pellet', amount: 2 },
  ])
  return { batchId: await plan(brand.id, r.v10), grain, hop, dextrose }
}

/** Start a turn. Turn 1 numbers the batch: the number is cleared so the API takes the next one. */
async function startTurn(page: Page, numbering = true) {
  await page.getByTestId('turn-start').click()
  if (numbering) {
    await expect(page.getByTestId('turn-start-number')).not.toHaveValue('')
    await page.getByTestId('turn-start-number').fill('')
  }
  await page.getByTestId('turn-start-save').click()
  await expect(page.getByTestId('turn-status')).toHaveText('Brewing')
}

/** Type into a reading's field and leave it (it saves on blur). */
async function enterReading(page: Page, key: string, value: string) {
  const field = page.getByTestId(`reading-${key}`)
  await field.fill(value)
  await field.press('Enter')
  await expect(page.getByTestId(`reading-${key}-saved`)).toBeVisible()
}

const lineTestId = (s: Screen, pick: (l: Screen['lines'][number]) => boolean) => {
  const l = s.lines.find(pick)
  expect(l, s.lines.map((x) => x.name).join(', ')).toBeTruthy()
  return `turn-line-${l!.id}`
}

test.describe('desktop (brewer1)', () => {
  test.use({ storageState: authFile('brewer1'), viewport: { width: 1440, height: 1100 } })

  test('pre-boil 13.2 °P at 8.3 bbl → sugar offer → accept → check → expected OG up; 1.059 SG shows 14.5 °P', async ({ page }) => {
    const s = await setup('D66 Sugar')
    await page.goto(`/batches/${s.batchId}/turns/1`)
    await openTurnStages(page)
    await startTurn(page)
    await expect(page.getByTestId('turn-targets-og')).toContainText('°P')
    await expect(page.getByTestId('turn-sugar-offer')).toHaveCount(0)

    await enterReading(page, 'preboil_volume', '8.3')
    // The gravity fields open in °P (the account's choice).
    await expect(page.getByTestId('reading-preboil_gravity-unit')).toHaveText('°P')
    await enterReading(page, 'preboil_gravity', '13.2')
    const before = await screenOf(s.batchId)
    expect(Number(before.readings.preboil_gravity.value)).toBeCloseTo(1.0535, 3)
    expect(before.sugar, 'the offer: the expected OG is over 0.5 °P under the target').toBeTruthy()

    const offer = page.getByTestId('turn-sugar-offer')
    await expect(offer).toBeVisible()
    const ours = before.sugar!.options.find((o) => o.product_id === s.dextrose.id)!
    expect(ours.lb * 2).toBe(Math.round(ours.lb * 2))
    await offer.getByTestId(`turn-sugar-add-${s.dextrose.id}`).click()
    await expect(page.getByTestId('turn-banner')).toContainText('added to the kettle lines')

    const added = await screenOf(s.batchId)
    const sugar = lineTestId(added, (l) => l.product_id === s.dextrose.id)
    await expect(page.getByTestId(`${sugar}-added`)).toHaveText('Added on brew day')
    await page.getByTestId(`${sugar}-check`).click()
    await expect(page.getByTestId(`${sugar}-checked`)).toBeVisible()
    await expect.poll(async () => (await movementsOf(s.dextrose.id)).filter((m) => m.kind === 'used').length).toBe(1)
    const checked = await screenOf(s.batchId)
    expect(checked.targets!.expected_og).toBeGreaterThan(before.targets!.expected_og)
    await expect(page.getByTestId('turn-targets-expected-og')).toContainText(`${checked.targets!.expected_og.toFixed(1)} °P`)

    // End of boil (Matt: the toggle decides): 1.059 typed in °P is refused with
    // "switch to SG" and nothing is saved; switched to SG it reads 14.5 °P beside it.
    const eob = page.getByTestId('reading-flame_out_gravity')
    await expect(page.getByTestId('reading-flame_out_gravity-unit')).toHaveText('°P')
    await eob.fill('1.059')
    await eob.press('Enter')
    await expect(page.getByTestId('reading-flame_out_gravity-row')).toContainText('For an SG like 1.059, switch to SG.')
    expect((await screenOf(s.batchId)).readings.flame_out_gravity).toBeUndefined()
    await page.getByTestId('reading-flame_out_gravity-unit').click()
    await expect(page.getByTestId('reading-flame_out_gravity-unit')).toHaveText('SG')
    await expect(eob).toHaveValue('1.059')
    await expect(page.getByTestId('reading-flame_out_gravity-other')).toHaveText('14.5 °P')
    await eob.press('Enter')
    await expect(page.getByTestId('reading-flame_out_gravity-saved')).toBeVisible()
    const eobSaved = (await screenOf(s.batchId)).readings.flame_out_gravity
    expect([Number(eobSaved.value), eobSaved.unit]).toEqual([1.059, 'sg'])
  })

  test('turn 2: Aim for the recipe target or bring the batch average back', async ({ page }) => {
    const s = await setup('D66 Aim')
    await page.goto(`/batches/${s.batchId}/turns/1`)
    await openTurnStages(page)
    await startTurn(page)
    const one = await screenOf(s.batchId)
    const hop = lineTestId(one, (l) => l.ingredient_id === s.hop.ingredient_id)
    // Turn 1 runs hot: 3 lb instead of 2.
    await page.getByTestId(`${hop}-amount`).fill('3')
    await page.getByTestId(`${hop}-check`).click()
    await expect(page.getByTestId(`${hop}-amount-text`)).toHaveText('3 lb')
    await expect(page.getByTestId('turn-aim')).toHaveCount(0)

    await page.goto(`/batches/${s.batchId}/turns/2`)
    await openTurnStages(page)
    await startTurn(page, false)
    await expect(page.getByTestId('turn-aim')).toBeVisible()
    const recipeAim = await page.getByTestId('turn-aim-target').textContent()
    await page.getByTestId('turn-aim-batch').click()
    // Bringing turn 1's high IBU back: turn 2 aims lower than the recipe.
    await expect(page.getByTestId('turn-aim-target')).not.toHaveText(recipeAim ?? '')
    const lower = Number(/([\d.]+) IBU/.exec((await page.getByTestId('turn-aim-target').textContent()) ?? '')?.[1])
    expect(lower).toBeLessThan(Number(/([\d.]+) IBU/.exec(recipeAim ?? '')?.[1]))
  })

  test('Add line on a recipe-less turn: added, checked off, drawn from stock', async ({ page }) => {
    const grain = await makeProduct('D66 NoRecipe malt')
    await makeLot(grain, 4, 30)
    const brand = await recipes.brand('D66 NoRecipe')
    const batchId = await plan(brand.id, null)
    await page.goto(`/batches/${batchId}/turns/1`)
    await openTurnStages(page)
    await startTurn(page)
    await expect(page.getByTestId('turn-targets')).toContainText('No recipe on this turn')

    await page.getByTestId('turn-add-line').click()
    const dialog = page.getByTestId('turn-add-line-dialog')
    await dialog.getByTestId('turn-add-line-product').fill('D66 NoRecipe malt')
    await page.getByRole('option', { name: /D66 NoRecipe malt/ }).click()
    // Local QA gap 7: the hint shows amounts the parser takes; a refusal is a sentence.
    await expect(dialog).toContainText('55, 55 x 1.5, or 8 oz')
    await dialog.getByTestId('turn-add-line-amount').fill('2 sacks, 12 lb')
    await dialog.getByTestId('turn-add-line-save').click()
    await expect(dialog.getByTestId('turn-add-line-error')).toHaveText('Use numbers with + − x / ( ), such as 55 x 1.5')
    await dialog.getByTestId('turn-add-line-amount').fill('55 x 2')
    await dialog.getByTestId('turn-add-line-save').click()
    await expect(dialog).toHaveCount(0)

    const s = await screenOf(batchId)
    expect(s.turn.recipe_less).toBe(true)
    const line = lineTestId(s, (l) => l.product_id === grain.id)
    await expect(page.getByTestId(`${line}-added`)).toBeVisible()
    await page.getByTestId(`${line}-check`).click()
    await expect(page.getByTestId(`${line}-amount-text`)).toHaveText('110 lb')
    await expect.poll(async () => (await movementsOf(grain.id)).filter((m) => m.kind === 'used').reduce((t, m) => t + Number(m.quantity), 0)).toBe(-110)
  })
})

test.describe('phone (360 px)', () => {
  test.use({ storageState: authFile('brewer1'), viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true })

  test('readings in one column, no sideways scroll; a reading saved', async ({ page }) => {
    const s = await setup('D66 PhoneReadings')
    await page.goto(`/batches/${s.batchId}/turns/1`)
    await openTurnStages(page)
    await startTurn(page)
    await expect(page.getByTestId('turn-section-knockout')).toBeVisible()
    await page.getByTestId('reading-og').scrollIntoViewIfNeeded()
    // Matt: °P takes up to two decimals. Local QA gap 4: 14.22 comes back
    // 14.22 after a reload (it was stored as SG to 4 places and shown 14.2).
    await enterReading(page, 'og', '14.22')
    const og = (await screenOf(s.batchId)).readings.og
    expect(og.unit).toBe('sg')
    expect(Math.round(plato(Number(og.value)) * 100) / 100).toBe(14.22)
    await page.reload()
    // D72 Stop 1: OG is a Post Boil reading, so Post Boil is Now and Mash (open only by default before Start) closes.
    await openTurnStages(page)
    await expect(page.getByTestId('reading-og')).toHaveValue('14.22')
    // D72 Stop 6a gap 12 (7098): typed in the field, °P keeps its decimals in the
    // logs: 14.22 stays 14.22, then 14.2 stays 14.2 ("14.22 → 14.2", not "14.2 → 14.2").
    await enterReading(page, 'og', '14.2')
    const ogTexts = async () =>
      ((await screenOf(s.batchId)) as unknown as { history: { kind: string; payload: { key?: string }; text: string }[] }).history
        .filter((e) => e.kind === 'reading' && e.payload.key === 'og')
        .map((e) => e.text)
    await expect.poll(ogTexts).toEqual(expect.arrayContaining([expect.stringContaining('14.22 °P (1.058)'), expect.stringMatching(/14\.22 °P \(1\.058\) → 14\.2 °P \(1\.058\)/)]))
    // D72 Stop 6b gap 12: switched to SG (the field shows 14.2 °P as 1.0577), 1.0612 is sent as typed and logged
    // in SG as typed, four places.
    await page.getByTestId('reading-og-unit').click()
    await expect(page.getByTestId('reading-og-unit')).toHaveText('SG')
    await expect(page.getByTestId('reading-og')).toHaveValue('1.0577')
    await enterReading(page, 'og', '1.0612')
    await expect.poll(ogTexts).toEqual(expect.arrayContaining([expect.stringMatching(/14\.2 °P \(1\.058\) → 1\.0612 \(15\.\d °P\)$/)]))
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    await page.getByTestId('reading-mash_in-now').tap()
    await expect(page.getByTestId('reading-mash_in-saved')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  })
})

test.describe('the brewhouse device, with a staff code', () => {
  test.use({ storageState: authFile('breweryDevice'), viewport: { width: 1280, height: 800 } })
  let ana: Coded | null = null
  test.beforeAll(async () => {
    ana = await staffWithCode('D66 Reading Ana')
  })
  test.afterAll(async () => retireCoded([ana]))

  test('a reading with the held code: entered as Ana, on the device', async ({ page }) => {
    const s = await setup('D66 DeviceReading')
    await page.goto(`/batches/${s.batchId}/turns/1`)
    await openTurnStages(page)
    await page.getByTestId('turn-start').click()
    await page.getByTestId('turn-start-number').fill('')
    await page.getByTestId('turn-start-save').click()
    await expect(page.getByTestId('turn-code-dialog')).toBeVisible()
    await page.getByTestId('turn-staff-code').fill(ana!.code)
    await page.getByTestId('turn-code-submit').click()
    await expect(page.getByTestId('turn-brewer')).toHaveText(`Brewing: ${ana!.person.name} on Brewhouse tablet`)

    // The device's own unit: °P until it switches.
    await expect(page.getByTestId('reading-og-unit')).toHaveText('°P')
    await enterReading(page, 'og', '14.7')
    await expect(page.getByTestId('turn-code-dialog')).toHaveCount(0)
    await expect(page.getByTestId('reading-og-by')).toContainText(ana!.person.name)
    await expect(page.getByTestId('reading-og-by')).toContainText('on ')
    const r = (await screenOf(s.batchId)).readings.og
    expect(r.by?.name).toBe(ana!.person.name)
    expect(r.device).toBeTruthy()
  })
})
