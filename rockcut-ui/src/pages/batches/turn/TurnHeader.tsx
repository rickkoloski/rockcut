import { useState, type ReactNode } from 'react'
import { Link as RouterLink } from 'react-router-dom'
import { Box, Button, ButtonBase, Chip, Dialog, DialogContent, IconButton, Link, Paper, Tooltip, Typography, alpha } from '@mui/material'
import MoreVertIcon from '@mui/icons-material/MoreVert'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import { dayText } from '../../../lib/batchPage'
import type { TurnScreen } from '../../../lib/brewDay'
import type { Layout } from '../../../hooks/useLayout'
import { projectionsText } from './targetsText'
import type { TimerNext, TimerStep } from '../../../lib/timers'
import { nextBox, stepBox, type BoxText } from './turnTimers'
import { clockTime } from '../../../lib/timers'
import { localDayKey } from '../../../lib/datetime'
import { brewedLaterText, dayLabel } from '../../../lib/turnTimes'
import { usePhoneBackCloses } from '../../../hooks/useBackCloses'

// D72 Stop 1 (spec §4.2, decisions 6–9, 16–17): the turn screen's sticky
// header in three layouts, picked by width (`useLayout`):
// - desktop: title block, the two timers, Hand over (device only), the
//   status chip over the primary button, ⋮; the Targets row under it;
// - tablet (D72 decision 37, mock frames A and B2: portrait 800 × 1154 and
//   landscape 1154 × 800): two rows at 48 px touch size: back · title and
//   the "Brewing: …" line · Hand over · ⋮; then the two timers, wide, and the
//   chip over the primary button; the Targets line under them, collapsed;
// - phone: back · title · ⋮; the "Brewing: …" line; the two timers side by
//   side; a Targets button with one line of projections beside the chip over
//   the primary button; the sideways table under it when open.
// Stop 3 (spec §6): the step timer with its bell at the upper left, and
// NEXT; over time in amber; the alarm's banner under the header's rows.
// Stop 5 (§4.5, decision 15): a finished turn has no timers; "Brewed
// 07:02–11:52" stands in their place, with Edit (pressed while on) and Turn 2 →
// (Batch page on the last turn).
// Everything D66's header did (Start,
// Undo start, Finish, Hand over, Join, Edit, History, the turn links, No brew
// record) works in all three.

export interface TurnHeaderProps {
  screen: TurnScreen
  layout: Layout
  holderName: string | null
  isDevice: boolean
  canWrite: boolean
  editing: boolean
  /** The Targets row (desktop, tablet) or the sideways table (phone), from TargetsTable. */
  targets: ReactNode
  targetsOpen: boolean
  onTargets: () => void
  onBack: () => void
  onStart: () => void
  onFinish: () => void
  onHandOver: () => void
  onJoin: () => void
  onEdit: () => void
  onHistory: () => void
  onUndoStart: (() => void) | null
  /** Stop 3: the timers (`useTurnTimers`); null on a finished turn, and on one entered later (D73 §4.4). */
  timers: { step: TimerStep | null; next: TimerNext | null; now: number } | null
  /** Stop 3: the bell (AlarmBell), at the step timer's upper left. */
  bell: ReactNode
  /** Stop 3: the alarm's banner (AlarmBanner), over every stage. */
  alarmBanner: ReactNode
  /** D72 Stop 4 (§10, L15): "Brew day not checked off · Check off" after the day's last turn, until checked; null link: view only. */
  onCheckOffDay?: (() => void) | null
}

/** One line, ending in "…" when it doesn't fit (the header stays one row on the tablet, short on a phone). */
const CLIP = { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 } as const

const STATUS_TEXT = { not_started: 'Not started', in_progress: 'Brewing', finished: 'Finished' } as const

/** Over time (spec §6.1): amber, in place of the gold. */
const GOLD = '#DDB75A'
/** The desktop timer boxes' fixed width (px). */
const DESKTOP_BOX = 260
const AMBER = '#FFA726'

/**
 * The step timer (with its bell) and NEXT. Same size, black (decision 7).
 * `wide` (the tablet, decision 37): each takes half the row: the label, the
 * countdown big in gold, "ends 10:48" / "at 10:33" under it, and the bell at
 * the step timer's upper left. Desktop and phone keep the bell there too.
 */
export function TimerBox({
  text,
  phone,
  wide,
  bell,
  testId,
  sub: withSub = false,
  wrap = false,
}: {
  text: BoxText
  phone: boolean
  wide?: boolean
  bell?: ReactNode
  testId: string
  /** D69 Stop 2: the sub line on desktop too (the Fermentation screen's boxes). */
  sub?: boolean
  /** D69 DEV fix 3 (gap 6): a long value (words, not a clock) wraps inside the box instead of running out of it. */
  wrap?: boolean
}) {
  const { label, value, sub, over } = text
  const bellRoom = bell != null
  if (wide) {
    return (
      <Box
        data-testid={testId}
        data-over={over ? 'true' : undefined}
        sx={{ flex: '1 1 0', minWidth: 0, bgcolor: '#172014', color: '#FFFFFF', borderRadius: 2, px: 1.5, py: 1, position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: 84 }}
      >
        {bellRoom && (
          <Box data-testid={`${testId}-bell-slot`} sx={{ position: 'absolute', top: 4, left: 4, width: 44, height: 44 }}>
            {bell}
          </Box>
        )}
        <Typography component="span" sx={{ fontSize: 12, letterSpacing: '.04em', color: '#C8D2C0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: bellRoom ? 'calc(100% - 88px)' : '100%' }} data-testid={`${testId}-label`}>
          {label}
        </Typography>
        <Typography component="span" sx={{ fontSize: 28, lineHeight: 1.15, fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: over ? AMBER : GOLD, minHeight: '1.15em' }} data-testid={`${testId}-value`}>
          {value ?? ''}
        </Typography>
        <Typography component="span" sx={{ fontSize: 13, color: '#C8D2C0', minHeight: '1.3em' }} data-testid={`${testId}-sub`}>
          {sub ?? ''}
        </Typography>
      </Box>
    )
  }
  return (
    <Box
      data-testid={testId}
      data-over={over ? 'true' : undefined}
      sx={{
        position: 'relative',
        bgcolor: '#172014',
        color: '#FFFFFF',
        borderRadius: 2,
        px: phone ? 1 : 1.75,
        pl: bellRoom ? 6 : undefined,
        py: 0.75,
        minWidth: phone ? 0 : 200,
        // D72 Stop 4 (Stop 3 lead decision 5): a fixed width on desktop; a long name ends in "…".
        width: phone ? undefined : DESKTOP_BOX,
        maxWidth: phone ? undefined : DESKTOP_BOX,
        flex: phone ? undefined : `0 0 ${DESKTOP_BOX}px`,
        boxSizing: 'border-box',
        minHeight: phone ? 64 : 52,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {bellRoom && (
        <Box data-testid={`${testId}-bell-slot`} sx={{ position: 'absolute', top: phone ? 2 : 4, left: 2, width: 44, height: 44 }}>
          {bell}
        </Box>
      )}
      <Tooltip title={phone ? '' : label} disableInteractive>
        <Typography component="span" sx={{ fontSize: phone ? 10 : 11, letterSpacing: '.04em', color: '#C8D2C0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '100%', display: 'block' }} data-testid={`${testId}-label`}>
          {label}
        </Typography>
      </Tooltip>
      <Typography
        component="span"
        sx={{
          fontSize: phone ? (wrap ? 15 : 17) : 20,
          fontWeight: 700,
          fontVariantNumeric: 'tabular-nums',
          color: over ? AMBER : GOLD,
          minHeight: '1.2em',
          ...(wrap ? { whiteSpace: 'normal', overflowWrap: 'anywhere', textAlign: 'center', lineHeight: 1.2, maxWidth: '100%' } : { whiteSpace: 'nowrap' }),
        }}
        data-testid={`${testId}-value`}
      >
        {value ?? ''}
      </Typography>
      {(phone || withSub) && (
        <Typography component="span" sx={{ fontSize: 11, color: '#C8D2C0', minHeight: '1.2em', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '100%' }} data-testid={`${testId}-sub`}>
          {sub ?? ''}
        </Typography>
      )}
    </Box>
  )
}

function TurnMenu({ screen, onHistory, onUndoStart, size }: { screen: TurnScreen; onHistory: () => void; onUndoStart: (() => void) | null; size: number }) {
  const [menu, setMenu] = useState(false)
  // D72 Stop 6a gap 5: phone Back closes the menu and stays, as for Change and History.
  usePhoneBackCloses(menu, () => setMenu(false))
  const { batch, turn } = screen
  const turnsLinks = turn.of && turn.of > 1 ? Array.from({ length: turn.of }, (_, i) => i + 1) : []
  return (
    <>
      <IconButton aria-label="Turn menu" onClick={() => setMenu(true)} data-testid="turn-menu" sx={{ width: size, height: size }}>
        <MoreVertIcon fontSize="small" />
      </IconButton>
      {menu && (
        <Dialog open onClose={() => setMenu(false)} maxWidth="xs" fullWidth>
          <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
            {/* D72 Stop 3 (spec §6.3): the bell's help line. */}
            {!turn.entered_later && (
              <Typography variant="body2" color="text.secondary" data-testid="turn-menu-bell-help" sx={{ px: 1 }}>
                Filled bell: alarm, and the screen stays on.
              </Typography>
            )}
            <Button
              onClick={() => {
                setMenu(false)
                onHistory()
              }}
              data-testid="turn-history-open"
            >
              History
            </Button>
            {onUndoStart && (
              <Button
                color="error"
                onClick={() => {
                  setMenu(false)
                  onUndoStart()
                }}
                data-testid="turn-undo-start"
              >
                Undo start
              </Button>
            )}
            {turnsLinks.map((t) => (
              <Button key={t} component={RouterLink} to={`/batches/${batch.id}/turns/${t}`} disabled={t === turn.number} onClick={() => setMenu(false)} data-testid={`turn-go-${t}`}>
                Turn {t}
              </Button>
            ))}
          </DialogContent>
        </Dialog>
      )}
    </>
  )
}

export default function TurnHeader(props: TurnHeaderProps) {
  const { screen, layout, holderName, isDevice, canWrite, editing } = props
  const { batch, turn } = screen
  const phone = layout === 'phone'
  const tablet = layout === 'tablet'
  // Decision 8: 32 px on desktop; 48 px touch size on the tablet; 44 px on a phone.
  const size = tablet ? 48 : phone ? 44 : 32
  const btn = { minHeight: size, height: size, px: phone ? 1.25 : 1.5, fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap' as const, flexShrink: 0 }
  const running = turn.status === 'in_progress'
  const finished = turn.status === 'finished'
  const others = screen.also_here ?? []
  // D73 (§4.4): Start was pressed after the brew date.
  const enteredLater = !!turn.entered_later && turn.brew_date != null && turn.started_at != null

  const back = (
    <IconButton aria-label="Back to the batch" onClick={props.onBack} data-testid="turn-back" sx={{ width: phone ? 44 : 40, height: phone ? 44 : 40, flexShrink: 0 }}>
      <ArrowBackIcon fontSize="small" />
    </IconButton>
  )

  // Stop 7b gap 10: the batch number and "Turn 1 of 2" always show; a long brand name is what shortens (…).
  const number = batch.number
  const brandPart = number && batch.label.endsWith(number) ? batch.label.slice(0, -number.length).trimEnd() : batch.label
  const keep = { flexShrink: 0, whiteSpace: 'pre' } as const
  const title = (
    <Typography
      variant="h5"
      sx={{ fontSize: phone ? 17 : tablet ? 20 : 22, fontWeight: 700, display: 'flex', alignItems: 'baseline', minWidth: 0, whiteSpace: 'nowrap' }}
      data-testid="turn-title"
    >
      {/* §5.1 (at the gate): the batch number opens the batch page (people and the device). */}
      {/* Stop 6b gap 15: on the tablet the link is a 48 px tall target (inline text is only as tall as the font). */}
      <Link
        component={RouterLink}
        to={`/batches/${batch.id}`}
        underline="hover"
        data-testid="turn-batch-link"
        sx={{ display: 'inline-flex', alignItems: 'baseline', minWidth: 0, ...(tablet ? { lineHeight: '48px', minHeight: 48 } : {}) }}
      >
        <Box component="span" sx={CLIP} data-testid="turn-title-brand">
          {brandPart}
        </Box>
        {number && (
          <Box component="span" sx={keep} data-testid="turn-title-number">
            {` ${number}`}
          </Box>
        )}
      </Link>
      <Box component="span" sx={keep} data-testid="turn-title-turn">
        {` · Turn ${turn.number}${turn.of ? ` of ${turn.of}` : ''}`}
      </Box>
    </Typography>
  )

  const recipeLine = (
    <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', color: 'text.secondary', fontSize: phone ? 12 : 13, minWidth: 0 }}>
      <Typography component="span" variant="inherit" sx={{ ...CLIP, flex: '0 1 auto' }}>
        <span data-testid="turn-recipe">
          {batch.brand ? `${batch.brand} · ` : ''}
          {turn.recipe_label ?? 'No recipe'}
          {turn.own_recipe ? ' · Own recipe' : ''}
        </span>
        {turn.brew_date && !enteredLater && <span data-testid="turn-brew-date"> · Brewed {dayText(turn.brew_date)}</span>}
      </Typography>
      {batch.packaged && <Chip size="small" variant="outlined" label="Packaged" sx={{ flexShrink: 0 }} />}
      {batch.no_brew_record && <Chip size="small" variant="outlined" color="warning" label="No brew record" data-testid="turn-no-brew-record" sx={{ flexShrink: 0 }} />}
    </Box>
  )

  // Finished: `brewedText` below says both days in place of this line.
  const enteredLine = enteredLater && !finished ? (
    <Typography component="div" sx={{ ...CLIP, fontSize: phone ? 12 : 13, px: phone ? 0.5 : 0, color: 'text.secondary' }} data-testid="turn-entered">
      Brew date {dayLabel(turn.brew_date!)} · entered {dayLabel(localDayKey(turn.started_at!))}
    </Typography>
  ) : null

  // Decision 6: "Brewing: Ana on Brewhouse · also here: Ben (phone)". Nobody holding it: no "Brewing:" part.
  const brewer = (isDevice ? holderName : null) ?? turn.holder?.name ?? null
  const brewing = running && brewer
  const brewerLine =
    brewing || others.length > 0 || (finished && turn.finished_by) ? (
      <Box sx={{ ...CLIP, fontSize: phone ? 12 : 13, color: 'text.secondary', px: phone ? 0.5 : 0 }} data-testid="turn-people">
        {brewing && (
          <Typography component="span" variant="inherit" sx={{ fontWeight: 600, color: 'text.primary' }} data-testid="turn-brewer">
            Brewing: {brewer}
            {turn.holder_device ? ` on ${turn.holder_device.name}` : ''}
          </Typography>
        )}
        {finished && turn.finished_by && (
          <Typography component="span" variant="inherit" data-testid="turn-finished-by">
            Finished by {turn.finished_by.name}
          </Typography>
        )}
        {others.length > 0 && (
          <Typography component="span" variant="inherit" data-testid="turn-also-here">
            {brewing || (finished && turn.finished_by) ? ' · ' : ''}also here:{' '}
            {others.map((o, i) => (
              <span key={`${o.kind}:${o.id}`}>
                {i > 0 ? ', ' : ''}
                <b>{o.name}</b>
                {o.kind === 'device' ? ' (device)' : ''}
              </span>
            ))}
          </Typography>
        )}
      </Box>
    ) : null

  // Spec §4.5: a finished turn shows no timers.
  const t = props.timers
  const wideText = tablet || phone
  const timers = finished ? null : enteredLater ? (
    // D73 §4.4: in place of the two boxes and the bell; nothing counts down on a day that has passed.
    <Box sx={{ flex: tablet ? 1 : undefined, display: 'flex', alignItems: 'center' }}>
      <Box sx={{ px: 1.75, py: 0.75, borderRadius: 999, bgcolor: (t) => alpha(t.palette.primary.main, 0.16), fontSize: 14, fontWeight: 600, whiteSpace: 'nowrap' }} data-testid="turn-no-timers">
        Entered later: no timers
      </Box>
    </Box>
  ) : (
    <Box sx={phone ? { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 0.75 } : tablet ? { display: 'flex', gap: 1.25, flex: 1, minWidth: 0 } : { display: 'flex', gap: 1.25 }} data-testid="turn-timers">
      <TimerBox text={stepBox(t?.step ?? null, t?.now ?? 0, wideText)} phone={phone} wide={tablet} bell={props.bell} testId="turn-timer-step" />
      <TimerBox text={nextBox(t?.next ?? null, t?.now ?? 0, wideText)} phone={phone} wide={tablet} testId="turn-timer-next" />
    </Box>
  )

  // Stop 5 (§4.5): "Brewed 07:02–11:52" (the turn's start and finish, Denver time) and where to go next.
  // D73 §4.4: entered later, those are when it was typed in: "Brewed Tue 12/29 · entered Thu 12/31".
  const brewedText = !finished ? null : enteredLater ? brewedLaterText(turn.brew_date!, turn.started_at!) : `Brewed${turn.started_at && turn.finished_at ? ` ${clockTime(Date.parse(turn.started_at))}–${clockTime(Date.parse(turn.finished_at))}` : ''}`
  const lastTurn = turn.of == null || turn.number >= turn.of
  const onward = finished ? (
    lastTurn ? (
      <Button variant="outlined" component={RouterLink} to={`/batches/${batch.id}`} data-testid="turn-batch-page" sx={btn}>
        Batch page
      </Button>
    ) : (
      <Button variant="outlined" component={RouterLink} to={`/batches/${batch.id}/turns/${turn.number + 1}`} data-testid="turn-next" sx={btn}>
        Turn {turn.number + 1} →
      </Button>
    )
  ) : null
  const brewed = brewedText ? (
    <Typography component="div" sx={{ fontSize: phone ? 15 : tablet ? 20 : 17, fontWeight: 700, whiteSpace: enteredLater ? 'normal' : 'nowrap', fontVariantNumeric: 'tabular-nums' }} data-testid="turn-brewed">
      {brewedText}
    </Typography>
  ) : null

  const primary =
    canWrite && turn.status === 'not_started' ? (
      <Button variant="contained" onClick={props.onStart} data-testid="turn-start" sx={btn}>
        Start turn {turn.number}
      </Button>
    ) : canWrite && running ? (
      <Button variant="contained" onClick={props.onFinish} data-testid="turn-finish" sx={btn}>
        Finish turn
      </Button>
    ) : canWrite && finished ? (
      <Button variant={editing ? 'contained' : 'outlined'} aria-pressed={editing} onClick={props.onEdit} data-testid="turn-edit" data-pressed={editing ? 'true' : 'false'} sx={btn}>
        Edit
      </Button>
    ) : null

  // Decision 8: the status chip sits directly above the primary button.
  const chipOverPrimary = (
    <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 0.5 }}>
      <Chip size="small" label={STATUS_TEXT[turn.status]} color={running ? 'warning' : finished ? 'success' : 'default'} data-testid="turn-status" sx={{ fontWeight: 600 }} />
      {primary}
    </Box>
  )

  // Decision 14: Hand over and Join are the brewhouse device's.
  const deviceButtons =
    canWrite && running && isDevice ? (
      <Box sx={{ display: 'flex', gap: 0.75, alignItems: 'flex-end', alignSelf: 'flex-end' }}>
        {!holderName && (
          <Button variant="contained" onClick={props.onJoin} data-testid="turn-join" sx={btn}>
            Join
          </Button>
        )}
        <Button variant="outlined" onClick={props.onHandOver} data-testid="turn-hand-over" sx={btn}>
          Hand over
        </Button>
      </Box>
    ) : null

  const day = screen.brew_day_step
  const dayLine =
    day && day.day_finished && !day.checked ? (
      <Typography sx={{ ...CLIP, fontSize: phone ? 12 : 13, px: phone ? 0.5 : 0, color: 'warning.main', fontWeight: 600 }} data-testid="turn-brew-day-unchecked">
        {`${day.name} not checked off`}
        {props.onCheckOffDay && (
          <>
            {' · '}
            <Link component="button" type="button" onClick={props.onCheckOffDay} sx={{ fontSize: 'inherit', fontWeight: 600, verticalAlign: 'baseline' }} data-testid="turn-brew-day-check-off">
              Check off
            </Link>
          </>
        )}
      </Typography>
    ) : null

  const menu = <TurnMenu screen={screen} onHistory={props.onHistory} onUndoStart={props.onUndoStart} size={size} />

  if (phone) {
    const tg = screen.targets
    return (
      <Paper square elevation={2} data-sticky-header sx={{ position: 'sticky', top: 0, zIndex: 3, mb: 1.5, px: 1, pt: 0.5, pb: 1, display: 'flex', flexDirection: 'column', gap: 0.75 }} data-testid="turn-header" data-layout="phone">
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.25, minWidth: 0 }}>
          {back}
          <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
            {title}
            {recipeLine}
          </Box>
          {menu}
        </Box>
        {/* Its own line: beside Back and the menu, the entered day is cut off. */}
        {enteredLine}
        {brewerLine}
        {dayLine}
        {timers}
        {brewed && (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 0.5, justifyContent: 'space-between' }} data-testid="turn-finished-row">
            {brewed}
            {onward}
          </Box>
        )}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          {tg ? (
            <ButtonBase
              onClick={props.onTargets}
              aria-expanded={props.targetsOpen}
              data-testid="turn-targets-toggle"
              sx={{ flex: 1, minWidth: 0, minHeight: 44, border: '1px solid', borderColor: 'divider', borderRadius: 2, bgcolor: 'action.hover', justifyContent: 'flex-start', gap: 0.75, px: 1, py: 0.5, textAlign: 'left' }}
            >
              <ChevronRightIcon aria-hidden fontSize="small" sx={{ color: 'text.secondary', transform: props.targetsOpen ? 'rotate(90deg)' : 'none' }} />
              <Box sx={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                <Typography component="span" sx={{ fontSize: 12, fontWeight: 700 }}>
                  Targets
                </Typography>
                <Typography component="span" sx={{ fontSize: 12, color: 'text.secondary', lineHeight: 1.3 }} data-testid="turn-targets-line">
                  {projectionsText(tg, true)}
                </Typography>
              </Box>
            </ButtonBase>
          ) : (
            <Box sx={{ flex: 1 }} />
          )}
          {deviceButtons}
          {chipOverPrimary}
        </Box>
        {tg ? props.targets : <Box sx={{ mt: 0.5 }}>{props.targets}</Box>}
        {props.alarmBanner}
      </Paper>
    )
  }

  if (tablet) {
    // Decision 37: two rows, the same either way up (frames A and B2).
    return (
      <Paper square elevation={2} data-sticky-header sx={{ position: 'sticky', top: 0, zIndex: 3, mb: 2 }} data-testid="turn-header" data-layout="tablet">
        <Box sx={{ px: 2, pt: 1, pb: 0.5, display: 'flex', alignItems: 'center', gap: 1.5, minWidth: 0 }} data-testid="turn-header-row-1">
          {back}
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.25, minWidth: 0, flex: 1 }}>
            {title}
            {enteredLine}
            {recipeLine}
            {brewerLine}
            {dayLine}
          </Box>
          {deviceButtons}
          {menu}
        </Box>
        {(timers || primary || brewed) && (
          <Box sx={{ px: 2, pt: 0.5, pb: 1.25, display: 'flex', alignItems: 'stretch', gap: 1.25, minWidth: 0 }} data-testid="turn-header-row-2">
            {timers ?? (
              <Box sx={{ flex: 1, display: 'flex', alignItems: 'center', gap: 1.5, minWidth: 0 }} data-testid="turn-finished-row">
                {brewed}
                {onward}
              </Box>
            )}
            <Box sx={{ display: 'flex', alignItems: 'center' }}>{chipOverPrimary}</Box>
          </Box>
        )}
        <Box sx={{ borderTop: '1px solid', borderColor: 'divider', px: 2, py: 0.5 }}>{props.targets}</Box>
        {props.alarmBanner && <Box sx={{ px: 2, pb: 1 }}>{props.alarmBanner}</Box>}
      </Paper>
    )
  }

  return (
    <Paper square elevation={2} data-sticky-header sx={{ position: 'sticky', top: 0, zIndex: 3, mb: 2 }} data-testid="turn-header" data-layout={layout}>
      <Box sx={{ px: 3, py: 1.75, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1.75 }}>
        {back}
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.25, minWidth: 0, flex: '1 1 240px' }}>
          {title}
          {enteredLine}
          {recipeLine}
          {brewerLine}
          {dayLine}
        </Box>
        <Box sx={{ ml: 'auto', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1.25 }}>
          {timers}
          {brewed}
          {deviceButtons}
          {chipOverPrimary}
          {onward}
          {menu}
        </Box>
      </Box>
      <Box sx={{ borderTop: '1px solid', borderColor: 'divider', px: 3, py: 0.75 }}>{props.targets}</Box>
      {props.alarmBanner && <Box sx={{ px: 3, pb: 1 }}>{props.alarmBanner}</Box>}
    </Paper>
  )
}
