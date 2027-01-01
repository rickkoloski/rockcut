import { expect } from '@playwright/test'
import { apiAs } from './helpers'
import { Made, batchOf, schedule, stepOf, templateId, today, addDays, type SBatch } from './schedule'
import { NeedRecipes } from './need'
import { cleanupIngredients } from '../ingredients/helpers'

// D73 Stop 4: what the ABV specs share: a [TEST-TEMP] batch brewed today by
// API in one turn (OG 1.059, 7 bbl), with an FG typed when asked, on a brand
// whose Target ABV is set from the ABV that FG gives (`over`: the actual is
// that much over the target), so every number is the test's own whatever the
// formula gives. Clean-up is by exact id.

const P = '/api/production'
const ALE = '[SEED] Standard ale'
type Res = Awaited<ReturnType<Awaited<ReturnType<typeof apiAs>>['get']>>
type Api = Awaited<ReturnType<typeof apiAs>>

export interface AbvJson {
  lock_version: number
  target: number | null
  tolerance: number
  actual: { value: number | null; source: string | null; calculated: number | null; history: { kind: string; text: string }[] }
  listed: { value: number | null; source: string | null; suggested: number | null; flag: string | null; text: string | null; accepted_text: string | null; history: { kind: string; text: string }[] }
}
export interface AbvScreen {
  abv: AbvJson
  eog: number | null
  fg: { plato: string; abv: string | null } | null
  readings: { id: number; abv: number | null; attenuation: number | null }[]
}

export const ok = async (res: Res, status = 200) => {
  expect(res.status(), await res.text()).toBe(status)
  return (await res.json()) as { data: unknown }
}
export const fermUrl = (id: number) => `/brewery/batches/${id}/fermentation`
export const screenOf = async (id: number) => (await ok(await (await apiAs('brewer1')).get(`${P}/batches/${id}/fermentation`))).data as AbvScreen
export const abvOf = async (id: number) => (await screenOf(id)).abv
/** One decimal, with no float tail: `plus(5.5, -0.2)` is 5.3. */
export const plus = (n: number, by: number) => Math.round((n + by) * 10) / 10
export const pct = (n: number) => `${n.toFixed(1)}%`
/** "12/31": today as the screens write it. */
export const md = () => `${Number(today().slice(5, 7))}/${Number(today().slice(8))}`
export const nameOf = async (api: Api) => ((await (await api.get('/api/me')).json()) as { user: { name: string } }).user.name

/** Record or list by API, as `api` (brewer1): a second person, or a shortcut. */
export async function putAbv(id: number, what: 'recorded_abv' | 'listed_abv', body: object, api?: Api) {
  return ((await ok(await (api ?? (await apiAs('brewer1'))).put(`${P}/batches/${id}/fermentation/${what}`, { data: body }))).data as { abv: AbvJson }).abv
}
export const setFg = async (id: number, gravity: string, api?: Api) => ok(await (api ?? (await apiAs('brewer1'))).post(`${P}/batches/${id}/fermentation/fg`, { data: { gravity, gravity_unit: 'plato' } }))

export class AbvBatches {
  readonly made = new Made()
  readonly recipes = new NeedRecipes()

  /** `over`: the FG is set, and the brand's target is the actual minus this. null: no FG, and a target of 5.0. */
  async brewed(label: string, over: number | null, tankIds: number[] = []) {
    const api = await apiAs('brewer1')
    const brand = await this.recipes.brand(label)
    const r = await this.recipes.recipe(brand.id, `${label} recipe`, [])
    const res = await ok(await api.post(`${P}/batches`, { data: { brand_id: brand.id, template_id: await templateId(ALE), brew_on: today(), volume_bbl: 7, tank_ids: tankIds, recipe_version_id: r.v10, turns: 1 } }), 201)
    const planned = (res.data as { batches: SBatch[] }).batches[0]
    const id = planned.id
    this.made.batches.push(id)
    const turn = `${P}/batches/${id}/turns/1`
    await ok(await api.post(`${turn}/start`, { data: {} }))
    for (const [key, value] of [['og', '1.059'], ['knockout_volume', '7']]) expect((await api.post(`${turn}/readings`, { data: { key, value } })).ok()).toBe(true)
    await ok(await api.post(`${turn}/finish`, { data: {} }))
    await this.made.checkOff(stepOf(planned, 'Brew day'), `73${Math.floor(Math.random() * 1e6)}`)
    if (over != null) await setFg(id, '2.6')
    const actual = (await abvOf(id)).actual.value
    const target = over == null ? 5 : plus(actual!, -over)
    await this.target(brand.id, target)
    return { id, brand, target, actual: actual ?? 0 }
  }

  target = async (brandId: number, target_abv: number) => ok(await (await apiAs('brewer1')).put(`/api/brands/${brandId}`, { data: { target_abv } }))

  async package(id: number) {
    await ok(await (await apiAs('brewer1')).post(`${P}/steps/${stepOf(await batchOf(id), 'Package').id}/complete`, { data: { answer: 'move_only' } }))
  }
  async unpackage(id: number) {
    await ok(await (await apiAs('brewer1')).post(`${P}/steps/${stepOf(await batchOf(id), 'Package').id}/uncomplete`, { data: {} }))
  }

  /** Checks off a split parent's Split step, its last one: the parent is `completed` too, and was never packaged. */
  async checkSplit(id: number) {
    await ok(await (await apiAs('brewer1')).post(`${P}/steps/${(await batchOf(id)).steps.find((s) => s.behavior === 'split')!.id}/complete`, { data: { answer: 'move_only' } }))
    expect((await batchOf(id)).status).toBe('completed')
  }

  /** Splits a batch in two tomorrow (a Split is after brew day): the parts, in order. */
  async split(id: number, tankId: number) {
    const api = await apiAs('brewer1')
    await ok(await api.post(`${P}/batches/${id}/split`, { data: { due_on: addDays(today(), 1), parts: [{ stays: true, volume_bbl: 4 }, { tank_id: tankId, volume_bbl: 3 }] } }), 201)
    const parts = (await schedule()).batches.filter((b) => b.split_parent_id === id).sort((a, b) => a.part_number! - b.part_number!)
    expect(parts).toHaveLength(2)
    return parts
  }

  async cleanup() {
    const undo = async () => {
      const api = await apiAs('brewer1')
      const all = (await schedule()).batches
      const uncheck = async (steps: SBatch['steps']) => {
        // Brew day last: nothing after it may stay done.
        const done = steps.filter((s) => s.done_on).sort((a, b) => (a.name === 'Brew day' ? 1 : b.name === 'Brew day' ? -1 : b.due_on.localeCompare(a.due_on)))
        for (const s of done) await ok(await api.post(`${P}/steps/${s.id}/uncomplete`, { data: {} }))
      }
      for (const id of this.made.batches) {
        if (!all.some((b) => b.id === id)) continue
        const parts = all.filter((b) => b.split_parent_id === id)
        for (const p of parts) await uncheck(p.steps)
        if (parts.length) {
          await uncheck((await batchOf(id)).steps.filter((s) => s.behavior === 'split'))
          await ok(await api.delete(`${P}/batches/${id}/split`))
        }
        await uncheck((await batchOf(id)).steps)
        const turn = `${P}/batches/${id}/turns/1`
        const t = (await ok(await api.get(turn))).data as { turn: { status: string }; readings: Record<string, { lock_version: number }> }
        for (const [key, r] of Object.entries(t.readings)) await ok(await api.delete(`${turn}/readings/${key}`, { data: { lock_version: r.lock_version } }))
        if (t.turn.status === 'not_started') continue
        const now = (await ok(await api.get(turn))).data as { turn: { lock_version: number } }
        await ok(await (await apiAs('breweryMgr')).post(`${turn}/undo_start`, { data: { lock_version: now.turn.lock_version } }))
      }
    }
    try {
      // Reads everything again, so it can run twice (D74 Stop 6c: a dropped connection).
      await undo().catch(undo)
    } finally {
      await this.made.cleanup()
      await this.recipes.cleanup()
      await cleanupIngredients()
    }
  }
}
