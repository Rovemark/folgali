'use client'
// The badges of a profile for a signed-in PERSON on the real relay. The page is read without a credential, so whether she may give a badge
// (a friend for 7 days or more) comes from her own signed read of the profile page (usePersonView). Until then, and for a visitor, the
// server's answer stands. The relay decides again when she taps.
import Medals, { type CanGiveBadge } from '@/components/profile/Medals'
import { usePersonView } from '@/components/person/usePersonView'
import { useState } from 'react'
import { whenCanGiveBadge } from '@/lib/domain/deadlines'
import type { Dictionary, Ready } from '@/lib/i18n-base'
import { BADGES, type BadgeCounts, type BadgeType } from '@/lib/social/types'

type Props = { selos: BadgeCounts; targetUid: string; can: CanGiveBadge; d: Dictionary; lang: Ready; jaDeu: readonly BadgeType[]; podeEm: string | null }

export default function PersonMedals({ selos, targetUid, can, d, lang, jaDeu, podeEm }: Props) {
  const view = usePersonView(targetUid)
  // the moment this island was born: enough to tell a waiting period that has not ended yet
  const [now] = useState(() => Date.now())
  if (view.s !== 'ready') return <Medals selos={selos} targetUid={targetUid} can={can} d={d} lang={lang} jaDeu={jaDeu} podeEm={podeEm} />
  const r = view.relation
  const when = whenCanGiveBadge(r.amigoDesde, r.contaDesde)
  // without the dates (relay 0.3) a friend is offered the button and the relay answers; with them, the date says when
  const mine: CanGiveBadge = !r.amigo ? 'nao-amigo' : when && when.getTime() > now ? 'sem-tempo' : 'sim'
  const given = (r.selosQueDei ?? []).filter((x): x is BadgeType => (BADGES as readonly string[]).includes(x))
  return <Medals selos={selos} targetUid={targetUid} can={mine} d={d} lang={lang} jaDeu={given} podeEm={when?.toISOString() ?? (r.amigo ? null : podeEm)} />
}

