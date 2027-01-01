import { expect, type Locator, type Page } from '@playwright/test'

// D73 Stop 7b (gap 10): what a dialog does while its save is out. Saves only
// are held or cut; reads go through.

/** How a held save ends: cut (no connection), never answered, or let through. */
type Mode = 'hold' | 'cut' | 'never' | 'pass'

export async function saveRoute(page: Page, url: string | RegExp) {
  let mode: Mode = 'hold'
  let waiting: (() => void)[] = []
  await page.route(url, async (route) => {
    if (route.request().method() === 'GET') return route.fallback()
    if (mode === 'hold') await new Promise<void>((r) => waiting.push(r))
    if (mode === 'never') return
    return mode === 'cut' ? route.abort('connectionreset') : route.fallback()
  })
  return (next: Mode) => {
    mode = next
    for (const go of waiting) go()
    waiting = []
  }
}

/** Longer than the screens wait for a save's answer (SAVE_TIMEOUT_MS, 20 s). */
const GIVES_UP = 35_000

/**
 * `save` is pressed and its answer held: Escape, a tap outside, and Cancel
 * leave the dialog open, Back asks first, a cut save keeps the dialog with
 * its reason and what was typed, one never answered ends the same way, and
 * Retry saves and closes. `prefix`: the dialog's test ids ("turn-correct").
 */
export async function expectHeldOpen(page: Page, d: { dialog: Locator; save: Locator; cancel: Locator; prefix: string; url: string | RegExp; typed?: { field: Locator; value: string }; never?: boolean }) {
  const answer = await saveRoute(page, d.url)
  const saving = page.getByTestId(`${d.prefix}-saving`)
  const error = page.getByTestId(`${d.prefix}-error`)
  const warning = page.getByTestId('unsaved-warning')
  const kept = async () => {
    await expect(d.dialog).toBeVisible()
    if (d.typed) await expect(d.typed.field).toHaveValue(d.typed.value)
  }
  const at = page.url()

  await d.save.click()
  await expect(saving).toBeVisible()
  await expect(d.cancel).toBeDisabled()
  await page.keyboard.press('Escape')
  await page.mouse.click(4, 4)
  await expect(saving).toBeVisible()
  await kept()

  // Back: the page asks, and staying changes nothing.
  await page.goBack()
  await expect(warning).toBeVisible()
  await warning.getByRole('button', { name: 'Stay' }).click()
  await expect(warning).toHaveCount(0)
  expect(page.url()).toBe(at)
  await kept()

  // The save fails while the question is open: it doesn't leave by itself.
  await page.goBack()
  await expect(warning).toBeVisible()
  answer('cut')
  await expect(error).toContainText('Not saved')
  await expect(warning).toBeVisible()
  await warning.getByRole('button', { name: 'Stay' }).click()
  await expect(warning).toHaveCount(0)
  await kept()

  if (d.never !== false) {
    answer('never')
    await page.getByTestId(`${d.prefix}-retry`).click()
    await expect(saving).toBeVisible()
    await expect(error).toContainText('Not saved', { timeout: GIVES_UP })
    await kept()
  }

  answer('pass')
  await page.getByTestId(`${d.prefix}-retry`).click()
  await expect(d.dialog).toHaveCount(0)
  await page.unroute(d.url)
}

/** At phone width: Back closes nothing while the save is out; once it has failed, Back closes the dialog as always. */
export async function expectBackWaits(page: Page, d: { dialog: Locator; save: Locator; prefix: string; url: string | RegExp }) {
  const answer = await saveRoute(page, d.url)
  const at = page.url()
  await d.save.click()
  await expect(page.getByTestId(`${d.prefix}-saving`)).toBeVisible()
  await page.goBack()
  await expect(page.getByTestId(`${d.prefix}-saving`)).toBeVisible()
  await expect(page.getByTestId('unsaved-warning')).toHaveCount(0)
  expect(page.url()).toBe(at)
  answer('cut')
  await expect(page.getByTestId(`${d.prefix}-error`)).toContainText('Not saved')
  await page.goBack()
  await expect(d.dialog).toHaveCount(0)
  expect(page.url()).toBe(at)
  await page.unroute(d.url)
}
