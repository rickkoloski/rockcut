import parseApiError from '../../../lib/parseApiError'
import { recipeError } from '../../../lib/recipes'
import { num, type BitteringDraft } from '../../../lib/brewDay'

// D72 Stop 1: the turn screen's plain helpers, moved from TurnPage.tsx and TurnReadings.tsx as they were.

export const lb = (v: number) => `${num(v, 2)} lb`

/** A 403 with nothing more to say (D72 Stop 6a gap 13). */
export const FORBIDDEN_SENTENCE = "You can't do that on this turn. Ask a Brewery manager."

/** The answer's `code` and `message`, for the turn's own refusals. */
/** D69 QA fix 1 (GAP 11): a save that never got an answer (offline, a lost request): the turn screen's words. */
export const LOST_SENTENCE = 'Not saved · Retry'

export function apiError(err: unknown): { status?: number; code?: string; message: string; lost?: boolean } {
  const res = (err as { response?: { status?: number; data?: { error?: string; message?: string } } })?.response
  // QA fix 1 (GAP 11): no answer at all (axios' "Network Error"): never the raw words.
  if (!res && err instanceof Error && ((err as { isAxiosError?: boolean }).isAxiosError || err.message === 'Network Error')) {
    return { message: LOST_SENTENCE, lost: true }
  }
  // Local QA gap 7: a field's refusal as the recipe screens word it ("Use numbers with …"), never "amount text: …".
  // D72 Stop 6a gap 13: a refusal is a sentence, never a bare "Forbidden".
  if (res?.status === 403 && !res.data?.message && (!res.data?.error || res.data.error === 'Forbidden')) {
    return { status: 403, code: res.data?.error, message: FORBIDDEN_SENTENCE }
  }
  return { status: res?.status, code: res?.data?.error, message: res?.data?.message ?? recipeError(err, parseApiError) }
}

/**
 * D69 Stop 0 (D72 gap 13): the answer line's words. A draft has no version
 * number until it's published, so it's named by its own label: "Draft 1
 * made" (a default "Draft n" already says Draft; a renamed draft gets it in
 * front: "Draft Citra short made"). Published since: "Draft published as v1.3".
 */
export function bitteringMadeText(d: Pick<BitteringDraft, 'label' | 'status'>): string {
  if (d.status === 'published') return `Draft published as v${d.label}`
  return /^draft\b/i.test(d.label) ? `${d.label} made` : `Draft ${d.label} made`
}
