'use client'
// The moderation lists of a community for a signed-in PERSON on the real relay. The site reads the relay without a credential, so the
// team's own reads (reports, join requests, invitations, bans, appeals) are signed here by her device and carried by /api/person/read;
// the relay checks her role. The same lists and buttons as the bridge screens (src/app/[lang]/comunidades/[id]/moderacao/page.tsx).
import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'
import EmptyState from '@/components/EmptyState'
import Portrait from '@/components/Portrait'
import ActionWithReason from '@/components/communities/ActionWithReason'
import ActionButton from '@/components/social/ActButton'
import ErrorState from '@/components/social/ErrorState'
import RoverCard from '@/components/social/RoverCard'
import { IcMod } from '@/components/social/SocialIcons'
import { faceByUid } from '@/lib/domain/expression'
import { fmt, plural, relativeTime, type Dictionary } from '@/lib/i18n-base'
import { codeOfPersonError } from '@/lib/person/acts'
import { signedRead } from '@/lib/person/client'
import { communityRequestsPath, communityTeamPath } from '@/lib/person/reads'
import * as S from '@/lib/social/sanitize-social'
import type { BannedItem, JoinRequest, ModerationQueue, SentInvite, SocialReportReason } from '@/lib/social/types'
import type { ErrorCode } from '@/lib/types'

export type PersonModerationTab = 'fila' | 'pedidos' | 'convites' | 'banidos' | 'apelacoes'
type Loaded<T> = { s: 'loading' } | { s: 'ok'; v: T } | { s: 'error'; code: ErrorCode }

/** One signed read, sanitized; a failure becomes the site's error code. */
function useSigned<T>(path: string, clean: (x: unknown) => T): [Loaded<T>, () => void] {
  const [state, setState] = useState<Loaded<T>>({ s: 'loading' })
  const [round, setRound] = useState(0)
  useEffect(() => {
    let live = true
    signedRead<unknown>(path)
      .then((raw) => live && setState({ s: 'ok', v: clean(raw) }))
      .catch((e) => live && setState({ s: 'error', code: codeOfPersonError(e) }))
    return () => {
      live = false
    }
    // `clean` is a module function: the path and the round decide a new read
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, round])
  return [state, useCallback(() => setRound((n) => n + 1), [])]
}

type Props = { id: string; lang: string; aba: PersonModerationTab; owner: boolean; canDismiss: boolean; d: Dictionary }

export default function PersonModeration({ id, lang, aba, owner, canDismiss, d }: Props) {
  if (aba === 'pedidos') return <Requests id={id} lang={lang} d={d} />
  if (aba === 'convites') return <Invites id={id} lang={lang} d={d} />
  if (aba === 'banidos') return <Banned id={id} lang={lang} d={d} />
  return <Queue id={id} lang={lang} d={d} canDismiss={canDismiss} appeals={aba === 'apelacoes' && owner} />
}

const pageOfRequests = (x: unknown) => S.pageOf(x, S.joinRequest)
const pageOfInvites = (x: unknown) => S.pageOf(x, S.sentInvite)
const pageOfBanned = (x: unknown) => S.pageOf(x, S.bannedItem)

function Requests({ id, lang, d }: { id: string; lang: string; d: Dictionary }) {
  const t = d.socModeracao
  const [r, again] = useSigned(communityRequestsPath(id), pageOfRequests)
  const [extra, setExtra] = useState<Awaited<ReturnType<typeof pageOfRequests>> | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const [moreError, setMoreError] = useState<ErrorCode | null>(null)
  const today = new Date()
  const next = extra ? extra.proximo : r.s === 'ok' ? r.v.proximo : undefined
  const more = async () => {
    if (!next || loadingMore) return
    setLoadingMore(true)
    setMoreError(null)
    try {
      const page = pageOfRequests(await signedRead(communityRequestsPath(id, Number(next))))
      setExtra((previous) => ({ itens: [...(previous?.itens ?? []), ...page.itens], proximo: page.proximo }))
    } catch (reason) {
      setMoreError(codeOfPersonError(reason))
    } finally {
      setLoadingMore(false)
    }
  }
  const refresh = () => {
    setExtra(null)
    setMoreError(null)
    again()
  }
  const requests = r.s === 'ok' ? [...new Map([...r.v.itens, ...(extra?.itens ?? [])].map((item) => [item.rover.uid, item])).values()] : []

  return (
    <section className="stack" aria-labelledby="ped-t">
      <h3 id="ped-t">{t.pedidos.titulo}</h3>
      {r.s === 'loading' ? null : r.s === 'error' ? (
        <ErrorState codigo={r.code} d={d} lang={lang} noBack />
      ) : requests.length === 0 ? (
        <EmptyState titulo={t.pedidos.vazio.titulo} texto={t.pedidos.vazio.texto} ficha={faceByUid('rvr_pedidos_vazio_00000')} />
      ) : (
        <ul className="stack">
          {requests.map((p: JoinRequest) => (
            <li key={p.rover.uid} className="card">
              <RoverCard rover={p.rover} lang={lang} sub={fmt(t.pedidos.em, { quando: relativeTime(p.em, d, today) })} />
              <div className="flex-row">
                <ActionButton ato={{ tipo: 'comunidade-gestao', comunidade: id, alvo: p.rover.uid, acao: 'aprovar-pedido', motivo: null }} d={d} className="btn btn-primary btn-small" onDone={refresh} disabled={loadingMore}>
                  {t.pedidos.aprovar}
                </ActionButton>
                <ActionButton ato={{ tipo: 'comunidade-gestao', comunidade: id, alvo: p.rover.uid, acao: 'recusar-pedido', motivo: null }} d={d} className="btn btn-secondary btn-small" onDone={refresh} disabled={loadingMore}>
                  {t.pedidos.recusar}
                </ActionButton>
              </div>
            </li>
          ))}
        </ul>
      )}
      {next && <button type="button" className="btn btn-secondary btn-small" onClick={() => void more()} disabled={loadingMore}>{loadingMore ? d.comum.carregando : d.socAvisos.verMais}</button>}
      {moreError && <ErrorState codigo={moreError} d={d} lang={lang} noBack />}
    </section>
  )
}

function Invites({ id, lang, d }: { id: string; lang: string; d: Dictionary }) {
  const t = d.socModeracao
  const [r, again] = useSigned(communityTeamPath(id, 'convites'), pageOfInvites)
  const today = new Date()
  return (
    <section className="stack" aria-labelledby="conv-t">
      <h3 id="conv-t">{t.convites.titulo}</h3>
      {r.s === 'loading' ? null : r.s === 'error' ? (
        <ErrorState codigo={r.code} d={d} lang={lang} noBack />
      ) : r.v.itens.length === 0 ? (
        <EmptyState titulo={t.convites.vazio.titulo} texto={t.convites.vazio.texto} ficha={faceByUid('rvr_convites_vazio_0000')} />
      ) : (
        <ul className="stack">
          {r.v.itens.map((p: SentInvite) => (
            <li key={p.rover.uid} className="card">
              <RoverCard rover={p.rover} lang={lang} sub={`${fmt(t.convites.por, { nome: p.por.nome })} · ${relativeTime(p.em, d, today)}`} />
              <div className="flex-row">
                <ActionButton ato={{ tipo: 'comunidade-gestao', comunidade: id, alvo: p.rover.uid, acao: 'cancelar-convite', motivo: null }} d={d} className="btn btn-secondary btn-small" onDone={again}>
                  {t.convites.cancelar}
                </ActionButton>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function Banned({ id, lang, d }: { id: string; lang: string; d: Dictionary }) {
  const t = d.socModeracao.banidos
  const [r, again] = useSigned(communityTeamPath(id, 'banidos'), pageOfBanned)
  const today = new Date()
  return (
    <section className="stack" aria-labelledby="ban-t">
      <h3 id="ban-t">{t.titulo}</h3>
      {r.s === 'loading' ? null : r.s === 'error' ? (
        <ErrorState codigo={r.code} d={d} lang={lang} noBack />
      ) : r.v.itens.length === 0 ? (
        <EmptyState titulo={t.vazio.titulo} texto={t.vazio.texto} ficha={faceByUid('rvr_banidos_vazio_0000')} estado="feliz" />
      ) : (
        <ul className="stack">
          {r.v.itens.map((b: BannedItem) => (
            <li key={b.rover.uid} className="card">
              <RoverCard rover={b.rover} lang={lang} sub={`${fmt(t.por, { papel: d.socComum.papeis[b.por].toLowerCase() })} · ${relativeTime(b.em, d, today)}`} />
              <div className="flex-row">
                <span className="label-tag">{d.socComum.motivosModeracao[b.motivo]}</span>
                <span className="pill" data-tom={b.apelacao === 'aberta' ? 'aviso' : b.apelacao === 'revertida' ? 'ok' : undefined}>
                  {t.apelacao[b.apelacao ?? 'nenhuma']}
                </span>
              </div>
              <div className="flex-row">
                <ActionButton ato={{ tipo: 'comunidade-gestao', comunidade: id, alvo: b.rover.uid, acao: 'desbanir', motivo: null }} d={d} className="btn btn-secondary btn-small" onDone={again}>
                  {t.desbanir}
                </ActionButton>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function Queue({ id, lang, d, canDismiss, appeals }: { id: string; lang: string; d: Dictionary; canDismiss: boolean; appeals: boolean }) {
  const t = d.socModeracao
  const [r, again] = useSigned<ModerationQueue>(communityTeamPath(id, 'moderacao/fila'), S.moderationQueue)
  const today = new Date()
  if (r.s === 'loading') return null
  if (r.s === 'error') return <ErrorState codigo={r.code} d={d} lang={lang} noBack />
  if (appeals) {
    return (
      <section className="stack" aria-labelledby="ap-t">
        <div>
          <h3 id="ap-t">{t.apelacoes.titulo}</h3>
          <p className="soft">{t.apelacoes.intro}</p>
        </div>
        {r.v.apelacoes.length === 0 ? (
          <EmptyState titulo={t.apelacoes.vazio.titulo} texto={t.apelacoes.vazio.texto} ficha={faceByUid('rvr_apelacoes_vazio_00')} />
        ) : (
          <ul className="stack">
            {r.v.apelacoes.map((a) => (
              <li key={a.id} className="card appeal-item">
                <div className="flex-row">
                  <span className="pill" data-tom="aviso">{t.apelacoes.tipo[a.tipo]}</span>
                  <span className="fine">{relativeTime(a.em, d, today)}</span>
                </div>
                <RoverCard rover={a.autor} lang={lang} tamanho={40} />
                <div>
                  <p className="overline">{t.apelacoes.texto}</p>
                  <p className="appeal-text" dir="auto">{a.texto}</p>
                </div>
                <div>
                  <p className="overline">{t.apelacoes.conteudo}</p>
                  {a.conteudo ? <blockquote className="target-report"><q dir="auto">{a.conteudo}</q></blockquote> : <p className="fine">{t.apelacoes.conteudoVazio}</p>}
                </div>
                <div className="flex-row">
                  <ActionButton ato={{ tipo: 'apelacao-decisao', apelacao: a.id, resultado: 'revertida' }} d={d} className="btn btn-primary btn-small" onDone={again} confirmar={{ titulo: t.apelacoes.reverterTitulo, texto: t.apelacoes.reverterTexto, ok: t.apelacoes.reverter }}>
                    {t.apelacoes.reverter}
                  </ActionButton>
                  <ActionButton ato={{ tipo: 'apelacao-decisao', apelacao: a.id, resultado: 'mantida' }} d={d} className="btn btn-secondary btn-small" onDone={again} confirmar={{ titulo: t.apelacoes.manterTitulo, texto: t.apelacoes.manterTexto, ok: t.apelacoes.manter }}>
                    {t.apelacoes.manter}
                  </ActionButton>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    )
  }
  return (
    <section className="stack" aria-labelledby="fila-t">
      <h3 id="fila-t" className="reader-only">{t.abas.fila}</h3>
      <p className="proposal-note">
        <IcMod width={18} height={18} /> <span>{t.fila.intro}</span>
      </p>
      {r.v.denuncias.length === 0 ? (
        <EmptyState titulo={t.fila.vazio.titulo} texto={t.fila.vazio.texto} ficha={faceByUid('rvr_fila_vazia_0000000')} estado="feliz" />
      ) : (
        <ul className="stack">
          {r.v.denuncias.map((x) => (
            <li key={x.alvo} className="card queue-item">
              <div className="flex-row">
                <span className="pill" data-tom="aviso">{x.alvoTipo === 'topico' ? t.fila.alvoTopico : t.fila.alvoResposta}</span>
                <span className="pill">{plural(t.fila.total, x.total)}</span>
                <span className="pill" title={t.fila.pesoAjuda}>{fmt(t.fila.peso, { n: x.peso })}</span>
              </div>
              <ul className="flex-row fila-motivos" aria-label={d.socComum.campos.tipo}>
                {Object.entries(x.motivos).map(([m, n]) => (
                  <li key={m} className="label-tag">{d.socComum.motivosDenuncia[m as SocialReportReason]} · {n}</li>
                ))}
              </ul>
              {x.previa && (
                <blockquote className="target-report queue-preview">
                  <span className="flex-row">
                    <Portrait ficha={x.previa.autor.rosto} nome={x.previa.autor.nome} tamanho={32} decorative />
                    <strong>{x.previa.autor.nome}</strong>
                    {x.previa.topico && <span className="fine">{fmt(t.fila.emTopico, { titulo: x.previa.topico })}</span>}
                  </span>
                  <q dir="auto">{x.previa.trecho}</q>
                </blockquote>
              )}
              <p className="fine">
                {fmt(t.fila.primeira, { quando: relativeTime(x.primeiraEm, d, today) })} · {fmt(t.fila.ultima, { quando: relativeTime(x.ultimaEm, d, today) })}
              </p>
              <div className="flex-row">
                {x.alvoTipo === 'topico' && (
                  <Link href={`/${lang}/t/${x.alvo}`} className="btn btn-secondary btn-small">{t.fila.ver}</Link>
                )}
                <ActionWithReason ato={{ tipo: 'remocao-por-responsavel', alvo: x.alvo }} d={d} rotulo={t.fila.remover} titulo={d.socForum.gestao.removerTitulo} texto={d.socForum.gestao.removerTexto} confirmar={d.socForum.gestao.confirmar} />
                {canDismiss && (
                  <ActionButton ato={{ tipo: 'denuncia-dispensar', comunidade: id, alvo: x.alvo }} d={d} className="btn btn-calm btn-small" onDone={again} confirmar={{ titulo: t.fila.dispensarTitulo, texto: t.fila.dispensarTexto, ok: t.fila.dispensarOk }}>
                    {t.fila.dispensar}
                  </ActionButton>
                )}
              </div>
              <p className="fine">{canDismiss ? t.fila.dispensarNota : t.fila.semAcao}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
