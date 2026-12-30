import { expect, type Page } from '@playwright/test'
import { painted, transitionsDone } from './settle'

type NavOptions = {
  /** Go here first and wait for the nav (a Brewery-home device's `/` lands on its board). */
  from?: string
  /** Phone width: open the drawer first. */
  phone?: boolean
  /** Click the section heading even when the item shows (a test of the heading opening its pages). */
  toggle?: boolean
}

/**
 * D74 Stop 6b: the left nav's `section` → `item`, the one way every spec
 * takes it. Asked before `/api/me` was in, "is the item showing?" saw no nav;
 * clicked while the section was still opening (its Collapse), the item moved
 * under the pointer and the click went nowhere (carry-ins e, d68-stop-0
 * Stop 0b). So: the nav is in with its departments (they name and order the
 * sections) and the URL has settled (the `/` redirect runs right after the
 * nav first renders), the section is opened only if the item isn't showing,
 * and the item is clicked once the section has finished opening. The caller
 * checks the URL.
 */
export async function openNavItem(page: Page, section: string, item: string, { from, phone = false, toggle = false }: NavOptions = {}) {
  if (from !== undefined) {
    const departments = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/departments' && r.ok())
    await page.goto(from)
    await departments
  }
  if (phone) await page.getByRole('button', { name: 'Open navigation' }).click()
  const nav = page.locator('.MuiDrawer-paper:visible')
  const heading = nav.getByText(section, { exact: true })
  await expect(heading).toBeVisible()
  await settledUrl(page)
  await transitionsDone(page, nav)
  const target = nav.getByText(item, { exact: true })
  if (toggle || !(await target.isVisible())) {
    await heading.click()
    await expect(target, `${section} opens to ${item}`).toBeVisible()
    await transitionsDone(page, nav)
  }
  await target.click()
}

/** The URL is the same across two paints (a redirect, if any, has run). */
async function settledUrl(page: Page) {
  await expect
    .poll(async () => {
      const before = page.url()
      await painted(page)
      return page.url() === before
    }, { message: 'the URL settles' })
    .toBe(true)
}
