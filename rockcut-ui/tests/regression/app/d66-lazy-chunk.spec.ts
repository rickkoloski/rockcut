import { test, expect } from '@playwright/test'
import { authFile } from '../../config/test-env'

// D66 Stop 0 (code splitting): a page's chunk that fails to load (an old
// tab after a deploy: its build's chunks are gone) reloads the page once, onto
// the build being served, instead of a blank page. A second failure within
// 30 s goes to the error boundary. Here the chunk is the dev server's module
// for the Brands page locally, and the built chunk on DEV
// (/assets/BrandsList-<hash>.js); the same lazy wrapper serves both.

test.use({ storageState: authFile('brewer1') })

const BRANDS_MODULE = /\/(src\/pages\/brands\/BrandsList\.tsx|assets\/BrandsList-[\w-]+\.js)(\?|$)/

test('a failed page chunk reloads once and the page shows', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.MuiDrawer-paper:visible')).toBeVisible()
  let failed = 0
  await page.route(BRANDS_MODULE, (route) => (failed++ === 0 ? route.abort('failed') : route.continue()))
  const reloaded = page.waitForEvent('load')
  // In-app move, so the module is asked for by the lazy import.
  await page.evaluate(() => {
    window.history.pushState({}, '', '/brands')
    window.dispatchEvent(new PopStateEvent('popstate'))
  })
  await reloaded
  await expect(page).toHaveURL(/\/brands$/)
  await expect(page.getByRole('heading', { name: 'Brands' }).first()).toBeVisible()
  expect(failed).toBeGreaterThanOrEqual(2)
  await expect(page.getByTestId('app-error')).toHaveCount(0)
})

test('failing again within 30 s shows the error boundary, not a blank page', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.MuiDrawer-paper:visible')).toBeVisible()
  await page.route(BRANDS_MODULE, (route) => route.abort('failed'))
  const reloaded = page.waitForEvent('load')
  await page.evaluate(() => {
    window.history.pushState({}, '', '/brands')
    window.dispatchEvent(new PopStateEvent('popstate'))
  })
  await reloaded
  // After the one reload the page itself asks for the chunk again and fails: the boundary.
  await expect(page.locator('body')).not.toBeEmpty()
  await expect(page.getByRole('button', { name: /Reload/i })).toBeVisible()
})
