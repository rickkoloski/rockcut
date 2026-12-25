import { useState } from 'react'
import { Link as RouterLink } from 'react-router-dom'
import { Alert, Box, Button } from '@mui/material'
import type { BitteringDefault, BitteringDraft } from '../../../lib/brewDay'
import { bitteringMadeText, lb } from './turnText'

// --- The bittering default (decision 20) ---------------------------------------------


/**
 * The bittering default's question (D66 decision 20). D72 7094 (decisions
 * 25–26): answered once on the server. While an answer is saving both
 * buttons wait (no second draft from a double tap); after Yes it says
 * "Draft 2 made · Open" (`bitteringMadeText`); after No it's gone, also after a reload.
 */
export default function BitteringPrompt({
  offer,
  drafts,
  onYes,
  onNo,
}: {
  offer: BitteringDefault | null
  drafts: BitteringDraft[]
  onYes: (o: BitteringDefault) => Promise<void>
  onNo: () => Promise<void>
}) {
  const [busy, setBusy] = useState(false)
  const answer = async (fn: () => Promise<void>) => {
    if (busy) return
    setBusy(true)
    try {
      await fn()
    } finally {
      setBusy(false)
    }
  }
  if (!offer)
    return drafts.length ? (
      <>
        {drafts.map((d) => (
          <Alert key={d.version_id} severity="success" sx={{ mb: 2 }} data-testid="turn-bittering-made">
            {bitteringMadeText(d)} ·{' '}
            <RouterLink to={`/recipes/${d.recipe_id}/versions/${d.version_id}`} data-testid="turn-bittering-open">
              Open
            </RouterLink>
          </Alert>
        ))}
      </>
    ) : null
  return (
    <Alert
      severity="info"
      sx={{ mb: 2 }}
      data-testid="turn-bittering-default"
      action={
        <Box sx={{ display: 'flex', gap: 0.5 }}>
          <Button size="small" disabled={busy} onClick={() => void answer(() => onYes(offer))} data-testid="turn-bittering-yes">
            Yes
          </Button>
          <Button size="small" disabled={busy} onClick={() => void answer(onNo)} data-testid="turn-bittering-no">
            No
          </Button>
        </Box>
      }
    >
      The hops checked off have a different alpha than {offer.recipe} {offer.version_label} expects. Make a draft with the bittering hop at {lb(offer.suggested_lb)} (now {lb(offer.current_lb)})? The published version doesn’t change.
    </Alert>
  )
}
