import { expect, type Page } from '@playwright/test'

/**
 * D52: the page settings gear (task boards, View Schedule, the Scheduler, the
 * Gantt, Brands, the Ingredient Library, the Buy-a-Beer Board). Its
 * menu holds choices (a heading that opens its options), switches and plain
 * items. These helpers open the gear when it's closed and leave it as the app
 * does: choices and switches keep the menu open, so `closeSettings` ends a run.
 */

const menu = (page: Page) => page.getByRole('menu')

/**
 * D58: a task board saves its settings on the server. A reload or `goto` right
 * after a pick cancels that save (DEV gate: ~75 ms on DEV, instant locally), so
 * a pick on a task board waits for its PUT. A pick that changes nothing sends
 * none; that wait gives up after 2 s. D56 decision 18: so does the Gantt's
 * Tanks choice (`gantt-expand`), saved with the expanded tanks.
 */
export async function boardSettingsSaved(page: Page, act: () => Promise<void>, choice?: string) {
  const path = new URL(page.url()).pathname
  if (!path.startsWith('/tasks/') && !(choice === 'gantt-expand' && path.startsWith('/brewery/production'))) return act()
  const saved = page
    .waitForResponse((r) => r.request().method() === 'PUT' && r.url().includes('/api/me/board_settings/'), { timeout: 2000 })
    .catch(() => null)
  await act()
  await saved
}

export async function openSettings(page: Page, gear: string) {
  if (await menu(page).isVisible()) return
  await page.getByTestId(gear).click()
  await expect(menu(page)).toBeVisible()
}

export async function closeSettings(page: Page) {
  if (!(await menu(page).isVisible())) return
  await page.keyboard.press('Escape')
  // A pick that changes the URL can take focus out of the menu; then a click
  // outside it (the backdrop) closes it. D70: the named backdrop's corner (was the page's (2, 2)).
  try {
    await expect(menu(page)).toBeHidden({ timeout: 1000 })
  } catch {
    await page.getByTestId('settings-menu-backdrop').click({ position: { x: 2, y: 2 } })
    await expect(menu(page)).toBeHidden()
  }
}

/** Pick `value` under a choice heading (e.g. `board-filter` → `board-filter-mine`). */
export async function pickSetting(page: Page, gear: string, choice: string, value: string | number, opts: { close?: boolean } = {}) {
  await openSettings(page, gear)
  const option = page.getByTestId(`${choice}-${value}`)
  if (!(await option.isVisible())) await page.getByTestId(choice).click()
  await boardSettingsSaved(page, () => option.click(), choice)
  if (opts.close !== false) await closeSettings(page)
}

/** What a choice heading says is picked ("All", "My tasks", "2 weeks"). */
export async function settingValue(page: Page, gear: string, choice: string): Promise<string> {
  await openSettings(page, gear)
  const text = (await page.getByTestId(choice).innerText()).split('\n').map((s) => s.trim()).filter(Boolean)
  await closeSettings(page)
  return text[1] ?? ''
}

/** Turn a switch on or off (no-op when it already is). */
export async function setSetting(page: Page, gear: string, toggle: string, on: boolean, opts: { close?: boolean } = {}) {
  await openSettings(page, gear)
  const input = page.getByTestId(toggle)
  if ((await input.isChecked()) !== on) await boardSettingsSaved(page, () => input.locator('xpath=ancestor::li[1]').click())
  await expect(input).toBeChecked({ checked: on })
  if (opts.close !== false) await closeSettings(page)
}

/** Whether a switch is on. */
export async function settingOn(page: Page, gear: string, toggle: string): Promise<boolean> {
  await openSettings(page, gear)
  const on = await page.getByTestId(toggle).isChecked()
  await closeSettings(page)
  return on
}

/** Click a plain item (History, Calendar sync, Export CSV…); the app closes the menu. */
export async function settingsItem(page: Page, gear: string, item: string) {
  await openSettings(page, gear)
  await page.getByTestId(item).click()
}

/** The test ids of the menu's plain items and choice headings, in order (the menu is left closed). */
export async function settingsItems(page: Page, gear: string): Promise<string[]> {
  await openSettings(page, gear)
  const ids = await menu(page).locator('[role="menuitem"][data-testid]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')!))
  await closeSettings(page)
  return ids
}

/**
 * The options under a choice heading (`board-filter` → ['board-filter-all', …]); the menu is left closed.
 * The ids are read once, so options that come from a list the page loads (departments) need `ready`:
 * one of them to wait for first (5911 O9: right after a `goto`, only "All departments" was there yet).
 */
export async function choiceOptions(page: Page, gear: string, choice: string, ready?: string): Promise<string[]> {
  await openSettings(page, gear)
  await page.getByTestId(choice).click()
  if (ready) await expect(menu(page).getByTestId(ready)).toBeVisible()
  const ids = await menu(page)
    .locator(`[data-testid^="${choice}-"]`)
    .evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')!))
  await closeSettings(page)
  return ids
}

/** The board's manager entries (History, Daily items); [] for anyone else. */
export async function boardManagerItems(page: Page): Promise<string[]> {
  return (await settingsItems(page, 'board-settings')).filter((id) => id.startsWith('board-menu-'))
}
