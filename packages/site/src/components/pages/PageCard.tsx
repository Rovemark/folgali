import Link from 'next/link'
import Photo from '@/components/folgali/Photo'
import Emblem from '@/components/social/Emblem'
import Portrait from '@/components/Portrait'
import { Traveling } from '@/components/show/PageTurn'
import { themeCover } from '@/lib/folgali/scenes'
import { plural, relativeTime, fmt, type Dictionary, type Ready } from '@/lib/i18n'
import type { PageCardData } from '@/lib/social/types'
import Highlight from './Highlight'

type Props = { p: PageCardData; d: Dictionary; lang: Ready; agora: string; termo?: string; relacao?: 'dono' | 'administrador' | 'seguidor'; compact?: boolean }

/** The card of a page: its cover photo (the one that opens the page), the name, what it is about and its owner. `compact` trades the cover for the small mark. */
export default function PageCard({ p, d, lang, agora: now, termo: term = '', relacao: relation, compact = false }: Props) {
  const t = d.socPaginas
  const theme = <span className="theme-chip">#{p.tema}</span>
  return (
    <article className={`label-pg${compact ? ' compact' : ''}`}>
      <Link href={`/${lang}/paginas/${p.id}`} className="label-pg-link" aria-label={p.nome}>
        <span className="reader-only">{p.nome}</span>
      </Link>
      {!compact && (
        <div className="label-pg-cover">
          <Traveling name={`page-${p.id}`}>
            <Photo foto={themeCover(p.tema, p.id)} alt="" />
          </Traveling>
          {theme}
        </div>
      )}
      <header className="label-pg-head">
        {compact && <Emblem nome={p.nome} id={p.id} tema={p.tema} forma="etiqueta" tamanho={44} />}
        <div className="label-pg-name">
          <h3>
            <Highlight texto={p.nome} termo={term} />
          </h3>
          {compact && theme}
        </div>
        {relation && <span className="pill" data-tom={relation === 'seguidor' ? undefined : 'acao'}>{t.cartao.relacao[relation]}</span>}
      </header>
      {!compact && p.descricao && (
        <p className="label-pg-desc">
          <Highlight texto={p.descricao} termo={term} />
        </p>
      )}
      <footer className="label-pg-foot">
        <span className="label-pg-owner">
          <Portrait ficha={p.dono.rosto} nome={p.dono.nome} tamanho={compact ? 24 : 32} decorative />
          <span>{fmt(t.cartao.dono, { nome: p.dono.nome })}</span>
        </span>
        <span className="fine">{plural(t.cartao.seguidores, p.seguidores)}</span>
        {p.pessoas !== undefined && <span className="pill" data-tom="ok">{plural(d.socDescobrir.pessoasPagina, p.pessoas)}</span>}
        <span className="fine">{fmt(t.cartao.atividade, { quando: relativeTime(p.atividadeEm, d, new Date(now)) })}</span>
      </footer>
    </article>
  )
}
