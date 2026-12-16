import { useState } from 'react';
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
import ItemNotFound from '../../components/ItemNotFound';
import { httpStatus, retryUnless404 } from '../../lib/notFound';
import parseApiError from '../../lib/parseApiError';

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <Grid size={{ xs: 6, sm: 4, md: 3 }}>
      <Typography variant="caption" color="text.secondary">{label}</Typography>
      <Typography variant="body2" component="div">{value ?? '—'}</Typography>
    </Grid>
  );
}

// D68 Stop 1 (lead decisions 2): no Recipe column until a turn has a recipe version (D66).
const turnColumns: GridColDef[] = [
  { field: 'turn_number', headerName: 'Turn #', width: 90 },
  { field: 'brew_date', headerName: 'Brew Date', flex: 1, minWidth: 120 },
  { field: 'actual_og', headerName: 'OG', width: 90 },
  { field: 'actual_volume', headerName: 'Volume', width: 100 },
  { field: 'actual_efficiency', headerName: 'Efficiency', width: 110 },
];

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
  const [selectedEntry, setSelectedEntry] = useState<BatchLogEntry | undefined>();

  // D55 lead decisions 6 (gap 10): a batch that doesn't exist says so. D66 Stop 0 (D63
  // carry-in, 6302): one deleted here or on the Gantt says "This batch was deleted" from
  // Back or Forward, never the cached batch (a 404 wins over it).
  if (!validId || httpStatus(error) === 404) {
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
    try {
      await deleteMutation.mutateAsync(batch.id);
      // D66 Stop 0 (6302): the confirm closes and its phone Back entry comes off before
      // the list opens, so Forward after Back goes to the list, not the deleted page.
      setDeleteOpen(false);
      afterBackCloses(() => navigate('/batches'));
    } catch (err) {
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

      {/* D64 §6.6: what was pitched into the batch and harvested from it. */}
      <BatchYeastSection batchId={batch.id} />

      {/* Brew Turns */}
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1 }}>
        <Typography variant="h5">Brew Turns</Typography>
        <Button
          variant="outlined"
          size="small"
          onClick={() => { setSelectedTurn(undefined); setTurnDialogOpen(true); }}
        >
          Add Turn
        </Button>
      </Box>
      <Paper sx={{ border: '1px solid', borderColor: 'divider', mb: 3 }}>
        <DataGridExtended
          rows={batch.brew_turns ?? []}
          columns={turnColumns}
          columnVisibilityToggle={{ storageKey: 'rockcut:batch:turns' }}
          autoHeight
          disableRowSelectionOnClick
          sx={{ cursor: 'pointer' }}
          onRowClick={(params) => {
            setSelectedTurn(params.row as BrewTurn);
            setTurnDialogOpen(true);
          }}
        />
      </Paper>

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
      <BatchFormDialog open={editOpen} onClose={() => setEditOpen(false)} batch={batch} />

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
        onClose={() => setTurnDialogOpen(false)}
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
