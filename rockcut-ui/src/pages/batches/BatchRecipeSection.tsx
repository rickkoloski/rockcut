import { useState } from 'react'
import { Link as RouterLink, useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { batchRecipeKey, useBatchRecipeSummary } from './batchRecipeSummary'
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  ListSubheader,
  Menu,
  MenuItem,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material'
import MoreVertIcon from '@mui/icons-material/MoreVert'
import parseApiError from '../../lib/parseApiError'
import { afterBackCloses, usePhoneBackCloses } from '../../hooks/useBackCloses'
import { makeBatchDraft, recipeError, setTurnRecipe, type BatchRecipeBody, type BatchTurnRow, type TurnOption } from '../../lib/recipes'
import { ibuText, ogText, volumeText, dayText, type PageTurn } from '../../lib/batchPage'

// D66 Stop 1 (brief item 10, spec §4.1–4.2, decision 4): the batch page's
// recipe parts, as sections the turn screen (Stop 2) can reuse:
//   * BatchRecipeSummary: the batch's recipe, "Own recipe · from <recipe>
//     <version>" once it has its own copy, "Mixed recipes" with each turn's,
//     Recipe (opens the batch's recipe), and ⋮ → Make a draft recipe from
//     this batch;
//   * BatchTurnsSection: a row per turn with its status and a Recipe pick on
//     each turn not yet started (the brand's recipes in use first, each with
//     its versions, then Other recipes…).
// Stop 5: both read the page's one answer (`useBatchRecipeSummary`); the
// turns' rows carry each turn's brewer, OG, volume and IBU and Show Brew
// Log. On the brewhouse device they're view only (no picks, no draft).



// D69 6_1 #2: below 900 px (the 800 px brewhouse tablet, a phone) the Turns table drops Brew date, Brewer and IBU (the turn screen has them), so its buttons aren't cut off.
const WIDE = { display: { xs: 'none', md: 'table-cell' } } as const

export function BatchRecipeSummary({ batchId, canDraft = true, canOpen = true }: { batchId: number; canDraft?: boolean; canOpen?: boolean }) {
  const q = useBatchRecipeSummary(batchId)
  const navigate = useNavigate()
  const [menu, setMenu] = useState<HTMLElement | null>(null)
  const [drafting, setDrafting] = useState(false)
  if (!q.data) return null
  const { batch, turns } = q.data
  return (
    <Paper sx={{ p: 2, mb: 3 }} data-testid="batch-page-recipe-summary">
      <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1 }}>
        <Typography variant="subtitle2" sx={{ mr: 1 }}>
          Recipe
        </Typography>
        {batch.recipe_version_id == null ? (
          <Typography variant="body2" color="text.secondary" data-testid="batch-page-recipe-none">
            No recipe yet.
          </Typography>
        ) : (
          <Chip size="small" color={batch.own_recipe ? 'warning' : 'default'} label={batch.own_recipe ? batch.own_recipe_label : batch.recipe_label} data-testid="batch-page-recipe-chip" />
        )}
        {batch.mixed && (
          <Chip
            size="small"
            variant="outlined"
            label={`Mixed recipes: ${turns.map((t) => `turn ${t.number} ${t.label ?? '—'}`).join(', ')}`}
            data-testid="batch-page-recipe-mixed"
          />
        )}
        <Box sx={{ ml: 'auto', display: 'flex', gap: 1 }}>
          {/* D72 7099: not on the brewhouse device (its recipe page is refused there). */}
          {batch.recipe_version_id != null && canOpen && (
            <Button size="small" variant="outlined" component={RouterLink} to={`/batches/${batchId}/recipe`} data-testid="batch-page-recipe-open">
              Recipe
            </Button>
          )}
          {batch.recipe_version_id != null && !batch.part && canDraft && (
            <>
              <IconButton size="small" aria-label="Recipe menu" onClick={(e) => setMenu(e.currentTarget)} data-testid="batch-page-recipe-menu">
                <MoreVertIcon fontSize="small" />
              </IconButton>
              <Menu anchorEl={menu} open={!!menu} onClose={() => setMenu(null)}>
                <MenuItem
                  onClick={() => {
                    setMenu(null)
                    setDrafting(true)
                  }}
                  data-testid="batch-make-draft"
                >
                  Make a draft recipe from this batch
                </MenuItem>
              </Menu>
            </>
          )}
        </Box>
      </Box>
      {drafting && (
        <MakeDraftDialog
          body={q.data}
          onClose={() => setDrafting(false)}
          onMade={(recipeId, versionId) => {
            setDrafting(false)
            // Back's entry for the dialog comes off first, so the editor isn't popped (gap 16).
            afterBackCloses(() => navigate(`/recipes/${recipeId}/versions/${versionId}`))
          }}
        />
      )}
    </Paper>
  )
}

/** Make a draft recipe from this batch: pick a turn (the last by default). */
function MakeDraftDialog({ body, onClose, onMade }: { body: BatchRecipeBody; onClose: () => void; onMade: (recipeId: number, versionId: number) => void }) {
  const last = body.turns.length ? body.turns[body.turns.length - 1].number : 1
  const [turn, setTurn] = useState(last)
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // Local QA gap 16: phone Back closes the dialog and stays on the batch page.
  usePhoneBackCloses(true, onClose)
  const make = async () => {
    setBusy(true)
    setError(null)
    try {
      const v = await makeBatchDraft(body.batch.id, turn, name.trim() || undefined)
      onMade(v.recipe.id, v.id)
    } catch (err) {
      setError(recipeError(err, parseApiError))
      setBusy(false)
    }
  }
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs" data-testid="batch-make-draft-dialog">
      <DialogTitle>Make a draft recipe from this batch</DialogTitle>
      <DialogContent>
        <Typography variant="body2" sx={{ mb: 2 }}>
          A new draft on the turn&apos;s recipe, with the amounts that turn used (skipped lines left out), not scaled.
        </Typography>
        {body.turns.length > 1 && (
          <TextField select fullWidth size="small" label="Turn" value={turn} onChange={(e) => setTurn(Number(e.target.value))} sx={{ mb: 2 }} slotProps={{ select: { SelectDisplayProps: { 'data-testid': 'batch-make-draft-turn' } as object } }}>
            {body.turns.map((t) => (
              <MenuItem key={t.number} value={t.number}>
                Turn {t.number} · {t.label ?? 'no recipe'}
              </MenuItem>
            ))}
          </TextField>
        )}
        <TextField fullWidth size="small" label="Draft name (optional)" value={name} onChange={(e) => setName(e.target.value)} slotProps={{ htmlInput: { maxLength: 60, 'data-testid': 'batch-make-draft-name' } }} />
        {error && (
          <Alert severity="error" sx={{ mt: 2 }} data-testid="batch-make-draft-error">
            {error}
          </Alert>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" disabled={busy} onClick={() => void make()} data-testid="batch-make-draft-save">
          Make draft
        </Button>
      </DialogActions>
    </Dialog>
  )
}

const statusText: Record<BatchTurnRow['status'], string> = { not_started: 'Not started', in_progress: 'Brewing', finished: 'Finished' }

/** The turns, with a Recipe pick on each not yet started. Row click: the old turn dialog (actuals). */
export function BatchTurnsSection({ batchId, rows, canPick = true, canBrew = true }: { batchId: number; rows: PageTurn[]; canPick?: boolean; canBrew?: boolean }) {
  const q = useBatchRecipeSummary(batchId)
  const qc = useQueryClient()
  const [error, setError] = useState<string | null>(null)
  const [other, setOther] = useState<BatchTurnRow | null>(null)
  if (!q.data) return null
  const { batch, turns, turn_options } = q.data
  const pickable = (t: BatchTurnRow) => canPick && batch.editable && !t.fixed && t.status === 'not_started'
  const pick = async (t: BatchTurnRow, versionId: number | null) => {
    setError(null)
    try {
      await setTurnRecipe(batchId, t.number, versionId, batch.lock_version)
      await qc.invalidateQueries({ queryKey: batchRecipeKey(batchId) })
      void qc.invalidateQueries({ queryKey: ['production'] })
    } catch (err) {
      setError(recipeError(err, parseApiError))
      void q.refetch()
    }
  }
  const own = turn_options.filter((o) => o.own_brand)
  return (
    <>
      <Typography variant="h5" sx={{ mb: 1 }}>
        Turns
      </Typography>
      {error && (
        <Alert severity="error" sx={{ mb: 1 }} onClose={() => setError(null)} data-testid="batch-page-turn-error">
          {error}
        </Alert>
      )}
      <Paper sx={{ border: '1px solid', borderColor: 'divider', mb: 3, overflowX: 'auto' }}>
        {turns.length === 0 ? (
          <Box sx={{ p: 2, display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}>
            <Typography variant="body2" color="text.secondary" data-testid="batch-page-turns-none">
              {batch.part ? 'A split part brews with its parent batch.' : 'The batch gets its turns when it has a recipe.'}
            </Typography>
            {/* D66 L8: a batch with no recipe still brews (readings, no lines). */}
            {!batch.part && (
              <Button size="small" variant="outlined" component={RouterLink} to={`/batches/${batchId}/turns/1`} data-testid="batch-page-turn-brew-1">
                Brew turn 1
              </Button>
            )}
          </Box>
        ) : (
          <Table size="small" data-testid="batch-page-turns">
            <TableHead>
              <TableRow>
                <TableCell>Turn</TableCell>
                <TableCell>Status</TableCell>
                <TableCell sx={{ minWidth: { xs: 120, md: 160 } }}>Recipe</TableCell>
                <TableCell sx={WIDE}>Brew date</TableCell>
                <TableCell sx={WIDE}>Brewer</TableCell>
                <TableCell>OG</TableCell>
                <TableCell>Volume</TableCell>
                <TableCell sx={WIDE}>IBU</TableCell>
                <TableCell />
              </TableRow>
            </TableHead>
            <TableBody>
              {turns.map((t) => {
                const row = rows.find((r) => r.number === t.number)
                return (
                  <TableRow key={t.number} hover data-testid={`batch-page-turn-${t.number}`}>
                    <TableCell sx={{ whiteSpace: { md: 'nowrap' } }}>
                      Turn {t.number}
                      {row?.source_needed && <Chip size="small" color="warning" label="Source needed" sx={{ ml: 1 }} data-testid={`batch-page-turn-source-${t.number}`} />}
                    </TableCell>
                    <TableCell>{statusText[t.status]}</TableCell>
                    <TableCell>
                      {pickable(t) ? (
                        <TurnPick turn={t} batchLabel={batch.recipe_label} options={own} onPick={(v) => void pick(t, v)} onOther={() => setOther(t)} />
                      ) : (
                        <Typography variant="body2" data-testid={`batch-page-turn-recipe-${t.number}`}>
                          {t.label ?? '—'}
                          {t.copied ? ' (own copy)' : ''}
                        </Typography>
                      )}
                    </TableCell>
                    <TableCell sx={WIDE} data-testid={`batch-page-turn-date-${t.number}`}>{row?.brew_date ? dayText(row.brew_date) : '—'}</TableCell>
                    <TableCell sx={WIDE} data-testid={`batch-page-turn-brewer-${t.number}`}>{row?.brewer?.name ?? '—'}</TableCell>
                    <TableCell sx={{ whiteSpace: { md: 'nowrap' } }} data-testid={`batch-page-turn-og-${t.number}`}>
                      {row && row.status !== 'not_started' ? ogText(row.og, row.og_sg, row.og_measured) : '—'}
                    </TableCell>
                    <TableCell sx={{ whiteSpace: 'nowrap' }} data-testid={`batch-page-turn-volume-${t.number}`}>
                      {row && row.status !== 'not_started' ? volumeText(row.volume, row.volume_measured) : '—'}
                    </TableCell>
                    <TableCell sx={WIDE} data-testid={`batch-page-turn-ibu-${t.number}`}>{row ? ibuText(row.ibu) : '—'}</TableCell>
                    {/* D72: the buttons wrap rather than widen the table ("Show Brew Log" clipped at 1366 px). */}
                    <TableCell>
                      {/* D69 6_1 #2: stacked below 900 px, so the tablet (800) shows them whole. */}
                      <Box sx={{ display: 'flex', flexDirection: { xs: 'column', md: 'row' }, flexWrap: 'wrap', gap: 0.5, justifyContent: 'flex-end', alignItems: { xs: 'flex-end', md: 'center' } }}>
                      {/* D66 §5.1: the turn screen. Brew before it starts, Open after. */}
                      {!batch.part && canBrew && (
                        <Button
                          size="small"
                          variant={t.status === 'not_started' ? 'contained' : 'outlined'}
                          component={RouterLink}
                          to={`/batches/${batchId}/turns/${t.number}`}
                          data-testid={`batch-page-turn-brew-${t.number}`}
                        >
                          {t.status === 'not_started' ? 'Brew' : 'Open'}
                        </Button>
                      )}
                      {/* Stop 5 (§10): the turn's Brew Log, filled in from what was recorded;
                          a turn with no recipe has one too, its targets blank (Matt, LEAD 3). */}
                      {!batch.part && (
                        <Button size="small" component={RouterLink} to={`/batches/${batchId}/turns/${t.number}/brew-log`} sx={{ whiteSpace: 'nowrap' }} data-testid={`batch-page-turn-brew-log-${t.number}`}>
                          Show Brew Log
                        </Button>
                      )}
                      </Box>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        )}
      </Paper>
      {other && (
        <OtherRecipesDialog
          options={turn_options.filter((o) => !o.own_brand)}
          onClose={() => setOther(null)}
          onPick={(v) => {
            const t = other
            setOther(null)
            void pick(t, v)
          }}
        />
      )}
    </>
  )
}

const OTHER = 'other'
const BATCH = 'batch'

function TurnPick({ turn, batchLabel, options, onPick, onOther }: { turn: BatchTurnRow; batchLabel: string | null; options: TurnOption[]; onPick: (versionId: number | null) => void; onOther: () => void }) {
  const known = options.some((o) => o.versions.some((v) => v.id === turn.recipe_version_id))
  const value = turn.own_pick ? String(turn.recipe_version_id) : BATCH
  return (
    <TextField
      select
      size="small"
      // D72: a set width (the label ends in "…") so a long recipe name can't widen the Turns table.
      sx={{ width: 240 }}
      value={value}
      onChange={(e) => {
        const v = e.target.value
        if (v === OTHER) return onOther()
        onPick(v === BATCH ? null : Number(v))
      }}
      slotProps={{ select: { SelectDisplayProps: { 'aria-label': `Turn ${turn.number} recipe`, 'data-testid': `batch-page-turn-pick-${turn.number}` } as object } }}
    >
      <MenuItem value={BATCH}>The batch&apos;s recipe{batchLabel ? ` (${batchLabel})` : ''}</MenuItem>
      {turn.own_pick && !known && <MenuItem value={String(turn.recipe_version_id)}>{turn.label}</MenuItem>}
      {options.flatMap((o) => [
        <ListSubheader key={`h-${o.recipe_id}`}>{o.name}</ListSubheader>,
        ...o.versions.map((v) => (
          <MenuItem key={v.id} value={String(v.id)} sx={{ pl: 4 }}>
            {o.name} {v.label}
          </MenuItem>
        )),
      ])}
      <MenuItem value={OTHER} data-testid="batch-page-turn-pick-other">
        Other recipes…
      </MenuItem>
    </TextField>
  )
}

function OtherRecipesDialog({ options, onClose, onPick }: { options: TurnOption[]; onClose: () => void; onPick: (versionId: number) => void }) {
  const [value, setValue] = useState('')
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs" data-testid="batch-other-recipes">
      <DialogTitle>Other recipes</DialogTitle>
      <DialogContent>
        {options.length === 0 ? (
          <Typography variant="body2">No other recipe is in use.</Typography>
        ) : (
          <TextField select fullWidth size="small" label="Recipe and version" value={value} onChange={(e) => setValue(e.target.value)} sx={{ mt: 1 }} slotProps={{ select: { SelectDisplayProps: { 'data-testid': 'batch-other-recipes-pick' } as object } }}>
            {options.flatMap((o) => [
              <ListSubheader key={`h-${o.recipe_id}`}>
                {o.brand} · {o.name}
              </ListSubheader>,
              ...o.versions.map((v) => (
                <MenuItem key={v.id} value={String(v.id)} sx={{ pl: 4 }}>
                  {o.name} {v.label}
                </MenuItem>
              )),
            ])}
          </TextField>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" disabled={!value} onClick={() => onPick(Number(value))} data-testid="batch-other-recipes-use">
          Use
        </Button>
      </DialogActions>
    </Dialog>
  )
}
