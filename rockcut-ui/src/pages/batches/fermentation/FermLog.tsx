import { Box, Typography } from '@mui/material'
import type { FermLogEntry } from '../../../lib/fermentation'
import type { GravityUnit } from '../../../lib/gravity'
import { shortDate } from './fermStages'

// D69 Stop 2 (spec §4.3): the Log stage's body: the batch's notes and
// events since brew day, newest first ("12/18 09:10 · Checked Citra T90
// 6 lb · Staff 2 on Brewhouse"). + Add note is Stop 6's. D69 Stop 3: a
// sentence with gravities shows in the viewer's unit (`text_sg` for SG).

export default function FermLog({ entries, unit = 'plato' }: { entries: FermLogEntry[]; unit?: GravityUnit }) {
  if (entries.length === 0)
    return (
      <Typography variant="body2" color="text.secondary" data-testid="ferm-log-empty">
        Nothing logged yet.
      </Typography>
    )
  return (
    <Box component="ol" sx={{ listStyle: 'none', m: 0, p: 0, display: 'flex', flexDirection: 'column', gap: 0.5 }} data-testid="ferm-log">
      {entries.map((e) => (
        <Box component="li" key={`${e.source}:${e.id}`} sx={{ display: 'grid', gridTemplateColumns: '92px minmax(0, 1fr)', columnGap: 1, fontSize: 14 }} data-testid="ferm-log-entry">
          <Typography component="span" variant="body2" color="text.secondary" sx={{ fontVariantNumeric: 'tabular-nums' }}>
            {[shortDate(e.date), e.time].filter(Boolean).join(' ')}
          </Typography>
          <Typography component="span" variant="body2" sx={{ overflowWrap: 'anywhere' }}>
            {unit === 'sg' && e.text_sg ? e.text_sg : e.text}
            {(e.by || e.device) && (
              <Typography component="span" variant="body2" color="text.secondary">
                {' · '}
                {[e.by?.name, e.device ? `on ${e.device}` : null].filter(Boolean).join(' ')}
              </Typography>
            )}
          </Typography>
        </Box>
      ))}
    </Box>
  )
}
