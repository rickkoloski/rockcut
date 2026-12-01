import { useState } from 'react'
import { Link as RouterLink } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Box, Button, Chip, FormControlLabel, Grid, Link, MenuItem, Paper, Switch, TextField, Typography } from '@mui/material'
import EditIcon from '@mui/icons-material/Edit'
import api from '../../lib/api'
import parseApiError from '../../lib/parseApiError'
import FormDialog from '../../components/FormDialog'
import useIsDevice from '../../hooks/useIsDevice'
import { prodPath, TEMPLATES_KEY, type TemplateSummary } from '../../lib/production'
import type { Brand } from '../../lib/types'
import type { RecipeListItem } from '../../lib/recipes'
import { useBrandCategories, type BrandCategory } from '../../lib/brandCategories'

// D68 §4.5 (Stop 3): a brand's brewing values: Ale or Lager (its knockout
// default), attenuation low / typical / high (may pass 100), the knockout,
// whirlpool and hop stand rest overrides, and the default process template,
// editable by Brewery members; and its recipes, each a link to the editor.

function useTemplates() {
  return useQuery({ queryKey: TEMPLATES_KEY, queryFn: async () => (await api.get<{ data: TemplateSummary[] }>(prodPath('templates'))).data.data })
}

export default function BrandBrewing({ brand }: { brand: Brand }) {
  const isDevice = useIsDevice()
  const [editing, setEditing] = useState(false)
  // Stop 7 gap 16: retired recipes leave the list until asked for.
  const [showRetired, setShowRetired] = useState(false)
  const categories = useBrandCategories()
  const templates = useTemplates()
  const recipes = useQuery({
    queryKey: ['recipes', { brand_id: brand.id }],
    queryFn: async () => (await api.get<{ data: RecipeListItem[] }>('/api/recipes', { params: { brand_id: brand.id } })).data.data,
  })
  const category = categories.data?.find((c) => c.id === brand.category_id)
  const template = templates.data?.find((t) => t.id === brand.process_template_id)
  const att = [brand.attenuation_low_pct, brand.attenuation_typical_pct, brand.attenuation_high_pct]

  const fields: [string, string, string | null | undefined][] = [
    ['category', 'Ale or Lager', category?.name],
    ['attenuation', 'Attenuation % (low / typical / high)', att.some((a) => a != null) ? att.map((a) => a ?? '—').join(' / ') : null],
    ['knockout', 'Knockout temp (°F)', brand.knockout_temp_f ?? (category ? `${category.knockout_temp_f} (${category.name})` : null)],
    ['whirlpool', 'Whirlpool rest (min)', brand.whirlpool_min != null ? String(brand.whirlpool_min) : 'Settings'],
    ['hop_stand', 'Hop stand rest (min)', brand.hop_stand_min != null ? String(brand.hop_stand_min) : 'Settings'],
    ['template', 'Default process template', template?.name],
  ]

  return (
    <>
      <Paper variant="outlined" sx={{ p: 2, mb: 3 }} data-testid="brand-brewing">
        <Box sx={{ display: 'flex', alignItems: 'center', mb: 1 }}>
          <Typography variant="h6">Brewing</Typography>
          {!isDevice && (
            <Button size="small" startIcon={<EditIcon />} sx={{ ml: 'auto' }} onClick={() => setEditing(true)} data-testid="brand-brewing-edit">
              Edit
            </Button>
          )}
        </Box>
        <Grid container spacing={2}>
          {fields.map(([key, label, value]) => (
            <Grid size={{ xs: 12, sm: 6 }} key={key}>
              <Typography variant="caption" color="text.secondary">
                {label}
              </Typography>
              <Typography data-testid={`brand-brewing-${key}`}>{value ?? '—'}</Typography>
            </Grid>
          ))}
        </Grid>
      </Paper>

      <Paper variant="outlined" sx={{ p: 2, mb: 3 }} data-testid="brand-recipes">
        <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', mb: 1 }}>
          <Typography variant="h6">Recipes</Typography>
          {(recipes.data ?? []).some((r) => r.status === 'retired') && (
            <FormControlLabel
              sx={{ ml: 'auto' }}
              control={<Switch size="small" checked={showRetired} onChange={(e) => setShowRetired(e.target.checked)} slotProps={{ input: { 'data-testid': 'brand-recipes-show-retired' } as object }} />}
              label="Show retired"
            />
          )}
        </Box>
        {(recipes.data ?? []).length === 0 && <Typography color="text.secondary">No recipes yet. Make one under Recipes.</Typography>}
        {(recipes.data ?? []).filter((r) => showRetired || r.status !== 'retired').map((r) => (
          <Box key={r.id} sx={{ display: 'flex', gap: 1, alignItems: 'center', py: 0.5 }}>
            <Link component={RouterLink} to={`/recipes/${r.id}`} data-testid={`brand-recipe-${r.id}`}>
              {r.name}
            </Link>
            <Typography variant="body2" color="text.secondary">
              {r.in_use ? `Version ${r.in_use.label}` : 'Not published yet'}
            </Typography>
            {r.drafts > 0 && <Chip size="small" color="warning" label={`${r.drafts} ${r.drafts === 1 ? 'draft' : 'drafts'}`} />}
            {r.status === 'retired' && <Chip size="small" label="Retired" />}
          </Box>
        ))}
      </Paper>

      {editing && <BrewingDialog brand={brand} categories={categories.data ?? []} templates={(templates.data ?? []).filter((t) => !t.retired_at || t.id === brand.process_template_id)} onClose={() => setEditing(false)} />}
    </>
  )
}

function BrewingDialog({ brand, categories, templates, onClose }: { brand: Brand; categories: BrandCategory[]; templates: TemplateSummary[]; onClose: () => void }) {
  const qc = useQueryClient()
  const text = (v: string | number | null | undefined) => (v == null ? '' : String(v))
  const [values, setValues] = useState({
    category_id: text(brand.category_id),
    attenuation_low_pct: text(brand.attenuation_low_pct),
    attenuation_typical_pct: text(brand.attenuation_typical_pct),
    attenuation_high_pct: text(brand.attenuation_high_pct),
    knockout_temp_f: text(brand.knockout_temp_f),
    whirlpool_min: text(brand.whirlpool_min),
    hop_stand_min: text(brand.hop_stand_min),
    process_template_id: text(brand.process_template_id),
  })
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const set = (k: keyof typeof values) => (e: { target: { value: string } }) => setValues((v) => ({ ...v, [k]: e.target.value }))

  const submit = async () => {
    setLoading(true)
    setError(null)
    try {
      const body = Object.fromEntries(Object.entries(values).map(([k, v]) => [k, v.trim() === '' ? null : v.trim()]))
      await api.patch(`/api/brands/${brand.id}`, body)
      await qc.invalidateQueries({ queryKey: ['brand', brand.id] })
      await qc.invalidateQueries({ queryKey: ['brands'] })
      onClose()
    } catch (err) {
      setError(parseApiError(err))
    } finally {
      setLoading(false)
    }
  }

  const field = (k: keyof typeof values, label: string) => (
    <TextField label={label} value={values[k]} onChange={set(k)} fullWidth margin="dense" slotProps={{ htmlInput: { inputMode: 'decimal', 'data-testid': `brand-brewing-input-${k}` } }} />
  )

  return (
    <FormDialog open onClose={onClose} title="Brewing values" onSubmit={submit} loading={loading} error={error} testId="brand-brewing-dialog">
      <TextField select label="Ale or Lager" value={values.category_id} onChange={set('category_id')} fullWidth margin="dense" slotProps={{ htmlInput: { 'data-testid': 'brand-brewing-input-category_id' } }}>
        {categories.map((c) => (
          <MenuItem key={c.id} value={String(c.id)}>
            {c.name} (knockout {c.knockout_temp_f} °F)
          </MenuItem>
        ))}
      </TextField>
      {field('attenuation_low_pct', 'Attenuation low (%)')}
      {field('attenuation_typical_pct', 'Attenuation typical (%)')}
      {field('attenuation_high_pct', 'Attenuation high (%)')}
      {field('knockout_temp_f', 'Knockout temp override (°F)')}
      {field('whirlpool_min', 'Whirlpool rest override (min)')}
      {field('hop_stand_min', 'Hop stand rest override (min)')}
      <TextField select label="Default process template" value={values.process_template_id} onChange={set('process_template_id')} fullWidth margin="dense" slotProps={{ htmlInput: { 'data-testid': 'brand-brewing-input-process_template_id' } }}>
        <MenuItem value="">None</MenuItem>
        {templates.map((t) => (
          <MenuItem key={t.id} value={String(t.id)}>
            {t.name}
          </MenuItem>
        ))}
      </TextField>
    </FormDialog>
  )
}
