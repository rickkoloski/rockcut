import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link as RouterLink, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  IconButton,
  Link,
  MenuItem,
  Paper,
  Radio,
  RadioGroup,
  TextField,
  Typography,
} from '@mui/material'
import MoreVertIcon from '@mui/icons-material/MoreVert'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import useAuth from '../../hooks/useAuth'
import useTurnHold from '../../hooks/useTurnHold'
import useUnsavedWarning from '../../hooks/useUnsavedWarning'
import { usePhoneBackCloses } from '../../hooks/useBackCloses'
import StaffCodeField from '../../components/StaffCodeField'
import ConfirmDialog from '../../components/ConfirmDialog'
import { recordedAs, staffCodeFailure } from '../../lib/acting'
import parseApiError from '../../lib/parseApiError'
import { firstName } from '../../lib/tasks'
import { getBatchRecipe, recipeError, type TurnOption } from '../../lib/recipes'
import { dayText } from '../../lib/batchPage'
import { AddLineDialog, BitteringPrompt, KettleFill, Readings, SugarPrompt, SwapPrompt, TargetsBar, type ReadingWrite } from './TurnReadings'
import { NotesSection, PitchSection } from './TurnPitch'
import useRecipeCatalog from '../recipes/useRecipeCatalog'
import {
  GROUPS,
  LINE_SECTIONS,
  PART_WORDS,
  bitteringDraft,
  bitteringNo,
  boilOrder,
  checkText,
  eventText,
  fetchTurn,
  lbToSacks,
  lineShown,
  newClientId,
  num,
  sacksToLb,
  sourceNeededText,
  switchedText,
  turnApi,
  turnKey,
  lineUseText,
  weightedAlpha,
  type Aim,
  type FinishPreview,
  type ReadingRow,
  type ItemLot,
  type StartPreview,
  type TurnCheck,
  type TurnLine,
  type TurnPitch,
  type TurnSalt,
  type TurnScreen,
  type TurnLinkState,
} from '../../lib/brewDay'

// D66 Stop 2 (spec §5, §6): the turn screen at /batches/:id/turns/:n. The
// lines in Brew Log order, each checked off as it goes in (a `used` movement
// per lot drawn); Start, Finish and Hand over; on the brewhouse device the
// screen holds its brewer's staff code (`useTurnHold`). Stop 3 (§5.4–5.7):
// the readings in the sheet's order, each saved on its own; the targets bar;
// the hop swap, the sugar offer and the bittering default; Add line on a
// recipe-less turn (`TurnReadings.tsx`). Stop 4 (§7): the Pitch section and
// the turn's notes (`TurnPitch.tsx`).

type Write = (code: string | undefined) => Promise<{ data: { data: TurnScreen; recorded_as?: string } }>
type SaveState = { state: 'saving' | 'saved' | 'failed'; error?: string; retry?: () => void }
type Asking = { title: string; helper: string; error: string | null; attempt: number; resolve: (code: string | null) => void }

/** The answer's `code` and `message`, for the turn's own refusals. */
function apiError(err: unknown): { status?: number; code?: string; message: string } {
  const res = (err as { response?: { status?: number; data?: { error?: string; message?: string } } })?.response
  // Local QA gap 7: a field's refusal as the recipe screens word it ("Use numbers with …"), never "amount text: …".
  return { status: res?.status, code: res?.data?.error, message: res?.data?.message ?? recipeError(err, parseApiError) }
}

export default function TurnPage() {
  const params = useParams()
  const batchId = Number(params.id)
  const n = Number(params.n)
  const qc = useQueryClient()
  const navigate = useNavigate()
  const isDevice = useAuth((s) => s.user?.kind === 'device')
  const [aim, setAim] = useState<Aim>('recipe')
  const key = turnKey(batchId, n, aim)
  const holdKey = `${batchId}:${n}`
  const q = useQuery({ queryKey: key, queryFn: () => fetchTurn(batchId, n, aim), enabled: Number.isInteger(batchId) && Number.isInteger(n), placeholderData: (prev) => prev })
  const screen = q.data

  const hold = useTurnHold((s) => s.holds[holdKey] ?? null)
  const holdApi = useTurnHold
  const [asking, setAsking] = useState<Asking | null>(null)
  const [oneShot, setOneShot] = useState(false)
  const [banner, setBanner] = useState<{ severity: 'error' | 'info' | 'success'; text: string; link?: { to: string; text: string } } | null>(null)
  const [saves, setSaves] = useState<Record<string, SaveState>>({})
  const [editing, setEditing] = useState(false)
  const [starting, setStarting] = useState(false)
  // §5.1 (at the gate): a Brew button opens a turn not started with Start open.
  const location = useLocation()
  const [autoStart, setAutoStart] = useState(() => !!(location.state as TurnLinkState | null)?.start)
  const [finishing, setFinishing] = useState<FinishPreview | null>(null)
  const [checkOff, setCheckOff] = useState<TurnScreen['check_off']>(null)
  const [changing, setChanging] = useState<TurnLine | null>(null)
  const [correcting, setCorrecting] = useState<{ name: string; unit: string | null; check: TurnCheck; lots: ItemLot[] } | null>(null)
  const [history, setHistory] = useState(false)
  const [undoing, setUndoing] = useState(false)
  const [switched, setSwitched] = useState<Record<string, string>>({})
  const [suggested, setSuggested] = useState<Record<string, number>>({})
  const [adding, setAdding] = useState(false)

  const unsaved = Object.values(saves).some((s) => s.state !== 'saved')
  const unsavedDialog = useUnsavedWarning(unsaved)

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
    async (write: Write, opts: { title?: string; once?: boolean; becomesHolder?: boolean } = {}): Promise<TurnScreen | null> => {
      if (!isDevice) {
        const res = await write(undefined)
        qc.setQueryData(key, res.data.data)
        return res.data.data
      }
      const once = opts.once || oneShot
      let code = once || opts.becomesHolder ? null : (holdApi.getState().get(holdKey)?.code ?? null)
      let error: string | null = null
      const helper = once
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
          qc.setQueryData(key, res.data.data)
          return res.data.data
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
    [isDevice, oneShot, holdKey, holdApi, askCode, qc, key],
  )

  /** A refusal: the sentence on top; a stale one reloads the turn. */
  const refused = useCallback(
    (err: unknown) => {
      const e = apiError(err)
      setBanner({ severity: 'error', text: e.message })
      if (e.status === 409 || e.status === 404) void q.refetch()
      return e
    },
    [q],
  )

  if (q.isLoading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', mt: 6 }}>
        <CircularProgress aria-label="Loading" />
      </Box>
    )
  }
  if (q.isError || !screen) {
    return (
      <Box sx={{ p: 2 }}>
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
  const canWrite = screen.editable && !batch.packaged
  // Once Start closes, a reload or Back doesn't open it again.
  const endAutoStart = () => {
    if (!autoStart) return
    setAutoStart(false)
    navigate(location.pathname + location.search, { replace: true, state: null })
  }
  const canCheck = canWrite && (turn.status === 'in_progress' || (turn.status === 'finished' && editing))
  const holderName = isDevice ? (hold?.name ?? null) : null

  const save = (lineKey: string, write: Write, after?: (s: TurnScreen) => void) => {
    const attempt = async () => {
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
        if (e.status && e.status < 500 && e.status !== 408) {
          // Refused (not lost): nothing to retry; the line shows what it is now.
          setSaves((s) => {
            const next = { ...s }
            delete next[lineKey]
            return next
          })
          refused(err)
        } else {
          setSaves((s) => ({ ...s, [lineKey]: { state: 'failed', error: e.message, retry: attempt } }))
        }
      }
    }
    void attempt()
  }

  const api = (code: string | undefined) => turnApi(code, aim)

  // §5.4: one reading, saved on its own (Saving / Saved / Not saved + Retry; the leave guard counts it).
  const writeReading: ReadingWrite = (row, attrs) => {
    const r = screen.readings[row.key]
    const k = `reading:${row.key}`
    if (attrs == null) {
      if (!r) return
      save(k, (code) => api(code).clearReading(batchId, n, row.key, r.lock_version))
      return
    }
    const clientId = newClientId()
    save(k, (code) => api(code).reading(batchId, n, { key: row.key, ...attrs, ...(r ? { lock_version: r.lock_version } : {}), client_id: clientId }))
  }

  /** L8, decision 18: a line added on brew day. Null when added, else the refusal. */
  const addLine = async (body: Record<string, unknown>, done?: string): Promise<string | null> => {
    try {
      const res = await run((code) => api(code).addLine(batchId, n, body))
      if (res) {
        setAdding(false)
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

  const saveNotes = (text: string, previous: string) => save('notes', (code) => api(code).notes(batchId, n, text, previous))

  // D72 7094: the answer is kept on the server; the refetched screen shows "Draft … made · Open".
  const answerBittering = async (send: () => Promise<unknown>) => {
    try {
      await send()
      await qc.invalidateQueries({ queryKey: ['turn', batchId] })
    } catch (err) {
      refused(err)
    }
  }

  const rowsOf = (...sections: ReadingRow['section'][]) => (screen.rows ?? []).filter((r) => sections.includes(r.section))
  const readingsOn = canWrite && (turn.status === 'in_progress' || (turn.status === 'finished' && editing))
  const readings = (sections: ReadingRow['section'][]) => {
    const rows = rowsOf(...sections)
    return rows.length ? <Readings rows={rows} screen={screen} canWrite={readingsOn} saves={saves} onWrite={writeReading} /> : null
  }

  const checkLine = (line: TurnLine | TurnSalt, body: Record<string, unknown>) => {
    const clientId = newClientId()
    const target = 'salt_id' in line ? { salt_id: line.salt_id, salt_part: line.salt_part } : { line_id: line.id }
    save(
      line.key,
      (code) => api(code).check(batchId, n, { ...target, ...body, client_id: clientId }),
      (s) => {
        const text = switchedText(s.switched, line.unit)
        setSwitched((m) => ({ ...m, [line.key]: text ?? '' }))
      },
    )
  }

  const uncheck = (lineKey: string, check: TurnCheck) => save(lineKey, (code) => api(code).uncheck(check.id, check.lock_version))

  /** Null when started (or the code dialog was cancelled: `cancelled`); else the refusal, shown in the dialog. */
  const startTurn = async (body: Record<string, unknown>): Promise<string | null> => {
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

  const handOver = async () => {
    try {
      const res = await run((code) => api(code).handOver(batchId, n, turn.lock_version), { title: 'Hand over: the next brewer', becomesHolder: true })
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
    // Joining is a hand over to oneself (the same person keeps it as it was).
    await handOver()
  }

  const lines = screen.lines
  const byGroup = (g: TurnLine['group']) => {
    const list = lines.filter((l) => l.group === g && !l.skipped)
    return g === 'boil' ? [...list].sort(boilOrder) : list
  }
  const later = lines.filter((l) => l.group === 'later' && !l.skipped)
  const grist = byGroup('mash')
  const gristTotal = grist.filter((l) => l.unit === 'lb').reduce((t, l) => t + Number(l.check?.amount ?? l.planned ?? 0), 0)

  const lineRow = (line: TurnLine) => (
    <LineRow
      key={`${line.key}:${suggested[String(line.id ?? line.version_line_id)] ?? ''}`}
      line={line}
      lots={line.item ? (screen.lots[line.item] ?? []) : []}
      canCheck={canCheck && line.id != null}
      canChange={canWrite && !line.check && line.id != null && turn.status !== 'finished' && !line.added_on_brew_day}
      onRemove={canWrite && line.added_on_brew_day && !line.check && line.id != null && turn.status !== 'finished' ? () => void removeAdded(line) : undefined}
      suggested={suggested[String(line.id ?? line.version_line_id)]}
      save={saves[line.key]}
      switched={switched[line.key] || null}
      onCheck={(body) => checkLine(line, body)}
      onUncheck={(c) => uncheck(line.key, c)}
      onCorrect={(c) => setCorrecting({ name: line.name, unit: line.unit, check: c, lots: line.item ? (screen.lots[line.item] ?? []) : [] })}
      onChange={() => setChanging(line)}
    />
  )

  return (
    <Box sx={{ maxWidth: 1280, mx: 'auto' }} data-testid="turn-page">
      {unsavedDialog}
      <TurnHeader
        screen={screen}
        holderName={holderName}
        isDevice={isDevice}
        canWrite={canWrite}
        editing={editing}
        onBack={() => (isDevice ? navigate(-1) : navigate(`/batches/${batchId}`))}
        onStart={() => setStarting(true)}
        onFinish={() => void askFinish()}
        onHandOver={() => void handOver()}
        onJoin={() => void join()}
        onEdit={() => setEditing((e) => !e)}
        onHistory={() => setHistory(true)}
        onUndoStart={started && canWrite && !lines.some((l) => l.check) && !screen.salts.some((x) => x.check) ? () => setUndoing(true) : null}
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
      <TargetsBar targets={screen.targets} recipeLess={turn.recipe_less} />
      {started && (
        <SwapPrompt
          swap={screen.swap}
          aim={aim}
          onAim={setAim}
          onSuggest={(lineId, lb) => {
            setSuggested((m) => ({ ...m, [String(lineId)]: Math.round(lb * 100) / 100 }))
            setBanner({ severity: 'info', text: `The hop's amount is set to ${num(lb, 2)} lb. Check it off when it goes in.` })
          }}
        />
      )}
      {started && (
        <SugarPrompt
          offer={screen.sugar}
          canWrite={readingsOn}
          onAdd={(o) => void addLine({ section: 'sugar', product_id: o.product_id, amount_text: `${o.lb} lb`, use: 'kettle', client_id: newClientId() }, `${o.name} added to the kettle lines. Check it off when it goes in.`)}
        />
      )}
      {started && !isDevice && (
        <BitteringPrompt
          offer={screen.bittering_default}
          drafts={screen.bittering_drafts ?? []}
          onYes={(o) => answerBittering(() => bitteringDraft(batchId, n, o.suggested_lb))}
          onNo={() => answerBittering(() => bitteringNo(batchId, n))}
        />
      )}
      {turn.recipe_less && started && canWrite && turn.status === 'in_progress' && (
        <Box sx={{ mb: 2 }}>
          <Button variant="outlined" onClick={() => setAdding(true)} data-testid="turn-add-line">
            Add line
          </Button>
        </Box>
      )}
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: 2, alignItems: 'start' }}>
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          {screen.salts.length > 0 && (
            <Section title="Salts" testId="turn-section-salts">
              {screen.salts.map((salt) => (
                <SaltRow
                  key={salt.key}
                  salt={salt}
                  lots={screen.lots[salt.item] ?? []}
                  canCheck={canCheck}
                  save={saves[salt.key]}
                  onCheck={(body) => checkLine(salt, body)}
                  onUncheck={(c) => uncheck(salt.key, c)}
                  onCorrect={(c) => setCorrecting({ name: `${salt.name} (${PART_WORDS[salt.salt_part]})`, unit: salt.unit, check: c, lots: screen.lots[salt.item] ?? [] })}
                />
              ))}
            </Section>
          )}
          <Section title="Grist" testId="turn-section-grist" footer={grist.length > 0 ? `Total grist ${num(gristTotal, 1)} lb` : null}>
            {grist.length ? grist.map(lineRow) : <Empty />}
          </Section>
          <Section title="Mash and lauter" testId="turn-section-mash">
            {readings(['mash']) ?? <Empty />}
          </Section>
          {rowsOf('kettle_fill').length > 0 && (
            <Section title="Kettle fill readings" testId="turn-section-kettle-fill">
              <KettleFill rows={rowsOf('kettle_fill')} screen={screen} canWrite={readingsOn} saves={saves} onWrite={writeReading} />
            </Section>
          )}
        </Box>
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          {GROUPS.filter((g) => g.key !== 'mash').map((g) => {
            const list = byGroup(g.key)
            const rows = readings([g.key as ReadingRow['section']])
            if (g.key !== 'boil' && list.length === 0 && !rows) return null
            return (
              <Section key={g.key} title={g.title} testId={`turn-section-${g.key}`}>
                {list.length ? list.map(lineRow) : rows ? null : <Empty />}
                {rows}
              </Section>
            )
          })}
          <Section title="Knockout" testId="turn-section-knockout">
            {readings(['knockout']) ?? <Empty />}
          </Section>
          <Section title="Pitch" testId="turn-section-pitch">
            {screen.yeast ? (
              <PitchSection
                screen={screen}
                canWrite={readingsOn}
                saveLine={<SaveLine save={saves.pitch} />}
                readings={readings(['pitch'])}
                onPitch={pitchNow}
                onRemove={removePitch}
                onCorrect={(p, body) => pitchWrite((code) => api(code).correctPitch(p.id, body))}
                onLink={(p, body) => pitchWrite((code) => api(code).linkSource(p.id, body))}
              />
            ) : (
              (readings(['pitch']) ?? <Empty />)
            )}
          </Section>
          <Section title="Notes" testId="turn-section-notes">
            <NotesSection screen={screen} canWrite={readingsOn} saveLine={<SaveLine save={saves.notes} />} onSave={saveNotes} onHistory={() => setHistory(true)} />
          </Section>
          {later.length > 0 && (
            <Section title="Later (D69)" testId="turn-section-later" muted>
              {later.map((l) => (
                <Box key={l.key} sx={{ py: 0.75, color: 'text.disabled' }} data-testid={`turn-later-${l.key}`}>
                  <Typography variant="body2">
                    {l.name} · {num(l.planned)} {l.unit}
                    {l.day != null ? ` · day ${l.day}` : ''}
                  </Typography>
                </Box>
              ))}
            </Section>
          )}
        </Box>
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
          if (step) navigate(`/brewery/production?step=${step.step_id}`)
        }}
        title={`Check off ${checkOff?.name ?? 'Brew day'}?`}
        message={`That was the day's last turn. Check off ${checkOff?.name ?? 'Brew day'} on the schedule?`}
        confirmLabel="Open the schedule"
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
              const res = await run((code) => api(code).changeLine(batchId, n, changing.id!, { scope, ...changes, previous: lineShown(changing) }))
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
      {correcting && (
        <CorrectDialog
          {...correcting}
          onClose={() => setCorrecting(null)}
          onSave={async (body) => {
            try {
              const res = await run((code) => api(code).correct(correcting.check.id, { ...body, lock_version: correcting.check.lock_version }))
              if (res) setCorrecting(null)
            } catch (err) {
              const e = apiError(err)
              if (e.status === 409) {
                setCorrecting(null)
                refused(err)
                return null
              }
              return e.message
            }
            return null
          }}
        />
      )}
      {history && <HistoryDialog screen={screen} onClose={() => setHistory(false)} />}
      {adding && <AddLineDialog onClose={() => setAdding(false)} onAdd={(body) => addLine({ ...body, client_id: newClientId() })} />}
    </Box>
  )
}

// --- Header -----------------------------------------------------------------

function TurnHeader(props: {
  screen: TurnScreen
  holderName: string | null
  isDevice: boolean
  canWrite: boolean
  editing: boolean
  onBack: () => void
  onStart: () => void
  onFinish: () => void
  onHandOver: () => void
  onJoin: () => void
  onEdit: () => void
  onHistory: () => void
  onUndoStart: (() => void) | null
}) {
  const { screen, holderName, isDevice, canWrite, editing } = props
  const { batch, turn } = screen
  const [menu, setMenu] = useState(false)
  const statusText = { not_started: 'Not started', in_progress: 'Brewing', finished: 'Finished' }[turn.status]
  const brewer = turn.holder?.name ?? null
  const turnsLinks = turn.of && turn.of > 1 ? Array.from({ length: turn.of }, (_, i) => i + 1) : []
  return (
    <Paper sx={{ p: 2, mb: 2 }} data-testid="turn-header">
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
        <IconButton size="small" aria-label="Back to the batch" onClick={props.onBack} data-testid="turn-back">
          <ArrowBackIcon fontSize="small" />
        </IconButton>
        <Typography variant="h5" sx={{ mr: 1 }} data-testid="turn-title">
          {/* §5.1 (at the gate): the batch number opens the batch page (people and the device). */}
          <Link component={RouterLink} to={`/batches/${batch.id}`} underline="hover" color="inherit" data-testid="turn-batch-link">
            {batch.label}
          </Link>{' '}
          · Turn {turn.number}
          {turn.of ? ` of ${turn.of}` : ''}
        </Typography>
        <Chip size="small" label={statusText} color={turn.status === 'in_progress' ? 'warning' : turn.status === 'finished' ? 'success' : 'default'} data-testid="turn-status" />
        {batch.packaged && <Chip size="small" variant="outlined" label="Packaged" />}
        <Box sx={{ ml: 'auto', display: 'flex', gap: 1, flexWrap: 'wrap' }}>
          {canWrite && turn.status === 'not_started' && (
            <Button variant="contained" onClick={props.onStart} data-testid="turn-start">
              Start turn {turn.number}
            </Button>
          )}
          {canWrite && turn.status === 'in_progress' && isDevice && !holderName && (
            <Button variant="contained" onClick={props.onJoin} data-testid="turn-join">
              Join
            </Button>
          )}
          {canWrite && turn.status === 'in_progress' && (
            <Button variant="outlined" onClick={props.onHandOver} data-testid="turn-hand-over">
              Hand over
            </Button>
          )}
          {canWrite && turn.status === 'in_progress' && (
            <Button variant="contained" onClick={props.onFinish} data-testid="turn-finish">
              Finish turn
            </Button>
          )}
          {canWrite && turn.status === 'finished' && (
            <Button variant={editing ? 'contained' : 'outlined'} onClick={props.onEdit} data-testid="turn-edit">
              {editing ? 'Done editing' : 'Edit'}
            </Button>
          )}
          <IconButton size="small" aria-label="Turn menu" onClick={() => setMenu(true)} data-testid="turn-menu">
            <MoreVertIcon fontSize="small" />
          </IconButton>
          {menu && (
            <Dialog open onClose={() => setMenu(false)} maxWidth="xs" fullWidth>
              <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                <Button
                  onClick={() => {
                    setMenu(false)
                    props.onHistory()
                  }}
                  data-testid="turn-history-open"
                >
                  History
                </Button>
                {props.onUndoStart && (
                  <Button
                    color="error"
                    onClick={() => {
                      setMenu(false)
                      props.onUndoStart?.()
                    }}
                    data-testid="turn-undo-start"
                  >
                    Undo start
                  </Button>
                )}
                {turnsLinks.map((t) => (
                  <Button key={t} component={RouterLink} to={`/batches/${batch.id}/turns/${t}`} disabled={t === turn.number} onClick={() => setMenu(false)} data-testid={`turn-go-${t}`}>
                    Turn {t}
                  </Button>
                ))}
              </DialogContent>
            </Dialog>
          )}
        </Box>
      </Box>
      <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', mt: 1 }}>
        <Typography variant="body2" data-testid="turn-recipe">
          {batch.brand ? `${batch.brand} · ` : ''}
          {turn.recipe_label ?? 'No recipe'}
          {turn.own_recipe ? ' · Own recipe' : ''}
        </Typography>
        {turn.brew_date && (
          <Typography variant="body2" data-testid="turn-brew-date">
            Brewed {dayText(turn.brew_date)}
          </Typography>
        )}
        {turn.status === 'in_progress' && (
          <Typography variant="body2" sx={{ fontWeight: 600 }} data-testid="turn-brewer">
            Brewing: {(isDevice ? holderName : null) ?? brewer ?? '—'}
          </Typography>
        )}
        {turn.status === 'finished' && turn.finished_by && (
          <Typography variant="body2" color="text.secondary" data-testid="turn-finished-by">
            Finished by {turn.finished_by.name}
          </Typography>
        )}
        {batch.no_brew_record && (
          <Chip size="small" variant="outlined" color="warning" label="No brew record" data-testid="turn-no-brew-record" />
        )}
      </Box>
    </Paper>
  )
}

// --- Sections ---------------------------------------------------------------

function Section({ title, testId, children, footer, muted }: { title: string; testId: string; children: ReactNode; footer?: string | null; muted?: boolean }) {
  return (
    <Paper variant="outlined" sx={{ p: 1.5, opacity: muted ? 0.7 : 1 }} data-testid={testId}>
      <Typography variant="subtitle1" sx={{ fontWeight: 600, mb: 0.5 }} color={muted ? 'text.secondary' : undefined}>
        {title}
      </Typography>
      {children}
      {footer && (
        <Typography variant="body2" sx={{ mt: 1, fontWeight: 600 }} data-testid={`${testId}-total`}>
          {footer}
        </Typography>
      )}
    </Paper>
  )
}

const Empty = () => (
  <Typography variant="body2" color="text.secondary">
    Nothing on this turn.
  </Typography>
)

function SaveLine({ save }: { save?: SaveState }) {
  if (!save) return null
  if (save.state === 'saving')
    return (
      <Typography variant="caption" color="text.secondary" data-testid="line-saving">
        Saving…
      </Typography>
    )
  if (save.state === 'saved')
    return (
      <Typography variant="caption" color="success.main" data-testid="line-saved">
        Saved
      </Typography>
    )
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
      <Typography variant="caption" color="error.main" data-testid="line-not-saved">
        Not saved{save.error ? `: ${save.error}` : ''}
      </Typography>
      <Button size="small" onClick={save.retry} data-testid="line-retry">
        Retry
      </Button>
    </Box>
  )
}

function CheckedLine({ check, lots, unit, canEdit, onUncheck, onCorrect, testId }: { check: TurnCheck; lots: ItemLot[]; unit: string | null; canEdit: boolean; onUncheck: () => void; onCorrect: () => void; testId: string }) {
  const short = sourceNeededText(check)
  const alpha = weightedAlpha(check, lots)
  const [asking, setAsking] = useState(false)
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
      <Typography variant="body2" color="success.main" data-testid={`${testId}-checked`}>
        {checkText(check)}
        {check.device ? ` · on ${check.device}` : ''}
        {alpha != null && check.lots.length > 1 ? ` · ${alpha}% AA` : ''}
        {check.salt_timing ? ` · ${check.salt_timing === 'kettle_fill' ? 'at kettle fill' : 'at flame out'}` : ''}
      </Typography>
      {short && <Chip size="small" color="warning" label={short} data-testid={`${testId}-source-needed`} />}
      {canEdit && (
        <Box sx={{ ml: 'auto', display: 'flex', gap: 0.5 }}>
          <Button size="small" onClick={onCorrect} data-testid={`${testId}-correct`}>
            Change
          </Button>
          <Button size="small" color="error" onClick={() => setAsking(true)} data-testid={`${testId}-uncheck`}>
            Un-check
          </Button>
        </Box>
      )}
      <ConfirmDialog
        open={asking}
        onClose={() => setAsking(false)}
        onConfirm={() => {
          setAsking(false)
          onUncheck()
        }}
        title="Un-check"
        message={`Un-check ${num(check.amount)} ${unit ?? ''}? What it took goes back into stock.`}
        confirmLabel="Un-check"
        testId={`${testId}-uncheck-confirm`}
      />
    </Box>
  )
}

const AUTO = ''

function LotSelect({ lots, value, onChange, testId, unit }: { lots: ItemLot[]; value: string; onChange: (v: string) => void; testId: string; unit: string | null }) {
  return (
    <TextField
      select
      size="small"
      label="Lot"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      sx={{ minWidth: 150 }}
      slotProps={{ select: { SelectDisplayProps: { 'data-testid': testId } as object } }}
    >
      <MenuItem value={AUTO}>Use order</MenuItem>
      {lots.map((l) => (
        <MenuItem key={l.id} value={String(l.id)}>
          {l.lot_number}
          {l.on_hand != null ? ` · ${num(l.on_hand)} ${unit ?? ''} on hand` : ''}
          {l.alpha != null ? ` · ${num(l.alpha, 1)}% AA` : ''}
        </MenuItem>
      ))}
    </TextField>
  )
}

function LineRow(props: {
  line: TurnLine
  lots: ItemLot[]
  canCheck: boolean
  canChange: boolean
  save?: SaveState
  switched: string | null
  onCheck: (body: Record<string, unknown>) => void
  onUncheck: (c: TurnCheck) => void
  onCorrect: (c: TurnCheck) => void
  onChange: () => void
  /** L8: an unchecked line added on brew day can be taken off again. */
  onRemove?: () => void
  /** Decision 19: the hop swap's amount, set by its prompt. */
  suggested?: number
}) {
  const { line, lots, canCheck, canChange, save } = props
  const testId = `turn-line-${line.id ?? line.version_line_id}`
  const grain = line.unit === 'lb' && Number(line.pack_size) > 0
  const planned = props.suggested ?? Number(line.planned ?? 0)
  const first = lbToSacks(planned, line.pack_size)
  const [amount, setAmount] = useState(props.suggested != null ? num(props.suggested, 4) : line.planned != null ? num(line.planned, 4) : '')
  const [removing, setRemoving] = useState(false)
  const [sacks, setSacks] = useState(String(first.sacks))
  const [loose, setLoose] = useState(num(first.loose, 2))
  const [lot, setLot] = useState(line.preferred_lot_id && lots.some((l) => l.id === line.preferred_lot_id) ? String(line.preferred_lot_id) : AUTO)
  const [split, setSplit] = useState(false)
  const [parts, setParts] = useState<Record<number, string>>({})
  const busy = save?.state === 'saving'
  const total = grain ? sacksToLb(sacks, loose, line.pack_size) : amount.trim() === '' ? null : Number(amount)
  const valid = total != null && Number.isFinite(total) && total >= 0

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!valid || busy) return
    const body: Record<string, unknown> = grain ? { sacks: sacks || '0', loose: loose || '0' } : { amount: String(total) }
    if (split) {
      const chosen = Object.entries(parts).filter(([, v]) => v.trim() !== '' && Number(v) > 0)
      body.lots = chosen.map(([id, v]) => ({ lot_id: Number(id), amount: v }))
    } else if (lot !== AUTO) body.lot_id = Number(lot)
    props.onCheck(body)
  }

  return (
    <Box sx={{ py: 1, borderTop: '1px solid', borderColor: 'divider' }} data-testid={testId}>
      <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1, flexWrap: 'wrap' }}>
        <Typography variant="body2" sx={{ fontWeight: 600 }} data-testid={`${testId}-name`}>
          {line.name}
        </Typography>
        <Typography variant="caption" color="text.secondary">
          {[line.use && line.group !== 'mash' ? lineUseText(line.use) : null, line.minutes != null ? `${num(line.minutes)} min` : null, line.planned != null ? `planned ${num(line.planned)} ${line.unit ?? ''}` : null]
            .filter(Boolean)
            .join(' · ')}
        </Typography>
        {line.added_on_brew_day && <Chip size="small" variant="outlined" label="Added on brew day" data-testid={`${testId}-added`} />}
        {props.suggested != null && !line.check && <Chip size="small" color="info" variant="outlined" label={`Swap: ${num(props.suggested, 2)} ${line.unit ?? ''}`} data-testid={`${testId}-suggested`} />}
        {props.onRemove && (
          <Button size="small" color="error" sx={{ ml: 'auto' }} onClick={() => setRemoving(true)} data-testid={`${testId}-remove`}>
            Remove
          </Button>
        )}
        {line.overridden.length > 0 && <Chip size="small" variant="outlined" label="Changed this turn" data-testid={`${testId}-overridden`} />}
        {canChange && (
          <Button size="small" sx={{ ml: 'auto' }} onClick={props.onChange} data-testid={`${testId}-change`}>
            Change…
          </Button>
        )}
      </Box>
      {line.check ? (
        <CheckedLine
          check={line.check}
          lots={lots}
          unit={line.unit}
          canEdit={canCheck}
          onUncheck={() => props.onUncheck(line.check!)}
          onCorrect={() => props.onCorrect(line.check!)}
          testId={testId}
        />
      ) : canCheck ? (
        <Box component="form" onSubmit={submit} sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center', mt: 0.5 }} noValidate>
          {grain ? (
            <>
              <TextField size="small" label={line.pack_name ?? 'Sacks'} value={sacks} onChange={(e) => setSacks(e.target.value)} sx={{ width: 90 }} slotProps={{ htmlInput: { inputMode: 'decimal', 'data-testid': `${testId}-sacks` } }} />
              <TextField size="small" label="Loose lb" value={loose} onChange={(e) => setLoose(e.target.value)} sx={{ width: 100 }} slotProps={{ htmlInput: { inputMode: 'decimal', 'data-testid': `${testId}-loose` } }} />
              <Typography variant="caption" color="text.secondary" data-testid={`${testId}-lb`}>
                {valid ? `= ${num(total)} lb` : ''}
              </Typography>
            </>
          ) : (
            <TextField size="small" label={line.unit ?? 'Amount'} value={amount} onChange={(e) => setAmount(e.target.value)} sx={{ width: 110 }} slotProps={{ htmlInput: { inputMode: 'decimal', 'data-testid': `${testId}-amount` } }} />
          )}
          {lots.length > 0 && !split && <LotSelect lots={lots} value={lot} onChange={setLot} testId={`${testId}-lot`} unit={line.unit} />}
          {lots.length > 1 && (
            <Button size="small" onClick={() => setSplit((s) => !s)} data-testid={`${testId}-split`}>
              {split ? 'One lot' : 'Split lots'}
            </Button>
          )}
          <Button type="submit" variant="contained" size="small" disabled={!valid || busy} data-testid={`${testId}-check`}>
            {busy ? <CircularProgress size={18} /> : 'Check'}
          </Button>
          {split && (
            <Box sx={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 1 }} data-testid={`${testId}-split-lots`}>
              {lots.map((l) => (
                <TextField
                  key={l.id}
                  size="small"
                  label={`${l.lot_number} (${num(l.on_hand)} on hand)`}
                  value={parts[l.id] ?? ''}
                  onChange={(e) => setParts((p) => ({ ...p, [l.id]: e.target.value }))}
                  slotProps={{ htmlInput: { inputMode: 'decimal', 'data-testid': `${testId}-split-${l.id}` } }}
                />
              ))}
            </Box>
          )}
        </Box>
      ) : (
        <Typography variant="body2" color="text.secondary">
          {line.planned != null ? `${num(line.planned)} ${line.unit ?? ''}` : '—'}
        </Typography>
      )}
      {props.switched && (
        <Typography variant="caption" color="info.main" component="div" data-testid={`${testId}-switched`}>
          {props.switched}
        </Typography>
      )}
      <SaveLine save={save} />
      <ConfirmDialog
        open={removing}
        onClose={() => setRemoving(false)}
        onConfirm={() => {
          setRemoving(false)
          props.onRemove?.()
        }}
        title="Remove line"
        message={`Remove ${line.name} from this turn?`}
        confirmLabel="Remove"
        testId={`${testId}-remove-confirm`}
      />
    </Box>
  )
}

function SaltRow(props: { salt: TurnSalt; lots: ItemLot[]; canCheck: boolean; save?: SaveState; onCheck: (body: Record<string, unknown>) => void; onUncheck: (c: TurnCheck) => void; onCorrect: (c: TurnCheck) => void }) {
  const { salt, canCheck, save } = props
  const testId = `turn-salt-${salt.salt_id}-${salt.salt_part}`
  const [amount, setAmount] = useState(salt.planned != null ? num(salt.planned, 4) : '')
  const [timing, setTiming] = useState<'kettle_fill' | 'flame_out'>('kettle_fill')
  const busy = save?.state === 'saving'
  const valid = amount.trim() !== '' && Number.isFinite(Number(amount)) && Number(amount) >= 0
  return (
    <Box sx={{ py: 1, borderTop: '1px solid', borderColor: 'divider' }} data-testid={testId}>
      <Typography variant="body2" sx={{ fontWeight: 600 }}>
        {salt.name} · {PART_WORDS[salt.salt_part]}
        <Typography component="span" variant="caption" color="text.secondary">
          {salt.planned != null ? ` · planned ${num(salt.planned)} ${salt.unit}` : ''}
        </Typography>
      </Typography>
      {salt.check ? (
        <CheckedLine check={salt.check} lots={props.lots} unit={salt.unit} canEdit={canCheck} onUncheck={() => props.onUncheck(salt.check!)} onCorrect={() => props.onCorrect(salt.check!)} testId={testId} />
      ) : canCheck ? (
        <Box
          component="form"
          noValidate
          onSubmit={(e: FormEvent) => {
            e.preventDefault()
            if (!valid || busy) return
            props.onCheck({ amount, ...(salt.salt_part === 'kettle' ? { salt_timing: timing } : {}) })
          }}
          sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center', mt: 0.5 }}
        >
          <TextField size="small" label={salt.unit} value={amount} onChange={(e) => setAmount(e.target.value)} sx={{ width: 110 }} slotProps={{ htmlInput: { inputMode: 'decimal', 'data-testid': `${testId}-amount` } }} />
          {salt.salt_part === 'kettle' && (
            <RadioGroup row value={timing} onChange={(e) => setTiming(e.target.value as 'kettle_fill' | 'flame_out')}>
              <FormControlLabel value="kettle_fill" control={<Radio size="small" />} label="Kettle fill" />
              <FormControlLabel value="flame_out" control={<Radio size="small" />} label="Flame out" />
            </RadioGroup>
          )}
          <Button type="submit" variant="contained" size="small" disabled={!valid || busy} data-testid={`${testId}-check`}>
            {busy ? <CircularProgress size={18} /> : 'Check'}
          </Button>
        </Box>
      ) : null}
      <SaveLine save={save} />
    </Box>
  )
}

// --- Dialogs ----------------------------------------------------------------

function CodeDialog({ asking, onCancel, onSubmit }: { asking: Asking | null; onCancel: () => void; onSubmit: (code: string) => void }) {
  return (
    <Dialog open={!!asking} onClose={onCancel} maxWidth="xs" fullWidth data-testid="turn-code-dialog">
      {asking && <CodeForm key={asking.attempt} asking={asking} onCancel={onCancel} onSubmit={onSubmit} />}
    </Dialog>
  )
}

function CodeForm({ asking, onCancel, onSubmit }: { asking: Asking; onCancel: () => void; onSubmit: (code: string) => void }) {
  const [code, setCode] = useState('')
  const [fieldError, setFieldError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  usePhoneBackCloses(true, onCancel)
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        if (!/^\d{4}$/.test(code)) return setFieldError('Enter your 4-digit staff code')
        setFieldError(null)
        setBusy(true)
        onSubmit(code)
      }}
    >
      <DialogTitle>{asking.title}</DialogTitle>
      <DialogContent sx={{ pt: '8px !important' }}>
        <StaffCodeField value={code} onChange={setCode} error={fieldError ?? asking.error} helperText={asking.helper} testId="turn-staff-code" autoFocus />
      </DialogContent>
      <DialogActions>
        <Button onClick={onCancel} data-testid="turn-code-cancel">
          Cancel
        </Button>
        <Button type="submit" variant="contained" disabled={busy} data-testid="turn-code-submit">
          {busy ? <CircularProgress size={20} /> : 'Continue'}
        </Button>
      </DialogActions>
    </form>
  )
}

const BATCH_RECIPE = 'batch'

function StartDialog({ batchId, n, onClose, onStart }: { batchId: number; n: number; onClose: () => void; onStart: (body: Record<string, unknown>) => Promise<string | null> }) {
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

function FinishDialog({ n, preview, onClose, onFinish }: { n: number; preview: FinishPreview; onClose: () => void; onFinish: () => void }) {
  const missing = preview.missing_lines.length > 0 || preview.missing.length > 0
  const [busy, setBusy] = useState(false)
  usePhoneBackCloses(true, onClose)
  return (
    <Dialog open onClose={onClose} maxWidth="xs" fullWidth data-testid="turn-finish-dialog">
      <DialogTitle>Finish turn {n}</DialogTitle>
      <DialogContent>
        {missing ? (
          <>
            {preview.missing_lines.length > 0 && (
              <>
                <Typography variant="body2">Not checked off:</Typography>
                <Box component="ul" sx={{ mt: 0.5, pl: 3 }} data-testid="turn-finish-missing-lines">
                  {preview.missing_lines.map((l) => (
                    <li key={l}>
                      <Typography variant="body2">{l}</Typography>
                    </li>
                  ))}
                </Box>
              </>
            )}
            {preview.missing.length > 0 && (
              <Typography variant="body2" data-testid="turn-finish-missing">
                No reading yet: {preview.missing.join(', ')}.
              </Typography>
            )}
          </>
        ) : (
          <Typography variant="body2">Every line is checked off.</Typography>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} data-testid="turn-finish-cancel">
          Cancel
        </Button>
        <Button
          variant="contained"
          disabled={busy}
          onClick={() => {
            setBusy(true)
            onFinish()
          }}
          data-testid="turn-finish-save"
        >
          {missing ? 'Finish anyway' : 'Finish'}
        </Button>
      </DialogActions>
    </Dialog>
  )
}

function ChangeDialog({
  line,
  lots,
  lastTurn,
  onClose,
  onSave,
}: {
  line: TurnLine
  lots: ItemLot[]
  lastTurn: boolean
  onClose: () => void
  onSave: (scope: 'turn' | 'remaining', changes: Record<string, unknown>) => Promise<string | null>
}) {
  const [amount, setAmount] = useState(line.amount_text ?? (line.planned != null ? num(line.planned, 4) : ''))
  const [lot, setLot] = useState(line.preferred_lot_id ? String(line.preferred_lot_id) : AUTO)
  const [minutes, setMinutes] = useState(line.minutes != null ? num(line.minutes) : '')
  const [scope, setScope] = useState<'turn' | 'remaining'>('turn')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // Local QA gap 3 (spec §4.2): the product and the Use, too.
  const catalog = useRecipeCatalog()
  const section = LINE_SECTIONS.find((x) => x.key === line.section)
  const options = section ? (catalog.options[section.key] ?? []) : []
  const current = options.find((o) => (o.productId != null && o.productId === line.product_id) || (o.ingredientId != null && o.ingredientId === line.ingredient_id && o.form === line.form)) ?? null
  const [pick, setPick] = useState<string | null>(null)
  const chosen = pick == null ? current : (options.find((o) => o.key === pick) ?? null)
  const productChanged = pick != null && chosen != null && chosen.key !== current?.key
  const [use, setUse] = useState(line.use ?? '')
  const hop = line.section === 'hop_brew_day'
  const boil = hop ? use !== 'first_wort' : line.group === 'boil' || line.group === 'whirlpool'
  usePhoneBackCloses(true, onClose)
  return (
    <Dialog open onClose={onClose} maxWidth="xs" fullWidth data-testid="turn-change-dialog">
      <form
        noValidate
        onSubmit={async (e) => {
          e.preventDefault()
          if (busy) return
          const changes: Record<string, unknown> = {}
          if (amount !== (line.amount_text ?? '')) changes.amount_text = amount
          if (productChanged && chosen) {
            if (chosen.productId) changes.product_id = chosen.productId
            if (chosen.ingredientId) {
              changes.ingredient_id = chosen.ingredientId
              changes.form = chosen.form
            }
            // Another product's lots: the lot goes back to the use order.
            changes.preferred_lot_id = null
          } else if (lot !== (line.preferred_lot_id ? String(line.preferred_lot_id) : AUTO)) changes.preferred_lot_id = lot === AUTO ? null : Number(lot)
          if (section && use !== '' && use !== (line.use ?? '')) changes.use = use
          if (boil && minutes !== (line.minutes != null ? num(line.minutes) : '')) changes.minutes = minutes === '' ? null : minutes
          if (Object.keys(changes).length === 0) return onClose()
          setBusy(true)
          const err = await onSave(scope, changes)
          setBusy(false)
          setError(err)
        }}
      >
        <DialogTitle>Change {line.name}</DialogTitle>
        <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '8px !important' }}>
          {error && (
            <Alert severity="error" data-testid="turn-change-error">
              {error}
            </Alert>
          )}
          <TextField label={`Amount (${line.unit ?? ''})`} value={amount} onChange={(e) => setAmount(e.target.value)} slotProps={{ htmlInput: { 'data-testid': 'turn-change-amount' } }} />
          {section && (
            <Autocomplete
              options={options}
              value={chosen}
              loading={catalog.loading}
              disableClearable={chosen != null}
              onChange={(_, o) => setPick(o?.key ?? null)}
              getOptionLabel={(o) => o.label}
              getOptionKey={(o) => o.key}
              isOptionEqualToValue={(a, b) => a.key === b.key}
              renderInput={(params) => <TextField {...params} size="small" label={hop ? 'Hop' : 'Product'} slotProps={{ htmlInput: { ...params.inputProps, 'data-testid': 'turn-change-product' } }} />}
            />
          )}
          {lots.length > 0 && !productChanged && <LotSelect lots={lots} value={lot} onChange={setLot} testId="turn-change-lot" unit={line.unit} />}
          {section && section.uses.length > 1 && (
            <TextField select size="small" label="Use" value={use} onChange={(e) => setUse(e.target.value)} slotProps={{ select: { SelectDisplayProps: { 'data-testid': 'turn-change-use' } as object } }}>
              {section.uses.map((u) => (
                <MenuItem key={u} value={u}>
                  {lineUseText(u)}
                </MenuItem>
              ))}
            </TextField>
          )}
          {boil && <TextField label="Minutes" value={minutes} onChange={(e) => setMinutes(e.target.value)} slotProps={{ htmlInput: { inputMode: 'decimal', 'data-testid': 'turn-change-minutes' } }} />}
          {!lastTurn && (
            <RadioGroup value={scope} onChange={(e) => setScope(e.target.value as 'turn' | 'remaining')}>
              <FormControlLabel value="turn" control={<Radio />} label="This turn" data-testid="turn-change-scope-turn" />
              <FormControlLabel value="remaining" control={<Radio />} label="All remaining turns" data-testid="turn-change-scope-remaining" />
            </RadioGroup>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose} data-testid="turn-change-cancel">
            Cancel
          </Button>
          <Button type="submit" variant="contained" disabled={busy} data-testid="turn-change-save">
            {busy ? <CircularProgress size={20} /> : 'Save'}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  )
}

function CorrectDialog({ name, unit, check, lots, onClose, onSave }: { name: string; unit: string | null; check: TurnCheck; lots: ItemLot[]; onClose: () => void; onSave: (body: Record<string, unknown>) => Promise<string | null> }) {
  const [amount, setAmount] = useState(num(check.amount, 4))
  const [lot, setLot] = useState(AUTO)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const valid = amount.trim() !== '' && Number.isFinite(Number(amount)) && Number(amount) >= 0
  usePhoneBackCloses(true, onClose)
  return (
    <Dialog open onClose={onClose} maxWidth="xs" fullWidth data-testid="turn-correct-dialog">
      <form
        noValidate
        onSubmit={async (e) => {
          e.preventDefault()
          if (busy || !valid) return
          setBusy(true)
          const body: Record<string, unknown> = { amount }
          if (lot !== AUTO) body.lots = [{ lot_id: Number(lot), amount }]
          const err = await onSave(body)
          setBusy(false)
          setError(err)
        }}
      >
        <DialogTitle>Change {name}</DialogTitle>
        <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '8px !important' }}>
          <Typography variant="body2" color="text.secondary">
            Checked: {checkText(check)}. Changing it puts back what it took and takes the new amount.
          </Typography>
          {error && (
            <Alert severity="error" data-testid="turn-correct-error">
              {error}
            </Alert>
          )}
          <TextField label={`Amount (${unit ?? ''})`} value={amount} onChange={(e) => setAmount(e.target.value)} slotProps={{ htmlInput: { inputMode: 'decimal', 'data-testid': 'turn-correct-amount' } }} />
          {lots.length > 0 && <LotSelect lots={lots} value={lot} onChange={setLot} testId="turn-correct-lot" unit={unit} />}
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose} data-testid="turn-correct-cancel">
            Cancel
          </Button>
          <Button type="submit" variant="contained" disabled={busy || !valid} data-testid="turn-correct-save">
            {busy ? <CircularProgress size={20} /> : 'Save'}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  )
}

function HistoryDialog({ screen, onClose }: { screen: TurnScreen; onClose: () => void }) {
  usePhoneBackCloses(true, onClose)
  const scroller = useRef<HTMLDivElement>(null)
  return (
    <Dialog open onClose={onClose} maxWidth="sm" fullWidth data-testid="turn-history">
      <DialogTitle>Turn {screen.turn.number} history</DialogTitle>
      <DialogContent ref={scroller}>
        {screen.history.length === 0 ? (
          <Typography variant="body2" color="text.secondary">
            Nothing yet.
          </Typography>
        ) : (
          screen.history.map((e) => (
            <Box key={e.id} sx={{ py: 0.75, borderTop: '1px solid', borderColor: 'divider' }} data-testid="turn-history-row">
              <Typography variant="body2">{eventText(e)}</Typography>
              <Typography variant="caption" color="text.secondary">
                {[dayText(e.date), e.time, e.by?.name, e.device ? `on ${e.device}` : null].filter(Boolean).join(' · ')}
              </Typography>
            </Box>
          ))
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} data-testid="turn-history-close">
          Close
        </Button>
      </DialogActions>
    </Dialog>
  )
}
