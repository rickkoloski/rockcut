import { Box, Table, TableBody, TableCell, TableHead, TableRow, Typography, useMediaQuery, useTheme } from '@mui/material'
import type { FermOgLedger } from '../../../lib/fermentation'
import type { GravityUnit } from '../../../lib/gravity'
import { ogLedgerLines } from './fermTargets'

// D69 Stop 5 (spec §7, Dialogs panel 9): the OG ledger: each turn's
// knockout and each checked addition (gravity, volume, extract), the blend
// and the eOG, in the viewer's unit. The Targets OG cell's hover / tap
// note; the batch page's Summary → OG renders it too (Stop 6). At phone
// width it fits the screen: names wrap, When shows the time only, and the
// Extract column goes (lead decisions 5.1, item 1).

export default function OgLedgerTable({ ledger, unit, tank, testId = 'og-ledger' }: { ledger: FermOgLedger; unit: GravityUnit; tank?: string | null; testId?: string }) {
  const theme = useTheme()
  const compact = useMediaQuery(theme.breakpoints.down('sm'))
  const lines = ogLedgerLines(ledger, unit)
  const unitLabel = unit === 'sg' ? 'SG' : '°P'
  const when = (w: string) => (compact ? w.split(' ').pop() ?? '' : w)
  // The name column wraps at phone width (set on the table: its nowrap rule outranks a cell's own sx).
  const wrap = compact ? { whiteSpace: 'normal', overflowWrap: 'anywhere', minWidth: 72 } : {}
  const num = { textAlign: 'right' as const, fontVariantNumeric: 'tabular-nums' }
  return (
    <Box data-testid={testId} data-compact={compact ? 'true' : 'false'}>
      <Table size="small" sx={{ '& td, & th': { px: 0.75, py: 0.25, fontSize: 12, borderBottom: 0, whiteSpace: 'nowrap' }, '& td:first-of-type, & th:first-of-type': wrap }}>
        <TableHead>
          <TableRow>
            <TableCell component="th" sx={{ fontWeight: 700 }}>
              {tank ? `Into ${tank}` : 'Into the tank'}
            </TableCell>
            <TableCell component="th" sx={{ fontWeight: 700 }}>
              When
            </TableCell>
            <TableCell component="th" sx={{ fontWeight: 700, ...num }}>
              {compact ? unitLabel : `Gravity (${unitLabel})`}
            </TableCell>
            <TableCell component="th" sx={{ fontWeight: 700, ...num }}>
              Volume
            </TableCell>
            {!compact && (
              <TableCell component="th" sx={{ fontWeight: 700, ...num }}>
                Extract
              </TableCell>
            )}
          </TableRow>
        </TableHead>
        <TableBody>
          {lines.map((l) => (
            <TableRow key={l.key} data-testid={`${testId}-${l.key}`} sx={l.total ? { '& td': { fontWeight: 700, borderTop: 1, borderColor: 'divider' } } : undefined}>
              <TableCell>{l.label}</TableCell>
              <TableCell>{when(l.when)}</TableCell>
              <TableCell sx={num}>{l.gravity}</TableCell>
              <TableCell sx={num}>{l.volume}</TableCell>
              {!compact && <TableCell sx={num}>{l.extract}</TableCell>}
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 0.5, maxWidth: compact ? 'none' : 360, whiteSpace: 'normal' }}>
        As if nothing had fermented: each turn&apos;s measured knockout, blended by extract.
      </Typography>
    </Box>
  )
}
