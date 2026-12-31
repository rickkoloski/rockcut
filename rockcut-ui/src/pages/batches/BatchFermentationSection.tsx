import { useState } from 'react'
import { Link as RouterLink } from 'react-router-dom'
import { Box, Button, Link, Paper, Popover, Typography } from '@mui/material'
import { fermPath } from '../../lib/fermentation'
import type { GravityUnit } from '../../lib/gravity'
import type { BatchPage } from '../../lib/batchPage'
import OgLedgerTable from './fermentation/OgLedgerTable'
import { countsText, dueText, latestReadingText, ogCell, phaseText, sectionFgText, typedRows } from './batchFerm'

// D69 Stop 6 (spec §9, decisions 33, 36; L1, L16): the batch page's
// Fermentation section after Turns, as the mock's Batch page view: the
// phase ("Diacetyl rest · day 8 of 21"), the latest reading, the FG, what's
// due (red when due) and Open Fermentation, then one line of counts per
// stage. Before Brew day is checked off it says nothing is fermenting yet;
// once packaged it's a read-only summary. The Summary's OG cell opens the
// OG ledger (Stop 5's); Edit Batch's old typed values show read-only.

const WRAP = { overflowWrap: 'anywhere' } as const

function Cell({ label, children, testId, sx }: { label: string; children: React.ReactNode; testId: string; sx?: object }) {
  return (
    <Box sx={{ minWidth: 0 }} data-testid={testId}>
      <Typography variant="caption" color="text.secondary" component="div">
        {label}
      </Typography>
      <Typography variant="body2" component="div" sx={{ ...WRAP, ...sx }}>
        {children}
      </Typography>
    </Box>
  )
}

/** The Summary's OG: the ledger's, a tap opens the ledger; "—" with the reason under it. */
export function OgSummaryCell({ page, unit }: { page: BatchPage; unit: GravityUnit }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const s = page.summary
  const ledger = page.og_ledger
  const text = ogCell(s, unit)
  const canOpen = !!ledger && ledger.rows.length > 0
  const tank = s.tanks.at(-1)
  return (
    <>
      {canOpen ? (
        <Link component="button" type="button" variant="body2" underline="always" onClick={(e) => setAnchor(e.currentTarget)} sx={{ fontWeight: 600, textAlign: 'left' }} data-testid="batch-summary-og-open" aria-haspopup="dialog">
          {text}
        </Link>
      ) : (
        text
      )}
      {s.og == null && s.og_reason && (
        <Typography variant="caption" color="text.secondary" component="div" data-testid="batch-summary-og-reason">
          {s.og_reason}
        </Typography>
      )}
      {ledger && (
        <Popover open={!!anchor} anchorEl={anchor} onClose={() => setAnchor(null)} anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }} slotProps={{ paper: { sx: { p: 1.5, maxWidth: 'calc(100vw - 16px)' } } }}>
          <OgLedgerTable ledger={ledger} unit={unit} tank={tank ? (tank.abbreviation ?? tank.name) : null} testId="batch-og-ledger" />
        </Popover>
      )}
    </>
  )
}

/** "Typed before D69" (L16): Edit Batch's old values, read-only; nothing when none. */
export function TypedBefore({ page }: { page: BatchPage }) {
  const rows = typedRows(page.typed)
  if (rows.length === 0) return null
  return (
    <Box sx={{ mt: 1.5, pt: 1, borderTop: 1, borderColor: 'divider' }} data-testid="batch-typed-before">
      <Typography variant="caption" color="text.secondary" component="div" sx={{ fontWeight: 700 }}>
        Typed before D69 (read-only)
      </Typography>
      <Typography variant="body2" component="div" sx={WRAP}>
        {rows.map(([label, v], i) => (
          <span key={label} data-testid="batch-typed-value">
            {i > 0 ? ' · ' : ''}
            {label} {v}
          </span>
        ))}
      </Typography>
    </Box>
  )
}

export default function BatchFermentationSection({ page, unit, today }: { page: BatchPage; unit: GravityUnit; today: string }) {
  const f = page.fermentation
  if (!f) return null
  const open = f.state !== 'not_yet' && (
    <Button variant="contained" size="small" component={RouterLink} to={fermPath(page.batch.id)} data-testid="batch-page-fermentation">
      Open Fermentation
    </Button>
  )
  return (
    <Box sx={{ mb: 3 }} data-testid="batch-page-ferm" data-state={f.state}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 1, flexWrap: 'wrap' }}>
        <Typography variant="h5">Fermentation</Typography>
        {open}
      </Box>
      <Paper sx={{ p: 2, border: '1px solid', borderColor: 'divider' }}>
        {f.state === 'not_yet' ? (
          <Typography variant="body2" color="text.secondary" data-testid="batch-ferm-not-yet">
            Nothing is fermenting yet: the Fermentation screen opens once Brew day is checked off.
          </Typography>
        ) : (
          <>
            {f.state === 'packaged' && (
              <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }} data-testid="batch-ferm-packaged">
                Packaged: the fermentation record is read-only.
              </Typography>
            )}
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'repeat(2, minmax(0, 1fr))', md: 'repeat(4, minmax(0, 1fr))' }, gap: 1.5 }}>
              <Cell label="Phase" testId="batch-ferm-phase">
                {f.state === 'packaged' ? 'Packaged' : phaseText(f.phase, f.day, f.of_days)}
              </Cell>
              <Cell label="Latest reading" testId="batch-ferm-latest">
                {latestReadingText(f.latest_reading, unit, today)}
              </Cell>
              <Cell label="FG" testId="batch-ferm-fg">
                {sectionFgText(f, unit, page.summary.abv_source === 'recorded')}
              </Cell>
              {(() => {
                const d = dueText(f)
                return d ? (
                  <Cell label="Due" testId="batch-ferm-due" sx={d.due ? { color: 'error.main', fontWeight: 600 } : undefined}>
                    <span data-due={d.due ? 'yes' : 'no'}>{d.text}</span>
                  </Cell>
                ) : null
              })()}
            </Box>
            <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 1.25, ...WRAP }} data-testid="batch-ferm-counts">
              {countsText(f.counts)}
            </Typography>
          </>
        )}
      </Paper>
    </Box>
  )
}
