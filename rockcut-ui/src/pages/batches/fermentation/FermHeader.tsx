import type { ReactNode } from 'react'
import { Link as RouterLink } from 'react-router-dom'
import { Box, Button, ButtonBase, Chip, IconButton, Link, Paper, Typography } from '@mui/material'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import type { Layout } from '../../../hooks/useLayout'
import type { FermScreen } from '../../../lib/fermentation'
import type { GravityUnit } from '../../../lib/gravity'
import { TimerBox } from '../turn/TurnHeader'
import { TargetsFrame, TargetsGrid } from '../turn/TargetsTable'
import { dateText, nextBox, todayBox } from './fermStages'
import { FERM_TARGET_COLS, fermTargetRows, fermTargetsLine } from './fermTargets'
import OgLedgerTable from './OgLedgerTable'

// D69 Stop 2 (spec §4.1–4.2): the Fermentation screen's fixed header, in
// the turn screen's three layouts (D72): desktop one row; the tablet's two
// rows (title, then the two boxes and the chip); the phone stacked (title,
// the boxes side by side, Targets as a button and the table sideways). The
// boxes are D72's black boxes (`TimerBox`): today (Day N, the phase, the set
// temperature, what's due) and NEXT. Stop 3 adds "+ Add reading".

const CLIP = { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 } as const

const STATUS_TEXT: Record<string, string> = { fermenting: 'Fermenting', conditioning: 'Conditioning', completed: 'Packaged', dumped: 'Dumped', planned: 'Planned', brewing: 'Brewing' }

export interface FermHeaderProps {
  screen: FermScreen
  layout: Layout
  unit: GravityUnit
  targetsOpen: boolean
  onTargets: () => void
  onBack: () => void
  /** The brewhouse device's "Acting as … · Done" (D40), under the header. */
  acting?: ReactNode
  /** D69 Stop 3: + Add reading ("+ Reading" on the phone); null once packaged. */
  onAddReading?: (() => void) | null
}

export default function FermHeader({ screen, layout, unit, targetsOpen, onTargets, onBack, acting, onAddReading }: FermHeaderProps) {
  const phone = layout === 'phone'
  const tablet = layout === 'tablet'
  const { batch } = screen

  const back = (
    <IconButton aria-label="Back" onClick={onBack} data-testid="ferm-back" sx={{ width: tablet ? 48 : phone ? 44 : 40, height: tablet ? 48 : phone ? 44 : 40, flexShrink: 0 }}>
      <ArrowBackIcon fontSize="small" />
    </IconButton>
  )
  const brandPart = batch.number && batch.label.endsWith(batch.number) ? batch.label.slice(0, -batch.number.length).trimEnd() : batch.label
  const title = (
    <Typography variant="h5" sx={{ fontSize: phone ? 17 : tablet ? 20 : 22, fontWeight: 700, display: 'flex', alignItems: 'baseline', minWidth: 0, whiteSpace: 'nowrap' }} data-testid="ferm-title">
      <Link component={RouterLink} to={`/batches/${batch.id}`} underline="hover" data-testid="ferm-batch-link" sx={{ display: 'inline-flex', alignItems: 'baseline', minWidth: 0, overflow: 'hidden', ...(tablet ? { lineHeight: '48px', minHeight: 48 } : {}) }}>
        {batch.number && (
          <Box component="span" sx={{ flexShrink: 0, whiteSpace: 'pre' }}>
            {`${batch.number} `}
          </Box>
        )}
        <Box component="span" sx={CLIP}>
          {brandPart}
        </Box>
      </Link>
      {/* The phone has no room for it in the title: the subtitle starts with it. */}
      {!phone && (
        <Box component="span" sx={{ flexShrink: 0, whiteSpace: 'pre' }}>
          {' · Fermentation'}
        </Box>
      )}
    </Typography>
  )
  const brewed = batch.brewed_on ? `brewed ${dateText(batch.brewed_on)}` : null
  const day = screen.day != null ? `Day ${screen.day} (${dateText(screen.today)})` : null
  const subtitle = (
    <Typography component="div" sx={{ ...CLIP, color: 'text.secondary', fontSize: phone ? 12 : 13 }} data-testid="ferm-subtitle">
      {[phone ? 'Fermentation' : null, phone ? day : null, batch.recipe ?? 'No recipe', batch.tank?.abbreviation ?? batch.tank?.name ?? null, brewed, phone ? null : day].filter(Boolean).join(' · ')}
    </Typography>
  )
  const part = batch.part ? (
    <Typography component="div" sx={{ ...CLIP, fontSize: phone ? 12 : 13 }} data-testid="ferm-part">
      Part of{' '}
      <Link component={RouterLink} to={`/brewery/batches/${batch.part.parent_id}/fermentation`} data-testid="ferm-parent-link">
        {batch.part.parent_label}
      </Link>
      {batch.part.share ? ` · its ${Math.round(Number(batch.part.share) * 100)}% share` : ''}
    </Typography>
  ) : batch.parts.length > 0 ? (
    <Typography component="div" sx={{ fontSize: phone ? 12 : 13 }} data-testid="ferm-parts">
      Split into{' '}
      {batch.parts.map((p, i) => (
        <span key={p.id}>
          {i > 0 ? ', ' : ''}
          <Link component={RouterLink} to={`/brewery/batches/${p.id}/fermentation`} data-testid={`ferm-part-link-${p.id}`}>
            {p.label}
          </Link>
        </span>
      ))}
      : each part checks its own additions.
    </Typography>
  ) : null

  const chip = (
    <Chip
      size="small"
      label={STATUS_TEXT[batch.status] ?? batch.status}
      color={screen.read_only ? 'default' : 'warning'}
      sx={{ fontWeight: 600, flexShrink: 0 }}
      data-testid="ferm-status"
    />
  )

  const addReading = onAddReading ? (
    <Button variant="outlined" onClick={onAddReading} sx={{ flexShrink: 0, minHeight: tablet ? 48 : phone ? 44 : undefined, whiteSpace: 'nowrap' }} data-testid="ferm-add-reading">
      {phone ? '+ Reading' : '+ Add reading'}
    </Button>
  ) : null

  const today = todayBox(screen, phone)
  const next = nextBox(screen, phone)
  const boxes = screen.read_only ? null : (
    <Box sx={phone ? { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 0.75 } : tablet ? { display: 'flex', gap: 1.25, flex: 1, minWidth: 0 } : { display: 'flex', gap: 1.25 }} data-testid="ferm-boxes">
      <TimerBox text={{ ...today, over: false }} phone={phone} wide={tablet} sub wrap testId="ferm-box-today" />
      <TimerBox text={{ ...next, over: false }} phone={phone} wide={tablet} sub wrap testId="ferm-box-next" />
    </Box>
  )

  // D69 Stop 5 (§7): the OG ledger as the This batch OG cell's hover / tap note.
  const rows = fermTargetRows(screen, unit)
  const ledger = screen.og_ledger
  const batchRow = rows.find((r) => r.key === 'batch')
  if (ledger && ledger.rows.length > 0 && batchRow) {
    batchRow.cells.og = { ...batchRow.cells.og, tip: <OgLedgerTable ledger={ledger} unit={unit} tank={batch.tank?.name ?? null} /> }
  }
  const grid = <TargetsGrid cols={FERM_TARGET_COLS} rows={rows} form={phone ? 'sideways' : 'wide'} testId="ferm-targets" />
  const line = fermTargetsLine(screen, unit)

  if (phone) {
    return (
      <Paper square elevation={2} data-sticky-header sx={{ position: 'sticky', top: 0, zIndex: 3, mb: 1.5, px: 1, pt: 0.5, pb: 1, display: 'flex', flexDirection: 'column', gap: 0.75 }} data-testid="ferm-header" data-layout="phone">
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.25, minWidth: 0 }}>
          {back}
          <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
            {title}
            {subtitle}
          </Box>
          {chip}
        </Box>
        {part}
        {boxes}
        {addReading}
        <ButtonBase
          onClick={onTargets}
          aria-expanded={targetsOpen}
          data-testid="ferm-targets-toggle"
          sx={{ minHeight: 44, border: '1px solid', borderColor: 'divider', borderRadius: 2, bgcolor: 'action.hover', justifyContent: 'flex-start', gap: 0.75, px: 1, py: 0.5, textAlign: 'left' }}
        >
          <ChevronRightIcon aria-hidden fontSize="small" sx={{ color: 'text.secondary', transform: targetsOpen ? 'rotate(90deg)' : 'none' }} />
          <Box sx={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
            <Typography component="span" sx={{ fontSize: 12, fontWeight: 700 }}>
              Targets
            </Typography>
            <Typography component="span" sx={{ fontSize: 12, color: 'text.secondary', lineHeight: 1.3 }} data-testid="ferm-targets-line">
              {line}
            </Typography>
          </Box>
        </ButtonBase>
        <TargetsFrame open={targetsOpen} onToggle={onTargets} bare line={line} testId="ferm-targets">
          {grid}
        </TargetsFrame>
        {acting}
      </Paper>
    )
  }

  const targets = (
    <TargetsFrame open={targetsOpen} onToggle={onTargets} touch={tablet} line={line} testId="ferm-targets">
      {grid}
    </TargetsFrame>
  )

  if (tablet) {
    return (
      <Paper square elevation={2} data-sticky-header sx={{ position: 'sticky', top: 0, zIndex: 3, mb: 2 }} data-testid="ferm-header" data-layout="tablet">
        <Box sx={{ px: 2, pt: 1, pb: 0.5, display: 'flex', alignItems: 'center', gap: 1.5, minWidth: 0 }} data-testid="ferm-header-row-1">
          {back}
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.25, minWidth: 0, flex: 1 }}>
            {title}
            {subtitle}
            {part}
          </Box>
        </Box>
        <Box sx={{ px: 2, pt: 0.5, pb: 1.25, display: 'flex', alignItems: 'center', gap: 1.25, minWidth: 0 }} data-testid="ferm-header-row-2">
          {boxes ?? <Box sx={{ flex: 1 }} />}
          {addReading}
          {chip}
        </Box>
        <Box sx={{ borderTop: '1px solid', borderColor: 'divider', px: 2, py: 0.5 }}>{targets}</Box>
        {acting && <Box sx={{ px: 2, pb: 1 }}>{acting}</Box>}
      </Paper>
    )
  }

  return (
    <Paper square elevation={2} data-sticky-header sx={{ position: 'sticky', top: 0, zIndex: 3, mb: 2 }} data-testid="ferm-header" data-layout={layout}>
      <Box sx={{ px: 3, py: 1.75, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1.75 }}>
        {back}
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.25, minWidth: 0, flex: '1 1 240px' }}>
          {title}
          {subtitle}
          {part}
        </Box>
        <Box sx={{ ml: 'auto', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1.25 }}>
          {boxes}
          {addReading}
          {chip}
        </Box>
      </Box>
      <Box sx={{ borderTop: '1px solid', borderColor: 'divider', px: 3, py: 0.75 }}>{targets}</Box>
      {acting && <Box sx={{ px: 3, pb: 1 }}>{acting}</Box>}
    </Paper>
  )
}
