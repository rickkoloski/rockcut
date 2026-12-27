import type { ReactNode } from 'react'
import { Box, Typography } from '@mui/material'
import { STEP_TYPES, stepLabel, type Step, type Version } from '../../lib/recipes'
import { fmtEfficiency, fmtPlain, fmtVolume } from '../../lib/recipeFormat'
import { RULES, type NumberRule } from '../../lib/cellRules'
import { SelectCell, Shown, TextCell } from './cells'
import RecipeGrid from './RecipeGrid'
import Fold from './Fold'

// D68 §2.13–2.14, §2.19, §2.24–2.26 (Stop 3): the top bar, three tables
// that fold as one: Volumes (worked backward from the yield; cooling
// shrinkage shown, the cold knockout not), Process values (evaporation is
// the settings', shown, not editable) and Mash (rests, mash steps, vorlauf,
// lauter in any order). Folded: "Volumes, process values, and mash" and a
// one-line summary.

interface Props {
  version: Version
  readOnly: boolean
  /** D66 Stop 5: the batch's own mash steps are editable while its values aren't (default: readOnly). */
  stepsReadOnly?: boolean
  open: boolean
  onToggle: () => void
  /** `cell`: the cell it came from and what was typed (Stop 7 gaps 4, 13). */
  setValue: (attrs: Record<string, unknown>, cell?: { key: string; text: string }) => void
  step: {
    add: (attrs: Record<string, unknown>) => void
    update: (s: Step, attrs: Record<string, unknown>, cell?: { key: string; text: string }) => void
    remove: (s: Step) => void
    order: (ids: number[]) => Promise<unknown>
  }
}

// Stop 7 gap 4: each value checked as the API checks it (`Recipes.Version`).
const VALUE_RULES: Partial<Record<keyof Version, NumberRule>> = {
  target_yield_bbl: RULES.yield,
  fermenter_loss_bbl: RULES.loss,
  water_to_fermenter_bbl: RULES.loss,
  kettle_loss_bbl: RULES.loss,
  mash_efficiency_pct: RULES.efficiency,
  boil_min: RULES.boil,
  knockout_temp_f: RULES.temp,
  ferm_temp_f: RULES.temp,
  whirlpool_min: RULES.restMin,
  hop_stand_min: RULES.restMin,
}

/** "68 · Ale": the value in effect and where it comes from (calc's `inherited`). */
const inheritedText = (value: number | string | null | undefined, from: string | null | undefined) => (value == null || !from ? undefined : `${fmtPlain(value)} · ${from}`)

function Row({ label, children, testId }: { label: string; children: ReactNode; testId: string }) {
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 96px', alignItems: 'center', borderBottom: '1px solid', borderColor: 'divider', minHeight: 32 }} data-testid={testId}>
      <Typography variant="body2" sx={{ px: 1 }}>
        {label}
      </Typography>
      {children}
    </Box>
  )
}

export default function TopBar({ version: v, readOnly, stepsReadOnly, open, onToggle, setValue, step }: Props) {
  const stepsRO = stepsReadOnly ?? readOnly
  const c = v.calc
  const mash = v.steps.filter((s) => !s.kept)

  // Stop 4 carry-in a: a value the version doesn't set shows the one in
  // effect, greyed, with where it comes from ("68 · Ale", "20 · settings").
  const editable = (field: keyof Version, label: string, shown: string, inherited?: string) => (
    <Row label={label} testId={`value-${String(field)}`}>
      {readOnly ? (
        v[field] == null && inherited ? (
          <Shown text={inherited} align="right" muted testId={`value-${String(field)}-input`} />
        ) : (
          <Shown text={shown} align="right" testId={`value-${String(field)}-input`} />
        )
      ) : (
        <TextCell
          value={v[field] == null ? '' : shown}
          placeholder={inherited}
          onCommit={(text) => setValue({ [field]: text === '' ? null : text }, { key: `value-${String(field)}-input`, text })}
          testId={`value-${String(field)}-input`}
          label={label}
          align="right"
          inputMode="decimal"
          rule={VALUE_RULES[field]}
        />
      )}
    </Row>
  )
  const computed = (key: string, label: string, shown: string) => (
    <Row label={label} testId={`value-${key}`}>
      <Shown text={shown} align="right" testId={`value-${key}-shown`} />
    </Row>
  )

  const summary = [
    `${fmtVolume(c.volumes.target_yield)} bbl`,
    `${fmtVolume(c.volumes.end_of_boil)} bbl hot`,
    `${fmtEfficiency(v.mash_efficiency_pct)}%`,
    `${v.boil_min} min boil`,
    mash.length ? `mash ${mash.map((s) => `${stepLabel(s.type)}${s.minutes ? ` ${Number(s.minutes)}` : ''}`).join(', ')}` : 'no mash steps',
  ].join(' · ')

  const heading = (text: string) => (
    <Typography variant="subtitle2" sx={{ px: 1, py: 0.5, bgcolor: 'action.hover' }}>
      {text}
    </Typography>
  )

  return (
    <Fold title={open ? 'Volumes, process values, and mash' : 'Volumes, process values, and mash'} summary={summary} open={open} onToggle={onToggle} testId="recipe-topbar">
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr 2fr' }, gap: 0, '& > *': { borderRight: { md: '1px solid' }, borderColor: 'divider' } }}>
        <Box data-testid="recipe-volumes">
          {heading('Volumes')}
          {editable('target_yield_bbl', 'Target yield (bbl)', fmtVolume(v.target_yield_bbl))}
          {editable('fermenter_loss_bbl', 'Fermenter loss (bbl)', fmtVolume(v.fermenter_loss_bbl))}
          {editable('water_to_fermenter_bbl', 'Water to fermenter (bbl)', fmtVolume(v.water_to_fermenter_bbl))}
          {computed('wort_to_fermenter', 'Wort to fermenter (bbl)', fmtVolume(c.volumes.wort_to_fermenter))}
          {editable('kettle_loss_bbl', 'Kettle loss (bbl)', fmtVolume(v.kettle_loss_bbl))}
          {computed('shrinkage', 'Cooling shrinkage (bbl)', fmtVolume(c.volumes.shrinkage))}
          {computed('end_of_boil', 'End of boil, hot (bbl)', fmtVolume(c.volumes.end_of_boil))}
          {computed('preboil', 'Preboil, hot (bbl)', fmtVolume(c.volumes.preboil))}
        </Box>
        <Box data-testid="recipe-process">
          {heading('Process values')}
          {editable('mash_efficiency_pct', 'Mash efficiency (%)', fmtEfficiency(v.mash_efficiency_pct))}
          {computed('evaporation', 'Evaporation (bbl/hr)', fmtVolume(c.volumes.evaporation_bbl_per_hr))}
          {editable('boil_min', 'Boil time (min)', String(v.boil_min))}
          {editable('knockout_temp_f', 'Knockout temp (°F)', v.knockout_temp_f ?? '', inheritedText(c.knockout_temp_f, c.inherited?.knockout_temp_f))}
          {editable('ferm_temp_f', 'Fermentation temp (°F)', v.ferm_temp_f ?? '')}
          {editable('whirlpool_min', 'Whirlpool rest (min)', v.whirlpool_min == null ? '' : String(v.whirlpool_min), inheritedText(c.whirlpool_rest_min, c.inherited?.whirlpool_min))}
          {editable('hop_stand_min', 'Hop stand rest (min)', v.hop_stand_min == null ? '' : String(v.hop_stand_min), inheritedText(c.hop_stand_rest_min, c.inherited?.hop_stand_min))}
        </Box>
        <Box data-testid="recipe-mash" sx={{ minWidth: 0 }}>
          {heading('Mash')}
          <RecipeGrid<Step>
            testId="mash"
            rows={mash}
            readOnly={stepsRO}
            label={(s) => stepLabel(s.type)}
            onReorder={step.order}
            onRemove={step.remove}
            columns={[
              {
                key: 'type',
                header: 'Step',
                width: 'minmax(130px, 1.5fr)',
                cell: (s) =>
                  stepsRO ? (
                    <Shown text={stepLabel(s.type)} testId={`mash-${s.id}-type`} />
                  ) : (
                    <SelectCell value={s.type} options={STEP_TYPES} onChange={(type) => step.update(s, { type }, { key: `mash-${s.id}-type`, text: type })} testId={`mash-${s.id}-type`} label={`Step, ${stepLabel(s.type)}`} />
                  ),
                empty: () => <SelectCell value={null} blank="Add mash step" options={STEP_TYPES} onChange={(type) => type && step.add({ type })} testId="mash-new-type" label="Add mash step" />,
              },
              ...(['temp_f', 'minutes'] as const).map((field) => ({
                key: field,
                header: field === 'temp_f' ? '°F' : 'Min',
                width: '72px',
                align: 'right' as const,
                cell: (s: Step) =>
                  stepsRO ? (
                    <Shown text={s[field] ?? ''} align="right" testId={`mash-${s.id}-${field}`} />
                  ) : (
                    <TextCell
                      value={s[field] ?? ''}
                      onCommit={(text) => step.update(s, { [field]: text === '' ? null : text }, { key: `mash-${s.id}-${field}`, text })}
                      testId={`mash-${s.id}-${field}`}
                      label={`${field === 'temp_f' ? 'Temperature' : 'Minutes'}, ${stepLabel(s.type)}`}
                      align="right"
                      inputMode="decimal"
                      rule={field === 'temp_f' ? RULES.stepTemp : RULES.minutes}
                    />
                  ),
              })),
              {
                key: 'note',
                header: 'Note',
                width: 'minmax(100px, 1fr)',
                cell: (s) =>
                  stepsRO ? (
                    <Shown text={s.note} testId={`mash-${s.id}-note`} />
                  ) : (
                    <TextCell value={s.note ?? ''} onCommit={(text) => step.update(s, { note: text || null })} testId={`mash-${s.id}-note`} label={`Note, ${stepLabel(s.type)}`} />
                  ),
              },
            ]}
          />
        </Box>
      </Box>
    </Fold>
  )
}
