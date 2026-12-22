import parseApiError from '../../../lib/parseApiError'
import { recipeError } from '../../../lib/recipes'
import { num } from '../../../lib/brewDay'

// D72 Stop 1: the turn screen's plain helpers, moved from TurnPage.tsx and TurnReadings.tsx as they were.

export const lb = (v: number) => `${num(v, 2)} lb`

/** The answer's `code` and `message`, for the turn's own refusals. */
export function apiError(err: unknown): { status?: number; code?: string; message: string } {
  const res = (err as { response?: { status?: number; data?: { error?: string; message?: string } } })?.response
  // Local QA gap 7: a field's refusal as the recipe screens word it ("Use numbers with …"), never "amount text: …".
  return { status: res?.status, code: res?.data?.error, message: res?.data?.message ?? recipeError(err, parseApiError) }
}
