import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Alert, Box, Button, Paper, TextField, Typography } from '@mui/material'
import api from '../../lib/api'
import parseApiError from '../../lib/parseApiError'
import { BRAND_CATEGORIES_KEY, useBrandCategories, type BrandCategory } from '../../lib/brandCategories'

// D68 §4.5, §9 (Stop 3): Ale and Lager's knockout defaults on Brewery →
// Settings. Brewery managers and owners change them (32–100 °F); everyone
// else who sees the page, the brewhouse device included, sees them.

export default function AleLagerSection({ canManage }: { canManage: boolean }) {
  const categories = useBrandCategories()
  return (
    <Paper variant="outlined" sx={{ p: 2, mb: 2, breakInside: 'avoid' }} data-testid="settings-group-ale-lager">
      <Typography variant="h6" component="h2" sx={{ mb: 1 }}>
        Ale and Lager
      </Typography>
      {(categories.data ?? []).map((c) => (
        <Row key={c.id} category={c} canManage={canManage} />
      ))}
    </Paper>
  )
}

function Row({ category, canManage }: { category: BrandCategory; canManage: boolean }) {
  const qc = useQueryClient()
  const [text, setText] = useState(category.knockout_temp_f)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const label = `${category.name} knockout`

  const save = async () => {
    setSaving(true)
    setError(null)
    try {
      await api.patch(`/api/brand_categories/${category.id}`, { knockout_temp_f: text.trim() })
      await qc.invalidateQueries({ queryKey: BRAND_CATEGORIES_KEY })
    } catch (err) {
      setError(parseApiError(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Box sx={{ py: 0.5 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2 }}>
        <Typography color="text.secondary">{label}</Typography>
        {canManage ? (
          <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
            <TextField size="small" value={text} onChange={(e) => setText(e.target.value)} sx={{ width: 90 }} slotProps={{ htmlInput: { inputMode: 'decimal', 'aria-label': label, 'data-testid': `knockout-input-${category.name}` } }} />
            <Typography>°F</Typography>
            <Button size="small" variant="outlined" disabled={saving || text.trim() === category.knockout_temp_f} onClick={save} data-testid={`knockout-save-${category.name}`}>
              Save
            </Button>
          </Box>
        ) : (
          <Typography data-testid={`knockout-${category.name}`}>{category.knockout_temp_f} °F</Typography>
        )}
      </Box>
      {error && (
        <Alert severity="error" sx={{ mt: 1 }} data-testid={`knockout-error-${category.name}`}>
          {error}
        </Alert>
      )}
    </Box>
  )
}
