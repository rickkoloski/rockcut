import { useState, type ReactNode } from 'react'
import { Box, ButtonBase, Chip, Collapse, Paper, Typography } from '@mui/material'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import { STAGE_CHIP_TEXT, type StageChipKind } from './stageChip'

// D72 Stop 1 (spec §4.3, §12): one collapsible stage, a building block D69's
// fermentation screens reuse. A card with a caret, the name, a one-line
// summary (its own line under the name when `stacked`, on a phone) and a
// chip: Done, Now (a green border) or Up next. Controlled (`open` and
// `onToggle`) or uncontrolled (`defaultOpen`). Nothing turn-specific here.


export interface StageProps {
  name: string
  summary?: string | null
  chip?: StageChipKind
  /** Controlled: the open state; pair with `onToggle`. */
  open?: boolean
  /** Uncontrolled: open at first. */
  defaultOpen?: boolean
  onToggle?: (open: boolean) => void
  /** The summary on its own line under the name (the phone layout). */
  stacked?: boolean
  /** Shown dimmed (a stage that is only a list, e.g. what comes after brew day). */
  muted?: boolean
  /** D72 Stop 5 (§4.5): what's missing, beside the chip ("1 reading not recorded"); under the summary when stacked. */
  tag?: string | null
  /** D69 Stop 2 (decision 27): something in it is due or overdue; only the name turns red. */
  alert?: boolean
  testId?: string
  children?: ReactNode
}

export default function Stage({ name, summary, chip = null, open: openProp, defaultOpen = false, onToggle, stacked = false, muted = false, tag = null, alert = false, testId, children }: StageProps) {
  const [own, setOwn] = useState(defaultOpen)
  const open = openProp ?? own
  const toggle = () => {
    const next = !open
    if (openProp === undefined) setOwn(next)
    onToggle?.(next)
  }
  const now = chip === 'now'
  const bodyId = testId ? `${testId}-body` : undefined
  return (
    <Paper
      variant="outlined"
      component="section"
      aria-label={name}
      data-testid={testId}
      data-open={open ? 'true' : 'false'}
      data-chip={chip ?? ''}
      data-alert={alert ? 'true' : undefined}
      sx={{ borderRadius: 2.5, borderWidth: now ? 2 : 1, borderColor: now ? 'success.main' : 'divider', opacity: muted ? 0.75 : 1, overflow: 'hidden' }}
    >
      <ButtonBase
        onClick={toggle}
        aria-expanded={open}
        aria-controls={bodyId}
        data-testid={testId ? `${testId}-toggle` : undefined}
        sx={{
          width: '100%',
          minHeight: stacked ? 52 : 48,
          display: 'grid',
          gridTemplateColumns: stacked ? '20px minmax(0, 1fr) auto' : '24px minmax(120px, 200px) minmax(0, 1fr) auto',
          columnGap: stacked ? 1 : 1.5,
          rowGap: 0.25,
          alignItems: 'center',
          textAlign: 'left',
          px: stacked ? 1.25 : 2,
          py: stacked ? 1 : 1.25,
          bgcolor: now ? 'action.hover' : 'transparent',
        }}
      >
        <ChevronRightIcon aria-hidden fontSize="small" sx={{ color: 'text.secondary', transition: 'transform 120ms', transform: open ? 'rotate(90deg)' : 'none' }} />
        <Typography component="span" sx={{ fontWeight: 700, fontSize: stacked ? 15 : 16 }} color={alert ? 'error.main' : muted ? 'text.secondary' : undefined} data-testid={testId ? `${testId}-name` : undefined}>
          {name}
        </Typography>
        {!stacked && <StageSummary summary={summary} stacked={false} testId={testId} />}
        <Box sx={{ justifySelf: 'end', display: 'flex', alignItems: 'center', gap: 0.75 }}>
          {tag && !stacked && <StageTag tag={tag} testId={testId} />}
          {chip && <StageChip chip={chip} testId={testId} />}
        </Box>
        {stacked && (summary || tag) && (
          <>
            <span />
            <Box sx={{ gridColumn: '2 / 4', display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 0.5, minWidth: 0 }}>
              {summary && <StageSummary summary={summary} stacked testId={testId} />}
              {tag && <StageTag tag={tag} testId={testId} />}
            </Box>
          </>
        )}
      </ButtonBase>
      <Collapse in={open} unmountOnExit>
        <Box id={bodyId} sx={{ borderTop: '1px solid', borderColor: 'divider', p: stacked ? 1.25 : 2, display: 'flex', flexDirection: 'column', gap: 1.5 }} data-testid={testId ? `${testId}-content` : undefined}>
          {children}
        </Box>
      </Collapse>
    </Paper>
  )
}

function StageSummary({ summary, stacked, testId }: { summary?: string | null; stacked: boolean; testId?: string }) {
  if (!summary) return <span />
  return (
    <Typography
      component="span"
      variant="body2"
      color="text.secondary"
      data-testid={testId ? `${testId}-summary` : undefined}
      sx={stacked ? { fontSize: 12, lineHeight: 1.35 } : { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 }}
    >
      {summary}
    </Typography>
  )
}

function StageTag({ tag, testId }: { tag: string; testId?: string }) {
  return (
    <Typography
      component="span"
      sx={{ fontSize: 12, fontWeight: 600, color: 'warning.dark', border: '1px solid', borderColor: 'warning.main', borderRadius: 4, px: 1, py: 0.125, lineHeight: 1.5, maxWidth: '100%', overflowWrap: 'anywhere' }}
      data-testid={testId ? `${testId}-tag` : undefined}
    >
      {tag}
    </Typography>
  )
}

function StageChip({ chip, testId }: { chip: Exclude<StageChipKind, null>; testId?: string }) {
  return (
    <Chip
      size="small"
      label={STAGE_CHIP_TEXT[chip]}
      color={chip === 'now' ? 'success' : 'default'}
      variant={chip === 'next' ? 'outlined' : 'filled'}
      sx={{ fontWeight: 600 }}
      data-testid={testId ? `${testId}-chip` : undefined}
    />
  )
}
