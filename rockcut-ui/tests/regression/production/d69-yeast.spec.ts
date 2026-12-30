import { test, expect, type Page } from '@playwright/test'
import { authFile } from '../../config/test-env'
import { apiAs } from './helpers'
import { addDays, batchOf, today } from './schedule'
import { Yeast, brink, fillHarvest, yeastProduct } from './yeast'
import { expectNoSidewaysScroll } from '../ingredients/helpers'
import { enterCode, firstName, retireCoded, staffWithCode, type Coded } from './device'
import { pickOption } from '../settle'

// D69 Stop 4 (spec §8, §14 "Yeast"; decisions 21–26, 37; Dialogs panels
// 6–8): the Yeast stage on the Fermentation screen.
//   * PITCH: + Add to pitch (the Pitch form with nothing filled in, dated
//     today) from a brink, drawn from it; No record marks "Yeast source
//     needed"; ⋮ Remove puts it back; each in the Log;
//   * PLUG DUMPS AND HARVESTS: a Plug dump's Check off is a plain
//     confirmation (panel 7) that checks the Gantt step off; Harvest… opens
//     D64's dialog as it is, and the row shows the result; + Plug dump adds
//     today's step checked off (one Undo); + Yeast harvest adds the step and
//     opens the dialog, and a cancelled dialog leaves the step unchecked;
//   * the brewhouse device (staff code on Pitch, the device on the row,
//     48 px) and the phone (no sideways scroll).
// Worker-safe (D71): each test's own [TEST-TEMP] brand, batch (the seeded
// ale brewed 8 days ago with two Yeast harvest steps, `Yeast` lean) and
// brinks; the reference US-05 is only read. Clean-up: the added pitches
// removed on the screen (D64's Remove refuses them), then `Yeast.cleanup`.

const P = '/api/production'
const yeast = new Yeast({ lean: true })
const coded: Coded[] = []

interface Pitch {
  id: number
  lock_version: number
  source: string
  lb: string | null
  brink: string | null
  source_needed: boolean
  by: { name: string } | null
  device: string | null
}
interface Step {
  id: number
  name: string
  behavior: 'plug_dump' | 'yeast_harvest'
  state: string
  done_on: string | null
  harvest: { brink: string | null; lb: string | null } | null
}
interface Screen {
  batch: { label: string }
  yeast: { pitches: Pitch[]; added: Pitch[]; steps: Step[]; types: { plug_dump: number | null; yeast_harvest: number | null } }
  log: { kind: string; text: string | null }[]
}

test.beforeEach(() => test.slow())
test.afterEach(async () => {
  // D74 (Stop 6c): a network error here (DEV gate 2: read ETIMEDOUT, ECONNRESET) skipped the cleanup
  // below, and the worker restarted without the ids, so the batch's steps stayed on the Brewery board
  // (Unfinished). The undo reads everything again, so it can run twice; the cleanup runs either way.
  const undo = async () => {
    const api = await apiAs('brewer1')
    for (const id of yeast.made.batches) {
      const res = await api.get(`${P}/batches/${id}/fermentation`)
      if (res.status() !== 200) continue
      const added = ((await res.json()).data as Screen).yeast?.added ?? []
      for (const p of [...added].reverse()) {
        const del = await api.delete(`${P}/fermentation_pitches/${p.id}`, { data: { lock_version: p.lock_version } })
        expect(del.status(), await del.text()).toBe(200)
      }
    }
  }
  try {
    await undo().catch(undo)
  } finally {
    await yeast.cleanup()
    await retireCoded(coded.splice(0))
  }
})

const url = (id: number) => `/brewery/batches/${id}/fermentation`
const screenOf = async (id: number): Promise<Screen> => {
  const res = await (await apiAs('brewer1')).get(`${P}/batches/${id}/fermentation`)
  expect(res.status(), await res.text()).toBe(200)
  return (await res.json()).data as Screen
}
const stage = (page: Page) => page.getByTestId('ferm-stage-yeast')
/** The Yeast stage alone (a full-page shot draws the sticky header over it). */
async function shot(page: Page, name: string) {
  // The same width, tall enough that the sticky header never covers the stage.
  const { width } = page.viewportSize()!
  await page.setViewportSize({ width, height: 2600 })
  await page.evaluate(() => window.scrollTo(0, 0))
  await stage(page).screenshot({ path: test.info().outputPath(`${name}.png`) })
}

async function openYeast(page: Page) {
  await expect(stage(page)).toBeVisible()
  if ((await stage(page).getAttribute('data-open')) !== 'true') await page.getByTestId('ferm-stage-yeast-toggle').click()
  await expect(stage(page)).toHaveAttribute('data-open', 'true')
}

/** A [TEST-TEMP] brink holding `lb` of US-05 (a starter, by API). */
async function filled(label: string, lb: string) {
  const us05 = await yeastProduct('US-05')
  const b = await yeast.brink(label)
  const res = await (await apiAs('brewer1')).post(`${P}/yeast/add`, { data: { brink_id: b.id, occurred_on: addDays(today(), -9), lb, source_kind: 'starter', product_ids: [us05.id] } })
  expect(res.status(), await res.text()).toBe(200)
  return { brink: b, us05 }
}

const onHand = async (id: number) => Number((await brink(id))?.yeast?.on_hand_lb ?? 0)

/** + Add to pitch → the strain → the source → the amount (the dialog opens with nothing filled in). */
async function addPitch(page: Page, o: { strainId: number; source: string; lb: string; note?: string }) {
  await page.getByTestId('ferm-yeast-add-pitch').click()
  const d = page.getByTestId('ferm-pitch-dialog')
  await expect(d).toBeVisible()
  await expect(d.getByTestId('ferm-pitch-on')).toHaveValue(today())
  await pickOption(page, d.getByTestId('ferm-pitch-strain'), page.getByTestId(`ferm-pitch-strain-option-${o.strainId}`))
  await d.getByTestId(`ferm-pitch-${o.source}`).click()
  await expect(d.getByTestId('ferm-pitch-amount')).toHaveValue('')
  await d.getByTestId('ferm-pitch-amount').fill(o.lb)
  if (o.note) await d.getByTestId('ferm-pitch-note').fill(o.note)
  await d.getByRole('button', { name: 'Pitch' }).click()
  return d
}

test.describe('desktop (1440 × 900, brewer1)', () => {
  test.use({ storageState: authFile('brewer1'), viewport: { width: 1440, height: 900 } })

  test('PITCH: + Add to pitch from a brink draws from it; No record is Yeast source needed; ⋮ Remove puts it back; the Log', async ({ page }) => {
    const b = await yeast.brewed('D69 Add pitch')
    const { brink: yb, us05 } = await filled('YB-add', '40')
    await page.goto(url(b.id))
    await openYeast(page)
    await expect(page.getByTestId('ferm-yeast-none')).toHaveText('Nothing pitched yet.')

    const d = await addPitch(page, { strainId: us05.id, source: `brink-${yb.id}`, lb: '12', note: '[TEST-TEMP] slow start' })
    await expect(d).toBeHidden()
    let s = await screenOf(b.id)
    expect(s.yeast.added.map((p) => [p.source, Number(p.lb), p.brink])).toEqual([['brink', 12, yb.name]])
    const first = s.yeast.added[0]
    const row = page.getByTestId(`ferm-yeast-added-${first.id}`)
    await expect(row).toContainText('Add to pitch · US-05')
    await expect(row).toContainText('Day 8')
    await expect(row).toContainText('12 lb')
    await expect(row).toContainText(yb.name)
    await expect(row).toContainText(new RegExp(`✓ Pitched \\d+/\\d+ \\d\\d:\\d\\d · ${first.by!.name}`))
    await expect.poll(() => onHand(yb.id)).toBe(28)

    // Several: a second, with No record → Yeast source needed.
    await addPitch(page, { strainId: us05.id, source: 'none', lb: '3' })
    await expect(page.getByTestId('ferm-pitch-dialog')).toBeHidden()
    s = await screenOf(b.id)
    expect(s.yeast.added).toHaveLength(2)
    const none = s.yeast.added[1]
    expect(none.source_needed).toBe(true)
    await expect(page.getByTestId(`ferm-yeast-added-${none.id}`)).toContainText('Yeast source needed')
    await expect(page.getByTestId('ferm-stage-yeast-summary')).toContainText(`Pitched 12 lb ${yb.name} + 3 lb Yeast source needed`)

    // ⋮ Remove → it comes off the batch.
    await page.getByTestId(`ferm-yeast-added-${none.id}`).getByTestId(`ferm-yeast-added-${none.id}-menu`).click()
    await page.getByTestId(`ferm-yeast-added-${none.id}-remove`).click()
    await page.getByTestId('ferm-pitch-remove-confirm').getByRole('button', { name: 'Remove' }).click()
    await expect(page.getByTestId(`ferm-yeast-added-${none.id}`)).toBeHidden()
    expect((await screenOf(b.id)).yeast.added.map((p) => p.id)).toEqual([first.id])

    // The Log: one sentence each.
    const log = (await screenOf(b.id)).log.map((e) => e.text ?? '')
    expect(log.filter((t) => t.startsWith('Added to the pitch:'))).toHaveLength(2)
    expect(log.some((t) => /removed/i.test(t) && /pitch/i.test(t))).toBe(true)
    await shot(page, 'yeast-desktop-pitch')
  })

  test('PLUG DUMPS AND HARVESTS: Check off (panel 7), Harvest…, + Plug dump, + Yeast harvest cancelled stays unchecked; the Gantt agrees', async ({ page }) => {
    const b = await yeast.brewed('D69 Yeast steps')
    const into = await yeast.brink('YB-harv')
    const s0 = await screenOf(b.id)
    // A Plug dump step on the Gantt due two days ago (the batch's own).
    const add = await (await apiAs('brewer1')).post(`${P}/batches/${b.id}/steps`, { data: { step_type_id: s0.yeast.types.plug_dump, due_on: addDays(today(), -2) } })
    expect(add.status(), await add.text()).toBe(201)
    let s = await screenOf(b.id)
    const dump = s.yeast.steps.find((x) => x.behavior === 'plug_dump')!
    const harvests = s.yeast.steps.filter((x) => x.behavior === 'yeast_harvest')
    expect(harvests).toHaveLength(2)
    // Day order: the plug dump (day 6), the harvests (days 7 and 8).
    expect(s.yeast.steps.map((x) => x.id)).toEqual([dump.id, ...harvests.map((h) => h.id)])

    await page.goto(url(b.id))
    await openYeast(page)
    // Decision 27: something due or overdue turns the name red.
    await expect(stage(page)).toHaveAttribute('data-alert', 'true')

    // Check off → panel 7 → done, the Gantt step checked off.
    await page.getByTestId(`ferm-yeast-step-${dump.id}-check-off`).click()
    const confirm = page.getByTestId('ferm-plug-dump-confirm')
    await expect(confirm).toContainText('A plug dump is recorded as done, nothing more: the same check-off as the Gantt step.')
    await confirm.getByRole('button', { name: 'Check off' }).click()
    await expect(page.getByTestId(`ferm-yeast-step-${dump.id}`)).toContainText('✓ Dumped')
    await expect.poll(async () => (await batchOf(b.id)).steps.find((x) => x.id === dump.id)?.done_on).toBe(today())

    // Harvest… → D64's dialog as it is → the row shows the result.
    const h = harvests[0]
    await page.getByTestId(`ferm-yeast-step-${h.id}-harvest`).click()
    // Nothing was pitched into this batch, so D64's dialog asks for the strain.
    const us05 = await yeastProduct('US-05')
    const hd = await fillHarvest(page, { brinkId: into.id, lb: '38', strainId: us05.id })
    await hd.getByRole('button', { name: 'Save' }).click()
    await expect(hd).toBeHidden()
    const hrow = page.getByTestId(`ferm-yeast-step-${h.id}`)
    await expect(hrow).toContainText('38 lb')
    await expect(hrow).toContainText(into.name.slice(0, 12))
    await expect(hrow).toContainText('✓ Harvested')

    // + Plug dump: confirmed, added today and checked off.
    const before = new Set((await screenOf(b.id)).yeast.steps.map((x) => x.id))
    await page.getByTestId('ferm-yeast-add-plug-dump').click()
    await page.getByTestId('ferm-add-plug-dump-confirm').getByRole('button', { name: 'Add and check off' }).click()
    await expect.poll(async () => (await screenOf(b.id)).yeast.steps.filter((x) => !before.has(x.id)).map((x) => [x.behavior, x.done_on])).toEqual([['plug_dump', today()]])

    // + Yeast harvest: the step is added and the dialog opens; Cancel leaves it unchecked.
    const before2 = new Set((await screenOf(b.id)).yeast.steps.map((x) => x.id))
    await page.getByTestId('ferm-yeast-add-harvest').click()
    const hd2 = page.getByTestId('harvest-dialog')
    await expect(hd2).toBeVisible()
    await hd2.getByRole('button', { name: 'Cancel' }).click()
    await expect(hd2).toBeHidden()
    s = await screenOf(b.id)
    const added = s.yeast.steps.filter((x) => !before2.has(x.id))
    expect(added.map((x) => [x.behavior, x.done_on])).toEqual([['yeast_harvest', null]])
    await expect(page.getByTestId(`ferm-yeast-step-${added[0].id}-harvest`)).toBeVisible()
    expect((await batchOf(b.id)).steps.some((x) => x.id === added[0].id && !x.done_on)).toBe(true)

    // The Log: the harvest's sentence, no doubled "Checked off Yeast harvest".
    const log = s.log.map((e) => e.text ?? '')
    expect(log.filter((t) => t.startsWith('Yeast harvest: 38 lb'))).toHaveLength(1)
    expect(log.some((t) => /Checked off Yeast harvest/.test(t))).toBe(false)
    await shot(page, 'yeast-desktop-steps')
  })
})

test.describe('tablet (800 × 1154, the brewhouse device)', () => {
  test.use({ storageState: authFile('breweryDevice'), viewport: { width: 800, height: 1154 } })

  test('+ Add to pitch asks for a staff code on Pitch; the row is the staff member’s, on the device; a plug dump checked off; 48 px', async ({ page }) => {
    const b = await yeast.brewed('D69 Device pitch')
    const { brink: yb, us05 } = await filled('YB-dev', '30')
    const staff = await staffWithCode('D69 Pitch')
    coded.push(staff)
    await page.goto(url(b.id))
    await expect(page.getByTestId('ferm-header')).toHaveAttribute('data-layout', 'tablet')
    await openYeast(page)
    for (const id of ['ferm-yeast-add-pitch', 'ferm-yeast-add-plug-dump', 'ferm-yeast-add-harvest']) expect((await page.getByTestId(id).boundingBox())!.height).toBeGreaterThanOrEqual(48)

    await addPitch(page, { strainId: us05.id, source: `brink-${yb.id}`, lb: '10' })
    await enterCode(page, staff.code)
    await expect(page.getByTestId('ferm-pitch-dialog')).toBeHidden()
    await expect(page.getByTestId('acting-banner')).toContainText(firstName(staff))
    const p = (await screenOf(b.id)).yeast.added[0]
    expect([p.by?.name, p.device != null]).toEqual([staff.person.name, true])
    await expect(page.getByTestId(`ferm-yeast-added-${p.id}-detail`)).toContainText(`on ${p.device}`)
    await expect(page.getByTestId(`ferm-yeast-added-${p.id}-checked`)).toContainText(staff.person.name)
    await expect.poll(() => onHand(yb.id)).toBe(20)

    // + Plug dump in the 5-minute window: no code asked again.
    await page.getByTestId('ferm-yeast-add-plug-dump').click()
    await page.getByTestId('ferm-add-plug-dump-confirm').getByRole('button', { name: 'Add and check off' }).click()
    await expect.poll(async () => (await screenOf(b.id)).yeast.steps.filter((x) => x.behavior === 'plug_dump' && x.done_on === today()).length).toBe(1)
    await shot(page, 'yeast-tablet')
  })
})

test.describe('phone (360 × 780)', () => {
  test.use({ storageState: authFile('brewer1'), viewport: { width: 360, height: 780 } })

  test('the phone: the rows, the buttons, no sideways scroll', async ({ page }) => {
    const b = await yeast.brewed('D69 Phone yeast')
    const { brink: yb, us05 } = await filled('YB-ph', '20')
    const res = await (await apiAs('brewer1')).post(`${P}/batches/${b.id}/fermentation/pitches`, {
      data: { source: 'brink', brink_id: yb.id, product_id: us05.id, lb: '8', lock_version: (await brink(yb.id))!.yeast!.lock_version, pitched_on: today(), client_id: `d69-ph-${Date.now()}` },
    })
    expect(res.status(), await res.text()).toBe(200)
    await page.goto(url(b.id))
    await expect(page.getByTestId('ferm-header')).toHaveAttribute('data-layout', 'phone')
    await openYeast(page)
    const p = (await screenOf(b.id)).yeast.added[0]
    await expect(page.getByTestId(`ferm-yeast-added-${p.id}`)).toContainText('8 lb')
    await expect(page.getByTestId('ferm-yeast-add-pitch')).toBeVisible()
    await expect(page.getByTestId('ferm-yeast-add-plug-dump')).toBeVisible()
    await expect(page.getByTestId(/^ferm-yeast-step-\d+$/)).toHaveCount(2)
    await expectNoSidewaysScroll(page)
    await shot(page, 'yeast-phone')
  })
})
