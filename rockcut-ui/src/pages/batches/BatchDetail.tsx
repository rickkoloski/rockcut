import { useEffect, useState } from 'react';
import { afterBackCloses } from '../../hooks/useBackCloses';
import { useParams, useNavigate } from 'react-router-dom';
import { Box, Alert, CircularProgress, IconButton, Tooltip, Typography } from '@mui/material';
import EditIcon from '@mui/icons-material/Edit';
import DeleteIcon from '@mui/icons-material/Delete';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useApiDelete } from '../../hooks/useApiMutation';
import PageHeader from '../../components/PageHeader';
import ConfirmDialog from '../../components/ConfirmDialog';
import BatchFormDialog from './BatchFormDialog';
import BatchYeastSection from './BatchYeastSection';
import { FlowsProvider } from '../production/Gantt/flows';
import PlannedSourcePicker from '../../components/PlannedSourcePicker';
import api from '../../lib/api';
import { pitchSourcesKey } from '../../lib/brewDay';
import { BatchRecipeSummary, BatchTurnsSection } from './BatchRecipeSection';
import { LogSection, NeedListSection, RecipeLinesSection, SummarySection } from './BatchPageSections';
import BatchFermentationSection from './BatchFermentationSection';
import useGravityUnit from '../../hooks/useGravityUnit';
import { coloradoToday } from '../../lib/tasks';
import ItemNotFound from '../../components/ItemNotFound';
import { httpStatus, retryUnless404 } from '../../lib/notFound';
import { wasDeleted } from '../../lib/deletedRows';
import { batchPageKey, getBatchPage } from '../../lib/batchPage';
import parseApiError from '../../lib/parseApiError';

// D66 Stop 5 (spec §9, decision 25): the batch page, in sections, all from
// one read (`GET /api/production/batches/:id/page`): Summary, Recipe
// (planned against used, turn by turn on expand; Edit and Make a draft
// recipe), Turns (Brew / Open, Show Brew Log), Yeast, Log (Add note) and
// Need. The old turn and log-entry dialogs are gone (§16). The brewhouse
// device sees it view only, with Add note (a staff code). D69 Stop 6 (§9):
// the Summary's fermentation cells, the Fermentation section after Turns
// (Open Fermentation), and Yeast and Log side by side on a wide screen.

export default function BatchDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();

  // D66 Stop 0 (4989): `/batches/new` (any id that isn't a number) is the not-found page, not a blank one.
  const validId = /^\d+$/.test(id ?? '');
  const { data: page, isLoading, error } = useQuery({
    queryKey: batchPageKey(Number(id)),
    queryFn: () => getBatchPage(Number(id)),
    retry: retryUnless404,
    enabled: validId,
    staleTime: 0,
  });
  const batch = page?.batch;

  const deleteMutation = useApiDelete(
    (batchId) => `/api/batches/${batchId}`,
    { invalidateKeys: [['batches']], rowKey: (rowId) => ['batch', rowId] },
  );

  const { unit } = useGravityUnit();
  const [editOpen, setEditOpen] = useState(false);
  // D72 Stop 4 (§7.1): the Yeast section's planned source picker.
  const [pickingSource, setPickingSource] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  // D64 Stop 4: a refused delete (yeast pitched into the batch or harvested from it) says why.
  const [deleteError, setDeleteError] = useState<string | null>(null);
  // D66 Stop 2 review (d63-fix-1, 6302): the page that deletes the batch keeps drawing it until it
  // has left for the list, so "not found" never flashes on the way out. 'deleting' from the press;
  // 'left' once the list is pushed; a Back (popstate) after that is the person's, and it shows
  // "not found" even if this page never unmounted (13a). The confirm's own Back entry comes off
  // with a popstate while still 'deleting', so that one is ignored.
  const [leaving, setLeaving] = useState<'no' | 'deleting' | 'left'>('no');
  useEffect(() => {
    const onPop = () => setLeaving((l) => (l === 'left' ? 'no' : l));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // D55 lead decisions 6 (gap 10): a batch that doesn't exist says so. D66 Stop 0 (D63
  // carry-in, 6302): one deleted here or on the Gantt says "This batch was deleted" from
  // Back or Forward, never the cached batch (a 404 wins over it).
  // D66 Stop 1 (13a): one this tab deleted says so even while its row is still cached: a Back
  // tapped before the list page has loaded (the old page stays up meanwhile) finds the row
  // never dropped, and no refetch comes to 404 it.
  if (!validId || httpStatus(error) === 404 || (wasDeleted(['batch', Number(id)]) && leaving === 'no')) {
    return <ItemNotFound what="Batch" backTo="/batches" backLabel="Back to Batches" testId="batch-not-found" rowKey={['batch', Number(id)]} />;
  }

  if (!batch && error) {
    return <Alert severity="error">{parseApiError(error)}</Alert>;
  }

  if (isLoading || !batch || !page) {
    return <CircularProgress />;
  }

  // Gap 22: a part or a planned batch has no number of its own.
  const name = batch.batch_number || batch.label || batch.brand?.name || 'Batch';
  const can = page.can;

  const handleDelete = async () => {
    setLeaving('deleting');
    try {
      await deleteMutation.mutateAsync(batch.id);
      // D66 Stop 0 (6302): the confirm closes and its phone Back entry comes off before
      // the list opens, so Forward after Back goes to the list, not the deleted page.
      setDeleteOpen(false);
      afterBackCloses(() => {
        setLeaving('left');
        navigate('/batches');
      });
    } catch (err) {
      setLeaving('no');
      setDeleteError(parseApiError(err));
    }
  };

  return (
    <>
      <PageHeader
        breadcrumbs={[
          { label: 'Home', to: '/' },
          { label: 'Batches', to: '/batches' },
          { label: name },
        ]}
        title={name}
        toolbar={
          can.edit || can.delete ? (
            <Box sx={{ display: 'flex', gap: 0.5 }}>
              {can.edit && <Tooltip title="Edit Batch"><IconButton onClick={() => setEditOpen(true)} data-testid="batch-page-edit"><EditIcon /></IconButton></Tooltip>}
              {can.delete && <Tooltip title="Delete Batch"><IconButton onClick={() => { setDeleteError(null); setDeleteOpen(true); }} color="error" data-testid="batch-page-delete"><DeleteIcon /></IconButton></Tooltip>}
            </Box>
          ) : undefined
        }
      />

      <Box sx={{ maxWidth: '100%', minWidth: 0 }}>
        {/* D72 Stop 4: the Summary's "Brew day not checked off · Check off" is the Gantt's check-off. */}
        <FlowsProvider>
          <SummarySection page={page} />
        </FlowsProvider>

        <Typography variant="h5" sx={{ mb: 1 }}>Recipe</Typography>
        {/* D66 Stop 1: the batch's recipe (its own copy, Mixed recipes, Make a draft). */}
        <BatchRecipeSummary batchId={batch.id} canDraft={can.make_draft} canOpen={!can.device} />
        <RecipeLinesSection lines={page.recipe.lines} />

        {/* D66 Stop 1, Stop 5: a row per turn: status, date, brewer, OG, volume, IBU. */}
        <BatchTurnsSection batchId={batch.id} rows={page.turns} canPick={can.pick_turn_recipe} canBrew={can.brew} />

        {/* D69 Stop 6 (§9): the Fermentation section, Open Fermentation once Brew day is checked off. */}
        <BatchFermentationSection page={page} unit={unit} today={coloradoToday()} />

        {/* The mock's batch page: Yeast and Log side by side on a wide screen. */}
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', lg: 'repeat(2, minmax(0, 1fr))' }, columnGap: 3, alignItems: 'start' }}>
          <Box sx={{ minWidth: 0 }}>
            {/* D64 §6.6, D66 Stop 4: what was pitched into the batch and harvested from it. */}
            <BatchYeastSection
              batchId={batch.id}
              data={page.yeast}
              canRemove={!can.device}
              planned={batch.planned_pitch_source}
              onChangePlanned={can.planned_source && !batch.packaged ? () => setPickingSource(true) : null}
            />
          </Box>
          <Box sx={{ minWidth: 0 }}>
            <LogSection page={page} />
          </Box>
        </Box>
        <NeedListSection page={page} />
      </Box>

      {/* Dialogs */}
      {can.edit && (
        <BatchFormDialog
          open={editOpen}
          onClose={() => {
            setEditOpen(false);
            void qc.invalidateQueries({ queryKey: batchPageKey(batch.id) });
            void qc.invalidateQueries({ queryKey: pitchSourcesKey(batch.id) });
          }}
          batch={batch}
        />
      )}

      {pickingSource && (
        <PlannedSourcePicker
          batchId={batch.id}
          current={batch.planned_pitch_source?.key ?? null}
          onClose={() => setPickingSource(false)}
          onPick={async (key) => {
            try {
              await api.patch(`/api/production/batches/${batch.id}`, { planned_pitch_source: key, lock_version: batch.lock_version });
              await qc.invalidateQueries({ queryKey: batchPageKey(batch.id) });
              void qc.invalidateQueries({ queryKey: pitchSourcesKey(batch.id) });
              return null;
            } catch (err) {
              if (httpStatus(err) === 409) void qc.invalidateQueries({ queryKey: batchPageKey(batch.id) });
              return parseApiError(err);
            }
          }}
        />
      )}

      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={handleDelete}
        title="Delete Batch"
        message={`Are you sure you want to delete batch "${batch.label || name}"? This cannot be undone.`}
        loading={deleteMutation.isPending}
        testId="batch-page-delete-confirm"
      >
        {deleteError && (
          <Alert severity="error" sx={{ mt: 1 }} data-testid="batch-page-delete-error">
            {deleteError}
          </Alert>
        )}
      </ConfirmDialog>

    </>
  );
}
