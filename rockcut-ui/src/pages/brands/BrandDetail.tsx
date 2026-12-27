import { useState } from 'react';
import { afterBackCloses } from '../../hooks/useBackCloses';
import { useParams, useNavigate } from 'react-router-dom';
import {
  Box,
  Alert,
  CircularProgress,
  Grid,
  IconButton,
  Paper,
  Tooltip,
  Typography,
} from '@mui/material';
import EditIcon from '@mui/icons-material/Edit';
import DeleteIcon from '@mui/icons-material/Delete';
import PageHeader from '../../components/PageHeader';
import StatusChip from '../../components/StatusChip';
import ConfirmDialog from '../../components/ConfirmDialog';
import { useApiQuery } from '../../hooks/useApiQuery';
import { useApiDelete } from '../../hooks/useApiMutation';
import BrandFormDialog from './BrandFormDialog';
import BrandBrewing from './BrandBrewing';
import type { Brand } from '../../lib/types';
import ItemNotFound from '../../components/ItemNotFound';
import { httpStatus, retryUnless404 } from '../../lib/notFound';
import parseApiError from '../../lib/parseApiError';

// D68 Stop 3: the brand's brewing values and its recipes (`BrandBrewing`).
export default function BrandDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const brandId = Number(id);

  const { data: brand, isLoading: brandLoading, error: brandError } = useApiQuery<Brand>(
    ['brand', brandId],
    `/api/brands/${id}`,
    undefined,
    { retry: retryUnless404 },
  );

  const deleteMutation = useApiDelete(
    (delId) => `/api/brands/${delId}`,
    { invalidateKeys: [['brands']], rowKey: (rowId) => ['brand', rowId] },
  );

  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // D55 lead decisions 6 (gap 10): a brand that doesn't exist says so.
  if (!brand && httpStatus(brandError) === 404) {
    return <ItemNotFound what="Brand" backTo="/brands" backLabel="Back to Brands" testId="brand-not-found" rowKey={['brand', brandId]} />;
  }

  if (!brand && brandError) {
    return <Alert severity="error">{parseApiError(brandError)}</Alert>;
  }

  if (brandLoading || !brand) {
    return <CircularProgress />;
  }

  const handleDelete = async () => {
    try {
      await deleteMutation.mutateAsync(brandId);
      // D66 Stop 0 (6302): the confirm's phone Back entry off first.
      setDeleteOpen(false);
      afterBackCloses(() => navigate('/brands'));
    } catch (err) {
      // Gap 13: a brand with batches or recipes says so.
      setDeleteError(parseApiError(err));
    }
  };

  const fields: { label: string; value: unknown }[] = [
    { label: 'Name', value: brand.name },
    { label: 'Style', value: brand.style },
    { label: 'Description', value: brand.description },
    { label: 'Target ABV', value: brand.target_abv },
    { label: 'Target IBU', value: brand.target_ibu },
    { label: 'Target SRM', value: brand.target_srm },
    { label: 'Target Effective OG (°P)', value: brand.target_eog },
    { label: 'Status', value: brand.status },
  ];

  return (
    <>
      <PageHeader
        breadcrumbs={[
          { label: 'Home', to: '/' },
          { label: 'Brands', to: '/brands' },
          { label: brand.name },
        ]}
        title={brand.name}
        toolbar={
          <Box sx={{ display: 'flex', gap: 0.5 }}>
            <Tooltip title="Edit Brand"><IconButton data-testid="brand-edit-button" onClick={() => setEditOpen(true)}><EditIcon /></IconButton></Tooltip>
            <Tooltip title="Delete Brand"><IconButton onClick={() => { setDeleteError(null); setDeleteOpen(true); }} color="error"><DeleteIcon /></IconButton></Tooltip>
          </Box>
        }
      />

      <Paper sx={{ p: 3, mb: 3, border: '1px solid', borderColor: 'divider' }}>
        <Grid container spacing={2}>
          {fields.map((f) => (
            <Grid size={{ xs: 12, sm: 6 }} key={f.label}>
              <Typography variant="caption" color="text.secondary">
                {f.label}
              </Typography>
              {f.label === 'Status' ? (
                <StatusChip status={String(f.value ?? '')} domain="brand" />
              ) : (
                <Typography variant="body1">{String(f.value ?? '—')}</Typography>
              )}
            </Grid>
          ))}
        </Grid>

      </Paper>

      <BrandBrewing brand={brand} />

      <BrandFormDialog open={editOpen} onClose={() => setEditOpen(false)} brand={brand} />
      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={handleDelete}
        title="Delete Brand"
        message={`Are you sure you want to delete "${brand.name}"? This action cannot be undone.`}
        loading={deleteMutation.isPending}
        testId="brand-delete-confirm"
      >
        {deleteError && (
          <Alert severity="error" sx={{ mt: 1 }} data-testid="brand-delete-error">
            {deleteError}
          </Alert>
        )}
      </ConfirmDialog>
    </>
  );
}
