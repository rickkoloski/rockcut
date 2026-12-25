import { Box, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material'
import type { FermOgLedger } from '../../../lib/fermentation'
import type { GravityUnit } from '../../../lib/gravity'
import { ogLedgerLines } from './fermTargets'

// D69 Stop 5 (spec §7, Dialogs panel 9): the OG ledger: each turn's
// knockout and each checked addition (gravity, volume, extract), the blend
// and the eOG, in the viewer's unit. The Targets OG cell's hover / tap
// note; the batch page's Summary → OG renders it too (Stop 6).

export default function OgLedgerTable({ ledger, unit, tank, testId = 'og-ledger' }: { ledger: FermOgLedger; unit: GravityUnit; tank?: string | null; testId?: string }) {
  const lines = ogLedgerLines(ledger, unit)
  const unitLabel = unit === 'sg' ? 'SG' : '°P'
  const num = { textAlign: 'right' as const, fontVariantNumeric: 'tabular-nums' }
  return (
    <Box data-testid={testId}>
      <Table size="small" sx={{ '& td, & th': { px: 0.75, py: 0.25, fontSize: 12, borderBottom: 0, whiteSpace: 'nowrap' } }}>
        <TableHead>
          <TableRow>
            <TableCell component="th" sx={{ fontWeight: 700 }}>
              {tank ? `Into ${tank}` : 'Into the tank'}
            </TableCell>
            <TableCell component="th" sx={{ fontWeight: 700 }}>
              When
            </TableCell>
            <TableCell component="th" sx={{ fontWeight: 700, ...num }}>
              Gravity ({unitLabel})
            </TableCell>
            <TableCell component="th" sx={{ fontWeight: 700, ...num }}>
              Volume
            </TableCell>
            <TableCell component="th" sx={{ fontWeight: 700, ...num }}>
              Extract
            </TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {lines.map((l) => (
            <TableRow key={l.key} data-testid={`${testId}-${l.key}`} sx={l.total ? { '& td': { fontWeight: 700, borderTop: 1, borderColor: 'divider' } } : undefined}>
              <TableCell>{l.label}</TableCell>
              <TableCell>{l.when}</TableCell>
              <TableCell sx={num}>{l.gravity}</TableCell>
              <TableCell sx={num}>{l.volume}</TableCell>
              <TableCell sx={num}>{l.extract}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 0.5, maxWidth: 360, whiteSpace: 'normal' }}>
        As if nothing had fermented: each turn&apos;s measured knockout, blended by extract.
      </Typography>
    </Box>
  )
}
