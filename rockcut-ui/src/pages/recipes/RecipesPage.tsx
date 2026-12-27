import { useMemo, useState } from 'react'
import { Link as RouterLink, useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Box, Button, Chip, CircularProgress, FormControlLabel, Link, MenuItem, Paper, Switch, TextField, Typography } from '@mui/material'
import AddIcon from '@mui/icons-material/Add'
import api from '../../lib/api'
import parseApiError from '../../lib/parseApiError'
import useIsDevice from '../../hooks/useIsDevice'
import PageHeader from '../../components/PageHeader'
import type { Brand } from '../../lib/types'
import { recipeError, type Recipe, type RecipeListItem } from '../../lib/recipes'

// D68 §6.1 (Stop 3, lead decisions 2): Brewery → Recipes. Recipes grouped
// by brand (name, version in use, a draft badge with the count, last
// changed); retired ones hidden unless asked for. New recipe is an inline
// bar, not a dialog: the brand, blank or from a version, and the name (the
// brand's for its first recipe, "<recipe> <x.y>" from a version; §14 A5).

const day = (iso: string) => new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(iso))

export default function RecipesPage() {
  const isDevice = useIsDevice()
  const [retired, setRetired] = useState(false)
  const [adding, setAdding] = useState(false)
  const { data, error, isLoading } = useQuery({
    queryKey: ['recipes'],
    queryFn: async () => (await api.get<{ data: RecipeListItem[] }>('/api/recipes')).data.data,
    staleTime: 0,
  })

  const groups = useMemo(() => {
    const shown = (data ?? []).filter((r) => retired || r.status === 'in_use')
    const byBrand = new Map<number, { brand: RecipeListItem['brand']; recipes: RecipeListItem[] }>()
    for (const r of shown) {
      const g = byBrand.get(r.brand.id) ?? { brand: r.brand, recipes: [] }
      g.recipes.push(r)
      byBrand.set(r.brand.id, g)
    }
    return [...byBrand.values()]
  }, [data, retired])

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: 'Home', to: '/' }, { label: 'Brewery' }, { label: 'Recipes' }]}
        title="Recipes"
        toolbar={
          isDevice ? undefined : (
            <Button variant="contained" startIcon={<AddIcon />} onClick={() => setAdding(true)} data-testid="recipes-new">
              New recipe
            </Button>
          )
        }
      />
      {adding && <NewRecipeBar recipes={data ?? []} onClose={() => setAdding(false)} />}
      <FormControlLabel
        control={<Switch checked={retired} onChange={(e) => setRetired(e.target.checked)} slotProps={{ input: { 'data-testid': 'recipes-show-retired' } as object }} />}
        label="Show retired"
        sx={{ mb: 1 }}
      />
      {isLoading && <CircularProgress />}
      {error && <Alert severity="error">{parseApiError(error)}</Alert>}
      {data && groups.length === 0 && <Typography color="text.secondary">No recipes yet.</Typography>}
      {groups.map((g) => (
        <Paper key={g.brand.id} variant="outlined" sx={{ mb: 2 }} data-testid={`recipes-brand-${g.brand.id}`}>
          <Typography sx={{ px: 2, py: 1, fontWeight: 600, bgcolor: 'action.hover' }}>{g.brand.name}</Typography>
          {g.recipes.map((r) => (
            <Box
              key={r.id}
              sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1, px: 2, py: 1, borderTop: '1px solid', borderColor: 'divider' }}
              data-testid={`recipes-row-${r.id}`}
            >
              <Link component={RouterLink} to={`/recipes/${r.id}`} sx={{ fontWeight: 600, minWidth: 0 }} data-testid={`recipes-link-${r.id}`}>
                {r.name}
              </Link>
              <Typography variant="body2" color="text.secondary">
                {r.in_use ? `Version ${r.in_use.label}` : 'Not published yet'}
              </Typography>
              {r.drafts > 0 && <Chip size="small" color="warning" label={`${r.drafts} ${r.drafts === 1 ? 'draft' : 'drafts'}`} data-testid={`recipes-drafts-${r.id}`} />}
              {r.status === 'retired' && <Chip size="small" label="Retired" />}
              <Typography variant="body2" color="text.secondary" sx={{ ml: 'auto' }}>
                Changed {day(r.last_changed_at)}
              </Typography>
              {r.in_use && (
                // Stop 7 gap 1: the Brew Log in its own tab.
                <Button size="small" component="a" href={`/recipes/${r.id}/versions/${r.in_use.id}/brew-log?turn=1`} target="_blank" rel="noopener" aria-label={`Brew Log, ${r.name}`} data-testid={`recipes-brew-log-${r.id}`}>
                  Brew Log
                </Button>
              )}
            </Box>
          ))}
        </Paper>
      ))}
    </>
  )
}

function NewRecipeBar({ recipes, onClose }: { recipes: RecipeListItem[]; onClose: () => void }) {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const brands = useQuery({ queryKey: ['brands'], queryFn: async () => (await api.get<{ data: Brand[] }>('/api/brands')).data.data })
  const [brandId, setBrandId] = useState<number | ''>('')
  const [mode, setMode] = useState<'blank' | 'copy'>('blank')
  const [fromRecipe, setFromRecipe] = useState<number | ''>('')
  const [fromVersion, setFromVersion] = useState<number | ''>('')
  const [name, setName] = useState('')
  const [touched, setTouched] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const source = useQuery({
    queryKey: ['recipe', fromRecipe],
    queryFn: async () => (await api.get<{ data: Recipe }>(`/api/recipes/${fromRecipe}`)).data.data,
    enabled: mode === 'copy' && fromRecipe !== '',
  })
  const versions = [...(source.data?.published ?? []).map((p) => ({ id: p.id, label: p.label })), ...(source.data?.drafts ?? []).map((d) => ({ id: d.id, label: d.name }))]

  // §14 A5: the name it starts with; typed over, it stays.
  const suggested = (() => {
    if (mode === 'copy') {
      const v = versions.find((x) => x.id === fromVersion)
      return source.data && v ? `${source.data.name} ${v.label}` : ''
    }
    const brand = brands.data?.find((b) => b.id === brandId)
    return brand && !recipes.some((r) => r.brand.id === brand.id) ? brand.name : ''
  })()
  const shownName = touched ? name : suggested

  const create = async () => {
    setBusy(true)
    setError(null)
    try {
      const body: Record<string, unknown> = { brand_id: brandId }
      if (shownName.trim()) body.name = shownName.trim()
      if (mode === 'copy') body.from_version_id = fromVersion
      const res = await api.post<{ data: Recipe }>('/api/recipes', body)
      await qc.invalidateQueries({ queryKey: ['recipes'] })
      navigate(`/recipes/${res.data.data.id}`)
    } catch (err) {
      setError(recipeError(err, parseApiError))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Paper variant="outlined" sx={{ p: 2, mb: 2, display: 'flex', flexDirection: 'column', gap: 1.5 }} data-testid="recipes-new-bar">
      <Typography sx={{ fontWeight: 600 }}>New recipe</Typography>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5 }}>
        <TextField select size="small" label="Brand" value={brandId} onChange={(e) => setBrandId(Number(e.target.value))} sx={{ minWidth: 220 }} slotProps={{ htmlInput: { 'data-testid': 'new-recipe-brand' } }}>
          {(brands.data ?? []).map((b) => (
            <MenuItem key={b.id} value={b.id}>
              {b.name}
            </MenuItem>
          ))}
        </TextField>
        <TextField select size="small" label="Start from" value={mode} onChange={(e) => setMode(e.target.value as 'blank' | 'copy')} sx={{ minWidth: 180 }} slotProps={{ htmlInput: { 'data-testid': 'new-recipe-mode' } }}>
          <MenuItem value="blank">A blank recipe</MenuItem>
          <MenuItem value="copy">A copy of a version</MenuItem>
        </TextField>
        {mode === 'copy' && (
          <>
            <TextField select size="small" label="Recipe" value={fromRecipe} onChange={(e) => (setFromRecipe(Number(e.target.value)), setFromVersion(''))} sx={{ minWidth: 220 }} slotProps={{ htmlInput: { 'data-testid': 'new-recipe-from-recipe' } }}>
              {recipes.map((r) => (
                <MenuItem key={r.id} value={r.id}>
                  {r.name}
                </MenuItem>
              ))}
            </TextField>
            <TextField select size="small" label="Version" value={fromVersion} onChange={(e) => setFromVersion(Number(e.target.value))} sx={{ minWidth: 140 }} slotProps={{ htmlInput: { 'data-testid': 'new-recipe-from-version' } }}>
              {versions.map((v) => (
                <MenuItem key={v.id} value={v.id}>
                  {v.label}
                </MenuItem>
              ))}
            </TextField>
          </>
        )}
        <TextField
          size="small"
          label="Name"
          value={shownName}
          onChange={(e) => (setTouched(true), setName(e.target.value))}
          sx={{ minWidth: 240, flex: 1 }}
          slotProps={{ htmlInput: { 'data-testid': 'new-recipe-name' } }}
        />
      </Box>
      {error && (
        <Alert severity="error" data-testid="new-recipe-error">
          {error}
        </Alert>
      )}
      <Box sx={{ display: 'flex', gap: 1 }}>
        <Button variant="contained" disabled={busy || brandId === '' || (mode === 'copy' && fromVersion === '')} onClick={create} data-testid="new-recipe-make">
          Make recipe
        </Button>
        <Button onClick={onClose}>Cancel</Button>
      </Box>
    </Paper>
  )
}
