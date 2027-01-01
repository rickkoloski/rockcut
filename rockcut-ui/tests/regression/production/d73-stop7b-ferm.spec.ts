import { test, expect, type Page } from '@playwright/test'
import { authFile } from '../../config/test-env'
import { apiAs } from './helpers'
import { AbvBatches, abvOf, fermUrl, nameOf, ok, pct, plus, putAbv } from './abv'
import { stepOf, templateId, today, type SBatch } from './schedule'
import { expectNoSidewaysScroll, makeHopLot, makeHopProduct } from '../ingredients/helpers'
import { expectBackWaits, expectHeldOpen, saveRoute } from './saving'

// D73 Stop 7b: the Fermentation screen's gaps from local QA.
//   * 5: a long ABV note is shortened, and readable in full (360 px);
//   * 6: opening Fermentation again reads the listed ABV as it is now;
//   * 8: a removal refused or failed says so in its dialog, and says Saving
//     (desktop and 360 px); a refused Undo says so at its line;
//   * 10: both ABV dialogs and Remove stay open while they save.
// Any hour. Worker-safe (D71): the test's own [TEST-TEMP] rows (abv.ts);
// clean-up by exact id.

const P = '/api/production'
const batches = new AbvBatches()

interface Line {
  key: string
  name: string
  check: { id: number; lock_version: number } | null
}
const linesOf = async (id: number) => ((await ok(await (await apiAs('brewer1')).get(`${P}/batches/${id}/fermentation`))).data as { lines: Line[] }).lines

test.beforeEach(() => test.slow())
test.afterEach(async () => {
  try {
    const api = await apiAs('brewer1')
    for (const id of batches.made.batches) {
      const res = await api.get(`${P}/batches/${id}/fermentation`)
      if (res.status() !== 200) continue
      for (const l of ((await res.json()) as { data: { lines?: Line[] } }).data.lines ?? []) if (l.check) await ok(await api.delete(`${P}/fermentation_checks/${l.check.id}`, { data: { lock_version: l.check.lock_version } }))
    }
  } finally {
    await batches.cleanup()
  }
})

/** Brewed today in one turn, with a 2 lb dry hop on day 7. */
async function withDryHop(label: string) {
  const hop = await makeHopProduct(`${label} hop`)
  await makeHopLot(hop, '30', 30, '12')
  const brand = await batches.recipes.brand(label)
  const r = await batches.recipes.recipe(brand.id, `${label} recipe`, [{ section: 'hop_dry', ingredient_id: hop.ingredient_id!, form: 'T90 Pellet', amount: 2, day: 7 }])
  const res = await ok(await (await apiAs('brewer1')).post(`${P}/batches`, { data: { brand_id: brand.id, template_id: await templateId('[SEED] Standard ale'), brew_on: today(), volume_bbl: 7, tank_ids: [], recipe_version_id: r.v10, turns: 1 } }), 201)
  const planned = (res.data as { batches: SBatch[] }).batches[0]
  batches.made.batches.push(planned.id)
  await batches.made.checkOff(stepOf(planned, 'Brew day'), `77${Math.floor(Math.random() * 1e6)}`)
  const line = (await linesOf(planned.id))[0]
  return { id: planned.id, line, url: `${P}/batches/${planned.id}/fermentation/lines/${encodeURIComponent(line.key)}` }
}
const checkByApi = async (id: number, l: Line) => ok(await (await apiAs('brewer2')).post(`${P}/batches/${id}/fermentation/checks`, { data: { lines: [{ key: l.key }], client_id: `d73-7b-${Date.now()}` } }))

const shot = (page: Page, name: string) => page.screenshot({ path: test.info().outputPath(`${name}.png`) })
const remove = (page: Page) => page.getByTestId('ferm-remove-confirm')
const removeButton = (page: Page) => remove(page).getByRole('button', { name: 'Remove', exact: true })

/** From the batch page, so Back stays in the app. */
async function openFromBatch(page: Page, id: number) {
  await page.goto(`/batches/${id}`)
  await page.getByTestId('batch-page-fermentation').click()
  await expect(page.getByTestId('ferm-header')).toBeVisible()
}
async function askRemove(page: Page, l: Line) {
  const stage = page.getByTestId('ferm-stage-day-7')
  if ((await stage.getAttribute('data-open')) !== 'true') await page.getByTestId('ferm-stage-day-7-toggle').click()
  await page.getByTestId(`ferm-line-${l.key}-menu`).click()
  await page.getByTestId(`ferm-line-remove-${l.key}`).click()
  await expect(remove(page)).toBeVisible()
}

/** Someone else checks the line under an open page; the removal says so in its dialog, and the line follows. */
async function refusedRemoval(page: Page, s: Awaited<ReturnType<typeof withDryHop>>) {
  await askRemove(page, s.line)
  await checkByApi(s.id, s.line)
  const answer = await saveRoute(page, `**${s.url}`)
  await removeButton(page).click()
  await expect(page.getByTestId('ferm-remove-saving')).toHaveText('Saving…')
  answer('pass')
  await expect(page.getByTestId('ferm-remove-error')).toHaveText(`${s.line.name} is checked. Un-check it first.`)
  await expect(page.getByTestId('ferm-remove-error')).toBeInViewport()
  await expect(page.getByTestId('ferm-banner')).toHaveCount(0)
  await shot(page, 'remove-refused')
  await remove(page).getByRole('button', { name: 'Cancel' }).click()
  await expect(remove(page)).toHaveCount(0)
  await expect(page.getByTestId('ferm-group-7-dry_hop-done').or(page.getByTestId(`ferm-line-${s.line.key}-done`)).first()).toBeVisible()
}

test.describe('desktop (1440 × 900, brewer1)', () => {
  test.use({ storageState: authFile('brewer1'), viewport: { width: 1440, height: 900 } })

  test('gap 6: back on Fermentation within seconds, the listed ABV someone else changed is there', async ({ page }) => {
    const b = await batches.brewed('D73 Seven stale', 0.5)
    const listed = page.getByTestId('ferm-abv-listed-value')
    await openFromBatch(page, b.id)
    await expect(listed).toHaveText(pct(plus(b.actual, -0.3)))
    await page.getByTestId('ferm-batch-link').click()
    await expect(page.getByTestId('batch-summary-listed-abv')).toBeVisible()
    await putAbv(b.id, 'listed_abv', { abv: '9.0', actual: b.actual, lock_version: (await abvOf(b.id)).lock_version }, await apiAs('breweryMgr'))
    await page.getByTestId('batch-page-fermentation').click()
    // Well before the screen's own 12 s refresh.
    await expect(listed).toHaveText('9.0%', { timeout: 5_000 })
    await page.getByTestId('ferm-batch-link').click()
    await expect(page.getByTestId('batch-summary-listed-abv')).toContainText('9.0 %')
  })

  test('gap 8: a removal refused because someone checked the line says so in its dialog', async ({ page }) => {
    const s = await withDryHop('D73 Seven refused')
    await openFromBatch(page, s.id)
    await refusedRemoval(page, s)
  })

  test('gaps 8 and 10: Remove stays open while it saves, when it fails, and when it is never answered; its Undo refused says so at the line', async ({ page }) => {
    const s = await withDryHop('D73 Seven remove')
    await openFromBatch(page, s.id)
    await askRemove(page, s.line)
    await expectHeldOpen(page, { dialog: remove(page), save: removeButton(page), cancel: remove(page).getByRole('button', { name: 'Cancel' }), prefix: 'ferm-remove', url: `**${s.url}` })
    const gone = page.getByTestId(`ferm-removed-${s.line.key}`)
    await expect(gone).toBeVisible()

    const answer = await saveRoute(page, '**/put_back')
    await page.getByTestId(`ferm-removed-${s.line.key}-undo`).click()
    await expect(gone.getByTestId('line-saving')).toBeVisible()
    await page.route('**/put_back', (route) => route.fulfill({ status: 422, json: { errors: { base: ["This batch is packaged, so its additions can't change."] } } }), { times: 1 })
    answer('cut')
    await expect(gone.getByTestId('line-not-saved')).toHaveText('Not saved')
    answer('pass')
    await gone.getByTestId('line-retry').click()
    await expect(gone.getByTestId('line-not-saved')).toContainText("This batch is packaged, so its additions can't change.")
    await expect(page.getByTestId('ferm-banner')).not.toContainText('packaged')
    await gone.getByTestId('line-retry').click()
    await expect(page.getByTestId(`ferm-line-${s.line.key}`)).toBeVisible()
  })

  for (const which of ['record', 'list'] as const)
    test(`gap 10: ${which === 'record' ? 'Record actual' : 'Change listed'} stays open while it saves, when the save fails, and when it is never answered`, async ({ page }) => {
      const b = await batches.brewed(`D73 Seven ${which}`, 0.5)
      const part = (p: string) => page.getByTestId(`ferm-abv-${which}-${p}`)
      await openFromBatch(page, b.id)
      await page.getByTestId(`ferm-abv-${which}`).click()
      await part('value').fill('5.1')
      await expectHeldOpen(page, { dialog: part('dialog'), save: part('save'), cancel: part('cancel'), prefix: `ferm-abv-${which}`, url: `**/fermentation/${which === 'record' ? 'recorded' : 'listed'}_abv`, typed: { field: part('value'), value: '5.1' } })
      await expect(page.getByTestId(`ferm-abv-${which === 'record' ? 'actual' : 'listed'}-value`)).toHaveText('5.1%')
    })
})

test.describe('phone (360 × 780, brewer2)', () => {
  test.use({ storageState: authFile('brewer2'), viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true })

  test('gap 5: two long notes are shortened; each can be read in full, and the buttons stay in reach', async ({ page }) => {
    const b = await batches.brewed('D73 Seven note', 0.5)
    const me = await nameOf(await apiAs('brewer1'))
    const long = (end: string) => `${'Blended with the spring batch to bring it down. '.repeat(39)}${end}`
    await putAbv(b.id, 'recorded_abv', { abv: '4.2', note: long('END-A'), lock_version: (await abvOf(b.id)).lock_version })
    await putAbv(b.id, 'listed_abv', { abv: '4.3', note: long('END-L'), actual: 4.2, lock_version: (await abvOf(b.id)).lock_version })
    await page.goto(fermUrl(b.id))
    await expect(page.getByTestId('ferm-header')).toBeVisible()
    const box = page.getByTestId('ferm-abv-box')
    if (!(await box.isVisible())) await page.getByTestId('ferm-stage-readings-toggle').tap()
    const inReach = async () => {
      expect((await box.boundingBox())!.height).toBeLessThan(700)
      for (const id of ['ferm-abv-record', 'ferm-abv-list']) await expect(page.getByTestId(id)).toBeVisible()
      await expectNoSidewaysScroll(page)
    }
    const recorded = page.getByTestId('ferm-abv-recorded-note')
    const listed = page.getByTestId('ferm-abv-listed-note')
    await inReach()
    await expect(recorded).toContainText(`…” ${me}`)
    await expect(listed).toContainText('…”')
    await box.scrollIntoViewIfNeeded()
    await shot(page, 'abv-note-short')
    for (const [note, id, end] of [[recorded, 'recorded', 'END-A'], [listed, 'listed', 'END-L']] as const) {
      await expect(note).not.toContainText(end)
      const more = page.getByTestId(`ferm-abv-${id}-note-more`)
      await expect(more).toHaveText('Show all')
      await more.tap()
      await expect(note).toContainText(end)
      // In full it scrolls in its own place, to its end.
      await note.evaluate((e) => (e.scrollTop = e.scrollHeight))
      await inReach()
      await shot(page, `abv-note-${id}`)
      await expect(more).toHaveText('Show less')
    }
    for (const id of ['recorded', 'listed']) await page.getByTestId(`ferm-abv-${id}-note-more`).tap()
    await expect(recorded).not.toContainText('END-A')
  })

  test('gap 8: a refused removal says so in its dialog, inside the screen', async ({ page }) => {
    const s = await withDryHop('D73 Seven small')
    await openFromBatch(page, s.id)
    await refusedRemoval(page, s)
    await expectNoSidewaysScroll(page)
  })

  test('gap 10: Back waits for both ABV dialogs and Remove', async ({ page }) => {
    const s = await withDryHop('D73 Seven hold')
    await openFromBatch(page, s.id)
    if (!(await page.getByTestId('ferm-abv-box').isVisible())) await page.getByTestId('ferm-stage-readings-toggle').tap()
    for (const which of ['record', 'list'] as const) {
      await page.getByTestId(`ferm-abv-${which}`).tap()
      await page.getByTestId(`ferm-abv-${which}-value`).fill('5.1')
      await expectBackWaits(page, { dialog: page.getByTestId(`ferm-abv-${which}-dialog`), save: page.getByTestId(`ferm-abv-${which}-save`), prefix: `ferm-abv-${which}`, url: `**/fermentation/${which === 'record' ? 'recorded' : 'listed'}_abv` })
    }
    await askRemove(page, s.line)
    await expectBackWaits(page, { dialog: remove(page), save: removeButton(page), prefix: 'ferm-remove', url: `**${s.url}` })
    await expect(page.getByTestId(`ferm-line-${s.line.key}`)).toBeVisible()
  })
})
