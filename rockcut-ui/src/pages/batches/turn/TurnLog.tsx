import { Box, Typography } from '@mui/material'
import { dayText } from '../../../lib/batchPage'
import { eventText, type TurnEvent } from '../../../lib/brewDay'

// D72 Stop 1 (spec §4.3, §8, decision 30): the Turn log stage. The turn's
// events newest first, with the time and who; each sentence is the API's
// (`TurnSentences`, through the History data), never written here.

export default function TurnLog({ events, brewDate }: { events: TurnEvent[]; brewDate: string | null }) {
  if (events.length === 0) {
    return (
      <Typography variant="body2" color="text.secondary" data-testid="turn-log-empty">
        Nothing yet.
      </Typography>
    )
  }
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }} data-testid="turn-log">
      {events.map((e) => (
        <Box key={e.id} sx={{ display: 'grid', gridTemplateColumns: '56px minmax(0, 1fr)', gap: 1, fontSize: 13 }} data-testid="turn-log-row" data-event-id={e.id}>
          <Typography component="span" variant="inherit" color="text.secondary" sx={{ fontVariantNumeric: 'tabular-nums' }}>
            {e.time ?? ''}
          </Typography>
          <Box sx={{ minWidth: 0 }}>
            <Typography component="span" variant="inherit">
              {eventText(e)}
            </Typography>
            <Typography component="div" variant="caption" color="text.secondary">
              {[e.date && e.date !== brewDate ? dayText(e.date) : null, e.by?.name, e.device ? `on ${e.device}` : null].filter(Boolean).join(' · ')}
            </Typography>
          </Box>
        </Box>
      ))}
    </Box>
  )
}
