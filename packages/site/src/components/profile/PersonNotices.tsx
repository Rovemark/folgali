'use client'

import { useEffect, useState } from 'react'
import EmptyState from '@/components/EmptyState'
import ErrorState from '@/components/social/ErrorState'
import NoticeList from './NoticeList'
import { FELT } from '@/lib/folgali/scenes'
import type { Dictionary, Ready } from '@/lib/i18n-base'
import { codeOfPersonError } from '@/lib/person/acts'
import { signedRead } from '@/lib/person/client'
import { noticesPath } from '@/lib/person/reads'
import { notification, pageOf } from '@/lib/social/sanitize-social'
import type { ErrorCode, RoverSummary } from '@/lib/types'

const readNotices = (value: unknown) => pageOf(value, notification)

export default function PersonNotices({ me, d, lang, onlyUnread, seen }: { me: RoverSummary; d: Dictionary; lang: Ready; onlyUnread: boolean; seen: number }) {
  const [loaded, setLoaded] = useState<ReturnType<typeof readNotices> | null>(null)
  const [error, setError] = useState<ErrorCode | null>(null)
  useEffect(() => {
    let active = true
    signedRead(noticesPath(me.uid)).then((raw) => {
      if (active) setLoaded(readNotices(raw))
    }).catch((reason) => {
      if (active) setError(codeOfPersonError(reason))
    })
    return () => { active = false }
  }, [me.uid])

  if (error) return <ErrorState codigo={error} d={d} lang={lang} noBack />
  if (!loaded) return <p className="soft" role="status">{d.comum.carregando}</p>
  if (loaded.itens.length === 0) {
    return <EmptyState titulo={d.socAvisos.vazioTitulo} texto={d.socAvisos.vazioTexto} ficha={me.rosto} estado="dormir" felt={FELT.emptyNotices} />
  }
  return <NoticeList initial={loaded} myUid={me.uid} myHandle={me.handle} visto={seen} d={d} lang={lang} agora={new Date().toISOString()} onlyUnread={onlyUnread} person />
}
