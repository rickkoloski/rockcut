import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import PlannedSourcePicker, { PlannedSourceLine } from '../../components/PlannedSourcePicker';
import { getPitchSources, pitchSourcesKey, type PitchSources } from '../../lib/brewDay';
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
import { REPLACE_OWN_RECIPE, currentVersionOf, replaceOwnRecipe } from '../../lib/batchRecipe';
import ConfirmDialog from '../../components/ConfirmDialog';
import GravityField from '../../components/GravityField';
import { sgToSend } from '../../lib/gravity';
import useGravityUnit from '../../hooks/useGravityUnit';

interface BatchFormDialogProps {
  open: boolean;
  onClose: () => void;
  batch?: Batch;
}

/**
 * D66 Stop 0 (D70 lint, `react-hooks/set-state-in-effect`): the form is keyed
 * on each opening and on the batch's version, so it starts from the batch's
 * values (D37's EntryDialog pattern) instead of setting them in an effect. A
 * stale save's sentence (D67 QA gap 8) is kept here, across the remount the
 * batch's new version brings.
 */
export default function BatchFormDialog({ open, onClose, batch }: BatchFormDialogProps) {
  const [stale, setStale] = useState<string | null>(null);
  const close = () => {
    setStale(null);
    onClose();
  };
  return (
    <BatchForm
      key={open ? `${batch?.id ?? 'new'}-${batch?.lock_version ?? ''}` : 'closed'}
      open={open}
      onClose={close}
      batch={batch}
      stale={stale}
      onStale={setStale}
    />
  );
}

function BatchForm({ open, onClose, batch, stale, onStale }: BatchFormDialogProps & { stale: string | null; onStale: (sentence: string) => void }) {
  const { data: brands = [] } = useApiQuery<Brand[]>(['brands'], '/api/brands');

  const [brandId, setBrandId] = useState<number | ''>(batch?.brand_id ?? '');
  const [batchNumber, setBatchNumber] = useState(batch?.batch_number ?? '');
  const [status, setStatus] = useState(batch?.status ?? 'planned');
  const [actualOg, setActualOg] = useState(batch?.actual_og?.toString() ?? '');
  const [actualFg, setActualFg] = useState(batch?.actual_fg?.toString() ?? '');
  const [actualAbv, setActualAbv] = useState(batch?.actual_abv?.toString() ?? '');
  const [actualVolume, setActualVolume] = useState(batch?.actual_volume?.toString() ?? '');
  const [fermStartDate, setFermStartDate] = useState(batch?.ferm_start_date ?? '');
  const [fermEndDate, setFermEndDate] = useState(batch?.ferm_end_date ?? '');
  const [fermTemp, setFermTemp] = useState(batch?.ferm_temp?.toString() ?? '');
  const [packageDate, setPackageDate] = useState(batch?.package_date ?? '');
  const [packageType, setPackageType] = useState(batch?.package_type ?? '');
  const [rating, setRating] = useState(batch?.rating?.toString() ?? '');
  const [tastingNotes, setTastingNotes] = useState(batch?.tasting_notes ?? '');
  const [notes, setNotes] = useState(batch?.notes ?? '');
  // D72 Stop 4 (§7.1): the planned pitch source; undefined until one is picked here.
  const [plannedKey, setPlannedKey] = useState<string | undefined>(undefined);
  const [pickingSource, setPickingSource] = useState(false);
  const sourcesQ = useQuery({ queryKey: pitchSourcesKey(batch?.id ?? 0), queryFn: () => getPitchSources(batch!.id), enabled: open && !!batch && batch.split_parent_id == null });
  // D67 QA gap 8: a stale save's sentence stays while the batch is read again (the remount).
  const [error, setError] = useState<string | null>(stale);
  // D67 §4.2: a planned batch's recipe (a new brand starts over at its default).
  const [recipe, setRecipe] = useState<RecipeChoice | null>(() =>
    batch ? choiceOf({ recipe_version_id: batch.recipe_version_id ?? null, turns: batch.turns ?? null, day_one_turns: batch.day_one_turns ?? null }) : null,
  );
  const recipeEditable = !!batch?.recipe_editable;
  const gravity = useGravityUnit();
  const qc = useQueryClient();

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

  // D66 Stop 1 (§4.1): a recipe change on a batch with its own recipe asks first.
  const [replacing, setReplacing] = useState<Record<string, unknown> | null>(null);

  const send = async (payload: Record<string, unknown>) => {
    try {
      if (batch) {
        await updateMutation.mutateAsync({ id: batch.id, ...payload } as Parameters<typeof updateMutation.mutateAsync>[0]);
      } else {
        await createMutation.mutateAsync(payload);
      }
      onClose();
    } catch (err) {
      if (replaceOwnRecipe(err)) {
        setReplacing(payload);
        return;
      }
      const sentence = parseApiError(err);
      setError(sentence);
      // D67 QA gap 8: someone changed it since: show the batch as it is now.
      if ((err as { response?: { status?: number } })?.response?.status === 409 && batch) {
        onStale(sentence);
        await qc.invalidateQueries({ queryKey: ['batch', batch.id] });
      }
    }
  };

  const handleSubmit = async () => {
    {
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
        ...(plannedKey !== undefined ? { planned_pitch_source: plannedKey } : {}),
        // D67 QA gap 8: the version this dialog shows.
        ...(batch?.lock_version != null ? { lock_version: batch.lock_version } : {}),
      };

      await send(payload);
    }
  };

  const close = onClose;

  const replaceQuestion = (
    <ConfirmDialog
      open={!!replacing}
      onClose={() => setReplacing(null)}
      onConfirm={async () => {
        const payload = replacing!;
        setReplacing(null);
        await send({ ...payload, replace_copy: true });
      }}
      title="Replace the batch's own recipe?"
      message={REPLACE_OWN_RECIPE}
      confirmLabel="Replace"
      confirmColor="error"
      testId="batch-replace-own-recipe"
    />
  );

  return (
    <FormDialog
      open={open}
      onClose={close}
      title={batch ? 'Edit Batch' : 'New Batch'}
      onSubmit={handleSubmit}
      loading={loading}
      error={error}
      testId="batch-form"
      // D72 7100: phone and browser Back close Edit Batch and stay on the batch page, as Add note does.
      phone={!!batch}
    >
      <Typography variant="subtitle2" sx={{ mt: 1, mb: 1 }}>General</Typography>
      <FormControl fullWidth margin="dense">
        <InputLabel id="batch-form-brand-label">Brand</InputLabel>
        <Select
          labelId="batch-form-brand-label"
          id="batch-form-brand"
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
        <InputLabel id="batch-form-status-label">Status</InputLabel>
        <Select labelId="batch-form-status-label" id="batch-form-status" value={status} label="Status" onChange={(e) => setStatus(e.target.value)}>
          <MenuItem value="planned">Planned</MenuItem>
          <MenuItem value="brewing">Brewing</MenuItem>
          <MenuItem value="fermenting">Fermenting</MenuItem>
          <MenuItem value="conditioning">Conditioning</MenuItem>
          <MenuItem value="completed">Completed</MenuItem>
          <MenuItem value="dumped">Dumped</MenuItem>
        </Select>
      </FormControl>

      <Typography variant="subtitle2" sx={{ mt: 2, mb: 1 }}>Actuals</Typography>
      {/* D66 Stop 5 (§8, 4987): the batch's OG and FG in °P or SG, stored as SG. */}
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mt: 1 }}>
        <GravityField
          value={actualOg || null}
          unit={gravity.unit}
          onUnitChange={gravity.setUnit}
          onCommit={(sg) => setActualOg(sg == null ? '' : sgToSend(sg))}
          label="Actual OG"
          testId="batch-form-actual-og"
        />
        <GravityField
          value={actualFg || null}
          unit={gravity.unit}
          onUnitChange={gravity.setUnit}
          onCommit={(sg) => setActualFg(sg == null ? '' : sgToSend(sg))}
          label="Actual FG"
          testId="batch-form-actual-fg"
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
          <InputLabel id="batch-form-package-type-label">Package Type</InputLabel>
          <Select
            labelId="batch-form-package-type-label"
            id="batch-form-package-type"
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

      {/* Stop 5 (lead decision 4): the heading and one line show while the sources load, so nothing moves. */}
      {batch && batch.split_parent_id == null && (
        <Box data-testid="batch-form-planned-source">
          <Typography variant="subtitle2" sx={{ mt: 2, mb: 1 }}>Planned pitch source</Typography>
          {!sourcesQ.data ? (
            <Typography variant="body2" color="text.secondary" data-testid="batch-form-planned-loading">
              …
            </Typography>
          ) : plannedKey === undefined ? (
            <PlannedSourceLine planned={sourcesQ.data.planned} onChange={() => setPickingSource(true)} testId="batch-form-planned" />
          ) : (
            <PlannedSourceLine
              planned={{ ...sourcesQ.data.planned, name: plannedLabel(sourcesQ.data, plannedKey), empty: false }}
              onChange={() => setPickingSource(true)}
              testId="batch-form-planned"
            />
          )}
          {pickingSource && sourcesQ.data && (
            <PlannedSourcePicker
              batchId={batch.id}
              current={plannedKey ?? sourcesQ.data.planned.key}
              onClose={() => setPickingSource(false)}
              onPick={async (key) => {
                setPlannedKey(key);
                return null;
              }}
            />
          )}
        </Box>
      )}

      <Typography variant="subtitle2" sx={{ mt: 2, mb: 1 }}>Tasting</Typography>
      <TextField
        fullWidth
        margin="dense"
        label="Rating (1-5)"
        type="number"
        value={rating}
        onChange={(e) => setRating(e.target.value)}
        slotProps={{ htmlInput: { min: 1, max: 5, step: 1 } }}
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
      {replaceQuestion}
    </FormDialog>
  );
}

/** The name of a source picked in Edit Batch, from the picker's options (null for none). */
function plannedLabel(sources: PitchSources, key: string): string | null {
  if (!key) return null;
  const o = [...sources.options.matching, ...sources.options.others].find((x) => x.key === key);
  return o ? o.label.split(' · ')[0] : key;
}
