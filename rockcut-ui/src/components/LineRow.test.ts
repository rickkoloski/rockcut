import { describe, expect, it } from 'vitest'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import LineRow, { type LineRowProps } from './LineRow'

// D72 Stop 2 (spec §4.4, §12, decision 37): the shared line row, rendered to
// markup (no DOM in vitest here; Playwright opens its ⋮ menu on the turn screen).
const base: LineRowProps = {
  testId: 'r',
  when: '60 min',
  name: 'Columbus T90 Pellet',
  detail: 'Boil · 60 min',
  lot: { text: 'H-12 · 15.1% AA', onClick: () => {} },
  amount: '1.5 lb',
  check: { addedAt: '', onAddedAt: () => {}, onCheck: () => {} },
  menu: [{ label: 'Change amount or time…', onClick: () => {}, testId: 'r-change' }],
}
const html = (p: Partial<LineRowProps> = {}) => renderToStaticMarkup(h(LineRow, { ...base, ...p }))

describe('LineRow', () => {
  it('desktop: one row with the lot in its own column, Added at and Check, the ⋮ button', () => {
    const out = html({ layout: 'desktop' })
    expect(out).toContain('data-form="row"')
    expect(out).toContain('60 min')
    expect(out).toContain('Columbus T90 Pellet')
    expect(out).toContain('data-testid="r-lot-link"')
    expect(out).toContain('H-12 · 15.1% AA')
    expect(out).toContain('Added at')
    expect(out).toContain('placeholder="Now"')
    expect(out).toContain('data-testid="r-check"')
    expect(out).toContain('data-testid="r-menu"')
    expect(out).toContain('aria-label="Line actions"')
  })

  it('D73: no Added at field when the screen asks as it checks; no hint; what is wrong with it', () => {
    const check = { addedAt: '', onAddedAt: () => {}, onCheck: () => {} }
    for (const layout of ['desktop', 'tablet', 'phone'] as const) {
      const asks = html({ layout, check: { ...check, addedAt: null } })
      expect(asks).not.toContain('Added at')
      expect(asks).toContain('data-testid="r-check"')
      expect(html({ layout, check: { ...check, hint: '' } })).not.toContain('Now')
      expect(html({ layout, check: { ...check, error: 'Enter the time' } })).toMatch(/data-testid="r-added-error"[^>]*>Enter the time/)
    }
  })

  it('tablet: the lot link sits under the name and detail (decision 37)', () => {
    const out = html({ layout: 'tablet' })
    expect(out).toContain('data-form="row-lot-under"')
    // The lot link comes before the amount cell and right after the detail.
    expect(out.indexOf('r-detail')).toBeLessThan(out.indexOf('r-lot-link'))
    expect(out.indexOf('r-lot-link')).toBeLessThan(out.indexOf('r-amount-cell'))
    expect(out).toContain('grid-template-columns:70px minmax(0, 1fr) auto auto 48px')
  })

  it('phone: a card: when, name, ⋮; detail; lot and amount; then Added at and a full-width Check', () => {
    const out = html({ layout: 'phone' })
    expect(out).toContain('data-form="card"')
    const order = ['r-when', 'r-name', 'r-menu', 'r-detail', 'r-lot-link', 'r-amount-cell', 'r-added-at', 'r-check'].map((id) => out.indexOf(`data-testid="${id}"`))
    expect(order.every((i) => i >= 0)).toBe(true)
    expect([...order].sort((a, b) => a - b)).toEqual(order)
  })

  it('a checked line shows what was recorded, no Check', () => {
    const out = html({ layout: 'desktop', check: null, done: '✓ Added 09:50 · Ana' })
    expect(out).toContain('data-testid="r-checked"')
    expect(out).toContain('✓ Added 09:50 · Ana')
    expect(out).not.toContain('data-testid="r-check"')
  })

  it('Check disabled with its reason (before Start, decision 12)', () => {
    const out = html({ layout: 'desktop', check: { ...base.check!, disabledReason: 'Start the turn to check lines off.' } })
    expect(out).toContain('data-testid="r-check-why"')
    expect(out).toContain('aria-label="Start the turn to check lines off."')
    expect(out).toMatch(/<button[^>]*disabled=""[^>]*data-testid="r-check"/)
  })

  it('no menu items: no ⋮ button; a lot without a handler is plain text', () => {
    const out = html({ layout: 'desktop', menu: [], lot: { text: 'HA1', onClick: null } })
    expect(out).not.toContain('data-testid="r-menu"')
    expect(out).toMatch(/<span[^>]*data-testid="r-lot-link"[^>]*>HA1</)
  })

  it('Stop 3: a countdown shows in place of when', () => {
    expect(html({ layout: 'desktop', countdown: 'in 27:10' })).toContain('in 27:10')
  })
})
