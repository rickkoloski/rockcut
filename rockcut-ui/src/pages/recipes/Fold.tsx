import type { ReactNode } from 'react'
import { Box, IconButton, Paper, Typography } from '@mui/material'
import { ExpandLess, ExpandMore } from '@mui/icons-material'

// D68 §2.14: a section with a chevron; folded, it keeps a one-line summary.

export default function Fold({ title, summary, open, onToggle, testId, children }: { title: string; summary: string; open: boolean; onToggle: () => void; testId: string; children: ReactNode }) {
  return (
    <Paper variant="outlined" sx={{ mb: 2, overflow: 'hidden' }} data-testid={testId}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 1, py: 0.5, bgcolor: 'action.selected' }}>
        <IconButton size="small" onClick={onToggle} aria-expanded={open} aria-label={`${open ? 'Fold' : 'Open'} ${title}`} data-testid={`${testId}-toggle`}>
          {open ? <ExpandLess /> : <ExpandMore />}
        </IconButton>
        <Typography sx={{ fontWeight: 600, flexShrink: 0 }}>{title}</Typography>
        <Typography variant="body2" color="text.secondary" noWrap sx={{ ml: 'auto', minWidth: 0 }} data-testid={`${testId}-summary`}>
          {summary}
        </Typography>
      </Box>
      {open && children}
    </Paper>
  )
}
