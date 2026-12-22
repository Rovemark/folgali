'use client'

import Link from 'next/link'
import { useCallback, useEffect, useRef, useState, type CSSProperties, type FocusEvent, type PointerEvent, type ReactNode } from 'react'
import PhotoImage from '@/components/folgali/Photo'
import Portrait from '@/components/Portrait'
import type { ClotheslineTexts } from '@/i18n/clothesline'
import type { Photo } from '@/lib/folgali/demo'
import { useInView, useReducedMotion } from './motion'
import type { Wall, WallPost, WallTalk } from './wall'

type Card = { kind: 'photo'; key: string; photo: Photo } | { kind: 'post'; key: string; post: WallPost } | { kind: 'talk'; key: string; talk: WallTalk }

type Props = {
  t: ClotheslineTexts
  /** name of the whole piece for a screen reader */
  label: string
  photos: Photo[]
  /** known on the server (demo, closed site); on the indexable home it is null and the browser asks for it */
  wall: Wall | null
  /** language to ask `/api/showcase` for; null when `wall` is final */
  ask: string | null
}

/** Pixels a second on its own, how much of the page scroll it takes, and how deep the wire hangs in the middle. */
const PACE = 26
const SCROLL_SHARE = 0.55
const SAG = 0.02
/** A drag shorter than this is a tap: the card opens. */
const DRAG = 6

/** Photos and posts take turns on a line, so neither bunches up. */
export function hang(photos: Photo[], cards: Card[], every = 2): Card[] {
  const out: Card[] = []
  let p = 0
  cards.forEach((c, i) => {
    out.push(c)
    if (photos.length && (i + 1) % every === 0 && p < photos.length) out.push({ kind: 'photo', key: `f${p}`, photo: photos[p++] })
  })
  for (; p < photos.length && out.length < Math.max(cards.length, photos.length); p++) out.push({ kind: 'photo', key: `f${p}`, photo: photos[p] })
  return out
}

/**
 * The top of the home page: two clotheslines on pulleys, from one side of the window to the other, with the newest posts, the
 * conversations under them and time-off photos pegged to the wire. They run slowly on their own, faster with the page scroll (each in
 * its own direction), and the visitor may pull them. They stop under the pointer, on focus, off screen and with the button; with
 * "reduce motion" they are two still lines to scroll by hand. The photos come in the HTML; the posts may come later.
 */
export default function Clotheslines({ t, label, photos, wall: known, ask }: Props) {
  const reduce = useReducedMotion()
  const root = useRef<HTMLDivElement>(null)
  const near = useInView(root, { threshold: 0 })
  const [asked, setAsked] = useState<Wall | null>(null)
  const [stopped, setStopped] = useState(false)
  const wall = known ?? asked

  useEffect(() => {
    if (!ask || known) return
    const abort = new AbortController()
    fetch(`/api/showcase?lang=${encodeURIComponent(ask)}`, { signal: abort.signal, credentials: 'omit' })
      .then((r) => (r.ok ? r.json() : { live: null }))
      .then((j: { live: { wall?: Wall } | null }) => { if (j.live?.wall) setAsked(j.live.wall) })
      .catch(() => { /* without the relay the lines keep their photos */ })
    return () => abort.abort()
  }, [ask, known])

  const half = Math.ceil(photos.length / 2)
  const posts: Card[] = (wall?.posts ?? []).map((post) => ({ kind: 'post', key: post.id, post }))
  const talks: Card[] = (wall?.talks ?? []).map((talk) => ({ kind: 'talk', key: talk.id, talk }))
  // with few conversations, the last posts go down to the second line
  const spare = talks.length < 4 ? posts.splice(6) : []
  return (
    <div ref={root} className="wl" role="region" aria-label={label} data-nosnippet="" data-ready={wall ? '' : undefined}>
      <Line t={t} cards={hang(photos.slice(0, half), posts)} dir={1} run={near && !reduce && !stopped} still={reduce} />
      <Line t={t} cards={hang(photos.slice(half), [...talks, ...spare], 1)} dir={-1} run={near && !reduce && !stopped} still={reduce} />
      {!reduce && (
        <button type="button" className="wl-stop" onClick={() => setStopped((s) => !s)} aria-label={stopped ? t.go : t.stop} title={stopped ? t.go : t.stop}>
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden focusable="false">
            <path d={stopped ? 'M8 5.5v13l11-6.5z' : 'M7 5h3.6v14H7zM13.4 5H17v14h-3.6z'} fill="currentColor" />
          </svg>
        </button>
      )}
    </div>
  )
}

function Line({ t, cards, dir, run, still }: { t: ClotheslineTexts; cards: Card[]; dir: 1 | -1; run: boolean; still: boolean }) {
  const line = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const x = useRef(0)
  const held = useRef(false)
  const drag = useRef<{ id: number; from: number; at: number; moved: boolean } | null>(null)
  const push = useRef(0)
  const [copies, setCopies] = useState(2)
  const signature = cards.map((c) => c.key).join('|')

  /** Puts every card on the curve of the wire for the current position. `tilt` is the swing the movement gives them. */
  const lay = useCallback((tilt = 0, now = 0) => {
    const el = line.current
    const tr = track.current
    if (!el || !tr) return
    const w = el.clientWidth
    const sag = Math.max(14, w * SAG)
    tr.style.transform = `translate3d(${-x.current}px,0,0)`
    let i = 0
    for (const list of tr.children) {
      for (const li of list.children as HTMLCollectionOf<HTMLElement>) {
        i++
        const cx = li.offsetLeft + li.offsetWidth / 2 - x.current
        if (cx < -500 || cx > w + 500) continue
        const u = Math.min(1, Math.max(0, cx / w))
        const slope = Math.atan((sag * 4 * (1 - 2 * u)) / w) * (180 / Math.PI)
        const sway = still ? 0 : Math.sin(now / 1100 + i * 1.7) * 0.9
        li.style.transform = `translate3d(0,${(sag * 4 * u * (1 - u)).toFixed(1)}px,0) rotate(${(slope + sway + tilt * (0.7 + (i % 3) * 0.25)).toFixed(2)}deg)`
        if (cx + li.offsetWidth * 0.3 > 0 && cx - li.offsetWidth * 0.3 < w) li.dataset.seen = ''
      }
    }
    el.style.setProperty('--turn', `${(x.current * 1.6).toFixed(1)}deg`)
  }, [still])

  // enough copies to fill the widest window, and a new measure when the cards change
  useEffect(() => {
    const el = line.current
    const tr = track.current
    if (!el || !tr) return
    const measure = () => {
      const one = (tr.firstElementChild as HTMLElement | null)?.offsetWidth ?? 0
      if (one > 0) setCopies(Math.min(8, Math.ceil(el.clientWidth / one) + 1))
      lay()
    }
    measure()
    if (typeof ResizeObserver !== 'function') return
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [signature, lay])

  useEffect(() => {
    if (!run) return
    let frame = 0
    let last = performance.now()
    let scrolled = window.scrollY
    let speed = PACE
    let tilt = 0
    const step = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const dy = window.scrollY - scrolled
      scrolled = window.scrollY
      const one = (track.current?.firstElementChild as HTMLElement | null)?.offsetWidth ?? 0
      speed += ((held.current ? 0 : PACE) - speed) * Math.min(1, dt * 5)
      const moved = dir * (speed * dt + dy * SCROLL_SHARE) + push.current
      push.current = drag.current ? 0 : push.current * Math.pow(0.02, dt)
      if (one > 0) x.current = (((x.current + moved) % one) + one) % one
      const wish = Math.max(-7, Math.min(7, dt > 0 ? (moved / dt) * 0.006 : 0))
      tilt += (wish - tilt) * Math.min(1, dt * 6)
      lay(tilt, now)
      frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [run, dir, lay])

  const down = (e: PointerEvent) => {
    if (still || e.button !== 0) return
    drag.current = { id: e.pointerId, from: e.clientX, at: e.clientX, moved: false }
  }
  const move = (e: PointerEvent) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    if (!d.moved && Math.abs(e.clientX - d.from) < DRAG) return
    if (!d.moved) {
      d.moved = true
      line.current?.setPointerCapture(e.pointerId)
    }
    const by = d.at - e.clientX
    d.at = e.clientX
    push.current = by
    if (!run) {
      const one = (track.current?.firstElementChild as HTMLElement | null)?.offsetWidth ?? 0
      if (one > 0) x.current = (((x.current + by) % one) + one) % one
      push.current = 0
      lay()
    }
  }
  const up = () => { window.setTimeout(() => { drag.current = null }, 0) }
  /** The keyboard brings the card to the middle of the window, instead of leaving the focus out of sight. */
  const focus = (e: FocusEvent) => {
    held.current = true
    const li = (e.target as HTMLElement).closest('li')
    const el = line.current
    if (!li || !el || still || drag.current || !(e.target as HTMLElement).matches(':focus-visible')) return
    el.scrollLeft = 0
    x.current = Math.max(0, li.offsetLeft + li.offsetWidth / 2 - el.clientWidth / 2)
    lay()
  }

  return (
    <div
      ref={line}
      className="wl-line"
      dir="ltr"
      data-still={still || undefined}
      onPointerEnter={(e) => { if (e.pointerType === 'mouse') held.current = true }}
      onPointerLeave={() => { held.current = false }}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onClickCapture={(e) => { if (drag.current?.moved) { e.preventDefault(); e.stopPropagation() } }}
      onDragStart={(e) => e.preventDefault()}
      onFocus={focus}
      onBlur={() => { held.current = false }}
    >
      <svg className="wl-wire" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden focusable="false"><path d="M0 0Q50 200 100 0" vectorEffect="non-scaling-stroke" /></svg>
      <span className="wl-pulley" data-side="a" aria-hidden />
      <span className="wl-pulley" data-side="b" aria-hidden />
      <div ref={track} className="wl-track">
        {Array.from({ length: still ? 1 : copies }, (_, n) => (
          <ul key={n} className="wl-list" aria-hidden={n > 0 || undefined}>
            {cards.map((c, i) => <li key={c.key} data-kind={c.kind} style={{ '--i': i } as CSSProperties}><span className="wl-peg" aria-hidden />{draw(c, t, n > 0)}</li>)}
          </ul>
        ))}
      </div>
    </div>
  )
}

function draw(c: Card, t: ClotheslineTexts, copy: boolean): ReactNode {
  if (c.kind === 'photo') return <div className="wl-photo"><PhotoImage foto={c.photo} alt="" sizes="220px" /></div>
  if (c.kind === 'post') return <Open href={c.post.href} copy={copy} className="wl-post"><Says v={c.post} time={c.post.time} /><Counts p={c.post} /></Open>
  const { talk } = c
  return (
    <Open href={talk.href} copy={copy} className="wl-talk">
      <span className="wl-talk-head"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden focusable="false"><path d="M3 4h13v9H9l-3.6 3V13H3zM9 16.5h6.2l3.4 2.8v-2.8H21V8.5h-2" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" /></svg>{t.talking}</span>
      <Says v={talk} time={talk.time} />
      {talk.answers.map((a, i) => (
        <span key={i} className="wl-answer" style={{ '--n': i } as CSSProperties}>
          <Portrait ficha={a.ficha} nome={a.name} tamanho={34} decorative />
          <span className="wl-bubble" dir="auto"><strong>{a.name}</strong> {a.text}</span>
        </span>
      ))}
    </Open>
  )
}

function Open({ href, copy, className, children }: { href: string | null; copy: boolean; className: string; children: ReactNode }) {
  if (!href) return <div className={className}>{children}</div>
  return <Link href={href} prefetch={false} className={className} draggable={false} tabIndex={copy ? -1 : undefined}>{children}</Link>
}

function Says({ v, time }: { v: WallPost; time: string }) {
  return (
    <>
      <span className="wl-who">
        <Portrait ficha={v.ficha} nome={v.name} tamanho={42} decorative />
        <span><strong dir="auto">{v.name}</strong><small dir="auto">@{v.author} · {time}</small></span>
      </span>
      <span className="wl-text" dir="auto">{v.text}</span>
    </>
  )
}

/** The numbers are for the eyes: beside an icon, without a word to agree with them, and only when there is something to count. */
function Counts({ p }: { p: WallPost }) {
  if (p.reactions + p.replies === 0) return null
  return (
    <span className="wl-counts" aria-hidden>
      {p.reactions > 0 && <span><span className="sc-post-hearts" />{p.reactions}</span>}
      {p.replies > 0 && <span><svg viewBox="0 0 24 24" width="15" height="15" focusable="false"><path d="M4 5h16v11H10l-4.5 3.6V16H4z" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" /></svg>{p.replies}</span>}
    </span>
  )
}
