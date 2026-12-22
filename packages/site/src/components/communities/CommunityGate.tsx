import Link from 'next/link'
import Portrait from '@/components/Portrait'
import { communityGateTexts } from '@/i18n/community-gate'
import { canInCommunity } from '@/lib/domain/permissions'
import { rovemarkTargets } from '@/lib/folgali/rovemark'
import { whoOf } from '@/lib/communities/data'
import { fmt, type Dictionary, type Ready } from '@/lib/i18n'
import type { Community, TopicCardData } from '@/lib/social/types'
import JoinActions from './EntryActions'

/** The entry button for whoever has no session yet. Without it a visitor read a whole community and never saw there was a way in. */
export function VisitorJoin({ id, acesso: access, d, lang, className = 'btn btn-primary' }: { id: string; acesso: Community['acesso']; d: Dictionary; lang: Ready; className?: string }) {
  if (access === 'fechada') return null
  const label = access === 'moderada' ? d.socComunidades.entrada.pedir : d.socComunidades.entrada.entrar
  // straight to the login, which brings the person back to this community; the site without login explains itself in /entrar
  const login = rovemarkTargets(lang, `/${lang}/comunidades/${id}`).entrar
  return login ? <a href={login} className={className}>{label}</a> : <Link href={`/${lang}/entrar`} className={className}>{label}</Link>
}

/** Shown to whoever may still come in: how one gets in, who answers the request, and one conversation to start with. */
export default function CommunityGate({ c, start, d, lang }: { c: Community; start?: TopicCardData; d: Dictionary; lang: Ready }) {
  const who = whoOf(c.voce)
  const mayEnter = canInCommunity('entrar', who, c.acesso).ok || canInCommunity('pedir-entrada', who, c.acesso).ok
  if (!mayEnter) return null
  const t = communityGateTexts(lang)
  const asks = c.acesso === 'moderada'
  return (
    <section className="com-gate" data-acesso={c.acesso} aria-labelledby="com-gate-t">
      <div className="com-gate-text">
        <h2 id="com-gate-t">{asks ? t.askTitle : t.openTitle}</h2>
        {asks ? (
          <ol className="com-gate-steps">
            {t.steps.map((s, i) => (
              <li key={i}>{fmt(s, { nome: c.dono.nome })}</li>
            ))}
          </ol>
        ) : (
          <p>{t.openText}</p>
        )}
        <div className="com-gate-actions">
          {/* an open community already has its button in the header, right above; here it would only repeat */}
          {asks && (c.voce ? <JoinActions id={c.id} acesso={c.acesso} voce={c.voce} d={d} /> : <VisitorJoin id={c.id} acesso={c.acesso} d={d} lang={lang} />)}
          <span className="fine">{t.freeReading}</span>
        </div>
      </div>
      {asks ? (
        <Link href={`/${lang}/r/${c.dono.handle}`} className="com-gate-keeper">
          <Portrait ficha={c.dono.rosto} nome={c.dono.nome} tamanho={72} decorative />
          <span className="fine">{t.answers}</span>
          <strong>{c.dono.nome}</strong>
        </Link>
      ) : null}
      {start && (
        <Link href={`/${lang}/t/${start.id}`} className="com-gate-start">
          <span className="overline">{t.startHere}</span>
          <strong>{start.titulo}</strong>
        </Link>
      )}
    </section>
  )
}
