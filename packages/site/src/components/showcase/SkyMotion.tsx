'use client'

import { useEffect } from 'react'
import { noMotion } from '@/components/life/movement'

/**
 * Moves what floats in the sky of the home page (src/app/sky.css). Each `[data-depth]` piece drifts against the scroll by its depth, a
 * little with the pointer, and `data-slide` sends it sideways as it crosses the window; the sun and the moon read `--sky-p`, how much of their
 * stretch of the day has gone by. It eases towards the scroll instead of copying it, and stops when there is nothing left to ease. Without
 * JavaScript or with "reduce motion" every piece is still, in its place.
 */
export default function SkyMotion() {
  useEffect(() => {
    if (noMotion()) return
    const pieces = [...document.querySelectorAll<HTMLElement>('.sky [data-depth]')].map((el) => ({ el, depth: Number(el.dataset.depth), slide: Number(el.dataset.slide ?? 0), mid: 0 }))
    const stretches = [...document.querySelectorAll<HTMLElement>('.sky-stretch')].map((el) => ({ el, top: 0, height: 1 }))
    let vh = window.innerHeight
    let at = window.scrollY
    let mx = 0
    let wishX = 0
    let frame = 0
    const measure = () => {
      vh = window.innerHeight
      for (const p of pieces) {
        const box = p.el.offsetParent?.getBoundingClientRect()
        p.mid = (box ? box.top + window.scrollY : 0) + p.el.offsetTop + p.el.offsetHeight / 2
      }
      for (const s of stretches) {
        const r = s.el.getBoundingClientRect()
        s.top = r.top + window.scrollY
        s.height = Math.max(1, r.height)
      }
    }
    const paint = () => {
      frame = 0
      const gap = window.scrollY - at
      at += Math.abs(gap) < 0.4 ? gap : gap * 0.14
      mx += (wishX - mx) * 0.08
      for (const p of pieces) {
        const from = (p.mid - at) / vh - 0.5 // 0 at the middle of the window
        if (from < -1.6 || from > 1.6) continue
        p.el.style.transform = `translate3d(${(mx * p.depth * 34 - from * p.slide * vh).toFixed(1)}px,${(from * p.depth * vh * 0.5).toFixed(1)}px,0)`
      }
      for (const s of stretches) s.el.style.setProperty('--sky-p', Math.min(1, Math.max(0, (at - s.top) / Math.max(1, s.height - vh))).toFixed(4))
      if (Math.abs(window.scrollY - at) > 0.4 || Math.abs(wishX - mx) > 0.004) schedule()
    }
    const schedule = () => { if (!frame) frame = requestAnimationFrame(paint) }
    const resize = () => { measure(); schedule() }
    const point = (e: PointerEvent) => { wishX = (e.clientX / window.innerWidth) * 2 - 1; schedule() }
    measure()
    paint()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', resize)
    if (window.matchMedia('(pointer: fine)').matches) window.addEventListener('pointermove', point, { passive: true })
    // the page grows when the communities arrive
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(resize) : null
    const sky = document.querySelector('.sky')
    if (sky) ro?.observe(sky)
    return () => {
      cancelAnimationFrame(frame)
      ro?.disconnect()
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', resize)
      window.removeEventListener('pointermove', point)
    }
  }, [])
  return null
}
