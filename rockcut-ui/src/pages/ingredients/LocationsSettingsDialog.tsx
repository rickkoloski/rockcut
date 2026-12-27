import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Table,
  TableBody,
  TableCell,
  TableRow,
  TextField,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material'
import AddIcon from '@mui/icons-material/Add'
import EditIcon from '@mui/icons-material/Edit'
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward'
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward'
import FormDialog from '../../components/FormDialog'
import api from '../../lib/api'
import { usePhoneBackCloses } from '../../hooks/useBackCloses'
import { GRAIN_KEYS } from '../../lib/inventory'
import { useStockLocations } from '../../lib/locations'
import parseApiError from '../../lib/parseApiError'
import type { StockLocation } from '../../lib/types'

/** A location write refreshes the list, Ready to use, and every stock read (names show there). */
function useRefresh() {
  const qc = useQueryClient()
  return () => Promise.all(GRAIN_KEYS.map((queryKey) => qc.invalidateQueries({ queryKey })))
}

/**
 * D67 §8.2, §11: the Locations list (Ingredient settings). Owners and Brewery
 * managers add, rename, reorder, and deactivate; everyone else (the
 * brewhouse device too) sees it read only. A location with stock can't be
 * deactivated (the API's sentence names the lots), and at least one stays
 * active. A new location starts unticked for every type in Ready to use.
 */
export default function LocationsSettingsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const phone = useMediaQuery(useTheme().breakpoints.down('sm'))
  const { locations, canManage, isLoading } = useStockLocations()
  const [editing, setEditing] = useState<StockLocation | 'new' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const refresh = useRefresh()
  usePhoneBackCloses(open && !editing, onClose)

  const run = async (fn: () => Promise<unknown>) => {
    setError(null)
    setBusy(true)
    try {
      await fn()
    } catch (err) {
      setError(parseApiError(err))
    } finally {
      await refresh()
      setBusy(false)
    }
  }

  const move = (index: number, by: -1 | 1) => {
    const ids = locations.map((l) => l.id)
    const [id] = ids.splice(index, 1)
    ids.splice(index + by, 0, id)
    return run(() => api.put('/api/stock_locations/order', { ids }))
  }

  const setActive = (l: StockLocation, active: boolean) => run(() => api.patch(`/api/stock_locations/${l.id}`, { active }))

  return (
    <Dialog open={open} onClose={onClose} fullScreen={phone} fullWidth maxWidth="sm" data-testid="locations-settings">
      <DialogTitle>Locations</DialogTitle>
      <DialogContent>
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, flexWrap: 'wrap', mb: 1 }}>
          <Typography variant="body2" color="text.secondary">
            Where stock is kept. A lot can have stock in more than one.
          </Typography>
          {canManage && (
            <Button startIcon={<AddIcon />} onClick={() => setEditing('new')} data-testid="location-add">
              Add location
            </Button>
          )}
        </Box>
        {!isLoading && !canManage && (
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }} data-testid="locations-read-only">
            Only Brewery managers and owners change these.
          </Typography>
        )}
        {error && (
          <Alert severity="error" sx={{ mb: 1 }} onClose={() => setError(null)} data-testid="locations-error">
            {error}
          </Alert>
        )}
        <Table size="small" data-testid="locations-list">
          <TableBody>
            {locations.map((l, i) => (
              <TableRow key={l.id} data-testid={`location-${l.id}`} sx={{ opacity: l.active ? 1 : 0.6 }}>
                <TableCell sx={{ overflowWrap: 'anywhere' }}>
                  <span data-testid={`location-${l.id}-name`}>{l.name}</span>
                  {!l.active && <Chip size="small" label="Inactive" sx={{ ml: 1 }} />}
                </TableCell>
                {canManage && (
                  <TableCell align="right" sx={{ whiteSpace: 'nowrap', pr: 0 }}>
                    <Tooltip title="Up">
                      <span>
                        <IconButton size="small" aria-label={`Move ${l.name} up`} disabled={busy || i === 0} onClick={() => move(i, -1)} data-testid={`location-${l.id}-up`}>
                          <ArrowUpwardIcon fontSize="small" />
                        </IconButton>
                      </span>
                    </Tooltip>
                    <Tooltip title="Down">
                      <span>
                        <IconButton size="small" aria-label={`Move ${l.name} down`} disabled={busy || i === locations.length - 1} onClick={() => move(i, 1)} data-testid={`location-${l.id}-down`}>
                          <ArrowDownwardIcon fontSize="small" />
                        </IconButton>
                      </span>
                    </Tooltip>
                    <Tooltip title="Rename">
                      <IconButton size="small" aria-label={`Rename ${l.name}`} onClick={() => setEditing(l)} data-testid={`location-${l.id}-edit`}>
                        <EditIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                    <Button size="small" disabled={busy} onClick={() => setActive(l, !l.active)} data-testid={`location-${l.id}-active`}>
                      {l.active ? 'Deactivate' : 'Reactivate'}
                    </Button>
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} data-testid="locations-settings-close">
          Close
        </Button>
      </DialogActions>
      {editing && <LocationForm location={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </Dialog>
  )
}

function LocationForm({ location, onClose }: { location: StockLocation | null; onClose: () => void }) {
  const refresh = useRefresh()
  const [name, setName] = useState(location?.name ?? '')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const submit = async () => {
    if (!name.trim()) return setError('Enter the name')
    setSaving(true)
    try {
      if (location) await api.patch(`/api/stock_locations/${location.id}`, { name: name.trim() })
      else await api.post('/api/stock_locations', { name: name.trim() })
      await refresh()
      onClose()
    } catch (err) {
      setError(parseApiError(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <FormDialog open phone onClose={onClose} title={location ? 'Rename location' : 'Add location'} onSubmit={submit} loading={saving} error={error} testId="location-dialog">
      <TextField label="Name" value={name} onChange={(e) => setName(e.target.value)} required fullWidth autoFocus slotProps={{ htmlInput: { maxLength: 60, 'data-testid': 'location-name' } }} />
      {!location && (
        <Typography variant="body2" color="text.secondary">
          A new location starts unticked for every type in Brewery settings → Ready to use.
        </Typography>
      )}
    </FormDialog>
  )
}
