import { Link as RouterLink } from 'react-router-dom'
import { Box, Button, Paper, Typography } from '@mui/material'
import { wasDeleted } from '../lib/deletedRows'

interface ItemNotFoundProps {
  /** "Category", "Brand", … */
  what: string
  backTo: string
  backLabel: string
  testId: string
  /** D66 Stop 0: the page's detail query; a row this tab deleted says "This <what> was deleted". */
  rowKey?: unknown[]
}

/** D55: a detail page's "<what> not found" with a way back (see lib/notFound.ts). */
export default function ItemNotFound({ what, backTo, backLabel, testId, rowKey }: ItemNotFoundProps) {
  const deleted = wasDeleted(rowKey)
  return (
    <Box sx={{ display: 'flex', justifyContent: 'center', mt: 6 }}>
      <Paper data-testid={testId} variant="outlined" sx={{ p: 4, maxWidth: 440, textAlign: 'center' }}>
        <Typography variant="h5" gutterBottom={!deleted} sx={deleted ? { mb: 3 } : undefined}>
          {deleted ? `This ${what.toLowerCase()} was deleted` : `${what} not found`}
        </Typography>
        {!deleted && (
          <Typography color="text.secondary" sx={{ mb: 3 }}>
            It doesn't exist, or it was deleted.
          </Typography>
        )}
        <Button variant="contained" component={RouterLink} to={backTo}>
          {backLabel}
        </Button>
      </Paper>
    </Box>
  )
}
