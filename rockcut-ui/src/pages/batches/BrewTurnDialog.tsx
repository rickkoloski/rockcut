import { useEffect, useState } from 'react';
import { TextField } from '@mui/material';
import type { BrewTurn } from '../../lib/types';
import { useApiCreate, useApiUpdate } from '../../hooks/useApiMutation';
import FormDialog from '../../components/FormDialog';
import parseApiError from '../../lib/parseApiError';

interface BrewTurnDialogProps {
  open: boolean;
  onClose: () => void;
  batchId: number;
  turn?: BrewTurn;
}

// D68 Stop 1 (lead decisions 2): no Recipe select; a turn's recipe version
// is chosen on brew day (D66).
export default function BrewTurnDialog({ open, onClose, batchId, turn }: BrewTurnDialogProps) {
  const [turnNumber, setTurnNumber] = useState('');
  const [brewDate, setBrewDate] = useState('');
  const [actualOg, setActualOg] = useState('');
  const [actualVolume, setActualVolume] = useState('');
  const [actualEfficiency, setActualEfficiency] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setError(null);
      setTurnNumber(turn?.turn_number?.toString() ?? '');
      setBrewDate(turn?.brew_date ?? '');
      setActualOg(turn?.actual_og?.toString() ?? '');
      setActualVolume(turn?.actual_volume?.toString() ?? '');
      setActualEfficiency(turn?.actual_efficiency?.toString() ?? '');
      setNotes(turn?.notes ?? '');
    }
  }, [open, turn]);

  const createMutation = useApiCreate<BrewTurn>('/api/brew_turns', {
    invalidateKeys: [['batch', batchId]],
  });

  const updateMutation = useApiUpdate<BrewTurn>(
    (id) => `/api/brew_turns/${id}`,
    { invalidateKeys: [['batch', batchId]] },
  );

  const loading = createMutation.isPending || updateMutation.isPending;

  const handleSubmit = async () => {
    try {
      const payload: Record<string, unknown> = {
        batch_id: batchId,
        turn_number: turnNumber ? Number(turnNumber) : null,
        brew_date: brewDate || null,
        actual_og: actualOg ? Number(actualOg) : null,
        actual_volume: actualVolume ? Number(actualVolume) : null,
        actual_efficiency: actualEfficiency ? Number(actualEfficiency) : null,
        notes: notes || null,
      };

      if (turn) {
        await updateMutation.mutateAsync({ id: turn.id, ...payload });
      } else {
        await createMutation.mutateAsync(payload);
      }
      onClose();
    } catch (err) {
      setError(parseApiError(err));
    }
  };

  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title={turn ? 'Edit Brew Turn' : 'New Brew Turn'}
      onSubmit={handleSubmit}
      loading={loading}
      error={error}
    >
      <TextField
        fullWidth
        margin="dense"
        label="Turn Number"
        type="number"
        value={turnNumber}
        onChange={(e) => setTurnNumber(e.target.value)}
      />
      <TextField
        fullWidth
        margin="dense"
        label="Brew Date"
        type="date"
        value={brewDate}
        onChange={(e) => setBrewDate(e.target.value)}
        slotProps={{ inputLabel: { shrink: true } }}
      />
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
        label="Actual Volume"
        type="number"
        slotProps={{ htmlInput: { min: 0, max: 10000, step: 'any' } }}
        value={actualVolume}
        onChange={(e) => setActualVolume(e.target.value)}
      />
      <TextField
        fullWidth
        margin="dense"
        label="Actual Efficiency"
        type="number"
        slotProps={{ htmlInput: { min: 0, max: 100, step: 'any' } }}
        value={actualEfficiency}
        onChange={(e) => setActualEfficiency(e.target.value)}
      />
      <TextField
        fullWidth
        margin="dense"
        label="Notes"
        multiline
        rows={3}
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
      />
    </FormDialog>
  );
}
