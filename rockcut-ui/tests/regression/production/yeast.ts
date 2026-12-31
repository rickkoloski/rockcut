import { expect, type Page } from '@playwright/test'
import { addTemplateStep, apiAs, createTemplate, retireAll, stepTypes, tempTag } from './helpers'
import { addDays, batchOf, Made, stepOf, today, type SBatch } from './schedule'
import { getBoard } from '../brewery/taskBoardHelpers'
import { menuOpened, pickOption } from '../settle'

// D64 Stop 3: Yeast harvest steps on [TEST-TEMP] batches, harvested into a
// spec's own [TEST-TEMP] brinks (the seeded YB1–YB4 are only read). Clean-up
// goes backwards, newest entry first, across a brink's records: a pitch, dump
// or adjustment is Removed, a harvest's step is un-checked, and counts go when
// nothing else can; then `Made.cleanup` deletes the batches, and the brinks are
// cleaned and retired (one with history can't be deleted; `setup` takes them). Specs never pitch from a brink and
// count after it on one record (each would lock the other), never pitch
// purchased yeast into a batch they delete (the movement holds the batch),
// and never answer "This brink is empty" (its adjustment can't be removed);
// those are the API's tests and the browser check.

const P = '/api/production'

export interface ApiBrink {
  id: number
  name: string
  empty_weight_lb: string | null
  dirty: boolean
  recount_due: boolean
  clean_due: boolean
  yeast: { harvest_id: number; lock_version: number; on_hand_lb: string; generation: number; coferment: boolean; strains: string[]; product_ids: number[] } | null
}

export interface HistoryEntry {
  id: number
  kind: string
  quantity_lb: string
  occurred_on: string
  device: string | null
  entered_by: { id: number; name: string } | null
  step_id?: number | null
  can_remove?: boolean
}

export class Yeast {
  made = new Made()
  brinks: number[] = []
  templates: number[] = []
  private templateName: string | null = null
  private kept: { id: number; brand_id: number }[] = []

  /**
   * `lean` (specs outside the one-worker `production` project): no tank or
   * template of its own, since those lists are shared and a production spec
   * reorders every active row. The batch is the seeded ale, unassigned, and
   * its two Yeast harvest steps are added to it.
   */
  constructor(private opts: { lean?: boolean } = {}) {}

  /** A [TEST-TEMP] template: Brew day, Yeast harvest on day 7, a second (#2) on day 8, Package on day 20. */
  async template(): Promise<string> {
    if (this.templateName) return this.templateName
    const types = Object.fromEntries((await stepTypes()).map((t) => [t.name, t.id]))
    expect(types['Yeast harvest'], 'the Yeast harvest step type').toBeTruthy()
    const t = await createTemplate(tempTag('Harvest ale'))
    this.templates.push(t.id)
    await addTemplateStep(t.id, { step_type_id: types['Yeast harvest'], day_offset: 7 })
    await addTemplateStep(t.id, { step_type_id: types['Yeast harvest'], day_offset: 8, detail: '#2' })
    const full = await addTemplateStep(t.id, { step_type_id: types['Package'], day_offset: 20 })
    expect(full.issues).toEqual([])
    this.templateName = full.name
    return full.name
  }

  /** A [TEST-TEMP] brink (a Brewery manager adds it). */
  async brink(label: string, emptyWeight: string | null = null): Promise<ApiBrink> {
    const mgr = await apiAs('breweryMgr')
    const res = await mgr.post('/api/yeast/brinks', { data: { name: tempTag(label).slice(0, 40), empty_weight_lb: emptyWeight, position: 900 } })
    expect(res.status(), await res.text()).toBe(201)
    const b = (await res.json()).data as ApiBrink
    this.brinks.push(b.id)
    return b
  }

  /** A batch on the template brewed 8 days ago with a number: "Yeast harvest" was due yesterday, "Yeast harvest - #2" today. */
  async brewed(label: string): Promise<SBatch> {
    const brand = await this.made.brand(label)
    if (this.opts.lean) {
      const b = await this.made.plan({ brand_id: brand.id, template: '[SEED] Standard ale', brew_on: addDays(today(), -8), tank_ids: [null] })
      await this.made.checkOff(stepOf(b, 'Brew day'), `8${Math.floor(Math.random() * 1e6)}`)
      const type = (await stepTypes()).find((t) => t.name === 'Yeast harvest')!.id
      const api = await apiAs('brewer1')
      for (const [due_on, detail] of [
        [addDays(today(), -1), null],
        [today(), '#2'],
      ]) {
        const res = await api.post(`${P}/batches/${b.id}/steps`, { data: { step_type_id: type, due_on, detail } })
        expect(res.status(), await res.text()).toBe(201)
      }
      return batchOf(b.id)
    }
    const tank = await this.made.tank('FV')
    const b = await this.made.plan({ brand_id: brand.id, template: await this.template(), brew_on: addDays(today(), -8), tank_ids: [tank.id] })
    await this.made.checkOff(stepOf(b, 'Brew day'), `8${Math.floor(Math.random() * 1e6)}`)
    return batchOf(b.id)
  }

  /**
   * D64 Stop 4: a batch purchased yeast was pitched into can't be deleted
   * while the pitch's movement holds it. D66 Stop 1 (13b): `cleanup` takes
   * its lot pitches back (`DELETE /api/yeast/pitches/:id`, D64 gap 5) once
   * the brinks are cleaned up, then deletes it and its brand like any other.
   * A pitch the product was counted after can't be taken back: that batch
   * and its brand are left for `mix rockcut.synthetic.setup` (no tank, in
   * the Gantt's Unassigned lane until then). Lead decisions 2: its steps
   * come off the Brewery task list first, so its linked tasks don't stay on
   * the shared board (they made today's list too tall for D39 S73's touch
   * drag at phone width).
   */
  keep(batch: { id: number; brand_id: number }) {
    this.made.batches = this.made.batches.filter((id) => id !== batch.id)
    this.made.brands = this.made.brands.filter((id) => id !== batch.brand_id)
    this.kept.push(batch)
  }

  /** Take back `batchId`'s lot pitches: true when none is left (the batch can go). */
  private async unpitch(batchId: number): Promise<boolean> {
    const mgr = await apiAs('breweryMgr')
    const page = (await (await mgr.get(`/api/yeast/batches/${batchId}`)).json()).data as { pitched: { source: string; movement_id?: number }[]; harvested: unknown[] }
    let left = page.harvested.length
    for (const p of page.pitched) {
      if (p.source !== 'lot' || p.movement_id == null) {
        left++
        continue
      }
      const res = await mgr.delete(`/api/yeast/pitches/${p.movement_id}`)
      if (res.status() !== 204) left++
    }
    return left === 0
  }

  async cleanup() {
    const brewer = await apiAs('brewer1')
    const mgr = await apiAs('breweryMgr')
    for (const id of this.brinks) {
      if (!(await brink(id))) continue // the spec deleted it
      for (let i = 0; i < 20; i++) {
        const records = (await (await brewer.get(`/api/yeast/brinks/${id}/history`)).json()).data as {
          status: string
          entries: HistoryEntry[]
          counts: { id: number; lock_version: number }[]
        }[]
        const live = records.filter((r) => r.status !== 'voided')
        // D66 (LEAD 3): newest by date first (the same date by id); the API
        // refuses any entry something later depends on, so the first it takes
        // is the latest. D66 (LEAD 2): Add yeast's harvest (no step) removes
        // its record; a harvest step's is un-checked.
        const entries = live.flatMap((r) => r.entries).sort((a, b) => b.occurred_on.localeCompare(a.occurred_on) || b.id - a.id)
        let removed = false
        for (const e of entries) {
          const res =
            e.kind === 'harvested' && e.step_id ? await brewer.post(`${P}/steps/${e.step_id}/uncomplete`) : await mgr.delete(`/api/yeast/entries/${e.id}`)
          if (res.ok()) {
            removed = true
            break
          }
        }
        if (removed) continue
        const count = live.flatMap((r) => r.counts)[0]
        if (count) {
          const res = await mgr.delete(`/api/yeast/counts/${count.id}?lock_version=${count.lock_version}`)
          if (res.ok()) continue
        }
        break
      }
    }
    for (const kept of this.kept.splice(0)) {
      const id = kept.id
      if (await this.unpitch(id)) {
        // Nothing holds it now: Made.cleanup deletes it (un-checking its steps) and its brand.
        this.made.batches.push(id)
        this.made.brands.push(kept.brand_id)
        continue
      }
      const b = await batchOf(id)
      for (const step of b?.steps ?? []) {
        if (step.marker || !(step as { on_task_list?: boolean }).on_task_list) continue
        const res = await brewer.patch(`${P}/steps/${step.id}`, { data: { on_task_list: false } })
        expect(res.status(), await res.text()).toBe(200)
      }
    }
    await this.made.cleanup()
    // Lead decisions 2: the brinks' Count / Clean tasks, done or open, leave
    // the shared Brewery board (a retired brink keeps them otherwise).
    const names = new Set<string>()
    for (const id of this.brinks) {
      const b = await brink(id)
      if (b) for (const kind of ['Count', 'Clean']) names.add(`${kind} ${b.name}`)
    }
    if (names.size) {
      const board = await getBoard(brewer, addDays(today(), -15), addDays(today(), 15))
      const cards = [...board.unfinished, ...board.days.flatMap((d) => d.cards)].filter((c) => names.has(c.title))
      for (const id of new Set(cards.map((c) => c.id))) {
        const res = await brewer.delete(`/api/boards/brewery/tasks/${id}`)
        expect([200, 204, 410], await res.text()).toContain(res.status())
      }
    }
    for (const id of this.brinks.splice(0)) {
      const b = await brink(id)
      if (!b) continue
      if (b.yeast) await mgr.post(`/api/yeast/brinks/${id}/dump`, { data: { occurred_on: today(), note: 'clean-up' } })
      if ((await brink(id))?.dirty) await mgr.post(`/api/yeast/brinks/${id}/clean`)
      const del = await mgr.delete(`/api/yeast/brinks/${id}`)
      if (del.status() !== 204) await mgr.put(`/api/yeast/brinks/${id}`, { data: { active: false } })
    }
    await retireAll('templates', this.templates.splice(0))
    this.templateName = null
  }
}

export async function brink(id: number): Promise<ApiBrink | undefined> {
  const list = (await (await (await apiAs('brewer1')).get('/api/yeast/brinks?all=true')).json()).data as ApiBrink[]
  return list.find((b) => b.id === id)
}

/** A has-yeast answer for the API: what the brink holds now (lead decisions 7, gap 19). */
export async function brinkAnswer(id: number, answer: 'on_top' | 'empty') {
  const y = (await brink(id))!.yeast!
  return { yeast_brink_answer: answer, yeast_record_id: y.harvest_id, yeast_lock_version: y.lock_version }
}

export async function history(id: number): Promise<{ status: string; entries: HistoryEntry[]; counts: { id: number; lock_version: number; viable_millions_per_ml: string; viability_pct: string; note: string | null; can_change?: boolean }[] }[]> {
  return (await (await (await apiAs('brewer1')).get(`/api/yeast/brinks/${id}/history`)).json()).data
}

/** A yeast product of the reference seed by its code ("US-05"). */
export async function yeastProduct(code: string): Promise<{ id: number; name: string }> {
  const api = await apiAs('brewer1')
  const cats = (await (await api.get('/api/ingredient_categories')).json()).data as { id: number; key: string | null }[]
  const yeast = cats.find((c) => c.key === 'yeast')!.id
  const products = (await (await api.get(`/api/ingredient_products?category_id=${yeast}`)).json()).data as { id: number; name: string | null }[]
  const p = products.find((x) => x.name === code)
  expect(p, `the reference yeast ${code}`).toBeTruthy()
  return p as { id: number; name: string }
}

/** A count on the brink (as brewer1). */
export async function addCount(brinkId: number) {
  const res = await (await apiAs('brewer1')).post('/api/yeast/counts', {
    data: { brink_id: brinkId, counted_on: today(), viable_millions_per_ml: '1200', viability_pct: '92' },
  })
  expect(res.status(), await res.text()).toBe(201)
}

/** A pitch from a brink into a batch (as brewer1). */
export async function pitchFrom(brinkId: number, batchId: number, lb: string) {
  const res = await (await apiAs('brewer1')).post(`/api/yeast/brinks/${brinkId}/pitch`, { data: { lb, batch_id: batchId, occurred_on: today() } })
  expect(res.status(), await res.text()).toBe(200)
}

/** The Harvest dialog: pick the brink, the weight, and (when asked) the strain. */
export async function fillHarvest(page: Page, opts: { brinkId?: number; lb?: string; strainId?: number; generation?: string; note?: string }) {
  const d = page.getByTestId('harvest-dialog')
  await expect(d).toBeVisible()
  if (opts.brinkId != null) {
    await pickOption(page, d.getByTestId('harvest-brink'), page.getByTestId(`harvest-brink-option-${opts.brinkId}`))
  }
  if (opts.lb != null) await d.getByTestId('harvest-lb').fill(opts.lb)
  if (opts.strainId != null) {
    // A multiple select: the pick is ticked, then Escape closes the menu.
    const option = page.getByTestId(`harvest-strain-option-${opts.strainId}`)
    await d.getByTestId('harvest-strains').click()
    await menuOpened(page, option)
    await option.click()
    await expect(option).toHaveAttribute('aria-selected', 'true')
    await page.keyboard.press('Escape')
    await expect(option, 'the strain menu closes').toBeHidden()
  }
  if (opts.generation != null) await d.getByTestId('harvest-generation').fill(opts.generation)
  if (opts.note != null) await d.getByTestId('harvest-note').fill(opts.note)
  return d
}

export { P }
