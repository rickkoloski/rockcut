import { Alert, Button } from '@mui/material'

// D72 Stop 3 (spec §6.3; L14): the alarm's banner over every stage, with
// Dismiss; "Tap to turn on alarms" while the bell is on and the page hasn't
// had its tap yet (browsers need one before sound). A shared block (D69).
// D72 Stop 6b gap 15: its buttons are 48 px (the tablet's touch size) everywhere.

export interface AlarmBannerProps {
  /** "Boil done 10:48", "Add Dextrose Dry 20 lb at 10:33"; null: nothing ringing. */
  text: string | null
  needsTap: boolean
  sounding: boolean
  onDismiss: () => void
  onTap: () => void
}

export default function AlarmBanner({ text, needsTap, sounding, onDismiss, onTap }: AlarmBannerProps) {
  if (!text && !needsTap) return null
  const audio = sounding ? 'playing' : needsTap ? 'locked' : 'off'
  return (
    <Alert
      severity={text ? 'warning' : 'info'}
      variant={text ? 'filled' : 'standard'}
      role={text ? 'alert' : 'status'}
      data-testid="turn-alarm-banner"
      data-audio={audio}
      sx={{ alignItems: 'center', fontWeight: text ? 700 : 400, fontSize: text ? 16 : 14 }}
      action={
        <>
          {needsTap && (
            <Button color="inherit" size="small" onClick={onTap} data-testid="turn-alarm-tap" sx={{ minHeight: 48 }}>
              Turn on
            </Button>
          )}
          {text && (
            <Button color="inherit" variant="outlined" size="small" onClick={onDismiss} data-testid="turn-alarm-dismiss" sx={{ minHeight: 48, fontWeight: 700 }}>
              Dismiss
            </Button>
          )}
        </>
      }
    >
      <span data-testid="turn-alarm-text">{text}</span>
      {needsTap && (
        <span data-testid="turn-alarm-needs-tap" style={{ display: 'block', fontWeight: 400 }}>
          Tap to turn on alarms
        </span>
      )}
    </Alert>
  )
}
