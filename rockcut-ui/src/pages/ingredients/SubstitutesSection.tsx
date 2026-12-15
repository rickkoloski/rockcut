import { useState } from 'react'
import { Alert, Box, Button, IconButton, MenuItem, Paper, TextField, Tooltip, Typography } from '@mui/material'
import { ArrowDownward, ArrowUpward, DeleteOutline } from '@mui/icons-material'
import { useQueryClient } from '@tanstack/react-query'
import api from '../../lib/api'
import parseApiError from '../../lib/parseApiError'
import { useApiList } from '../../hooks/useApiQuery'
import type { IngredientProduct, ProductSubstitute } from '../../lib/types'

/**
 * D67 §6.3 (decision 8): a grain product's **Substitutes**, an ordered list
 * of other grain products a batch can use instead (the shortage flag's Use
 * a substitute). One-way. Owners and Brewery managers add, remove and
 * reorder (each change saves the whole list); anyone in Brewery and the
 * brewhouse device see it.
 */
export default function SubstitutesSection({ product }: { product: IngredientProduct }) {
  const qc = useQueryClient()
  const list: ProductSubstitute[] = product.substitutes ?? []
  const canEdit = !!product.can_edit_substitutes
  const [adding, setAdding] = useState<number | ''>('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const { data: products = [] } = useApiList<IngredientProduct>(['ingredient_products'], '/api/ingredient_products', undefined, { enabled: canEdit })
  const listed = new Set(list.map((s) => s.id))
  const choices = products
    .filter((p) => p.category_key === 'grains' && p.active && p.id !== product.id && !listed.has(p.id))
    .sort((a, b) => (a.display_name ?? '').localeCompare(b.display_name ?? ''))

  const save = async (ids: number[]) => {
    setBusy(true)
    setError(null)
    try {
      await api.put(`/api/ingredient_products/${product.id}/substitutes`, { ids })
      await qc.invalidateQueries({ queryKey: ['ingredient_product', product.id] })
      setAdding('')
    } catch (err) {
      setError(parseApiError(err))
    } finally {
      setBusy(false)
    }
  }

  const ids = list.map((s) => s.id)
  const swap = (i: number, j: number) => {
    const next = [...ids]
    ;[next[i], next[j]] = [next[j], next[i]]
    return next
  }

  return (
    <Box sx={{ mb: 3 }} data-testid="product-substitutes">
      <Typography variant="h6" sx={{ mb: 1 }}>
        Substitutes
      </Typography>
      <Paper variant="outlined" sx={{ p: 2, display: 'flex', flexDirection: 'column', gap: 1 }}>
        {error && (
          <Alert severity="error" onClose={() => setError(null)} data-testid="substitutes-error">
            {error}
          </Alert>
        )}
        {list.length === 0 ? (
          <Typography variant="body2" color="text.secondary" data-testid="substitutes-empty">
            None listed. A batch short of this grain can use one of these instead.
          </Typography>
        ) : (
          list.map((s, i) => (
            <Box key={s.id} sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0 }} data-testid={`substitute-row-${s.id}`}>
              <Typography variant="body2" sx={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
                {i + 1}. {s.name}
                <Typography component="span" variant="caption" color="text.secondary">
                  {` · ${Number(s.on_hand)} ${s.unit} on hand${s.active ? '' : ' · inactive'}`}
                </Typography>
              </Typography>
              {canEdit && (
                <>
                  <Tooltip title="Up">
                    <span>
                      <IconButton size="small" aria-label={`Move ${s.name} up`} disabled={busy || i === 0} onClick={() => save(swap(i, i - 1))} data-testid={`substitute-up-${s.id}`}>
                        <ArrowUpward fontSize="small" />
                      </IconButton>
                    </span>
                  </Tooltip>
                  <Tooltip title="Down">
                    <span>
                      <IconButton
                        size="small"
                        aria-label={`Move ${s.name} down`}
                        disabled={busy || i === list.length - 1}
                        onClick={() => save(swap(i, i + 1))}
                        data-testid={`substitute-down-${s.id}`}
                      >
                        <ArrowDownward fontSize="small" />
                      </IconButton>
                    </span>
                  </Tooltip>
                  <Tooltip title="Remove">
                    <IconButton size="small" aria-label={`Remove ${s.name}`} disabled={busy} onClick={() => save(ids.filter((id) => id !== s.id))} data-testid={`substitute-remove-${s.id}`}>
                      <DeleteOutline fontSize="small" />
                    </IconButton>
                  </Tooltip>
                </>
              )}
            </Box>
          ))
        )}
        {canEdit && (
          <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap' }}>
            <TextField
              select
              size="small"
              label="Add a substitute"
              value={adding}
              onChange={(e) => setAdding(Number(e.target.value))}
              sx={{ flex: 1, minWidth: 200, maxWidth: '100%' }}
              slotProps={{ select: { SelectDisplayProps: { 'data-testid': 'substitute-add-pick' } as object } }}
            >
              {choices.map((p) => (
                <MenuItem key={p.id} value={p.id} data-testid={`substitute-add-option-${p.id}`} sx={{ whiteSpace: 'normal' }}>
                  {p.display_name}
                </MenuItem>
              ))}
            </TextField>
            <Button variant="outlined" disabled={busy || adding === ''} onClick={() => adding !== '' && save([...ids, adding])} data-testid="substitute-add">
              Add
            </Button>
          </Box>
        )}
      </Paper>
    </Box>
  )
}
