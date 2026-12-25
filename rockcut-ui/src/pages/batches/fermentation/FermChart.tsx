import { useMemo, useRef, useState } from 'react'
import { Box, Typography, useTheme } from '@mui/material'
import type { GravityUnit } from '../../../lib/gravity'
import { abv, ticks, type ChartData, type ChartPoint } from './fermReadings'
import { plato as toPlato } from '../../../lib/gravity'

// D69 Stop 3 (spec §6.2, decisions 9c, 11, 17, L20): the Readings chart, a
// small SVG (no chart library). Gravity and temperature by day as two panels
// on one day axis (the dataviz rule: one measure per axis, never two
// y-scales), so gravity's panel carries the ABV on its left grid (each
// gridline's ABV on today's eOG) and the expected FG dashed, and the
// temperature has its own panel under it. The Gantt's steps are marked
// across both, today is shaded, knockouts are hollow dots. Gravity in the
// viewer's unit only. Hover (or tap) a day for its reading; the table under
// the chart is its table view. Series colors: the validated default slots 1
// and 2 (blue, orange); text wears the theme's text inks.

const SLOT = { light: { gravity: '#257de0', temp: '#f47230' }, dark: { gravity: '#338ced', temp: '#e76624' } }

export default function FermChart({ data, unit, width, testId = 'ferm-chart' }: { data: ChartData; unit: GravityUnit; width: number; testId?: string }) {
  const theme = useTheme()
  const mode = theme.palette.mode === 'dark' ? 'dark' : 'light'
  const colors = SLOT[mode]
  const text = theme.palette.text.secondary
  const grid = theme.palette.divider
  const phone = width < 400
  const padL = phone ? 40 : 46
  const padR = phone ? 34 : 44
  const top = 24
  const gH = phone ? 120 : 150
  const gap = 26
  const tH = data.tRange ? (phone ? 56 : 70) : 0
  const bottom = 20
  const height = top + gH + (tH ? gap + tH : 0) + bottom
  const iw = width - padL - padR
  const x = (d: number) => padL + (Math.max(0, d) / data.xMax) * iw
  const [g0, g1] = data.gRange
  const yg = (g: number) => top + gH - ((g - g0) / (g1 - g0 || 1)) * gH
  const tTop = top + gH + gap
  const yt = (t: number) => (data.tRange ? tTop + tH - ((t - data.tRange[0]) / (data.tRange[1] - data.tRange[0] || 1)) * tH : 0)
  const gStep = unit === 'sg' ? (g1 - g0 > 0.04 ? 0.01 : 0.005) : g1 - g0 > 12 ? 4 : 2
  const gTicks = ticks(data.gRange, gStep)
  const tTicks = data.tRange ? ticks(data.tRange, Math.max(5, Math.ceil((data.tRange[1] - data.tRange[0]) / 15 / 5) * 5)) : []
  const dayStep = data.xMax > 20 ? 4 : 2
  const days: number[] = []
  for (let d = 0; d <= data.xMax; d += dayStep) days.push(d)
  const gPts = data.points.filter((p) => p.gravity != null)
  const tPts = data.points.filter((p) => p.temp != null)
  // A step's name only where it fits: two staggered rows, ~56 px apart within a row (a ramp's Set temps share one).
  const labelled = new Map<number, number>()
  const lastX = [-Infinity, -Infinity]
  data.steps.forEach((s, i) => {
    const row = lastX[0] <= lastX[1] ? 0 : 1
    if (x(s.x) - lastX[row] < 56) return
    labelled.set(i, row)
    lastX[row] = x(s.x)
  })
  const gFmt = (g: number) => (unit === 'sg' ? g.toFixed(3) : String(Math.round(g * 10) / 10))
  const toP = (g: number) => (unit === 'sg' ? toPlato(g) : g)

  const box = useRef<HTMLDivElement>(null)
  const [hover, setHover] = useState<ChartPoint | null>(null)
  const sorted = useMemo(() => [...data.points].sort((a, b) => a.x - b.x), [data.points])
  const pick = (clientX: number) => {
    const el = box.current
    if (!el || sorted.length === 0) return
    const r = el.getBoundingClientRect()
    const vx = ((clientX - r.left) / r.width) * width
    let best = sorted[0]
    for (const p of sorted) if (Math.abs(x(p.x) - vx) < Math.abs(x(best.x) - vx)) best = p
    setHover(Math.abs(x(best.x) - vx) < 28 ? best : null)
  }

  if (data.points.length === 0) {
    return (
      <Typography variant="body2" color="text.secondary" data-testid={`${testId}-empty`}>
        No readings to chart yet.
      </Typography>
    )
  }

  return (
    <Box ref={box} sx={{ position: 'relative', width: '100%' }} data-testid={testId} onMouseMove={(e) => pick(e.clientX)} onMouseLeave={() => setHover(null)} onClick={(e) => pick(e.clientX)}>
      <svg width="100%" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Gravity${data.tRange ? ' and temperature' : ''} by day`} style={{ display: 'block', fontFamily: 'inherit' }}>
        {/* Today, shaded. */}
        {data.today != null && data.today <= data.xMax && (
          <rect x={x(data.today)} y={top} width={Math.max(2, x(data.today + 1) - x(data.today))} height={height - top - bottom} fill={theme.palette.action.hover} data-testid={`${testId}-today`} />
        )}
        {/* Gravity panel: its grid, the ABV on the left grid, the axis on the right. */}
        {gTicks.map((g) => {
          const a = abv(data.eog, toP(g))
          return (
            <g key={`g${g}`}>
              <line x1={padL} x2={width - padR} y1={yg(g)} y2={yg(g)} stroke={grid} />
              <text x={width - padR + 4} y={yg(g) + 3.5} fontSize={10} fill={text}>
                {gFmt(g)}
              </text>
              {a != null && a >= 0 && (
                <text x={padL - 4} y={yg(g) + 3.5} fontSize={10} textAnchor="end" fill={text}>
                  {a.toFixed(1)} %
                </text>
              )}
            </g>
          )
        })}
        <text x={padL - 4} y={top - 12} fontSize={10} textAnchor="end" fill={text}>
          ABV
        </text>
        <text x={width - padR + 4} y={top - 12} fontSize={10} fill={text}>
          {unit === 'sg' ? 'SG' : '°P'}
        </text>
        {data.expectedFg != null && (
          <g data-testid={`${testId}-expected-fg`}>
            <line x1={padL} x2={width - padR} y1={yg(data.expectedFg)} y2={yg(data.expectedFg)} stroke={text} strokeDasharray="5 4" strokeWidth={1.5} />
            <text x={width - padR - 4} y={yg(data.expectedFg) - 4} fontSize={10} textAnchor="end" fill={text}>
              Expected FG {gFmt(data.expectedFg)}
            </text>
          </g>
        )}
        {/* The Gantt's steps, across both panels. */}
        {data.steps.map((s, i) => (
          <g key={`s${i}`} data-testid={`${testId}-step`}>
            <line x1={x(s.x)} x2={x(s.x)} y1={top} y2={height - bottom} stroke={grid} strokeDasharray="2 3" />
            {labelled.has(i) && (
              <text
                x={x(s.x) > width - padR - 70 ? x(s.x) - 3 : x(s.x) + 3}
                textAnchor={x(s.x) > width - padR - 70 ? 'end' : 'start'}
                y={top + 9 + (labelled.get(i)! % 2) * 10}
                fontSize={9}
                fill={text}
              >
                {s.name}
              </text>
            )}
          </g>
        ))}
        <polyline fill="none" stroke={colors.gravity} strokeWidth={2} points={gPts.map((p) => `${x(p.x)},${yg(p.gravity!)}`).join(' ')} />
        {gPts.map((p, i) => (
          <circle key={`gp${i}`} cx={x(p.x)} cy={yg(p.gravity!)} r={4} fill={p.knockout ? theme.palette.background.paper : colors.gravity} stroke={colors.gravity} strokeWidth={2} data-testid={`${testId}-point`} />
        ))}
        {gPts.length > 0 && (
          <text x={Math.min(x(gPts.at(-1)!.x) + 7, width - padR - 30)} y={yg(gPts.at(-1)!.gravity!) - 7} fontSize={10} fontWeight={700} fill={theme.palette.text.primary}>
            {gFmt(gPts.at(-1)!.gravity!)}
          </text>
        )}
        {/* Temperature panel. */}
        {data.tRange && (
          <g data-testid={`${testId}-temp`}>
            {tTicks.map((t) => (
              <g key={`t${t}`}>
                <line x1={padL} x2={width - padR} y1={yt(t)} y2={yt(t)} stroke={grid} />
                <text x={width - padR + 4} y={yt(t) + 3.5} fontSize={10} fill={text}>
                  {t}°
                </text>
              </g>
            ))}
            <text x={padL - 4} y={tTop + 9} fontSize={10} textAnchor="end" fill={text}>
              °F
            </text>
            <polyline fill="none" stroke={colors.temp} strokeWidth={2} points={tPts.map((p) => `${x(p.x)},${yt(p.temp!)}`).join(' ')} />
            {tPts.map((p, i) => (
              <circle key={`tp${i}`} cx={x(p.x)} cy={yt(p.temp!)} r={4} fill={colors.temp} />
            ))}
          </g>
        )}
        {days.map((d) => (
          <text key={`d${d}`} x={x(d)} y={height - 6} fontSize={10} textAnchor="middle" fill={text}>
            {d === 0 ? 'Brew' : `D${d}`}
          </text>
        ))}
        {hover && <line x1={x(hover.x)} x2={x(hover.x)} y1={top} y2={height - bottom} stroke={theme.palette.text.primary} strokeOpacity={0.4} />}
      </svg>
      {hover && (
        <Box
          sx={{
            position: 'absolute',
            top: 4,
            left: `${Math.min(70, Math.max(0, (x(hover.x) / width) * 100))}%`,
            bgcolor: 'background.paper',
            border: 1,
            borderColor: 'divider',
            borderRadius: 1,
            px: 1,
            py: 0.5,
            pointerEvents: 'none',
            boxShadow: 1,
          }}
          data-testid={`${testId}-tooltip`}
        >
          <Typography variant="caption" sx={{ display: 'block', fontWeight: 700 }}>
            Day {Math.floor(hover.x)} · {hover.label}
          </Typography>
          <Typography variant="caption" sx={{ display: 'block' }}>
            {[hover.gravity != null ? `${gFmt(hover.gravity)} ${unit === 'sg' ? 'SG' : '°P'}` : null, hover.abv != null ? `${hover.abv.toFixed(1)} % ABV` : null, hover.temp != null ? `${hover.temp}°F` : null].filter(Boolean).join(' · ')}
          </Typography>
        </Box>
      )}
    </Box>
  )
}
