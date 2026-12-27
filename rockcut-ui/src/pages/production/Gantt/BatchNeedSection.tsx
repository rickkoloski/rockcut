import { useState } from 'react'
import { Box, Button, Collapse, Typography } from '@mui/material'
import { ExpandLess, ExpandMore } from '@mui/icons-material'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { prodPath, SCHEDULE_KEY, type SchedBatch } from '../../../lib/production'
import { NO_RECIPE } from '../../../lib/batchRecipe'
import { useFlows } from './flowsContext'
import { drawText, needAmount, needDayText, notCountedText, shortText, type BatchNeed } from '../../../lib/plannedNeed'

/**
 * D67 §5.3: the batch dialog's Need: each recipe line on the day it's
 * used, the lots (and locations) it would draw in use order, and Short with
 * what's on order beside it. A pencilled batch's need is shown "not
 * counted"; a part shows its share (its brew-day lines are counted on the
 * parent). Read-only (the brewhouse device sees it too). Under the
 * schedule's query key, so every Gantt write reads it again.
 */
export function BatchNeedSection({ batch }: { batch: SchedBatch }) {
  const flows = useFlows()
  const [open, setOpen] = useState(false)
  const [removeError, setRemoveError] = useState<string | null>(null)
  // D67 Stop 5: a substitution is removed on the batch that has it (a part's grain is its parent's).
  const canRemove = batch.status === 'planned' && batch.split_parent_id == null
  const query = useApiQuery<BatchNeed>([...SCHEDULE_KEY, 'need', batch.id], prodPath('batches', batch.id, 'need'), undefined, {
    enabled: open,
    refetchOnMount: 'always',
  })
  const need = query.data
  const summary = batch.need
  const short = summary?.lines_short ?? 0
  const noRecipe = summary ? !summary.has_recipe : batch.recipe_version_id == null && !batch.recipe_from_parent

  return (
    <Box data-testid="batch-need">
      <Button size="small" onClick={() => setOpen((o) => !o)} endIcon={open ? <ExpandLess /> : <ExpandMore />} data-testid="batch-need-toggle">
        Need
        {short > 0 && (
          <Typography component="span" variant="caption" color="error" sx={{ ml: 1 }} data-testid="batch-need-short-count">
            {short} {short === 1 ? 'line' : 'lines'} short
          </Typography>
        )}
      </Button>
      <Collapse in={open} unmountOnExit>
        <Box sx={{ pl: 1, display: 'flex', flexDirection: 'column', gap: 0.75 }} data-testid="batch-need-body">
          {removeError && (
            <Typography variant="body2" color="error" role="alert" data-testid="batch-need-error">
              {removeError}
            </Typography>
          )}
          {noRecipe || (need && !need.has_recipe) ? (
            <Typography variant="body2" color="text.secondary" data-testid="batch-need-no-recipe">
              {NO_RECIPE}
            </Typography>
          ) : !need ? (
            <Typography variant="body2" color="text.secondary">
              {query.isError ? 'Couldn’t load the need. Close and open again.' : 'Loading…'}
            </Typography>
          ) : (
            <>
              {need.reason === 'pencilled' && (
                <Typography variant="body2" color="text.secondary" data-testid="batch-need-not-counted">
                  Pencilled: this need is not counted.
                </Typography>
              )}
              {batch.share != null && batch.recipe_from_parent && (
                <Typography variant="body2" color="text.secondary" data-testid="batch-need-share">
                  This part’s share: {Math.round(batch.share * 1000) / 10} % of the parent’s recipe.
                </Typography>
              )}
              {need.entries.length === 0 && (
                <Typography variant="body2" color="text.secondary">
                  No lines to count.
                </Typography>
              )}
              {need.entries.map((e, i) => {
                const shortLine = shortText(e)
                const why = need.reason === 'pencilled' ? null : notCountedText(e)
                return (
                  <Box
                    key={`${e.line_id}-${e.turn_day ?? 0}-${i}`}
                    sx={{ py: 0.25, borderBottom: 1, borderColor: 'divider', overflowWrap: 'anywhere' }}
                    data-testid="batch-need-line"
                    data-line-id={e.line_id}
                    data-turn-day={e.turn_day ?? ''}
                  >
                    <Box sx={{ display: 'flex', flexWrap: 'wrap', columnGap: 1 }}>
                      <Typography variant="body2" sx={{ fontWeight: 500 }} data-testid="batch-need-name">
                        {e.substitute_for ? `${e.substitute_for} → ${e.name ?? 'Unknown ingredient'} (substitute)` : (e.name ?? 'Unknown ingredient')}
                      </Typography>
                      <Typography variant="body2" data-testid="batch-need-amount">
                        {e.unit_mismatch ? 'its unit doesn’t convert to the product’s' : e.no_amount ? 'no amount' : needAmount(e.amount, e.unit)}
                      </Typography>
                      <Typography variant="body2" color="text.secondary" data-testid="batch-need-day">
                        {needDayText(e, batch.brew_two_days)}
                      </Typography>
                    </Box>
                    {e.draws.length > 0 && (
                      <Typography variant="caption" color="text.secondary" component="div" data-testid="batch-need-draws">
                        {e.preference === 'used_up' ? 'Preferred lot used up · ' : ''}
                        {e.draws.map((d) => drawText(d, e.unit)).join(', ')}
                      </Typography>
                    )}
                    {why && (
                      <Typography variant="caption" color="text.secondary" component="div" data-testid="batch-need-why">
                        {why}
                      </Typography>
                    )}
                    {/* D67 Stop 5: back to the recipe's product (the snackbar's Undo works too, for 2 minutes). */}
                    {e.substitute_for && canRemove && !e.on_parent && (
                      <Button
                        size="small"
                        sx={{ px: 0.5, minWidth: 0 }}
                        onClick={async () => {
                          const r = await flows.write(
                            (a) => a.delete(prodPath('batches', batch.id, 'substitutions', e.line_id)),
                            `${batch.label}: back to ${e.substitute_for}.`,
                          )
                          setRemoveError(r.ok || r.code === 'cancelled' ? null : r.error)
                        }}
                        data-testid="batch-need-remove-substitute"
                      >
                        Remove substitute
                      </Button>
                    )}
                    {shortLine && (
                      <Typography variant="body2" color="error" sx={{ fontWeight: 500 }} data-testid="batch-need-short">
                        {shortLine}
                      </Typography>
                    )}
                  </Box>
                )
              })}
            </>
          )}
        </Box>
      </Collapse>
    </Box>
  )
}
