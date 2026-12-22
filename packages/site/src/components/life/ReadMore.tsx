'use client'

import { useId, useRef, useState, type ReactNode } from 'react'
import type { ReadMoreTexts } from '@/i18n/read-more'

/** A long text folded in the list. The whole text is always in the page (search in page, screen readers); only the height is short. */
export default function ReadMore({ t, children }: { t: ReadMoreTexts; children: ReactNode }) {
  const id = useId()
  const box = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const toggle = () => {
    // closing from the end of a long text would leave the reader lost further down: bring the start of the post back
    if (open && box.current && box.current.getBoundingClientRect().top < 0) box.current.closest('article')?.scrollIntoView({ block: 'start' })
    setOpen(!open)
  }
  return (
    <>
      <div id={id} ref={box} className="read-more" data-open={open || undefined} onFocus={() => setOpen(true)}>{children}</div>
      <button type="button" className="read-more-btn" aria-expanded={open} aria-controls={id} onClick={toggle}>{open ? t.less : t.more}</button>
    </>
  )
}
