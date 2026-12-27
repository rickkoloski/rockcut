import { describe, expect, it } from 'vitest'
import { createElement as h, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import Stage, { type StageProps } from './Stage'
import { STAGE_CHIP_TEXT } from './stageChip'

// D72 Stop 1 (spec §4.3, §12): the shared stage card, rendered to markup
// (no DOM in vitest here; Playwright clicks it on the turn screen).
const html = (props: StageProps, child?: ReactElement) => renderToStaticMarkup(h(Stage, { testId: 's', ...props }, child))
const inside = () => h('p', null, 'inside')

describe('Stage', () => {
  it('shows the name, the summary and the chip; closed by default (no body)', () => {
    const out = html({ name: 'Boil', summary: 'Started 09:48', chip: 'now' }, inside())
    expect(out).toContain('Boil')
    expect(out).toContain('Started 09:48')
    expect(out).toContain('>Now<')
    expect(out).toContain('aria-expanded="false"')
    expect(out).toContain('data-chip="now"')
    expect(out).not.toContain('inside')
  })

  it('uncontrolled: defaultOpen shows the body', () => {
    const out = html({ name: 'Mash', defaultOpen: true }, inside())
    expect(out).toContain('aria-expanded="true"')
    expect(out).toContain('inside')
  })

  it('controlled: open wins over defaultOpen', () => {
    const out = html({ name: 'Mash', open: false, defaultOpen: true, onToggle: () => {} }, inside())
    expect(out).toContain('aria-expanded="false"')
    expect(out).not.toContain('inside')
  })

  it('no chip shows no chip; the chip words are Done, Now and Up next', () => {
    expect(html({ name: 'Notes' })).not.toContain('s-chip')
    expect(STAGE_CHIP_TEXT).toEqual({ done: 'Done', now: 'Now', next: 'Up next' })
    expect(html({ name: 'Lauter', chip: 'next' })).toContain('>Up next<')
  })

  it('stacked: the summary is still shown, on its own line', () => {
    const out = html({ name: 'Boil', summary: '2 of 3 additions left', stacked: true })
    expect(out).toContain('2 of 3 additions left')
    expect(out).toContain('s-summary')
  })
})
