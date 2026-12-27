import type { ReactNode } from 'react'
import { Box, Button, Paper, Typography } from '@mui/material'
import type { TurnScreen } from '../../../lib/brewDay'
import { LOST_SENTENCE } from './turnText'

// D72 Stop 1: the turn screen's shared pieces, moved from TurnPage.tsx as they were.

export type Write = (code: string | undefined) => Promise<{ data: { data: TurnScreen; recorded_as?: string } }>
export type SaveState = { state: 'saving' | 'saved' | 'failed'; error?: string; retry?: () => void }

export function Section({ title, testId, children, footer, muted }: { title: string; testId: string; children: ReactNode; footer?: string | null; muted?: boolean }) {
  return (
    <Paper variant="outlined" sx={{ p: 1.5, opacity: muted ? 0.7 : 1 }} data-testid={testId}>
      <Typography variant="subtitle1" sx={{ fontWeight: 600, mb: 0.5 }} color={muted ? 'text.secondary' : undefined}>
        {title}
      </Typography>
      {children}
      {footer && (
        <Typography variant="body2" sx={{ mt: 1, fontWeight: 600 }} data-testid={`${testId}-total`}>
          {footer}
        </Typography>
      )}
    </Paper>
  )
}

export const Empty = () => (
  <Typography variant="body2" color="text.secondary">
    Nothing on this turn.
  </Typography>
)

export function SaveLine({ save }: { save?: SaveState }) {
  if (!save) return null
  if (save.state === 'saving')
    return (
      <Typography variant="caption" color="text.secondary" data-testid="line-saving">
        Saving…
      </Typography>
    )
  if (save.state === 'saved')
    return (
      <Typography variant="caption" color="success.main" data-testid="line-saved">
        Saved
      </Typography>
    )
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
      <Typography variant="caption" color="error.main" data-testid="line-not-saved">
        Not saved{save.error && save.error !== LOST_SENTENCE ? `: ${save.error}` : ''}
      </Typography>
      <Button size="small" onClick={save.retry} data-testid="line-retry">
        Retry
      </Button>
    </Box>
  )
}
