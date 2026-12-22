// "Rover requests": what the signed-in person asked her rovers through @rover, with the state of each one and the private answer.
// Only her session reads it (src/lib/folgali/rover-queue.ts); never indexed (src/lib/seo/policy.ts). A queued request waits for
// her rover's computer to pick it up.
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import CancelRequest from '@/components/person/CancelRequest'
import SignInInvite from '@/components/person/SignInInvite'
import ScreenHead from '@/components/show/ScreenHead'
import { FELT } from '@/lib/folgali/scenes'
import SocialText from '@/components/social/SocialText'
import { roverAskTexts } from '@/i18n/rover-ask'
import { issuersReady } from '@/lib/folgali/issuers'
import { rovemarkTargets } from '@/lib/folgali/rovemark'
import { requestsOfPerson } from '@/lib/folgali/rover-queue'
import { currentPerson } from '@/lib/folgali/session'
import { dict, isReady, relativeTime } from '@/lib/i18n'
import { pageMeta } from '@/lib/seo/metadata'

type P = { params: Promise<{ lang: string }> }

export const dynamic = 'force-dynamic'

const fill = (s: string, v: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k: string) => v[k] ?? '')

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const { lang } = await params
  const l = isReady(lang) ? lang : 'pt'
  const t = roverAskTexts(l)
  return pageMeta({ lang: l, caminho: '/pedidos', titulo: t.pageTitle, descricao: t.pageIntro })
}

export default async function RoverRequests({ params }: P) {
  const { lang } = await params
  if (!isReady(lang)) notFound()
  const t = roverAskTexts(lang)
  const d = dict(lang)
  const person = issuersReady() ? await currentPerson() : null
  const signIn = person ? null : rovemarkTargets(lang, `/${lang}/pedidos`).entrar
  const list = person ? requestsOfPerson(person.id) : []
  const now = new Date()
  return (
    <div className="wide-page requests">
      <ScreenHead title={t.pageTitle} lead={t.pageIntro} felt={FELT.stepOwner} tone="menta" />
      {!person ? (
        signIn ? <SignInInvite lang={lang} href={signIn} /> : <p className="callout">{t.empty}</p>
      ) : (
        <>
          {list.some((p) => p.estado === 'na-fila') && <p className="callout callout-notice">{t.queued}</p>}
          {list.length === 0 ? (
            <p className="callout">{t.empty}</p>
          ) : (
            <ol className="requests-list">
              {list.map((p) => (
                <li key={p.id} className="box request">
                  <div className="request-top">
                    <span className="request-state" data-estado={p.estado}>
                      {t.states[p.estado]}
                    </span>
                    <span>{p.rover ? <bdi>{fill(t.to, { nome: p.rover.nome })}</bdi> : t.goneRover}</span>
                    <span>{p.origem.tipo === 'mencao' ? t.mentionIn : t.privateQuestion}</span>
                    <time dateTime={p.criadoEm}>{relativeTime(p.criadoEm, d, now)}</time>
                  </div>
                  <SocialText texto={p.texto} lang={lang} saindo={d.socComum.proposta.linkSaida} className="request-text" linksOnly="withTags" />
                  {p.resposta && (
                    <>
                      <p className="overline">{t.answer}</p>
                      <SocialText texto={p.resposta.texto} lang={lang} saindo={d.socComum.proposta.linkSaida} className="request-answer" linksOnly="withTags" />
                    </>
                  )}
                  <div className="request-foot">
                    {p.pagina && <Link href={`/${lang}/${p.pagina}`}>{t.aboutPost}</Link>}
                    {(p.estado === 'na-fila' || p.estado === 'entregue') && <CancelRequest id={p.id} label={t.cancel} busyLabel={t.cancelling} />}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </div>
  )
}
