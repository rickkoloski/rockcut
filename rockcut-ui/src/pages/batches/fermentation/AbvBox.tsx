import { useState, type ReactNode } from 'react'
import { Alert, Box, Button, Chip, Paper, Typography } from '@mui/material'
import type { FermScreen } from '../../../lib/fermentation'
import type { GravityUnit } from '../../../lib/gravity'
import type { Layout } from '../../../hooks/useLayout'
import FermLog from './FermLog'
import { AbvTarget } from './AbvDialogs'
import { abvHistory, actualUnder, listedFrom, packagedText, pct, savedText } from './fermAbv'

// D73 Stop 4 (spec §5.3, the mock's Abv screen): the ABV box, beside the FG
// box on the desktop and below it on the tablet and the phone: the actual
// (Recorded or Calculated) and the listed ABV, the API's flag or accepted
// sentence, and Record actual…, Change listed…, and History. `can` decides
// the two buttons, so they work after packaging too.

const SUB = { fontSize: 13, color: 'text.secondary', overflowWrap: 'anywhere' } as const

function Side({ label, value, color, testId, children }: { label: string; value: string | null; color?: string; testId: string; children: ReactNode }) {
  return (
    <Box sx={{ minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 0.5 }} data-testid={testId}>
      <Typography sx={SUB}>{label}</Typography>
      {value && (
        <Typography sx={{ fontSize: 26, fontWeight: 700, lineHeight: 1.1, fontVariantNumeric: 'tabular-nums', color }} data-testid={`${testId}-value`}>
          {value}
        </Typography>
      )}
      {children}
    </Box>
  )
}

export interface AbvBoxProps {
  screen: FermScreen
  unit: GravityUnit
  layout: Layout
  onRecord: () => void
  onList: () => void
}

export default function AbvBox({ screen, unit, layout, onRecord, onList }: AbvBoxProps) {
  const [open, setOpen] = useState(false)
  const abv = screen.abv
  if (!abv) return null
  const { actual, listed } = abv
  const parent = screen.batch.parts.length > 0
  const under = actualUnder(screen, unit)
  const from = listedFrom(abv)
  const packaged = packagedText(screen)
  const history = abvHistory(abv)
  const note = listed.source === 'brewer' ? listed.saved?.note : null
  return (
    <Paper variant="outlined" sx={{ p: 1.5, display: 'flex', flexDirection: 'column', gap: 1, minWidth: 0, flex: layout === 'desktop' ? '0 0 350px' : undefined }} data-testid="ferm-abv-box">
      <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1 }}>
        <Typography component="h3" sx={{ fontSize: 15, fontWeight: 700 }}>
          ABV
        </Typography>
        <AbvTarget abv={abv} testId="ferm-abv-target" />
      </Box>
      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 1.5 }}>
        <Side label="Actual" value={actual.value == null ? null : pct(actual.value)} testId="ferm-abv-actual">
          {actual.value == null && (
            <Typography sx={{ fontWeight: 600 }} data-testid="ferm-abv-actual-none">
              Not known yet
            </Typography>
          )}
          {actual.source && <Chip size="small" label={actual.source === 'recorded' ? 'Recorded' : 'Calculated'} sx={{ height: 22, fontWeight: 600 }} data-testid="ferm-abv-source" />}
          {under && (
            <Typography sx={SUB} data-testid="ferm-abv-under">
              {under}
            </Typography>
          )}
        </Side>
        <Side label="Listed" value={listed.value == null ? null : pct(listed.value)} color="primary.main" testId="ferm-abv-listed">
          {listed.value == null ? (
            <Typography sx={{ fontWeight: 600 }} data-testid="ferm-abv-listed-none">
              {parent ? 'Set it on each part' : (listed.text ?? '—')}
            </Typography>
          ) : (
            <Typography sx={SUB} data-testid="ferm-abv-from">
              {from}
            </Typography>
          )}
          {note && (
            <Typography sx={SUB} data-testid="ferm-abv-listed-note">
              &ldquo;{note}&rdquo;
            </Typography>
          )}
        </Side>
      </Box>
      {actual.recorded && (
        <Typography sx={SUB} data-testid="ferm-abv-recorded-note">
          {savedText(actual.recorded)}
        </Typography>
      )}
      {(listed.flag || listed.accepted_text) && (
        <Alert icon={false} severity={listed.flag ? 'warning' : 'success'} sx={{ py: 0.25, fontWeight: 500 }} data-testid={listed.flag ? 'ferm-abv-flag' : 'ferm-abv-accepted'}>
          {listed.flag ?? listed.accepted_text}
        </Alert>
      )}
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', '&:empty': { display: 'none' } }}>
        {abv.can?.record && (
          <Button variant="outlined" onClick={onRecord} sx={{ px: 1.25, whiteSpace: 'nowrap' }} data-testid="ferm-abv-record">
            Record actual…
          </Button>
        )}
        {abv.can?.list && (
          <Button variant="outlined" onClick={onList} sx={{ px: 1.25, whiteSpace: 'nowrap' }} data-testid="ferm-abv-list">
            Change listed…
          </Button>
        )}
        {history.length > 0 && (
          <Button onClick={() => setOpen((o) => !o)} aria-expanded={open} data-testid="ferm-abv-history-toggle">
            History
          </Button>
        )}
      </Box>
      {packaged && (
        <Typography variant="caption" color="text.secondary" data-testid="ferm-abv-packaged">
          {packaged}
        </Typography>
      )}
      {open && history.length > 0 && (
        <Box data-testid="ferm-abv-history">
          <FermLog entries={history} unit={unit} />
        </Box>
      )}
    </Paper>
  )
}
