import { test, expect, type Page } from '@playwright/test'
import { authFile } from '../../config/test-env'
import { apiAs } from './helpers'
import { addDays, clearTooltips, dragBy, gantt, Made, openGantt, saying, snack, stepOf, today, type SBatch } from './schedule'
import { closeSettings, openSettings } from '../settingsMenu'

// D48 DEV gate fix cycle 1 (lead decisions 2): days outside the beer's stay
// (M1), split parents and parts (M2, minors 6 and 8), the current tank (M3),
// the template-change message (7a), the zoom tooltip (9), two-batch moves
// (10), keyboard selection (11) and auto-scroll on a phone (Matt, Pixel).

test.use({ storageState: authFile('brewer1'), viewport: { width: 1440, height: 1400 } })

const ALE = '[SEED] Standard ale'
const P = '/api/production'
const made = new Made()
// Each test cleans up after itself, failed or not.
test.afterEach(() => made.cleanup())

async function planned(label: string, tanks: (number | null)[] = [], brewIn = 21) {
  const brand = await made.brand(label)
  return made.plan({ brand_id: brand.id, template: ALE, brew_on: addDays(today(), brewIn), tank_ids: tanks })
}

async function openBatch(page: Page, b: SBatch) {
  await clearTooltips(page) // D71: no other worker's bar tooltip over the bar
  await page.getByTestId(`gantt-bar-${b.id}-0`).click()
  await expect(page.getByTestId('batch-dialog')).toBeVisible()
}

test('M1, M3: the dialogs default to a day the beer is there; Into leaves out its own tank; days outside are refused', async ({ page }) => {
  const [fv, s1] = [await made.tank('FV2'), await made.tank('Serving 1', 30)]
  const b = await planned('Galactic', [fv.id])
  const brew = stepOf(b, 'Brew day').due_on
  await openGantt(page)
  await openBatch(page, b)

  // Add step and Add a ramp: the day after brew day, three weeks out.
  await page.getByTestId('batch-add-step').click()
  await expect(page.getByTestId('add-step-day')).toHaveValue(addDays(brew, 1))
  await page.getByTestId('add-step-dialog-cancel').click()
  await page.getByTestId('batch-add-ramp').click()
  await expect(page.getByTestId('add-ramp-first-on')).toHaveValue(addDays(brew, 1))
  await page.getByTestId('add-ramp-dialog-cancel').click()

  // Add transfer: the day after brew day; its own tank isn't offered; before brew day is refused.
  await page.getByTestId('batch-add-transfer').click()
  await expect(page.getByTestId('add-transfer-day')).toHaveValue(addDays(brew, 1))
  await page.getByTestId('add-transfer-tank').click()
  await expect(page.getByTestId(`add-transfer-tank-${fv.id}`)).toHaveCount(0)
  await page.getByTestId(`add-transfer-tank-${s1.id}`).click()
  await page.getByTestId('add-transfer-day').fill(today())
  await expect(page.getByTestId('add-transfer-preview')).toHaveText('The beer isn’t in that tank on that day.')
  await page.getByTestId('add-transfer-dialog-save').click()
  await expect(page.getByTestId('add-transfer-dialog-error')).toContainText('The beer isn\'t in that tank on that day.')
  await page.getByTestId('add-transfer-dialog-cancel').click()

  // The API: the same tank, and a step before brew day.
  const api = await apiAs('brewer1')
  const same = await api.post(`${P}/batches/${b.id}/transfers`, { data: { due_on: addDays(brew, 5), tank_id: fv.id } })
  expect(await same.json()).toEqual({ error: 'same_tank', message: `The beer is already in ${fv.name}.` })
  // D56 decision 13: a custom (or plain) step may go before brew day; another type may not.
  const early = await api.post(`${P}/batches/${b.id}/steps`, { data: { name: 'Early', due_on: addDays(brew, -1) } })
  expect(early.status(), await early.text()).toBeLessThan(300)
  const setTemp = (await (await api.get(`${P}/step_types`)).json()).data.find((t: { name: string; behavior: string }) => t.behavior === 'set_temp')
  const typed = await api.post(`${P}/batches/${b.id}/steps`, { data: { step_type_id: setTemp.id, temperature: 50, due_on: addDays(brew, -1) } })
  expect(typed.status()).toBe(422)
  expect(await typed.json()).toMatchObject({ error: 'not_before_brew', message: `A ${setTemp.name} can't be before brew day.` })
})

test('M2, minors 6 and 8: a split parent can’t be deleted or resized; a part shows its number and has no Delete', async ({ page }) => {
  const [fv, s1] = [await made.tank('FV2'), await made.tank('Serving 1', 30)]
  const b = await planned('Fest', [fv.id], 2)
  const api = await apiAs('brewer1')
  const res = await api.post(`${P}/batches/${b.id}/split`, {
    data: { due_on: addDays(stepOf(b, 'FDH').due_on, 3), parts: [{ stays: true, volume_bbl: 10 }, { tank_id: s1.id, volume_bbl: 10 }] },
  })
  expect(res.status()).toBe(201)
  const [, p2] = (await res.json()).data.part_ids as number[]
  await openGantt(page)
  await openBatch(page, b)
  await expect(page.getByTestId('batch-delete')).toHaveCount(0)
  await expect(page.getByTestId('batch-delete-split-note')).toHaveText('Undo the split first to delete it.')
  await expect(page.getByTestId('batch-volume')).toHaveAttribute('readonly', '')
  await expect(page.getByTestId('batch-dialog')).toContainText('Undo the split first to change it')
  const close = (await page.getByTestId('batch-dialog-close').boundingBox())!
  await page.getByTestId('batch-dialog-close').click()
  // The grid swallows a click within 500 ms and 6 px of a press in a dialog (the second half of a
  // double-click, useTimelineDrag CLICK_THROUGH_MS / CLICK_THROUGH_PX). With a tall chart the part's
  // bar can sit right under where Close was (DEV, D52). D70: click the bar more than 6 px from that
  // press (was a 600 ms pause for the window to pass).
  await expect(page.getByTestId('batch-dialog')).toHaveCount(0)
  await clearTooltips(page)
  const bar = page.getByTestId(`gantt-bar-${p2}-0`)
  const box = (await bar.boundingBox())!
  const [cx, cy] = [close.x + close.width / 2, close.y + close.height / 2]
  const xs = [4, box.width / 2, box.width - 4].filter((x) => x >= 0 && x <= box.width)
  const x = xs.reduce((best, x) => (Math.abs(box.x + x - cx) > Math.abs(box.x + best - cx) ? x : best))
  expect(Math.hypot(box.x + x - cx, box.y + box.height / 2 - cy)).toBeGreaterThan(6)
  await bar.click({ position: { x, y: box.height / 2 } })
  // The parent's P-number, any one: another worker's batch may renumber it (D70 §3.6).
  await expect(page.getByTestId('batch-dialog-pnumber')).toHaveText(/^P\d+\.2 · it gets the parent’s number when the parent’s turn 1 starts$/) // D72 wording
  await expect(page.getByTestId('batch-delete')).toHaveCount(0)
  await page.getByTestId('batch-dialog-close').click()

  // The API refuses too.
  expect((await (await api.delete(`${P}/batches/${b.id}`)).json()).error).toBe('split')
  await api.delete(`${P}/batches/${b.id}/split`)
})

test('minor 7a: a template change names the added transfer it dropped', async ({ page }) => {
  const [fv, q] = [await made.tank('FV2'), await made.tank('Q1D')]
  const b = await planned('Enos', [fv.id], 2)
  const api = await apiAs('brewer1')
  expect((await api.post(`${P}/batches/${b.id}/transfers`, { data: { due_on: addDays(stepOf(b, 'FDH').due_on, 3), tank_id: q.id } })).status()).toBe(201)
  await openGantt(page)
  await openBatch(page, b)
  await page.getByTestId('batch-template').click()
  await page.getByRole('option', { name: '[SEED] Lager with transfer', exact: true }).click()
  await page.getByRole('button', { name: 'Change template' }).click()
  await expect(snack(page)).toHaveText(`${ALE} → [SEED] Lager with transfer. Dropped the added transfer into ${q.name}.`)
})

test('minors 9, 10, 11: the zoom tooltip; a two-batch move names both; Ctrl+Space selects and Escape clears', async ({ page }) => {
  const [fv, fw] = [await made.tank('FV4'), await made.tank('FV5')]
  const a = await planned('Altruism', [fv.id], 2)
  const c = await planned('Crusher', [fw.id], 4)
  await openGantt(page)
  // D52: the zoom is "Weeks on screen" in the settings gear.
  await page.getByTestId('gantt-settings').hover()
  await expect(page.getByRole('tooltip')).toHaveText('Production settings')
  await openSettings(page, 'gantt-settings')
  await expect(page.getByTestId('gantt-zoom')).toContainText('Weeks on screen')
  await closeSettings(page)

  // Keyboard: Ctrl+Space on focused steps, then Escape.
  const dot = (b: SBatch, name: string) => page.getByTestId(`gantt-step-${stepOf(b, name).id}`)
  await dot(a, 'PDH').focus()
  await page.keyboard.press('Control+Space')
  await dot(a, 'FDH').focus()
  await page.keyboard.press('Control+Space')
  await expect(page.getByTestId('gantt-selection-count')).toHaveText('2 steps selected')
  await expect(page.getByTestId('step-dialog')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('gantt-selection-bar')).toHaveCount(0)

  // Two batches: FDH of each, dragged a day.
  await dot(a, 'FDH').click({ modifiers: ['ControlOrMeta'] })
  const cFdh = dot(c, 'FDH')
  await cFdh.click({ modifiers: ['ControlOrMeta'] })
  await expect(page.getByTestId('gantt-selection-count')).toHaveText('2 steps selected')
  await dragBy(page, cFdh, 1)
  await expect(page.getByTestId('move-prompt-sub')).toHaveText('2 batches · 2 steps moved 1 day later')
  await expect(page.getByTestId(`move-following-batch-${a.id}`)).toContainText(saying`${a}`)
  await expect(page.getByTestId(`move-following-batch-${c.id}`)).toContainText(saying`${c}`)
  await page.getByTestId('move-cancel').click()
})

test.describe('a phone', () => {
  test.use({ viewport: { width: 412, height: 915 } })

  // D52: the chart now runs to just above the bottom of the window (it used to run on
  // below the screen, the case this guarded); a drag to its bottom edge still scrolls it.
  test('a drag toward the bottom of the grid scrolls the grid down; the grid ends on screen (Matt, Pixel; D52)', async ({ page }) => {
    const fv = await made.tank('FV')
    const b = await planned('Galactic', [fv.id], 2)
    // More rows, so there's somewhere to scroll to.
    for (const n of ['A', 'B', 'C', 'D']) await made.tank(`Row ${n}`)
    await openGantt(page)
    const grid = gantt(page)
    const box = (await grid.boundingBox())!
    expect(box.y + box.height).toBeLessThanOrEqual(915)
    const bar = page.getByTestId(`gantt-bar-${b.id}-0`)
    await bar.scrollIntoViewIfNeeded()
    // Room to scroll: the bar 150 px above the grid's bottom (at most the grid's end less
    // 150 px), on screen however many rows are under it (D66: the Unassigned lane grows).
    await grid.evaluate((e, id) => {
      const bottom = e.querySelector(`[data-testid="${id}"]`)!.getBoundingClientRect().bottom - e.getBoundingClientRect().top + e.scrollTop
      e.scrollTop = Math.max(0, Math.min(e.scrollHeight - e.clientHeight - 150, bottom - e.clientHeight + 150))
    }, `gantt-bar-${b.id}-0`)
    const at = (await bar.boundingBox())!
    expect(at.y + at.height).toBeLessThan(915 - 60)
    const top = await grid.evaluate((e) => e.scrollTop)
    // The middle of the bar: its start is under the sticky tank column at this width.
    const [x, y] = [at.x + at.width / 2, at.y + at.height / 2]
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x, y + 6, { steps: 3 })
    // Inside the edge zone at the grid's bottom, which is on screen now.
    const g = (await grid.boundingBox())!
    const target = g.y + g.height - 15
    await page.mouse.move(x, target, { steps: 10 })
    // The grid scrolls down; the page has nothing more to scroll.
    await expect.poll(() => grid.evaluate((e) => e.scrollTop), { timeout: 5000 }).toBeGreaterThan(top + 20)
    expect(await page.evaluate(() => window.scrollY)).toBe(0)
    await page.keyboard.press('Escape')
    await page.mouse.up()
  })
})
