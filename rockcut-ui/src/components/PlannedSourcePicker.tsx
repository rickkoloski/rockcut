import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Box, Button, CircularProgress, FormControlLabel, Link, Radio, RadioGroup, Typography } from '@mui/material'
import FormDialog from './FormDialog'
import { getPitchSources, pitchSourcesKey, plannedSourceText, type PitchSourceOption, type PlannedSource } from '../lib/brewDay'

// D72 Stop 4 (spec §7.1, decisions 22–24, L9): the one planned pitch source
// picker, for the batch page's Yeast section, the Gantt batch dialog, Edit
// Batch and the turn screen's Post Boil pitch line. Brinks with yeast in them
// and yeast lots with stock, the recipe's strain first and the rest under
// "Other strains…"; each names its latest count or what's left ("YB2 · 1,410
// M/mL counted 12/12", "WLP001 lot 4417 · 3 pitchables left"). None clears it.
// The caller saves the pick (its own route and permissions).

const optionTestId = (key: string) => `planned-source-option-${key.replace(':', '-')}`

export default function PlannedSourcePicker({
  batchId,
  current,
  onClose,
  onPick,
}: {
  batchId: number
  /** The planned source's key ("brink:3"), or null for none. */
  current: string | null
  onClose: () => void
  /** Save the pick ("brink:3", "lot:7", or "" for none); a sentence when refused. */
  onPick: (key: string) => Promise<string | null>
}) {
  const q = useQuery({
    queryKey: pitchSourcesKey(batchId),
    queryFn: () => getPitchSources(batchId),
  })
  const [pick, setPick] = useState(current ?? '')
  const [showOthers, setShowOthers] = useState<boolean | null>(null)
  const [error, setError] = useState<string | null>(null)
  const options = q.data?.options
  const currentIsOther = !!options?.others.some((o) => o.key === current)
  const othersOpen = showOthers ?? currentIsOther

  const submit = async () => {
    if (pick === (current ?? '')) return onClose()
    const res = await onPick(pick)
    if (res) setError(res)
    else onClose()
  }

  const row = (o: PitchSourceOption, other: boolean) => (
    <FormControlLabel
      key={o.key}
      value={o.key}
      control={<Radio size="small" />}
      label={
        <Box>
          <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>
            {o.label}
          </Typography>
          {other && o.strains.filter(Boolean).length > 0 && (
            <Typography variant="caption" color="text.secondary">
              {o.strains.filter(Boolean).join(', ')}
            </Typography>
          )}
        </Box>
      }
      data-testid={optionTestId(o.key)}
    />
  )

  return (
    <FormDialog open phone onClose={onClose} title="Planned pitch source" onSubmit={submit} error={error ?? (q.isError ? 'Could not load the brinks and lots. Try again.' : null)} testId="planned-source-dialog">
      {q.isLoading || !options ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 2 }}>
          <CircularProgress size={24} aria-label="Loading" />
        </Box>
      ) : (
        <>
          <Typography variant="body2" color="text.secondary">
            {options.strain ? `The recipe's strain: ${options.strain}` : 'The recipe names no yeast strain.'}
          </Typography>
          <RadioGroup value={pick} onChange={(e) => setPick(e.target.value)} data-testid="planned-source-options">
            {options.matching.map((o) => row(o, false))}
            {options.matching.length === 0 && (
              <Typography variant="body2" color="text.secondary" sx={{ py: 0.5 }} data-testid="planned-source-no-match">
                No brink or lot holds {options.strain ?? 'this strain'}.
              </Typography>
            )}
            {options.others.length > 0 && (
              <Box>
                <Button size="small" onClick={() => setShowOthers(!othersOpen)} aria-expanded={othersOpen} data-testid="planned-source-others">
                  Other strains…
                </Button>
                {othersOpen && <Box sx={{ display: 'flex', flexDirection: 'column', pl: 1 }}>{options.others.map((o) => row(o, true))}</Box>}
              </Box>
            )}
            <FormControlLabel value="" control={<Radio size="small" />} label={<Typography variant="body2">None</Typography>} data-testid="planned-source-none" />
          </RadioGroup>
        </>
      )}
    </FormDialog>
  )
}

/**
 * "Planned source: YB2 · Change", "Planned source: none · Pick", "YB2 is
 * empty · Change" (§7.1). `onChange` null: no link (the device's batch page;
 * it changes the source on the turn screen only).
 */
export function PlannedSourceLine({ planned, onChange, testId }: { planned: PlannedSource | null | undefined; onChange: (() => void) | null; testId: string }) {
  return (
    <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }} data-testid={testId} data-empty={planned?.empty ? 'true' : undefined}>
      <Box component="span" sx={{ color: planned?.empty ? 'warning.main' : undefined, fontWeight: planned?.empty ? 600 : undefined }}>
        {plannedSourceText(planned)}
      </Box>
      {onChange && (
        <>
          {' · '}
          <Link component="button" type="button" variant="body2" onClick={onChange} sx={{ verticalAlign: 'baseline' }} data-testid={`${testId}-change`}>
            {planned?.name ? 'Change' : 'Pick'}
          </Link>
        </>
      )}
    </Typography>
  )
}
