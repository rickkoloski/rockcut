import { useEffect, useState } from 'react';
import { afterBackCloses } from '../../hooks/useBackCloses';
import { useParams, useNavigate } from 'react-router-dom';
import {
  Paper,
  Typography,
  Grid,
  Box,
  Button,
  Chip,
  Alert,
  CircularProgress,
  IconButton,
  Tooltip,
} from '@mui/material';
import EditIcon from '@mui/icons-material/Edit';
import DeleteIcon from '@mui/icons-material/Delete';
import type { GridColDef } from '@mui/x-data-grid';
import { DataGridExtended } from 'datagrid-extended';
import type { Batch, BatchLogEntry, BrewTurn } from '../../lib/types';
import { useApiQuery } from '../../hooks/useApiQuery';
import { useApiDelete } from '../../hooks/useApiMutation';
import PageHeader from '../../components/PageHeader';
import StatusChip from '../../components/StatusChip';
import ConfirmDialog from '../../components/ConfirmDialog';
import BatchFormDialog from './BatchFormDialog';
import BrewTurnDialog from './BrewTurnDialog';
import BatchLogEntryDialog from './BatchLogEntryDialog';
import BatchYeastSection from './BatchYeastSection';
import { BatchRecipeSummary, BatchTurnsSection } from './BatchRecipeSection';
import { batchRecipeKey } from './batchRecipeSummary';
import { useQueryClient } from '@tanstack/react-query';
import ItemNotFound from '../../components/ItemNotFound';
import { httpStatus, retryUnless404 } from '../../lib/notFound';
import { wasDeleted } from '../../lib/deletedRows';
import parseApiError from '../../lib/parseApiError';

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <Grid size={{ xs: 6, sm: 4, md: 3 }}>
      <Typography variant="caption" color="text.secondary">{label}</Typography>
      <Typography variant="body2" component="div">{value ?? '—'}</Typography>
    </Grid>
  );
}

const logColumns: GridColDef[] = [
  { field: 'timestamp', headerName: 'Timestamp', flex: 1 },
  {
    field: 'event_type',
    headerName: 'Event',
    width: 140,
    renderCell: (params) => <Chip label={params.value} size="small" />,
  },
  { field: 'gravity', headerName: 'Gravity', width: 90 },
  { field: 'temperature', headerName: 'Temp', width: 90 },
  { field: 'ph', headerName: 'pH', width: 80 },
  { field: 'notes', headerName: 'Notes', flex: 1 },
];

export default function BatchDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();

  // D66 Stop 0 (4989): `/batches/new` (any id that isn't a number) is the not-found page, not a blank one.
  const validId = /^\d+$/.test(id ?? '');
  const { data: batch, isLoading, error } = useApiQuery<Batch>(
    ['batch', Number(id)],
    `/api/batches/${id}`,
    undefined,
    { retry: retryUnless404, enabled: validId },
  );

  const { data: logEntries = [] } = useApiQuery<BatchLogEntry[]>(
    ['batch_log_entries', { batch_id: id }],
    '/api/batch_log_entries',
    { batch_id: id! },
    { enabled: validId },
  );

  const deleteMutation = useApiDelete(
    (batchId) => `/api/batches/${batchId}`,
    { invalidateKeys: [['batches']], rowKey: (rowId) => ['batch', rowId] },
  );

  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  // D64 Stop 4: a refused delete (yeast pitched into the batch or harvested from it) says why.
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [turnDialogOpen, setTurnDialogOpen] = useState(false);
  const [selectedTurn, setSelectedTurn] = useState<BrewTurn | undefined>();
  const [logDialogOpen, setLogDialogOpen] = useState(false);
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
  const [selectedEntry, setSelectedEntry] = useState<BatchLogEntry | undefined>();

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

  if (isLoading || !batch) {
    return <CircularProgress />;
  }

  // Gap 22: a part or a planned batch has no number of its own.
  const name = batch.batch_number || batch.label || batch.brand?.name || 'Batch';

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
          <Box sx={{ display: 'flex', gap: 0.5 }}>
            <Tooltip title="Edit Batch"><IconButton onClick={() => setEditOpen(true)} data-testid="batch-page-edit"><EditIcon /></IconButton></Tooltip>
            <Tooltip title="Delete Batch"><IconButton onClick={() => { setDeleteError(null); setDeleteOpen(true); }} color="error" data-testid="batch-page-delete"><DeleteIcon /></IconButton></Tooltip>
          </Box>
        }
      />

      <Paper sx={{ p: 3, mb: 3 }}>
        {/* D66 Stop 4 (decision 23, L3): the summary's flags; no notification. */}
        {(batch.yeast_source_needed || batch.no_brew_record) && (
          <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mb: 2 }} data-testid="batch-flags">
            {batch.yeast_source_needed && <Chip size="small" color="warning" label="Yeast source needed" data-testid="batch-flag-yeast-source" />}
            {batch.no_brew_record && <Chip size="small" label="No brew record" data-testid="batch-flag-no-record" />}
          </Box>
        )}
        <Typography variant="subtitle2" sx={{ mb: 1 }}>General</Typography>
        <Grid container spacing={2} sx={{ mb: 2 }}>
          <Field label="Brand" value={batch.brand?.name} />
          <Field label="Batch Number" value={batch.batch_number} />
          <Field label="Status" value={<StatusChip status={batch.status} domain="batch" />} />
        </Grid>

        <Typography variant="subtitle2" sx={{ mb: 1 }}>Actuals</Typography>
        <Grid container spacing={2} sx={{ mb: 2 }}>
          <Field label="OG" value={batch.actual_og} />
          <Field label="FG" value={batch.actual_fg} />
          <Field label="ABV" value={batch.actual_abv} />
          <Field label="Volume" value={batch.actual_volume} />
        </Grid>

        <Typography variant="subtitle2" sx={{ mb: 1 }}>Fermentation</Typography>
        <Grid container spacing={2} sx={{ mb: 2 }}>
          <Field label="Start Date" value={batch.ferm_start_date} />
          <Field label="End Date" value={batch.ferm_end_date} />
          <Field label="Temp" value={batch.ferm_temp} />
        </Grid>

        <Typography variant="subtitle2" sx={{ mb: 1 }}>Packaging</Typography>
        <Grid container spacing={2} sx={{ mb: 2 }}>
          <Field label="Package Date" value={batch.package_date} />
          <Field label="Package Type" value={batch.package_type} />
        </Grid>

        <Typography variant="subtitle2" sx={{ mb: 1 }}>Tasting</Typography>
        <Grid container spacing={2} sx={{ mb: 2 }}>
          <Field label="Rating" value={batch.rating} />
          <Field label="Tasting Notes" value={batch.tasting_notes} />
        </Grid>

      </Paper>

      {/* D66 Stop 1: the batch's recipe (its own copy, Mixed recipes, Make a draft). */}
      <BatchRecipeSummary batchId={batch.id} />

      {/* D64 §6.6: what was pitched into the batch and harvested from it. */}
      <BatchYeastSection batchId={batch.id} />

      {/* D66 Stop 1: a row per turn (made with the batch's turns), each with its recipe. */}
      <BatchTurnsSection
        batchId={batch.id}
        oldTurns={batch.brew_turns ?? []}
        onOpenTurn={(t) => { setSelectedTurn(t); setTurnDialogOpen(true); }}
      />

      {/* Log Entries */}
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1 }}>
        <Typography variant="h5">Log Entries</Typography>
        <Button
          variant="outlined"
          size="small"
          onClick={() => { setSelectedEntry(undefined); setLogDialogOpen(true); }}
        >
          Add Entry
        </Button>
      </Box>
      <Paper sx={{ border: '1px solid', borderColor: 'divider', mb: 3 }}>
        <DataGridExtended
          rows={logEntries}
          columns={logColumns}
          columnVisibilityToggle={{ storageKey: 'rockcut:batch:log' }}
          autoHeight
          disableRowSelectionOnClick
          sx={{ cursor: 'pointer' }}
          onRowClick={(params) => {
            setSelectedEntry(params.row as BatchLogEntry);
            setLogDialogOpen(true);
          }}
        />
      </Paper>

      {/* Dialogs */}
      <BatchFormDialog
        open={editOpen}
        onClose={() => {
          setEditOpen(false);
          // The batch's recipe or turns may have changed.
          void qc.invalidateQueries({ queryKey: batchRecipeKey(batch.id) });
        }}
        batch={batch}
      />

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

      <BrewTurnDialog
        open={turnDialogOpen}
        onClose={() => {
          setTurnDialogOpen(false);
          void qc.invalidateQueries({ queryKey: batchRecipeKey(batch.id) });
        }}
        batchId={batch.id}
        turn={selectedTurn}
      />

      <BatchLogEntryDialog
        open={logDialogOpen}
        onClose={() => setLogDialogOpen(false)}
        batchId={batch.id}
        entry={selectedEntry}
      />
    </>
  );
}
