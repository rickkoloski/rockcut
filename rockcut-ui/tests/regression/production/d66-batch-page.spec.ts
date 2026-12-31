import { test, expect, type Page } from '@playwright/test'
import { authFile } from '../../config/test-env'
import { apiAs, tempTag } from './helpers'
import { today, templateId } from './schedule'
import { NeedRecipes, type NeedSalt } from './need'
import { retireCoded, staffWithCode, type Coded } from './device'
import { adoptParty, adoptProduct, cleanupIngredients, expectNoSidewaysScroll, expectPhoneDialogClosed, makeD65Ingredient, makeHopLot, makeHopProduct, makeLot, makeProduct } from '../ingredients/helpers'

// D66 Stop 5, spec §15 "Batch page and Brew Log" (§9, §10; decision 25, 26;
// tasks 4986, 6712):
//   * the page in sections from one read: Summary, Recipe planned against
//     used (turn by turn on expand), Turns (brewer, OG, volume, IBU), Yeast
//     (the turn's pitch, Yeast source needed), Log, Need;
//   * Show Brew Log for turn 1: the lots, lb used, IBU per hop and the
//     total, readings in their boxes, the pitch; the print preview is one page;
//   * Add note with a Denver wall-clock time, stored as UTC (4986);
//   * 360 px: no sideways scroll, phone Back closes Add note;
//   * the brewhouse device: view only, Add note with a staff code;
//   * D73 7111: an unbrewed batch lists its recipe's salts, planned over the
//     turns, nothing used.
// Worker-safe (D71): products, lots, brands, recipes and batches are the
// test's own [TEST-TEMP] ones. Clean-up by exact id: readings cleared,
// checks un-checked, pitches removed and starts undone (a Brewery manager),
// then the batches deleted (their notes go with them).

const P = '/api/production'
const ALE = '[SEED] Standard ale'
const recipes = new NeedRecipes()
const batches: number[] = []

interface Check {
  id: number
  lock_version: number
}
interface Screen {
  turn: { status: string; lock_version: number }
  lines: { id: number | null; section: string; planned: string | null; check: Check | null; added_on_brew_day?: boolean }[]
  salts: { check: Check | null }[]
  readings: Record<string, { lock_version: number }>
  yeast: { pitches: { id: number; turn: number; lock_version: number }[] }
}

test.beforeEach(() => test.slow())
test.afterEach(async () => {
  const api = await apiAs('brewer1')
  const mgr = await apiAs('breweryMgr')
  for (const id of batches.splice(0)) {
    for (const n of [2, 1]) {
      const res = await api.get(`${P}/batches/${id}/turns/${n}`)
      if (res.status() !== 200) continue
      const screen = (await res.json()).data as Screen
      for (const p of screen.yeast.pitches.filter((x) => x.turn === n)) {
        const del = await mgr.delete(`${P}/turn_pitches/${p.id}`, { data: { lock_version: p.lock_version } })
        expect(del.status(), await del.text()).toBe(200)
      }
      for (const [key, r] of Object.entries(screen.readings ?? {})) {
        const del = await api.delete(`${P}/batches/${id}/turns/${n}/readings/${key}`, { data: { lock_version: r.lock_version } })
        expect(del.status(), await del.text()).toBe(200)
      }
      for (const l of [...screen.lines, ...screen.salts]) {
        if (!l.check) continue
        const del = await api.delete(`${P}/turn_checks/${l.check.id}`, { data: { lock_version: l.check.lock_version } })
        expect(del.status(), await del.text()).toBe(200)
      }
      for (const l of screen.lines.filter((x) => x.added_on_brew_day && x.id != null)) {
        const del = await api.delete(`${P}/batches/${id}/turns/${n}/lines/${l.id}`)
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

const ok = async (res: Awaited<ReturnType<Awaited<ReturnType<typeof apiAs>>['get']>>, status = 200) => {
  expect(res.status(), await res.text()).toBe(status)
  return (await res.json()) as { data: unknown }
}

/** A recipe (300 lb grain, a 2 lb boil hop, and `salts`), a batch on it today in 2 turns. */
async function setup(label: string, salts?: (id: number) => NeedSalt[]) {
  const api = await apiAs('brewer1')
  const grain = await makeProduct(`${label} malt`)
  const grainLot = await makeLot(grain, 12, 30)
  const hop = await makeHopProduct(`${label} hop`)
  const hopLot = await makeHopLot(hop, '10', 30, '12')
  const brand = await recipes.brand(label)
  const salt = salts && (await makeD65Ingredient(`${label} gypsum`, 'Water Salts'))
  const r = await recipes.recipe(
    brand.id,
    `${label} recipe`,
    [
      { section: 'grist', product_id: grain.id, amount: 300 },
      { section: 'hop_brew_day', ingredient_id: hop.ingredient_id!, form: 'T90 Pellet', amount: 2 },
    ],
    salt ? salts!(salt.id) : [],
  )
  const made = await ok(
    await api.post(`${P}/batches`, { data: { brand_id: brand.id, template_id: await templateId(ALE), brew_on: today(), volume_bbl: 14, tank_ids: [], recipe_version_id: r.v10, turns: 2 } }),
    201,
  )
  const batchId = ((made.data as { batches: { id: number }[] }).batches[0]).id
  batches.push(batchId)
  return { batchId, grainLot, hopLot, label }
}

/** Turn 1 brewed through knockout by API: every grain and hop line checked, readings in, a pitch with no source. */
async function brewTurnOne(s: Awaited<ReturnType<typeof setup>>) {
  const api = await apiAs('brewer1')
  // A [TEST-TEMP] Dry strain of its own lab, pitched with no source.
  const lab = await (await apiAs('owner')).post('/api/parties', { data: { name: tempTag(`${s.label} Labs`), roles: ['manufacturer', 'supplier'] } })
  expect(lab.status(), await lab.text()).toBe(201)
  const labId = ((await lab.json()).data as { id: number }).id
  adoptParty(labId)
  const yeastIng = await makeD65Ingredient(`${s.label} Ale yeast`, 'yeast')
  const strain = (await ok(await api.post('/api/ingredient_products', { data: { ingredient_id: yeastIng.id, manufacturer_party_id: labId, name: `TT-${s.label.slice(4, 9).toUpperCase()}`, form: 'Dry', unit: 'each' } }), 201)).data as { id: number }
  adoptProduct(strain.id)
  const base = `${P}/batches/${s.batchId}/turns/1`
  await ok(await api.post(`${base}/start`, { data: {} }))
  const screen = (await ok(await api.get(base))).data as Screen
  for (const l of screen.lines.filter((x) => ['grist', 'hop_brew_day'].includes(x.section))) await ok(await api.post(`${base}/checks`, { data: { line_id: l.id, amount: l.planned } }))
  for (const r of [
    { key: 'mash_in', at: '00:00' }, // D73: a future time is refused, so one that has come at any hour
    { key: 'flame_out_gravity', value: '1.055' },
    { key: 'post_boil_ph', value: '5.3' },
    { key: 'og', value: '1.059' },
    { key: 'knockout_volume', value: '7' },
  ])
    expect([200, 201]).toContain((await api.post(`${base}/readings`, { data: r })).status())
  expect([200, 201]).toContain((await api.post(`${base}/pitches`, { data: { source: 'none', product_id: strain.id, lb: '3' } })).status())
}

/** The Brew Log's step row labelled `label`. */
const stepRow = (page: Page, label: string) => page.getByTestId('brew-log-steps').locator('tr', { has: page.getByText(label, { exact: true }) })

test.describe('desktop (brewer1)', () => {
  test.use({ storageState: authFile('brewer1'), viewport: { width: 1440, height: 1100 } })

  test('the sections from one read, then Show Brew Log for turn 1, one printed page', async ({ page }) => {
    const s = await setup('D66 Page')
    await brewTurnOne(s)

    const reads: string[] = []
    page.on('request', (r) => {
      if (r.url().includes('/api/') && r.method() === 'GET') reads.push(new URL(r.url()).pathname)
    })
    await page.goto(`/batches/${s.batchId}`)
    await expect(page.getByTestId('batch-page-summary')).toBeVisible()
    // Decision 25: the page is one read (no per-section requests).
    expect(reads.filter((p) => p.startsWith(`/api/production/batches/${s.batchId}`) || p.startsWith('/api/yeast/batches') || p.startsWith('/api/batch'))).toEqual([`${P}/batches/${s.batchId}/page`])

    // Summary and flags.
    await expect(page.getByTestId('batch-summary-turns')).toContainText('0 of 2 brewed')
    await expect(page.getByTestId('batch-flag-yeast-source')).toBeVisible()

    // Recipe: the grain planned for 2 turns against turn 1's use; turn by turn on expand.
    const grain = page.getByTestId('batch-page-line').filter({ hasText: 'malt' })
    await expect(grain.getByTestId('batch-page-line-planned')).toHaveText('600 lb')
    await expect(grain.getByTestId('batch-page-line-used')).toHaveText('300 lb')
    await grain.getByTestId('batch-page-line-expand').click()
    await expect(page.getByTestId('batch-page-line-turn-1')).toContainText(`300 lb from ${s.grainLot.lot_number}`)
    await expect(page.getByTestId('batch-page-line-turn-2')).toContainText('not checked yet')

    // Turns: the brewer, the measured OG and volume, the IBU once the hop is checked.
    await expect(page.getByTestId('batch-page-turn-brewer-1')).not.toHaveText('—')
    await expect(page.getByTestId('batch-page-turn-og-1')).toHaveText('14.5 °P (1.059)')
    await expect(page.getByTestId('batch-page-turn-volume-1')).toHaveText('7 bbl')
    await expect(page.getByTestId('batch-page-turn-ibu-1')).toHaveText(/^\d+(\.\d)?$/)
    await expect(page.getByTestId('batch-page-turn-ibu-2')).toHaveText('—')

    // Yeast: turn 1's pitch, flagged. Log: the turn's events. Need opens.
    await expect(page.getByTestId('batch-yeast-turn-1')).toBeVisible()
    await expect(page.getByTestId('batch-log-text').filter({ hasText: 'Turn 1:' }).first()).toBeVisible()
    await page.getByTestId('batch-page-need-toggle').click()
    await expect(page.getByTestId('batch-page-need')).toBeVisible()

    // Show Brew Log: turn 1's sheet with what was recorded.
    await page.getByTestId('batch-page-turn-brew-log-1').click()
    await expect(page).toHaveURL(new RegExp(`/batches/${s.batchId}/turns/1/brew-log$`))
    await expect(page.getByTestId('brew-log-recorded-note')).toContainText('Filled in')
    await expect(page.getByTestId('brew-log-grist-0-lot')).toHaveText(String(s.grainLot.lot_number))
    // D72 Stop 6e §5: a ✓ at the left of each amount that went in.
    await expect(page.getByTestId('brew-log-grist-0-lb')).toHaveText('✓300.0')
    await expect(page.getByTestId('brew-log-grist-0-lb').getByTestId('brew-log-check')).toBeVisible()
    await expect(page.getByTestId('brew-log-hop-0-lot')).toHaveText(`${s.hopLot.lot_number} · 12.0%`)
    await expect(page.getByTestId('brew-log-hop-0-lb')).toHaveText('✓2.0')
    // D72 Stop 6e §4: Calc and Act; the Totals row's Act is the header's actual.
    await expect(page.getByTestId('brew-log-hop-0-calc')).toHaveText(/^\d+\.\d$/)
    await expect(page.getByTestId('brew-log-hop-0-ibu')).toHaveText(/^\d+\.\d$/)
    await expect(page.getByTestId('brew-log-hop-total')).toHaveText(/^\d+\.\d$/)
    await expect(page.getByTestId('brew-log-ibu')).toHaveText(new RegExp(`^${await page.getByTestId('brew-log-hop-total').textContent()} actual · `))
    await expect(stepRow(page, 'Mash-in')).toContainText('00:00')
    await expect(stepRow(page, 'End-of-boil gravity / pH')).toContainText('13.6 °P')
    await expect(stepRow(page, 'End-of-boil gravity / pH')).toContainText('5.30')
    await expect(stepRow(page, 'OG / Knockout pH')).toContainText('14.5 °P')
    await expect(stepRow(page, 'Knockout vol')).toContainText('7.00 bbl')
    await expect(stepRow(page, 'Pitched')).toContainText('3 lb')
    await expect(stepRow(page, 'Pitched')).toContainText('Yeast source needed')
    // A blank that wasn't recorded stays blank.
    await expect(stepRow(page, 'Lauter start').getByTestId(/brew-log-step-\d+-value/)).toHaveText('')

    // One Letter page, on screen and in the print preview.
    await expect(page.getByTestId('brew-log-sheet')).toHaveAttribute('data-fits', 'true')
    await page.emulateMedia({ media: 'print' })
    await expect(page.getByTestId('brew-log-sheet')).toBeVisible()
    await expect(page.getByTestId('brew-log-sheet-2')).toHaveCount(0)
    await page.emulateMedia({ media: 'screen' })
  })

  test('7111: an unbrewed batch lists its mash and kettle salts, planned over 2 turns, nothing used', async ({ page }) => {
    const s = await setup('D73 Salts', (id) => [{ ingredient_id: id, mash_oz: '2', lauter_oz: '0', kettle_oz: '1.35' }])
    await page.goto(`/batches/${s.batchId}`)
    const salts = page.getByTestId('batch-page-line').filter({ hasText: 'gypsum' })
    await expect(salts).toHaveCount(2)
    const mash = salts.filter({ hasText: '(Mash)' })
    const kettle = salts.filter({ hasText: '(Kettle)' })
    await expect(mash.getByTestId('batch-page-line-planned')).toHaveText('4 oz')
    await expect(kettle.getByTestId('batch-page-line-planned')).toHaveText('2.7 oz')
    for (const row of [mash, kettle]) await expect(row.getByTestId('batch-page-line-used')).toHaveText('—')
    await mash.getByTestId('batch-page-line-expand').click()
    await expect(page.getByTestId('batch-page-line-turn-2')).toContainText('not checked')
  })

  test('Add note in Denver time (4986): typed 14:30 on Jan 10, shown 14:30, stored 21:30Z', async ({ page }) => {
    const s = await setup('D66 Note')
    await page.goto(`/batches/${s.batchId}`)
    await page.getByTestId('batch-log-add').click()
    const dialog = page.getByTestId('batch-note-dialog')
    await dialog.getByTestId('batch-note-text').fill('[TEST-TEMP] Hot side clean')
    await dialog.getByTestId('batch-note-date').fill('2026-01-10')
    await dialog.getByTestId('batch-note-time').fill('14:30')
    await dialog.getByRole('button', { name: 'Add note' }).click()
    await expect(dialog).toHaveCount(0)
    const entry = page.getByTestId('batch-log-entry').filter({ hasText: 'Hot side clean' })
    await expect(entry.getByTestId('batch-log-meta')).toContainText('Jan 10 14:30')

    const log = ((await ok(await (await apiAs('brewer1')).get(`${P}/batches/${s.batchId}/page`))).data as { log: { text: string | null; at: string }[] }).log
    expect(log.find((e) => e.text?.includes('Hot side clean'))?.at).toBe('2026-01-10T21:30:00Z')
  })

  // Matt (LEAD 3): a turn with no recipe prints the same one-page sheet, its
  // added lines, readings and times filled in, the recipe's targets blank, and
  // no "no Brew Log" message.
  test('a recipe-less turn: Show Brew Log prints the same sheet with its record, targets blank', async ({ page }) => {
    const api = await apiAs('brewer1')
    const grain = await makeProduct('D66 NoRec malt')
    const brand = await recipes.brand('D66 NoRec')
    const made = await ok(await api.post(`${P}/batches`, { data: { brand_id: brand.id, template_id: await templateId(ALE), brew_on: today(), volume_bbl: 7, tank_ids: [] } }), 201)
    const batchId = ((made.data as { batches: { id: number }[] }).batches[0]).id
    batches.push(batchId)
    const base = `${P}/batches/${batchId}/turns/1`
    await ok(await api.post(`${base}/start`, { data: {} }))
    expect([200, 201]).toContain((await api.post(`${base}/lines`, { data: { section: 'grist', product_id: grain.id, amount_text: '250', use: 'mash' } })).status())
    for (const r of [
      { key: 'mash_in', at: '00:00' },
      { key: 'og', value: '1.052' },
    ])
      expect([200, 201]).toContain((await api.post(`${base}/readings`, { data: r })).status())

    await page.goto(`/batches/${batchId}`)
    await page.getByTestId('batch-page-turn-brew-log-1').click()
    await expect(page).toHaveURL(new RegExp(`/batches/${batchId}/turns/1/brew-log$`))
    await expect(page.getByTestId('brew-log-sheet')).toBeVisible()
    await expect(page.getByTestId('brew-log-no-recipe')).toHaveCount(0)
    await expect(page.getByTestId('brew-log-title')).toHaveText('No recipe · Turn 1')
    await expect(page.getByTestId('brew-log-yield')).toHaveText('')
    await expect(page.getByTestId('brew-log-grist-0-lb')).toHaveText('250.0')
    await expect(stepRow(page, 'Mash-in')).toContainText('00:00')
    await expect(stepRow(page, 'OG / Knockout pH')).toContainText('12.9 °P')
    await expect(page.getByTestId('brew-log-sheet')).toHaveAttribute('data-fits', 'true')
  })
})

test.describe('360 px (brewer1)', () => {
  test.use({ storageState: authFile('brewer1'), viewport: { width: 360, height: 780 }, hasTouch: true })

  test('no sideways scroll; phone Back closes Add note and Make a draft', async ({ page }) => {
    const s = await setup('D66 Phone')
    await brewTurnOne(s)
    await page.goto(`/batches/${s.batchId}`)
    await expect(page.getByTestId('batch-page-summary')).toBeVisible()
    await expect(page.getByTestId('batch-page-turns')).toBeVisible()
    await expectNoSidewaysScroll(page)
    await page.getByTestId('batch-log-add').click()
    const dialog = page.getByTestId('batch-note-dialog')
    await expect(dialog).toBeVisible()
    await page.goBack()
    await expectPhoneDialogClosed(page, dialog)
    await expect(page).toHaveURL(new RegExp(`/batches/${s.batchId}$`))

    // Local QA gap 16: Back on "Make a draft recipe from this batch" closes it and stays.
    await page.getByTestId('batch-page-recipe-menu').click()
    await page.getByTestId('batch-make-draft').click()
    const draft = page.getByTestId('batch-make-draft-dialog')
    await expect(draft).toBeVisible()
    // D72 Stop 6a gap 11 (7095): the draft is unscaled, and the dialog says so.
    await expect(draft).toContainText('with the amounts that turn used (skipped lines left out), not scaled.')
    await expect(draft).not.toContainText('scaled to')
    await page.goBack()
    await expectPhoneDialogClosed(page, draft)
    await expect(page).toHaveURL(new RegExp(`/batches/${s.batchId}$`))
    await expect(page.getByTestId('batch-page-summary')).toBeVisible()
  })
})

test.describe('the brewhouse device, with a staff code', () => {
  test.use({ storageState: authFile('breweryDevice'), viewport: { width: 1280, height: 800 } })
  let ana: Coded | null = null
  test.beforeAll(async () => {
    ana = await staffWithCode('D66 Note Ana')
  })
  test.afterAll(async () => retireCoded([ana]))

  test('view only; Add note asks for the code and records Ana on the device', async ({ page }) => {
    const s = await setup('D66 DeviceNote')
    await page.goto(`/batches/${s.batchId}`)
    await expect(page.getByTestId('batch-page-summary')).toBeVisible()
    await expect(page.getByTestId('batch-page-edit')).toHaveCount(0)
    await expect(page.getByTestId('batch-page-delete')).toHaveCount(0)
    await expect(page.getByTestId('batch-make-draft')).toHaveCount(0)

    await page.getByTestId('batch-log-add').click()
    const dialog = page.getByTestId('batch-note-dialog')
    await dialog.getByTestId('batch-note-text').fill(`${tempTag('note')} Yeast looks good`)
    await dialog.getByRole('button', { name: 'Add note' }).click()
    // No code: asked for it, nothing saved.
    await expect(dialog).toContainText('Enter your 4-digit staff code')
    await dialog.getByTestId('batch-note-code').fill(ana!.code)
    await dialog.getByRole('button', { name: 'Add note' }).click()
    await expect(dialog).toHaveCount(0)
    const meta = page.getByTestId('batch-log-entry').filter({ hasText: 'Yeast looks good' }).getByTestId('batch-log-meta')
    await expect(meta).toContainText(ana!.person.name)
    await expect(meta).toContainText('on ')
  })
})
