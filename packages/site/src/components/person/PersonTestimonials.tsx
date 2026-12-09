'use client'
// The testimonials tab for a signed-in PERSON on the real relay. The page is read without a credential, so two things come from her device:
// on a friend's profile, the box to write a testimonial (the relay holds the 3 days of friendship and account); on her own profile, the
// testimonials waiting for her yes, read as her (/api/person/read, own list). The accepted list comes from the server, as for anyone.
import { useEffect, useState } from 'react'
import ProposalForm from '@/components/social/ProposalForm'
import TestimonialList from '@/components/profile/TestimonialList'
import { usePersonView } from '@/components/person/usePersonView'
import { fmt, type Dictionary, type Ready } from '@/lib/i18n-base'
import { signedRead } from '@/lib/person/client'
import { ownListPath } from '@/lib/person/reads'
import * as S from '@/lib/social/sanitize-social'
import type { Testimonial } from '@/lib/social/types'
import type { Page } from '@/lib/types'

type Props = { uid: string; handle: string; nome: string; aceitos: Page<Testimonial>; d: Dictionary; lang: Ready; agora: string; rule: string; media?: boolean }

export default function PersonTestimonials({ uid, handle, nome, aceitos: accepted, d, lang, agora: now, rule, media }: Props) {
  const t = d.socPerfil.depoimentos
  const view = usePersonView(uid)
  const [pending, setPending] = useState<Testimonial[]>([])
  const own = view.s === 'own'
  // read again whenever the server renders the accepted list anew (a decision refreshes the page): an accepted or declined
  // testimonial leaves the pending list instead of keeping its Accept button
  useEffect(() => {
    if (!own) return
    let live = true
    signedRead<unknown>(ownListPath(uid, 'depoimentos?estado=pendentes'))
      .then((raw) => live && setPending(S.pageOf(raw, S.testimonial).itens))
      .catch(() => {})
    return () => {
      live = false
    }
  }, [own, uid, accepted])
  const friend = view.s === 'ready' && view.relation.amigo && !view.relation.euBloqueei
  return (
    <>
      {friend ? (
        <details className="pf-write pf-collapsible">
          <summary className="btn btn-secondary">{t.escrever}</summary>
          <h3>{fmt(t.escreverPara, { nome })}</h3>
          <p className="fine">{fmt(t.avisoAceite, { nome })}</p>
          <ProposalForm
            tipo="depoimento"
            d={d}
            lang={lang}
            campos={{ alvo: uid, texto: '' }}
            destino={{ rotulo: fmt(t.destino, { handle }), href: `/${lang}/r/${handle}?aba=depoimentos` }}
            canWrite
            placeholder={fmt(t.placeholder, { nome })}
            hide={['alvo']}
            media={media}
          />
        </details>
      ) : (
        view.s === 'ready' && <p className="pf-note" role="note">{rule}</p>
      )}
      {(accepted.itens.length > 0 || pending.length > 0) && (
        <TestimonialList aceitos={accepted} pendentes={pending} ownerUid={uid} ownerHandle={handle} myUid={own ? uid : view.s === 'ready' ? view.uid : null} d={d} lang={lang} agora={now} />
      )}
    </>
  )
}
