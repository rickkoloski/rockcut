import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  TextField,
  Select,
  MenuItem,
  FormControl,
  InputLabel,
  Typography,
  Box,
} from '@mui/material';
import type { Batch, Brand } from '../../lib/types';
import { useApiQuery } from '../../hooks/useApiQuery';
import { useApiCreate, useApiUpdate } from '../../hooks/useApiMutation';
import FormDialog from '../../components/FormDialog';
import parseApiError from '../../lib/parseApiError';
import RecipeFields, { RecipeReadOnly } from '../production/Gantt/RecipeFields';
import { choiceOf, recipePayload, type RecipeChoice } from '../production/Gantt/recipeChoice';
import { currentVersionOf } from '../../lib/batchRecipe';

interface BatchFormDialogProps {
  open: boolean;
  onClose: () => void;
  batch?: Batch;
}

export default function BatchFormDialog({ open, onClose, batch }: BatchFormDialogProps) {
  const { data: brands = [] } = useApiQuery<Brand[]>(['brands'], '/api/brands');

  const [brandId, setBrandId] = useState<number | ''>('');
  const [batchNumber, setBatchNumber] = useState('');
  const [status, setStatus] = useState('planned');
  const [actualOg, setActualOg] = useState('');
  const [actualFg, setActualFg] = useState('');
  const [actualAbv, setActualAbv] = useState('');
  const [actualVolume, setActualVolume] = useState('');
  const [fermStartDate, setFermStartDate] = useState('');
  const [fermEndDate, setFermEndDate] = useState('');
  const [fermTemp, setFermTemp] = useState('');
  const [packageDate, setPackageDate] = useState('');
  const [packageType, setPackageType] = useState('');
  const [rating, setRating] = useState('');
  const [tastingNotes, setTastingNotes] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  // D67 §4.2: a planned batch's recipe (a new brand starts over at its default).
  const [recipe, setRecipe] = useState<RecipeChoice | null>(null);
  const recipeEditable = !!batch?.recipe_editable;
  // D67 QA gap 8: a stale save's sentence stays while the batch is read again.
  const keepError = useRef(false);
  const qc = useQueryClient();

  useEffect(() => {
    if (open) {
      if (!keepError.current) setError(null);
      keepError.current = false;
      setRecipe(batch ? choiceOf({ recipe_version_id: batch.recipe_version_id ?? null, turns: batch.turns ?? null, day_one_turns: batch.day_one_turns ?? null }) : null);
      setBrandId(batch?.brand_id ?? '');
      setBatchNumber(batch?.batch_number ?? '');
      setStatus(batch?.status ?? 'planned');
      setActualOg(batch?.actual_og?.toString() ?? '');
      setActualFg(batch?.actual_fg?.toString() ?? '');
      setActualAbv(batch?.actual_abv?.toString() ?? '');
      setActualVolume(batch?.actual_volume?.toString() ?? '');
      setFermStartDate(batch?.ferm_start_date ?? '');
      setFermEndDate(batch?.ferm_end_date ?? '');
      setFermTemp(batch?.ferm_temp?.toString() ?? '');
      setPackageDate(batch?.package_date ?? '');
      setPackageType(batch?.package_type ?? '');
      setRating(batch?.rating?.toString() ?? '');
      setTastingNotes(batch?.tasting_notes ?? '');
      setNotes(batch?.notes ?? '');
    }
  }, [open, batch]);

  const createMutation = useApiCreate<Batch>('/api/batches', {
    invalidateKeys: [['batches']],
  });

  const updateMutation = useApiUpdate<Batch>(
    (id) => `/api/batches/${id}`,
    { invalidateKeys: [['batches'], ['batch', batch?.id]] },
  );

  const loading = createMutation.isPending || updateMutation.isPending;

  // 6285 (D67 Stop 0): a split's part and an unnumbered planned batch show their
  // label ("#40.1", "P3", "X1") read-only; the number is needed once a batch is brewed.
  const isPart = batch?.split_parent_id != null;
  const numberShown = !!batch && (isPart || (!batch.batch_number && status === 'planned'));
  const numberRequired = !isPart && status !== 'planned';

  const handleSubmit = async () => {
    try {
      const payload: Record<string, unknown> = {
        brand_id: brandId || null,
        ...(numberShown ? {} : { batch_number: batchNumber.trim() || null }),
        status,
        actual_og: actualOg ? Number(actualOg) : null,
        actual_fg: actualFg ? Number(actualFg) : null,
        actual_abv: actualAbv ? Number(actualAbv) : null,
        actual_volume: actualVolume ? Number(actualVolume) : null,
        ferm_start_date: fermStartDate || null,
        ferm_end_date: fermEndDate || null,
        ferm_temp: fermTemp ? Number(fermTemp) : null,
        package_date: packageDate || null,
        package_type: packageType || null,
        rating: rating ? Number(rating) : null,
        tasting_notes: tastingNotes || null,
        notes: notes || null,
        ...(recipeEditable && recipe ? recipePayload(recipe, !!batch?.brew_two_days) : {}),
        // D67 QA gap 8: the version this dialog shows.
        ...(batch?.lock_version != null ? { lock_version: batch.lock_version } : {}),
      };

      if (batch) {
        await updateMutation.mutateAsync({ id: batch.id, ...payload });
      } else {
        await createMutation.mutateAsync(payload);
      }
      onClose();
    } catch (err) {
      setError(parseApiError(err));
      // D67 QA gap 8: someone changed it since: show the batch as it is now.
      if ((err as { response?: { status?: number } })?.response?.status === 409 && batch) {
        keepError.current = true;
        await qc.invalidateQueries({ queryKey: ['batch', batch.id] });
      }
    }
  };

  const close = () => {
    keepError.current = false;
    onClose();
  };

  return (
    <FormDialog
      open={open}
      onClose={close}
      title={batch ? 'Edit Batch' : 'New Batch'}
      onSubmit={handleSubmit}
      loading={loading}
      error={error}
      testId="batch-form"
    >
      <Typography variant="subtitle2" sx={{ mt: 1, mb: 1 }}>General</Typography>
      <FormControl fullWidth margin="dense">
        <InputLabel>Brand</InputLabel>
        <Select
          value={brandId}
          label="Brand"
          onChange={(e) => {
            setBrandId(e.target.value as number);
            setRecipe(null);
          }}
        >
          {brands.map((b) => (
            <MenuItem key={b.id} value={b.id}>{b.name}</MenuItem>
          ))}
        </Select>
      </FormControl>
      {numberShown ? (
        <TextField
          fullWidth
          margin="dense"
          label="Batch"
          value={batch?.label || 'Not scheduled'}
          helperText={isPart ? 'A part of a split batch' : 'Numbered on brew day'}
          slotProps={{ input: { readOnly: true }, htmlInput: { 'data-testid': 'batch-form-label' } }}
        />
      ) : (
        <TextField
          fullWidth
          margin="dense"
          label="Batch Number"
          required={numberRequired}
          value={batchNumber}
          onChange={(e) => setBatchNumber(e.target.value)}
          slotProps={{ htmlInput: { 'data-testid': 'batch-form-number' } }}
        />
      )}
      {batch && recipeEditable && (
        <Box sx={{ mt: 1, mb: 1 }}>
          <RecipeFields
            brandId={brandId}
            volume={batch.volume_bbl ?? null}
            twoDays={!!batch.brew_two_days}
            value={recipe}
            onChange={setRecipe}
            testId="batch-form"
            current={brandId === batch.brand_id ? currentVersionOf(batch) : null}
          />
        </Box>
      )}
      {batch && !recipeEditable && batch.recipe_editable === false && (
        <Box sx={{ mt: 1, mb: 1 }}>
          <RecipeReadOnly
            batch={{
              recipe_version_id: batch.recipe_version_id ?? null,
              recipe_id: batch.recipe_id ?? null,
              recipe_name: batch.recipe_name ?? null,
              recipe_version_label: batch.recipe_version_label ?? null,
              recipe_label: batch.recipe_label ?? null,
              target_yield_bbl: batch.target_yield_bbl ?? null,
              turns: batch.turns ?? null,
              day_one_turns: batch.day_one_turns ?? null,
              turns_by_day: batch.turns_by_day ?? null,
              recipe_from_parent: !!batch.recipe_from_parent,
              share: batch.share ?? null,
              recipe_editable: false,
              brew_two_days: !!batch.brew_two_days,
            }}
            testId="batch-form"
          />
        </Box>
      )}
      <FormControl fullWidth margin="dense">
        <InputLabel>Status</InputLabel>
        <Select value={status} label="Status" onChange={(e) => setStatus(e.target.value)}>
          <MenuItem value="planned">Planned</MenuItem>
          <MenuItem value="brewing">Brewing</MenuItem>
          <MenuItem value="fermenting">Fermenting</MenuItem>
          <MenuItem value="conditioning">Conditioning</MenuItem>
          <MenuItem value="completed">Completed</MenuItem>
          <MenuItem value="dumped">Dumped</MenuItem>
        </Select>
      </FormControl>

      <Typography variant="subtitle2" sx={{ mt: 2, mb: 1 }}>Actuals</Typography>
      <Box sx={{ display: 'flex', gap: 1 }}>
        <TextField
          fullWidth
          margin="dense"
          label="Actual OG"
          type="number"
          slotProps={{ htmlInput: { min: 0.95, max: 1.2, step: 'any' } }}
          value={actualOg}
          onChange={(e) => setActualOg(e.target.value)}
        />
        <TextField
          fullWidth
          margin="dense"
          label="Actual FG"
          type="number"
          slotProps={{ htmlInput: { min: 0.95, max: 1.2, step: 'any' } }}
          value={actualFg}
          onChange={(e) => setActualFg(e.target.value)}
        />
      </Box>
      <Box sx={{ display: 'flex', gap: 1 }}>
        <TextField
          fullWidth
          margin="dense"
          label="Actual ABV"
          type="number"
          slotProps={{ htmlInput: { min: 0, max: 100, step: 'any' } }}
          value={actualAbv}
          onChange={(e) => setActualAbv(e.target.value)}
        />
        <TextField
          fullWidth
          margin="dense"
          label="Actual Volume"
          type="number"
          slotProps={{ htmlInput: { min: 0, max: 10000, step: 'any' } }}
          value={actualVolume}
          onChange={(e) => setActualVolume(e.target.value)}
        />
      </Box>

      <Typography variant="subtitle2" sx={{ mt: 2, mb: 1 }}>Fermentation</Typography>
      <Box sx={{ display: 'flex', gap: 1 }}>
        <TextField
          fullWidth
          margin="dense"
          label="Ferm Start Date"
          type="date"
          value={fermStartDate}
          onChange={(e) => setFermStartDate(e.target.value)}
          slotProps={{ inputLabel: { shrink: true } }}
        />
        <TextField
          fullWidth
          margin="dense"
          label="Ferm End Date"
          type="date"
          value={fermEndDate}
          onChange={(e) => setFermEndDate(e.target.value)}
          slotProps={{ inputLabel: { shrink: true } }}
        />
      </Box>
      <TextField
        fullWidth
        margin="dense"
        label="Ferm Temp"
        type="number"
        slotProps={{ htmlInput: { min: 25, max: 110, step: 'any' } }}
        value={fermTemp}
        onChange={(e) => setFermTemp(e.target.value)}
      />

      <Typography variant="subtitle2" sx={{ mt: 2, mb: 1 }}>Packaging</Typography>
      <Box sx={{ display: 'flex', gap: 1 }}>
        <TextField
          fullWidth
          margin="dense"
          label="Package Date"
          type="date"
          value={packageDate}
          onChange={(e) => setPackageDate(e.target.value)}
          slotProps={{ inputLabel: { shrink: true } }}
        />
        <FormControl fullWidth margin="dense">
          <InputLabel>Package Type</InputLabel>
          <Select
            value={packageType}
            label="Package Type"
            onChange={(e) => setPackageType(e.target.value)}
          >
            <MenuItem value=""><em>None</em></MenuItem>
            <MenuItem value="keg">Keg</MenuItem>
            <MenuItem value="bottle">Bottle</MenuItem>
            <MenuItem value="can">Can</MenuItem>
          </Select>
        </FormControl>
      </Box>

      <Typography variant="subtitle2" sx={{ mt: 2, mb: 1 }}>Tasting</Typography>
      <TextField
        fullWidth
        margin="dense"
        label="Rating (1-5)"
        type="number"
        value={rating}
        onChange={(e) => setRating(e.target.value)}
        slotProps={{ htmlInput: { min: 1, max: 5 } }}
      />
      <TextField
        fullWidth
        margin="dense"
        label="Tasting Notes"
        multiline
        rows={2}
        value={tastingNotes}
        onChange={(e) => setTastingNotes(e.target.value)}
      />
      <TextField
        fullWidth
        margin="dense"
        label="Notes"
        multiline
        rows={2}
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
      />
    </FormDialog>
  );
}
