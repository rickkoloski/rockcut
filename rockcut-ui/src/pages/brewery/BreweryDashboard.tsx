import { Box, Card, CardContent, Grid, Paper, Typography } from '@mui/material'
import { type GridColDef } from '@mui/x-data-grid'
import { DataGridExtended } from 'datagrid-extended'
import { useNavigate } from 'react-router-dom'
import { useApiQuery } from '../../hooks/useApiQuery'
import StatusChip from '../../components/StatusChip'
import PageHeader from '../../components/PageHeader'
import type { Brand, Batch } from '../../lib/types'
import type { RecipeListItem } from '../../lib/recipes'
import useAuth from '../../hooks/useAuth'
import TodaysTasksCard from './TodaysTasksCard'
import BrewCard from './BrewCard'
import { filterBatches } from '../../lib/batchFilter'
import { listColumns } from '../../lib/batchListValues'
import useGravityUnit from '../../hooks/useGravityUnit'

export default function BreweryDashboard() {
  const navigate = useNavigate()
  // D40: the Brewery board's Today's tasks card (Brewery members and owners).
  const { taskBoards } = useAuth()
  // D66 §5.1 (at the gate): the brewhouse device sees the Dashboard, view only.
  const isDevice = useAuth((s) => s.user?.kind === 'device')
  const hasBoard = taskBoards.some((b) => b.key === 'brewery')
  const { unit } = useGravityUnit()
  const { data: brands } = useApiQuery<Brand[]>(['brands'], '/api/brands')
  const { data: batches } = useApiQuery<Batch[]>(['batches'], '/api/batches')
  const { data: recipes } = useApiQuery<RecipeListItem[]>(['recipes'], '/api/recipes')

  const activeBatches = filterBatches(batches ?? [], 'active')

  const batchColumns: GridColDef[] = [
    // D67 QA gap 2: "#40", "P3", "X1" or "#40.1" (a planned batch has no number yet).
    { field: 'batch_number', headerName: 'Batch #', flex: 1, valueGetter: (_value: unknown, row: Batch) => row.label || row.batch_number || '' },
    { field: 'brand_name', headerName: 'Brand', flex: 1, valueGetter: (_value: unknown, row: Batch) => row.brand?.name ?? '' },
    { field: 'status', headerName: 'Status', width: 130, renderCell: (params) => <StatusChip status={params.value} domain="batch" /> },
    // D69 lead decisions 6_1 #1: from the ledger, in the viewer's unit (typed before D69 as the fallback).
    ...listColumns(['og', 'ferm_start'], unit),
  ]

  // D68 Stop 3: the Recipes count again, to Brewery → Recipes.
  const stats = [
    // The device has no Brands page.
    ...(isDevice ? [] : [{ key: 'brands', label: 'Brands', value: brands?.length ?? 0, path: '/brands' }]),
    { key: 'recipes', label: 'Recipes', value: recipes?.length ?? 0, path: '/recipes' },
    // D67 QA gap 13: each opens the list filtered to the batches it counts.
    { key: 'active', label: 'Active Batches', value: activeBatches.length, path: '/batches?status=active' },
    { key: 'completed', label: 'Completed', value: filterBatches(batches ?? [], 'completed').length, path: '/batches?status=completed' },
  ]

  return (
    <Box>
      <PageHeader breadcrumbs={[{ label: 'Home', to: '/' }, { label: 'Brewery' }]} title="Brewery Dashboard" />

      <Grid container spacing={2} sx={{ mb: 4 }}>
        {stats.map(s => (
          <Grid key={s.label} size={{ xs: 6, sm: 3 }}>
            <Card
              onClick={() => navigate(s.path)}
              data-testid={`dashboard-stat-${s.key}`}
              sx={{ cursor: 'pointer', '&:hover': { boxShadow: 3 }, transition: 'box-shadow 0.2s' }}
            >
              <CardContent sx={{ textAlign: 'center', py: 2 }}>
                <Typography variant="h3" color="primary" data-testid={`dashboard-stat-${s.key}-value`}>{s.value}</Typography>
                <Typography variant="body2" color="text.secondary">{s.label}</Typography>
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>

      {/* D66 §5.1 (at the gate): Brew today, and every batch with turns left. */}
      <BrewCard />

      {hasBoard && <TodaysTasksCard />}

      <Typography variant="h5" gutterBottom>Active Batches</Typography>
      <Paper elevation={0} sx={{ border: '1px solid', borderColor: 'divider' }}>
        <DataGridExtended
          rows={activeBatches}
          columns={batchColumns}
          columnVisibilityToggle={{ storageKey: 'rockcut:brewery:active-batches' }}
          autoHeight
          disableRowSelectionOnClick
          onRowClick={(params) => navigate(`/batches/${params.id}`)}
          pageSizeOptions={[5, 10, 25]}
          initialState={{ pagination: { paginationModel: { pageSize: 5 } } }}
          sx={{ cursor: 'pointer' }}
        />
      </Paper>

    </Box>
  )
}
