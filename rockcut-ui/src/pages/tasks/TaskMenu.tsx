import { Box, Divider, Drawer, ListItemIcon, ListItemText, Menu, MenuItem, MenuList, Typography } from '@mui/material'
import {
  ArrowDownward,
  ArrowUpward,
  CheckBox,
  CheckBoxOutlineBlank,
  Delete,
  Edit,
  EventRepeat,
  NotesOutlined,
  Repeat,
  StopCircleOutlined,
  Update,
} from '@mui/icons-material'
import { useNavigate } from 'react-router-dom'
import { FermentersIcon } from '../../components/NavIcons'
import { useBackCloses } from '../../hooks/useBackCloses'
import { cardPeople, formatTaskDay } from '../../lib/tasks'
import type { TaskCardData } from '../../lib/types'
import { fermPath } from '../../lib/fermentation'

const FERM_OPEN = ['fermenting', 'conditioning']

export type TaskAction = 'edit' | 'edit-series' | 'stop-repeating' | 'extend' | 'notes' | 'toggle' | 'change-day' | 'up' | 'down' | 'delete' | 'open-schedule'

interface Props {
  anchor: HTMLElement
  card: TaskCardData
  canMoveUp: boolean
  canMoveDown: boolean
  /** Phone width: a sheet from the bottom of the screen instead of a menu by the card. */
  sheet?: boolean
  /** D52: the series' last occurrence, for someone who can edit the series: "Extend series…". */
  canExtend?: boolean
  onClose: () => void
  onAction: (action: TaskAction) => void
}

/**
 * D38 §3.8 task menu: beside the card, or a sheet from the bottom at phone
 * width (S9a), with the same actions either way. A
 * finished task shown on the day it was done can't move: Change day and Move
 * up/down are greyed out with "Mark not done first to move it". Back closes
 * the sheet (DEV pass 2, B). D39: an occurrence of a recurring task adds
 * Edit series… and Stop repeating (not on the last one once it has stopped).
 */
export default function TaskMenu({ anchor, card, canMoveUp, canMoveDown, sheet, canExtend, onClose, onAction }: Props) {
  const pick = (action: TaskAction) => () => {
    onClose()
    onAction(action)
  }
  // Focus goes back to the card only when the menu is dismissed; a picked
  // action may open a dialog that takes focus (Add notes → Notes).
  const dismiss = () => {
    const focusable = anchor.closest<HTMLElement>('[tabindex]') ?? anchor
    focusable.focus()
    onClose()
  }
  // Android's back gesture closes the sheet, and only the sheet.
  useBackCloses(!!sheet, dismiss)

  const linked = !!card.production
  const navigate = useNavigate()
  // D66 §5.1: a Brew day's turns, each its turn screen.
  const brewTurns = card.production?.batch_id != null ? (card.production.brew_turns ?? []) : []
  // D49: a finished step stays on its day, as a task finished elsewhere does.
  const fixed = card.locked || (linked && card.done)
  // An array, not a fragment: Menu and MenuList walk their children for focus.
  const header = [
    <Box key="header" sx={{ px: 2, py: 1, maxWidth: sheet ? undefined : 280 }} data-testid="task-menu-header">
      <Typography variant="subtitle2" sx={{ wordBreak: 'break-word' }}>
        {card.title}
      </Typography>
      <Typography variant="caption" color="text.secondary" component="div">
        {card.due_on ? formatTaskDay(card.due_on) : 'Future'} · {cardPeople(card).map((p) => p.name).join(', ') || 'Anyone'}
      </Typography>
    </Box>,
  ]
  const actions = [
    <Divider key="divider-top" />,
    <MenuItem key="edit" onClick={pick('edit')} data-testid="task-menu-edit">
      <ListItemIcon><Edit fontSize="small" /></ListItemIcon>
      <ListItemText>Edit</ListItemText>
    </MenuItem>,
    card.series_id != null && (
      <MenuItem key="edit-series" onClick={pick('edit-series')} data-testid="task-menu-edit-series">
        <ListItemIcon><Repeat fontSize="small" /></ListItemIcon>
        <ListItemText>Edit series…</ListItemText>
      </MenuItem>
    ),
    // G2: not on the last one of a series that already stopped.
    card.series_id != null && !card.series_last && (
      <MenuItem key="stop-repeating" onClick={pick('stop-repeating')} data-testid="task-menu-stop-repeating">
        <ListItemIcon><StopCircleOutlined fontSize="small" /></ListItemIcon>
        <ListItemText>Stop repeating</ListItemText>
      </MenuItem>
    ),
    canExtend && (
      <MenuItem key="extend" onClick={pick('extend')} data-testid="task-menu-extend">
        <ListItemIcon><Update fontSize="small" /></ListItemIcon>
        <ListItemText primary="Extend series…" secondary="Last in series" />
      </MenuItem>
    ),
    <MenuItem key="notes" onClick={pick('notes')} data-testid="task-menu-notes">
      <ListItemIcon><NotesOutlined fontSize="small" /></ListItemIcon>
      <ListItemText>{card.notes ? 'Edit notes' : 'Add notes'}</ListItemText>
    </MenuItem>,
    <MenuItem key="complete" onClick={pick('toggle')} data-testid="task-menu-complete">
      <ListItemIcon>{card.done ? <CheckBoxOutlineBlank fontSize="small" /> : <CheckBox fontSize="small" />}</ListItemIcon>
      <ListItemText>{card.done ? 'Mark not done' : 'Mark completed'}</ListItemText>
    </MenuItem>,
    <MenuItem key="change-day" onClick={pick('change-day')} disabled={fixed} data-testid="task-menu-change-day">
      <ListItemIcon><EventRepeat fontSize="small" /></ListItemIcon>
      <ListItemText>Change day…</ListItemText>
    </MenuItem>,
    <MenuItem key="up" onClick={pick('up')} disabled={fixed || !canMoveUp} data-testid="task-menu-up">
      <ListItemIcon><ArrowUpward fontSize="small" /></ListItemIcon>
      <ListItemText>Move up</ListItemText>
    </MenuItem>,
    <MenuItem key="down" onClick={pick('down')} disabled={fixed || !canMoveDown} data-testid="task-menu-down">
      <ListItemIcon><ArrowDownward fontSize="small" /></ListItemIcon>
      <ListItemText>Move down</ListItemText>
    </MenuItem>,
    // D49: a linked task opens its step on the production schedule.
    linked && (
      <MenuItem key="open-schedule" onClick={pick('open-schedule')} data-testid="task-menu-open-schedule">
        <ListItemIcon><FermentersIcon fontSize="small" /></ListItemIcon>
        <ListItemText>Open in schedule</ListItemText>
      </MenuItem>
    ),
    // D69 Stop 2 (§3): a linked task on a fermenting batch opens its Fermentation screen.
    card.production?.batch_id != null && FERM_OPEN.includes(card.production.batch_status ?? '') && (
      <MenuItem
        key="open-fermentation"
        onClick={() => {
          onClose()
          navigate(fermPath(card.production!.batch_id!))
        }}
        data-testid="task-menu-open-fermentation"
      >
        <ListItemIcon><FermentersIcon fontSize="small" /></ListItemIcon>
        <ListItemText>Open Fermentation</ListItemText>
      </MenuItem>
    ),
    ...brewTurns.map((n) => (
      <MenuItem
        key={`brew-turn-${n}`}
        onClick={() => {
          onClose()
          navigate(`/batches/${card.production!.batch_id}/turns/${n}`)
        }}
        data-testid={`task-menu-brew-turn-${n}`}
      >
        <ListItemIcon><FermentersIcon fontSize="small" /></ListItemIcon>
        <ListItemText>Brew turn {n}</ListItemText>
      </MenuItem>
    )),
    fixed && (
      <Typography key="locked" variant="caption" color="text.secondary" sx={{ px: 2, display: 'block' }} data-testid="task-menu-locked-hint">
        Mark not done first to move it
      </Typography>
    ),
    <Divider key="divider-bottom" />,
    <MenuItem key="delete" onClick={pick('delete')} data-testid="task-menu-delete" sx={{ color: 'error.main' }}>
      <ListItemIcon><Delete fontSize="small" color="error" /></ListItemIcon>
      <ListItemText>Delete</ListItemText>
    </MenuItem>,
  ]
  const items = [...header, ...actions]

  if (sheet)
    return (
      <Drawer
        anchor="bottom"
        open
        onClose={dismiss}
        disableRestoreFocus
        slotProps={{ paper: { 'data-testid': 'task-menu', 'data-variant': 'sheet', sx: { borderTopLeftRadius: 12, borderTopRightRadius: 12, pb: 1 } }, backdrop: { 'data-testid': 'task-menu-backdrop' } } as object}
      >
        <MenuList autoFocusItem>{items}</MenuList>
      </Drawer>
    )

  return (
    <Menu
      open
      anchorEl={anchor}
      onClose={dismiss}
      disableRestoreFocus
      anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
      slotProps={{ paper: { 'data-testid': 'task-menu' } as object }}
    >
      {items}
    </Menu>
  )
}
