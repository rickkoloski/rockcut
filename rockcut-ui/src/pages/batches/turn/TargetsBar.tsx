import type { ReactNode } from 'react'
import { Box, Paper, Typography } from '@mui/material'
import { platoText, sgText } from '../../../lib/gravity'
import { num, type TurnTargets } from '../../../lib/brewDay'

// --- The targets bar (§5.5, §5.6) ---------------------------------------------

function Figure({ label, children, testId }: { label: string; children: ReactNode; testId: string }) {
  return (
    <Box sx={{ minWidth: 0 }} data-testid={testId}>
      <Typography variant="caption" color="text.secondary" component="div">
        {label}
      </Typography>
      <Typography variant="body2" sx={{ fontWeight: 600 }}>
        {children}
      </Typography>
    </Box>
  )
}

const ibu = (v: number | null | undefined) => (v == null ? '—' : num(v, 1))

export function TargetsBar({ targets, recipeLess }: { targets: TurnTargets | null; recipeLess: boolean }) {
  if (!targets) {
    return (
      <Paper variant="outlined" sx={{ p: 1.5, mb: 2, color: 'text.secondary' }} data-testid="turn-targets">
        <Typography variant="body2">{recipeLess ? 'No recipe on this turn, so there are no targets. Readings are kept as entered.' : 'No targets yet.'}</Typography>
      </Paper>
    )
  }
  const t = targets
  return (
    <Paper variant="outlined" sx={{ p: 1.5, mb: 2, display: 'grid', gridTemplateColumns: { xs: '1fr 1fr', sm: 'repeat(4, 1fr)' }, gap: 1.5 }} data-testid="turn-targets">
      <Figure label="Target OG" testId="turn-targets-og">
        {platoText(t.og)} ({sgText(t.og_sg)})
      </Figure>
      <Figure label={t.og_measured ? 'OG measured' : 'Expected OG'} testId="turn-targets-expected-og">
        {platoText(t.expected_og)} ({sgText(t.expected_og_sg)})
      </Figure>
      <Figure label="IBU target · this turn · batch" testId="turn-targets-ibu">
        {ibu(t.ibu_target)} · {ibu(t.ibu_turn)} · {ibu(t.ibu_batch)}
      </Figure>
      <Figure label="SRM" testId="turn-targets-srm">
        {t.srm == null ? '—' : num(t.srm, 1)}
      </Figure>
      <Figure label={t.volume_measured ? 'Into fermenter (measured)' : 'Into fermenter'} testId="turn-targets-volume">
        {num(t.volume_expected, 2)} bbl
        {!t.volume_measured && Math.abs(t.volume_expected - t.volume_target) > 0.005 ? ` (target ${num(t.volume_target, 2)})` : ''}
      </Figure>
      <Figure label="IBU with every hop in" testId="turn-targets-ibu-projected">
        {ibu(t.ibu_projected)}
      </Figure>
      {t.fg != null && (
        <Figure label="Expected FG" testId="turn-targets-fg">
          {platoText(t.fg)}
        </Figure>
      )}
      {t.abv != null && (
        <Figure label="Expected ABV" testId="turn-targets-abv">
          {num(t.abv, 1)}%
        </Figure>
      )}
    </Paper>
  )
}
