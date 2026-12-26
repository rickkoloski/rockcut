import { describe, expect, it } from 'vitest'
import { apiError, bitteringMadeText, FORBIDDEN_SENTENCE } from './turnText'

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

// D69 Stop 0 (D72 gap 13): never "Draft Draft 1 made".
describe('bitteringMadeText', () => {
  it('a default draft: its own label', () => {
    expect(bitteringMadeText({ label: 'Draft 1', status: 'draft' })).toBe('Draft 1 made')
    expect(bitteringMadeText({ label: 'Draft 12' })).toBe('Draft 12 made')
  })
  it('a renamed draft: Draft in front', () => {
    expect(bitteringMadeText({ label: 'Citra short', status: 'draft' })).toBe('Draft Citra short made')
    expect(bitteringMadeText({ label: 'Drafty', status: 'draft' })).toBe('Draft Drafty made')
  })
  it('published since: its number', () => {
    expect(bitteringMadeText({ label: '1.3', status: 'published' })).toBe('Draft published as v1.3')
    expect(bitteringMadeText({ label: '1.3 · Citra short', status: 'published' })).toBe('Draft published as v1.3 · Citra short')
  })
})

describe('a save with no answer (D69 QA fix 1, GAP 11)', () => {
  it('says "Not saved · Retry", never axios\u2019 raw "Network Error"', async () => {
    const { apiError, LOST_SENTENCE } = await import('./turnText')
    const offline = Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' })
    expect(apiError(offline)).toEqual({ message: LOST_SENTENCE, lost: true })
    expect(LOST_SENTENCE).toBe('Not saved · Retry')
    const refused = Object.assign(new Error('Request failed'), { isAxiosError: true, response: { status: 422, data: { message: 'Enter the amount.' } } })
    expect(apiError(refused).message).toBe('Enter the amount.')
  })
})
