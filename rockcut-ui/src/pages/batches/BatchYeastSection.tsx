import { useState } from 'react'
import { Link as RouterLink } from 'react-router-dom'
import { Box, Button, Chip, Paper, Typography } from '@mui/material'
import RemovePitchDialog from '../../components/RemovePitchDialog'
import { useApiQuery } from '../../hooks/useApiQuery'
import { httpStatus } from '../../lib/notFound'
import { pitchedText, pullText, type YeastBatchPage } from '../../lib/harvest'
import { shortDate } from '../../lib/yeast'
import { pitchText } from '../../lib/brewDay'

const LINE = { overflowWrap: 'anywhere' } as const

/**
 * D64 §6.6 (Stop 3): the batch page's Yeast section. Pitched: each pitch
 * into the batch, from a lot ("2 bricks Chico Ale US-05, lot F123 · Mother")
 * or from a brink ("38 lb from YB2 · US-05 gen 2"). Harvested: one line per
 * pull ("11/20 · 30 lb → YB2", "11/22 · 12 lb → YB2 (on top)"), and a Yeast
 * dumped check-off with its note. Brewery members and owners; anyone else
 * (the API's 403) sees no section. D66 Stop 4: the pitches on its turns, by
 * turn, a Yeast source needed one flagged with a link to its turn.
 */
export default function BatchYeastSection({ batchId }: { batchId: number }) {
  const { data, error } = useApiQuery<YeastBatchPage>(['yeast_batch', batchId], `/api/yeast/batches/${batchId}`, undefined, {
    retry: (n: number, err: unknown) => httpStatus(err) !== 403 && n < 2,
  })
  const [removing, setRemoving] = useState<{ id: number; what: string } | null>(null)
  if (error || !data) return null
  const turnPitches = data.turn_pitches ?? []
  const nothing = data.pitched.length === 0 && data.harvested.length === 0 && data.dumped.length === 0 && turnPitches.length === 0
  const turns = [...new Set(turnPitches.map((p) => p.turn))].sort((a, b) => (a ?? 0) - (b ?? 0))

  return (
    <Box sx={{ mb: 3 }} data-testid="batch-yeast">
      <Typography variant="h5" sx={{ mb: 1 }}>
        Yeast
      </Typography>
      <Paper sx={{ p: 2, border: '1px solid', borderColor: 'divider', display: 'flex', flexDirection: 'column', gap: 1.5 }}>
        {nothing && (
          <Typography variant="body2" color="text.secondary" data-testid="batch-yeast-none">
            No yeast recorded for this batch.
          </Typography>
        )}
        {turns.map((t) => (
          <Box key={`t${t}`} data-testid={`batch-yeast-turn-${t}`}>
            <Typography variant="subtitle2">{`Pitched on turn ${t}`}</Typography>
            {turnPitches
              .filter((p) => p.turn === t)
              .map((p) => (
                <Box key={p.id} sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1 }} data-testid={`batch-yeast-turn-pitch-${p.id}`}>
                  <Typography variant="body2" sx={LINE}>
                    {`${shortDate(p.pitched_on)} · ${pitchText(p)}${p.note ? ` · ${p.note}` : ''}`}
                  </Typography>
                  {p.source_needed && (
                    <Chip size="small" color="warning" label="Yeast source needed" component={RouterLink} to={`/batches/${batchId}/turns/${t}`} clickable data-testid={`batch-yeast-needed-${p.id}`} />
                  )}
                </Box>
              ))}
          </Box>
        ))}
        {data.pitched.length > 0 && (
          <Box>
            <Typography variant="subtitle2">Pitched</Typography>
            {data.pitched.map((p, i) => (
              <Typography key={i} variant="body2" sx={LINE} data-testid="batch-yeast-pitched">
                {`${shortDate(p.occurred_on)} · ${pitchedText(p)}${p.note ? ` · ${p.note}` : ''}`}
                {/* Lead decisions 3, gap 5: a pitch on the wrong batch is taken back here too. */}
                {p.source === 'lot' && p.can_remove && p.movement_id != null && (
                  <Button
                    size="small"
                    color="error"
                    sx={{ ml: 1, minWidth: 0, py: 0 }}
                    onClick={() => setRemoving({ id: p.movement_id!, what: pitchedText(p).replace(/ · Mother$/, '') })}
                    data-testid={`batch-yeast-remove-${p.movement_id}`}
                  >
                    Remove
                  </Button>
                )}
              </Typography>
            ))}
          </Box>
        )}
        {(data.harvested.length > 0 || data.dumped.length > 0) && (
          <Box>
            <Typography variant="subtitle2">Harvested</Typography>
            {data.harvested.map((h) => (
              <Typography key={h.entry_id} variant="body2" sx={LINE} data-testid="batch-yeast-harvested">
                {`${pullText(h)}${h.note ? ` · ${h.note}` : ''}`}
              </Typography>
            ))}
            {data.dumped.map((d, i) => (
              <Typography key={`d${i}`} variant="body2" sx={LINE} data-testid="batch-yeast-dumped">
                {[d.done_on ? shortDate(d.done_on) : null, 'Yeast dumped', d.note].filter(Boolean).join(' · ')}
              </Typography>
            ))}
          </Box>
        )}
      </Paper>
      {removing && <RemovePitchDialog {...removing} onClose={() => setRemoving(null)} />}
    </Box>
  )
}
