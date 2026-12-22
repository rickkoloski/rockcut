import { useCallback, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { brewTarget, fetchNextTurn } from '../lib/brewDay'
import parseApiError from '../lib/parseApiError'

/**
 * D66 §5.1 (at the gate): a Brew button. Asks the API for the batch's next
 * unfinished turn and opens it (Start open on a turn not started; the batch
 * page once every turn is finished). `error` is the refusal's sentence.
 */
export default function useOpenBrew() {
  const navigate = useNavigate()
  const [busy, setBusy] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const open = useCallback(
    async (batchId: number) => {
      setBusy(batchId)
      setError(null)
      try {
        const t = brewTarget(batchId, await fetchNextTurn(batchId))
        navigate(t.to, { state: t.state })
      } catch (e) {
        setError(parseApiError(e))
      } finally {
        setBusy(null)
      }
    },
    [navigate],
  )
  return { open, busy, error }
}
