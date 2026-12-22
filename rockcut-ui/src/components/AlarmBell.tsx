import { IconButton, Tooltip } from '@mui/material'
import NotificationsIcon from '@mui/icons-material/Notifications'
import NotificationsNoneOutlinedIcon from '@mui/icons-material/NotificationsNoneOutlined'
import NotificationsOffOutlinedIcon from '@mui/icons-material/NotificationsOffOutlined'
import type { TurnAlarm } from '../lib/meRefresh'
import type { WakeState } from '../hooks/useAlarm'
import { bellLabel } from '../lib/alarmBell'

// D72 Stop 3 (spec §6.3, decision 20): one button, upper left of the step
// timer, 44 px. Each press cycles: outline bell = alarm → filled bell = alarm
// and keep the screen on → bell with a slash, dimmed = off. A shared block
// (D69): the caller saves the setting and unlocks the sound.

export default function AlarmBell({ value, wake, onPress, tooltip, testId = 'turn-bell' }: { value: TurnAlarm; wake: WakeState; onPress: () => void; tooltip: boolean; testId?: string }) {
  const label = bellLabel(value, wake)
  const icon = value === 'alarm_wake' ? <NotificationsIcon /> : value === 'alarm' ? <NotificationsNoneOutlinedIcon /> : <NotificationsOffOutlinedIcon />
  const button = (
    <IconButton
      aria-label={label}
      onClick={onPress}
      data-testid={testId}
      data-state={value}
      data-wake={wake}
      sx={{ width: 44, height: 44, color: '#FFFFFF', opacity: value === 'off' ? 0.5 : 1, '&:hover': { bgcolor: 'rgba(255,255,255,.12)' } }}
    >
      {icon}
    </IconButton>
  )
  return tooltip ? (
    <Tooltip title={label} placement="bottom-start">
      {button}
    </Tooltip>
  ) : (
    button
  )
}
