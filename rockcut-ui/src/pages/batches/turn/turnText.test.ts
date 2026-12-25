import { describe, expect, it } from 'vitest'
import { apiError, FORBIDDEN_SENTENCE } from './turnText'

const err = (status: number, data: unknown) => ({ response: { status, data } })

// D72 Stop 6a gap 13: no refusal on the turn screen reads a bare "Forbidden".
describe('apiError', () => {
  it('a bare 403 gets a sentence', () => {
    expect(apiError(err(403, { error: 'Forbidden' })).message).toBe(FORBIDDEN_SENTENCE)
    expect(apiError(err(403, {})).message).toBe(FORBIDDEN_SENTENCE)
  })

  it("the API's own sentence wins", () => {
    const e = apiError(err(403, { error: 'undo_start_not_yours', message: 'Only Ana, who is brewing this turn, or a Brewery manager can undo its start.' }))
    expect(e.message).toMatch(/^Only Ana/)
    expect(e.code).toBe('undo_start_not_yours')
  })

  it('a 403 that is already a sentence stays', () => {
    expect(apiError(err(403, { error: 'Not available on a shared device' })).message).toBe('Not available on a shared device')
  })
})
