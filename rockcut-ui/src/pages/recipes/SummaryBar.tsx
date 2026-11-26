import { Box, MenuItem, Paper, TextField, Typography } from '@mui/material'
import { EQUATIONS, equationLabel, type Equation, type Version } from '../../lib/recipes'
import { fmtOne, fmtVolume } from '../../lib/recipeFormat'

// D68 §2.15–2.16 (Stop 3): two lines, Brand (its targets) and This recipe
// (calculated). A value outside the brand target is gold (IBU ± the IBU
// tolerance, ABV ± 0.3, SRM ± 1: `calc.targets.off`, on the Brewery default
// equation). The IBU pull-down only changes which equation shows.

const GOLD = '#b8860b'

export default function SummaryBar({ version, equation, onEquation }: { version: Version; equation: Equation; onEquation: (e: Equation) => void }) {
  const c = version.calc
  const b = version.recipe.brand
  const off = new Set(c.targets.off)
  const cols: { key: string; label: string; brand: string; recipe: string; gold?: boolean }[] = [
    { key: 'og', label: 'OG °P', brand: '—', recipe: fmtOne(c.gravity.og) },
    { key: 'eog', label: 'Effective OG °P', brand: '—', recipe: fmtOne(c.gravity.eog) },
    { key: 'fg', label: 'FG °P', brand: '—', recipe: fmtOne(c.gravity.fg) },
    { key: 'abv', label: 'ABV %', brand: b.target_abv ?? '—', recipe: fmtOne(c.abv), gold: off.has('abv') },
    { key: 'ibu', label: 'IBU', brand: b.target_ibu ?? '—', recipe: fmtOne(c.ibu[equation]), gold: off.has('ibu') },
    { key: 'srm', label: 'SRM', brand: b.target_srm ?? '—', recipe: fmtOne(c.srm), gold: off.has('srm') },
    { key: 'att', label: 'Attenuation %', brand: b.attenuation_typical_pct ?? '—', recipe: c.attenuation_pct == null ? '—' : String(c.attenuation_pct) },
    { key: 'yield', label: 'Yield bbl', brand: '—', recipe: fmtVolume(c.volumes.target_yield) },
  ]
  return (
    <Paper variant="outlined" sx={{ p: 1.5, mb: 2, display: 'flex', flexWrap: 'wrap', gap: 2, alignItems: 'flex-start' }} data-testid="recipe-summary">
      <Box sx={{ overflowX: 'auto', maxWidth: '100%' }}>
        <Box component="table" sx={{ borderCollapse: 'collapse', '& td, & th': { px: 1, py: 0.25, textAlign: 'right', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' } }}>
          <thead>
            <tr>
              <th />
              {cols.map((col) => (
                <Typography component="th" key={col.key} variant="caption" color="text.secondary">
                  {col.label}
                </Typography>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <Typography component="th" variant="body2" sx={{ textAlign: 'left !important' }}>
                Brand
              </Typography>
              {cols.map((col) => (
                <td key={col.key} data-testid={`summary-brand-${col.key}`}>
                  {col.brand}
                </td>
              ))}
            </tr>
            <tr>
              <Typography component="th" variant="body2" sx={{ textAlign: 'left !important' }}>
                This recipe
              </Typography>
              {cols.map((col) => (
                <Box
                  component="td"
                  key={col.key}
                  data-testid={`summary-recipe-${col.key}`}
                  data-off={col.gold ? 'true' : 'false'}
                  sx={{ fontWeight: 700, fontSize: 18, color: col.gold ? GOLD : undefined }}
                >
                  {col.recipe}
                </Box>
              ))}
            </tr>
          </tbody>
        </Box>
      </Box>
      <Box sx={{ minWidth: 220 }}>
        <TextField
          select
          size="small"
          label="IBU by"
          value={equation}
          onChange={(e) => onEquation(e.target.value as Equation)}
          slotProps={{ htmlInput: { 'data-testid': 'summary-equation' } }}
        >
          {EQUATIONS.map((e) => (
            <MenuItem key={e.value} value={e.value}>
              {e.label}
            </MenuItem>
          ))}
        </TextField>
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5, maxWidth: 320 }}>
          For viewing only. The bittering suggestion and the Brew Log use the Brewery default ({equationLabel(c.ibu.equation)}).
        </Typography>
      </Box>
    </Paper>
  )
}
