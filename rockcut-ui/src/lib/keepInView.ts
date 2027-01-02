import { useEffect, useRef } from 'react'

// D73 Stop 7d (gap 16): a row's reason is brought into view when it appears,
// clear of the screen's sticky header (`data-sticky-header`) and of anything
// fixed at the bottom. Nothing moves when it's all in view already. One taller
// than the space shows its start, where the reason is (Stop 7f, gap 19).

const FIXED_BOTTOM = '[data-testid="env-banner"], .MuiSnackbar-root'
const GAP = 8
/** How long a refresh that moves the rows is followed. */
const FOLLOW_MS = 15_000

function scrollClear(el: HTMLElement) {
  const header = document.querySelector<HTMLElement>('[data-sticky-header]')
  const bottom = [...document.querySelectorAll<HTMLElement>(FIXED_BOTTOM)].map((e) => e.getBoundingClientRect()).filter((r) => r.height > 0 && r.top > window.innerHeight / 2)
  const above = (header?.offsetHeight ?? 0) + GAP
  const below = Math.max(0, ...bottom.map((r) => window.innerHeight - r.top)) + GAP
  el.style.scrollMarginTop = `${above}px`
  el.style.scrollMarginBottom = `${below}px`
  const tall = el.getBoundingClientRect().height > window.innerHeight - above - below
  el.scrollIntoView({ block: tall ? 'start' : 'nearest', inline: 'nearest' })
}

/** For the element that shows `text`. The re-read that follows a refusal can move the row, so it's kept in view until the person does something. */
export function useKeepInView<T extends HTMLElement>(text: string | null | undefined) {
  const ref = useRef<T>(null)
  useEffect(() => {
    const el = ref.current
    if (!text || !el) return
    scrollClear(el)
    const watch = new ResizeObserver(() => scrollClear(el))
    watch.observe(document.body)
    const events = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const
    const stop = () => {
      watch.disconnect()
      clearTimeout(timer)
      for (const e of events) window.removeEventListener(e, stop, true)
    }
    const timer = setTimeout(stop, FOLLOW_MS)
    for (const e of events) window.addEventListener(e, stop, { capture: true, passive: true })
    return stop
  }, [text])
  return ref
}
