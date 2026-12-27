import { useEffect, useMemo, useState } from 'react'
import { Alert, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, TextField } from '@mui/material'
import { usePhoneBackCloses } from '../../../hooks/useBackCloses'
import { getBatchRecipe, type TurnOption } from '../../../lib/recipes'
import { turnApi, type StartPreview } from '../../../lib/brewDay'
import { apiError } from './turnText'

const BATCH_RECIPE = 'batch'

export default function StartDialog({ batchId, n, onClose, onStart }: { batchId: number; n: number; onClose: () => void; onStart: (body: Record<string, unknown>) => Promise<string | null> }) {
  const [preview, setPreview] = useState<StartPreview | null>(null)
  const [options, setOptions] = useState<TurnOption[]>([])
  const [error, setError] = useState<string | null>(null)
  const [version, setVersion] = useState<string>(BATCH_RECIPE)
  const [brewDate, setBrewDate] = useState('')
  const [number, setNumber] = useState('')
  const [busy, setBusy] = useState(false)
  usePhoneBackCloses(true, onClose)
  useEffect(() => {
    let live = true
    Promise.all([turnApi(undefined).startPreview(batchId, n), getBatchRecipe(batchId, true).catch(() => null)])
      .then(([p, recipe]) => {
        if (!live) return
        const pre = p.data.data.preview
        setPreview(pre)
        setBrewDate(pre.brew_date)
        setNumber(pre.next_batch_number ?? '')
        const opts = recipe?.turn_options ?? []
        setOptions(opts)
        const batchVid = recipe?.batch.recipe_version_id ?? null
        setVersion(pre.recipe_version_id == null || pre.recipe_version_id === batchVid ? BATCH_RECIPE : String(pre.recipe_version_id))
      })
      .catch((err) => live && setError(apiError(err).message))
    return () => {
      live = false
    }
  }, [batchId, n])
  const known = useMemo(() => new Set(options.flatMap((o) => o.versions.map((v) => String(v.id)))), [options])
  return (
    <Dialog open onClose={onClose} maxWidth="xs" fullWidth data-testid="turn-start-dialog">
      <form
        noValidate
        onSubmit={async (e) => {
          e.preventDefault()
          if (busy || !preview) return
          setBusy(true)
          setError(null)
          const body: Record<string, unknown> = { brew_date: brewDate }
          if (version !== BATCH_RECIPE) body.recipe_version_id = Number(version)
          if (preview.numbering) body.batch_number = number
          const err = await onStart(body)
          setBusy(false)
          if (err) {
            setError(err)
            // Someone may have taken the number meanwhile: suggest the next one again.
            if (preview.numbering) {
              turnApi(undefined)
                .startPreview(batchId, n)
                .then((p) => setPreview(p.data.data.preview))
                .catch(() => null)
            }
          }
        }}
      >
        <DialogTitle>Start turn {n}</DialogTitle>
        <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '8px !important' }}>
          {error && (
            <Alert severity="error" data-testid="turn-start-error">
              {error}
            </Alert>
          )}
          {!preview && !error && <CircularProgress aria-label="Loading" sx={{ alignSelf: 'center' }} />}
          {preview && (
            <>
              <TextField
                select
                label="Recipe"
                value={version}
                onChange={(e) => setVersion(e.target.value)}
                slotProps={{ select: { SelectDisplayProps: { 'data-testid': 'turn-start-recipe' } as object } }}
              >
                <MenuItem value={BATCH_RECIPE}>The batch&apos;s recipe{preview.recipe_label && version === BATCH_RECIPE ? ` (${preview.recipe_label})` : ''}</MenuItem>
                {version !== BATCH_RECIPE && !known.has(version) && <MenuItem value={version}>{preview.recipe_label}</MenuItem>}
                {options.flatMap((o) =>
                  o.versions.map((v) => (
                    <MenuItem key={v.id} value={String(v.id)}>
                      {o.name} {v.label}
                    </MenuItem>
                  )),
                )}
              </TextField>
              <TextField type="date" label="Brew date" value={brewDate} onChange={(e) => setBrewDate(e.target.value)} slotProps={{ inputLabel: { shrink: true }, htmlInput: { 'data-testid': 'turn-start-date' } }} />
              {preview.numbering && (
                <TextField
                  label="Batch number"
                  value={number}
                  onChange={(e) => setNumber(e.target.value)}
                  helperText={preview.next_batch_number ? `Suggested: ${preview.next_batch_number}` : 'Blank takes the next number.'}
                  slotProps={{ htmlInput: { maxLength: 20, 'data-testid': 'turn-start-number' } }}
                />
              )}
            </>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose} data-testid="turn-start-cancel">
            Cancel
          </Button>
          <Button type="submit" variant="contained" disabled={!preview || busy} data-testid="turn-start-save">
            {busy ? <CircularProgress size={20} /> : 'Start'}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  )
}
