import { useEffect, useState, type FormEvent } from 'react'
import { Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, ThemeProvider, Typography, darken, useTheme } from '@mui/material'
import { touchTheme } from '../pages/batches/turn/touchTheme'
import useActing from '../hooks/useActing'
import { firstName } from '../lib/tasks'
import StaffCodeField from './StaffCodeField'

const ACTIVITY_EVENTS = ['pointerdown', 'keydown', 'touchstart'] as const
const TICK_MS = 5_000

/**
 * D40: the staff-code dialog a shared tablet shows before its first task-board
 * write (D37's code field and error copy). A wrong code, someone outside the
 * tablet's department or the lockout shows under the field and keeps it open.
 */
export function ActingCodeDialog() {
  const asking = useActing((s) => s.asking)
  const cancel = useActing((s) => s.cancel)
  const submitting = useActing((s) => s.submitting)
  // QA fix 1 (GAP 2): shown on shared devices only, so always at the tablet's 48 px touch sizes.
  return (
    <ThemeProvider theme={touchTheme}>
      <Dialog open={!!asking} onClose={submitting ? undefined : cancel} maxWidth="xs" fullWidth data-testid="acting-code-dialog">
        {/* A fresh form (an empty field) each time it opens, and after each refusal. */}
        {asking && <CodeForm key={asking.attempt} error={asking.error} />}
      </Dialog>
    </ThemeProvider>
  )
}

function CodeForm({ error }: { error: string | null }) {
  const submitting = useActing((s) => s.submitting)
  const submit = useActing((s) => s.submit)
  const cancel = useActing((s) => s.cancel)
  const [code, setCode] = useState('')
  const [fieldError, setFieldError] = useState<string | null>(null)

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (!/^\d{4}$/.test(code)) return setFieldError('Enter your 4-digit staff code')
    setFieldError(null)
    void submit(code)
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      <DialogTitle>Who's making this change?</DialogTitle>
      <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '8px !important' }}>
        <StaffCodeField
          value={code}
          onChange={setCode}
          error={fieldError ?? error}
          helperText="Records who made this change. It's remembered for 5 minutes, until you tap Done."
          testId="acting-staff-code"
          autoFocus
        />
      </DialogContent>
      <DialogActions>
        <Button onClick={cancel} disabled={submitting} data-testid="acting-cancel">
          Cancel
        </Button>
        <Button type="submit" variant="contained" disabled={submitting} data-testid="acting-submit">
          {submitting ? <CircularProgress size={20} /> : 'Continue'}
        </Button>
      </DialogActions>
    </form>
  )
}

/**
 * D40: "Acting as Kate · Done" while a shared tablet remembers a code. Shown
 * only on the task board (DEV qa gap 5: the beer board asks for a code on
 * every action), pinned to the top of the window as the board scrolls (gap
 * 6). Leaving the board doesn't end the window; coming back within 5 minutes
 * shows it again. Pointer and key activity keep it; 5 minutes without any
 * (wall clock, so a tablet that slept past it doesn't revive it) or Done ends
 * it.
 */
export function ActingBanner() {
  const session = useActing((s) => s.session)
  const done = useActing((s) => s.done)
  const activity = useActing((s) => s.activity)
  const expire = useActing((s) => s.expire)
  const active = !!session

  useEffect(() => {
    if (!active) return
    // Back on the board after a while: ended if it's been idle too long.
    expire()
    ACTIVITY_EVENTS.forEach((e) => window.addEventListener(e, activity, { passive: true, capture: true }))
    const timer = window.setInterval(expire, TICK_MS)
    document.addEventListener('visibilitychange', expire)
    return () => {
      ACTIVITY_EVENTS.forEach((e) => window.removeEventListener(e, activity, { capture: true }))
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', expire)
    }
  }, [active, activity, expire])

  const dark = useTheme().palette.mode === 'dark'

  if (!session) return null
  return (
    <Box
      data-testid="acting-banner"
      sx={(t) => ({
        position: 'sticky',
        top: 0,
        zIndex: t.zIndex.appBar,
        mb: 2,
        px: 2,
        py: 1,
        borderRadius: 1,
        boxShadow: 2,
        display: 'flex',
        alignItems: 'center',
        gap: 1,
        // D43: solid (it sits over the board when scrolled), muted in dark.
        // D52 (task 4298): the dark info blue in Light; white on info.light was 2.6:1.
        ...(t.palette.mode === 'dark'
          ? { bgcolor: darken(t.palette.info.main, 0.6), color: t.palette.info.light }
          : { bgcolor: 'info.dark', color: 'info.contrastText' }),
      })}
    >
      <Typography variant="body2" sx={{ fontWeight: 600 }} data-testid="acting-name">
        Acting as {firstName(session.name) || 'you'}
      </Typography>
      <Typography variant="body2" sx={{ display: { xs: 'none', sm: 'block' } }}>
        · ends after 5 minutes without activity
      </Typography>
      <Box sx={{ flexGrow: 1 }} />
      <Button
        size="small"
        variant={dark ? 'outlined' : 'contained'}
        color="inherit"
        onClick={done}
        data-testid="acting-done"
        sx={{ color: dark ? 'info.light' : 'info.dark' }}
      >
        Done
      </Button>
    </Box>
  )
}
