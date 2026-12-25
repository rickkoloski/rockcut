import { writeFileSync } from 'node:fs'
import { test, expect, type Page } from '@playwright/test'
import { authFile } from '../../config/test-env'
import { A, B, openRecipe, openRecipes, retire, saved, showBrewLog, tempCopy } from './helpers'

// D68 §13 "Brew Log" (Stop 4): the printed sheet, layout B (§2.34–2.37, §7).
// Reached by tapping through: the editor's Show Brew Log, the recipe list's
// row action, and the brewhouse device. "One page" is Chromium's PDF at
// Letter (the print CSS: @page letter portrait, 0.5 in margins) with one
// page, and no cell cut off (every cell's scrollWidth ≤ clientWidth after
// the fit).

test.beforeEach(() => test.slow())

/** Pages in a PDF Chromium wrote (its page objects). */
const pdfPages = (pdf: Buffer) => (pdf.toString('latin1').match(/\/Type\s*\/Page(?![a-zA-Z])/g) ?? []).length

/** The sheet as printed: one Letter page, nothing overflowing, no app chrome. */
async function printsOnePage(page: Page) {
  const sheet = page.getByTestId('brew-log-sheet')
  await expect(sheet).toHaveAttribute('data-fits', 'true')
  const over = await sheet.evaluate((el) => ({
    tall: el.scrollHeight > el.clientHeight,
    cells: Array.from(el.querySelectorAll('td, th'))
      .filter((c) => c.scrollWidth > c.clientWidth)
      .map((c) => c.textContent),
  }))
  expect(over).toEqual({ tall: false, cells: [] })
  // D72 Stop 6e lead decisions 1 (Matt): the Hop cell has the short form ("T90", "Cryo", "Leaf"), the
  // Lot / AA cell no "AA". The smallest font a hop or lot cell needed, as an annotation for the Runs.
  const hops = await sheet.getByTestId(/^brew-log-hop-\d+$/).evaluateAll((rows) =>
    rows.map((r) => {
      const [lot, hop] = [r.children[0] as HTMLElement, r.children[1] as HTMLElement]
      return { lot: lot.textContent ?? '', hop: hop.textContent ?? '', px: Math.min(parseFloat(getComputedStyle(lot).fontSize), parseFloat(getComputedStyle(hop).fontSize)) }
    }),
  )
  expect(hops.filter((h) => / (T90 Pellet|Whole leaf)$/.test(h.hop) || /% AA\b/.test(h.lot))).toEqual([])
  if (hops.length) test.info().annotations.push({ type: 'hop-font-min', description: `${Math.min(...hops.map((h) => h.px))} px` })
  await page.emulateMedia({ media: 'print' })
  // Only the sheet prints: no nav, top bar, or pickers.
  await expect(page.getByTestId('brew-log-controls')).toBeHidden()
  await expect(page.locator('.MuiDrawer-paper')).toBeHidden()
  await expect(sheet).toBeVisible()
  const pdf = await page.pdf({ format: 'Letter' })
  expect(pdfPages(pdf)).toBe(1)
  await page.emulateMedia({ media: 'screen' })
  return pdf
}

/** With BREW_LOG_PDF_DIR set, the PDFs go there too (for the lead). */
function savePdf(name: string, pdf: Buffer) {
  if (process.env.BREW_LOG_PDF_DIR) writeFileSync(`${process.env.BREW_LOG_PDF_DIR}/${name}.pdf`, pdf)
}

const steps = (page: Page) =>
  page
    .getByTestId('brew-log-steps')
    .locator('tr')
    .evaluateAll((rows) => rows.map((r) => [r.getAttribute('data-kind'), r.children[0].textContent, r.children[2].textContent, r.getAttribute('data-split')]))

test.describe('brewer1', () => {
  test.use({ storageState: authFile('brewer1') })

  test('from [SEED] A, Show Brew Log: one Letter page; the steps and targets as §7; turn 2 says Turn 2; the draft prints its name and "based on 1.0"', { tag: '@smoke' }, async ({ page: editor }, info) => {
    await openRecipe(editor, A)
    // Stop 7 gap 1: in its own tab.
    const page = await showBrewLog(editor)
    await expect(page).toHaveURL(/\/brew-log\?turn=1$/)
    await expect(page.getByTestId('brew-log-recipe')).toHaveText(A)
    await expect(page.getByTestId('brew-log-title')).toHaveText('Version 1.0 · Turn 1')
    // §7 header lines, as the server words them.
    await expect(page.getByTestId('brew-log-yield')).toHaveText(/^\d+\.\d{2} bbl {2}• {2}\d+\.\d%$/)
    // D72 Stop 6e §2 (Matt): the labels say °P and "Calc"; the numbers don't.
    const label = (testId: string) => page.getByTestId('brew-log-header').locator('tr', { has: page.getByTestId(testId) }).locator('td').first()
    await expect(label('brew-log-og')).toHaveText('Calc OG & Effective OG (°P)')
    await expect(label('brew-log-srm')).toHaveText('Calc Color (SRM)')
    await expect(page.getByTestId('brew-log-og')).toHaveText(/^\d+\.\d {2}• {2}\d+\.\d(, no brand target| on \d+\.\d brand target)$/)
    await expect(page.getByTestId('brew-log-ibu')).toHaveText(/^\d+\.\d calc (on \d+\.\d brand target|, no brand target)$/)
    await expect(page.getByTestId('brew-log-srm')).toHaveText(/^\d+\.\d(, no brand target| on \d+\.\d brand target)$/)
    // Batch #, Date, Brewer: blank boxes.
    for (const label of ['Batch #', 'Date', 'Brewer']) await expect(page.getByTestId('brew-log-header').locator('tr', { hasText: label }).locator('td').nth(1)).toHaveText('')

    // §7 brew steps for A: a time row (bold) or a reading row (indented), the target at the right.
    expect(await steps(page)).toEqual([
      ['time', 'Mash-in', '', 'false'],
      ['reading', 'Strike temp / pH', '', 'true'],
      ['time', 'Rest', '60 min', 'false'],
      ['reading', 'Temp / pH', '152 °F', 'true'], // D72 Stop 6e §6: the first rest has a pH too
      ['time', 'Vorlauf', '15 min', 'false'],
      ['time', 'Lauter start', '', 'false'],
      ['reading', 'Mash temp', '152 °F', 'false'],
      ['reading', 'First gravity / pH', '', 'true'],
      ['time', 'Lauter end', '90 min', 'false'],
      ['reading', 'Max temp', '', 'false'],
      ['reading', 'Last gravity / pH', '', 'true'],
      ['reading', 'Kettle temp', '', 'false'],
      ['time', 'Boil', '60 min', 'false'],
      ['reading', 'Kettle vol', expect.stringMatching(/^\d+\.\d{2} bbl$/), 'false'],
      ['reading', 'Preboil gravity / pH', expect.stringMatching(/^\d+\.\d °P$/), 'true'],
      // D72 Stop 6e §6: no addition rows in the steps.
      ['time', 'Flame out', '', 'false'],
      ['reading', 'Kettle vol', expect.stringMatching(/^\d+\.\d{2} bbl$/), 'false'],
      // Stop 4 fix 1: the whirl minutes and the rest in effect (settings 20 and 20), never their sum.
      ['time', 'Whirlpool', '20 min', 'false'],
      ['time', 'Whirl rest', '20 min', 'false'],
      ['time', 'Knockout start', '', 'false'],
      ['reading', 'OG / Knockout pH', expect.stringMatching(/^\d+\.\d °P$/), 'true'],
      ['time', 'Knockout end', '', 'false'],
      ['time', 'Pitch [SEED] Sample Ale Yeast', 'Selection needed', 'false'], // D72 7093: no batch, no weight to pitch
      ['reading', 'HeatX temp', '', 'false'],
      ['reading', 'Ferm temp', '68 °F', 'false'],
      ['reading', 'Set temp', '66 °F', 'false'],
    ])
    // Time rows bold at the left; reading rows indented; no column headers on the steps.
    const first = page.getByTestId('brew-log-step-0-label')
    const reading = page.getByTestId('brew-log-step-1-label')
    expect(await first.evaluate((el) => getComputedStyle(el).fontWeight)).toBe('700')
    expect(Number.parseFloat(await reading.evaluate((el) => getComputedStyle(el).paddingLeft))).toBeGreaterThan(Number.parseFloat(await first.evaluate((el) => getComputedStyle(el).paddingLeft)))
    await expect(page.getByTestId('brew-log-steps').locator('th')).toHaveCount(0)
    // Kettle fill: bbl 3 up, four equal reading columns, blank.
    const fill = page.getByTestId('brew-log-kettle-fill')
    await expect(fill.locator('tr').first()).toHaveText('bblG-gravG-pHK-gravK-pH') // D72 Stop 6e: gravity first
    await expect(fill.locator('tr').nth(1).locator('td').first()).toHaveText('3')
    const widths = await fill.locator('tr').nth(1).locator('td').evaluateAll((tds) => tds.slice(1).map((td) => Math.round(td.getBoundingClientRect().width)))
    expect(new Set(widths).size).toBe(1)
    // D72 Stop 6e §4: IBU over Calc and Act, the two header rows one row tall; Calc filled from the start, Act blank.
    const hops = page.getByTestId('brew-log-hops')
    await expect(page.getByTestId('brew-log-hops-ibu-head')).toHaveText('IBU')
    await expect(hops.locator('tr.h2').nth(1)).toHaveText('CalcAct')
    const [head, row] = await Promise.all([
      hops.locator('tr.h2').evaluateAll((trs) => trs.reduce((h, tr) => h + tr.getBoundingClientRect().height, 0)),
      page.getByTestId('brew-log-hop-0').evaluate((tr) => tr.getBoundingClientRect().height),
    ])
    expect(Math.abs(head - row)).toBeLessThanOrEqual(3)
    await expect(page.getByTestId('brew-log-hop-0-calc')).toHaveText(/^\d+\.\d$/)
    await expect(page.getByTestId('brew-log-hop-0-ibu')).toHaveText('')
    await expect(hops.locator('tr').last().locator('td').first()).toHaveText('Totals')
    await expect(page.getByTestId('brew-log-hop-total-calc')).toHaveText((await page.getByTestId('brew-log-ibu').textContent())!.split(' ')[0])
    await expect(page.getByTestId('brew-log-hop-total-lb')).toHaveText(/^\d+\.\d+$/)

    const pdf = await printsOnePage(page)
    await info.attach('A brew log', { body: pdf, contentType: 'application/pdf' })
    savePdf('a', pdf)

    // Turn 2.
    await page.getByRole('combobox', { name: /^Turn/ }).click()
    await page.getByRole('option', { name: 'Turn 2' }).click()
    await expect(page).toHaveURL(/turn=2$/)
    await expect(page.getByTestId('brew-log-title')).toHaveText('Version 1.0 · Turn 2')

    // The draft (the version picker): its name and "based on 1.0".
    await page.getByRole('combobox', { name: /^Version/ }).click()
    await page.getByRole('option', { name: /^Draft 1 · based on 1\.0/ }).click()
    await expect(page.getByTestId('brew-log-title')).toHaveText('Draft 1 · based on 1.0 · Turn 2')
    await printsOnePage(page)

    // Back to the recipe.
    await page.getByTestId('brew-log-back').click()
    await expect(page.getByTestId('recipe-version-label')).toHaveText('Draft 1 · based on 1.0')
  })

  test('the recipe list has a Brew Log row action (the version in use)', async ({ page: list }) => {
    await openRecipes(list)
    const link = list.getByRole('link', { name: B, exact: true })
    const id = Number((await link.getAttribute('href'))!.split('/').pop())
    const page = await showBrewLog(list, list.getByTestId(`recipes-brew-log-${id}`))
    await expect(page.getByTestId('brew-log-recipe')).toHaveText(B)
    await expect(page.getByTestId('brew-log-title')).toHaveText('Version 1.0 · Turn 1')
    await printsOnePage(page)
  })

  test('the longest shape fits one Letter page: a copy of B (three mash rests, a hop stand) grown to 10 hop lines, 6 grains, and 4 additions', async ({ page: start }, info) => {
    let page = start
    const c = await tempCopy(page, B, 'BL longest')
    try {
      const add = async (section: string, search: string, option: RegExp) => {
        await page.getByTestId(`${section}-new-name`).click()
        await page.getByTestId(`${section}-new-name`).fill(search)
        await page.getByRole('option', { name: option }).first().click()
        await saved(page)
      }
      // B has 2 grains, 4 hop lines (3 brew day, 1 dry), 3 additions; three mash rests and a hop stand.
      for (const g of ['2-Row', 'Crystal 40', 'Pilsner', 'Munich']) await add('grist', `Sample ${g}`, new RegExp(`\\[SEED\\] Sample ${g}`))
      for (const h of ['Columbus T90 Pellet', 'Cascade T90 Pellet', 'Magnum T90 Pellet', 'Citra T90 Pellet', 'Citra Cryo', 'Mosaic Whole leaf'])
        await add('hop_brew_day', `Sample ${h.split(' ')[0]}`, new RegExp(`\\[SEED\\] Sample ${h}`))
      await add('sugar', 'Sample Dextrose', /\[SEED\] Sample Dextrose/)

      const editor = page
      page = await showBrewLog(editor)
      await expect(page.getByTestId('brew-log-recipe')).toHaveText(c.name)
      await expect(page.getByTestId('brew-log-title')).toHaveText(`Draft 1 · based on "${B}" 1.0 · Turn 1`)
      await expect(page.getByTestId('brew-log-grist').locator('tr')).toHaveCount(1 + 6 + 1)
      // D72 Stop 6e §4: two header rows, the 10 hops and Totals.
      await expect(page.getByTestId('brew-log-hops').locator('tr')).toHaveCount(2 + 10 + 1)
      await expect(page.getByTestId('brew-log-additions').locator('tr')).toHaveCount(1 + 4)
      const all = await steps(page)
      const labels = all.map((s) => s[1])
      expect(labels.filter((l) => l === 'Rest' || l === 'Mash step')).toHaveLength(3)
      // With a hop stand (Stop 4 fix 1): the cooling minutes, then the hop stand's whirl and rest.
      const target = (label: string) => all.find((s) => s[1] === label)![2]
      expect([target('Hop stand'), target('Whirlpool'), target('Whirl rest')]).toEqual(['15 min', '20 min', '20 min'])
      // Fix 3: an `each` product prints its pack word in the additions (D72 Stop 6e §6: no longer in the steps).
      await expect(page.getByTestId('brew-log-additions').locator('tr', { hasText: 'Whirlfloc' }).locator('td').nth(1)).toHaveText('tablets')
      expect(labels).not.toContain('[SEED] Sample Whirlfloc')
      // Fix 2: the hops added without minutes have a blank When, never "0 min".
      const whens = await page.getByTestId('brew-log-hops').locator('tr[data-testid^="brew-log-hop-"] td:nth-child(4)').allTextContents()
      expect(whens.filter((w) => w === '')).toHaveLength(6)
      expect(whens).not.toContain('0 min')
      const pdf = await printsOnePage(page)
      await info.attach('longest brew log', { body: pdf, contentType: 'application/pdf' })
      savePdf('longest', pdf)
    } finally {
      await retire(c.id)
    }
  })
})

test.describe('the brewhouse device', () => {
  test.use({ storageState: authFile('breweryDevice') })

  test('opens the Brew Log and prints it; no edit controls', async ({ page: editor }) => {
    // The Brew Log opens in its own tab (Stop 7 gap 1): stub print on every tab.
    await editor.context().addInitScript(() => {
      ;(window as unknown as { printed: number }).printed = 0
      window.print = () => {
        ;(window as unknown as { printed: number }).printed++
      }
    })
    await editor.goto('/')
    const nav = editor.locator('.MuiDrawer-paper:visible')
    const item = nav.getByText('Recipes', { exact: true })
    if (!(await item.isVisible())) await nav.getByText('Brewery', { exact: true }).click()
    await item.click()
    await editor.getByRole('link', { name: A, exact: true }).click()
    const page = await showBrewLog(editor)
    await expect(page.getByTestId('brew-log-title')).toHaveText('Version 1.0 · Turn 1')
    // Nothing to edit: only the pickers (MUI selects), Print, and Back.
    await expect(page.locator('main input:not([type="hidden"]):not(.MuiSelect-nativeInput), main select, main textarea')).toHaveCount(0)
    for (const id of ['recipe-publish', 'recipe-new-draft', 'recipe-discard']) await expect(page.getByTestId(id)).toHaveCount(0)
    await page.getByTestId('brew-log-print').click()
    expect(await page.evaluate(() => (window as unknown as { printed: number }).printed)).toBe(1)
    await printsOnePage(page)
  })
})
