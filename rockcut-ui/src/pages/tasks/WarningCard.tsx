import { useState, type MouseEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Box, Button, ClickAwayListener, Tooltip, Typography } from '@mui/material'
import { alpha } from '@mui/material/styles'
import useIsDevice from '../../hooks/useIsDevice'
import { warningHeadline, warningNote, warningSince } from '../../lib/boardWarnings'
import { substituteLines, type NotReadyFix } from '../../lib/production'
import type { BoardWarning } from '../../lib/types'
import { AddToOrder, LotMove, SubstituteDialog } from '../production/Gantt/FlagFixes'

/** A screen with no hover (the tablets, phones): the note opens on a tap instead. */
const noHover = () => typeof window !== 'undefined' && window.matchMedia?.('(hover: none)').matches === true

type Open = { kind: 'order' } | { kind: 'substitute' } | { kind: 'move'; move: NotReadyFix['moves'][number] } | null

/**
 * D69 Stop 7 (spec §10, decisions 31–32, L18): a D67 ingredient flag as an
 * amber card on the Brewery board. Two short lines and the flag's own fix
 * buttons (the Gantt's dialogs, by the Gantt's rules: the brewhouse device
 * gets Substitute… with a staff code, never Order… or a lot's Move…). The
 * flag's full sentence is the hover note; on a screen with no hover the
 * first tap opens it and the next opens the batch. Not a task: it can't be
 * ticked, dragged or archived; it goes when the flag clears or is signed off.
 */
export default function WarningCard({ warning: w, onFixed }: { warning: BoardWarning; onFixed: () => void }) {
  const navigate = useNavigate()
  const isDevice = useIsDevice()
  const [noteOpen, setNoteOpen] = useState(false)
  const [open, setOpen] = useState<Open>(null)
  const since = warningSince(w)
  const touch = noHover()
  const openBatch = () => navigate(`/batches/${w.batch_id}`)
  // As the Gantt's Use a substitute: the first grain's lines.
  const grain = w.fix.type === 'short' ? substituteLines(w.fix) : []
  const subLines = grain.filter((l) => l.product_id === grain[0]?.product_id)

  const onCard = () => {
    if (!touch || noteOpen) return openBatch()
    setNoteOpen(true)
  }
  const fixButton = (label: string, testId: string, next: Open) => (
    <Button
      key={testId}
      size="small"
      variant="outlined"
      data-testid={testId}
      onClick={(e: MouseEvent) => {
        e.stopPropagation()
        setNoteOpen(false)
        setOpen(next)
      }}
      sx={{ bgcolor: 'background.paper', py: 0, minHeight: isDevice ? 48 : 28, minWidth: 0, px: 1 }}
    >
      {label}
    </Button>
  )

  const buttons =
    w.fix.type === 'short'
      ? [
          !isDevice && w.fix.product_id != null && fixButton('Order…', 'warning-fix-order', { kind: 'order' }),
          grain.length > 0 && fixButton('Substitute…', 'warning-fix-substitute', { kind: 'substitute' }),
        ]
      : isDevice
        ? []
        : w.fix.moves.map((m, _i, all) =>
            fixButton(all.length === 1 ? 'Move…' : `Move lot ${m.lot_number ?? m.lot_id}…`, `warning-fix-move-${m.lot_id}`, {
              kind: 'move',
              move: m,
            }),
          )
  const shown = buttons.filter(Boolean)

  const note = (
    <Box data-testid="warning-note" sx={{ display: 'flex', flexDirection: 'column', gap: 0.5, maxWidth: 280 }}>
      {warningNote(w).map((line, i) => (
        <Typography key={i} variant="caption" sx={{ fontWeight: i === 0 ? 700 : 400, color: i === 0 ? '#e0b84c' : undefined, lineHeight: 1.45 }}>
          {line}
        </Typography>
      ))}
      <Typography variant="caption" sx={{ lineHeight: 1.45 }}>
        {touch ? 'Tap the card again for the batch.' : 'Click the card for the batch.'}
      </Typography>
    </Box>
  )

  const name = w.number ?? w.brand ?? 'the batch'
  return (
    <>
      <ClickAwayListener onClickAway={() => setNoteOpen(false)}>
        <div>
          <Tooltip
            title={note}
            placement="bottom-start"
            arrow
            describeChild
            // The mock's note: opaque and dark over the cards, its first line gold.
            slotProps={{
              tooltip: { sx: { bgcolor: '#172014', color: '#fff', p: '8px 10px', boxShadow: 3, maxWidth: 300 } },
              arrow: { sx: { color: '#172014' } },
            }}
            {...(touch ? { open: noteOpen, disableHoverListener: true, disableFocusListener: true, disableTouchListener: true } : {})}
            onClose={() => setNoteOpen(false)}
          >
            <Box
              role="button"
              tabIndex={0}
              aria-label={`Warning: ${warningHeadline(w)}. ${w.text}. Open ${name}`}
              data-testid={`board-warning-${w.key}`}
              data-kind={w.kind}
              onClick={onCard}
              onKeyDown={(e) => {
                if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                  e.preventDefault()
                  openBatch()
                }
              }}
              sx={(t) => ({
                cursor: 'pointer',
                bgcolor: alpha(t.palette.warning.main, t.palette.mode === 'dark' ? 0.16 : 0.1),
                border: 1,
                borderColor: 'warning.main',
                borderLeftWidth: 4,
                borderRadius: 2,
                px: 1,
                py: 0.75,
                display: 'flex',
                flexDirection: 'column',
                gap: 0.5,
                minWidth: 0,
                '&:focus-visible': { outline: `2px solid ${t.palette.warning.main}`, outlineOffset: 1 },
              })}
            >
              <Typography
                variant="caption"
                data-testid="warning-headline"
                sx={(t) => ({
                  fontWeight: 700,
                  fontSize: 12,
                  color: t.palette.mode === 'dark' ? t.palette.warning.light : t.palette.warning.dark,
                  overflowWrap: 'anywhere',
                })}
              >
                ⚠ {warningHeadline(w)}
              </Typography>
              <Typography variant="body2" data-testid="warning-text" sx={{ fontSize: 12.5, overflowWrap: 'anywhere' }}>
                {w.text}
              </Typography>
              {since && (
                <Typography variant="caption" color="text.secondary" data-testid="warning-since" sx={{ fontSize: 11 }}>
                  {since}
                </Typography>
              )}
              {shown.length > 0 && <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap' }}>{shown}</Box>}
              {/* QA fix 1 (GAP 12): the device can't Order… or Move… a lot (D67 §11): it says where to fix it. */}
              {isDevice && shown.length === 0 && (
                <Typography variant="caption" color="text.secondary" data-testid="warning-fix-elsewhere" sx={{ fontSize: 11 }}>
                  Fix it on a computer
                </Typography>
              )}
            </Box>
          </Tooltip>
        </div>
      </ClickAwayListener>
      {open?.kind === 'order' && w.fix.type === 'short' && w.fix.product_id != null && (
        <AddToOrder productId={w.fix.product_id} quantity={w.fix.short} onClose={() => setOpen(null)} onDone={onFixed} />
      )}
      {open?.kind === 'substitute' && grain.length > 0 && (
        <SubstituteDialog
          title={w.note.split(': ')[0]}
          batchId={w.batch_id}
          productId={grain[0].product_id!}
          lineIds={subLines.map((l) => l.line_id)}
          onClose={() => {
            setOpen(null)
            onFixed()
          }}
        />
      )}
      {open?.kind === 'move' && <LotMove move={open.move} onClose={() => setOpen(null)} onDone={onFixed} />}
    </>
  )
}
