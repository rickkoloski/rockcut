import { useCallback, useEffect, useState } from 'react'
import { Link as RouterLink, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Box, Button, CircularProgress, Typography } from '@mui/material'
import useAuth from '../../../hooks/useAuth'
import useTurnHold from '../../../hooks/useTurnHold'
import useUnsavedWarning from '../../../hooks/useUnsavedWarning'
import ConfirmDialog from '../../../components/ConfirmDialog'
import { recordedAs, staffCodeFailure } from '../../../lib/acting'
import { firstName } from '../../../lib/tasks'
import { KettleFill, Readings, type ReadingWrite } from './Readings'
import { TargetsBar } from './TargetsBar'
import { SugarPrompt, SwapPrompt } from './Prompts'
import BitteringPrompt from './BitteringPrompt'
import AddLineDialog from './AddLineDialog'
import { NotesSection, PitchSection } from './TurnPitch'
import { Empty, SaveLine, Section, type SaveState, type Write } from './common'
import { apiError } from './turnText'
import { LineRow, SaltRow } from './TurnLines'
import TurnHeader from './TurnHeader'
import CodeDialog, { type Asking } from './CodeDialog'
import StartDialog from './StartDialog'
import FinishDialog from './FinishDialog'
import ChangeDialog from './ChangeDialog'
import CorrectDialog from './CorrectDialog'
import HistoryDialog from './HistoryDialog'
import {
  GROUPS,
  PART_WORDS,
  bitteringDraft,
  bitteringNo,
  boilOrder,
  fetchTurn,
  lineShown,
  newClientId,
  num,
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

export default function TurnScreen() {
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
  const [checkOff, setCheckOff] = useState<TurnScreenData['check_off']>(null)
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
    async (write: Write, opts: { title?: string; once?: boolean; becomesHolder?: boolean } = {}): Promise<TurnScreenData | null> => {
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

  const save = (lineKey: string, write: Write, after?: (s: TurnScreenData) => void) => {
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
