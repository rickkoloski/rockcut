import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MutableRefObject } from 'react'
import { Link as RouterLink, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Box, Button, CircularProgress, ThemeProvider, Typography, type Theme } from '@mui/material'
import useLayout from '../../../hooks/useLayout'
import useSessionState from '../../../hooks/useSessionState'
import { countHeld, useEditGuard, useLiveInterval } from '../../../hooks/useLiveRefresh'
import { inDialog, pinsKeyOf, pinsOf, pinTurn, readingOf } from './livePins'
import { touchTheme } from './touchTheme'
import Stage from '../../../components/Stage'
import useAuth from '../../../hooks/useAuth'
import useTurnHold from '../../../hooks/useTurnHold'
import useUnsavedWarning from '../../../hooks/useUnsavedWarning'
import ConfirmDialog from '../../../components/ConfirmDialog'
import { ActingCancelled, recordedAs, staffCodeFailure } from '../../../lib/acting'
import { FlowsProvider, type CodeRun } from '../../production/Gantt/flows'
import useCheckOff, { brewDayDoneOn } from '../../../hooks/useCheckOff'
import { coloradoToday, firstName } from '../../../lib/tasks'
import { KettleFill, Readings, type ReadingAttrs, type ReadingWrite } from './Readings'
import { ReadingQueue, versionAfter, type QueueDeps, type RowEntry, type Version } from './readingQueue'
import type { EntryInfo } from './useReadingText'
import TargetsTable from './TargetsTable'
import TurnLog from './TurnLog'
import { ADD_PRESETS, buildStages, defaultOpen, keptOnMove, nowStage, openNow, stagesStorageKey, type StageBlock, type StageId } from './stages'
import { SugarPrompt, SwapPrompt } from './Prompts'
import BitteringPrompt from './BitteringPrompt'
import AddLineDialog, { type AddLinePreset } from './AddLineDialog'
import { NotesSection, PitchSection } from './TurnPitch'
import { SaveLine, type SaveState, type Write } from './common'
import { apiError } from './turnText'
import { UNCHECKED, changedByOther, typedCheck, typedNotes, typedReading, withTyped } from './refusedText'
import { TurnLineRow, TurnSaltRow } from './TurnLines'
import TurnHeader from './TurnHeader'
import useTurnTimers from '../../../hooks/useTurnTimers'
import useAlarm, { unlockAlarmSound, useWakeLock } from '../../../hooks/useAlarm'
import AlarmBell from '../../../components/AlarmBell'
import { nextTurnAlarm } from '../../../lib/alarmBell'
import AlarmBanner from '../../../components/AlarmBanner'
import { lineCountdowns, timerSource } from './turnTimers'
import { anchorTime, dayLabel, lineStage, saltStage, turnClock } from '../../../lib/turnTimes'
import CodeDialog, { type Asking } from './CodeDialog'
import StartDialog from './StartDialog'
import FinishDialog from './FinishDialog'
import ChangeDialog from './ChangeDialog'
import CorrectDialog from './CorrectDialog'
import CheckOffDialog from './CheckOffDialog'
import HistoryDialog from './HistoryDialog'
import {
  PART_WORDS,
  bitteringDraft,
  bitteringNo,
  fetchTurn,
  lineShown,
  newClientId,
  pitchSourcesKey,
  plannedPitchText,
  num,
  sacksToLb,
  switchedText,
  turnApi,
  turnKey,
  type Aim,
  type FinishPreview,
  type ReadingRow,
  type ItemLot,
  type TurnCheck,
  type TurnLine,
  type TurnPitch,
  type TurnSalt,
  type TurnScreen as TurnScreenData,
  type TurnLinkState,
} from '../../../lib/brewDay'

// D66 Stop 2 (spec §5, §6): the turn screen at /batches/:id/turns/:n. The
// lines in Brew Log order, each checked off as it goes in (a `used` movement
// per lot drawn); Start, Finish and Hand over; on the brewhouse device the
// screen holds its brewer's staff code (`useTurnHold`). Stop 3 (§5.4–5.7):
// the readings in the sheet's order, each saved on its own; the targets bar;
// the hop swap, the sugar offer and the bittering default; Add line on a
// recipe-less turn (`TurnReadings.tsx`). Stop 4 (§7): the Pitch section and
// the turn's notes (`TurnPitch.tsx`).
//
// D72 Stop 1 (spec §4, §9): the layout by width (`useLayout`), the header in
// three layouts with the targets table, the stages (`stages.ts`, `Stage`)
// with the Turn log, and the live refresh: every 12 s while the turn is in
// progress and the page is visible, never over a field being typed in, an
// open dialog, or a Saving / Not saved line (`useEditGuard`; Stop 6a gap 9:
// an open dialog holds it all, the field and those lines are pinned, `livePins`).

/** D72 §9: re-read while the turn is in progress, and (Stop 5) on a finished turn while this screen's Edit is on. */
const liveWhen = (editing: boolean) => (d: TurnScreenData | undefined) => d?.turn.status === 'in_progress' || (editing && d?.turn.status === 'finished')

/**
 * D72 Stop 4 (§10, decision 31): the turn screen sits in the schedule flows'
 * provider so Check off now is the Gantt's check-off (`useCheckOff`: the
 * early or late question, the move prompt, Undo). Its requests go through
 * the screen's own runner (the hold's code, else a code asked once).
 */
export default function TurnScreen() {
  const runRef = useRef<CodeRun | null>(null)
  const run = useMemo(
    () =>
      (<T,>(write: (code: string | undefined) => Promise<T>) => {
        const r = runRef.current
        return r ? r(write) : write(undefined)
      }) as CodeRun,
    [],
  )
  // Stop 5: a fresh screen per turn (Edit, the dialogs and the hold's prompts never carry to the next turn).
  const params = useParams()
  // Stop 6a gap 4 (decision 37): 48 px touch targets on the tablet, its dialogs and the code dialogs too.
  const layout = useLayout()
  return (
    <ThemeProvider theme={layout === 'tablet' ? touchTheme : sameTheme}>
      <FlowsProvider run={run}>
        <TurnScreenBody key={`${params.id}:${params.n}`} runRef={runRef} />
      </FlowsProvider>
    </ThemeProvider>
  )
}

/** Stop 7f: a time left half filled, at its row. */
const HALF_TIME: SaveState = { state: 'failed', refused: true, error: 'Enter the whole time, or clear it.' }

/** `m` with `key` set to `value`, or taken out when there's none. */
function withEntry(m: Record<string, string>, key: string, value: string | null): Record<string, string> {
  const next = { ...m }
  if (value) next[key] = value
  else delete next[key]
  return next
}

/** A save that may or may not have been stored: no answer, a timeout, or the server's own error. */
const lostSave = (e: { status?: number }) => !e.status || e.status >= 500 || e.status === 408

/** Nothing on the turn can be written any more: a refusal then isn't about the value. */
const closedTurn = (s: TurnScreenData) => !s.editable || s.batch.packaged || s.turn.status === 'not_started'

const sameTheme = (outer: Theme) => outer

// A staff code given for a check-off is kept this long, so its preview, the write and an Undo ask once.
const FLOW_CODE_MS = 2 * 60_000

function TurnScreenBody({ runRef }: { runRef: MutableRefObject<CodeRun | null> }) {
  const params = useParams()
  const batchId = Number(params.id)
  const n = Number(params.n)
  const qc = useQueryClient()
  const navigate = useNavigate()
  const isDevice = useAuth((s) => s.user?.kind === 'device')
  const [aim, setAim] = useState<Aim>('recipe')
  const key = turnKey(batchId, n, aim)
  // Stop 5 (§4.5, decision 15): Edit on a finished turn, for this screen only (not saved, not shared).
  const [editing, setEditing] = useState(false)
  const isLive = useMemo(() => liveWhen(editing), [editing])
  const refetchInterval = useLiveInterval<TurnScreenData>(isLive)
  // D73 Stop 7d (gap 14): opening a turn reads it, instead of trusting a copy up to 30 s old.
  const q = useQuery({ queryKey: key, queryFn: () => fetchTurn(batchId, n, aim), enabled: Number.isInteger(batchId) && Number.isInteger(n), placeholderData: (prev) => prev, refetchInterval, staleTime: 0 })
  const userId = useAuth((s) => s.user?.id ?? 0)
  // Stop 7b gap 8: the hold is kept in this tab's sessionStorage, so it names the account it belongs to.
  const holdKey = `${userId}:${batchId}:${n}`
  const layout = useLayout()
  const viewer = { id: userId, device: isDevice }
  // L2: Targets open or closed per person (and layout), and the stages per turn, for the browser session.
  const [targetsPick, setTargetsPick] = useSessionState<boolean | null>(`rockcut:turn-targets:${isDevice ? 'device' : 'user'}:${userId}:${layout}`, null)
  const targetsOpen = targetsPick ?? layout === 'desktop'
  const [stagePicks, setStagePicks] = useSessionState<Partial<Record<StageId, boolean>>>(stagesStorageKey(viewer, batchId, n), {})
  const [focusHeld, setFocusHeld] = useState(false)
  // Stop 6a gap 9: the reading being typed in (pinned, not held: the rest of the screen still refreshes).
  const [focusedReading, setFocusedReading] = useState<string | null>(null)

  const hold = useTurnHold((s) => s.holds[holdKey] ?? null)
  const holdApi = useTurnHold
  const [asking, setAsking] = useState<Asking | null>(null)
  const [oneShot, setOneShot] = useState(false)
  const [banner, setBanner] = useState<{ severity: 'error' | 'info' | 'success'; text: string; link?: { to: string; text: string } } | null>(null)
  const [saveStates, setSaves] = useState<Record<string, SaveState>>({})
  // D73 Stop 7f (gap 18): the time rows left half filled. Nothing was sent, and until they're completed or cleared
  // they're unsaved, pinned, and say so, whatever their last save did.
  const [halves, setHalves] = useState<Record<string, SaveState>>({})
  const saves = useMemo(() => ({ ...saveStates, ...halves }), [saveStates, halves])
  const setHalf = useCallback((row: string, half: boolean) => {
    const k = `reading:${row}`
    setHalves((m) => {
      if (half === k in m) return m
      const next = { ...m }
      if (half) next[k] = HALF_TIME
      else delete next[k]
      return next
    })
  }, [])
  // D73 (§4.3; Stop 7b gap 7): why a save was refused, on its row (by save key), until the row is written again.
  const [rowNotes, setRowNotes] = useState<Record<string, string>>({})
  // D73 Stop 7d (gaps 12, 13): each reading row's newest entry that isn't stored yet (`readingQueue`).
  const [entries, setEntries] = useState<Record<string, RowEntry>>({})
  // Stop 7e: the turn's notes, the same way; their version is the stored text.
  const [notesEntry, setNotesEntry] = useState<RowEntry<string>>({})
  // Stop 7e: a refused line someone else checked starts over (a new row), so un-checked it isn't what was typed.
  const [restarts, setRestarts] = useState<Record<string, number>>({})
  const [starting, setStarting] = useState(false)
  // §5.1 (at the gate): a Brew button opens a turn not started with Start open.
  const location = useLocation()
  const [autoStart, setAutoStart] = useState(() => !!(location.state as TurnLinkState | null)?.start)
  const [finishing, setFinishing] = useState<FinishPreview | null>(null)
  const [checkOff, setCheckOff] = useState<TurnScreenData['check_off']>(null)
  const { checkOffBrewDay } = useCheckOff()
  const [changing, setChanging] = useState<TurnLine | null>(null)
  const [correcting, setCorrecting] = useState<{ key: string; name: string; unit: string | null; check: TurnCheck; lots: ItemLot[]; stage: string } | null>(null)
  // D73 §4.4: a boil or flame out line being checked on a turn entered later, with its row's amount and lot.
  const [asked, setAsked] = useState<{ line: TurnLine; body: Record<string, unknown>; amount: string } | null>(null)
  const askedId = useRef<{ sent: string; id: string } | null>(null)
  const [history, setHistory] = useState(false)
  const [undoing, setUndoing] = useState(false)
  const [switched, setSwitched] = useState<Record<string, string>>({})
  const [suggested, setSuggested] = useState<Record<string, number>>({})
  const [adding, setAdding] = useState(false)
  const [addPreset, setAddPreset] = useState<AddLinePreset | null>(null)

  // D73 Stop 7b (gap 10): the Check off or Correct dialog's save is out, or it failed and the dialog is still open.
  const [dialogUnsaved, setDialogUnsaved] = useState(false)
  // The last save to end was refused, so leaving (asked while it was out) would lose its reason.
  const refusedRef = useRef(false)
  const wasRefused = useCallback(() => refusedRef.current, [])
  const unsaved = dialogUnsaved || Object.values(saves).some((s) => s.state !== 'saved')
  const unsavedDialog = useUnsavedWarning(unsaved, wasRefused)

  // The edit guard (L11): focus in a dialog or an open dialog holds a refetch back. Stop 6a gap 9 (§9): the
  // reading being typed in and each Saving / Not saved line or reading are pinned instead (`pinTurn`): a
  // refresh applies everything else, so another person's check shows while the typed value is kept.
  // D73: a Boil or Flame out time still being saved (typed, then Check pressed) is waited for, since the dialog starts from it.
  const askedReady = asked != null && !['reading:boil', 'reading:flame_out'].some((k) => saveStates[k]?.state === 'saving')
  const held = countHeld(focusHeld, !!asking, starting, autoStart, !!finishing, !!checkOff, !!changing, !!correcting, askedReady, history, adding, undoing)
  const pins = pinsOf(saves, focusedReading)
  const pinsRef = useRef(pins)
  pinsRef.current = pins
  const merge = useCallback((newest: TurnScreenData, shown: TurnScreenData) => pinTurn(newest, shown, pinsRef.current), [])
  const screen = useEditGuard(q.data, held, key, merge, pinsKeyOf(pins)).data
  // D73: a save redraws its row, and a field that goes away with the focus in it says nothing: let go of its pin.
  useEffect(() => {
    if (focusedReading && readingOf(document.activeElement) !== focusedReading) setFocusedReading(null)
  }, [focusedReading, screen])

  // D72 Stop 3 (spec §6): the timers, the alarm and the wake lock, on the signed-in account's bell (a device's own,
  // never its holder's: decision 21).
  const turnAlarm = useAuth((s) => s.turnAlarm)
  const setTurnAlarm = useAuth((s) => s.setTurnAlarm)
  const brewing = screen?.turn.status === 'in_progress'
  const source = useMemo(() => (screen ? timerSource(screen) : null), [screen])
  // D73: a finished turn under Edit needs the running clock too (its times' day buttons and On schedule).
  // §4.4: on a turn entered later that clock is all that runs: no timers, countdowns, alarm, or wake lock.
  const timed = brewing && !screen?.turn.entered_later
  const timers = useTurnTimers(source, timed, brewing || editing)
  const clock = useMemo(() => (screen ? turnClock(screen, timers.now) : null), [screen, timers.now])
  const alarm = useAlarm({ ledgerKey: `rockcut:turn-alarm:${batchId}:${n}`, events: timers.events, now: timers.now, enabled: timed && turnAlarm !== 'off' })
  const wake = useWakeLock(timed && turnAlarm === 'alarm_wake')
  const countdowns = useMemo(() => (source && timed ? lineCountdowns(source, timers.now) : {}), [source, timed, timers.now])
  // Stop 6b gap 9: a stage open because it was Now stays open when someone's change moves Now (`keptOnMove`).
  const nowId = useMemo(() => nowStage(screen), [screen])
  const [carried, setCarried] = useState<{ now: StageId | null; kept: StageId[] }>({ now: nowId, kept: [] })
  if (carried.now !== nowId) setCarried((c) => ({ now: nowId, kept: nowId == null ? [] : keptOnMove(c.now, nowId, c.kept) }))

  // The hold's idle clock (decision 16): a tick forgets it once it's idle too long.
  useEffect(() => {
    if (!isDevice) return
    const t = setInterval(() => holdApi.getState().get(holdKey), 5_000)
    return () => clearInterval(t)
  }, [isDevice, holdKey, holdApi])

  const askCode = useCallback(
    (title: string, helper: string, error: string | null = null) =>
      new Promise<string | null>((resolve) => setAsking((a) => ({ title, helper, error, attempt: (a?.attempt ?? 0) + 1, resolve }))),
    [],
  )

  /**
   * One write. People: as themselves. The device: with the hold's code, or
   * after asking for one (it becomes the hold unless `once`). A refused code
   * asks again. Null when the code dialog was cancelled.
   */
  const run = useCallback(
    async (write: Write, opts: { title?: string; once?: boolean; becomesHolder?: boolean } = {}): Promise<TurnScreenData | null> => {
      // The answer is the newest there is: a read still out was asked for before it, and would put the old values back.
      const take = async (data: TurnScreenData) => {
        await qc.cancelQueries({ queryKey: key })
        qc.setQueryData(key, data)
        return data
      }
      if (!isDevice) {
        return take((await write(undefined)).data.data)
      }
      // Stop 5 (§4.5): on a finished turn (Edit) every correction asks for its own code; nothing becomes the hold.
      const finishedTurn = q.data?.turn.status === 'finished'
      const once = opts.once || oneShot || finishedTurn
      let code = once || opts.becomesHolder ? null : (holdApi.getState().get(holdKey)?.code ?? null)
      // Stop 7b gap 11: no hold (30 idle minutes, a new tab): the code asked for becomes the brewer's, here and on the
      // server, as a Join does (the holder and the Turn log's "joined" line), so every screen names the same brewer.
      const newHolder = !once && !opts.becomesHolder && !code
      let error: string | null = null
      const helper = finishedTurn
        ? 'Records this correction as yours. Each correction asks for a code.'
        : once
        ? 'Records this change as yours. The screen keeps its brewer.'
        : 'Records who is brewing. Kept for this turn until Finish, Hand over, or 30 minutes without a change.'
      for (;;) {
        if (!code) {
          code = await askCode(opts.title ?? "Who's brewing?", helper, error)
          if (!code) return null
        }
        try {
          const res = await write(code)
          setAsking(null)
          if (once) setOneShot(false)
          else holdApi.getState().hold(holdKey, code, recordedAs(res) ?? '')
          let data = res.data.data
          if (newHolder && data.turn.status === 'in_progress') {
            // The same person on this device already holding it changes nothing (the API's own rule).
            try {
              data = (await turnApi(code, aim).handOver(batchId, n, data.turn.lock_version, true)).data.data
            } catch {
              // The write is saved; the next refresh shows the holder as it is.
            }
          }
          return await take(data)
        } catch (err) {
          const f = staffCodeFailure(err)
          if (!f) {
            setAsking(null)
            if (once) setOneShot(false)
            throw err
          }
          if (!once && !opts.becomesHolder) holdApi.getState().forget(holdKey)
          error = f.message
          code = null
        }
      }
    },
    [isDevice, oneShot, holdKey, holdApi, askCode, qc, key, q.data?.turn.status, aim, batchId, n],
  )

  // D72 Stop 4: the schedule flows' runner (Check off now and its Undo). People: as themselves. The
  // device: the hold's code, else the code given for the last check-off (2 minutes), else one asked for.
  const flowCode = useRef<{ code: string; at: number } | null>(null)
  const codeRun = useMemo(
    () =>
      (async <T,>(write: (code: string | undefined) => Promise<T>): Promise<T> => {
      if (!isDevice) return write(undefined)
      const recent = flowCode.current && Date.now() - flowCode.current.at < FLOW_CODE_MS ? flowCode.current.code : null
      let code = holdApi.getState().get(holdKey)?.code ?? recent
      let error: string | null = null
      for (;;) {
        if (!code) {
          code = await askCode('Check off', 'Records this check-off as yours. The screen keeps its brewer.', error)
          if (!code) throw new ActingCancelled()
        }
        try {
          const res = await write(code)
          setAsking(null)
          flowCode.current = { code, at: Date.now() }
          return res
        } catch (err) {
          const f = staffCodeFailure(err)
          if (!f) {
            setAsking(null)
            throw err
          }
          flowCode.current = null
          error = f.message
          code = null
        }
      }
    }) as CodeRun,
    [isDevice, holdKey, holdApi, askCode],
  )
  useLayoutEffect(() => {
    runRef.current = codeRun
  })

  // D72 Stop 4 (§10, L15): Check off now, through the Gantt's flow, on the day's brew date (D73 Stop 7g).
  const checkOffDay = async (step: NonNullable<TurnScreenData['check_off']>) => {
    const r = await checkOffBrewDay({ id: step.step_id, name: step.name, batch_id: batchId, brewed_on: step.brewed_on }, screen?.batch.label ?? null)
    if (r?.ok) {
      void qc.invalidateQueries({ queryKey: ['turn', batchId] })
      void qc.invalidateQueries({ queryKey: ['batch', batchId] })
    } else if (r && !r.ok && r.error) setBanner({ severity: 'error', text: r.error })
  }

  /** A refusal: the sentence on top; a stale one reloads the turn. */
  const refused = useCallback(
    (err: unknown) => {
      const e = apiError(err)
      refusedRef.current = true
      setBanner({ severity: 'error', text: e.message })
      if (e.status === 409 || e.status === 404) void q.refetch()
      return e
    },
    [q],
  )

  const setRowNote = (k: string, text: string | null) => setRowNotes((m) => withEntry(m, k, text))

  /** Gap 7: someone else changed it: the row says so, with what was typed here, and shows what it is now. */
  const sayAtRow = (k: string, message: string, typed: string | null) => {
    refusedRef.current = true
    setBanner(null)
    setRowNote(k, withTyped(message, typed))
    // Saved with Enter (or given back the focus by the code dialog), the field would keep its old value (`livePins`).
    void q.refetch().then(() => setFocusedReading((f) => (k === `reading:${f}` ? null : f)))
  }

  // D73 Stop 7d: a reading row's saves, one at a time (`readingQueue`). It outlives a render, so it reads the newest of these.
  const latest = useRef({ run, aim, key, refused, setRowNote, sayAtRow, refetch: q.refetch })
  useLayoutEffect(() => {
    latest.current = { run, aim, key, refused, setRowNote, sayAtRow, refetch: q.refetch }
  })
  /** Stop 7e: a reason said at a row moves on top when the turn itself was closed meanwhile (its start undone, the batch packaged). */
  const sayIfClosed = (k: string, message: string) => {
    void latest.current.refetch().then(({ data }) => {
      if (!data || !closedTurn(data)) return
      setBanner({ severity: 'error', text: message })
      latest.current.setRowNote(k, null)
      setSaves((s) => (s[k]?.error === message ? { ...s, [k]: { ...s[k], error: undefined } } : s))
    })
  }
  /** What both queues do with a row. `saveKey`: the row's key in `saves` and `rowNotes`. */
  const queueOf = <B,>(saveKey: (row: string) => string, put: (row: string, entry: RowEntry<B>) => void, own: Pick<QueueDeps<B>, 'send' | 'after'>) => {
    const queue: ReadingQueue<B> = new ReadingQueue<B>({
      ...own,
      outcome: (err) => {
        const e = apiError(err)
        return { kind: lostSave(e) ? 'lost' : changedByOther(e) ? 'stale' : e.code === 'stale_schedule' ? 'moved' : e.status === 422 ? 'value' : 'refused', message: e.message }
      },
      show: (row, entry, save) => {
        const k = saveKey(row)
        put(row, entry)
        setSaves((s) => {
          const next = { ...s }
          if (save == null) delete next[k]
          else next[k] = save.state === 'failed' ? { ...save, retry: () => (startEntry(k), queue.retry(row)) } : save
          return next
        })
      },
      refused: (row, err, kind, press) => {
        const k = saveKey(row)
        const { message } = apiError(err)
        if (kind === 'refused') return void latest.current.refused(err)
        refusedRef.current = true
        if (kind === 'moved') {
          // §4.3: a step before it changed. The row says so and its button takes the new time; nothing saves by itself.
          const planned = (err as { response?: { data?: { planned_at?: string | null } } }).response?.data?.planned_at ?? null
          latest.current.setRowNote(k, message)
          qc.setQueryData<TurnScreenData>(latest.current.key, (d) => d && { ...d, planned_times: withEntry(d.planned_times ?? {}, row, planned) })
          return void latest.current.refetch()
        }
        // Stop 7e: the row says why, beside what was typed (`show`); after Now or On schedule nothing was.
        if (press) latest.current.setRowNote(k, message)
        sayIfClosed(k, message)
      },
      conflict: (row, message, newest) => latest.current.sayAtRow(saveKey(row), message, newest.typed),
      saved: () => setBanner(null),
    })
    return queue
  }
  const [readingQueue] = useState(() =>
    queueOf<Version>((row) => `reading:${row}`, (row, entry) => setEntries((m) => ({ ...m, [row]: entry })), {
      send: async (row, e) => {
        const res = await latest.current.run((code) => {
          const api = turnApi(code, latest.current.aim)
          // No reading there (0): a clear is refused if someone has entered one since.
          if (e.attrs == null) return api.clearReading(batchId, n, row, e.base ?? 0)
          return api.reading(batchId, n, { key: row, ...e.attrs, ...(e.base == null ? {} : { lock_version: e.base }), client_id: e.clientId })
        })
        return res && { version: res.readings[row]?.lock_version ?? null }
      },
      after: versionAfter,
    }),
  )
  // Stop 7e: the notes' saves. The API answers the same text again without writing, as it does a reading's `client_id`.
  const [notesQueue] = useState(() => {
    const textOf = (e: { attrs: ReadingAttrs }) => (e.attrs && 'value' in e.attrs ? (e.attrs.value ?? '') : '')
    return queueOf<string>((row) => row, (_row, entry) => setNotesEntry(entry), {
      send: async (_row, e) => {
        const res = await latest.current.run((code) => turnApi(code, latest.current.aim).notes(batchId, n, textOf(e), e.base))
        return res && { version: res.notes ?? '' }
      },
      after: (e) => textOf(e).trim(),
    })
  })
  /** A reading or the notes entered or tried again: what was said about the last one goes. */
  const startEntry = (k: string) => {
    refusedRef.current = false
    latest.current.setRowNote(k, null)
  }

  if (q.isLoading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', mt: 6 }}>
        <CircularProgress aria-label="Loading" />
      </Box>
    )
  }
  if (q.isError || !screen || !clock) {
    return (
      <Box sx={{ p: 2 }}>
        {unsavedDialog}
        <Alert severity="error" data-testid="turn-load-error">
          {q.error ? apiError(q.error).message : 'Turn not found.'}
        </Alert>
        <Button sx={{ mt: 2 }} component={RouterLink} to={`/batches/${batchId}`}>
          Back to the batch
        </Button>
      </Box>
    )
  }

  const { batch, turn } = screen
  const started = turn.status !== 'not_started'
  const enteredLater = !!turn.entered_later
  const canWrite = screen.editable && !batch.packaged
  // D73 Stop 7g: the day Check off now asks about (the header's step is the same one, so it stays as the question closes).
  const checkOffOn = brewDayDoneOn(checkOff ?? screen.brew_day_step ?? {})
  // Once Start closes, a reload or Back doesn't open it again.
  const endAutoStart = () => {
    if (!autoStart) return
    setAutoStart(false)
    navigate(location.pathname + location.search, { replace: true, state: null })
  }
  const canCheck = canWrite && (turn.status === 'in_progress' || (turn.status === 'finished' && editing))
  // D72 Stop 2 (decisions 11, 12, 15): the ⋮ menus and "+ Add addition" before Start and while brewing; on a finished
  // turn only under Edit (Stop 5's hook: `editing`). Lines change before Start on a turn that has its row.
  const linesEditable = canWrite && (turn.status !== 'finished' || editing) && (started || turn.id != null)
  const holderName = isDevice ? (hold?.name ?? null) : null

  /** `typed`: what was entered, for the row's reason when someone else changed it first. */
  const save = (lineKey: string, write: Write, after?: (s: TurnScreenData) => void, onRefused?: (e: ReturnType<typeof apiError>, err: unknown) => boolean, typed: string | null = null) => {
    const attempt = async () => {
      refusedRef.current = false
      setRowNote(lineKey, null)
      setSaves((s) => ({ ...s, [lineKey]: { state: 'saving' } }))
      try {
        const res = await run(write)
        if (!res) {
          setSaves((s) => {
            const next = { ...s }
            delete next[lineKey]
            return next
          })
          return
        }
        setSaves((s) => ({ ...s, [lineKey]: { state: 'saved' } }))
        setBanner(null)
        after?.(res)
      } catch (err) {
        const e = apiError(err)
        if (!lostSave(e)) {
          // Refused (not lost): nothing to retry; the line shows what it is now.
          setSaves((s) => {
            const next = { ...s }
            delete next[lineKey]
            return next
          })
          if (onRefused?.(e, err)) return
          if (changedByOther(e)) sayAtRow(lineKey, e.message, typed)
          else refused(err)
        } else {
          setSaves((s) => ({ ...s, [lineKey]: { state: 'failed', error: e.message, retry: attempt } }))
        }
      }
    }
    void attempt()
  }

  const api = (code: string | undefined) => turnApi(code, aim)

  /** Gap 10: a dialog's save, which the leave warning covers until it's saved or the dialog closes. Null: saved, or the code dialog was cancelled. */
  const dialogSave = async (write: () => Promise<string | null>): Promise<string | null> => {
    refusedRef.current = false
    setDialogUnsaved(true)
    const refusal = await write()
    setDialogUnsaved(refusal != null)
    return refusal
  }

  // §5.4: one reading, saved on its own (Saving / Saved / Not saved + Retry; the leave guard counts it).
  const writeReading: ReadingWrite = (row, attrs, { base, back, draft }) => {
    const entry = (a: typeof attrs) => ({ attrs: a, typed: typedReading(row, a, clock.days[0]), clientId: newClientId(), base })
    if (readingQueue.enter(row.key, { ...entry(attrs), ...(draft === undefined ? {} : { under: entry(draft) }) }, back)) startEntry(`reading:${row.key}`)
  }

  /** L8, decision 18: a line added on brew day. Null when added, else the refusal. */
  const addLine = async (body: Record<string, unknown>, done?: string): Promise<string | null> => {
    try {
      const res = await run((code) => api(code).addLine(batchId, n, body))
      if (res) {
        setAdding(false)
        setAddPreset(null)
        setBanner({ severity: 'success', text: done ?? 'Line added. Check it off when it goes in.' })
      }
      return null
    } catch (err) {
      const e = apiError(err)
      if (e.status === 409) {
        refused(err)
        return null
      }
      return e.message
    }
  }

  const removeAdded = async (line: TurnLine) => {
    try {
      const res = await run((code) => api(code).removeLine(batchId, n, line.id!))
      if (res) setBanner({ severity: 'success', text: `${line.name} removed.` })
    } catch (err) {
      refused(err)
    }
  }

  // D72 Stop 4 (Stop 3 lead decision 3): a brew-day salt added by mistake.
  const removeSalt = async (salt: TurnSalt) => {
    try {
      const res = await run((code) => api(code).removeSalt(batchId, n, salt.salt_id))
      if (res) setBanner({ severity: 'success', text: `${salt.name} removed.` })
    } catch (err) {
      refused(err)
    }
  }

  // Stop 4 (§7.1): a pitch, saved like a check (one client id per pitch, kept by Retry).
  const pitchNow = (body: Record<string, unknown>) => {
    const clientId = newClientId()
    save('pitch', (code) => api(code).pitch(batchId, n, { ...body, client_id: clientId }), () => {
      void qc.invalidateQueries({ queryKey: ['production'] })
      void qc.invalidateQueries({ queryKey: ['batch', batchId] })
      void qc.invalidateQueries({ queryKey: ['yeast_brinks'] })
    })
  }

  /** Change or Link a source: null when done, else the refusal (shown in the dialog). */
  const pitchWrite = async (write: Write): Promise<string | null> => {
    try {
      const res = await run(write)
      if (res) {
        void qc.invalidateQueries({ queryKey: ['production'] })
        void qc.invalidateQueries({ queryKey: ['batch', batchId] })
        void qc.invalidateQueries({ queryKey: ['yeast_brinks'] })
      }
      return null
    } catch (err) {
      const e = apiError(err)
      if (e.status === 409 || e.status === 404) void q.refetch()
      return e.message
    }
  }

  // D72 Stop 4 (§7.1): the planned pitch source from the Post Boil pitch line (its own endpoint; the device's staff code).
  const plannedSource = async (key: string) => {
    const refusal = await pitchWrite((code) => api(code).plannedSource(batchId, n, key, screen.batch.lock_version))
    if (!refusal) {
      void qc.invalidateQueries({ queryKey: ['turn', batchId] })
      void qc.invalidateQueries({ queryKey: pitchSourcesKey(batchId) })
    }
    return refusal
  }

  const removePitch = async (p: TurnPitch) => {
    try {
      const res = await run((code) => api(code).removePitch(p.id, p.lock_version))
      if (res) {
        setBanner({ severity: 'success', text: 'Pitch removed.' })
        void qc.invalidateQueries({ queryKey: ['production'] })
        void qc.invalidateQueries({ queryKey: ['batch', batchId] })
        void qc.invalidateQueries({ queryKey: ['yeast_brinks'] })
      }
    } catch (err) {
      refused(err)
    }
  }

  const saveNotes = (text: string, { base, back }: EntryInfo<string>) => {
    if (notesQueue.enter('notes', { attrs: { value: text }, typed: typedNotes(text), clientId: newClientId(), base }, back)) startEntry('notes')
  }

  // D72 7094: the answer is kept on the server; the refetched screen shows "Draft … made · Open".
  const answerBittering = async (send: () => Promise<unknown>) => {
    try {
      await send()
      await qc.invalidateQueries({ queryKey: ['turn', batchId] })
    } catch (err) {
      refused(err)
    }
  }

  const readingsOn = canWrite && (turn.status === 'in_progress' || (turn.status === 'finished' && editing))
  const readings = (rows: ReadingRow[]) => (rows.length ? <Readings rows={rows} screen={screen} canWrite={readingsOn} saves={saves} entries={entries} onWrite={writeReading} times={{ clock, planned: screen.planned_times ?? {}, onHalf: setHalf }} notes={rowNotes} /> : null)

  const lotsOf = (item: string | null | undefined) => (item ? (screen.lots[item] ?? []) : [])

  const checkLine = (line: TurnLine | TurnSalt, body: Record<string, unknown>) => {
    unlockAlarmSound()
    const clientId = newClientId()
    const amount = body.amount ?? sacksToLb(String(body.sacks ?? ''), String(body.loose ?? ''), 'pack_size' in line ? line.pack_size : null)
    const typed = typedCheck(body, `${num(amount as string)} ${line.unit ?? ''}`.trim(), lotsOf(line.item), clock.days[0])
    const target = 'salt_id' in line ? { salt_id: line.salt_id, salt_part: line.salt_part } : { line_id: line.id }
    save(
      line.key,
      (code) => api(code).check(batchId, n, { ...target, ...body, client_id: clientId }),
      (s) => {
        const text = switchedText(s.switched, line.unit)
        setSwitched((m) => ({ ...m, [line.key]: text ?? '' }))
      },
      // Stop 7e: refused, what was typed stays on the line with the reason, as a reading's does.
      (e, err) => {
        if (changedByOther(e)) return false
        const value = e.status === 422
        setSaves((s) => ({ ...s, [line.key]: { state: 'failed', refused: true, ...(value ? { error: e.message } : {}) } }))
        refusedRef.current = true
        if (value) sayIfClosed(line.key, e.message)
        else refused(err)
        return true
      },
      typed,
    )
  }

  /** A refused line changed: its reason goes, and with what was there before, all of it. */
  const editedLine = (k: string, back: boolean, checked = false) => {
    if (checked) setRestarts((m) => ({ ...m, [k]: (m[k] ?? 0) + 1 }))
    setSaves((s) => {
      if (!s[k]?.refused || (!back && s[k].error === undefined)) return s
      const next = { ...s }
      if (back) delete next[k]
      else next[k] = { ...s[k], error: undefined }
      return next
    })
  }

  /** D73 §4.4: the Check off dialog's save. Null when saved (or the code dialog was cancelled), else the refusal, shown there. */
  const checkAsked = async (added: Record<string, unknown>): Promise<string | null> => {
    if (!asked) return null
    const { line, body } = asked
    const data = { line_id: line.id, ...body, ...added }
    // The same check sent again after a lost answer is one check; a changed one is another.
    const sent = JSON.stringify(data)
    if (askedId.current?.sent !== sent) askedId.current = { sent, id: newClientId() }
    const { id } = askedId.current
    setRowNote(line.key, null)
    try {
      const res = await run((code) => api(code).check(batchId, n, { ...data, client_id: id }))
      if (!res) return null
      setAsked(null)
      setBanner(null)
      setSaves((s) => ({ ...s, [line.key]: { state: 'saved' } }))
      setSwitched((m) => ({ ...m, [line.key]: switchedText(res.switched, line.unit) ?? '' }))
      return null
    } catch (err) {
      const e = apiError(err)
      if (e.status !== 409) return e.message
      // Someone else checked it: the line says who, and shows it.
      setAsked(null)
      if (changedByOther(e)) sayAtRow(line.key, e.message, typedCheck(data, asked.amount, lotsOf(line.item), clock.days[0]))
      else refused(err)
      return null
    }
  }

  const uncheck = (lineKey: string, check: TurnCheck) =>
    save(lineKey, (code) => api(code).uncheck(check.id, check.lock_version), undefined, (e) => {
      if (e.status !== 404) return false
      sayAtRow(lineKey, UNCHECKED, null)
      return true
    })

  /** Correct's save. Null when saved (or the code dialog was cancelled), else the refusal, shown there. */
  const correctCheck = async (body: Record<string, unknown>): Promise<string | null> => {
    if (!correcting) return null
    const { key: lineKey, check, unit, lots } = correcting
    setRowNote(lineKey, null)
    try {
      const res = await run((code) => api(code).correct(check.id, { ...body, lock_version: check.lock_version }))
      if (res) setCorrecting(null)
      return null
    } catch (err) {
      const e = apiError(err)
      if (e.status !== 409 && e.status !== 404) return e.message
      setCorrecting(null)
      if (changedByOther(e) || e.status === 404) sayAtRow(lineKey, e.status === 404 ? UNCHECKED : e.message, typedCheck(body, `${num(body.amount as string)} ${unit ?? ''}`.trim(), lots, clock.days[0]))
      else refused(err)
      return null
    }
  }

  /** Null when started (or the code dialog was cancelled: `cancelled`); else the refusal, shown in the dialog. */
  const startTurn = async (body: Record<string, unknown>): Promise<string | null> => {
    unlockAlarmSound()
    try {
      const res = await run((code) => api(code).start(batchId, n, { ...body, lock_version: turn.lock_version }), { title: `Start turn ${n}: who's brewing?` })
      if (!res) return 'cancelled'
      void qc.invalidateQueries({ queryKey: ['production'] })
      void qc.invalidateQueries({ queryKey: ['batch', batchId] })
      setBanner({ severity: 'success', text: `Turn ${n} started.` })
      return null
    } catch (err) {
      const e = apiError(err)
      if (e.status === 409) {
        refused(err)
        return null
      }
      return e.message
    }
  }

  const askFinish = async () => {
    try {
      const res = await turnApi(undefined).finishPreview(batchId, n)
      setFinishing(res.data.data.preview)
    } catch (err) {
      refused(err)
    }
  }

  const finish = async () => {
    try {
      const res = await run((code) => api(code).finish(batchId, n, turn.lock_version))
      setFinishing(null)
      if (!res) return
      holdApi.getState().forget(holdKey)
      setEditing(false)
      void qc.invalidateQueries({ queryKey: ['production'] })
      setBanner({ severity: 'success', text: `Turn ${n} finished.` })
      if (res.check_off) setCheckOff(res.check_off)
    } catch (err) {
      setFinishing(null)
      refused(err)
    }
  }

  const handOver = async (join = false) => {
    try {
      const res = await run((code) => api(code).handOver(batchId, n, turn.lock_version, join), { title: join ? 'Join: whose code?' : 'Hand over: the next brewer', becomesHolder: true })
      if (res) setBanner({ severity: 'info', text: `${res.turn.holder?.name ?? 'The next brewer'} is brewing.` })
    } catch (err) {
      refused(err)
    }
  }

  // LEAD 4: Undo start. The server decides who may (holder or a manager) and refuses once anything is recorded.
  const undoStart = async () => {
    try {
      const res = await run((code) => api(code).undoStart(batchId, n, turn.lock_version), { title: 'Undo start: whose code?' })
      if (!res) return
      holdApi.getState().forget(holdKey)
      void qc.invalidateQueries({ queryKey: ['production'] })
      void qc.invalidateQueries({ queryKey: ['batch', batchId] })
      setBanner({ severity: 'success', text: res.batch.status === 'planned' ? `Turn ${n}'s start is undone. The batch is planned again.` : `Turn ${n}'s start is undone.` })
    } catch (err) {
      refused(err)
    }
  }

  const join = async () => {
    // D72 Stop 3: Join writes a "joined" event, so the header names this device; it unlocks the alarm's sound.
    unlockAlarmSound()
    await handOver(true)
  }

  // Stop 7b (gap 11): the API's own rule (`BrewDay.undo_start`): any reading, or notes, on the turn.
  const hasReadings = Object.keys(screen.readings).length > 0 || !!screen.notes?.trim()

  const later = screen.lines.filter((l) => l.group === 'later' && !l.skipped)
  const gristOf = (b: StageBlock) => b.lines.filter((l) => l.unit === 'lb')
  const gristTotal = (b: StageBlock) => gristOf(b).reduce((t, l) => t + Number(l.check?.amount ?? l.planned ?? 0), 0)

  // Decision 25: the bittering prompt sits under its hop's line (the first bittering line in the Boil).
  const bitteringLine = screen.lines.find((l) => l.bittering && l.group === 'boil' && !l.skipped)
  const bitteringPrompt = started && !isDevice && (
    <BitteringPrompt
      offer={screen.bittering_default}
      drafts={screen.bittering_drafts ?? []}
      onYes={(o) => answerBittering(() => bitteringDraft(batchId, n, o.suggested_lb))}
      onNo={() => answerBittering(() => bitteringNo(batchId, n))}
    />
  )

  const lineRow = (line: TurnLine) => (
    <TurnLineRow
      key={`${line.key}:${suggested[String(line.id ?? line.version_line_id)] ?? ''}:${restarts[line.key] ?? 0}`}
      line={line}
      lots={line.item ? (screen.lots[line.item] ?? []) : []}
      hop={line.id != null ? screen.hops?.[String(line.id)] : undefined}
      started={started}
      canCheck={canCheck && line.id != null}
      menuOn={linesEditable}
      isDevice={isDevice}
      clock={clock}
      onChange={linesEditable && !line.check && !line.added_on_brew_day && (line.id != null || line.version_line_id != null) ? () => setChanging(line) : null}
      onRemove={linesEditable && line.added_on_brew_day && !line.check && line.id != null ? () => void removeAdded(line) : null}
      countdown={line.id != null ? countdowns[String(line.id)] : null}
      suggested={suggested[String(line.id ?? line.version_line_id)]}
      enteredLater={enteredLater}
      onAsk={(body, amount) => setAsked({ line, body, amount })}
      save={saves[line.key]}
      note={rowNotes[line.key]}
      switched={switched[line.key] || null}
      onCheck={(body) => checkLine(line, body)}
      onEdited={(back, checked) => editedLine(line.key, back, checked)}
      onUncheck={(c) => uncheck(line.key, c)}
      onCorrect={(c) => setCorrecting({ key: line.key, name: line.name, unit: line.unit, check: c, lots: line.item ? (screen.lots[line.item] ?? []) : [], stage: lineStage(line) })}
      extra={bitteringLine && line.key === bitteringLine.key ? bitteringPrompt : null}
    />
  )

  const saltRow = (salt: TurnSalt) => (
    <TurnSaltRow
      key={`${salt.key}:${restarts[salt.key] ?? 0}`}
      salt={salt}
      lots={screen.lots[salt.item] ?? []}
      started={started}
      canCheck={canCheck}
      menuOn={linesEditable}
      isDevice={isDevice}
      clock={clock}
      enteredLater={enteredLater}
      save={saves[salt.key]}
      note={rowNotes[salt.key]}
      onRemove={linesEditable && salt.added_on_brew_day && !salt.check ? () => void removeSalt(salt) : null}
      onCheck={(body) => checkLine(salt, body)}
      onEdited={(back, checked) => editedLine(salt.key, back, checked)}
      onUncheck={(c) => uncheck(salt.key, c)}
      onCorrect={(c) => setCorrecting({ key: salt.key, name: `${salt.name} (${PART_WORDS[salt.salt_part]})`, unit: salt.unit, check: c, lots: screen.lots[salt.item] ?? [], stage: saltStage(salt.salt_part, c.salt_timing) })}
    />
  )

  const phone = layout === 'phone'
  const stages = buildStages(screen)
  const open = openNow([...defaultOpen(screen, stages), ...carried.kept], stagePicks)
  const toggleStage = (id: StageId, isOpen: boolean) => setStagePicks((picks) => ({ ...picks, [id]: isOpen }))

  // D66's section test ids stay on the blocks: Mash's lines are the grist.
  const BLOCK_IDS: Record<string, string> = { mash: 'grist' }
  const subheading = (title: string) => (
    <Typography component="h3" sx={{ fontSize: 13, fontWeight: 700, letterSpacing: '.02em', color: 'success.dark', pt: 1, borderTop: '1px solid', borderColor: 'divider' }}>
      {title.toUpperCase()}
    </Typography>
  )

  const prompts = started && (
    <>
      <SwapPrompt
        swap={screen.swap}
        aim={aim}
        onAim={setAim}
        onSuggest={(lineId, lb) => {
          setSuggested((m) => ({ ...m, [String(lineId)]: Math.round(lb * 100) / 100 }))
          setBanner({ severity: 'info', text: `The hop's amount is set to ${num(lb, 2)} lb. Check it off when it goes in.` })
        }}
      />
      {!bitteringLine && bitteringPrompt}
    </>
  )

  // Decision 11: "+ Add addition" at the bottom of a stage's lines, with the stage's use (ADD_PRESETS).
  const addButton = (b: StageBlock) => {
    const entry = Object.entries(ADD_PRESETS).find(([, p]) => p.block === b.key)
    if (!entry || !linesEditable) return null
    const [stage, preset] = entry
    return (
      <Button
        variant="outlined"
        size="small"
        onClick={() => {
          setAddPreset({ section: preset.section, use: preset.use, saltTiming: preset.saltTiming })
          setAdding(true)
        }}
        sx={{ alignSelf: 'flex-start', borderStyle: 'dashed', minHeight: phone ? 44 : layout === 'tablet' ? 48 : 32, mt: 0.5 }}
        data-testid={`turn-add-addition-${stage}`}
      >
        + Add addition
      </Button>
    )
  }

  const blockBody = (b: StageBlock) => {
    const id = BLOCK_IDS[b.key] ?? b.key
    const grist = b.key === 'mash' ? gristOf(b) : []
    return (
      <Box key={b.key} data-testid={`turn-section-${id}`} sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
        {b.title && subheading(b.title)}
        {b.lines.map(lineRow)}
        {b.salts.map(saltRow)}
        {addButton(b)}
        {grist.length > 0 && (
          <Typography variant="body2" sx={{ mt: 0.5, fontWeight: 600 }} data-testid={`turn-section-${id}-total`}>
            Total grist {num(gristTotal(b), 1)} lb
          </Typography>
        )}
        {b.key === 'boil' && prompts}
        {b.key === 'pitch' && screen.yeast ? (
          <PitchSection
            screen={screen}
            canWrite={readingsOn}
            saveLine={<SaveLine save={saves.pitch} />}
            readings={readings(b.readings)}
            onPitch={pitchNow}
            onRemove={removePitch}
            onCorrect={(p, body) => pitchWrite((code) => api(code).correctPitch(p.id, body))}
            onLink={(p, body) => pitchWrite((code) => api(code).linkSource(p.id, body))}
            onPlannedSource={readingsOn && !screen.batch.packaged ? plannedSource : null}
          />
        ) : (
          readings(b.readings)
        )}
        {b.key === 'boil' && started && (
          <SugarPrompt
            offer={screen.sugar}
            canWrite={readingsOn}
            onAdd={(o) => void addLine({ section: 'sugar', product_id: o.product_id, amount_text: `${o.lb} lb`, use: 'kettle', client_id: newClientId() }, `${o.name} added to the kettle lines. Check it off when it goes in.`)}
          />
        )}
        {b.lines.length === 0 && b.salts.length === 0 && b.readings.length === 0 && !(b.key === 'pitch' && screen.yeast) && !(linesEditable && Object.values(ADD_PRESETS).some((p) => p.block === b.key)) && (
          <Typography variant="body2" color="text.secondary">
            Nothing on this turn.
          </Typography>
        )}
      </Box>
    )
  }

  const stageBody = (s: (typeof stages)[number]) => {
    switch (s.id) {
      case 'log':
        return <TurnLog events={s.events} brewDate={turn.brew_date} />
      case 'notes':
        return (
          <Box data-testid="turn-section-notes">
            <NotesSection screen={screen} canWrite={readingsOn} entry={notesEntry} note={rowNotes.notes} saveLine={<SaveLine save={saves.notes} />} onSave={saveNotes} onHistory={() => setHistory(true)} />
          </Box>
        )
      case 'later':
        return (
          <Box data-testid="turn-section-later">
            {later.map((l) => (
              <Box key={l.key} sx={{ py: 0.75, color: 'text.disabled' }} data-testid={`turn-later-${l.key}`}>
                <Typography variant="body2">
                  {l.name} · {num(l.planned)} {l.unit}
                  {l.day != null ? ` · day ${l.day}` : ''}
                </Typography>
              </Box>
            ))}
          </Box>
        )
      default:
        return (
          <>
            {s.blocks.map(blockBody)}
            {s.fill.length > 0 && (
              <Box data-testid="turn-section-kettle-fill">
                {subheading('Kettle fill')}
                {/* §4.3: a sideways-scrolling grid on a phone; wrapping columns wider. */}
                <Box
                  data-testid="turn-kettle-fill-grid"
                  sx={phone ? { display: 'flex', gap: 1.5, overflowX: 'auto', pb: 1, '& > *': { flex: '0 0 250px' } } : { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', columnGap: 2 }}
                >
                  <KettleFill rows={s.fill} screen={screen} canWrite={readingsOn} saves={saves} entries={entries} notes={rowNotes} onWrite={writeReading} />
                </Box>
              </Box>
            )}
          </>
        )
    }
  }

  return (
    <Box
      sx={{ maxWidth: 1280, mx: 'auto' }}
      data-testid="turn-page"
      data-layout={layout}
      // L11: focus in a dialog holds the live refresh (dialogs are portals; React's focus events still bubble here);
      // Stop 6a gap 9: a focused reading is pinned, and other fields keep their own typing.
      onFocusCapture={(e) => {
        setFocusHeld(inDialog(e.target))
        setFocusedReading(readingOf(e.target))
      }}
      onBlurCapture={(e) => {
        setFocusHeld(inDialog(e.relatedTarget))
        setFocusedReading(readingOf(e.relatedTarget))
      }}
    >
      {unsavedDialog}
      <TurnHeader
        screen={screen}
        layout={layout}
        holderName={holderName}
        isDevice={isDevice}
        canWrite={canWrite}
        editing={editing}
        targets={
          <TargetsTable
            touch={layout === 'tablet'}
            targets={screen.targets}
            recipeLess={turn.recipe_less}
            open={targetsOpen}
            onToggle={() => setTargetsPick(!targetsOpen)}
            form={phone ? 'sideways' : 'wide'}
            brand={batch.brand}
            recipe={turn.recipe_label}
            bare={phone}
            pitch={screen.yeast?.planned ? plannedPitchText(screen.yeast.planned) : null}
          />
        }
        targetsOpen={targetsOpen}
        onTargets={() => setTargetsPick(!targetsOpen)}
        onBack={() => (isDevice ? navigate(-1) : navigate(`/batches/${batchId}`))}
        onStart={() => setStarting(true)}
        onFinish={() => void askFinish()}
        onCheckOffDay={screen.brew_day_step && screen.editable ? () => void checkOffDay({ step_id: screen.brew_day_step!.id, name: screen.brew_day_step!.name, brewed_on: screen.brew_day_step!.brewed_on }) : null}
        onHandOver={() => void handOver()}
        onJoin={() => void join()}
        onEdit={() => setEditing((e) => !e)}
        onHistory={() => setHistory(true)}
        onUndoStart={started && canWrite && screen.viewer.can_undo_start !== false && !screen.undo_start_refused && !screen.lines.some((l) => l.check) && !screen.salts.some((x) => x.check) && !hasReadings ? () => setUndoing(true) : null}
        timers={turn.status === 'finished' || enteredLater ? null : timers}
        bell={
          <AlarmBell
            value={turnAlarm}
            wake={wake}
            tooltip={layout === 'desktop'}
            onPress={() => {
              // Saved at once; the press is the tap that unlocks sound.
              unlockAlarmSound()
              setTurnAlarm(nextTurnAlarm(turnAlarm)).catch((err) => refused(err))
            }}
          />
        }
        alarmBanner={<AlarmBanner text={alarm.text} needsTap={alarm.needsTap} sounding={alarm.sounding} onDismiss={alarm.dismiss} onTap={alarm.unlock} />}
      />
      <ConfirmDialog
        open={undoing}
        onClose={() => setUndoing(false)}
        onConfirm={() => {
          setUndoing(false)
          void undoStart()
        }}
        title={`Undo turn ${n}'s start`}
        message={`Turn ${n} goes back to Not started.${turn.number === 1 && batch.status === 'brewing' ? ' If no other turn has started, the batch is planned again and its batch number is freed.' : ''}`}
        confirmLabel="Undo start"
        testId="turn-undo-start-confirm"
      />
      {banner && (
        <Alert
          severity={banner.severity}
          sx={{ mb: 2 }}
          onClose={() => setBanner(null)}
          data-testid="turn-banner"
          action={
            banner.link ? (
              <Button size="small" component={RouterLink} to={banner.link.to} data-testid="turn-banner-link">
                {banner.link.text}
              </Button>
            ) : undefined
          }
        >
          {banner.text}
        </Alert>
      )}
      {isDevice && started && turn.status === 'in_progress' && hold && (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1, flexWrap: 'wrap' }}>
          <Button size="small" variant={oneShot ? 'contained' : 'text'} onClick={() => setOneShot((o) => !o)} data-testid="turn-not-holder">
            {oneShot ? 'Your code is asked on the next change' : `Not ${firstName(hold.name)}? Enter your code`}
          </Button>
        </Box>
      )}
      {!started && (
        <Alert severity="info" sx={{ mb: 2 }} data-testid="turn-not-started">
          Turn {n} hasn&apos;t started. Start it to check lines off.
        </Alert>
      )}
      {turn.recipe_less && started && canWrite && turn.status === 'in_progress' && (
        <Box sx={{ mb: 2 }}>
          <Button variant="outlined" onClick={() => setAdding(true)} data-testid="turn-add-line">
            Add line
          </Button>
        </Box>
      )}
      <Box component="main" sx={{ display: 'flex', flexDirection: 'column', gap: phone ? 1 : 1.25 }} data-testid="turn-stages">
        {stages.map((s) => (
          <Stage
            key={s.id}
            name={s.name}
            summary={s.summary}
            chip={s.chip}
            open={open.has(s.id)}
            onToggle={(isOpen) => toggleStage(s.id, isOpen)}
            stacked={phone}
            muted={s.id === 'later'}
            tag={s.tag}
            testId={`turn-stage-${s.id}`}
          >
            {stageBody(s)}
          </Stage>
        ))}
      </Box>

      <CodeDialog asking={asking} onCancel={() => { asking?.resolve(null); setAsking(null) }} onSubmit={(code) => asking?.resolve(code)} />
      {(starting || (autoStart && canWrite && screen.turn.status === 'not_started')) && (
        <StartDialog
          batchId={batchId}
          n={n}
          onClose={() => {
            setStarting(false)
            endAutoStart()
          }}
          onStart={async (body) => {
            const err = await startTurn(body)
            if (err == null) {
              setStarting(false)
              endAutoStart()
            }
            return err === 'cancelled' ? null : err
          }}
        />
      )}
      {finishing && <FinishDialog n={n} preview={finishing} onClose={() => setFinishing(null)} onFinish={() => void finish()} />}
      <ConfirmDialog
        open={!!checkOff}
        onClose={() => setCheckOff(null)}
        onConfirm={() => {
          const step = checkOff
          setCheckOff(null)
          if (step) void checkOffDay(step)
        }}
        title={`Check off ${checkOff?.name ?? 'Brew day'}?`}
        message={`That was the day's last turn. Check off ${checkOff?.name ?? 'Brew day'} as done ${checkOffOn === coloradoToday() ? 'today' : dayLabel(checkOffOn)}?`}
        confirmLabel="Check off now"
        confirmColor="primary"
        cancelLabel="Not now"
        testId="turn-check-off"
      />
      {changing && (
        <ChangeDialog
          line={changing}
          lots={changing.item ? (screen.lots[changing.item] ?? []) : []}
          lastTurn={turn.of == null || n >= turn.of}
          onClose={() => setChanging(null)}
          onSave={async (scope, changes) => {
            try {
              // Local QA gap 6: the line as this screen showed it; a change since is refused (409).
              // D72 Stop 2: before Start a line may still be the version's (no copy yet): `of: 'version'`.
              const ref = changing.id ?? changing.version_line_id!
              const of = changing.id == null ? { of: 'version' } : {}
              const res = await run((code) => api(code).changeLine(batchId, n, ref, { scope, ...changes, ...of, previous: lineShown(changing) }))
              if (res) {
                setChanging(null)
                setBanner({ severity: 'success', text: scope === 'remaining' ? 'Changed for this turn and the turns after it.' : 'Changed for this turn.' })
              }
            } catch (err) {
              const e = apiError(err)
              if (e.status === 409) {
                setChanging(null)
                refused(err)
                return null
              }
              return e.message
            }
            return null
          }}
        />
      )}
      {askedReady && asked && <AskedCheck key={asked.line.key} asked={asked} newest={() => qc.getQueryData<TurnScreenData>(key) ?? screen} now={timers.now} onClose={() => (setAsked(null), setDialogUnsaved(false))} onSave={(added) => dialogSave(() => checkAsked(added))} />}
      {correcting && (
        <CorrectDialog
          name={correcting.name}
          unit={correcting.unit}
          check={correcting.check}
          lots={correcting.lots}
          onClose={() => (setCorrecting(null), setDialogUnsaved(false))}
          turn={{ clock, anchor: anchorTime(correcting.stage, clock.times), enteredLater }}
          onSave={(body) => dialogSave(() => correctCheck(body))}
        />
      )}
      {history && <HistoryDialog screen={screen} onClose={() => setHistory(false)} />}
      {adding && (
        <AddLineDialog
          preset={addPreset}
          onClose={() => {
            setAdding(false)
            setAddPreset(null)
          }}
          onAdd={(body) => addLine({ ...body, client_id: newClientId() })}
        />
      )}
    </Box>
  )
}

/**
 * D73 §4.4: the Check off dialog on the turn as last read. The screen can be a render behind a time just saved, and
 * holds still while the dialog is open.
 */
function AskedCheck({ asked, newest, now, onClose, onSave }: { asked: { line: TurnLine; amount: string }; newest: () => TurnScreenData; now: number; onClose: () => void; onSave: (added: Record<string, unknown>) => Promise<string | null> }) {
  const [from] = useState(newest)
  const line = from.lines.find((l) => l.key === asked.line.key) ?? asked.line
  const clock = turnClock(from, now)
  return <CheckOffDialog line={line} amount={asked.amount} clock={clock} anchor={anchorTime(lineStage(line), clock.times)} onClose={onClose} onSave={onSave} />
}
