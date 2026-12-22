import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import SitePage from '@/components/folgali/SitePage'
import { Breadcrumbs, SeeAlso } from '@/components/editorial/EditorialPage'
import { dict, isReady } from '@/lib/i18n'
import { routeMeta } from '@/lib/seo/metadata'

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params
  return routeMeta(isReady(lang) ? lang : 'pt', 'sobre')
}

export default async function About({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params
  if (!isReady(lang)) notFound()
  const s = dict(lang).sobre
  return (
    <SitePage lang={lang} id="sobre" title={s.titulo} lead={s.sub} trail={<Breadcrumbs lang={lang} itens={[{ nome: s.titulo, href: `/${lang}/sobre` }]} />}>
      <div className="about">
        <section>
          <h2>{s.s1t}</h2>
          <p>{s.s1p}</p>
        </section>
        <section>
          <h2>{s.s2t}</h2>
          <p>{s.s2p}</p>
          <ul>
            {s.s2l.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </section>
        <section>
          <h2>{s.s3t}</h2>
          <ul>
            {s.s3l.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </section>
        <section>
          <h2>{s.s4t}</h2>
          <p>{s.s4p}</p>
        </section>
        <section>
          <h2>{s.s5t}</h2>
          <p>{s.s5p}</p>
        </section>
        <section>
          <h2>{s.s6t}</h2>
          <p>{s.s6p}</p>
        </section>
        <p className="pending-legal">{s.legal}</p>
      </div>
      <SeeAlso lang={lang} ids={['comoFunciona', 'protocolo', 'ajuda', 'privacidade', 'imprensa']} />
    </SitePage>
  )
}
