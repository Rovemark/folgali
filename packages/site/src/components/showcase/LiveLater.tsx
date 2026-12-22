'use client'

import { useEffect, useRef, useState } from 'react'
import type { ShowcaseTexts } from '@/i18n/showcase'
import HomeCommunities from './HomeCommunities'
import LiveBoard from './LiveBoard'
import type { LiveWindow } from './live-window'

type State = { s: 'waiting' } | { s: 'ready'; live: LiveWindow } | { s: 'none' }

/**
 * "folgali, live" on the indexable home. The section keeps its place empty and asks for the real posts only when the visitor is about to
 * reach it; if there is nothing to show (or the relay does not answer), it leaves without a trace.
 */
export default function LiveLater({ lang, t, communitiesTitle }: { lang: string; t: ShowcaseTexts['live']; communitiesTitle: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const [state, setState] = useState<State>({ s: 'waiting' })
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const abort = new AbortController()
    const ask = () => {
      fetch(`/api/showcase?lang=${encodeURIComponent(lang)}`, { signal: abort.signal, credentials: 'omit' })
        .then((r) => (r.ok ? r.json() : { live: null }))
        .then((j: { live: LiveWindow | null }) => setState(j.live ? { s: 'ready', live: j.live } : { s: 'none' }))
        .catch(() => {
          if (!abort.signal.aborted) setState({ s: 'none' })
        })
    }
    if (typeof IntersectionObserver !== 'function') {
      ask()
      return () => abort.abort()
    }
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return
      io.disconnect()
      ask()
    }, { rootMargin: '900px 0px' })
    io.observe(el)
    return () => {
      io.disconnect()
      abort.abort()
    }
  }, [lang])
  if (state.s === 'none') return null
  if (state.s === 'waiting') return <div ref={ref} className="sc-later" aria-hidden />
  return (
    <div className="sc-later-ready" data-nosnippet="">
      <LiveBoard t={t} posts={state.live.posts} activity={state.live.activity} real />
      <HomeCommunities title={communitiesTitle} items={state.live.communities} lang={lang} />
    </div>
  )
}
