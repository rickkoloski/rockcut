import { Box, Typography } from '@mui/material'
import { IONS, type Version } from '../../lib/recipes'
import { fmtWeight } from '../../lib/recipeFormat'
import { RULES } from '../../lib/cellRules'
import { Shown, TextCell } from './cells'

// D68 §4.4, §5.5 (Stop 3): every water-salt ingredient is a row (oz in the
// mash, the lauter and the kettle); the ions beside them are `calc`'s ppm
// (source water plus the salts).


type Spot = 'mash_oz' | 'lauter_oz' | 'kettle_oz'

export default function WaterSection({
  version: v,
  salts,
  readOnly,
  onSalts,
}: {
  version: Version
  salts: { id: number; name: string }[]
  readOnly: boolean
  /** `cell`: the cell it came from and what was typed (Stop 7 gaps 4, 13). */
  onSalts: (rows: Record<string, unknown>[], cell?: { key: string; text: string }) => void
}) {
  const amounts = new Map(v.salts.map((s) => [s.ingredient.id, s]))
  // Active salts, then any the version has that aren't active any more
  // (kept, marked; Stop 4 carry-in f).
  const rows = [...salts.map((x) => ({ ...x, inactive: false })), ...v.salts.filter((s) => !salts.some((x) => x.id === s.ingredient.id)).map((s) => ({ id: s.ingredient.id, name: s.ingredient.name, inactive: true }))]

  const change = (ingredientId: number, spot: Spot, text: string) => {
    const next = rows
      .map((r) => {
        const s = amounts.get(r.id)
        const row: Record<string, string> = { ingredient_id: String(r.id), mash_oz: s?.mash_oz ?? '0', lauter_oz: s?.lauter_oz ?? '0', kettle_oz: s?.kettle_oz ?? '0' }
        if (r.id === ingredientId) row[spot] = text === '' ? '0' : text
        return row
      })
      .filter((row) => ['mash_oz', 'lauter_oz', 'kettle_oz'].some((k) => Number(row[k]) !== 0) || row.ingredient_id === String(ingredientId))
    onSalts(next, { key: `salt-${ingredientId}-${spot}`, text })
  }

  const shown = (value: string | undefined) => (value && Number(value) !== 0 ? fmtWeight(value) : '')

  return (
    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2, p: 1 }}>
      <Box sx={{ overflowX: 'auto', flex: '1 1 420px', maxWidth: '100%' }} data-testid="water-salts">
        <Box sx={{ minWidth: 'max-content' }}>
          <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(180px, 2fr) repeat(3, 96px)', borderBottom: '1px solid', borderColor: 'divider' }}>
            {['Salt', 'Mash oz', 'Lauter oz', 'Kettle oz'].map((h, i) => (
              <Typography key={h} variant="caption" color="text.secondary" sx={{ px: 0.75, textAlign: i ? 'right' : 'left' }}>
                {h}
              </Typography>
            ))}
          </Box>
          {rows.map((r) => (
            <Box
              key={r.id}
              sx={{ display: 'grid', gridTemplateColumns: 'minmax(180px, 2fr) repeat(3, 96px)', alignItems: 'center', gap: '1px', borderBottom: '1px solid', borderColor: 'divider', minHeight: 32 }}
              data-testid={`salt-row-${r.id}`}
              data-inactive={r.inactive ? 'true' : 'false'}
            >
              <Typography variant="body2" sx={{ px: 0.75 }} noWrap title={r.inactive ? `${r.name} (inactive)` : r.name}>
                {r.name}
                {r.inactive && (
                  <Typography component="span" variant="caption" color="text.secondary" sx={{ ml: 0.75 }} data-testid={`salt-${r.id}-inactive`}>
                    inactive
                  </Typography>
                )}
              </Typography>
              {(['mash_oz', 'lauter_oz', 'kettle_oz'] as Spot[]).map((spot) =>
                readOnly ? (
                  <Shown key={spot} text={shown(amounts.get(r.id)?.[spot])} align="decimal" testId={`salt-${r.id}-${spot}`} />
                ) : (
                  <TextCell
                    key={spot}
                    value={shown(amounts.get(r.id)?.[spot])}
                    onCommit={(text) => change(r.id, spot, text)}
                    testId={`salt-${r.id}-${spot}`}
                    label={`${r.name}, ${spot.replace('_oz', '')} oz`}
                    align="right"
                    inputMode="decimal"
                    rule={RULES.saltOz}
                  />
                ),
              )}
            </Box>
          ))}
        </Box>
      </Box>
      <Box data-testid="water-ions" sx={{ minWidth: 140 }}>
        <Typography variant="caption" color="text.secondary">
          Water (ppm)
        </Typography>
        {IONS.map(([k, label]) => (
          <Box key={k} sx={{ display: 'flex', justifyContent: 'space-between', gap: 2, borderBottom: '1px solid', borderColor: 'divider' }}>
            <Typography variant="body2">{label}</Typography>
            <Typography variant="body2" sx={{ fontVariantNumeric: 'tabular-nums' }} data-testid={`ion-${k}`}>
              {Math.round(v.calc.ions[k] ?? 0)}
            </Typography>
          </Box>
        ))}
      </Box>
    </Box>
  )
}
