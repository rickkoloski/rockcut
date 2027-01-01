import { useCallback, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Box, Button, CircularProgress, ThemeProvider, Typography, type Theme } from '@mui/material'
import Stage from '../../../components/Stage'
import ConfirmDialog from '../../../components/ConfirmDialog'
import { ActingBanner } from '../../../components/ActingCode'
import useAuth from '../../../hooks/useAuth'
import useLayout from '../../../hooks/useLayout'
import useSessionState from '../../../hooks/useSessionState'
import useGravityUnit from '../../../hooks/useGravityUnit'
import useCheckOff from '../../../hooks/useCheckOff'
import { countHeld, useEditGuard, useLiveInterval } from '../../../hooks/useLiveRefresh'
import { actingRun } from '../../../hooks/useActing'
import { ActingCancelled } from '../../../lib/acting'
import { type ItemLot } from '../../../lib/brewDay'
import { createClientIds } from '../../../lib/clientIds'
import { fermKey, type FermLine, type FermReading, type FermRemovedLine, type FermScreen, type FermStep, type FermWrite } from '../../../lib/fermentation'
import { fetchFerm, fermApi } from '../../../lib/fermentationApi'
import { FlowsProvider } from '../../production/Gantt/flows'
import { useFlows } from '../../production/Gantt/flowsContext'
import { prodPath } from '../../../lib/production'
import { coloradoToday } from '../../../lib/tasks'
import type { FermYeastPitch, FermYeastStep } from '../../../lib/fermentation'
import { touchTheme } from '../turn/touchTheme'
import { keptOnMove, openNow } from '../turn/stages'
import useUnsavedWarning from '../../../hooks/useUnsavedWarning'
import { inDialog } from '../turn/livePins'
import { apiError } from '../turn/turnText'
import CorrectDialog from '../turn/CorrectDialog'
import { SaveLine, type SaveState } from '../turn/common'
import FermHeader from './FermHeader'
import FermLog, { AddNoteButton, FermNoteDialog } from './FermLog'
import { AdditionGroup, ProcessAidRow, RemovedLines, type GroupHandlers, type LineEdit } from './AdditionGroup'
import ReadingsStage from './ReadingsStage'
import ReadingDialog from './ReadingDialog'
import { DialogSave } from './DialogSave'
import SetFgDialog from './SetFgDialog'
import AbvBox from './AbvBox'
import { isPackaged } from './fermAbv'
import { ListAbvDialog, RecordAbvDialog, type AbvSave } from './AbvDialogs'
import AddLineDialog from '../turn/AddLineDialog'
import { CorrectPitchDialog, LinkSourceDialog } from '../turn/TurnPitch'
import YeastStage, { type YeastHandlers } from './YeastStage'
import AddPitchDialog from './AddPitchDialog'
import { fetchPitchForm, pitchFormKey } from '../../../lib/fermentationApi'
import { pitchAmount, pitchFrom, plugDumpAddText, yeastTag } from './fermYeast'
import { readingsSummary } from './fermReadings'
import { buildFermStages, dateText, defaultFermOpen, fermStagesStorageKey, heldText, removeMessage, shortDate, stepTitle, type FermStage, type FermStageId } from './fermStages'

// D69 Stop 2 (spec §4, §5, §11; L1, L2, L5, L13; decisions 4–7, 27–29, 40):
// the Fermentation screen at /brewery/batches/:id/fermentation, for people
// and the brewhouse device. One read (`Fermentation.Screen`), a fixed header
// (FermHeader), then the stages (fermStages.ts) as D72's `Stage`s: Log,
// Readings and Yeast (summaries until Stops 3 and 4), then a stage per day
// with its steps, groups (AdditionGroup) and process aids. Open by default:
// Readings and today's stage; each person's opens and closes are kept for
// the browser session. Live refresh every 12 s while it's fermenting, never
// over a field being typed in or an open dialog (D72's `useEditGuard`).
// Writes on the device go through the boards' staff-code session
// (`actingRun`, 5 idle minutes, "Acting as … · Done"), not the turn's hold.
// Read-only once packaged.

const sameTheme = (outer: Theme) => outer
const without = <T,>(m: Record<string, T>, k: string): Record<string, T> => Object.fromEntries(Object.entries(m).filter(([key]) => key !== k))
const isLive = (d: FermScreen | undefined) => !!d?.available && !d.read_only
// QA fix 3 (GAP 22): the device's staff-code dialog isn't a hold. It is the App's (outside this screen), so its
// focus events never come back here: focus leaving Check for its field held the refresh until the next own write.
// The write it waits on applies as the screen's own anyway.
const inActingDialog = (el: EventTarget | null) => el instanceof HTMLElement && el.closest('[data-testid="acting-code-dialog"]') != null
const holds = (el: EventTarget | null) => !inActingDialog(el) && (inDialog(el) || el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)

export default function FermentationScreen() {
  const params = useParams()
  const layout = useLayout()
  return (
    <ThemeProvider theme={layout === 'tablet' ? touchTheme : sameTheme}>
      <FlowsProvider>
        <FermBody key={params.id} />
      </FlowsProvider>
    </ThemeProvider>
  )
}

interface Correcting {
  line: FermLine
}

function FermBody() {
  const params = useParams()
  const batchId = Number(params.id)
  const navigate = useNavigate()
  const qc = useQueryClient()
  const layout = useLayout()
  const phone = layout === 'phone'
  const isDevice = useAuth((s) => s.user?.kind === 'device')
  const userId = useAuth((s) => s.user?.id ?? 0)
  const { unit, setUnit } = useGravityUnit()
  const key = fermKey(batchId)
  const refetchInterval = useLiveInterval<FermScreen>(isLive)
  // Stop 7b (gap 6): read again each time the screen opens, as the batch page is, so both have the same listed ABV.
  const q = useQuery({ queryKey: key, queryFn: () => fetchFerm(batchId), enabled: Number.isInteger(batchId), placeholderData: (prev) => prev, refetchInterval, staleTime: 0 })

  // L2: Targets open on desktop, minimized on the tablet and phone; the person's pick kept for the session.
  const [targetsPick, setTargetsPick] = useSessionState<boolean | null>(`rockcut:ferm-targets:${isDevice ? 'device' : 'user'}:${userId}:${layout}`, null)
  const targetsOpen = targetsPick ?? layout === 'desktop'
  const [stagePicks, setStagePicks] = useSessionState<Partial<Record<FermStageId, boolean>>>(fermStagesStorageKey({ id: userId, device: isDevice }, batchId), {})

  const [focusHeld, setFocusHeld] = useState(false)
  const [correcting, setCorrecting] = useState<Correcting | null>(null)
  const [removing, setRemoving] = useState<FermLine | null>(null)
  const [removeSave, setRemoveSave] = useState<{ busy: boolean; error: string | null }>({ busy: false, error: null })
  // Stop 7b (gap 10): a dialog's save (ABV, Correct, Remove) is out, or it failed and the dialog is still open.
  const [dialogUnsaved, setDialogUnsaved] = useState(false)
  const unsavedDialog = useUnsavedWarning(dialogUnsaved)
  const [unchecking, setUnchecking] = useState<FermLine | null>(null)
  const [adding, setAdding] = useState<FermLine[] | null>(null)
  // D69 Stop 3: the reading form (new, or a reading's ⋮ Change…), its Remove, Set FG…, and a day's + Add addition.
  const [reading, setReading] = useState<{ edit: FermReading | null } | null>(null)
  const [removingReading, setRemovingReading] = useState<FermReading | null>(null)
  const [settingFg, setSettingFg] = useState(false)
  // D73 Stop 4: Record actual… and Change listed….
  const [abvDialog, setAbvDialog] = useState<'record' | 'list' | null>(null)
  // D69 Stop 6 (decision 42): + Add note on the Log stage.
  const [noting, setNoting] = useState(false)
  const [addingLine, setAddingLine] = useState<{ day: number; dry: boolean } | null>(null)
  // D69 Stop 4 (§8): Add to pitch and its ⋮, a plug dump's confirmation, + Plug dump's.
  const [addingPitch, setAddingPitch] = useState(false)
  const [correctingPitch, setCorrectingPitch] = useState<FermYeastPitch | null>(null)
  const [removingPitch, setRemovingPitch] = useState<FermYeastPitch | null>(null)
  const [linkingPitch, setLinkingPitch] = useState<FermYeastPitch | null>(null)
  const [plugDump, setPlugDump] = useState<FermYeastStep | null>(null)
  const [addingPlugDump, setAddingPlugDump] = useState(false)
  const [yeastBusy, setYeastBusy] = useState(false)
  const [banner, setBanner] = useState<{ severity: 'error' | 'info' | 'success'; text: string } | null>(null)
  const [saves, setSaves] = useState<Record<string, SaveState>>({})
  const [held, setHeld] = useState<Record<string, string>>({})
  const { checkOff, checkOffNow } = useCheckOff()
  const flows = useFlows()
  const linkForm = useQuery({ queryKey: pitchFormKey(batchId), queryFn: () => fetchPitchForm(batchId), enabled: !!linkingPitch })

  // A group's own dialog (⋮ Change amount or lot…) counts too.
  const [groupDialogs, setGroupDialogs] = useState(0)
  const onDialog = useCallback((isOpen: boolean) => setGroupDialogs((n) => Math.max(0, n + (isOpen ? 1 : -1))), [])
  const dialogs = countHeld(focusHeld, !!correcting, !!removing, !!unchecking, !!adding, groupDialogs > 0, !!reading, !!removingReading, settingFg, !!addingLine, addingPitch, !!correctingPitch, !!removingPitch, !!linkingPitch, !!plugDump, addingPlugDump, yeastBusy, noting, !!abvDialog)
  const screen = useEditGuard(q.data, dialogs, key).data

  const stages = useMemo(() => (screen?.available ? buildFermStages(screen, unit) : []), [screen, unit])
  const todayStage = stages.find((s) => s.day != null && s.chip === 'now')?.id ?? null
  // D72 Stop 6b gap 9: a stage open because it was today's stays open when today moves on.
  const [carried, setCarried] = useState<{ now: FermStageId | null; kept: FermStageId[] }>({ now: todayStage, kept: [] })
  if (carried.now !== todayStage) setCarried((c) => ({ now: todayStage, kept: todayStage == null ? [] : keptOnMove(c.now, todayStage, c.kept) }))
  const open = openNow<FermStageId>([...defaultFermOpen(stages), ...carried.kept], stagePicks)

  const reload = useCallback(() => qc.invalidateQueries({ queryKey: key }), [qc, key])

  /** A write: as the person, or on the device with the staff-code session. Null: saved; else the refusal. */
  // QA fix 1 (GAP 10): one client_id per open write, kept across Save again / Retry.
  const [ids] = useState(createClientIds)

  const write = useCallback(
    async (call: (api: ReturnType<typeof fermApi>) => Promise<{ data: FermWrite }>, saveKey?: string): Promise<{ error: string | null; res?: FermWrite; stored?: FermLine['check']; status?: number }> => {
      if (saveKey) setSaves((s) => ({ ...s, [saveKey]: { state: 'saving' } }))
      try {
        const res = await actingRun((code) => call(fermApi(code)))
        if (saveKey) setSaves((s) => ({ ...s, [saveKey]: { state: 'saved' } }))
        await reload()
        return { error: null, res: res.data }
      } catch (err) {
        if (saveKey) setSaves((s) => without(s, saveKey))
        if (err instanceof ActingCancelled) return { error: null }
        const e = apiError(err)
        if (e.status === 409 || e.status === 404) void reload()
        // QA fix 2 (GAP 20): a stale line's 409 carries the stored check, for the open dialog.
        const stored = (err as { response?: { data?: { check?: FermLine['check'] } } })?.response?.data?.check
        return { error: e.message, status: e.status, stored: e.status === 409 && stored ? stored : undefined }
      }
    },
    [reload],
  )

  /** Gap 10: a dialog's save, which the leave warning covers until it's saved or the dialog closes. */
  const dialogSave = async <T extends { error: string | null }>(save: () => Promise<T>): Promise<T> => {
    setDialogUnsaved(true)
    const r = await save()
    setDialogUnsaved(r.error != null)
    return r
  }

  // D73 §5: after a stale save the dialog gets the numbers as they are now, and stays open.
  const saveAbv: AbvSave = (body) => dialogSave(async () => {
    const r = await write((api) => (abvDialog === 'record' ? api.recordAbv(batchId, body) : api.listAbv(batchId, body)), 'abv')
    if (r.status === 409) return { error: r.error, abv: (await qc.fetchQuery({ queryKey: key, queryFn: () => fetchFerm(batchId), staleTime: 0 }).catch(() => undefined))?.abv }
    if (r.res) {
      setAbvDialog(null)
      for (const queryKey of [['batches'], ['batch', batchId]]) void qc.invalidateQueries({ queryKey })
    }
    return { error: r.error }
  })
  const closeAbv = () => {
    setAbvDialog(null)
    setDialogUnsaved(false)
  }

  const showHeld = (groupKey: string, res?: FermWrite) => {
    const text = heldText(res?.held)
    setHeld((h) => (text ? { ...h, [groupKey]: text } : without(h, groupKey)))
  }

  const handlers: GroupHandlers = {
    onCheck: async (lines, addedAt, groupKey) => {
      const body = {
        client_id: ids.get(`check:${groupKey}`),
        added_at: addedAt || undefined,
        lines: lines.map(({ line, edit }: { line: FermLine; edit?: LineEdit }) => ({
          key: line.key,
          ...(edit?.amount ? { amount: edit.amount } : {}),
          ...(edit?.lotId != null ? { lots: [{ lot_id: edit.lotId, amount: edit.amount ?? line.amount ?? '0' }] } : {}),
        })),
      }
      const r = await write((api) => api.check(batchId, body), groupKey)
      if (!r.error) {
        ids.drop(`check:${groupKey}`)
        showHeld(groupKey, r.res)
      }
      return r.error
    },
    onCorrect: (line) => setCorrecting({ line }),
    onUncheck: (line) => setUnchecking(line),
    onRemove: (line) => setRemoving(line),
    part: !!screen?.batch.part,
    onAddToGantt: screen && (screen.add_types.dry_hop || screen.add_types.other) ? (lines) => setAdding(lines) : null,
    onDialog,
  }

  // D73 §6: the lines' need changed: the Gantt's flags and the batch page read it again.
  const needChanged = () => {
    for (const queryKey of [['production'], ['batch', batchId]]) void qc.invalidateQueries({ queryKey })
  }

  // Stop 7b (gap 8): Remove's save and its refusal are in its dialog, which stays open until the line is off.
  const closeRemove = () => {
    setRemoving(null)
    setRemoveSave({ busy: false, error: null })
    setDialogUnsaved(false)
  }
  const removeLine = async () => {
    const line = removing
    if (!line || removeSave.busy) return
    setRemoveSave({ busy: true, error: null })
    const r = await dialogSave(() => write((api) => api.remove(batchId, line.key)))
    setRemoveSave({ busy: false, error: r.error })
    // Refused: the line as it is now, under the dialog.
    if (r.error) return void reload()
    if (!r.res) return
    closeRemove()
    needChanged()
    setBanner({ severity: 'success', text: `${line.added && line.recipe !== false ? `Removed the ${line.added.amount} ${line.unit ?? ''} of ${line.name} added.` : `Removed ${line.name} from this ${handlers.part ? 'part' : 'batch'}.`}${r.res.stepped?.length ? ' Its step checked itself off.' : ''}`.replace('  ', ' ') })
  }

  // D73 §6: a removed line's Undo. Not saved keeps its row, with Retry.
  const putBack = async (line: FermRemovedLine) => {
    const saveKey = `back:${line.key}`
    const r = await write((api) => api.putBack(batchId, line.key), saveKey)
    setSaves((s) => (r.error ? { ...s, [saveKey]: { state: 'failed', error: r.error, retry: () => void putBack(line) } } : without(s, saveKey)))
    if (!r.res) return
    setBanner({ severity: 'success', text: `Put back ${line.name}.${r.res.reopened ? ' Its step is open again.' : ''}` })
    needChanged()
  }

  if (q.isLoading || !screen) {
    if (q.error) return <Alert severity="error">{apiError(q.error).status === 404 ? 'Batch not found.' : apiError(q.error).message}</Alert>
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
        <CircularProgress />
      </Box>
    )
  }

  const back = () => (isDevice ? navigate(-1) : navigate(`/batches/${batchId}`))

  if (!screen.available) {
    return (
      <Box sx={{ maxWidth: 640 }}>
        <Alert severity="info" data-testid="ferm-not-yet" action={<Button onClick={back}>Back</Button>}>
          {screen.batch.label}: the Fermentation screen opens once Brew day is checked off.
        </Alert>
      </Box>
    )
  }

  const lots = screen.lots ?? {}
  const readOnly = screen.read_only

  const stepRow = (s: FermStep, lines: number) => {
    const checkable = !readOnly && s.state !== 'done' && s.state !== 'later' && lines === 0
    const state =
      s.state === 'done'
        ? `✓ Checked off ${shortDate(s.done_on)}${s.done_by ? ` · ${s.done_by.name}` : ''}${s.done_device ? ` on ${s.done_device}` : ''}`
        : lines > 0
          ? 'checks off with its lines'
          : s.state === 'overdue'
            ? `was due ${dateText(s.due_on)}`
            : s.state === 'due'
              ? 'due today'
              : dateText(s.due_on)
    return (
      <Box key={s.id} sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap', px: 0.5 }} data-testid={`ferm-step-${s.id}`} data-state={s.state}>
        <Box sx={{ display: 'flex', flexDirection: 'column', minWidth: 0, flex: '1 1 200px' }}>
          <Typography sx={{ fontWeight: 700 }}>
            {stepTitle(s)}
            {screen.batch.tank ? ` · ${screen.batch.tank.abbreviation ?? screen.batch.tank.name}` : ''}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {[s.full_name ?? s.name, s.temperature != null ? `${s.temperature}°F` : null].filter(Boolean).join(' · ')} on the Gantt
          </Typography>
        </Box>
        <Typography variant="body2" sx={{ fontWeight: 600, color: s.state === 'done' ? 'success.dark' : 'text.secondary' }} data-testid={`ferm-step-${s.id}-state`}>
          {state}
        </Typography>
        {checkable && (
          <Button
            variant="outlined"
            onClick={async () => {
              const r = await checkOffNow({ id: s.id, name: s.name, batch_id: s.batch_id }, screen.batch.label)
              if (r?.ok) void reload()
            }}
            data-testid={`ferm-step-${s.id}-check-off`}
          >
            Check off
          </Button>
        )}
      </Box>
    )
  }

  // D69 Stop 4 (§8, decision 37): the Yeast stage's writes. A harvest goes
  // through the one check-off flow (D64's Harvest dialog as it is); + Yeast
  // harvest adds the step today (D48, with its Undo), then opens it. A
  // cancelled Harvest dialog leaves the added step on the Gantt, unchecked.
  const label = screen.batch.label
  const checkOffStep = async (step: { id: number; name: string; batch_id: number }) => {
    setYeastBusy(true)
    try {
      await checkOffNow(step, label)
    } finally {
      setYeastBusy(false)
      void reload()
    }
  }
  const addHarvest = async () => {
    const type = screen.yeast?.types.yeast_harvest
    if (type == null) return
    setYeastBusy(true)
    try {
      const today = coloradoToday()
      const r = await flows.write<{ step_ids?: number[] }>((a) => a.post(prodPath('batches', batchId, 'steps'), { step_type_id: type, due_on: today }), `Yeast harvest added to the Gantt today (${shortDate(today)}).`)
      await reload()
      const id = r.ok ? r.data.step_ids?.[0] : undefined
      if (id != null) await checkOff({ id, name: 'Yeast harvest', batch_id: batchId }, today, label)
    } finally {
      setYeastBusy(false)
      void reload()
    }
  }
  const yeastHandlers: YeastHandlers = readOnly
    ? { onAddPitch: null, onCorrectPitch: null, onRemovePitch: null, onLinkPitch: null, onPlugDump: null, onHarvest: null, onAddPlugDump: null, onAddHarvest: null }
    : {
        onAddPitch: screen.batch.parts.length === 0 ? () => setAddingPitch(true) : null,
        onCorrectPitch: (p) => setCorrectingPitch(p),
        onRemovePitch: (p) => setRemovingPitch(p),
        onLinkPitch: (p) => setLinkingPitch(p),
        onPlugDump: (st) => setPlugDump(st),
        onHarvest: (st) => void checkOffStep(st),
        onAddPlugDump: () => setAddingPlugDump(true),
        onAddHarvest: () => void addHarvest(),
      }
  const brewDayPitched = (screen.yeast?.pitches ?? []).map((p) => [pitchAmount(p), pitchFrom(p) && `from ${pitchFrom(p)}`].filter(Boolean).join(' ')).join(' and ')
  const tankText = screen.batch.tank ? ` ${screen.batch.tank.abbreviation ?? screen.batch.tank.name}` : ''

  // D69 Stop 3 (decision 43): + Add addition in a day stage; not on a parent split into parts (each part has its own).
  const canAddLine = !readOnly && screen.batch.parts.length === 0
  const noFg = !screen.fg && !readOnly
  const crashStage = (s: FermStage) => noFg && s.steps.some((st) => st.starts_crash && st.state !== 'done')

  const stageBody = (s: FermStage) => {
    if (s.id === 'log')
      return (
        <>
          {!readOnly && <AddNoteButton onClick={() => setNoting(true)} tablet={layout === 'tablet'} />}
          {/* DEV fix 3 (gap 8): the note's Saved once its dialog closes (Saving… shows in the dialog). */}
          {saves.note && (
            <Box data-testid="ferm-note-save">
              <SaveLine save={saves.note} />
            </Box>
          )}
          <FermLog entries={screen.log ?? []} unit={unit} />
        </>
      )
    if (s.id === 'readings')
      return (
        <>
          {/* DEV fix 3 (gap 8): a reading's or Set FG's Saved once its dialog closes (Saving… shows in the dialog). */}
          {(['reading', 'fg', 'abv'] as const).map((k) =>
            saves[k] ? (
              <Box key={k} data-testid={`ferm-${k}-save`}>
                <SaveLine save={saves[k]} />
              </Box>
            ) : null,
          )}
          <ReadingsStage
            screen={screen}
            unit={unit}
            layout={layout}
            handlers={{
              onAdd: readOnly ? null : () => setReading({ edit: null }),
              onChange: readOnly ? null : (r) => setReading({ edit: r }),
              onRemove: readOnly ? null : (r) => setRemovingReading(r),
              onSetFg: readOnly ? null : () => setSettingFg(true),
            }}
            abvBox={<AbvBox screen={screen} unit={unit} onRecord={() => setAbvDialog('record')} onList={() => setAbvDialog('list')} />}
          />
        </>
      )
    if (s.id === 'yeast') return <YeastStage screen={screen} layout={layout} handlers={yeastHandlers} />
    const stepLines = (step: FermStep) => [...s.groups.filter((g) => g.step?.id === step.id).flatMap((g) => g.lines), ...s.aids.filter((a) => a.step_id === step.id)].filter((l) => !l.check).length
    return (
      <>
        {s.steps.map((st) => stepRow(st, stepLines(st)))}
        {s.groups.map((g) => (
          <AdditionGroup key={g.key} group={g} lots={lots} layout={layout} readOnly={readOnly} handlers={handlers} save={saves[g.key]} held={held[g.key]} />
        ))}
        {s.aids.map((a) => (
          <ProcessAidRow key={a.key} line={a} lots={lots} layout={layout} readOnly={readOnly} handlers={handlers} step={s.steps.find((x) => x.id === a.step_id) ?? null} save={saves[`aid:${a.key}`]} held={held[`aid:${a.key}`]} />
        ))}
        {s.removed.length > 0 && <RemovedLines lines={s.removed} part={handlers.part} layout={layout} onUndo={readOnly ? null : (l) => void putBack(l)} saves={saves} />}
        {crashStage(s) && (
          <Alert
            severity="warning"
            data-testid="ferm-crash-no-fg"
            action={
              <Button onClick={() => setSettingFg(true)} data-testid="ferm-crash-set-fg">
                Set it
              </Button>
            }
          >
            No FG yet. Set it from the Readings before the crash, or when you check off the crash step.
          </Alert>
        )}
        {canAddLine && s.day != null && (
          <Box>
            <Button
              variant="outlined"
              sx={{ borderStyle: 'dashed' }}
              onClick={() => setAddingLine({ day: s.day!, dry: s.groups.some((g) => g.group === 'dry_hop') || s.steps.some((st) => st.behavior === 'dry_hop') })}
              data-testid={`ferm-add-line-${s.day}`}
            >
              + Add addition
            </Button>
          </Box>
        )}
      </>
    )
  }

  const correctLots: ItemLot[] = correcting ? (lots[correcting.line.item ?? ''] ?? []) : []

  return (
    <Box
      sx={{ maxWidth: layout === 'desktop' ? 1240 : undefined, mx: 'auto' }}
      data-testid="ferm-screen"
      data-layout={layout}
      // D72's guard: focus in a dialog (⋮ Change…, Correct, the confirmations) or a field being typed in holds the refresh.
      onFocusCapture={(e) => setFocusHeld(holds(e.target))}
      onBlurCapture={(e) => setFocusHeld(holds(e.relatedTarget))}
    >
      {unsavedDialog}
      <FermHeader
        screen={screen}
        layout={layout}
        unit={unit}
        targetsOpen={targetsOpen}
        onTargets={() => setTargetsPick(!targetsOpen)}
        onBack={back}
        onAddReading={readOnly ? null : () => setReading({ edit: null })}
        acting={isDevice ? <ActingBanner /> : null}
      />
      {readOnly && (
        <Alert severity="info" sx={{ mb: 2 }} data-testid="ferm-read-only">
          Packaged: the additions can&apos;t change.
        </Alert>
      )}
      {banner && (
        <Alert severity={banner.severity} sx={{ mb: 2 }} onClose={() => setBanner(null)} data-testid="ferm-banner">
          {banner.text}
        </Alert>
      )}
      <Box component="main" sx={{ display: 'flex', flexDirection: 'column', gap: phone ? 1 : 1.25 }} data-testid="ferm-stages">
        {stages.map((s) => (
          <Stage
            key={s.id}
            name={s.name}
            summary={(s.id === 'readings' ? readingsSummary(screen.readings ?? [], (screen.knockouts ?? []).filter((k) => k.og != null).length, screen.fg, unit, screen.today) : s.summary) + (isDevice && s.chip === 'now' && s.groups.length > 0 ? ' · Check asks for a staff code' : '')}
            chip={s.chip}
            tag={crashStage(s) ? 'No FG yet · Set it' : s.id === 'yeast' ? yeastTag(screen.yeast) : null}
            alert={s.alert}
            open={open.has(s.id)}
            onToggle={(isOpen) => setStagePicks((p) => ({ ...p, [s.id]: isOpen }))}
            stacked={phone}
            testId={`ferm-stage-${s.id.replace(':', '-')}`}
          >
            {stageBody(s)}
          </Stage>
        ))}
      </Box>

      {reading && (
        <ReadingDialog
          title={`${reading.edit ? 'Change reading' : 'Add reading'} · ${screen.batch.label}${screen.batch.tank ? ` ${screen.batch.tank.abbreviation ?? screen.batch.tank.name}` : ''}`}
          mode={reading.edit ? 'change' : 'add'}
          unit={unit}
          onUnitChange={setUnit}
          eog={screen.eog}
          expectedFg={screen.expected_fg}
          initial={reading.edit}
          onClose={() => {
            ids.drop('reading')
            setReading(null)
          }}
          onSave={async ({ reading: body }) => {
            const edit = reading.edit
            const r = edit
              ? await write((api) => api.changeReading(edit.id, { ...(body ?? {}), lock_version: edit.lock_version }), 'reading')
              : await write((api) => api.addReading(batchId, { ...(body ?? {}), client_id: ids.get('reading') }), 'reading')
            if (!r.error) {
              ids.drop('reading')
              setReading(null)
            }
            return r.error
          }}
        />
      )}
      {noting && (
        <FermNoteDialog
          title={`Add note · ${screen.batch.label}`}
          phone={phone}
          onClose={() => {
            ids.drop('note')
            setNoting(false)
          }}
          onSave={async (notes, at) => {
            const r = await write((api) => api.addNote(batchId, { notes, at, client_id: ids.get('note') }), 'note')
            if (!r.error) {
              ids.drop('note')
              setNoting(false)
              void qc.invalidateQueries({ queryKey: ['batch', batchId] })
            }
            return r.error
          }}
        />
      )}
      {settingFg && (
        <SetFgDialog
          title={`${screen.fg ? 'Change FG' : 'Set FG'} · ${screen.batch.label}`}
          readings={screen.readings ?? []}
          fg={screen.fg}
          eog={screen.eog}
          expectedFg={screen.expected_fg}
          unit={unit}
          onUnitChange={setUnit}
          onClose={() => setSettingFg(false)}
          onSave={async (body) => {
            const r = await write((api) => api.setFg(batchId, body), 'fg')
            if (!r.error) setSettingFg(false)
            return r.error
          }}
        />
      )}
      {abvDialog === 'record' && screen.abv && <RecordAbvDialog abv={screen.abv} hasFg={!!screen.fg} onClose={closeAbv} onSave={saveAbv} />}
      {abvDialog === 'list' && screen.abv && <ListAbvDialog abv={screen.abv} packaged={isPackaged(screen.batch)} onClose={closeAbv} onSave={saveAbv} />}
      {addingLine && (
        <AddLineDialog
          ferm={{ title: `Add an addition · Day ${addingLine.day}`, help: "The batch's total, in the product's unit: 40, or 8 oz" }}
          preset={{ section: addingLine.dry ? 'hop_dry' : 'sugar', use: '' }}
          onClose={() => {
            ids.drop('line')
            setAddingLine(null)
          }}
          onAdd={async (body) => {
            const day = addingLine.day
            const r = await write((api) => api.addLine(batchId, { ...body, day, client_id: ids.get('line') }))
            if (!r.error) {
              ids.drop('line')
              setAddingLine(null)
              void qc.invalidateQueries({ queryKey: ['production'] })
            }
            return r.error
          }}
        />
      )}
      {addingPitch && (
        <AddPitchDialog
          batchId={batchId}
          title={`Add to pitch · ${label}`}
          today={coloradoToday()}
          help={brewDayPitched ? `Brew day pitched ${brewDayPitched}. Adding to the pitch has no amount filled in.` : 'Adding to the pitch has no amount filled in.'}
          onClose={() => {
            ids.drop('pitch')
            setAddingPitch(false)
          }}
          onSave={async (body) => {
            const r = await write((api) => api.addPitch(batchId, { ...body, client_id: ids.get('pitch') }))
            if (!r.error) {
              ids.drop('pitch')
              setAddingPitch(false)
              void qc.invalidateQueries({ queryKey: pitchFormKey(batchId) })
            }
            return r.error
          }}
        />
      )}
      {correctingPitch && (
        <CorrectPitchDialog
          pitch={correctingPitch}
          onClose={() => setCorrectingPitch(null)}
          onSave={async (body) => {
            const r = await write((api) => api.correctPitch(correctingPitch.id, body))
            if (!r.error) setCorrectingPitch(null)
            return r.error
          }}
        />
      )}
      {linkingPitch && linkForm.data && (
        <LinkSourceDialog
          yeast={linkForm.data}
          refreshKey={pitchFormKey(batchId)}
          pitch={linkingPitch}
          onClose={() => setLinkingPitch(null)}
          onLink={async (body) => {
            const r = await write((api) => api.linkPitch(linkingPitch.id, body))
            if (!r.error) setLinkingPitch(null)
            return r.error
          }}
        />
      )}
      <ConfirmDialog
        open={!!removingPitch}
        onClose={() => setRemovingPitch(null)}
        onConfirm={async () => {
          const p = removingPitch!
          setRemovingPitch(null)
          const r = await write((api) => api.removePitch(p.id, p.lock_version))
          if (r.error) setBanner({ severity: 'error', text: r.error })
        }}
        title="Remove the added pitch?"
        message={removingPitch ? `${[pitchAmount(removingPitch), removingPitch.strain, pitchFrom(removingPitch) && `from ${pitchFrom(removingPitch)}`].filter(Boolean).join(' ')}${removingPitch.source === 'none' ? ' comes off the batch.' : ' goes back.'}` : ''}
        confirmLabel="Remove"
        testId="ferm-pitch-remove-confirm"
      />
      <ConfirmDialog
        open={!!plugDump}
        onClose={() => setPlugDump(null)}
        onConfirm={async () => {
          const st = plugDump!
          setPlugDump(null)
          await checkOffStep({ id: st.id, name: st.name, batch_id: st.batch_id })
        }}
        title={`Check off ${plugDump?.name ?? 'Plug dump'} · ${label}${tankText}`}
        message="A plug dump is recorded as done, nothing more: the same check-off as the Gantt step."
        confirmLabel="Check off"
        confirmColor="primary"
        testId="ferm-plug-dump-confirm"
      />
      <ConfirmDialog
        open={addingPlugDump}
        onClose={() => setAddingPlugDump(false)}
        onConfirm={async () => {
          setAddingPlugDump(false)
          setYeastBusy(true)
          try {
            await flows.write((a) => a.post(prodPath('batches', batchId, 'fermentation', 'plug_dumps'), {}), `Plug dump added today and checked off.`)
          } finally {
            setYeastBusy(false)
            void reload()
          }
        }}
        title={`Add a plug dump · ${label}${tankText}`}
        message={plugDumpAddText(screen.today)}
        confirmLabel="Add and check off"
        confirmColor="primary"
        testId="ferm-add-plug-dump-confirm"
      />
      <ConfirmDialog
        open={!!removingReading}
        onClose={() => setRemovingReading(null)}
        onConfirm={async () => {
          const rd = removingReading!
          setRemovingReading(null)
          const r = await write((api) => api.removeReading(rd.id, rd.lock_version))
          if (r.error) setBanner({ severity: 'error', text: r.error })
        }}
        title="Remove this reading"
        message={removingReading ? `The reading of ${removingReading.date} ${removingReading.time} comes off the batch. The Log keeps what it said.` : ''}
        confirmLabel="Remove"
        testId="ferm-reading-remove-confirm"
      />
      {correcting?.line.check && (
        <CorrectDialog
          name={correcting.line.name}
          unit={correcting.line.unit}
          check={correcting.line.check}
          lots={correctLots}
          added={{ shown: [correcting.line.check.added_on, correcting.line.check.added_time].filter(Boolean).join(' '), helper: 'YYYY-MM-DD HH:MM, when it went in' }}
          onClose={() => {
            ids.drop(`correct:${correcting.line.check!.id}`)
            setCorrecting(null)
            setDialogUnsaved(false)
          }}
          onSave={async (body) => {
            const checkId = correcting.line.check!.id
            // QA fix 2 (GAP 1): one client_id per open Correct…, so a save sent again after a lost answer is the first.
            const r = await dialogSave(() => write((api) => api.correct(checkId, { ...body, lock_version: correcting.line.check!.lock_version, client_id: ids.get(`correct:${checkId}`) })))
            if (!r.error) {
              ids.drop(`correct:${checkId}`)
              setCorrecting(null)
            } else if (r.stored) {
              // QA fix 2 (GAP 20): the dialog shows what is stored now (and saves on top of it, if Save is pressed again).
              const stored = r.stored
              ids.drop(`correct:${checkId}`)
              setCorrecting((c) => (c && c.line.check?.id === checkId ? { line: { ...c.line, check: stored } } : c))
            }
            return r.error
          }}
        />
      )}
      <ConfirmDialog
        open={!!removing}
        onClose={() => !removeSave.busy && closeRemove()}
        onConfirm={removeLine}
        loading={removeSave.busy}
        title={`Remove ${removing?.name ?? ''}`}
        message={removeMessage(removing, handlers.part)}
        confirmLabel="Remove"
        testId="ferm-remove-confirm"
      >
        <Box sx={{ mt: 1.5, '&:empty': { display: 'none' } }}>
          <DialogSave busy={removeSave.busy} error={removeSave.error} onRetry={() => void removeLine()} testId="ferm-remove" />
        </Box>
      </ConfirmDialog>
      <ConfirmDialog
        open={!!unchecking}
        onClose={() => setUnchecking(null)}
        onConfirm={async () => {
          const line = unchecking!
          setUnchecking(null)
          const r = await write((api) => api.uncheck(line.check!.id, line.check!.lock_version))
          if (r.error) setBanner({ severity: 'error', text: r.error })
        }}
        title={`Un-check ${unchecking?.name ?? ''}`}
        message="What it took goes back to its lot, and the line is to do again."
        confirmLabel="Un-check"
        confirmColor="primary"
        testId="ferm-uncheck-confirm"
      />
      <ConfirmDialog
        open={!!adding}
        onClose={() => setAdding(null)}
        onConfirm={async () => {
          const lines = adding!
          setAdding(null)
          const dry = lines.every((l) => l.kind === 'dry_hop')
          const type = (dry ? screen.add_types.dry_hop : screen.add_types.other) ?? screen.add_types.other ?? screen.add_types.dry_hop
          const on = lines[0]?.on
          if (type == null || !on) return
          const r = await write((api) => api.addStep(batchId, type, on) as unknown as Promise<{ data: FermWrite }>)
          if (r.error) setBanner({ severity: 'error', text: r.error })
          else {
            setBanner({ severity: 'success', text: `${dry ? 'Dry hop' : 'Addition'} added to the Gantt on ${dateText(on)}.` })
            void qc.invalidateQueries({ queryKey: ['production'] })
          }
        }}
        title="Add to the Gantt"
        message={adding ? `Adds ${adding.every((l) => l.kind === 'dry_hop') ? 'a Dry hop' : 'an Addition'} step on ${dateText(adding[0]?.on)} (day ${adding[0]?.day}), so it shows on the Gantt and the Brewery board. It's checkable either way.` : ''}
        confirmLabel="Add"
        confirmColor="primary"
        testId="ferm-add-to-gantt-confirm"
      />
    </Box>
  )
}
