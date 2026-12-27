import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Box, Button, Checkbox, CircularProgress, Paper, Table, TableBody, TableCell, TableHead, TableRow, TextField, Typography } from '@mui/material'
import EditIcon from '@mui/icons-material/Edit'
import api from '../../lib/api'
import parseApiError from '../../lib/parseApiError'
import type { ReadinessType, StockLocation } from '../../lib/types'

const READINESS_KEY = ['location_readiness']

interface ReadinessReply {
  data: { locations: StockLocation[]; types: ReadinessType[] }
  can_manage: boolean
}

type Draft = Record<string, { available: number[]; lead: string }>

const leadOk = (v: string) => /^\d{1,2}$/.test(v.trim()) && Number(v) <= 14

/**
 * D67 §8.3: Brewery settings → Ready to use. One row per ingredient type that
 * counts as need, a tick per active location ("available for use"), and a
 * lead time in days (0–14). Owners and Brewery managers edit; everyone in
 * Brewery and the brewhouse device see it. A new location starts unticked
 * for every type (L12). The "not ready to use" flag that reads it is Stop 5.
 */
export default function ReadyToUseSection() {
  const qc = useQueryClient()
  const { data: reply, error, refetch } = useQuery<ReadinessReply>({
    queryKey: READINESS_KEY,
    queryFn: async () => (await api.get<ReadinessReply>('/api/location_readiness')).data,
    staleTime: 0,
  })
  const [draft, setDraft] = useState<Draft | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  if (!reply)
    return error ? (
      <Alert severity="error" action={<Button color="inherit" size="small" onClick={() => refetch()}>Retry</Button>}>
        {parseApiError(error)}
      </Alert>
    ) : (
      <CircularProgress />
    )

  const { locations, types } = reply.data
  const start = () => {
    setSaveError(null)
    setDraft(Object.fromEntries(types.map((t) => [t.key, { available: [...t.available], lead: String(t.lead_days) }])))
  }
  const toggle = (key: string, id: number) =>
    setDraft((d) => d && { ...d, [key]: { ...d[key], available: d[key].available.includes(id) ? d[key].available.filter((x) => x !== id) : [...d[key].available, id] } })
  const valid = !draft || Object.values(draft).every((t) => leadOk(t.lead))

  const save = async () => {
    if (!draft) return
    const bad = types.find((t) => !leadOk(draft[t.key].lead))
    if (bad) return setSaveError(`The lead time for ${bad.label} must be 0 to 14 days`)
    setSaving(true)
    setSaveError(null)
    try {
      const { data } = await api.put<ReadinessReply>('/api/location_readiness', {
        types: types.map((t) => ({ key: t.key, lead_days: Number(draft[t.key].lead), available: draft[t.key].available })),
      })
      qc.setQueryData(READINESS_KEY, data)
      setDraft(null)
    } catch (err) {
      setSaveError(parseApiError(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Paper variant="outlined" sx={{ p: 2, mb: 2 }} data-testid="settings-group-ready-to-use">
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, flexWrap: 'wrap', mb: 1 }}>
        <Typography variant="h6" component="h2">
          Ready to use
        </Typography>
        {reply.can_manage && !draft && (
          <Button startIcon={<EditIcon />} onClick={start} data-testid="ready-to-use-edit">
            Edit
          </Button>
        )}
      </Box>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
        Which locations each type can be used from on the day, and how many days ahead to warn when a batch's stock is somewhere else. Stock in any location still counts as on hand.
      </Typography>
      {saveError && (
        <Alert severity="error" sx={{ mb: 1 }} data-testid="ready-to-use-error">
          {saveError}
        </Alert>
      )}
      {/* Wide at phone width: the table scrolls inside its box, never the page. */}
      <Box sx={{ overflowX: 'auto' }}>
        <Table size="small" data-testid="ready-to-use">
          <TableHead>
            <TableRow>
              <TableCell>Type</TableCell>
              {locations.map((l) => (
                <TableCell key={l.id} align="center" data-testid={`ready-to-use-location-${l.id}`}>
                  {l.name}
                </TableCell>
              ))}
              <TableCell align="right">Lead time</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {types.map((t) => {
              const row = draft?.[t.key]
              return (
                <TableRow key={t.key} data-testid={`ready-to-use-${t.key}`}>
                  <TableCell>{t.label}</TableCell>
                  {locations.map((l) => {
                    const on = (row ? row.available : t.available).includes(l.id)
                    return (
                      <TableCell key={l.id} align="center" sx={{ py: 0 }}>
                        {row ? (
                          <Checkbox
                            size="small"
                            checked={on}
                            onChange={() => toggle(t.key, l.id)}
                            slotProps={{ input: { 'aria-label': `${t.label} available in ${l.name}`, 'data-testid': `ready-to-use-${t.key}-${l.id}` } as Record<string, string> }}
                          />
                        ) : (
                          <span data-testid={`ready-to-use-${t.key}-${l.id}`} data-checked={on ? 'true' : 'false'} aria-label={on ? `${t.label} available in ${l.name}` : `${t.label} not available in ${l.name}`}>
                            {on ? '✓' : '–'}
                          </span>
                        )}
                      </TableCell>
                    )
                  })}
                  <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                    {row ? (
                      <TextField
                        size="small"
                        value={row.lead}
                        onChange={(e) => setDraft((d) => d && { ...d, [t.key]: { ...d[t.key], lead: e.target.value } })}
                        error={!leadOk(row.lead)}
                        sx={{ width: 72 }}
                        slotProps={{ htmlInput: { inputMode: 'numeric', 'aria-label': `${t.label} lead time in days`, 'data-testid': `ready-to-use-${t.key}-lead` } }}
                      />
                    ) : (
                      <span data-testid={`ready-to-use-${t.key}-lead`}>{t.lead_days === 1 ? '1 day' : `${t.lead_days} days`}</span>
                    )}
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </Box>
      {draft && (
        <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 1, mt: 1 }}>
          <Button onClick={() => setDraft(null)} disabled={saving} data-testid="ready-to-use-cancel">
            Cancel
          </Button>
          <Button variant="contained" onClick={save} disabled={saving || !valid} data-testid="ready-to-use-save">
            Save
          </Button>
        </Box>
      )}
    </Paper>
  )
}
