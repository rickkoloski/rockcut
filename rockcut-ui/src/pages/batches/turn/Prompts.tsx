import { useState } from 'react'
import { Alert, Box, Button, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material'
import { platoText } from '../../../lib/gravity'
import { lb } from './turnText'
import { num, type Aim, type HopSwap, type SugarOffer } from '../../../lib/brewDay'

// --- The hop swap (decision 19) ---------------------------------------------------

export function SwapPrompt({ swap, aim, onAim, onSuggest }: { swap: HopSwap | null; aim: Aim; onAim: (a: Aim) => void; onSuggest: (lineId: number, lb: number) => void }) {
  if (!swap) return null
  const showAim = swap.aims.length > 0
  const off = swap.status === 'over' || swap.status === 'under'
  if (!showAim && !off) return null
  return (
    <Alert severity={off ? 'warning' : 'info'} sx={{ mb: 2 }} data-testid="turn-swap">
      {showAim && (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', mb: off ? 1 : 0 }}>
          <Typography variant="body2">Aim for:</Typography>
          <ToggleButtonGroup size="small" exclusive value={aim} onChange={(_, v: Aim | null) => v && onAim(v)} data-testid="turn-aim">
            <ToggleButton value="recipe" data-testid="turn-aim-recipe">
              Recipe target
            </ToggleButton>
            <ToggleButton value="batch_average" data-testid="turn-aim-batch">
              Bring the batch average back
            </ToggleButton>
          </ToggleButtonGroup>
          {swap.aim_target != null && (
            <Typography variant="caption" data-testid="turn-aim-target">
              This turn aims for {num(swap.aim_target, 1)} IBU
            </Typography>
          )}
        </Box>
      )}
      {off && (
        <Typography variant="body2" data-testid="turn-swap-status">
          {num(swap.total, 1)} IBU with these hops: {swap.status === 'over' ? 'over' : 'under'} the aim of {num(swap.aim_target ?? 0, 1)}.
          {swap.suggestions.length === 0 && (swap.status === 'over' ? ' Every hop that could change is in.' : ' The hops left can’t bring it up.')}
        </Typography>
      )}
      {swap.suggestions.map((s) => (
        <Box key={`${s.kind}-${s.line_id}`} sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', mt: 0.5 }} data-testid={`turn-swap-${s.kind}`}>
          <Typography variant="body2">
            {s.kind === 'bittering' ? 'Bittering' : s.kind === 'reduce_line' ? 'Then' : 'Next addition'}: {s.name ?? 'the hop'}, {lb(s.lb)} instead of {lb(s.from_lb)}.
          </Typography>
          {s.choices ? (
            s.choices.map((c) => (
              <Button key={c.kind} size="small" variant="outlined" onClick={() => onSuggest(s.line_id, c.lb)} data-testid={`turn-swap-${c.kind}`}>
                {c.kind === 'skip' ? 'Skip it' : c.kind === 'keep' ? `Keep ${lb(c.lb)}` : `Use ${lb(c.lb)}`}
              </Button>
            ))
          ) : (
            <Button size="small" variant="outlined" onClick={() => onSuggest(s.line_id, s.lb)} data-testid={`turn-swap-use-${s.line_id}`}>
              Use {lb(s.lb)}
            </Button>
          )}
        </Box>
      ))}
    </Alert>
  )
}

// --- The sugar offer (decision 18, L9) ----------------------------------------------

export function SugarPrompt({ offer, canWrite, onAdd }: { offer: SugarOffer | null; canWrite: boolean; onAdd: (o: SugarOffer['options'][number]) => void }) {
  const [hidden, setHidden] = useState<string | null>(null)
  if (!offer || !canWrite) return null
  const id = `${offer.expected}:${offer.target}`
  if (hidden === id) return null
  return (
    <Alert severity="warning" sx={{ mb: 2 }} onClose={() => setHidden(id)} data-testid="turn-sugar-offer">
      <Typography variant="body2">
        Expected OG {platoText(offer.expected)} is {num(offer.target - offer.expected, 1)} °P under the target {platoText(offer.target)}. Add sugar to the kettle?
      </Typography>
      {offer.options.length === 0 ? (
        <Typography variant="body2">No sugar with an extract value is in the library.</Typography>
      ) : (
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mt: 0.5 }}>
          {offer.options.map((o) => (
            <Button key={o.product_id} size="small" variant="outlined" onClick={() => onAdd(o)} data-testid={`turn-sugar-add-${o.product_id}`}>
              Add {lb(o.lb)} {o.name}
            </Button>
          ))}
        </Box>
      )}
    </Alert>
  )
}
