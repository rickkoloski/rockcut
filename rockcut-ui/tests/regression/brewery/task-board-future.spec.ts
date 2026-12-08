import { test, expect, type Page } from '@playwright/test'
import { authFile } from '../../config/test-env'
import {
  addDays,
  apiAs,
  boardWrite,
  card,
  cleanupTasks,
  createTask,
  denverToday,
  getBoard,
  listKeys,
  mouseDrag,
  moveTask,
  openBoard,
  pageBoards,
  tempTag,
  type ApiCard,
} from './taskBoardHelpers'

// D38 §3.8 Future list, scenarios S23c–S23g (S23j, the phone day strip's
// Future stop, is in task-board-phone.spec.ts). D71: S23h and S23i empty a shared
// list (every overdue task, every Future task), so they run alone in `brewery-solo`
// (regression/brewery-solo/unfinished-and-future.spec.ts).

// Tall enough for a day's list and the Future list together on screen (mouseDrag),
// with the production schedule's tasks on the days too (D49).
test.use({ storageState: authFile('brewer1'), viewport: { width: 1600, height: 2200 } })

const created: number[] = []
// Shared tasks a test moved out of the way, and where they were.
let restore: { card: ApiCard; dueOn: string | null }[] = []
test.afterEach(async () => {
  const api = await apiAs('breweryMgr')
  for (const r of restore) await moveTask(api, r.card.id, r.dueOn, null, r.card.production ? 'move_all' : 'move_only')
  restore = []
  await cleanupTasks(created.splice(0))
})

const today = () => denverToday()
const futureKeys = async () => (await getBoard(await apiAs('brewer1'), today(), today())).future.map((c) => c.key)

/**
 * D71: "at the bottom" of a shared list (the Future list, a day) means after
 * every card that was in it before: other workers add theirs meanwhile, after it.
 */
const afterEvery = (keys: string[], key: string, before: string[]) => {
  expect(keys, key).toContain(key)
  for (const k of before) if (k !== key && keys.includes(k)) expect(keys.indexOf(k), `${k} before ${key}`).toBeLessThan(keys.indexOf(key))
}

/** D71: the page's Future list is the one its own board response lists (not a later read). */
const futureAsDrawn = (page: Page, drawn: ReturnType<typeof pageBoards>) =>
  expect(async () => expect(await listKeys(page, 'future-items')).toEqual((await drawn.latest()).future.map((c) => c.key))).toPass()

test('S23c: + Add a task on the Future list adds it at the bottom with no date; it stays after a reload and a range change', async ({ page }) => {
  const title = tempTag('S23c Gas order and Tanks Out')
  const drawn = pageBoards(page)
  await openBoard(page)
  await page.getByTestId('future-add').click()
  await expect(page.getByTestId('task-no-day')).toBeChecked()
  await page.getByTestId('task-title-input').fill(title)
  const before = await futureKeys()
  const saved = boardWrite(page, /^\/api\/boards\/brewery\/tasks$/)
  await page.getByTestId('task-dialog').getByRole('button', { name: 'Save' }).click()
  const task = (await (await saved).json()).data
  created.push(task.id)
  expect(task.due_on).toBeNull()

  await page.reload()
  await futureAsDrawn(page, drawn)
  afterEvery(await futureKeys(), `${task.id}:future`, before)
  await page.getByTestId('board-next').click()
  await expect(card(page, task.id, 'future')).toBeVisible()
})

test('S23d: dragging a Future task onto a day between two tasks puts it there', async ({ page }) => {
  const api = await apiAs('brewer1')
  const day = addDays(today(), 3)
  const x = await createTask(api, { title: tempTag('S23d X'), due_on: day })
  const y = await createTask(api, { title: tempTag('S23d Y'), due_on: day })
  const f = await createTask(api, { title: tempTag('S23d Gas order'), due_on: null })
  created.push(x.id, y.id, f.id)

  await openBoard(page)
  const moved = boardWrite(page, new RegExp(`/${f.id}/move$`))
  await mouseDrag(page, card(page, f.id, 'future'), page.getByTestId(`day-list-${day}`), card(page, y.id, day))
  expect((await moved).request().postDataJSON()).toEqual({ due_on: day, before_id: y.id })
  await page.reload()
  const keys = await (async () => {
    await expect(card(page, f.id, day)).toBeVisible()
    return listKeys(page, `day-list-${day}`)
  })()
  // D71 (probe 4): next to each other in this order (other workers' tasks can come after them meanwhile).
  const at = keys.indexOf(`${x.id}:${day}`)
  expect(keys.slice(at, at + 3)).toEqual([`${x.id}:${day}`, `${f.id}:${day}`, `${y.id}:${day}`])
  await expect(card(page, f.id, 'future')).toHaveCount(0)
})

test('S23e: dragging a day\'s task onto the Future list between two tasks puts it there, logged "→ Future"', async ({ page }) => {
  const api = await apiAs('brewer1')
  const day = addDays(today(), 2)
  const a = await createTask(api, { title: tempTag('S23e A'), due_on: null })
  const b = await createTask(api, { title: tempTag('S23e B'), due_on: null })
  const t = await createTask(api, { title: tempTag('S23e move me'), due_on: day })
  created.push(a.id, b.id, t.id)

  await openBoard(page)
  const moved = boardWrite(page, new RegExp(`/${t.id}/move$`))
  await mouseDrag(page, card(page, t.id, day), page.getByTestId('future-items'), card(page, b.id, 'future'))
  expect((await moved).request().postDataJSON()).toEqual({ due_on: null, before_id: b.id })
  await page.reload()
  await expect(card(page, t.id, 'future')).toBeVisible()
  const keys = await listKeys(page, 'future-items')
  // D71 (probe 2): next to each other in this order (other workers' Future tasks come after them meanwhile).
  const at = keys.indexOf(`${a.id}:future`)
  expect(keys.slice(at, at + 3)).toEqual([`${a.id}:future`, `${t.id}:future`, `${b.id}:future`])
  await expect(card(page, t.id, day)).toHaveCount(0)

  const history = (await (await (await apiAs('breweryMgr')).get('/api/boards/brewery/tasks/history', { params: { task_id: String(t.id) } })).json()).data
  expect(history.find((e: { action: string }) => e.action === 'moved').detail).toMatchObject({ from: { due_on: day }, to: { due_on: null } })
})

test('S23f: Change day… takes a Future task to the bottom of a day five weeks out; Move to Future takes a dated task to the bottom of the list', async ({ page }) => {
  const api = await apiAs('brewer1')
  const target = addDays(today(), 35)
  const f = await createTask(api, { title: tempTag('S23f future'), due_on: null })
  const there = await createTask(api, { title: tempTag('S23f already there'), due_on: target })
  const d = await createTask(api, { title: tempTag('S23f dated'), due_on: addDays(today(), 1) })
  created.push(f.id, there.id, d.id)

  await openBoard(page)
  await page.getByTestId(`task-title-${f.id}:future`).click()
  await page.getByTestId('task-menu-change-day').click()
  await expect(page.getByTestId('change-day-future')).toHaveCount(0)
  await page.getByTestId('change-day-input').fill(target)
  const targetBefore = (await getBoard(api, target, target)).days[0].cards.map((c) => String(c.id))
  const moved = boardWrite(page, new RegExp(`/${f.id}/move$`))
  await page.getByTestId('change-day-confirm').click()
  await moved

  await page.getByTestId(`task-title-${d.id}:${addDays(today(), 1)}`).click()
  await page.getByTestId('task-menu-change-day').click()
  const futureBefore = await futureKeys()
  const moved2 = boardWrite(page, new RegExp(`/${d.id}/move$`))
  await page.getByTestId('change-day-future').click()
  await moved2

  await page.reload()
  await expect(card(page, d.id, 'future')).toBeVisible()
  await expect(card(page, f.id, 'future')).toHaveCount(0)
  afterEvery(await futureKeys(), `${d.id}:future`, futureBefore)
  // f went to the bottom of the target day, after `there` (and after anything else already on it).
  const targetCards = (await getBoard(api, target, target)).days[0].cards.map((c) => String(c.id))
  afterEvery(targetCards, String(f.id), targetBefore)
  expect(targetCards.indexOf(String(there.id))).toBeLessThan(targetCards.indexOf(String(f.id)))
})

test('S23g: checking a Future task asks nothing, shows it done on today "from Future"; Mark not done puts it at the bottom of the list', async ({ page }) => {
  const api = await apiAs('brewer1')
  const f = await createTask(api, { title: tempTag('S23g future'), due_on: null })
  const last = await createTask(api, { title: tempTag('S23g after it'), due_on: null })
  created.push(f.id, last.id)

  const drawn = pageBoards(page)
  await openBoard(page)
  const done = boardWrite(page, new RegExp(`/${f.id}/complete$`))
  await page.getByTestId(`task-check-${f.id}:future`).click()
  await done
  await expect(page.getByTestId('finish-dialog')).toHaveCount(0)
  await page.reload()
  await expect(card(page, f.id, today())).toHaveAttribute('data-done', 'true')
  await expect(page.getByTestId(`task-tag-from-future-${f.id}:${today()}`)).toHaveText('from Future')
  await expect(card(page, f.id, 'future')).toHaveCount(0)

  await page.getByTestId(`task-title-${f.id}:${today()}`).click()
  const futureBefore = await futureKeys()
  const undone = boardWrite(page, new RegExp(`/${f.id}/uncomplete$`))
  await page.getByTestId('task-menu-complete').click()
  await undone
  await page.reload()
  await expect(card(page, f.id, today())).toHaveCount(0)
  afterEvery(await futureKeys(), `${f.id}:future`, futureBefore)
  expect(futureBefore).toContain(`${last.id}:future`)
  await futureAsDrawn(page, drawn)
})

