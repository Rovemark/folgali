'use client'

import { useEffect, useOptimistic, useState, useTransition } from 'react'
import { reactAction } from '@/app/actions'
import { actsAsPerson } from '@/lib/person/acts'
import { PersonError } from '@/lib/person/client'
import { needsLogin, requireProfile } from '@/lib/person/button-actions'
import { askMine, writeAsPerson } from './life/PostReactions'
import { useLifeTexts } from './life/useLifeTexts'
import { notify } from './life/notice'
import type { ReactionType } from '@/lib/types'
import { IcHeart, IcLamp } from './Icons'
import RollingNumber from './life/RollingNumber'

const withoutZero = (n: number) => (n ? String(n) : '')

type State = { reacoes: Record<ReactionType, number>; minha: ReactionType | null; reactionId?: string }

/** Applies a tap: tapping the same strip, tapping another one swaps. Pure, so the test can check it. */
export function applyTouch(e: State, type: ReactionType): State {
  const reactions = { ...e.reacoes }
  if (e.minha) reactions[e.minha] = Math.max(0, reactions[e.minha] - 1)
  if (e.minha === type) return { reacoes: reactions, minha: null }
  reactions[type] += 1
  return { reacoes: reactions, minha: type }
}

export default function Reactions({ id, reacoes: reactions, minha: mine, rotulos: labels, page, reply }: {
  id: string
  reacoes: Record<ReactionType, number>
  minha: ReactionType | null
  rotulos: { curtir: string; util: string; memberOnly?: string }
  page?: string
  reply?: boolean
}) {
  const tv = useLifeTexts()
  const [saved, setSaved] = useState<State | null>(null)
  const current = saved ?? { reacoes: reactions, minha: mine }
  const [state, optimistic] = useOptimistic(current)
  const [pending, start] = useTransition()
  useEffect(() => {
    if (!actsAsPerson() || saved || mine || pending) return
    let live = true
    askMine({ id, page, kind: page ? 'update' : reply ? 'forum' : 'topic' }).then(r => {
      const kind = typeof r === 'string' ? r : r?.kind
      if (live && (kind === 'curtir' || kind === 'util')) {
        setSaved({ reacoes: reactions, minha: kind, reactionId: r && typeof r === 'object' ? r.id : undefined })
      }
    })
    return () => { live = false }
  }, [id, page, reply, saved, mine, reactions, pending])

  const touch = (type: ReactionType) => start(async () => {
    const next = applyTouch(current, type)
    optimistic(next)
    try {
      if (!actsAsPerson()) {
        if (!(await reactAction(id, type)).ok) notify(tv.reacaoNaoGravou)
        return
      }
      await requireProfile()
      const already = await writeAsPerson(id, next.minha, current.minha, true, current.reactionId)
      setSaved(already ? { ...current, minha: type } : next)
    } catch (e) {
      if (e instanceof PersonError && e.code === 'nao_e_membro' && labels.memberOnly) return notify(labels.memberOnly)
      notify(needsLogin(e) ? tv.entrarParaReagir : tv.reacaoNaoGravou)
    }
  })
  return (
    <>
      <button type="button" className="action-btn" disabled={pending} data-tipo="curtir" aria-pressed={state.minha === 'curtir'} onClick={() => touch('curtir')} aria-label={`${labels.curtir}: ${state.reacoes.curtir}`}>
        <IcHeart />
        <RollingNumber valor={state.reacoes.curtir} format={withoutZero} />
      </button>
      <button type="button" className="action-btn" disabled={pending} data-tipo="util" aria-pressed={state.minha === 'util'} onClick={() => touch('util')} aria-label={`${labels.util}: ${state.reacoes.util}`}>
        <IcLamp />
        <RollingNumber valor={state.reacoes.util} format={withoutZero} />
      </button>
    </>
  )
}
