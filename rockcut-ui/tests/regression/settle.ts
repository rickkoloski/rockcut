import { expect, type Locator, type Page } from '@playwright/test'

/**
 * D70: the page has painted what the last event changed (two animation
 * frames). For checks that something did NOT happen after a click or a drop:
 * React has rendered by then, so a dialog, prompt or request the event would
 * start is there. Not a fixed wait. Don't use it with `page.clock` paused.
 */
export const painted = (page: Page) =>
  page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))))

/**
 * D74 Stop 6: the transitions inside `scope` (or its nearest MUI popover) have
 * finished: a menu's Grow, a nav section's Collapse. Clicked mid-transition,
 * the target moves under the pointer between mousedown and mouseup, so the
 * click goes to its parent and does nothing. Waits two frames first, so a
 * transition the last event started is running. Spinners never finish, so
 * they're left out.
 */
export async function transitionsDone(page: Page, scope: Locator) {
  await expect(scope).toBeVisible()
  await painted(page)
  await scope.evaluate((el) =>
    Promise.allSettled(
      (el.closest('.MuiPopover-root') ?? el)
        .getAnimations({ subtree: true })
        .filter((a) => a.effect?.getTiming().iterations !== Infinity)
        .map((a) => a.finished),
    ),
  )
}

/** D74 Stop 6: an MUI select's menu, showing `option`, has finished opening, so a click on the option picks it. */
export const menuOpened = transitionsDone

/** D74 Stop 6: open an MUI single select, pick `option` once the menu is open, and wait for the menu to close. */
export async function pickOption(page: Page, select: Locator, option: Locator) {
  await select.click()
  await menuOpened(page, option)
  await option.click()
  await expect(option, 'the menu closes on the pick').toBeHidden()
}
