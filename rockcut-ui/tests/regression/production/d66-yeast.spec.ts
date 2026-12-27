import { test, expect, type Page } from '@playwright/test'
import { authFile } from '../../config/test-env'
import { apiAs, tempTag } from './helpers'
import { addDays, today, templateId } from './schedule'
import { NeedRecipes } from './need'
import { Yeast, type HistoryEntry } from './yeast'
import { retireCoded, staffWithCode, type Coded } from './device'
import { adoptParty, adoptProduct, cleanupIngredients, lotsOf, makeD65Ingredient, makeLot, makeProduct } from '../ingredients/helpers'
import { openTurnStages } from './turn'

// D66 Stop 4, spec §15 "Yeast" (§7; decisions 22–24; L3, L10, L19):
//   * pitch from a brink on the turn screen, the weight changed, saved; the
//     brink's on hand drops;
//   * No record → Yeast source needed on the batch page and the Gantt bar →
//     Link a source → Add yeast first ("A batch") → linked, the flag clears;
//   * Add yeast dated before a record ("replaced by"), and inside one with a
//     later count (refused with a sentence);
//   * a purchased lot's draw-down question: Yes draws, No doesn't;
//   * the brewhouse device pitches with the held staff code;
//   * 360 px: no sideways scroll; phone Back closes Add yeast.
// Worker-safe (D71): every strain, lot, brink, brand, recipe and batch is the
// test's own [TEST-TEMP] one, so the Pitch section lists only the test's
// brinks and lots. Clean-up by exact id: pitches removed as a Brewery
// manager, starts undone, then the brinks' entries, counts and Add yeast
// records (`Yeast.cleanup`, D64's Remove; LEAD 2), then the batches deleted
// (a batch Add yeast named as its source can go once that record is gone).
// Leaves nothing for `setup` but a lot with a draw-down movement (the API
// won't delete a lot with movements; its product goes inactive, as D65's).

const P = '/api/production'
const ALE = '[SEED] Standard ale'
const recipes = new NeedRecipes()
const yeast = new Yeast({ lean: true })
const batches: number[] = []

interface Pitch {
  id: number
  turn: number | null
  source: string
  source_needed: boolean
  lb: string | null
  lock_version: number
  by: { name: string } | null
  device: string | null
}
interface Screen {
  turn: { status: string; lock_version: number }
  yeast: { strain_id: number | null; pitches: Pitch[]; brinks: { id: number; lb: number | null }[] }
}

test.beforeEach(() => test.slow())
test.afterEach(async () => {
  const api = await apiAs('brewer1')
  const mgr = await apiAs('breweryMgr')
  for (const id of batches) {
    for (const n of [2, 1]) {
      const res = await api.get(`${P}/batches/${id}/turns/${n}`)
      if (res.status() !== 200) continue
      const screen = (await res.json()).data as Screen
      for (const p of screen.yeast.pitches.filter((x) => x.turn === n)) {
        const del = await mgr.delete(`${P}/turn_pitches/${p.id}`, { data: { lock_version: p.lock_version } })
        expect(del.status(), await del.text()).toBe(200)
      }
      if (screen.turn.status === 'not_started') continue
      const again = ((await (await api.get(`${P}/batches/${id}/turns/${n}`)).json()).data as Screen).turn
      const undo = await mgr.post(`${P}/batches/${id}/turns/${n}/undo_start`, { data: { lock_version: again.lock_version } })
      expect(undo.status(), await undo.text()).toBe(200)
    }
  }
  // The Add yeast records first: one "from a batch" holds that batch.
  await yeast.cleanup()
  for (const id of batches.splice(0)) {
    const del = await api.delete(`${P}/batches/${id}`)
    expect(del.ok(), await del.text()).toBe(true)
  }
  await recipes.cleanup()
  await cleanupIngredients()
})

/** A [TEST-TEMP] Dry strain (its own lab) and, with `bricks`, a lot of that many. */
async function strain(label: string, bricks = 0) {
  const owner = await apiAs('owner')
  const api = await apiAs('brewer1')
  const lab = await owner.post('/api/parties', { data: { name: tempTag(`${label} Labs`), roles: ['manufacturer', 'supplier'] } })
  expect(lab.status(), await lab.text()).toBe(201)
  const labId = ((await lab.json()).data as { id: number }).id
  adoptParty(labId)
  const ing = await makeD65Ingredient(`${label} Ale`, 'yeast')
  const made = await api.post('/api/ingredient_products', { data: { ingredient_id: ing.id, manufacturer_party_id: labId, name: `TT-${label.slice(0, 5).toUpperCase()}`, form: 'Dry', unit: 'each' } })
  expect(made.status(), await made.text()).toBe(201)
  const product = (await made.json()).data as { id: number; name: string; display_name: string }
  adoptProduct(product.id)
  let lot: { id: number; lot_number: string } | null = null
  if (bricks) {
    const res = await api.post('/api/ingredient_lots', {
      data: { product_id: product.id, supplier_party_id: labId, pack_name: 'brick', pack_size: '1', lot_number: tempTag('Y'), received_date: today(), initial_kind: 'opening', initial_quantity: String(bricks) },
    })
    expect(res.status(), await res.text()).toBe(201)
    lot = (await res.json()).data as { id: number; lot_number: string }
  }
  return { product, lot }
}

/** A recipe with the strain (and its own grain), a batch on it today in 2 turns. */
async function batchWith(label: string, productId: number) {
  const grain = await makeProduct(`${label} malt`)
  await makeLot(grain, 12, 30)
  const brand = await recipes.brand(label)
  const r = await recipes.recipe(brand.id, `${label} recipe`, [
    { section: 'grist', product_id: grain.id, amount: 300 },
    { section: 'yeast', product_id: productId },
  ])
  const res = await (await apiAs('brewer1')).post(`${P}/batches`, {
    data: { brand_id: brand.id, template_id: await templateId(ALE), brew_on: today(), volume_bbl: 14, tank_ids: [], recipe_version_id: r.v10, turns: 2 },
  })
  expect(res.status(), await res.text()).toBe(201)
  const id = ((await res.json()).data.batches[0] as { id: number }).id
  batches.push(id)
  return id
}

/** Yeast in a brink by hand through the API (a starter of `productId`), and a count on `countedOn`. */
async function fill(brinkId: number, productId: number, lb: string, on = today(), count?: { on: string; millions: string }) {
  const api = await apiAs('brewer1')
  const res = await api.post(`${P}/yeast/add`, { data: { brink_id: brinkId, occurred_on: on, lb, source_kind: 'starter', product_ids: [productId] } })
  expect(res.status(), await res.text()).toBe(200)
  if (count) {
    const c = await api.post('/api/yeast/counts', { data: { brink_id: brinkId, counted_on: count.on, viable_millions_per_ml: count.millions, viability_pct: '95' } })
    expect(c.status(), await c.text()).toBe(201)
  }
}

async function screenOf(batchId: number, n = 1): Promise<Screen> {
  const res = await (await apiAs('brewer1')).get(`${P}/batches/${batchId}/turns/${n}`)
  expect(res.status(), await res.text()).toBe(200)
  return (await res.json()).data as Screen
}

async function onHand(brinkId: number): Promise<number> {
  const list = (await (await (await apiAs('brewer1')).get('/api/yeast/brinks')).json()).data as { id: number; yeast: { on_hand_lb: string } | null }[]
  return Number(list.find((b) => b.id === brinkId)?.yeast?.on_hand_lb ?? 0)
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

const noSideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)

test.describe('desktop (brewer1)', () => {
  test.use({ storageState: authFile('brewer1'), viewport: { width: 1440, height: 1100 } })

  test('pitch from a brink: the weight from its count, changed, saved; on hand drops', async ({ page }) => {
    const { product } = await strain('D66 Pitch')
    const b = await yeast.brink('YB-pitch')
    await fill(b.id, product.id, '40', addDays(today(), -3), { on: addDays(today(), -1), millions: '1410' })
    const batchId = await batchWith('D66 Pitch', product.id)

    await page.goto(`/batches/${batchId}/turns/1`)
    await openTurnStages(page)
    await startTurn(page)
    const section = page.getByTestId('turn-section-pitch')
    // The recipe's strain is preselected; only this strain's brink is offered.
    await expect(section.getByTestId('turn-pitch-strain')).toContainText(product.name)
    await expect(section.getByTestId(`turn-pitch-brink-${b.id}`)).toContainText('1,410 M/mL')
    await expect(section.getByTestId(`turn-pitch-brink-${b.id}`)).toContainText('40 lb on hand')
    await section.getByTestId(`turn-pitch-brink-${b.id}`).click()
    // The weight starts at what the batch needs (0.5 lb steps) and stays editable.
    const amount = section.getByTestId('turn-pitch-amount')
    await expect(amount).not.toHaveValue('')
    expect(Number(await amount.inputValue()) * 2 % 1).toBe(0)
    await amount.fill('12.5')
    await section.getByTestId('turn-pitch-save').click()
    await expect(section.getByTestId('line-saved')).toBeVisible()
    const s = await screenOf(batchId)
    expect(s.yeast.pitches.map((p) => [p.source, Number(p.lb)])).toEqual([['brink', 12.5]])
    await expect(section.getByTestId(`turn-pitch-${s.yeast.pitches[0].id}`)).toContainText(`12.5 lb ${product.name} from ${b.name}`)
    await expect.poll(() => onHand(b.id)).toBe(27.5)

    // Turn 2 offers what is still needed.
    await page.goto(`/batches/${batchId}/turns/2`)
    await openTurnStages(page)
    await startTurn(page, false)
    await expect(page.getByTestId('turn-pitch-need')).toContainText('to go')
  })

  test('No record → flagged on the batch page and the bar → Link a source via Add yeast first clears it', async ({ page }) => {
    const { product } = await strain('D66 NoRecord')
    const b = await yeast.brink('YB-link')
    const batchId = await batchWith('D66 NoRecord', product.id)

    await page.goto(`/batches/${batchId}/turns/1`)
    await openTurnStages(page)
    await startTurn(page)
    const section = page.getByTestId('turn-section-pitch')
    await section.getByTestId('turn-pitch-none').click()
    await section.getByTestId('turn-pitch-amount').fill('10')
    await section.getByTestId('turn-pitch-save').click()
    await expect(section.getByTestId('line-saved')).toBeVisible()
    const pitch = (await screenOf(batchId)).yeast.pitches[0]
    expect(pitch.source_needed).toBe(true)
    await expect(section.getByTestId(`turn-pitch-needed-${pitch.id}`)).toHaveText('Yeast source needed')

    // The batch page (summary and the Yeast section, by turn), then the bar (L3: no notification).
    await page.goto(`/batches/${batchId}`)
    await expect(page.getByTestId('batch-flag-yeast-source')).toBeVisible()
    await expect(page.getByTestId(`batch-yeast-needed-${pitch.id}`)).toBeVisible()
    await page.goto('/brewery/production')
    await expect(page.locator(`[data-testid^="gantt-bar-${batchId}-"]`).first()).toHaveAttribute('data-yeast-source-needed', 'true')

    // Link a source → Add yeast first, from "A batch" (this one) → the new record is offered and linked.
    await page.goto(`/batches/${batchId}/turns/1`)
    await openTurnStages(page)
    await page.getByTestId(`turn-pitch-link-${pitch.id}`).click()
    const link = page.getByTestId('turn-pitch-link-dialog')
    await expect(link).toContainText('No brink or lot holds this strain')
    await link.getByTestId('turn-pitch-link-add-yeast').click()
    const add = page.getByTestId('add-yeast-dialog')
    await add.getByTestId('add-yeast-brink').click()
    await page.getByRole('option', { name: new RegExp(b.name.replace(/[[\]]/g, '\\$&')) }).click()
    await add.getByTestId('add-yeast-lb').fill('30')
    await add.getByTestId('add-yeast-source-batch').click()
    await add.getByTestId('add-yeast-batch').click()
    const label = ((await (await (await apiAs('brewer1')).get('/api/yeast/batches')).json()).data as { id: number; label: string }[]).find((x) => x.id === batchId)!.label
    await page.getByRole('option', { name: label, exact: true }).click()
    await expect(add.getByTestId('add-yeast-strains')).toContainText(product.name)
    await add.getByRole('button', { name: 'Add yeast' }).click()
    await expect(add).toHaveCount(0)
    await expect(link.getByTestId(`turn-pitch-link-brink-${b.id}`).locator('input')).toBeChecked()
    await link.getByRole('button', { name: 'Link' }).click()
    await expect(link).toHaveCount(0)

    await expect.poll(async () => (await screenOf(batchId)).yeast.pitches[0].source).toBe('brink')
    await expect(page.getByTestId(`turn-pitch-needed-${pitch.id}`)).toHaveCount(0)
    await expect.poll(() => onHand(b.id)).toBe(20)
    await page.goto(`/batches/${batchId}`)
    await expect(page.getByTestId('batch-flag-yeast-source')).toHaveCount(0)
  })

  test('Add yeast from a brink: dated before its record ("replaced by"); inside one with a later count, refused', async ({ page }) => {
    const { product } = await strain('D66 Backdate')
    const b = await yeast.brink('YB-back')
    await fill(b.id, product.id, '40', addDays(today(), -10), { on: addDays(today(), -2), millions: '1300' })

    const add = async (date: string) => {
      await page.goto('/ingredients/brinks')
      await page.getByTestId(`brink-actions-${b.id}`).click()
      await page.getByTestId('brink-action-add').click()
      const d = page.getByTestId('add-yeast-dialog')
      await d.getByTestId('add-yeast-date').fill(date)
      await d.getByTestId('add-yeast-lb').fill('8')
      await d.getByTestId('add-yeast-source-starter').click()
      await d.getByTestId('add-yeast-strains').click()
      await page.getByRole('option', { name: new RegExp(product.name) }).click()
      await page.keyboard.press('Escape')
      await d.getByRole('button', { name: 'Add yeast' }).click()
      return d
    }

    const before = await add(addDays(today(), -20))
    await expect(before).toHaveCount(0)
    const history = (await (await (await apiAs('brewer1')).get(`/api/yeast/brinks/${b.id}/history`)).json()).data as { status: string; replaced_by_id: number | null; entries: HistoryEntry[] }[]
    const old = history.find((r) => r.replaced_by_id != null)
    expect(old?.status).toBe('emptied')
    expect(await onHand(b.id)).toBe(40)

    const inside = await add(addDays(today(), -5))
    const [, m, d] = addDays(today(), -2).split('-')
    await expect(inside).toContainText(`has a count on ${Number(m)}/${Number(d)} after this date.`)
  })

  test('a purchased lot: "Draw down lot … by 2?" Yes draws it down, No doesn\'t', async ({ page }) => {
    const { product, lot } = await strain('D66 Draw', 6)
    const [one, two] = [await yeast.brink('YB-draw1'), await yeast.brink('YB-draw2')]

    const add = async (brinkId: number, answer: 'Yes' | 'No') => {
      await page.goto('/ingredients/brinks')
      await page.getByTestId('brinks-add-yeast').click()
      const d = page.getByTestId('add-yeast-dialog')
      await d.getByTestId('add-yeast-brink').click()
      await page.getByRole('option', { name: new RegExp(`^${(brinkId === one.id ? one : two).name.replace(/[[\]]/g, '\\$&')}`) }).click()
      await d.getByTestId('add-yeast-lb').fill('5')
      await d.getByTestId('add-yeast-lot').click()
      await page.getByRole('option', { name: new RegExp(lot!.lot_number.replace(/[[\]]/g, '\\$&')) }).click()
      await d.getByTestId('add-yeast-draw-qty').fill('2')
      await d.getByRole('button', { name: 'Add yeast' }).click()
      const q = page.getByTestId('add-yeast-draw-dialog')
      await expect(q).toContainText(`Draw down lot ${lot!.lot_number} by 2`)
      await q.getByRole('button', { name: answer }).click()
      await expect(d).toHaveCount(0)
    }

    await add(one.id, 'Yes')
    await expect.poll(async () => Number((await lotsOf(product.id))[0].on_hand)).toBe(4)
    await add(two.id, 'No')
    expect(Number((await lotsOf(product.id))[0].on_hand)).toBe(4)
    expect(await onHand(two.id)).toBe(5)
  })
})

test.describe('the brewhouse device, with a staff code', () => {
  test.use({ storageState: authFile('breweryDevice'), viewport: { width: 1280, height: 800 } })
  let ana: Coded | null = null
  test.beforeAll(async () => {
    ana = await staffWithCode('D66 Pitch Ana')
  })
  test.afterAll(async () => retireCoded([ana]))

  test('a pitch with the held code: pitched as Ana, on the device', async ({ page }) => {
    const { product } = await strain('D66 DevPitch')
    const b = await yeast.brink('YB-dev')
    await fill(b.id, product.id, '30', addDays(today(), -2), { on: addDays(today(), -1), millions: '1200' })
    const batchId = await batchWith('D66 DevPitch', product.id)

    await page.goto(`/batches/${batchId}/turns/1`)
    await openTurnStages(page)
    await page.getByTestId('turn-start').click()
    await page.getByTestId('turn-start-number').fill('')
    await page.getByTestId('turn-start-save').click()
    await page.getByTestId('turn-staff-code').fill(ana!.code)
    await page.getByTestId('turn-code-submit').click()
    await expect(page.getByTestId('turn-brewer')).toHaveText(`Brewing: ${ana!.person.name} on Brewhouse tablet`)

    const section = page.getByTestId('turn-section-pitch')
    await section.getByTestId(`turn-pitch-brink-${b.id}`).click()
    await section.getByTestId('turn-pitch-amount').fill('6')
    await section.getByTestId('turn-pitch-save').click()
    await expect(section.getByTestId('line-saved')).toBeVisible()
    await expect(page.getByTestId('turn-code-dialog')).toHaveCount(0)
    const p = (await screenOf(batchId)).yeast.pitches[0]
    expect([p.by?.name, !!p.device]).toEqual([ana!.person.name, true])
    await expect.poll(() => onHand(b.id)).toBe(24)
  })
})

test.describe('phone (360 px)', () => {
  test.use({ storageState: authFile('brewer1'), viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true })

  test('the Pitch section and Add yeast: no sideways scroll; phone Back closes Add yeast', async ({ page }) => {
    const { product } = await strain('D66 Phone')
    const b = await yeast.brink('YB-phone')
    await fill(b.id, product.id, '20', addDays(today(), -2), { on: addDays(today(), -1), millions: '1410' })
    const batchId = await batchWith('D66 Phone', product.id)

    await page.goto(`/batches/${batchId}/turns/1`)
    await openTurnStages(page)
    await page.getByTestId('turn-start').tap()
    await page.getByTestId('turn-start-number').fill('')
    await page.getByTestId('turn-start-save').tap()
    await expect(page.getByTestId('turn-status')).toHaveText('Brewing')
    const section = page.getByTestId('turn-section-pitch')
    await section.scrollIntoViewIfNeeded()
    await section.getByTestId(`turn-pitch-brink-${b.id}`).tap()
    await expect(section.getByTestId('turn-pitch-amount')).toBeVisible()
    expect(await noSideways(page)).toBe(true)
    await page.getByTestId('turn-section-notes').scrollIntoViewIfNeeded()
    expect(await noSideways(page)).toBe(true)

    await page.goto('/ingredients/brinks')
    await page.getByTestId('brinks-add-yeast').tap()
    await expect(page.getByTestId('add-yeast-dialog')).toBeVisible()
    expect(await noSideways(page)).toBe(true)
    await page.goBack()
    await expect(page.getByTestId('add-yeast-dialog')).toHaveCount(0)
    await expect(page).toHaveURL(/\/ingredients\/brinks$/)
  })
})
