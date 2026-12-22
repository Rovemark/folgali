'use client'

import { useEffect, useRef } from 'react'
import { ms, noMotion } from '@/components/life/movement'
import { useInView } from '@/components/showcase/motion'

/**
 * A number that counts up once, the first time it is seen. The server already writes the final number, so without scripts, with "reduce
 * motion" or before it is seen the text is right; the count only rewrites the text of the same element and always ends on `value`.
 */
export default function CountUp({ value, locale, delay = 0 }: { value: number; locale: string; delay?: number }) {
  const el = useRef<HTMLSpanElement>(null)
  const seen = useInView(el, { once: true, threshold: 0.4 })
  useEffect(() => {
    const node = el.current
    if (!seen || !node || noMotion() || value < 2) return
    const format = new Intl.NumberFormat(locale)
    const total = ms('--conta-sobe', 900)
    let frame = 0
    let start = 0
    const step = (now: number) => {
      start ||= now + delay
      const p = Math.min(1, Math.max(0, (now - start) / total))
      node.textContent = format.format(Math.round(value * (1 - (1 - p) ** 3)))
      if (p < 1) frame = window.requestAnimationFrame(step)
    }
    frame = window.requestAnimationFrame(step)
    return () => {
      window.cancelAnimationFrame(frame)
      node.textContent = format.format(value)
    }
  }, [seen, value, locale, delay])
  return <span ref={el} className="count-up">{new Intl.NumberFormat(locale).format(value)}</span>
}
