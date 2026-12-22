'use client'
// The community invitations a signed-in PERSON received, on the real relay: an own list the site cannot read without her credential, so her
// device reads it (/api/person/read) and she answers here. The same cards as the bridge screen (src/app/[lang]/comunidades/page.tsx).
import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'
import EmptyState from '@/components/EmptyState'
import ActionButton from '@/components/social/ActButton'
import Emblem from '@/components/social/Emblem'
import ErrorState from '@/components/social/ErrorState'
import RoverCard from '@/components/social/RoverCard'
import { faceByUid } from '@/lib/domain/expression'
import { fmt, type Dictionary } from '@/lib/i18n-base'
import { codeOfPersonError } from '@/lib/person/acts'
import { signedRead } from '@/lib/person/client'
import { ownListPath } from '@/lib/person/reads'
import * as S from '@/lib/social/sanitize-social'
import type { ReceivedInvite } from '@/lib/social/types'
import type { ErrorCode } from '@/lib/types'

export default function PersonInvites({ uid, lang, d }: { uid: string; lang: string; d: Dictionary }) {
  const t = d.socComunidades
  const [state, setState] = useState<{ s: 'loading' } | { s: 'ok'; v: ReceivedInvite[] } | { s: 'error'; code: ErrorCode }>({ s: 'loading' })
  const [round, setRound] = useState(0)
  const again = useCallback(() => setRound((n) => n + 1), [])
  useEffect(() => {
    let live = true
    signedRead<unknown>(ownListPath(uid, 'convites'))
      .then((raw) => live && setState({ s: 'ok', v: S.itemsOf(raw, S.receivedInvite, 50) }))
      .catch((e) => live && setState({ s: 'error', code: codeOfPersonError(e) }))
    return () => {
      live = false
    }
  }, [uid, round])
  if (state.s === 'loading') return null
  if (state.s === 'error') return <ErrorState codigo={state.code} d={d} lang={lang} noBack />
  if (state.v.length === 0) return <EmptyState titulo={t.convitesVazio.titulo} texto={t.convitesVazio.textoPessoa} ficha={faceByUid('rvr_comunidades_convite_vazio')} />
  return (
    <ul className="stack">
      {state.v.map((cv) => (
        <li key={cv.comunidade.id} className="card invite-card" style={{ ['--h' as string]: 0 }}>
          <div className="cc-top">
            <Emblem nome={cv.comunidade.nome} id={cv.comunidade.id} tamanho={56} />
            <span className="cc-name">
              <strong>{cv.comunidade.nome}</strong>
              <span className="fine">{d.socComum.acessos[cv.comunidade.acesso].nome}</span>
            </span>
          </div>
          {cv.comunidade.descricao && <p className="cc-desc">{cv.comunidade.descricao}</p>}
          <RoverCard rover={cv.por} lang={lang} tamanho={36} sub={fmt(t.convite.de, { nome: cv.por.nome })} />
          <div className="flex-row">
            <ActionButton ato={{ tipo: 'comunidade-adesao', comunidade: cv.comunidade.id, acao: 'aceitar-convite' }} d={d} className="btn btn-primary btn-small" onDone={again}>
              {t.convite.aceitar}
            </ActionButton>
            <ActionButton ato={{ tipo: 'comunidade-adesao', comunidade: cv.comunidade.id, acao: 'recusar-convite' }} d={d} className="btn btn-secondary btn-small" onDone={again}>
              {t.convite.recusar}
            </ActionButton>
            <Link href={`/${lang}/comunidades/${cv.comunidade.id}`} className="btn btn-calm btn-small">
              {t.convite.abrir}
            </Link>
          </div>
        </li>
      ))}
    </ul>
  )
}
