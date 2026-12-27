import { test, expect } from '@playwright/test'
import { authFile } from '../../config/test-env'
import {
  addDays,
  apiAs,
  boardWrite,
  cleanupTasks,
  createTask,
  denverToday,
  getBoard,
  listKeys,
  moveTask,
  openBoard,
  tempTag,
  type ApiCard,
} from '../brewery/taskBoardHelpers'
import { resetBoardSettingsAroundEach } from '../boardSettings'

// D71 (lead): the Brewery board tests that act on a whole shared list, moved here from
// task-board-range (S20, S21) and task-board-future (S23h, S23i). Move all to today moves
// every overdue task on the board; S23h needs no overdue task anywhere; S23i empties the
// Future list. Beside other workers they'd move those workers' tasks away, and their new
// tasks would show up here. Project `brewery-solo`: one worker, a runner stage of its own
// after stage 4 (not beside d58, which reads the Brewery board and the same personas), and
// the original personas (not a copying project). tests/impact.ts records it.

test.use({ storageState: authFile('brewer1'), viewport: { width: 1600, height: 1000 } })
// D58: the board settings are brewer1's own, on the server: back to the defaults around each test
// (as task-board-range and -future did), so a filter left on can't hide tasks from the counts.
resetBoardSettingsAroundEach()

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
const titlesIn = (cards: ApiCard[]) => cards.map((c) => c.title)

// From task-board-range.spec.ts.
test.describe('Move all to today', () => {
  // Every open past task moves, the seed's too; they go back afterwards.
  let restore: ApiCard[] = []
  test.afterEach(async () => {
    const api = await apiAs('breweryMgr')
    for (const c of restore.filter((c) => !c.title.startsWith('[TEST-TEMP]'))) await moveTask(api, c.id, c.due_on)
    restore = []
  })

  test('S20, S21: confirm, then today has its own tasks first and the others oldest-first; the card goes away', async ({ page }) => {
    const api = await apiAs('brewer1')
    const t3 = await createTask(api, { title: tempTag('S20 three days ago'), due_on: addDays(today(), -3) })
    const t2 = await createTask(api, { title: tempTag('S20 two days ago'), due_on: addDays(today(), -2) })
    const t1 = await createTask(api, { title: tempTag('S20 yesterday'), due_on: addDays(today(), -1) })
    created.push(t3.id, t2.id, t1.id)
    const before = await getBoard(api, today(), today())
    // D49: the linked tasks (the seed's steps) stay; they move with their steps.
    const [movable, linked] = [before.unfinished.filter((c) => !c.production), before.unfinished.filter((c) => c.production)]
    restore = movable
    const ownToday = before.days[0].cards.filter((c) => c.due_on === today())
    const n = movable.length

    await openBoard(page)
    await page.getByTestId('unfinished-move-all').click()
    const confirm = page.getByRole('dialog').filter({ hasText: `Move ${n} unfinished tasks to today?` })
    await expect(confirm).toBeVisible()
    const moved = boardWrite(page, /\/move_overdue_to_today$/)
    await confirm.getByRole('button', { name: 'Move' }).click()
    expect((await (await moved).json()).moved).toBe(n)
    await page.reload()
    await expect(page.getByTestId(`day-${today()}`)).toBeVisible()
    // S21: the card goes away, unless linked tasks are still on it (then Move all does).
    if (linked.length === 0) await expect(page.getByTestId('unfinished-card')).toHaveCount(0)
    else {
      await expect.poll(() => listKeys(page, 'unfinished-list')).toEqual(linked.map((c) => c.key))
      await expect(page.getByTestId('unfinished-move-all')).toHaveCount(0)
    }

    const after = (await getBoard(api, today(), today())).days[0].cards.filter((c) => c.due_on === today())
    expect(titlesIn(after)).toEqual([...titlesIn(ownToday), ...titlesIn(movable)])
    const mine = titlesIn(after).filter((t) => [t3.title, t2.title, t1.title].includes(t))
    expect(mine).toEqual([t3.title, t2.title, t1.title])

    const history = (await (await (await apiAs('breweryMgr')).get('/api/boards/brewery/tasks/history')).json()).data as { task_id: number; action: string }[]
    for (const t of [t3, t2, t1]) expect(history.filter((e) => e.task_id === t.id && e.action === 'moved')).toHaveLength(1)
  })
})

// From task-board-future.spec.ts.
test('S23h: with open Future tasks and nothing overdue, there is no Unfinished card and the Future count shows them', async ({ page }) => {
  const api = await apiAs('brewer1')
  // Clear the overdue tasks out of the way (put back after).
  const board = await getBoard(api, today(), today())
  for (const c of board.unfinished) {
    restore.push({ card: c, dueOn: c.due_on })
    // A linked brew day moves its batch with it (D56 decision 13), and comes back the same way.
    await moveTask(await apiAs('breweryMgr'), c.id, addDays(today(), 60), null, c.production ? 'move_all' : 'move_only')
  }
  for (let i = 0; i < 3; i++) created.push((await createTask(api, { title: tempTag(`S23h future ${i}`), due_on: null })).id)
  const open = (await getBoard(api, today(), today())).future.filter((c) => !c.done).length

  await openBoard(page)
  await expect(page.getByTestId('future-list')).toBeVisible()
  await expect(page.getByTestId('unfinished-card')).toHaveCount(0)
  await expect(page.getByTestId('unfinished-move-all')).toHaveCount(0)
  await expect(page.getByTestId('future-count')).toHaveText(String(open))
})

test('S23i: an empty Future list still shows, with "Nothing here. Drag a task here or add one."', async ({ page }) => {
  const api = await apiAs('breweryMgr')
  const board = await getBoard(api, today(), today())
  for (const c of board.future) {
    restore.push({ card: c, dueOn: null })
    await moveTask(api, c.id, addDays(today(), 60))
  }

  await openBoard(page)
  await expect(page.getByTestId('future-empty')).toHaveText('Nothing here. Drag a task here or add one.')
  await expect(page.getByTestId('future-count')).toHaveText('0')
  await expect(page.getByTestId('future-add')).toBeVisible()
})
