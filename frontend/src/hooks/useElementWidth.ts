/**
 * Width of an element, kept up to date with a ResizeObserver.
 *
 * Used instead of Recharts' ResponsiveContainer, which on narrow screens
 * could keep a stale, larger width: the chart then propped up its own grid
 * track and widened the page past the phone's screen.
 */
import { useLayoutEffect, useRef, useState } from 'react'

export function useElementWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [width, setWidth] = useState(0)

  useLayoutEffect(() => {
    const element = ref.current
    if (!element) return
    const update = () => setWidth(Math.floor(element.getBoundingClientRect().width))
    update()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(update)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  return [ref, width] as const
}
