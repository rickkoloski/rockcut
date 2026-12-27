import { Box, Button, Typography } from '@mui/material'
import LineRow, { type LineRowMenuItem } from '../../../components/LineRow'
import { PlannedSourceLine } from '../../../components/PlannedSourcePicker'
import type { Layout } from '../../../hooks/useLayout'
import type { FermScreen, FermYeastPitch, FermYeastStep } from '../../../lib/fermentation'
import { dateText } from './fermStages'
import { pitchRow, stepRow, type YeastRow } from './fermYeast'

// D69 Stop 4 (spec §8, decisions 21–26, 37; the mock's Yeast stage): two
// parts. PITCH: the brew-day pitch(es) as recorded (D66 / D72, with the
// planned source), then the Add to pitch rows, each with who, when, the
// device, the source and the amount; + Add to pitch (panel 6). PLUG DUMPS
// AND HARVESTS: one row per step in day order; a plug dump's Check off is a
// plain confirmation (panel 7), a harvest's Harvest… is D64's dialog as it
// is (panel 8); + Plug dump and + Yeast harvest add the step today first
// (decision 37). D72's line row at each width.

export interface YeastHandlers {
  onAddPitch: (() => void) | null
  onCorrectPitch: ((p: FermYeastPitch) => void) | null
  onRemovePitch: ((p: FermYeastPitch) => void) | null
  onLinkPitch: ((p: FermYeastPitch) => void) | null
  onPlugDump: ((s: FermYeastStep) => void) | null
  onHarvest: ((s: FermYeastStep) => void) | null
  onAddPlugDump: (() => void) | null
  onAddHarvest: (() => void) | null
}

const Subhead = ({ children, first }: { children: string; first?: boolean }) => (
  <Typography variant="overline" sx={{ display: 'block', color: 'text.secondary', fontWeight: 700, letterSpacing: '.04em', lineHeight: 1.6, mt: first ? 0 : 1.5 }}>
    {children}
  </Typography>
)

function Row({ row, layout, testId, idle, menu }: { row: YeastRow; layout: Layout; testId: string; idle?: React.ReactNode; menu?: LineRowMenuItem[] | null }) {
  return (
    <LineRow
      testId={testId}
      layout={layout}
      when={row.when}
      name={row.name}
      detail={row.det || null}
      lot={row.lot === '—' ? null : { text: row.lot }}
      amount={row.amt}
      done={
        row.done && row.ok ? (
          // Capped so a long name wraps instead of squeezing the name column (LineRow's status column is auto).
          <Box component="span" sx={{ display: 'inline-block', maxWidth: layout === 'phone' ? 'none' : 260 }}>
            ✓ {row.ok}
          </Box>
        ) : null
      }
      idle={row.done ? null : idle}
      menu={menu ?? null}
    />
  )
}

export default function YeastStage({ screen, layout, handlers }: { screen: FermScreen; layout: Layout; handlers: YeastHandlers }) {
  const yeast = screen.yeast
  if (!yeast) return null
  const brewedOn = screen.batch.brewed_on
  const phone = layout === 'phone'

  const pitchMenu = (p: FermYeastPitch): LineRowMenuItem[] | null => {
    const items: LineRowMenuItem[] = []
    if (p.source_needed && handlers.onLinkPitch) items.push({ label: 'Link a source…', onClick: () => handlers.onLinkPitch!(p), testId: `ferm-yeast-added-${p.id}-link` })
    if (handlers.onCorrectPitch) items.push({ label: 'Change…', onClick: () => handlers.onCorrectPitch!(p), testId: `ferm-yeast-added-${p.id}-change` })
    if (handlers.onRemovePitch) items.push({ label: 'Remove…', onClick: () => handlers.onRemovePitch!(p), danger: true, testId: `ferm-yeast-added-${p.id}-remove` })
    return items.length ? items : null
  }

  const stepIdle = (s: FermYeastStep) => {
    const harvest = s.behavior === 'yeast_harvest'
    const go = harvest ? handlers.onHarvest : handlers.onPlugDump
    if (!go) return null
    return (
      <Button variant="outlined" onClick={() => go(s)} data-testid={`ferm-yeast-step-${s.id}-${harvest ? 'harvest' : 'check-off'}`}>
        {harvest ? 'Harvest…' : 'Check off'}
      </Button>
    )
  }

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }} data-testid="ferm-yeast">
      <Subhead first>PITCH</Subhead>
      {yeast.planned_source && (
        <Box sx={{ px: 0.5 }} data-testid="ferm-yeast-planned">
          <PlannedSourceLine planned={yeast.planned_source} onChange={null} testId="ferm-yeast-planned-source" />
        </Box>
      )}
      {yeast.pitches.length === 0 && yeast.added.length === 0 && (
        <Typography variant="body2" color="text.secondary" sx={{ px: 0.5 }} data-testid="ferm-yeast-none">
          Nothing pitched yet.
        </Typography>
      )}
      {yeast.pitches.map((p) => (
        <Row key={`p${p.id}`} row={pitchRow(p, brewedOn, false)} layout={layout} testId={`ferm-yeast-pitch-${p.id}`} />
      ))}
      {yeast.added.map((p) => (
        <Row key={`a${p.id}`} row={pitchRow(p, brewedOn, true)} layout={layout} testId={`ferm-yeast-added-${p.id}`} menu={pitchMenu(p)} />
      ))}
      {handlers.onAddPitch && (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', mt: 0.5 }}>
          <Button variant="outlined" sx={{ borderStyle: 'dashed' }} onClick={handlers.onAddPitch} data-testid="ferm-yeast-add-pitch">
            + Add to pitch
          </Button>
          {!phone && (
            <Typography variant="caption" color="text.secondary">
              Opens the Pitch form, dated today; any brink or lot.
            </Typography>
          )}
        </Box>
      )}

      <Subhead>PLUG DUMPS AND HARVESTS</Subhead>
      {yeast.steps.length === 0 && (
        <Typography variant="body2" color="text.secondary" sx={{ px: 0.5 }} data-testid="ferm-yeast-no-steps">
          No plug dump or harvest on the Gantt.
        </Typography>
      )}
      {yeast.steps.map((s) => (
        <Row key={s.id} row={stepRow(s, dateText)} layout={layout} testId={`ferm-yeast-step-${s.id}`} idle={stepIdle(s)} />
      ))}
      {(handlers.onAddPlugDump || handlers.onAddHarvest) && (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', mt: 0.5 }}>
          {handlers.onAddPlugDump && yeast.types.plug_dump != null && (
            <Button variant="outlined" sx={{ borderStyle: 'dashed' }} onClick={handlers.onAddPlugDump} data-testid="ferm-yeast-add-plug-dump">
              + Plug dump
            </Button>
          )}
          {handlers.onAddHarvest && yeast.types.yeast_harvest != null && (
            <Button variant="outlined" sx={{ borderStyle: 'dashed' }} onClick={handlers.onAddHarvest} data-testid="ferm-yeast-add-harvest">
              + Yeast harvest
            </Button>
          )}
          {!phone && (
            <Typography variant="caption" color="text.secondary">
              Each adds a step to the batch on the Gantt (today, editable), then records it.
            </Typography>
          )}
        </Box>
      )}
    </Box>
  )
}
