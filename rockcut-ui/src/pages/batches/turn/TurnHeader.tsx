import { useState } from 'react'
import { Link as RouterLink } from 'react-router-dom'
import { Box, Button, Chip, Dialog, DialogContent, IconButton, Link, Paper, Typography } from '@mui/material'
import MoreVertIcon from '@mui/icons-material/MoreVert'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import { dayText } from '../../../lib/batchPage'
import type { TurnScreen } from '../../../lib/brewDay'

export default function TurnHeader(props: {
  screen: TurnScreen
  holderName: string | null
  isDevice: boolean
  canWrite: boolean
  editing: boolean
  onBack: () => void
  onStart: () => void
  onFinish: () => void
  onHandOver: () => void
  onJoin: () => void
  onEdit: () => void
  onHistory: () => void
  onUndoStart: (() => void) | null
}) {
  const { screen, holderName, isDevice, canWrite, editing } = props
  const { batch, turn } = screen
  const [menu, setMenu] = useState(false)
  const statusText = { not_started: 'Not started', in_progress: 'Brewing', finished: 'Finished' }[turn.status]
  const brewer = turn.holder?.name ?? null
  const turnsLinks = turn.of && turn.of > 1 ? Array.from({ length: turn.of }, (_, i) => i + 1) : []
  return (
    <Paper sx={{ p: 2, mb: 2 }} data-testid="turn-header">
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
        <IconButton size="small" aria-label="Back to the batch" onClick={props.onBack} data-testid="turn-back">
          <ArrowBackIcon fontSize="small" />
        </IconButton>
        <Typography variant="h5" sx={{ mr: 1 }} data-testid="turn-title">
          {/* §5.1 (at the gate): the batch number opens the batch page (people and the device). */}
          <Link component={RouterLink} to={`/batches/${batch.id}`} underline="hover" color="inherit" data-testid="turn-batch-link">
            {batch.label}
          </Link>{' '}
          · Turn {turn.number}
          {turn.of ? ` of ${turn.of}` : ''}
        </Typography>
        <Chip size="small" label={statusText} color={turn.status === 'in_progress' ? 'warning' : turn.status === 'finished' ? 'success' : 'default'} data-testid="turn-status" />
        {batch.packaged && <Chip size="small" variant="outlined" label="Packaged" />}
        <Box sx={{ ml: 'auto', display: 'flex', gap: 1, flexWrap: 'wrap' }}>
          {canWrite && turn.status === 'not_started' && (
            <Button variant="contained" onClick={props.onStart} data-testid="turn-start">
              Start turn {turn.number}
            </Button>
          )}
          {canWrite && turn.status === 'in_progress' && isDevice && !holderName && (
            <Button variant="contained" onClick={props.onJoin} data-testid="turn-join">
              Join
            </Button>
          )}
          {canWrite && turn.status === 'in_progress' && (
            <Button variant="outlined" onClick={props.onHandOver} data-testid="turn-hand-over">
              Hand over
            </Button>
          )}
          {canWrite && turn.status === 'in_progress' && (
            <Button variant="contained" onClick={props.onFinish} data-testid="turn-finish">
              Finish turn
            </Button>
          )}
          {canWrite && turn.status === 'finished' && (
            <Button variant={editing ? 'contained' : 'outlined'} onClick={props.onEdit} data-testid="turn-edit">
              {editing ? 'Done editing' : 'Edit'}
            </Button>
          )}
          <IconButton size="small" aria-label="Turn menu" onClick={() => setMenu(true)} data-testid="turn-menu">
            <MoreVertIcon fontSize="small" />
          </IconButton>
          {menu && (
            <Dialog open onClose={() => setMenu(false)} maxWidth="xs" fullWidth>
              <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                <Button
                  onClick={() => {
                    setMenu(false)
                    props.onHistory()
                  }}
                  data-testid="turn-history-open"
                >
                  History
                </Button>
                {props.onUndoStart && (
                  <Button
                    color="error"
                    onClick={() => {
                      setMenu(false)
                      props.onUndoStart?.()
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
        </Box>
      </Box>
      <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', mt: 1 }}>
        <Typography variant="body2" data-testid="turn-recipe">
          {batch.brand ? `${batch.brand} · ` : ''}
          {turn.recipe_label ?? 'No recipe'}
          {turn.own_recipe ? ' · Own recipe' : ''}
        </Typography>
        {turn.brew_date && (
          <Typography variant="body2" data-testid="turn-brew-date">
            Brewed {dayText(turn.brew_date)}
          </Typography>
        )}
        {turn.status === 'in_progress' && (
          <Typography variant="body2" sx={{ fontWeight: 600 }} data-testid="turn-brewer">
            Brewing: {(isDevice ? holderName : null) ?? brewer ?? '—'}
          </Typography>
        )}
        {turn.status === 'finished' && turn.finished_by && (
          <Typography variant="body2" color="text.secondary" data-testid="turn-finished-by">
            Finished by {turn.finished_by.name}
          </Typography>
        )}
        {batch.no_brew_record && (
          <Chip size="small" variant="outlined" color="warning" label="No brew record" data-testid="turn-no-brew-record" />
        )}
      </Box>
    </Paper>
  )
}
