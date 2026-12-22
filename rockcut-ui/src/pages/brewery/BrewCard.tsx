import { Box, Button, Card, CardContent, List, ListItemButton, ListItemText, Typography } from '@mui/material'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import api from '../../lib/api'
import { brewTarget, type BrewQueue, type BrewQueueRow } from '../../lib/brewDay'
import { formatTaskDay } from '../../lib/tasks'

/**
 * D66 §5.1, "Added at the gate" (Matt, 2026-12-16): Brewery → Dashboard's
 * Brew card. **Brew** for the batch scheduled today (its brew day, or the day
 * before or after), opening its next unfinished turn with Start open when it
 * hasn't started; beneath, every other planned or brewing batch with turns
 * left, by brew day, each opening its next turn. People and the brewhouse
 * device (Start still asks it for a staff code).
 */
export default function BrewCard() {
  const navigate = useNavigate()
  const q = useQuery({
    queryKey: ['brew_queue'],
    queryFn: async () => (await api.get<{ data: BrewQueue }>('/api/production/brew_queue')).data.data,
  })
  const go = (r: BrewQueueRow) => {
    const t = brewTarget(r.batch_id, { number: r.next_turn, status: r.next_status })
    navigate(t.to, { state: t.state })
  }
  const turnText = (r: BrewQueueRow) => `Turn ${r.next_turn} of ${r.turns}${r.next_status === 'in_progress' ? ' · brewing' : ''}`
  const name = (r: BrewQueueRow) => [r.label, r.brand].filter(Boolean).join(' · ')
  if (!q.data) return null
  const { today, others } = q.data
  return (
    <Card variant="outlined" sx={{ mb: 4 }} data-testid="brew-card">
      <CardContent>
        <Typography variant="h5" gutterBottom>
          Brew
        </Typography>
        {today.length === 0 ? (
          <Typography variant="body2" color="text.secondary" data-testid="brew-card-none">
            Nothing scheduled to brew today.
          </Typography>
        ) : (
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1, alignItems: 'flex-start' }}>
            {today.map((r) => (
              <Box key={r.batch_id} sx={{ display: 'flex', gap: 1.5, alignItems: 'center', flexWrap: 'wrap' }} data-testid={`brew-card-today-${r.batch_id}`}>
                <Button variant="contained" size="large" onClick={() => go(r)} data-testid={`brew-card-brew-${r.batch_id}`}>
                  Brew
                </Button>
                <Typography variant="body1">
                  {name(r)} · {turnText(r)}
                </Typography>
              </Box>
            ))}
          </Box>
        )}
        {others.length > 0 && (
          <>
            <Typography variant="subtitle2" color="text.secondary" sx={{ mt: 2 }}>
              Other batches with turns left
            </Typography>
            <List dense disablePadding data-testid="brew-card-others">
              {others.map((r) => (
                <ListItemButton key={r.batch_id} onClick={() => go(r)} data-testid={`brew-card-other-${r.batch_id}`}>
                  <ListItemText primary={name(r)} secondary={[r.brew_date ? `brew day ${formatTaskDay(r.brew_date)}` : null, turnText(r)].filter(Boolean).join(' · ')} />
                </ListItemButton>
              ))}
            </List>
          </>
        )}
      </CardContent>
    </Card>
  )
}
