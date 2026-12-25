import { expect, type Page } from '@playwright/test'

// D72 Stop 1: the turn screen's stages (spec §4.3). D66's specs check lines
// and readings across the whole turn; the redesign shows them in collapsible
// stages, so those specs open every stage first (kept open for the browser
// session, L2, so a reload keeps them open).

export const stage = (page: Page, id: string) => page.getByTestId(`turn-stage-${id}`)

/** Open every closed stage on the turn screen. */
export async function openTurnStages(page: Page) {
  await expect(page.getByTestId('turn-stages')).toBeVisible()
  const closed = page.locator('section[data-testid^="turn-stage-"][data-open="false"]')
  await expect(async () => {
    const n = await closed.count()
    for (let i = 0; i < n; i++) await closed.first().getByRole('button', { expanded: false }).first().click()
    expect(await closed.count()).toBe(0)
  }).toPass({ timeout: 15_000 })
}

/** The stage ids in the order shown. */
export async function stageOrder(page: Page): Promise<string[]> {
  return page.locator('section[data-testid^="turn-stage-"]').evaluateAll((els) => els.map((e) => (e.getAttribute('data-testid') ?? '').replace('turn-stage-', '')))
}

/**
 * D72 Stop 2 (decision 11): a line's ⋮ menu item. `row` is the line's test id
 * ("turn-line-12", "turn-salt-3-mash"); `action` the item's suffix: `change`
 * (Change amount or time…), `lot-pick` (Change lot or split lots…), `remove`,
 * `correct` (Correct amount, lot, or time added…) or `uncheck`.
 */
export async function lineAction(page: Page, row: string, action: 'change' | 'lot-pick' | 'remove' | 'correct' | 'uncheck') {
  await page.getByTestId(`${row}-menu`).click()
  await page.getByTestId(`${row}-${action}`).click()
}
