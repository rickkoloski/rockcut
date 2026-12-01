import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Link as RouterLink, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Alert, Box, Button, CircularProgress, MenuItem, TextField, Typography } from '@mui/material'
import PrintIcon from '@mui/icons-material/PrintOutlined'
import api from '../../lib/api'
import parseApiError from '../../lib/parseApiError'
import PageHeader from '../../components/PageHeader'
import ItemNotFound from '../../components/ItemNotFound'
import { httpStatus, retryUnless404 } from '../../lib/notFound'
import { basedOnText, getBrewLog, refBasedOn, type BrewLog, type Recipe } from '../../lib/recipes'
import { domSheet, fitSheet, pagesFor, type FitResult } from '../../lib/brewLogFit'

// D68 §7, §2.34–2.37 (Stop 4): the Brew Log, one US Letter page per turn,
// layout B: left 57 % the recipe (header, salts with Water ppm beside them,
// grist, kettle / fermenter additions, hops, notes), right 43 % the kettle
// fill readings and the brew steps (time rows bold at the left, reading
// rows indented, the target at the right, split boxes for gravity / pH; no
// column headers). Everything printed is the `brew_log` answer as it comes:
// no math here. Blank boxes stay blank (D66 fills them later).
//
// The sheet is the Letter page's printable box (7.5 × 10 in at 0.5 in
// margins: 720 × 958 px, a pixel short of 960 so rounding never spills onto
// a second page). The fit (`lib/brewLogFit`) runs on load and before print.
// Printing hides everything but the sheet.
//
// Stop 7 gap 14 (Matt: option a): when it still doesn't fit at the smallest
// rows, the sheet grows and continues onto a second page (`.pages`): the
// recipe, then the kettle fill and steps under it, rows kept whole, nothing
// cut off; the notice says how many pages print.

const SHEET_W = 720
const SHEET_H = 958
const TURNS = [1, 2, 3]

const css = `
@page { size: letter portrait; margin: 0.5in; }
.brewlog-sheet { --rh: 24px; width: ${SHEET_W}px; height: ${SHEET_H}px; overflow: hidden; box-sizing: border-box;
  background: #fff; color: #111; font: 12px/1.1 Roboto, Helvetica, Arial, sans-serif;
  display: grid; grid-template-columns: minmax(0, 57fr) minmax(0, 43fr); column-gap: 14px; }
.brewlog-sheet .col { display: flex; flex-direction: column; gap: 8px; min-width: 0; min-height: 0; }
.brewlog-sheet h3 { font-size: 11px; font-weight: 700; margin: 0 0 2px; color: #111; }
.brewlog-sheet table { table-layout: fixed; width: 100%; border-collapse: collapse; }
.brewlog-sheet td, .brewlog-sheet th { border: 1px solid #999; padding: 0 4px; height: var(--rh); line-height: 1.1;
  white-space: nowrap; overflow: hidden; color: #111; font-size: 12px; text-align: left; font-weight: 400; box-sizing: border-box; }
.brewlog-sheet th { font-size: 11px; font-weight: 600; background: #f2f2f2; }
.brewlog-sheet .num { text-align: right; font-variant-numeric: tabular-nums; }
.brewlog-sheet .kv td:first-child { width: 40%; }
.brewlog-sheet .sub { font-size: 10px; color: #444; font-style: italic; margin-left: 6px; }
.brewlog-sheet .saltrow { display: grid; grid-template-columns: minmax(0, 74fr) minmax(0, 26fr); column-gap: 8px; }
.brewlog-sheet .bbl td:first-child { text-align: center; font-weight: 600; }
.brewlog-sheet .steps td:nth-child(1) { width: 46%; }
.brewlog-sheet .steps td:nth-child(2) { width: 32%; }
.brewlog-sheet .steps td:nth-child(3) { width: 22%; text-align: right; color: #333; }
.brewlog-sheet .steps tr.time td:first-child { font-weight: 700; }
.brewlog-sheet .steps tr.reading td:first-child { padding-left: 16px; }
.brewlog-sheet .steps td.split { background: linear-gradient(to right, transparent calc(50% - .5px), #999 calc(50% - .5px), #999 calc(50% + .5px), transparent calc(50% + .5px)); }
.brewlog-sheet .notes { flex: 1; display: flex; flex-direction: column; min-height: 0; }
.brewlog-sheet .notes > div { flex: 1; border: 1px solid #999; padding: 2px 4px; font-size: 11px; white-space: pre-wrap; overflow: hidden; }
.brewlog-sheet.pages { height: auto; min-height: ${SHEET_H}px; overflow: visible; display: block; }
.brewlog-sheet.pages .col + .col { margin-top: 12px; }
.brewlog-sheet.pages .notes > div { min-height: 96px; overflow: visible; }
.brewlog-sheet.pages tr { break-inside: avoid; }
@media print {
  html, body { background: #fff !important; }
  body > *:not(#root) { display: none !important; }
  #root *:not(:has(.brewlog-sheet)):not(.brewlog-sheet):not(.brewlog-sheet *) { display: none !important; }
  #root *:has(.brewlog-sheet) { display: block !important; margin: 0 !important; padding: 0 !important; border: 0 !important;
    box-shadow: none !important; position: static !important; width: auto !important; min-width: 0 !important; max-width: none !important;
    height: auto !important; min-height: 0 !important; overflow: visible !important; transform: none !important; background: none !important; }
  .brewlog-sheet { break-inside: avoid; }
  .brewlog-sheet.pages { break-inside: auto; }
}
`

export default function BrewLogPage() {
  const { id, vid } = useParams<{ id: string; vid: string }>()
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const turnParam = Number(params.get('turn'))
  const turn = TURNS.includes(turnParam) ? turnParam : 1
  const versionId = Number(vid)

  const recipeQ = useQuery({
    queryKey: ['recipe', Number(id)],
    queryFn: async () => (await api.get<{ data: Recipe }>(`/api/recipes/${id}`)).data.data,
    retry: retryUnless404,
  })
  const logQ = useQuery({
    queryKey: ['brew_log', versionId, turn],
    queryFn: () => getBrewLog(versionId, turn),
    retry: retryUnless404,
    staleTime: 0,
    gcTime: 0,
  })

  if (httpStatus(recipeQ.error) === 404 || httpStatus(logQ.error) === 404)
    return <ItemNotFound what="Recipe" backTo="/recipes" backLabel="Back to Recipes" testId="recipe-not-found" />
  const recipe = recipeQ.data
  const versions = recipe ? [...recipe.drafts.map((d) => ({ id: d.id, label: `${d.name}${d.based_on ? ` · ${refBasedOn(d)}` : ''}` })), ...recipe.published.map((p) => ({ id: p.id, label: `Version ${p.label}` }))] : []

  return (
    <>
      <style>{css}</style>
      <Box sx={{ displayPrint: 'none' }}>
        <PageHeader breadcrumbs={[{ label: 'Home', to: '/' }, { label: 'Recipes', to: '/recipes' }, { label: recipe?.name ?? 'Recipe', to: `/recipes/${id}/versions/${vid}` }, { label: 'Brew Log' }]} title="Brew Log" />
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5, alignItems: 'center', mb: 2 }} data-testid="brew-log-controls">
          <TextField
            select
            size="small"
            label="Version"
            value={versions.some((v) => v.id === versionId) ? versionId : ''}
            onChange={(e) => navigate(`/recipes/${id}/versions/${e.target.value}/brew-log?turn=${turn}`)}
            sx={{ minWidth: 220 }}
            slotProps={{ htmlInput: { 'data-testid': 'brew-log-version' } }}
          >
            {versions.map((v) => (
              <MenuItem key={v.id} value={v.id}>
                {v.label}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            select
            size="small"
            label="Turn"
            value={turn}
            onChange={(e) => setParams({ turn: String(e.target.value) }, { replace: true })}
            sx={{ minWidth: 100 }}
            slotProps={{ htmlInput: { 'data-testid': 'brew-log-turn' } }}
          >
            {TURNS.map((t) => (
              <MenuItem key={t} value={t}>
                Turn {t}
              </MenuItem>
            ))}
          </TextField>
          <Button variant="contained" startIcon={<PrintIcon />} onClick={() => window.print()} disabled={!logQ.data} data-testid="brew-log-print">
            Print
          </Button>
          <Button component={RouterLink} to={`/recipes/${id}/versions/${vid}`} data-testid="brew-log-back">
            Back to the recipe
          </Button>
        </Box>
      </Box>
      {(recipeQ.error || logQ.error) && <Alert severity="error">{parseApiError(recipeQ.error ?? logQ.error)}</Alert>}
      {!logQ.data && !logQ.error && <CircularProgress />}
      {logQ.data && <Sheet log={logQ.data} />}
    </>
  )
}

/** A cell whose text shrinks to fit (never wraps). */
function C({ children, className, testId, th }: { children?: ReactNode; className?: string; testId?: string; th?: boolean }) {
  const Tag = th ? 'th' : 'td'
  return (
    <Tag data-fit-cell="" className={className} data-testid={testId}>
      {children}
    </Tag>
  )
}

function Table({ head, children, className, testId, widths }: { head?: string[]; children: ReactNode; className?: string; testId?: string; widths?: string[] }) {
  return (
    <table className={className} data-testid={testId}>
      {widths && (
        <colgroup>
          {widths.map((w, i) => (
            <col key={i} style={{ width: w }} />
          ))}
        </colgroup>
      )}
      <tbody>
        {head && (
          <tr>
            {head.map((h, i) => (
              <C key={i} th className={i > 0 && /Lb|Mash|Lauter|Kettle|Amount|%/.test(h) ? 'num' : undefined}>
                {h}
              </C>
            ))}
          </tr>
        )}
        {children}
      </tbody>
    </table>
  )
}

function Sheet({ log }: { log: BrewLog }) {
  const ref = useRef<HTMLDivElement>(null)
  const [fit, setFit] = useState<FitResult | null>(null)
  const h = log.header

  const run = useCallback(() => {
    const el = ref.current
    if (!el) return
    el.classList.remove('pages')
    const result = fitSheet(domSheet(el))
    // Gap 14: too long at the smallest rows: it grows onto more pages.
    if (!result.fits) el.classList.add('pages')
    setFit({ ...result, pages: result.fits ? 1 : pagesFor(el.scrollHeight, SHEET_H) })
  }, [])

  useLayoutEffect(run, [run, log])
  useEffect(() => {
    // Fonts can arrive after the first layout; fit again then.
    document.fonts?.ready.then(run).catch(() => {})
    window.addEventListener('beforeprint', run)
    return () => window.removeEventListener('beforeprint', run)
  }, [run])

  const based = basedOnText(h.based_on, !!h.based_on_draft, h.based_on_published)
  const title = h.draft ? `${h.version}${based ? ` · ${based}` : ''} · Turn ${h.turn}` : `Version ${h.version} · Turn ${h.turn}`
  const against = (calc: string | null, target: string | null) => (calc == null ? '' : target ? `${calc} calc on ${target} brand target` : `${calc} calc, no brand target`)

  return (
    <Box sx={{ overflowX: 'auto', maxWidth: '100%', '@media print': { overflow: 'visible' } }}>
      {fit && !fit.fits && (
        <Alert severity="warning" sx={{ mb: 1, displayPrint: 'none' }} data-testid="brew-log-overflow">
          This recipe doesn't fit one page even at the smallest rows, so it prints on {fit.pages ?? 2} pages. Nothing is cut off.
        </Alert>
      )}
      <Box sx={{ border: '1px solid', borderColor: 'divider', width: 'fit-content', p: '0.5in', bgcolor: '#fff', '@media print': { p: 0, border: 0 } }}>
        <div ref={ref} className="brewlog-sheet" data-testid="brew-log-sheet" data-row-height={fit?.rowHeight} data-fits={fit ? String(fit.fits) : undefined} data-pages={fit?.pages}>
          <div className="col">
            <Table className="kv" testId="brew-log-header">
              <tr>
                <C>
                  <b data-testid="brew-log-recipe">{h.recipe}</b>
                </C>
                <C testId="brew-log-title">{title}</C>
              </tr>
              {['Batch #', 'Date', 'Brewer'].map((label) => (
                <tr key={label}>
                  <C>{label}</C>
                  <C />
                </tr>
              ))}
              <tr>
                <C>Batch yield &amp; Efficiency</C>
                <C testId="brew-log-yield">{`${h.yield}  •  ${h.efficiency}`}</C>
              </tr>
              <tr>
                <C>Target OG &amp; Effective OG</C>
                <C testId="brew-log-og">{`${h.og ?? ''}  •  ${h.eog ?? ''}`}</C>
              </tr>
              <tr>
                <C>
                  IBU<span className="sub">{h.ibu_equation}</span>
                </C>
                <C testId="brew-log-ibu">{against(h.ibu, h.ibu_target)}</C>
              </tr>
              <tr>
                <C>Color (SRM)</C>
                <C testId="brew-log-srm">{against(h.srm, h.srm_target)}</C>
              </tr>
            </Table>

            <div className="saltrow">
              <div>
                <h3>Salts (oz)</h3>
                <Table head={['Salt', 'Mash', 'Lauter', 'Kettle']} widths={['37%', '21%', '21%', '21%']} testId="brew-log-salts">
                  {log.salts.map((s, i) => (
                    <tr key={i}>
                      <C>{s.name}</C>
                      <C className="num">{s.mash}</C>
                      <C className="num">{s.lauter}</C>
                      <C className="num">{s.kettle}</C>
                    </tr>
                  ))}
                </Table>
              </div>
              <div>
                <h3>Water (ppm)</h3>
                <Table widths={['50%', '50%']} testId="brew-log-water">
                  {log.water.map((w) => (
                    <tr key={w.ion}>
                      <C>{w.ion}</C>
                      <C className="num">{w.ppm}</C>
                    </tr>
                  ))}
                </Table>
              </div>
            </div>

            <div>
              <h3>Grist</h3>
              <Table head={['Malt', 'Lot', 'Lb', '% extract']} widths={['40%', '28%', '16%', '16%']} testId="brew-log-grist">
                {log.grist.map((g, i) => (
                  <tr key={i}>
                    <C>{g.malt}</C>
                    <C>{g.lot}</C>
                    <C className="num">{g.lb}</C>
                    <C className="num">{g.extract}</C>
                  </tr>
                ))}
                <tr>
                  <C>
                    <b>Total grist</b>
                  </C>
                  <C />
                  <C className="num" testId="brew-log-total-grist">
                    <b>{log.total_grist}</b>
                  </C>
                  <C />
                </tr>
              </Table>
            </div>

            <div>
              <h3>Kettle / fermenter additions</h3>
              <Table head={['Item', 'Unit', 'Amount', 'When']} widths={['46%', '14%', '18%', '22%']} testId="brew-log-additions">
                {log.additions.map((a, i) => (
                  <tr key={i}>
                    <C>{a.item}</C>
                    <C>{a.unit}</C>
                    <C className="num">{a.amount}</C>
                    <C>{a.when}</C>
                  </tr>
                ))}
              </Table>
            </div>

            <div>
              <h3>Hops</h3>
              <Table head={['Lot / AA', 'Hop', 'Lb', 'When']} widths={['38%', '36%', '10%', '16%']} testId="brew-log-hops">
                {log.hops.map((hop, i) => (
                  <tr key={i}>
                    <C>{hop.lot}</C>
                    <C>{hop.hop}</C>
                    <C className="num">{hop.lb}</C>
                    <C>{hop.when}</C>
                  </tr>
                ))}
              </Table>
            </div>

            <div className="notes">
              <h3>Notes</h3>
              <div data-fit-notes="" data-testid="brew-log-notes">
                {h.notes}
              </div>
            </div>
          </div>

          <div className="col">
            <Table head={['bbl', 'G-pH', 'G-grav', 'K-pH', 'K-grav']} className="bbl" widths={['12%', '22%', '22%', '22%', '22%']} testId="brew-log-kettle-fill">
              {log.kettle_fill.map((b) => (
                <tr key={b}>
                  <C>{b}</C>
                  <C />
                  <C />
                  <C />
                  <C />
                </tr>
              ))}
            </Table>
            <Table className="steps" testId="brew-log-steps">
              {log.steps.map((s, i) => (
                <tr key={i} className={s.kind} data-testid={`brew-log-step-${i}`} data-kind={s.kind} data-split={s.split ? 'true' : 'false'}>
                  <C testId={`brew-log-step-${i}-label`}>{s.label}</C>
                  <C className={s.split ? 'split' : undefined} />
                  <C testId={`brew-log-step-${i}-target`}>{s.target}</C>
                </tr>
              ))}
            </Table>
          </div>
        </div>
      </Box>
      {fit && (
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5, displayPrint: 'none' }} data-testid="brew-log-fit">
          {fit.fits ? `Fits one Letter page (rows ${fit.rowHeight} px).` : `Rows at ${fit.rowHeight} px, on ${fit.pages ?? 2} pages.`}
        </Typography>
      )}
    </Box>
  )
}
