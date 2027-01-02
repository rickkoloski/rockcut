import type { ReactNode } from 'react'
import { Box, Button, Paper, Typography } from '@mui/material'
import type { TurnScreen } from '../../../lib/brewDay'
import { useKeepInView } from '../../../lib/keepInView'
import { LOST_SENTENCE } from './turnText'

// D72 Stop 1: the turn screen's shared pieces, moved from TurnPage.tsx as they were.

export type Write = (code: string | undefined) => Promise<{ data: { data: TurnScreen; recorded_as?: string } }>
export type SaveState = { state: 'saving' | 'saved' | 'failed'; error?: string; retry?: () => void; /** The API refused it: no Retry. */ refused?: true }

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

/** Stop 7b (gap 7): why a row's save was refused. Stop 7d (gap 16): brought into view. */
export function RowNote({ text, testId }: { text?: string; testId: string }) {
  const ref = useKeepInView<HTMLDivElement>(text)
  if (!text) return null
  return (
    <Typography ref={ref} variant="caption" color="error.main" component="div" role="status" sx={{ overflowWrap: 'anywhere', whiteSpace: 'pre-line' }} data-testid={`${testId}-note`}>
      {text}
    </Typography>
  )
}

export function SaveLine({ save }: { save?: SaveState }) {
  const ref = useKeepInView<HTMLDivElement>(save?.state === 'failed' ? (save.error ?? 'Not saved') : null)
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
    <Box ref={ref} sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
      <Typography variant="caption" color="error.main" data-testid="line-not-saved">
        Not saved{save.error && save.error !== LOST_SENTENCE ? `: ${save.error}` : ''}
      </Typography>
      {!save.refused && (
        <Button size="small" onClick={save.retry} data-testid="line-retry">
          Retry
        </Button>
      )}
    </Box>
  )
}
