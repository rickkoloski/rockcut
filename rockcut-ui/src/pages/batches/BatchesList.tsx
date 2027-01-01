import { useState, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Box,
  Button,
  FormControl,
  InputAdornment,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  TextField,
} from '@mui/material';
import SearchIcon from '@mui/icons-material/Search';
import type { GridColDef } from '@mui/x-data-grid';
import { DataGridExtended } from 'datagrid-extended';
import type { Batch } from '../../lib/types';
import { useApiQuery } from '../../hooks/useApiQuery';
import useAuth from '../../hooks/useAuth';
import PageHeader from '../../components/PageHeader';
import StatusChip from '../../components/StatusChip';
import BatchFormDialog from './BatchFormDialog';
import ListedAbvCell from './ListedAbvCell';
import { BATCH_STATUSES, filterBatches, parseBatchFilter } from '../../lib/batchFilter';
import { listColumns, listTexts } from '../../lib/batchListValues';
import useGravityUnit from '../../hooks/useGravityUnit';

const baseColumns: GridColDef[] = [
  // D67 QA gap 2: "#40", "P3", "X1" or "#40.1" (a planned batch has no number yet).
  { field: 'batch_number', headerName: 'Batch #', flex: 1, minWidth: 110, valueGetter: (_value: unknown, row: Batch) => row.label || row.batch_number || '' },
  {
    field: 'brand_name',
    headerName: 'Brand',
    flex: 1,
    minWidth: 130,
    valueGetter: (_value: unknown, row: Batch) => row.brand?.name ?? '',
  },
  {
    field: 'status',
    headerName: 'Status',
    width: 130,
    renderCell: (params) => <StatusChip status={params.value} domain="batch" />,
  },
];

export default function BatchesList() {
  const navigate = useNavigate();
  // D67 QA gap 13: the filter is in the URL (`?status=active`, `?status=completed`),
  // so the Dashboard's cards open the list showing what they count, and Back works.
  const [params, setParams] = useSearchParams();
  const statusFilter = parseBatchFilter(params.get('status'));
  const setStatusFilter = (value: string) =>
    setParams(
      (p) => {
        if (value) p.set('status', value);
        else p.delete('status');
        return p;
      },
      { replace: true },
    );
  const [formOpen, setFormOpen] = useState(false);
  // D66 local QA gap 9: the brewhouse device views batches; it can't add one (the API answers 403).
  const isDevice = useAuth((s) => s.user?.kind === 'device');
  const [search, setSearch] = useState('');
  // D69 lead decisions 6_1 #1: OG, FG, ABV and Ferm Start from the ledger and Set FG, in the viewer's unit.
  const { unit } = useGravityUnit();
  const columns = useMemo(
    () => [
      ...baseColumns,
      ...listColumns(['og', 'fg', 'abv', 'listed_abv', 'ferm_start'], unit).map((c) =>
        // D73 §5.3: a flagged listed ABV has an icon that says why.
        c.field === 'list_listed_abv' ? { ...c, renderCell: (p: { value?: unknown; row: Batch }) => <ListedAbvCell text={String(p.value ?? '')} flag={p.row.list_values?.listed_abv_flag} /> } : c,
      ),
    ],
    [unit],
  );

  // Every batch, filtered here (the Dashboard's counts use the same rule).
  // D73 Stop 7d (gap 6): read each time the list opens (the listed ABV, its tolerance), not a copy up to 30 s old.
  const { data: batches = [] } = useApiQuery<Batch[]>(['batches'], '/api/batches', undefined, { staleTime: 0 });

  const filteredBatches = useMemo(() => {
    const shown = filterBatches(batches, statusFilter);
    if (!search) return shown;
    const term = search.toLowerCase();
    return shown.filter((b) =>
      [b.label, b.batch_number, b.brand?.name, b.status, ...Object.values(listTexts(b, unit))]
        .filter(Boolean)
        .map(String)
        .join(' ')
        .toLowerCase()
        .includes(term),
    );
  }, [batches, statusFilter, search, unit]);

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: 'Home', to: '/' }, { label: 'Batches' }]}
        title="Batches"
        action={isDevice ? undefined : { label: 'Add Batch', onClick: () => setFormOpen(true), testId: 'batches-add-button' }}
      />

      {/* D66 Stop 0 (6897): wraps on a phone, so nothing is off-screen at 360 px. */}
      <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 2, mb: 2 }} data-testid="batches-toolbar">
        <TextField
          size="small"
          placeholder="Search..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> } }}
          sx={{ width: { xs: '100%', sm: 260 } }}
        />
        <FormControl sx={{ width: { xs: '100%', sm: 240 } }} size="small">
          <InputLabel id="batches-status-filter-label">Status Filter</InputLabel>
          <Select
            labelId="batches-status-filter-label"
            id="batches-status-filter"
            value={statusFilter}
            label="Status Filter"
            onChange={(e) => setStatusFilter(e.target.value)}
            data-testid="batches-status-filter"
          >
            <MenuItem value="">All</MenuItem>
            <MenuItem value="active">active (not completed or dumped)</MenuItem>
            {BATCH_STATUSES.map((s) => (
              <MenuItem key={s} value={s}>{s}</MenuItem>
            ))}
          </Select>
        </FormControl>
        {statusFilter && (
          <Button size="small" onClick={() => setStatusFilter('')} data-testid="batches-show-all">
            Show all batches
          </Button>
        )}
      </Box>

      <Paper sx={{ border: '1px solid', borderColor: 'divider', minWidth: 0, maxWidth: '100%', overflow: 'hidden' }}>
        <DataGridExtended
          rows={filteredBatches}
          columns={columns}
          columnVisibilityToggle={{ storageKey: 'rockcut:batches:list' }}
          autoHeight
          disableRowSelectionOnClick
          sx={{ cursor: 'pointer' }}
          onRowClick={(params) => navigate(`/batches/${params.id}`)}
        />
      </Paper>

      {!isDevice && <BatchFormDialog open={formOpen} onClose={() => setFormOpen(false)} />}
    </>
  );
}
