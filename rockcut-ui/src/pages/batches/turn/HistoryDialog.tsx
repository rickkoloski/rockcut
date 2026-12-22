import { useRef } from 'react'
import { Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Typography } from '@mui/material'
import { usePhoneBackCloses } from '../../../hooks/useBackCloses'
import { dayText } from '../../../lib/batchPage'
import { eventText, type TurnScreen } from '../../../lib/brewDay'

export default function HistoryDialog({ screen, onClose }: { screen: TurnScreen; onClose: () => void }) {
  usePhoneBackCloses(true, onClose)
  const scroller = useRef<HTMLDivElement>(null)
  return (
    <Dialog open onClose={onClose} maxWidth="sm" fullWidth data-testid="turn-history">
      <DialogTitle>Turn {screen.turn.number} history</DialogTitle>
      <DialogContent ref={scroller}>
        {screen.history.length === 0 ? (
          <Typography variant="body2" color="text.secondary">
            Nothing yet.
          </Typography>
        ) : (
          screen.history.map((e) => (
            <Box key={e.id} sx={{ py: 0.75, borderTop: '1px solid', borderColor: 'divider' }} data-testid="turn-history-row">
              <Typography variant="body2">{eventText(e)}</Typography>
              <Typography variant="caption" color="text.secondary">
                {[dayText(e.date), e.time, e.by?.name, e.device ? `on ${e.device}` : null].filter(Boolean).join(' · ')}
              </Typography>
            </Box>
          ))
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} data-testid="turn-history-close">
          Close
        </Button>
      </DialogActions>
    </Dialog>
  )
}
