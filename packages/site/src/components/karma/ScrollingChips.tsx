'use client'
// A row of chips that, on a narrow screen, scrolls inside itself (folgali-karma.css) instead of widening the page. When the chosen
// chip starts outside the visible part (the last orders on a 320 px phone), it is brought into view, horizontally only: the page
// itself never moves. A relative scrollBy works the same in left-to-right and right-to-left languages.
import { useEffect, useRef, type ReactNode } from 'react'

export default function ScrollingChips({ className, label, current, children }: { className: string; label: string; current: string; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null)
  useEffect(() => {
    const nav = ref.current
    if (!nav || nav.scrollWidth <= nav.clientWidth) return
    const chip = nav.querySelector<HTMLElement>('[aria-current="page"]')
    if (!chip) return
    const box = nav.getBoundingClientRect()
    const c = chip.getBoundingClientRect()
    if (c.left >= box.left && c.right <= box.right) return
    nav.scrollBy({ left: c.left - box.left - (box.width - c.width) / 2 })
  }, [current])
  return (
    <nav ref={ref} className={className} aria-label={label}>
      {children}
    </nav>
  )
}
