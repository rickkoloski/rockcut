import type { ReactNode } from 'react'
import { Box, ButtonBase, Paper, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import { platoText, sgText } from '../../../lib/gravity'
import type { TurnTargets } from '../../../lib/brewDay'
import { bbl, dash, figures, ibuText, pct, projectionsText, srmText } from './targetsText'

// D72 Stop 1 (spec §4.2, decision 9): the targets table under the header,
// collapsible ("Targets" with a caret). Rows Brand target (ABV, IBU and SRM
// only), Recipe expected, and Current turn (what's recorded so far → the
// projection with the recipe's values for the rest, and how far from the
// recipe); columns OG, ABV, IBU, SRM and volume into the fermenter. On a
// phone it turns sideways (rows OG, ABV, IBU, SRM, Into FV; columns Brand,
// Recipe, This turn). Closed, one line of the current turn's projections.
// The numbers are the targets bar's (D66 §5.5): no new math, only the
// differences from the recipe.

function Cell({ recorded, projected, offBy, testId }: { recorded?: string; projected: ReactNode; offBy?: { text: string; warn: boolean } | null; testId?: string }) {
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: '1px' }} data-testid={testId}>
      {recorded && (
        <Typography variant="caption" color="text.secondary">
          {recorded}
        </Typography>
      )}
      <Typography variant="body2" sx={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
        → {projected}
      </Typography>
      {offBy && (
        <Typography variant="caption" sx={{ fontWeight: 600 }} color={offBy.warn ? 'warning.main' : 'success.main'}>
          {offBy.text}
        </Typography>
      )}
    </Box>
  )
}

const plain = (v: string, testId?: string) => (
  <Typography variant="body2" sx={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums' }} color={v === dash ? 'text.secondary' : undefined} data-testid={testId}>
    {v}
  </Typography>
)

function Wide({ t, brand, recipe }: { t: TurnTargets; brand: string | null; recipe: string | null }) {
  const f = figures(t)
  const head = (text: string, width: string) => (
    <TableCell component="th" scope="col" sx={{ width, fontSize: 12, fontWeight: 600, color: 'text.secondary', py: 0.5 }}>
      {text}
    </TableCell>
  )
  const rowHead = (title: string, sub: string | null) => (
    <TableCell component="th" scope="row" sx={{ fontWeight: 700, verticalAlign: 'top' }}>
      {title}
      {sub && (
        <Typography variant="caption" color="text.secondary" component="div">
          {sub}
        </Typography>
      )}
    </TableCell>
  )
  return (
    <Box sx={{ overflowX: 'auto' }}>
      <Table size="small" sx={{ '& td, & th': { verticalAlign: 'top' } }} data-testid="turn-targets-table">
        <TableHead>
          <TableRow>
            {head('', '16%')}
            {head('OG', '18%')}
            {head('ABV', '14%')}
            {head('IBU', '16%')}
            {head('SRM', '14%')}
            {head('Volume into fermenter', '22%')}
          </TableRow>
        </TableHead>
        <TableBody>
          <TableRow data-testid="turn-targets-brand">
            {rowHead('Brand target', brand)}
            <TableCell>{plain(dash)}</TableCell>
            <TableCell>{plain(pct(t.brand?.abv))}</TableCell>
            <TableCell>{plain(ibuText(t.brand?.ibu ?? t.ibu_target))}</TableCell>
            <TableCell>{plain(srmText(t.brand?.srm ?? t.srm_target))}</TableCell>
            <TableCell>{plain(dash)}</TableCell>
          </TableRow>
          <TableRow data-testid="turn-targets-recipe">
            {rowHead('Recipe expected', recipe)}
            <TableCell>{plain(`${platoText(t.og)} (${sgText(t.og_sg)})`, 'turn-targets-og')}</TableCell>
            <TableCell>{plain(pct(t.recipe?.abv))}</TableCell>
            <TableCell>{plain(ibuText(t.ibu_recipe))}</TableCell>
            <TableCell>{plain(srmText(t.recipe?.srm))}</TableCell>
            <TableCell>{plain(bbl(t.volume_target))}</TableCell>
          </TableRow>
          <TableRow sx={{ bgcolor: 'action.hover' }} data-testid="turn-targets-current">
            {rowHead('Current turn', 'recorded → projected')}
            <TableCell>
              <Cell recorded={f.og.recorded} projected={f.og.projected} offBy={f.og.off} testId="turn-targets-expected-og" />
            </TableCell>
            <TableCell>
              <Cell recorded={f.abv.recorded} projected={f.abv.projected} offBy={f.abv.off} testId="turn-targets-abv" />
            </TableCell>
            <TableCell>
              <Cell recorded={f.ibu.recorded} projected={f.ibu.projected} offBy={f.ibu.off} testId="turn-targets-ibu" />
            </TableCell>
            <TableCell>
              <Cell recorded={f.srm.recorded} projected={f.srm.projected} testId="turn-targets-srm" />
            </TableCell>
            <TableCell>
              <Cell recorded={f.vol.recorded} projected={f.vol.projected} testId="turn-targets-volume" />
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </Box>
  )
}

function Sideways({ t }: { t: TurnTargets }) {
  const f = figures(t)
  const rows: { key: string; label: string; brand: string; recipe: string; turn: string; note?: { text: string; warn: boolean } | null; testId: string }[] = [
    { key: 'og', label: 'OG', brand: dash, recipe: platoText(t.og), turn: platoText(t.expected_og), note: f.og.off, testId: 'turn-targets-expected-og' },
    { key: 'abv', label: 'ABV', brand: pct(t.brand?.abv), recipe: pct(t.recipe?.abv), turn: f.abv.projected, note: f.abv.off, testId: 'turn-targets-abv' },
    { key: 'ibu', label: 'IBU', brand: ibuText(t.brand?.ibu ?? t.ibu_target), recipe: ibuText(t.ibu_recipe), turn: f.ibu.projected, note: f.ibu.off, testId: 'turn-targets-ibu' },
    { key: 'srm', label: 'SRM', brand: srmText(t.brand?.srm ?? t.srm_target), recipe: srmText(t.recipe?.srm), turn: f.srm.projected, testId: 'turn-targets-srm' },
    { key: 'vol', label: 'Into FV', brand: dash, recipe: bbl(t.volume_target), turn: f.vol.projected, testId: 'turn-targets-volume' },
  ]
  return (
    <Table size="small" sx={{ '& td, & th': { px: 0.75, py: 0.5, fontSize: 12, verticalAlign: 'top' } }} data-testid="turn-targets-table">
      <TableHead>
        <TableRow>
          <TableCell sx={{ width: '22%' }} />
          <TableCell sx={{ width: '20%', color: 'text.secondary' }}>Brand</TableCell>
          <TableCell sx={{ width: '26%', color: 'text.secondary' }}>Recipe</TableCell>
          <TableCell sx={{ width: '32%', color: 'text.secondary', bgcolor: 'action.hover' }}>This turn</TableCell>
        </TableRow>
      </TableHead>
      <TableBody>
        {rows.map((r) => (
          <TableRow key={r.key} data-testid={`turn-targets-row-${r.key}`}>
            <TableCell component="th" scope="row" sx={{ fontWeight: 700 }}>
              {r.label}
            </TableCell>
            <TableCell sx={{ color: r.brand === dash ? 'text.secondary' : undefined }}>{r.brand}</TableCell>
            <TableCell data-testid={r.key === 'og' ? 'turn-targets-og' : undefined}>{r.recipe}</TableCell>
            <TableCell sx={{ bgcolor: 'action.hover' }} data-testid={r.testId}>
              <b>→ {r.turn}</b>
              {r.note && (
                <Box sx={{ fontWeight: 600, color: r.note.warn ? 'warning.main' : 'success.main' }}>{r.note.text.replace(' recipe', '')}</Box>
              )}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

/** The Targets caret and, open, the table. `form`: wide (desktop, tablet) or sideways (phone). */
export default function TargetsTable({
  targets,
  recipeLess,
  open,
  onToggle,
  form,
  brand,
  recipe,
  bare = false,
  pitch = null,
  touch = false,
}: {
  targets: TurnTargets | null
  recipeLess: boolean
  open: boolean
  onToggle: () => void
  form: 'wide' | 'sideways'
  brand: string | null
  recipe: string | null
  /** The phone header's own Targets button already shows the caret and the line: only the table. */
  bare?: boolean
  /** D72 Stop 4 (§7.2): the one pitch weight ("To pitch: 36.5 lb from YB2"), under the table. */
  pitch?: string | null
  /** Stop 6a gap 4 (decision 37): the tablet's 48 px touch size for the caret. */
  touch?: boolean
}) {
  if (!targets) {
    return (
      <Paper variant="outlined" sx={{ p: 1.5, color: 'text.secondary' }} data-testid="turn-targets">
        <Typography variant="body2">{recipeLess ? 'No recipe on this turn, so there are no targets. Readings are kept as entered.' : 'No targets yet.'}</Typography>
      </Paper>
    )
  }
  const table = (
    <>
      {form === 'wide' ? <Wide t={targets} brand={brand} recipe={recipe} /> : <Sideways t={targets} />}
      {pitch && (
        <Typography variant="body2" sx={{ mt: 0.5, px: form === 'wide' ? 2 : 0.75, fontSize: form === 'wide' ? undefined : 12, overflowWrap: 'anywhere' }} data-testid="turn-targets-pitch">
          {pitch}
        </Typography>
      )}
    </>
  )
  if (bare) return open ? <Box data-testid="turn-targets">{table}</Box> : null
  return (
    <Box data-testid="turn-targets" data-open={open ? 'true' : 'false'}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
        <ButtonBase onClick={onToggle} aria-expanded={open} data-testid="turn-targets-toggle" sx={{ minHeight: touch ? 48 : 32, gap: 0.5, fontWeight: 700, fontSize: 13, borderRadius: 1, pr: 0.5 }}>
          <ChevronRightIcon aria-hidden fontSize="small" sx={{ color: 'text.secondary', transform: open ? 'rotate(90deg)' : 'none' }} />
          Targets
        </ButtonBase>
        {!open && (
          <Typography variant="body2" color="text.secondary" data-testid="turn-targets-line">
            {projectionsText(targets)}
          </Typography>
        )}
      </Box>
      {open && table}
    </Box>
  )
}
