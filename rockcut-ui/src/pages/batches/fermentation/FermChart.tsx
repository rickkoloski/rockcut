import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { Box, Typography, useTheme } from '@mui/material'
import type { GravityUnit } from '../../../lib/gravity'
import { abv, chartTip, gravityStep, nearestDot, placeStepLabels, tempStep, ticks, tipPlace, type ChartData, type ChartDot } from './fermReadings'
import { plato as toPlato } from '../../../lib/gravity'

// D69 Stop 3 (spec §6.2, decisions 9c, 11, 17, L20): the Readings chart, a
// small SVG (no chart library). Gravity and temperature by day as two panels
// on one day axis (the dataviz rule: one measure per axis, never two
// y-scales), so gravity's panel carries the ABV on its left grid (each
// gridline's ABV on today's eOG) and the expected FG dashed, and the
// temperature has its own panel under it. The Gantt's steps are marked
// across both, today is shaded, knockouts are hollow dots. Gravity in the
// viewer's unit only. Hover (or tap) a dot for its reading (D73 7248: the
// dot nearest the pointer, across and up; a tap elsewhere closes it); the
// table under the chart is its table view. Series colors: the validated default slots 1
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
  // DEV fix 4 (gap 13): each axis's step from its span and its height, so no two labels overlap.
  const gTicks = ticks(data.gRange, gravityStep(unit, data.gRange, gH))
  const tTicks = data.tRange ? ticks(data.tRange, tempStep(data.tRange, tH)) : []
  const dayStep = data.xMax > 20 ? 4 : 2
  const days: number[] = []
  for (let d = 0; d <= data.xMax; d += dayStep) days.push(d)
  const gPts = data.points.filter((p) => p.gravity != null)
  const tPts = data.points.filter((p) => p.temp != null)
  // A step's name only where it fits (two rows, never overlapping; the dashed mark always).
  const labelled = new Map(placeStepLabels(data.steps.map((st) => ({ x: x(st.x), name: st.name })), { left: padL, right: width - padR }).map((l) => [l.index, l]))
  const gFmt = (g: number) => (unit === 'sg' ? g.toFixed(3) : String(Math.round(g * 10) / 10))
  const toP = (g: number) => (unit === 'sg' ? toPlato(g) : g)

  // D73 7248: the dot nearest the pointer, across and up, in screen pixels
  // (`nearestDot`); a reading's gravity and temperature dots both pick it.
  const box = useRef<HTMLDivElement>(null)
  const tip = useRef<HTMLDivElement>(null)
  // The picked dot: its point's key and which of its dots (gravity or temperature).
  const [picked, setPicked] = useState<{ key: string; kind: 'g' | 't' } | null>(null)
  const hover = picked == null ? null : (data.points.find((p) => p.key === picked.key) ?? null)
  const dots: (ChartDot & { kind: 'g' | 't'; vx: number; vy: number })[] = []
  for (const p of data.points) {
    if (p.gravity != null) dots.push({ key: p.key, kind: 'g', x: p.x, seq: p.seq, cx: 0, cy: 0, vx: x(p.x), vy: yg(p.gravity) })
    if (p.temp != null && data.tRange) dots.push({ key: p.key, kind: 't', x: p.x, seq: p.seq, cx: 0, cy: 0, vx: x(p.x), vy: yt(p.temp) })
  }
  const pick = (clientX: number, clientY: number) => {
    const el = box.current
    if (!el) return null
    const r = el.getBoundingClientRect()
    const scale = r.width / width
    const d = nearestDot(
      dots.map((d) => ({ ...d, cx: d.vx * scale, cy: d.vy * scale })),
      { x: clientX - r.left, y: clientY - r.top },
    )
    return d && { key: d.key, kind: d.kind }
  }
  const show = (next: { key: string; kind: 'g' | 't' } | null) => setPicked((cur) => (cur?.key === next?.key && cur?.kind === next?.kind ? cur : next))
  // Touch and pen: a tap (not a scroll) shows the dot under it or closes the tooltip.
  const down = useRef<{ x: number; y: number } | null>(null)
  const onPointerDown = (e: ReactPointerEvent) => {
    if (e.pointerType !== 'mouse') down.current = { x: e.clientX, y: e.clientY }
  }
  const onPointerUp = (e: ReactPointerEvent) => {
    const d = down.current
    down.current = null
    if (e.pointerType === 'mouse' || !d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 10) return
    show(pick(e.clientX, e.clientY))
  }
  // A tap or click off the chart closes it.
  useEffect(() => {
    if (picked == null) return
    const away = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setPicked(null)
    }
    document.addEventListener('pointerdown', away)
    return () => document.removeEventListener('pointerdown', away)
  }, [picked])
  // Inside the chart's box, beside the dot: measured once drawn, set on the node.
  const at = hover ? dots.find((d) => d.key === hover.key && d.kind === picked!.kind) : undefined
  const tipText = hover ? chartTip(hover) : null
  const dotX = at?.vx
  const dotY = at?.vy
  useLayoutEffect(() => {
    const el = box.current
    const t = tip.current
    if (!el || !t || dotX == null || dotY == null) return
    const scale = el.clientWidth / width
    const { left, top } = tipPlace({ dotX: dotX * scale, dotY: dotY * scale, w: t.offsetWidth, h: t.offsetHeight, boxW: el.clientWidth, boxH: el.clientHeight })
    t.style.left = `${left}px`
    t.style.top = `${top}px`
    t.style.visibility = 'visible'
  }, [dotX, dotY, width, tipText?.title, tipText?.values])

  if (data.points.length === 0) {
    return (
      <Typography variant="body2" color="text.secondary" data-testid={`${testId}-empty`}>
        No readings to chart yet.
      </Typography>
    )
  }

  return (
    <Box
      ref={box}
      sx={{ position: 'relative', width: '100%' }}
      data-testid={testId}
      onPointerMove={(e) => e.pointerType === 'mouse' && show(pick(e.clientX, e.clientY))}
      onPointerLeave={(e) => e.pointerType === 'mouse' && setPicked(null)}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerCancel={() => (down.current = null)}
    >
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
              <text x={labelled.get(i)!.x} textAnchor={labelled.get(i)!.anchor} y={top + 9 + labelled.get(i)!.row * 11} fontSize={9} fill={text} data-testid={`${testId}-step-label`}>
                {s.name}
              </text>
            )}
          </g>
        ))}
        <polyline fill="none" stroke={colors.gravity} strokeWidth={2} points={gPts.map((p) => `${x(p.x)},${yg(p.gravity!)}`).join(' ')} />
        {gPts.map((p) => (
          <g key={`gp${p.key}`} data-testid={`${testId}-g-${p.key}`}>
            <circle cx={x(p.x)} cy={yg(p.gravity!)} r={4} fill={p.knockout ? theme.palette.background.paper : colors.gravity} stroke={colors.gravity} strokeWidth={2} data-testid={`${testId}-point`} />
          </g>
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
            {tPts.map((p) => (
              <g key={`tp${p.key}`} data-testid={`${testId}-t-${p.key}`}>
                <circle cx={x(p.x)} cy={yt(p.temp!)} r={4} fill={colors.temp} />
              </g>
            ))}
          </g>
        )}
        {days.map((d) => (
          <text key={`d${d}`} x={x(d)} y={height - 6} fontSize={10} textAnchor="middle" fill={text}>
            {d === 0 ? 'Brew' : `D${d}`}
          </text>
        ))}
        {hover && <line x1={x(hover.x)} x2={x(hover.x)} y1={top} y2={height - bottom} stroke={theme.palette.text.primary} strokeOpacity={0.4} />}
        {/* D73 7248: the picked reading's dots, ringed (the line alone can't tell two dots on one day apart). */}
        {hover &&
          dots
            .filter((d) => d.key === hover.key)
            .map((d, i) => <circle key={`pick${i}`} cx={d.vx} cy={d.vy} r={7.5} fill="none" stroke={theme.palette.text.primary} strokeWidth={2} data-testid={`${testId}-picked`} data-reading={hover.knockout ? undefined : hover.key.slice(1)} />)}
      </svg>
      {hover && (
        <Box
          ref={tip}
          sx={{
            position: 'absolute',
            left: 0,
            top: 0,
            visibility: 'hidden',
            maxWidth: '100%',
            bgcolor: 'background.paper',
            color: 'text.primary',
            border: 1,
            borderColor: 'divider',
            borderRadius: 1,
            px: 1,
            py: 0.5,
            pointerEvents: 'none',
            boxShadow: 1,
          }}
          data-testid={`${testId}-tooltip`}
          data-reading={hover.knockout ? undefined : hover.key.slice(1)}
        >
          <Typography variant="caption" sx={{ display: 'block', fontWeight: 700 }}>
            {tipText!.title}
          </Typography>
          <Typography variant="caption" sx={{ display: 'block' }} data-testid={`${testId}-tooltip-values`}>
            {tipText!.values}
          </Typography>
        </Box>
      )}
    </Box>
  )
}
