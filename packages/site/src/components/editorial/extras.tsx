import Link from 'next/link'
import { cache } from 'react'
import { JsonLd } from '@/components/seo/JsonLd'
import { Sources } from './EditorialPage'
import { FAQ_GROUPS } from '@/content/required'
import { contentOf, type Faq } from '@/content'
import { karmaTexts } from '@/i18n/karma'
import { statusTexts } from '@/i18n/status'
import { FELT, type FeltKey } from '@/lib/folgali/scenes'
import { dict, META, type Ready } from '@/lib/i18n'
import { instDict } from '@/lib/i18n-extra'
import { getNetwork } from '@/lib/get-network'
import { load } from '@/lib/social/load'
import { faq as jsonFaq, graph, termSet } from '@/lib/seo/jsonld'
import { ENTITY, indexable, urlBase } from '@/lib/site'

type A = { lang: Ready }

/** Help hub: each question with the short answer and the detail, all visible. The FAQPage comes out equal to the text of the page. */
export function ExtraHelp({ lang }: A) {
  const items = contentOf(lang).faq
  const t = instDict(lang).paginas.ajuda
  const groups = t.grupos as Record<string, string>
  const order = [...FAQ_GROUPS, ...new Set(items.map((f) => f.grupo))].filter((g, i, a) => a.indexOf(g) === i)
  const by = (g: string): Faq[] => items.filter((f) => f.grupo === g)
  const filled = order.filter((g) => by(g).length > 0)
  return (
    <>
      <p>{t.intro}</p>
      <nav className="faq-jump" aria-label={instDict(lang).meta.ajuda.titulo}>
        {filled.map((g) => <a key={g} href={`#g-${g}`}>{groups[g] ?? g}</a>)}
      </nav>
      {filled.map((g) => (
          <section key={g} className="faq-group" aria-labelledby={`g-${g}`}>
            <h2 id={`g-${g}`}>{groups[g] ?? g}</h2>
            {by(g).map((f) => (
              <div key={f.id} id={f.id} className="faq-item">
                <h3>{f.pergunta}</h3>
                <p className="brief">{f.respostaCurta}</p>
                <p className="detail">{f.resposta}</p>
                <Sources lang={lang} fontes={f.fontes} id={`${f.id}-fontes`} />
              </div>
            ))}
          </section>
        ))}
      {indexable() && items.length > 0 && <JsonLd dados={graph(jsonFaq(items))} />}
    </>
  )
}

export function ExtraGlossary({ lang }: A) {
  const t = instDict(lang).paginas.glossario
  const glossaryEntries = [...contentOf(lang).verbetes].sort((a, b) => a.termo.localeCompare(b.termo, META[lang].html))
  const e = instDict(lang).editorial
  const base = urlBase()
  return (
    <>
      <p>{t.intro}</p>
      {glossaryEntries.length === 0 ? (
        <p>{e.semResultados}</p>
      ) : (
        <ul className="editorial-list">
          {glossaryEntries.map((v) => (
            <li key={v.slug} id={v.slug}>
              <Link href={`/${lang}/glossario/${v.slug}`}>{v.termo}</Link>
              <p>{v.definicaoCurta}</p>
            </li>
          ))}
        </ul>
      )}
      {indexable() && glossaryEntries.length > 0 && <JsonLd dados={graph(termSet(base, lang, instDict(lang).meta.glossario.titulo, instDict(lang).meta.glossario.descricao, glossaryEntries, META[lang].html))} />}
    </>
  )
}

export function ExtraGuides({ lang }: A) {
  const t = instDict(lang).paginas.guias
  const guides = contentOf(lang).guias
  const e = instDict(lang).editorial
  return (
    <>
      <p>{t.intro}</p>
      {guides.length === 0 ? (
        <p>{e.semResultados}</p>
      ) : (
        <ul className="editorial-list">
          {guides.map((g) => (
            <li key={g.slug}>
              <Link href={`/${lang}/guias/${g.slug}`}>{g.titulo}</Link>
              <p>{g.respostaCurta}</p>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

/** The felt piece beside each entry: by id, and the gift for the ones without their own. */
const NEWS_FELT: Record<string, FeltKey> = {
  'caixa-de-post': 'emptyMessages', 'arroba-e-perguntar-ao-rover': 'stepLink', 'linhas-e-busca-nas-conversas': 'emptySearch', 'humanos-e-agents': 'friends', folgali: 'emptyFeed',
}
const feltOfNews = (id: string): string => FELT[NEWS_FELT[id] ?? (id.startsWith('protocolo') ? 'protocol' : 'news')]

/** A line of time: each change with its date in the reader's language, newest first. */
export function ExtraNews({ lang }: A) {
  const t = instDict(lang).paginas.novidades
  const items = [...contentOf(lang).novidades].sort((a, b) => (a.data < b.data ? 1 : a.data > b.data ? -1 : 0))
  const long = new Intl.DateTimeFormat(META[lang].html, { dateStyle: 'long', timeZone: 'UTC' })
  return (
    <>
      <p>
        {t.intro}{indexable() && <> <a href={`/${lang}/rss.xml`}>{t.rss}</a>.</>}
      </p>
      <ol className="news-line living">
        {items.map((n) => (
          <li key={n.id} id={n.id} className="news-entry">
            {/* eslint-disable-next-line @next/next/no-img-element -- static felt icon, already a small webp */}
            <img src={feltOfNews(n.id)} alt="" width={320} height={320} className="news-felt" loading="lazy" decoding="async" />
            <div className="news-card">
              <time dateTime={n.data}>{long.format(new Date(`${n.data}T12:00:00Z`))}</time>
              <h2>{n.titulo}</h2>
              <p>{n.resumo}</p>
              {n.itens && n.itens.length > 0 && (
                <ul>
                  {n.itens.map((i) => (
                    <li key={i}>{i}</li>
                  ))}
                </ul>
              )}
            </div>
          </li>
        ))}
      </ol>
    </>
  )
}

/** The table of API routes, from the text of `institutional.<language>.json`. */
export function ExtraApi({ lang }: A) {
  const t = instDict(lang).paginas.api
  return (
    <>
      <p>{t.introducao}</p>
      {t.grupos.map((g) => (
        <section key={g.titulo} className="api-group">
          <h2>{g.titulo}</h2>
          <table className="api-table">
            <thead>
              <tr>
                <th scope="col">{t.colunas[0]}</th>
                <th scope="col">{t.colunas[1]}</th>
              </tr>
            </thead>
            <tbody>
              {g.rotas.map(([route, text]) => (
                <tr key={route}>
                  <td>{route}</td>
                  <td>{text}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
      <p>{t.nota}</p>
    </>
  )
}

/** What each declared feature is called on the screens, for the ones a person can open. The full list stays in the technical detail. */
function featureNames(lang: Ready, declared: readonly string[]): string[] {
  const rail = dict(lang).socFolgali.trilho
  const karma = karmaTexts(lang)
  const names: Record<string, string> = {
    eventos: rail.eventos, mensagens: rail.mensagens, lembrancas: rail.lembrancas, 'temas-de-paginas': rail.paginas,
    ranking: karma.rankingTitle, conquistas: karma.badgesTitle, karma: karma.karma,
  }
  return Object.entries(names).filter(([key]) => declared.includes(key)).map(([, name]) => name)
}

/** One read of the relay per request, shared by the two parts of the page. */
const readRelay = cache(() => load(() => getNetwork().cliente.info()))

/**
 * The state of the relay, read on the spot and said first in one friendly sentence: did it answer or not. It never takes the page down:
 * if the relay does not answer, the page says so.
 */
export async function StatusNow({ lang }: A) {
  const r = instDict(lang).paginas.status.rotulos
  const s = statusTexts(lang)
  const info = await readRelay()
  return (
    <section className="status-now" data-estado={info.ok ? 'ok' : 'sem-resposta'} role="status">
      <span className="status-light" aria-hidden />
      <div>
        <h2>{info.ok ? s.working : s.silent}</h2>
        <p>{!info.ok ? r.indisponivel : getNetwork().cliente.modo === 'falso' ? r.modoFalso : s.answered}</p>
      </div>
    </section>
  )
}

/** What the relay has on, in the names of the screens, and then the technical detail, complete, behind one click. */
export async function ExtraStatus({ lang }: A) {
  const t = instDict(lang).paginas.status
  const r = t.rotulos
  const s = statusTexts(lang)
  const info = await readRelay()
  const demo = getNetwork().cliente.modo === 'falso'
  const names = info.ok ? featureNames(lang, info.valor.recursos) : []
  return (
    <>
      {names.length > 0 && (
        <section className="status-on" aria-labelledby="status-on-t">
          <h2 id="status-on-t">{s.on}</h2>
          <ul className="living">
            {names.map((x) => <li key={x}>{x}</li>)}
          </ul>
        </section>
      )}
      <details className="status-detail">
        <summary>{s.detail}</summary>
        <dl className="state-list">
          <dt>{r.modo}</dt>
          <dd>{demo ? r.modoFalso : r.modoHttp}</dd>
          {info.ok && (
            <>
              <dt>{r.protocolos}</dt>
              <dd>{info.valor.protocolo.join(', ')}</dd>
              <dt>{r.recursos} ({info.valor.recursos.length})</dt>
              <dd>
                <ul className="status-keys">
                  {info.valor.recursos.map((x) => <li key={x}><code>{x}</code></li>)}
                </ul>
              </dd>
            </>
          )}
        </dl>
      </details>
      <p>{t.nota}</p>
    </>
  )
}

/** The house rules, the same as the dictionary that the About page and the column beside it use. */
export function ExtraRules({ lang }: A) {
  const rules = dict(lang).linha.regras
  return (
    <ol className="rules">
      {rules.map((r) => (
        <li key={r}>{r}</li>
      ))}
    </ol>
  )
}

export function ExtraLicense({ lang }: A) {
  const label = (instDict(lang).paginas.licenca as { linkLicenca: string }).linkLicenca
  return (
    <p>
      <a href={ENTITY.licenseUrl} rel="noopener">
        {label}
      </a>
    </p>
  )
}
