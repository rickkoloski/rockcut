import { useMemo } from 'react'
import { Link as RouterLink, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Box, Button, Chip, CircularProgress, Paper, Typography } from '@mui/material'
import parseApiError from '../../lib/parseApiError'
import { httpStatus, retryUnless404 } from '../../lib/notFound'
import { batchCalls, getBatchRecipe, type BatchRecipeBody, type Version } from '../../lib/recipes'
import PageHeader from '../../components/PageHeader'
import ItemNotFound from '../../components/ItemNotFound'
import useRecipeCatalog from '../recipes/useRecipeCatalog'
import useRecipeWrites from '../recipes/useRecipeWrites'
import RecipeBody from '../recipes/RecipeBody'
import useUnsavedWarning from '../../hooks/useUnsavedWarning'
import { batchRecipeKey } from './batchRecipeSummary'

// D66 Stop 1 (brief item 8, spec §4.2): batch page → Recipe. The batch's
// own recipe in the recipe editor's layout (RecipeBody, source "batch"),
// titled with the batch. Each change saves as you go to the batch's copy
// only (the first one makes the copy); the recipe itself never changes.
// Skip, split, and replace (the product cell) and the mash steps (Stop 5)
// are here; the recipe's values (targets, yield) are read only. A packaged
// batch or a split part is read only. Writes carry the batch's lock_version (409 shows the
// batch as it is now).

export default function BatchRecipeEditorPage() {
  const { id } = useParams<{ id: string }>()
  const batchId = Number(id)
  const q = useQuery({
    queryKey: ['batch-recipe', batchId],
    queryFn: () => getBatchRecipe(batchId),
    retry: retryUnless404,
    staleTime: 0,
    gcTime: 0,
  })
  if (httpStatus(q.error) === 404) return <ItemNotFound what="Batch" backTo="/batches" backLabel="Back to Batches" testId="batch-not-found" />
  if (q.error) return <Alert severity="error">{parseApiError(q.error)}</Alert>
  if (!q.data) return <CircularProgress />
  const body = q.data
  if (!body.data)
    return (
      <>
        <PageHeader breadcrumbs={[{ label: 'Home', to: '/' }, { label: 'Batches', to: '/batches' }, { label: body.batch.label, to: `/batches/${batchId}` }, { label: 'Recipe' }]} title={`${body.batch.label}: recipe`} />
        <Alert severity="info" data-testid="batch-editor-none">
          This batch has no recipe yet. Pick one on the batch first.
        </Alert>
      </>
    )
  return <Editor body={body} initial={body.data} />
}

function Editor({ body, initial }: { body: BatchRecipeBody; initial: Version }) {
  const qc = useQueryClient()
  const catalog = useRecipeCatalog()
  const batch = body.batch
  const w = useRecipeWrites(initial)
  const calls = useMemo(() => batchCalls(batch.id), [batch.id])
  const unsavedWarning = useUnsavedWarning(w.unsaved)
  const readOnly = !batch.editable
  const own = w.draft.lines.some((l) => l.batch_line_id != null) || body.copied
  const { saveState } = w

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: 'Home', to: '/' }, { label: 'Batches', to: '/batches' }, { label: batch.label, to: `/batches/${batch.id}` }, { label: 'Recipe' }]}
        title={`${batch.label}: recipe`}
      />
      <Paper variant="outlined" sx={{ p: 1.5, mb: 2 }} data-testid="batch-editor-titlebar">
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'center' }}>
          <Typography variant="h6" component="h1" sx={{ mr: 1 }} data-testid="batch-editor-title">
            {batch.label}
          </Typography>
          <Chip
            size="small"
            color={own ? 'warning' : 'default'}
            label={own ? `Own recipe · from ${batch.recipe_label}` : batch.recipe_label}
            data-testid="batch-editor-label"
          />
          {batch.mixed && <Chip size="small" variant="outlined" label="Mixed recipes" data-testid="batch-editor-mixed" />}
          <Box sx={{ ml: 'auto' }}>
            <Button component={RouterLink} to={`/batches/${batch.id}`} variant="outlined" onClick={() => void qc.invalidateQueries({ queryKey: batchRecipeKey(batch.id) })} data-testid="batch-editor-back">
              Back to the batch
            </Button>
          </Box>
        </Box>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          {readOnly
            ? batch.part
              ? 'A split part brews its parent batch’s recipe: change it there.'
              : 'This batch is packaged, so its recipe can’t change.'
            : 'Changes here are this batch’s only; the recipe stays as it is. Its values (targets, yield and the rest) are changed on the recipe.'}
        </Typography>
        {!readOnly && (
          <Typography variant="caption" color={saveState === 'failed' || saveState === 'refused' ? 'error' : 'text.secondary'} sx={{ display: 'block', mt: 0.5 }} data-testid="recipe-save-state">
            {saveState === 'saving' ? 'Saving…' : saveState === 'saved' ? 'Saved' : saveState === 'failed' ? 'Not saved.' : saveState === 'refused' ? 'Not saved: see why in red.' : 'Changes save as you go.'}
            {saveState === 'failed' && (
              <Button size="small" onClick={() => w.queue.retry()} data-testid="recipe-save-retry">
                Retry
              </Button>
            )}
          </Typography>
        )}
      </Paper>
      {unsavedWarning}
      <RecipeBody source="batch" w={w} calls={calls} readOnly={readOnly} catalog={catalog} />
    </>
  )
}
