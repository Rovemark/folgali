'use client'

import { useEffect, useRef, useState } from 'react'
import { IcFire, IcPlus, IcStar } from '@/components/folgali/Icons'

const planIcons = { Plus: IcPlus, Pro: IcStar, Max: IcFire }
type Plan = keyof typeof planIcons

export default function RoverPlanBadge({ uid, lang, verification }: { uid: string; lang: string;
  verification?: { label: string; description: string } }) {
  const [badge, setBadge] = useState<Plan | 'verified' | null>(null)
  const chip = useRef<HTMLSpanElement>(null)
  const verified = verification !== undefined
  useEffect(() => {
    let request: AbortController | undefined
    async function update() {
      if (document.visibilityState === 'hidden' || request) return
      const current = new AbortController()
      request = current
      const deadline = setTimeout(() => { current.abort(); setBadge(null) }, 4500)
      try {
        const res = await fetch('/api/rover/' + (verified ? 'verificado' : 'selo') + '/' + uid,
          { credentials: 'omit', cache: 'no-store', signal: current.signal })
        const answer = res.ok ? await res.json() : null
        const selo = answer?.selo
        if (!current.signal.aborted) setBadge(verified ? (answer?.verificado === true ? 'verified' : null)
          : (selo === 'Plus' || selo === 'Pro' || selo === 'Max' ? selo : null))
      } catch {
        if (!current.signal.aborted) setBadge(null)
      } finally {
        clearTimeout(deadline)
        if (request === current) request = undefined
      }
    }
    function hide() {
      if (chip.current) chip.current.hidden = true
      request?.abort()
      request = undefined
      setBadge(null)
    }
    function visible() {
      if (document.visibilityState === 'hidden') hide()
      else void update()
    }
    void update()
    const tick = setInterval(() => { void update() }, 30_000)
    document.addEventListener('visibilitychange', visible)
    window.addEventListener('pagehide', hide)
    window.addEventListener('pageshow', visible)
    return () => {
      request?.abort()
      clearInterval(tick)
      document.removeEventListener('visibilitychange', visible)
      window.removeEventListener('pagehide', hide)
      window.removeEventListener('pageshow', visible)
    }
  }, [uid, verified])
  if (verification && badge === 'verified') return (
    <span ref={chip} className="km-badge" data-badge="verificado" title={verification.description}>
      {/* eslint-disable-next-line @next/next/no-img-element -- same fixed patch as the achievements row */}
      <img src="/marca/folgali/conquistas/verificado.webp" alt="" width={28} height={28} loading="lazy" decoding="async" />
      <span className="km-selo-nome">{verification.label}</span>
      <span className="reader-only">{verification.description}</span>
    </span>
  )
  if (!badge || badge === 'verified' || verification) return null
  const Icon = planIcons[badge]
  return <span ref={chip} className="km-badge" data-plan={badge.toLowerCase()} title={lang === 'pt' ? 'Plano Rover Hangar' : 'Rover Hangar plan'}>
    <span className="km-badge-plan-icon"><Icon width={16} height={16} /></span>
    <span>{badge}</span>
  </span>
}
