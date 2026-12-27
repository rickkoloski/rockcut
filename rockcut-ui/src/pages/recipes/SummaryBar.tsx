import { Box, MenuItem, Paper, TextField, Typography } from '@mui/material'
import { EQUATIONS, equationLabel, type Equation, type Version } from '../../lib/recipes'
import { fmtOne, fmtVolume } from '../../lib/recipeFormat'

// D68 §2.15–2.16 (Stop 3): two lines, Brand (its targets) and This recipe
// (calculated). A value outside the brand target is gold (IBU ± the IBU
// tolerance, ABV ± 0.3, SRM ± 1, Effective OG ± 1 °P: `calc.targets.off`, on the Brewery default
// equation). The IBU pull-down only changes which equation shows.

const GOLD = '#b8860b'

export default function SummaryBar({ version, equation, onEquation }: { version: Version; equation: Equation; onEquation: (e: Equation) => void }) {
  const c = version.calc
  const b = version.recipe.brand
  const off = new Set(c.targets.off)
  // Stop 7 gap 8: effective OG only when the fermenter gets sugar or fruit.
  const fermenterSugar = version.lines.some((l) => l.section === 'sugar' && l.use === 'fermenter')
  const cols: { key: string; label: string; brand: string; recipe: string; gold?: boolean }[] = [
    // D72 Stop 6e §3: the brand's Effective OG target (± 1.0 °P) on the Effective OG row when it shows, else on OG (equal then).
    { key: 'og', label: 'OG °P', brand: fermenterSugar ? '—' : (b.target_eog ?? '—'), recipe: fmtOne(c.gravity.og), gold: !fermenterSugar && off.has('eog') },
    ...(fermenterSugar ? [{ key: 'eog', label: 'Effective OG °P', brand: b.target_eog ?? '—', recipe: fmtOne(c.gravity.eog), gold: off.has('eog') }] : []),
    { key: 'fg', label: 'FG °P', brand: '—', recipe: fmtOne(c.gravity.fg) },
    { key: 'abv', label: 'ABV %', brand: b.target_abv ?? '—', recipe: fmtOne(c.abv), gold: off.has('abv') },
    { key: 'ibu', label: 'IBU', brand: b.target_ibu ?? '—', recipe: fmtOne(c.ibu[equation]), gold: off.has('ibu') },
    { key: 'srm', label: 'SRM', brand: b.target_srm ?? '—', recipe: fmtOne(c.srm), gold: off.has('srm') },
    { key: 'att', label: 'Attenuation %', brand: b.attenuation_typical_pct ?? '—', recipe: c.attenuation_pct == null ? '—' : String(c.attenuation_pct) },
    { key: 'yield', label: 'Yield bbl', brand: '—', recipe: fmtVolume(c.volumes.target_yield) },
  ]
  return (
    <Paper variant="outlined" sx={{ p: 1.5, mb: 2, display: 'flex', flexWrap: 'wrap', gap: 2, alignItems: 'flex-start' }} data-testid="recipe-summary">
      {/* Stop 4 carry-in d: tiles that wrap onto further rows at phone
          width (nothing hides or scrolls sideways); the row labels lead
          at wider widths, and each tile says "Brand" at phone width. */}
      <Box sx={{ display: 'flex', flexWrap: 'wrap', columnGap: 2, rowGap: 1, flex: '1 1 auto', minWidth: 0 }} data-testid="recipe-summary-tiles">
        <Box sx={{ display: { xs: 'none', sm: 'flex' }, flexDirection: 'column', justifyContent: 'flex-end', gap: 0.25 }}>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            Brand
          </Typography>
          <Typography variant="body2" sx={{ fontWeight: 600, lineHeight: '27px' }}>
            This recipe
          </Typography>
        </Box>
        {cols.map((col) => (
          <Box key={col.key} sx={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 0.25, minWidth: 72, fontVariantNumeric: 'tabular-nums' }} data-testid={`summary-tile-${col.key}`}>
            <Typography variant="caption" color="text.secondary" noWrap>
              {col.label}
            </Typography>
            <Typography variant="body2" color="text.secondary" noWrap>
              <Box component="span" sx={{ display: { xs: 'inline', sm: 'none' } }}>
                Brand{' '}
              </Box>
              <span data-testid={`summary-brand-${col.key}`}>{col.brand}</span>
            </Typography>
            <Box data-testid={`summary-recipe-${col.key}`} data-off={col.gold ? 'true' : 'false'} sx={{ fontWeight: 700, fontSize: 18, lineHeight: '27px', whiteSpace: 'nowrap', color: col.gold ? GOLD : undefined }}>
              {col.recipe}
            </Box>
          </Box>
        ))}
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
