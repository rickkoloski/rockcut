import type { Page } from '@playwright/test'

/**
 * D70: the page has painted what the last event changed (two animation
 * frames). For checks that something did NOT happen after a click or a drop:
 * React has rendered by then, so a dialog, prompt or request the event would
 * start is there. Not a fixed wait. Don't use it with `page.clock` paused.
 */
export const painted = (page: Page) =>
  page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))))
