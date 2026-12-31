import { useState, type FormEvent, type ReactNode } from 'react'
import { Box, Button, CircularProgress, IconButton, Link, ListSubheader, Menu, MenuItem, TextField, Tooltip, Typography } from '@mui/material'
import MoreVertIcon from '@mui/icons-material/MoreVert'
import useLayout, { type Layout } from '../hooks/useLayout'
import { usePhoneBackCloses } from '../hooks/useBackCloses'

// D72 Stop 2 (spec §4.4, §12, decisions 10–12, 37): one line of a stage, a
// building block D69's fermentation screens reuse. Nothing brew-day specific
// lives here: the screen passes the words, the amount and the handlers.
// Three forms by width (`useLayout`):
// - desktop: one row: when · name and detail · lot (a link) · amount ·
//   Check with "Added at" (or "✓ Added 09:50 · Ana") · ⋮;
// - tablet: the same row with the lot link under the name and detail
//   (decision 37), at 48 px touch size;
// - phone: a small card: when, name, ⋮; the detail; the lot link and the
//   amount; then Added at and a full-width Check (44 px).
// The ⋮ menu's items come from the screen; `menuNote` is its first line
// ("Asks for a staff code" on the brewhouse device). Phone and browser Back
// close the menu (as D66's dialogs do).

export interface LineRowMenuItem {
  label: string
  onClick: () => void
  danger?: boolean
  testId?: string
}

export interface LineRowCheck {
  /** "" = now. D73: null = no field (the screen asks as it's checked). */
  addedAt: string | null
  onAddedAt: (v: string) => void
  /** D73: Added at's day buttons, when the turn is past its brew date. */
  day?: ReactNode
  /** The empty field's hint; "Now" by default. */
  hint?: string
  /** D73: what's wrong with Added at, under it. */
  error?: string | null
  onCheck: () => void
  /** The reason Check can't be pressed (its tooltip), or null. */
  disabledReason?: string | null
  /** Check can't be pressed yet without a reason to give (an amount not valid). */
  invalid?: boolean
  busy?: boolean
}

export interface LineRowProps {
  /** "60 min", "Grist", "Salt", "Pitch". */
  when: string
  /** Stop 3: a live countdown ("in 27:10") shown in place of `when`. */
  countdown?: string | null
  /** D69 Stop 2: a control in `when`'s place (a group line's tick box). */
  lead?: ReactNode
  name: ReactNode
  detail?: ReactNode
  /** The lot text (a link that opens the lot picker), or null for none. */
  lot?: { text: string; onClick?: (() => void) | null } | null
  /** The amount: text, or the inputs for it. */
  amount: ReactNode
  /** Unchecked: Added at and Check. */
  check?: LineRowCheck | null
  /** Checked: "✓ Added 09:50 · Ana". */
  done?: ReactNode
  /** Neither checkable nor checked: what shows in Check's place. */
  idle?: ReactNode
  menu?: LineRowMenuItem[] | null
  menuNote?: string | null
  /** Under the row: chips, the save line, prompts. */
  below?: ReactNode
  testId: string
  /** Defaults to the window's (`useLayout`); tests set it. */
  layout?: Layout
}

const WHEN_COL = { desktop: 84, tablet: 70 }

function LineMenu({ items, note, size, testId }: { items: LineRowMenuItem[]; note?: string | null; size: number; testId: string }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const close = () => setAnchor(null)
  usePhoneBackCloses(anchor != null, close)
  return (
    <>
      <IconButton aria-label="Line actions" aria-haspopup="menu" onClick={(e) => setAnchor(e.currentTarget)} data-testid={`${testId}-menu`} sx={{ width: size, height: size, flexShrink: 0 }}>
        <MoreVertIcon fontSize="small" />
      </IconButton>
      <Menu anchorEl={anchor} open={anchor != null} onClose={close} data-testid={`${testId}-menu-list`}>
        {note && (
          <ListSubheader sx={{ lineHeight: '32px', fontSize: 12 }} data-testid={`${testId}-menu-note`}>
            {note}
          </ListSubheader>
        )}
        {items.map((it) => (
          <MenuItem
            key={it.label}
            onClick={() => {
              close()
              it.onClick()
            }}
            sx={{ minHeight: size, color: it.danger ? 'error.main' : undefined }}
            data-testid={it.testId}
          >
            {it.label}
          </MenuItem>
        ))}
      </Menu>
    </>
  )
}

function CheckControl({ check, size, full, testId }: { check: LineRowCheck; size: number; full: boolean; testId: string }) {
  const off = !!check.disabledReason || !!check.invalid || !!check.busy
  const button = (
    <Button type="submit" variant="contained" disabled={off} data-testid={`${testId}-check`} sx={{ minHeight: size, height: size, flex: full ? 1 : '0 0 auto', minWidth: 84, fontWeight: 600 }}>
      {check.busy ? <CircularProgress size={18} /> : 'Check'}
    </Button>
  )
  return (
    <Box
      component="form"
      noValidate
      onSubmit={(e: FormEvent) => {
        e.preventDefault()
        if (!off) check.onCheck()
      }}
      // D73: with the day buttons, Added at and its day, then Check (a row of its own on a phone).
      sx={{ display: 'flex', gap: 0.75, alignItems: 'flex-end', width: full ? '100%' : undefined, ...(check.day ? { flexWrap: 'wrap', justifyContent: 'flex-end', maxWidth: full ? undefined : 200 } : {}) }}
    >
      {check.addedAt != null && (
        <TextField
          size="small"
          label="Added at"
          placeholder={check.hint ?? 'Now'}
          value={check.addedAt}
          error={!!check.error}
          onChange={(e) => check.onAddedAt(e.target.value)}
          disabled={!!check.disabledReason}
          sx={{ width: 92, flexShrink: 0, '& .MuiInputBase-root': { height: size } }}
          slotProps={{ inputLabel: { shrink: true }, htmlInput: { inputMode: 'numeric', 'aria-label': 'Time added', 'data-testid': `${testId}-added-at` } }}
        />
      )}
      {full && check.day}
      {full && check.day && <Box sx={{ flexBasis: '100%', height: 0 }} />}
      {check.disabledReason ? (
        <Tooltip title={check.disabledReason}>
          {/* A disabled button gets no hover: the tooltip sits on its box. */}
          <Box component="span" tabIndex={0} sx={{ display: 'flex', flex: full ? 1 : '0 0 auto' }} data-testid={`${testId}-check-why`} aria-label={check.disabledReason}>
            {button}
          </Box>
        </Tooltip>
      ) : (
        button
      )}
      {!full && check.day}
      {check.error && (
        <Typography variant="caption" color="error.main" role="alert" sx={{ flexBasis: '100%' }} data-testid={`${testId}-added-error`}>
          {check.error}
        </Typography>
      )}
    </Box>
  )
}

export default function LineRow(props: LineRowProps) {
  const windowLayout = useLayout()
  const layout = props.layout ?? windowLayout
  const { testId } = props
  const phone = layout === 'phone'
  const tablet = layout === 'tablet'
  // Decision 8 / 37: 32 px on desktop, 48 px on the tablet, 44 px on a phone.
  const size = tablet ? 48 : phone ? 44 : 36

  const when = props.lead ? (
    <Box sx={{ display: 'flex', alignItems: 'center' }} data-testid={`${testId}-when`}>
      {props.lead}
    </Box>
  ) : (
    <Typography component="span" sx={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: props.done ? 'success.dark' : 'text.primary', fontSize: phone ? 13 : 14 }} data-testid={`${testId}-when`}>
      {props.countdown ?? props.when}
    </Typography>
  )
  const name = (
    <Typography component="span" variant="body2" sx={{ fontWeight: 600 }} data-testid={`${testId}-name`}>
      {props.name}
    </Typography>
  )
  const detail = props.detail ? (
    <Typography component="span" variant="caption" color="text.secondary" sx={{ display: 'block' }} data-testid={`${testId}-detail`}>
      {props.detail}
    </Typography>
  ) : null
  const lot = props.lot ? (
    props.lot.onClick ? (
      <Link component="button" type="button" onClick={props.lot.onClick} underline="always" sx={{ textAlign: 'left', fontSize: 13, minHeight: tablet ? 48 : phone ? 32 : 24, textDecorationStyle: 'dotted', textUnderlineOffset: 3 }} data-testid={`${testId}-lot-link`}>
        {props.lot.text}
      </Link>
    ) : (
      <Typography component="span" sx={{ fontSize: 13 }} color="text.secondary" data-testid={`${testId}-lot-link`}>
        {props.lot.text}
      </Typography>
    )
  ) : null
  const amount = (
    <Box sx={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums', display: 'flex', gap: 0.75, alignItems: 'center', flexWrap: 'wrap' }} data-testid={`${testId}-amount-cell`}>
      {props.amount}
    </Box>
  )
  const status = props.done ? (
    <Typography component="span" variant="body2" sx={{ color: 'success.dark', fontWeight: 600 }} data-testid={`${testId}-checked`}>
      {props.done}
    </Typography>
  ) : props.check ? (
    <CheckControl check={props.check} size={size} full={phone} testId={testId} />
  ) : (
    (props.idle ?? null)
  )
  const menu = props.menu && props.menu.length > 0 ? <LineMenu items={props.menu} note={props.menuNote} size={size} testId={testId} /> : <Box sx={{ width: size, flexShrink: 0 }} />

  if (phone) {
    return (
      <Box data-testid={testId} data-form="card" sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2, p: 1, display: 'flex', flexDirection: 'column', gap: 0.5, bgcolor: props.done ? 'background.paper' : 'action.hover' }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0 }}>
          {when}
          <Box sx={{ flex: 1, minWidth: 0 }}>{name}</Box>
          {menu}
        </Box>
        {detail}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', justifyContent: 'space-between' }}>
          {lot}
          {amount}
        </Box>
        {status}
        {props.below}
      </Box>
    )
  }

  // Desktop puts the lot in its own column; the tablet puts it under the name (decision 37).
  const columns = tablet ? `${WHEN_COL.tablet}px minmax(0, 1fr) auto auto ${size}px` : `${WHEN_COL.desktop}px minmax(0, 1fr) minmax(90px, 160px) auto auto ${size}px`
  return (
    <Box data-testid={testId} data-form={tablet ? 'row-lot-under' : 'row'} sx={{ borderTop: '1px solid', borderColor: 'divider', py: 0.75 }}>
      <Box sx={{ display: 'grid', gridTemplateColumns: columns, columnGap: 1.25, alignItems: 'center', px: 0.5 }}>
        {when}
        <Box sx={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
          {name}
          {detail}
          {tablet && lot}
        </Box>
        {!tablet && <Box sx={{ minWidth: 0 }}>{lot}</Box>}
        {amount}
        <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>{status}</Box>
        {menu}
      </Box>
      {props.below && <Box sx={{ pl: `${(tablet ? WHEN_COL.tablet : WHEN_COL.desktop) + 14}px`, pt: 0.5 }}>{props.below}</Box>}
    </Box>
  )
}
