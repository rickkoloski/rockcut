import { useEffect, useRef, useState } from 'react'
import { Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, Divider, IconButton, MenuItem, TextField, Tooltip, Typography } from '@mui/material'
import { Add, CallSplit, DeleteOutline, EditNote, NoteAddOutlined } from '@mui/icons-material'
import ConfirmDialog from '../../../components/ConfirmDialog'
import { usePhoneBackCloses } from '../../../hooks/useBackCloses'
import { useApiQuery } from '../../../hooks/useApiQuery'
import { buildParts, dayLabel, daysBetween, dotState, firstBrew, SPLIT_LOCKED, splitLocked, treeRefusal } from '../../../lib/gantt'
import {
  plainBatchNumber,
  prodPath,
  TEMPLATES_KEY,
  vesselLabel,
  type Flag,
  type Person,
  type Phase,
  type SchedBatch,
  type SchedStep,
  type StepType,
  type Tank,
  type TemplateSummary,
} from '../../../lib/production'
import type { Brand } from '../../../lib/types'
import { AddRampDialog, AddStepDialog, AddTransferDialog, SplitDialog } from './BatchChangeDialogs'
import { removeMessage, removeQuestion, removable, brandChangedText } from './scheduleText'
import ErrorAlert from '../ErrorAlert'
import { FlagRow } from './FlagsDialog'
import { FlagErrorContext } from './flagFixContext'
import TankSelect from './TankSelect'
import { dayN } from './scheduleText'
import { stepResultText } from '../../../lib/testResults'
import { useFlows } from './flowsContext'
import DateField from '../DateField'
import { BatchHistory, BatchRecipeSection } from './BatchRecipeSection'
import { useBatchSave, type BatchSave } from './batchSave'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import useIsDevice from '../../../hooks/useIsDevice'
import PlannedSourcePicker, { PlannedSourceLine } from '../../../components/PlannedSourcePicker'
import { markDeleted } from '../../../lib/deletedRows'
import { dropWhenLeft } from '../../../lib/dropWhenLeft'
import { BatchNeedSection } from './BatchNeedSection'
import { Link as RouterLink } from 'react-router-dom'
import { brewOffered, getPitchSources, pitchSourcesKey } from '../../../lib/brewDay'
import useOpenBrew from '../../../hooks/useOpenBrew'

interface Props {
  batch: SchedBatch
  tanks: Tank[]
  flags: Flag[]
  today: string
  /** D48: for Add step…, Add a ramp… and Add transfer / filter…. */
  types: StepType[]
  phases: Phase[]
  brewers: Person[]
  /** D48: its split parts (on the schedule now). */
  parts?: SchedBatch[]
  /** Every batch on the schedule: a split's parent and parts, for the tank pickers (fix cycle 4). */
  batches?: SchedBatch[]
  /** Scroll to the flags (opened from a bar's badge). */
  focusFlags?: boolean
  /** D67 Stop 5: opened from a flag's fix button: the Recipe picker or Turns, scrolled to and focused. */
  focus?: 'recipe' | 'turns'
  onOpenStep: (step: SchedStep) => void
  onClose: () => void
}

/** A step's name without its addition ("Dry hop - #2" → "Dry hop"): the part that stays. */
const fixedName = (s: SchedStep) => (s.detail && s.name.endsWith(` - ${s.detail}`) ? s.name.slice(0, -(s.detail.length + 3)) : s.name)

/** One step in the batch dialog: date (a change runs the move prompt), the addition to its name, Set temp's temperature, a note button, done or late. */
function StepLine({
  step,
  batch,
  tanks,
  today,
  onOpenStep,
}: {
  step: SchedStep
  batch: SchedBatch
  tanks: Tank[]
  today: string
  onOpenStep: (s: SchedStep) => void
}) {
  const flows = useFlows()
  const [detail, setDetail] = useState(step.detail ?? '')
  const [temp, setTemp] = useState(step.temperature != null ? String(step.temperature) : '')
  const state = dotState(step, today, buildParts(batch).find((p) => p.stranded.has(step.id)))
  const done = !!step.done_on
  const patch = (body: Record<string, unknown>) => flows.write((a) => a.patch(prodPath('steps', step.id), body), 'Saved.')
  const [removing, setRemoving] = useState(false)
  const [removeError, setRemoveError] = useState<string | null>(null)

  return (
    <Box
      sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr auto', sm: '150px 56px minmax(0, 1fr) auto' }, gap: 1, alignItems: 'center', py: 0.5 }}
      data-testid={`batch-step-${step.id}`}
    >
      <DateField
        size="small"
        value={step.due_on}
        disabled={done}
        onCommit={(d) => flows.moveSteps([step.id], daysBetween(step.due_on, d))}
        slotProps={{ htmlInput: { 'aria-label': `${step.name} date`, 'data-testid': `batch-step-date-${step.id}` } }}
      />
      <Typography variant="caption" color="text.secondary" sx={{ display: { xs: 'none', sm: 'block' } }}>
        {dayN(step, batch)}
      </Typography>
      <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', minWidth: 0, gridColumn: { xs: '1 / -1', sm: 'auto' }, flexWrap: 'wrap' }}>
        {/* D56 §3.6 (5211): the name opens the step dialog, so a step off the task list stays reachable. */}
        <Typography
          variant="body2"
          component="button"
          type="button"
          onClick={() => onOpenStep(step)}
          sx={{
            font: 'inherit',
            fontSize: 14,
            fontWeight: step.marker ? 400 : 600,
            fontStyle: step.marker ? 'italic' : 'normal',
            border: 0,
            p: 0,
            bgcolor: 'transparent',
            color: 'text.primary',
            textAlign: 'left',
            cursor: 'pointer',
            '&:hover': { textDecoration: 'underline' },
          }}
          data-testid={`batch-step-name-${step.id}`}
        >
          {fixedName(step)}
        </Typography>
        {!step.marker && (
          <TextField
            size="small"
            placeholder="add to name"
            value={detail}
            onChange={(e) => setDetail(e.target.value)}
            onBlur={() => (detail.trim() || null) !== step.detail && patch({ detail: detail.trim() || null })}
            sx={{ width: 120 }}
            slotProps={{ htmlInput: { maxLength: 40, 'aria-label': `Add to the name of ${step.name}`, 'data-testid': `batch-step-detail-${step.id}` } }}
          />
        )}
        {step.behavior === 'set_temp' && (
          <TextField
            size="small"
            type="number"
            value={temp}
            onChange={(e) => setTemp(e.target.value)}
            onBlur={() => temp !== '' && Number(temp) !== step.temperature && patch({ temperature: Number(temp) })}
            sx={{ width: 80 }}
            slotProps={{ htmlInput: { min: 28, max: 80, 'aria-label': `${step.name} temperature`, 'data-testid': `batch-step-temp-${step.id}` } }}
          />
        )}
      </Box>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, justifyContent: 'flex-end' }}>
        <Button
          size="small"
          startIcon={step.notes ? <EditNote /> : <NoteAddOutlined />}
          onClick={() => onOpenStep(step)}
          data-testid={`batch-step-note-${step.id}`}
          sx={{ whiteSpace: 'nowrap' }}
        >
          {step.notes ? 'Note ✎' : '+ Note'}
        </Button>
        {step.added && <Chip size="small" label="Added" variant="outlined" data-testid={`batch-step-added-${step.id}`} />}
        {state === 'done' && <Chip size="small" label="✓ done" color="primary" variant="outlined" />}
        {/* D56 §3.2: a done test's result, worded as in the step dialog. */}
        {done && stepResultText(step, batch.steps) && (
          <Chip
            size="small"
            label={stepResultText(step, batch.steps)}
            color={step.result === 'fail' ? 'error' : 'success'}
            variant="outlined"
            data-testid={`batch-step-result-${step.id}`}
          />
        )}
        {state === 'late' && <Chip size="small" label="late" color="error" variant="outlined" />}
        {state === 'stranded' && <Chip size="small" label="after the tank was emptied" color="error" variant="outlined" data-testid={`batch-step-stranded-${step.id}`} />}
        {removable(step) && (
          <Tooltip title="Remove step">
            <IconButton size="small" aria-label={`Remove ${step.name}`} onClick={() => setRemoving(true)} data-testid={`batch-step-remove-${step.id}`}>
              <DeleteOutline fontSize="small" />
            </IconButton>
          </Tooltip>
        )}
      </Box>
      {removeError && (
        <Typography variant="caption" color="error" role="alert" sx={{ gridColumn: '1 / -1' }}>
          {removeError}
        </Typography>
      )}
      <ConfirmDialog
        open={removing}
        onClose={() => setRemoving(false)}
        onConfirm={async () => {
          setRemoving(false)
          const r = await flows.write((a) => a.delete(prodPath('steps', step.id)), removeMessage(step, batch, tanks))
          setRemoveError(r.ok ? null : r.error)
        }}
        title="Remove step"
        message={removeQuestion(step, batch, tanks)}
        confirmLabel="Remove"
      />
    </Box>
  )
}

/**
 * D48: a planned batch's brand and template (a new template rebuilds the steps; added ones are kept).
 * Read-only on a split parent and its parts, like the tanks and volume (DEV QA Y3).
 */
function BrandTemplate({ batch, locked, run, save }: { batch: SchedBatch; locked: boolean; run: (call: () => Promise<{ ok: boolean; error?: string }>) => Promise<boolean>; save: BatchSave }) {
  const brands = (useApiQuery<Brand[]>(['brands'], '/api/brands').data ?? []).filter((b) => b.status !== 'retired' || b.id === batch.brand_id).sort((a, b) => a.name.localeCompare(b.name))
  const templates = (useApiQuery<TemplateSummary[]>(TEMPLATES_KEY, prodPath('templates')).data ?? []).filter((t) => !t.retired_at || t.id === batch.template_id)
  const [template, setTemplate] = useState<TemplateSummary | null>(null)
  type Changed = { message?: string }

  return (
    <>
      <TextField
        select
        size="small"
        label="Brand"
        value={brands.some((b) => b.id === batch.brand_id) ? batch.brand_id : ''}
        onChange={(e) =>
          run(() =>
            save<Changed>({ brand_id: Number(e.target.value) }, (d) => brandChangedText(batch, d.batches?.[0])),
          )
        }
        disabled={locked}
        helperText={locked ? SPLIT_LOCKED : undefined}
        slotProps={{ select: { SelectDisplayProps: { 'data-testid': 'batch-brand' } as object } }}
      >
        {brands.map((b) => (
          <MenuItem key={b.id} value={b.id} data-testid={`batch-brand-${b.id}`}>
            {b.name}
          </MenuItem>
        ))}
      </TextField>
      <TextField
        select
        size="small"
        label="Template"
        value={templates.some((t) => t.id === batch.template_id) ? batch.template_id : ''}
        onChange={(e) => setTemplate(templates.find((t) => t.id === Number(e.target.value)) ?? null)}
        disabled={locked}
        helperText={locked ? SPLIT_LOCKED : undefined}
        slotProps={{ select: { SelectDisplayProps: { 'data-testid': 'batch-template' } as object } }}
      >
        {templates.map((t) => (
          <MenuItem key={t.id} value={t.id} disabled={t.issues.length > 0} data-testid={`batch-template-${t.id}`}>
            {t.name}
            {t.issues.length ? ' (incomplete)' : ''}
          </MenuItem>
        ))}
      </TextField>
      <ConfirmDialog
        open={!!template}
        onClose={() => setTemplate(null)}
        onConfirm={async () => {
          const t = template!
          setTemplate(null)
          await run(() => save<Changed>({ template_id: t.id }, (d) => d.message ?? `Now ${t.name}.`))
        }}
        title="Change template"
        message={`Rebuild ${batch.label}’s steps from ${template?.name ?? ''}, from the same brew day? Steps you added are kept; added transfers are dropped.`}
        confirmLabel="Change template"
        confirmColor="primary"
      />
    </>
  )
}

/**
 * D47 §3.5 the batch dialog (a bar): number (P-number while planned), a tank
 * per vessel, volume, its flags with sign-off, every step in date order,
 * and Delete planned batch. D48: Add step…, Add a ramp…, Add transfer /
 * filter…, Remove on each unfinished step, "Added" chips, and a planned
 * batch's brand and template. D49 §3.12b: Schedule this batch on a
 * pencilled one; Pencil in on a scheduled planned one while nothing in its
 * split is done.
 */
/**
 * D72 Stop 4 (§7.1, §11): "Planned pitch source" in the batch dialog, through
 * the one picker; saved with the batch dialog's write (its `lock_version`).
 * The brewhouse device sees it and changes it on the turn screen only.
 */
function PlannedSourceField({ batch, run, save }: { batch: SchedBatch; run: (call: () => Promise<{ ok: boolean; error?: string }>) => Promise<boolean>; save: BatchSave }) {
  const isDevice = useIsDevice()
  const qc = useQueryClient()
  const q = useQuery({ queryKey: pitchSourcesKey(batch.id), queryFn: () => getPitchSources(batch.id) })
  const [picking, setPicking] = useState(false)
  return (
    <Box sx={{ gridColumn: '1 / -1', minWidth: 0 }} data-testid="batch-planned-source">
      <Typography variant="caption" color="text.secondary" component="div">
        Planned pitch source
      </Typography>
      {/* Stop 5 (lead decision 4): the field is two lines tall while loading and once loaded (the
          detail stays on one line, the whole of it in a tooltip), so nothing under it moves. */}
      {q.data ? (
        <>
          <PlannedSourceLine planned={q.data.planned} onChange={isDevice ? null : () => setPicking(true)} testId="batch-dialog-planned-source" />
          <Tooltip title={q.data.planned.detail || ''} enterTouchDelay={0} placement="bottom-start">
            <Typography variant="caption" color="text.secondary" component="div" noWrap data-testid="batch-dialog-planned-detail">
              {q.data.planned.detail || '\u00a0'}
            </Typography>
          </Tooltip>
        </>
      ) : (
        <Box data-testid="batch-dialog-planned-loading" aria-busy="true">
          <Typography variant="body2" color="text.secondary">
            …
          </Typography>
          <Typography variant="caption" component="div">
            {'\u00a0'}
          </Typography>
        </Box>
      )}
      {picking && (
        <PlannedSourcePicker
          batchId={batch.id}
          current={q.data?.planned.key ?? null}
          onClose={() => setPicking(false)}
          onPick={async (key) => {
            let refusal: string | null = null
            await run(async () => {
              const r = await save({ planned_pitch_source: key }, 'Planned pitch source saved.')
              if (!r.ok) refusal = r.error || 'Not saved.'
              return r
            })
            await qc.invalidateQueries({ queryKey: pitchSourcesKey(batch.id) })
            return refusal
          }}
        />
      )}
    </Box>
  )
}

export default function BatchDialog({ batch, tanks, flags, today, types, phases, brewers, parts: splitParts = [], batches = [], focusFlags, focus, onOpenStep, onClose }: Props) {
  const flows = useFlows()
  const save = useBatchSave(batch)
  const qc = useQueryClient()
  usePhoneBackCloses(true, onClose)
  const planned = batch.status === 'planned'
  const [number, setNumber] = useState(batch.batch_number ?? '')
  // D66 Stop 0 (6896): the typed volume, else the stored one (a refresh after another person's save shows theirs).
  const [volumeEdit, setVolume] = useState<string | undefined>(undefined)
  const volume = volumeEdit ?? (batch.volume_bbl != null ? String(batch.volume_bbl) : '')
  const [error, setError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [adding, setAdding] = useState<'step' | 'ramp' | 'transfer' | 'split' | null>(null)
  const [unsplitting, setUnsplitting] = useState(false)
  const split = batch.split_parent_id != null || splitParts.length > 0
  const part = batch.split_parent_id != null
  const partNumber = batch.label.split(' ').at(-1)
  const flagsRef = useRef<HTMLDivElement>(null)
  const parts = buildParts(batch)
  const brew = firstBrew(batch.steps)
  // D66 §5.1 (at the gate): Brew on the brew day, and the day before or after.
  const brewing = useOpenBrew()
  const brewNow = batch.steps
    .filter((s) => s.behavior === 'brew')
    .some((s) => brewOffered({ done: s.done_on != null, day: s.due_on }, batch.status, today, { pencilled: batch.pencilled, part }))
  const myFlags = flags.filter((f) => f.batch_ids.includes(batch.id))
  const steps = [...batch.steps].sort((a, b) => a.due_on.localeCompare(b.due_on) || a.position - b.position || a.id - b.id)
  // Undo split merges back the part that stays, else part 1 (DEV QA X3).
  const parentId = batch.split_parent_id ?? batch.id
  const keeper = batches.find((b) => b.split_parent_id === parentId && b.split_stays)?.part_number ?? 1
  // On a split, a picker leaves out the tanks the tree rule refuses; the tank it has stays shown (DEV QA X2).
  // The parent's tanks and the staying part's first one are locked (Matt).
  const pickable = (vessel: number, current: number | null) =>
    split ? tanks.filter((t) => t.id === current || !treeRefusal(batches, batch, vessel, t.id, tanks)) : tanks
  const locked = (vessel: number) => splitLocked(batches, batch, vessel)
  const parentSplit = !part && splitParts.length > 0
  // The whole split is pencilled or scheduled together.
  const tree = batches.filter((b) => b.id === parentId || b.split_parent_id === parentId)
  const anyDone = (tree.length ? tree : [batch, ...splitParts]).some((b) => b.steps.some((s) => s.done_on))

  const openAdd = (what: typeof adding) => {
    setError(null)
    setAdding(what)
  }

  useEffect(() => {
    if (focusFlags) flagsRef.current?.scrollIntoView({ block: 'start' })
  }, [focusFlags])

  // D67 Stop 5: a fix button's Recipe picker or Turns, once the dialog is in.
  useEffect(() => {
    if (!focus) return
    const t = setTimeout(() => {
      const el = document.querySelector<HTMLElement>(`[data-testid="batch-${focus === 'turns' ? 'turns' : 'recipe'}"]`)
      el?.scrollIntoView({ block: 'center' })
      el?.focus()
    }, 50)
    return () => clearTimeout(t)
  }, [focus])

  // The banner is about the last change: a new one, or another dialog opened from here, clears it (DEV QA R2).
  const run = async (call: () => Promise<{ ok: boolean; error?: string }>) => {
    setError(null)
    const r = await call()
    setError(r.ok ? null : (r.error ?? null))
    return r.ok
  }

  return (
    <Dialog open onClose={onClose} maxWidth="md" fullWidth data-testid="batch-dialog">
      <DialogTitle>
        <span data-testid="batch-dialog-title">{batch.label}</span>
        <Typography variant="body2" color="text.secondary" data-testid="batch-dialog-sub">
          {[batch.template_name, batch.volume_bbl != null && `${batch.volume_bbl} bbl`, brew && (brew.done_on ? `brewed ${dayLabel(brew.done_on)}` : `brew day ${dayLabel(brew.due_on)}`), planned && (batch.pencilled ? 'pencilled in' : 'planned')]
            .filter(Boolean)
            .join(' · ')}
        </Typography>
      </DialogTitle>
      <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        <ErrorAlert error={error ?? brewing.error} onClose={() => setError(null)} testId="batch-dialog-error" />
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
          {planned ? (
            <BrandTemplate batch={batch} locked={split} run={run} save={save} />
          ) : (
            <Typography variant="body2" sx={{ gridColumn: '1 / -1' }}>
              Template: {batch.template_name ?? '—'} · Brand: {batch.brand_name ?? '—'}
            </Typography>
          )}
          {part ? (
            // A part's number is its parent's plus ".2" (QA minor 8).
            <Typography variant="body2" data-testid="batch-dialog-pnumber">
              {/* A part stays planned until its Split is done; its label has the parent's number once that's brewed (DEV QA N2). */}
              {/* D72: D66 numbers a batch when its turn 1 starts, not at check-off. */}
              {partNumber} · {partNumber?.startsWith('#') ? 'the parent’s number' : 'it gets the parent’s number when the parent’s turn 1 starts'}
            </Typography>
          ) : planned ? (
            <Typography variant="body2" data-testid="batch-dialog-pnumber">
              {batch.pencilled
                ? `${batch.p_number} · pencilled in: it gets a P-number when it’s scheduled`
                : `${batch.p_number} · the real number is set when turn 1 starts`}
            </Typography>
          ) : (
            <Box sx={{ display: 'flex', gap: 1 }}>
              <TextField
                size="small"
                label="Batch number"
                value={number}
                onChange={(e) => setNumber(e.target.value)}
                slotProps={{ htmlInput: { maxLength: 20, 'data-testid': 'batch-number' } }}
              />
              <Button
                disabled={plainBatchNumber(number) === (batch.batch_number ?? '')}
                onClick={async () => {
                  const n = plainBatchNumber(number)
                  // Saved: the field shows the number as saved (trimmed, no #).
                  if (await run(() => save({ batch_number: n }, `Batch number is now #${n}.`))) setNumber(n)
                }}
                data-testid="batch-number-save"
              >
                Save
              </Button>
            </Box>
          )}
          <Box sx={{ display: 'flex', gap: 1 }}>
            <TextField
              size="small"
              type="number"
              label="Volume (bbl)"
              value={volume}
              onChange={(e) => setVolume(e.target.value)}
              // A split parent's parts add up to it (QA minor 6), so neither changes (DEV QA N3).
              helperText={split ? 'Undo the split first to change it' : undefined}
              slotProps={{ htmlInput: { min: 0, step: 'any', readOnly: split, 'data-testid': 'batch-volume' } }}
            />
            <Button
              disabled={split || volume === '' || Number(volume) === batch.volume_bbl}
              onClick={() =>
                run(async () => {
                  const r = await save({ volume_bbl: Number(volume) }, 'Volume saved.')
                  if (r.ok || r.status === 409) setVolume(undefined)
                  return r
                })
              }
              data-testid="batch-volume-save"
            >
              Save
            </Button>
          </Box>
          {/* D72 Stop 4 (§7.1): the batch's planned pitch source (a split's part brews with its parent). */}
          {!part && <PlannedSourceField batch={batch} run={run} save={save} />}
          {parts.map((p) => (
            <TankSelect
              key={p.key}
              label={p.vessel === 0 ? 'Ferment in' : `Transfer to (${vesselLabel(p.vessel).toLowerCase()})`}
              tanks={pickable(p.vessel, p.tankId)}
              value={p.tankId}
              from={p.start}
              to={p.end}
              onChange={(id) =>
                run(() =>
                  flows.write(
                    (a) => a.patch(prodPath('batches', batch.id, 'vessels', p.vessel), { tank_id: id }),
                    `${batch.label}${p.vessel ? ' (after transfer)' : ''} → ${id ? (tanks.find((t) => t.id === id)?.name ?? 'tank') : 'Unassigned'}.`,
                  ),
                )
              }
              testId={`batch-tank-${p.vessel}`}
              disabled={locked(p.vessel)}
              helper={locked(p.vessel) ? SPLIT_LOCKED : undefined}
            />
          ))}
        </Box>
        {/* D67 §4.2: the recipe it will brew; keyed by the saved values so a change from the server starts it afresh. */}
        <BatchRecipeSection key={`${batch.brand_id}-${batch.recipe_version_id}-${batch.turns}-${batch.day_one_turns}`} batch={batch} run={run} save={save} />
        {/* D67 §5.3: what it will use, the lots it would draw, and Short. */}
        <BatchNeedSection batch={batch} />
        {myFlags.length > 0 && (
          <Box ref={flagsRef} sx={{ display: 'flex', flexDirection: 'column', gap: 1 }} data-testid="batch-flags">
            <Typography variant="subtitle2">Flags</Typography>
            {/* QA gap 12: a flag's refusal (a stale Set volume) shows in this dialog's alert. */}
            <FlagErrorContext.Provider value={setError}>
              {myFlags.map((f) => (
                <FlagRow key={f.key} flag={f} />
              ))}
            </FlagErrorContext.Provider>
          </Box>
        )}
        <Divider />
        <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap' }}>
          <Typography variant="subtitle2" sx={{ mr: 'auto' }}>
            Steps
          </Typography>
          <Button size="small" startIcon={<Add />} onClick={() => openAdd('step')} data-testid="batch-add-step">
            Add step…
          </Button>
          <Button size="small" startIcon={<Add />} onClick={() => openAdd('ramp')} data-testid="batch-add-ramp">
            Add a ramp…
          </Button>
          {/* Not on a split parent: its tanks are locked (Matt). */}
          <Button size="small" startIcon={<Add />} disabled={parentSplit} title={parentSplit ? SPLIT_LOCKED : undefined} onClick={() => openAdd('transfer')} data-testid="batch-add-transfer">
            Add transfer / filter…
          </Button>
          {split ? (
            <Button size="small" onClick={() => {
              setError(null)
              setUnsplitting(true)
            }} data-testid="batch-undo-split">
              Undo split
            </Button>
          ) : (
            <Button size="small" startIcon={<CallSplit />} onClick={() => openAdd('split')} data-testid="batch-split">
              Split…
            </Button>
          )}
        </Box>
        <Box data-testid="batch-steps">
          {steps.map((s) => (
            // Keyed on the saved values too: a change from the server starts the line afresh.
            <StepLine
              key={`${s.id}-${s.detail}-${s.temperature}`}
              step={s}
              batch={batch}
              tanks={tanks}
              today={today}
              onOpenStep={(step) => {
                setError(null)
                onOpenStep(step)
              }}
            />
          ))}
        </Box>
        <BatchHistory batch={batch} />
      </DialogContent>
      <DialogActions>
        {/* Not while split, and never a part on its own: Undo split first (QA M2, minor 8). */}
        {planned && !part && splitParts.length > 0 && (
          <Typography variant="body2" color="text.secondary" sx={{ mr: 'auto', pl: 1 }} data-testid="batch-delete-split-note">
            Undo the split first to delete it.
          </Typography>
        )}
        {planned && !part && !splitParts.length && (
          <Button color="error" sx={{ mr: 'auto' }} onClick={() => {
            setError(null)
            setDeleting(true)
          }} data-testid="batch-delete">
            Delete planned batch
          </Button>
        )}
        {planned && batch.pencilled && (
          <Button
            variant="contained"
            onClick={() => run(() => flows.write((a) => a.post(prodPath('batches', batch.id, 'schedule')), `${batch.label.replace(/ X[\d.]+$/, '')} is scheduled.`))}
            data-testid="batch-schedule"
          >
            Schedule this batch
          </Button>
        )}
        {planned && !batch.pencilled && !anyDone && (
          <Button
            onClick={() => run(() => flows.write((a) => a.post(prodPath('batches', batch.id, 'pencil')), `${batch.label.replace(/ P[\d.]+$/, '')} is pencilled in.`))}
            data-testid="batch-pencil"
          >
            Pencil in
          </Button>
        )}
        {/* D66 §5.1 (at the gate): the batch page (4989), and Brew on its brew day. */}
        <Button component={RouterLink} to={`/batches/${batch.id}`} data-testid="batch-dialog-open-page">
          Open batch page
        </Button>
        {brewNow && (
          <Button variant="contained" disabled={brewing.busy != null} onClick={() => void brewing.open(batch.id)} data-testid="batch-dialog-brew">
            Brew
          </Button>
        )}
        <Button onClick={onClose} data-testid="batch-dialog-close">
          Close
        </Button>
      </DialogActions>
      <ConfirmDialog
        open={deleting}
        onClose={() => setDeleting(false)}
        onConfirm={async () => {
          setDeleting(false)
          if (await run(() => flows.write((a) => a.delete(prodPath('batches', batch.id)), `${batch.label} deleted.`))) {
            // D66 Stop 0 (D63 carry-in, 6302): its page, from Back or Forward, says "This batch was deleted".
            markDeleted(['batch', batch.id])
            dropWhenLeft(qc, ['batch', batch.id])
            onClose()
          }
        }}
        title="Delete planned batch"
        message={`Delete ${batch.label} and all its planned steps? Other planned batches may renumber.`}
      />
      {adding === 'step' && <AddStepDialog batch={batch} types={types} tanks={tanks} brewers={brewers} today={today} onClose={() => setAdding(null)} />}
      {adding === 'ramp' && <AddRampDialog batch={batch} phases={phases} tanks={tanks} today={today} onClose={() => setAdding(null)} />}
      {adding === 'transfer' && <AddTransferDialog batch={batch} types={types} tanks={tanks} today={today} onClose={() => setAdding(null)} />}
      {adding === 'split' && <SplitDialog batch={batch} tanks={tanks} today={today} onClose={() => setAdding(null)} />}
      <ConfirmDialog
        open={unsplitting}
        onClose={() => setUnsplitting(false)}
        onConfirm={async () => {
          setUnsplitting(false)
          const parent = batch.split_parent_id != null ? batch.label.replace(/\.\d+$/, '') : batch.label
          if (await run(() => flows.write((a) => a.delete(prodPath('batches', batch.id, 'split')), `Split undone: ${parent} is one batch again, with part ${keeper}’s schedule.`))) onClose()
        }}
        title="Undo split"
        message={`Merge the parts back into one batch? The beer stays in the tank it was split from, with part ${keeper}’s schedule; the other parts are deleted.`}
        confirmLabel="Undo split"
        confirmColor="primary"
      />
    </Dialog>
  )
}
