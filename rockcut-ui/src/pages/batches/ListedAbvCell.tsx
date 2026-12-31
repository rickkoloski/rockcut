import { Box, Tooltip } from '@mui/material'
import WarningAmberIcon from '@mui/icons-material/WarningAmber'

/** D73 §5.3: the Batches list's Listed ABV: the number, and with a flag an icon that says it (on hover, and to a screen reader). */
export default function ListedAbvCell({ text, flag }: { text: string; flag: string | null | undefined }) {
  if (!text || !flag) return <>{text}</>
  return (
    <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}>
      {text}
      <Tooltip title={flag} enterTouchDelay={0}>
        <WarningAmberIcon role="img" aria-label={flag} aria-hidden={false} sx={{ fontSize: 18, color: (t) => (t.palette.mode === 'dark' ? t.palette.warning.light : t.palette.warning.dark) }} data-testid="batches-listed-abv-flag" />
      </Tooltip>
    </Box>
  )
}
