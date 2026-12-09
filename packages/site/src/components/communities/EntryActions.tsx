'use client'

import { useEffect, useState } from 'react'
import ActionButton from '@/components/social/ActButton'
import { signedRead } from '@/lib/person/client'
import { communityTeamPath } from '@/lib/person/reads'
import { useActsAsPerson } from '@/lib/person/use-acts-as-person'
import * as S from '@/lib/social/sanitize-social'
import type { Dictionary } from '@/lib/i18n-base'
import type { Access, YouInCommunity } from '@/lib/social/types'

/**
 * The participation buttons of a community, by access and by the reader's situation: join (open),
 * request to join (moderated), cancel the request, accept or decline an invitation, leave. The matrix of
 * permissions (`canInCommunity`) decides what appears; the relay repeats the check.
 */
export default function JoinActions({ id, acesso: access, voce: given, d }: { id: string; acesso: Access; voce: YouInCommunity; d: Dictionary }) {
  const t = d.socComunidades.entrada
  // On the real relay the page only knows what is public (role); the person's device reads the community as her and brings the rest
  // (a pending request, an invitation, a ban). Until it arrives, the public answer stands.
  const asPerson = useActsAsPerson()
  const [status, setStatus] = useState<{ id: string; you: YouInCommunity; confirmed?: boolean } | null>(null)
  const [revision, setRevision] = useState(0)
  useEffect(() => {
    if (!asPerson) return
    let live = true
    signedRead<unknown>(communityTeamPath(id, null))
      .then((raw) => {
        const c = S.community(raw)
        if (live && c.voce) setStatus({ id, you: c.voce })
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [asPerson, id, revision])
  const current = status?.id === id ? status : null
  const you = current?.you ?? given
  const update = (next: Partial<YouInCommunity>, confirmed = false) => {
    setStatus({ id, you: { ...you, ...next }, confirmed })
    setRevision((n) => n + 1)
  }
  if (you.banido) return null
  if (you.papel) {
    if (you.papel === 'dono') return null
    return (
      <ActionButton
        ato={{ tipo: 'comunidade-adesao', comunidade: id, acao: 'sair' }}
        d={d}
        className="btn btn-secondary btn-small"
        confirmar={{ titulo: t.sairTitulo, texto: t.sairTexto, ok: t.sairOk }}
        onDone={() => update({ papel: null })}
      >
        {t.sair}
      </ActionButton>
    )
  }
  if (you.convidado) {
    return (
      <>
        <ActionButton ato={{ tipo: 'comunidade-adesao', comunidade: id, acao: 'aceitar-convite' }} d={d} className="btn btn-primary btn-small" onDone={() => update({ papel: 'membro', convidado: false, pedidoPendente: false })}>
          {t.aceitar}
        </ActionButton>
        <ActionButton ato={{ tipo: 'comunidade-adesao', comunidade: id, acao: 'recusar-convite' }} d={d} className="btn btn-secondary btn-small" onDone={() => update({ convidado: false })}>
          {t.recusar}
        </ActionButton>
      </>
    )
  }
  if (you.pedidoPendente) {
    return (
      <>
        <span className="pill" data-tom="aviso" role="status">
          {current?.confirmed ? t.entradaPendente : t.pedidoPendente}
        </span>
        <ActionButton ato={{ tipo: 'comunidade-adesao', comunidade: id, acao: 'cancelar-pedido' }} d={d} className="btn btn-secondary btn-small" onDone={() => update({ pedidoPendente: false })}>
          {t.cancelar}
        </ActionButton>
      </>
    )
  }
  if (access === 'fechada') return null
  return (
    <>
      <ActionButton
        ato={{ tipo: 'comunidade-adesao', comunidade: id, acao: 'entrar' }}
        d={d}
        className="btn btn-primary"
        onDone={(r) => {
          if (r === 'pendente') update({ pedidoPendente: true }, true)
          if (r === 'membro') update({ papel: 'membro' })
        }}
      >
        {access === 'moderada' ? t.pedir : t.entrar}
      </ActionButton>
    </>
  )
}
