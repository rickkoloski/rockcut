import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { layoutFor } from '../hooks/useLayout'

// D72 Stop 1 (L1, plan "Layout breakpoints"): `?w=1` on any page shows the
// window's size, its pixel ratio and the layout useLayout picks, so Matt can
// read it on the Brewery device and a Taproom tablet. Mounted once in
// main.tsx; Stop 5 removes this file and that line.

function measure() {
  const w = window.innerWidth
  const h = window.innerHeight
  return `${w} × ${h} · dpr ${window.devicePixelRatio} · ${layoutFor(w)}`
}

export default function WidthReadout() {
  const { search } = useLocation()
  const on = new URLSearchParams(search).get('w') === '1'
  const [text, setText] = useState(measure)
  useEffect(() => {
    if (!on) return
    const update = () => setText(measure())
    update()
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [on])
  if (!on) return null
  return (
    <div
      data-testid="width-readout"
      style={{ position: 'fixed', left: 8, bottom: 8, zIndex: 2000, padding: '4px 8px', borderRadius: 6, background: 'rgba(0,0,0,.8)', color: '#fff', font: '600 13px/1.3 system-ui, sans-serif', pointerEvents: 'none' }}
    >
      {text}
    </div>
  )
}
