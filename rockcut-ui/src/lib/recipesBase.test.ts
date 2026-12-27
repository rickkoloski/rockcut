import { describe, expect, it } from 'vitest'
import { basedOnText, refBasedOn, staleBase } from './recipes'

// D68 Stop 7 gap 15, Stop 7c gap 28: how a draft names its base, and the
// "published since" note.

const trail = { id: 9, name: '[SEED] Trail' }

describe('basedOnText and refBasedOn', () => {
  it('names a published base, or a draft base and its published base', () => {
    expect(basedOnText('1.0', false, null)).toBe('based on 1.0')
    expect(basedOnText('Citra short', true, '1.0')).toBe('based on "Citra short" (from 1.0)')
    expect(basedOnText(null, false, null)).toBe('')
  })

  it("names another recipe's base with its recipe (a copy's)", () => {
    expect(refBasedOn({ based_on: { id: 1, label: '1.0', recipe: trail }, based_on_published: { id: 1, label: '1.0', recipe: trail } })).toBe('based on "[SEED] Trail" 1.0')
    // A draft of the copy's Draft 1: its own draft, from the other recipe's 1.0.
    expect(refBasedOn({ based_on: { id: 2, label: 'Draft 1' }, based_on_published: { id: 1, label: '1.0', recipe: trail } })).toBe('based on "Draft 1" (from "[SEED] Trail" 1.0)')
    expect(refBasedOn({ based_on: { id: 1, label: '1.0' }, based_on_published: { id: 1, label: '1.0' } })).toBe('based on 1.0')
  })
})

describe('staleBase', () => {
  const draft = (base: { id: number; label: string; recipe?: typeof trail }, latest: { id: number; label: string } | null) => ({ status: 'draft' as const, based_on_published: base, latest_published: latest })

  it('says a newer version of this recipe was published since', () => {
    expect(staleBase(draft({ id: 1, label: '1.0' }, { id: 3, label: '1.1' }))).toBe('Based on 1.0; 1.1 has been published since')
    expect(staleBase(draft({ id: 1, label: '1.0' }, { id: 1, label: '1.0' }))).toBeNull()
  })

  it("on a copy, tells the other recipe's version from this recipe's", () => {
    expect(staleBase(draft({ id: 1, label: '1.0', recipe: trail }, { id: 5, label: '1.0' }))).toBe("Copied from [SEED] Trail 1.0; this recipe's 1.0 has been published since")
    expect(staleBase(draft({ id: 1, label: '1.0', recipe: trail }, null))).toBeNull()
  })
})
