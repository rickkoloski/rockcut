import { useState } from 'react'
import { Box, Button, Collapse, Typography } from '@mui/material'
import { ExpandLess, ExpandMore } from '@mui/icons-material'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { prodPath, type SchedBatch } from '../../../lib/production'
import type { Result } from './flows'
import type { BatchSave } from './batchSave'
import { formatDayHeading, formatTime } from '../../../lib/datetime'
import RecipeFields, { RecipeReadOnly } from './RecipeFields'
import { choiceOf, recipePayload, type RecipeChoice } from './recipeChoice'
import { REPLACE_OWN_RECIPE, currentVersionOf } from '../../../lib/batchRecipe'
import ConfirmDialog from '../../../components/ConfirmDialog'

const same = (a: RecipeChoice, b: RecipeChoice) => a.versionId === b.versionId && a.turns === b.turns && a.dayOne === b.dayOne

/**
 * D67 §4.2: the batch dialog's Recipe, Turns and turns by day, saved with
 * Save (the volume-mismatch sentence shows first; Save is never refused).
 * A split's part shows its parent's recipe and its share; a brewed batch's
 * is read-only. Keyed by the batch's saved values: a change from the
 * server (a brand change, Undo) starts it afresh.
 */
export function BatchRecipeSection({ batch, run, save }: { batch: SchedBatch; run: (call: () => Promise<Result>) => Promise<boolean>; save: BatchSave }) {
  const saved = choiceOf(batch)
  // The user's change; undefined = the saved values. D66 Stop 0 (6896): a
  // stale save (409) drops it, so the picker shows what is stored now (the
  // refresh's values) and a second tap can't overwrite the other person's.
  const [edited, setEdited] = useState<RecipeChoice | null | undefined>(undefined)
  const choice = edited === undefined ? saved : edited
  // QA gap 9: one PATCH on a double tap (slow network).
  const [saving, setSaving] = useState(false)
  const [replacing, setReplacing] = useState<Record<string, unknown> | null>(null)

  if (!batch.recipe_editable) return <RecipeReadOnly batch={batch} testId="batch" />

  const replaceQuestion = (
    <ConfirmDialog
      open={!!replacing}
      onClose={() => setReplacing(null)}
      onConfirm={async () => {
        const payload = replacing!
        setReplacing(null)
        await run(() => save({ ...payload, replace_copy: true }, `${batch.label}: recipe saved.`))
      }}
      title="Replace the batch's own recipe?"
      message={REPLACE_OWN_RECIPE}
      confirmLabel="Replace"
      confirmColor="error"
      testId="batch-replace-own-recipe"
    />
  )

  const changed = choice != null && !same(choice, saved)
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }} data-testid="batch-recipe-section">
      <RecipeFields brandId={batch.brand_id} volume={batch.volume_bbl} twoDays={batch.brew_two_days} value={choice} onChange={setEdited} testId="batch" size="small" current={currentVersionOf(batch)} />
      <Box sx={{ display: 'flex', gap: 1 }}>
        <Button
          size="small"
          variant="outlined"
          disabled={!changed || saving}
          onClick={async () => {
            if (saving) return
            setSaving(true)
            try {
              await run(async () => {
                const payload = recipePayload(choice!, batch.brew_two_days)
                const r = await save(payload, `${batch.label}: recipe saved.`)
                if (!r.ok && r.status === 409) setEdited(undefined)
                // D66 Stop 1 (§4.1): the batch has its own recipe: ask first, nothing is wrong yet.
                if (!r.ok && r.code === 'replace_own_recipe') {
                  setReplacing(payload)
                  return { ok: true as const, data: {} }
                }
                return r
              })
            } finally {
              setSaving(false)
            }
          }}
          data-testid="batch-recipe-save"
        >
          Save recipe
        </Button>
        {replaceQuestion}
        {changed && (
          <Button size="small" onClick={() => setEdited(undefined)} data-testid="batch-recipe-reset">
            Undo changes
          </Button>
        )}
      </Box>
    </Box>
  )
}

interface HistoryLine {
  id: number
  text: string
  at: string
  by: string | null
  on_device: string | null
}

/** D67: the batch's History (recipe, turns, Publish → Move), newest first, read-only. */
export function BatchHistory({ batch }: { batch: SchedBatch }) {
  const [open, setOpen] = useState(false)
  // Keyed by what writes lines, so a change (or its Undo) reads it again.
  const q = useApiQuery<HistoryLine[]>(
    ['production', 'batch-history', batch.id, batch.brand_id, batch.recipe_version_id, batch.turns, batch.day_one_turns],
    prodPath('batches', batch.id, 'history'),
    undefined,
    { enabled: open },
  )
  const lines = q.data ?? []

  return (
    <Box data-testid="batch-history">
      <Button size="small" onClick={() => setOpen((o) => !o)} endIcon={open ? <ExpandLess /> : <ExpandMore />} data-testid="batch-history-toggle">
        History
      </Button>
      <Collapse in={open}>
        {/* QA gap 9: loading, not "No changes recorded yet", until it has loaded. */}
        {q.data === undefined ? (
          <Typography variant="body2" color="text.secondary" sx={{ pl: 1 }} data-testid="batch-history-loading">
            {q.isError ? "Couldn't load the History. Close it and open it again." : 'Loading…'}
          </Typography>
        ) : lines.length === 0 ? (
          <Typography variant="body2" color="text.secondary" sx={{ pl: 1 }} data-testid="batch-history-empty">
            No changes recorded yet.
          </Typography>
        ) : (
          lines.map((l) => (
            <Typography key={l.id} variant="body2" sx={{ pl: 1, py: 0.25, overflowWrap: 'anywhere' }} data-testid="batch-history-line">
              {l.text}
              <Typography component="span" variant="caption" color="text.secondary">
                {' · '}
                {[l.by, l.on_device && `on ${l.on_device}`, `${formatDayHeading(l.at)} ${formatTime(l.at)}`].filter(Boolean).join(' · ')}
              </Typography>
            </Typography>
          ))
        )}
      </Collapse>
    </Box>
  )
}
