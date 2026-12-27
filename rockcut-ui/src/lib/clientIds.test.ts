import { describe, expect, it } from 'vitest'
import { createClientIds } from './clientIds'

describe('createClientIds (D69 QA fix 1, GAP 10)', () => {
  it('keeps one id per key across retries until dropped', () => {
    let n = 0
    const ids = createClientIds(() => `id-${++n}`)
    expect(ids.get('reading')).toBe('id-1')
    // Save again / Retry: the same id.
    expect(ids.get('reading')).toBe('id-1')
    expect(ids.get('note')).toBe('id-2')
    ids.drop('reading')
    // The next dialog: a new one; the other key keeps its own.
    expect(ids.get('reading')).toBe('id-3')
    expect(ids.get('note')).toBe('id-2')
  })
})
