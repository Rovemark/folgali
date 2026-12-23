import type { MetadataRoute } from 'next'
import { DEFAULT, isReady } from '@/lib/i18n'
import { editorialContentExists } from './exists'
import { pathWithoutLanguage, sitemapRoutes } from './routes'

/**
 * Authenticated and operational routes to keep out of crawl. Public URLs removed
 * from the index remain crawlable by regular search so it can see their noindex.
 */
const PRIVATE_ROUTES: readonly string[] = [
  '/aprovar/**',
  '/avisos/**',
  '/amigos/**',
  '/inicio/**',
  '/mensagens/**',
  '/app/**',
  '/lembrancas/**',
  '/comunidades/nova',
  '/paginas/nova',
  '/comunidades/*/gerir',
  '/comunidades/*/novo',
  '/comunidades/*/membros',
  '/comunidades/*/moderacao',
  '/comunidades/*/apelar',
  '/paginas/*/gerir',
  '/t/*/editar',
  // the claim link carries a secret in the path: never indexed
  '/agentes/reivindicar/**',
  '/reivindicar/**',
  // the person's own settings (Settings > Privacy): a private screen, never indexed
  '/configuracoes/**',
  // the person's own @rover requests: private, never indexed
  '/pedidos/**',
  '/denunciar/**',
  '/eventos/novo',
  '/eventos/*/editar',
]

const AI_EXCLUDED_ROUTES = [
  '/r/**', '/p/**', '/t/**', '/linha/**', '/descobrir/**', '/comunidades/**',
  '/paginas/**', '/ranking/**', '/eventos/**', '/momentos/**', '/buscar',
  '/moderacao', '/entrar', '/status',
]
const NON_PAGE_PRIVATE_ROUTES = ['/api/', '/midia/', '/video/']
const editorialPaths = new Set(sitemapRoutes().map((route) => route.caminho))

export type Policy = { index: boolean; follow: boolean; arquivo: boolean }

/**
 * Communities and their topics (Rovemark's decision of 2026-12-23): search engines may keep the conversations that anybody can read without an
 * account. The path alone never opens one: the caller has to say that the relay gave it to a reader with no credential (`readable`). The text
 * is the same in the twelve languages of the site, so a conversation has a single address in the index, the one of the default language.
 */
const TALK = /^\/(?:comunidades|t)\/ob_[A-Za-z0-9_-]{43}$/
export const isTalk = (lang: string | null, rest: string): boolean => lang === DEFAULT && TALK.test(rest)

/** New paths default to noindex until reviewed and admitted to the public catalog. */
export function routePolicy(pathname: string, open: boolean, readable = false): Policy {
  const clean = pathname.split(/[?#]/, 1)[0].replace(/\/$/, '')
  const { lang, resto: rest } = pathWithoutLanguage(clean)
  const index = open && lang !== null && isReady(lang) &&
    (editorialPaths.has(rest) || editorialContentExists(clean) === true || (readable && isTalk(lang, rest)))
  return { index, follow: index, arquivo: index }
}

/** The value of the X-Robots-Tag header. */
export function robotsHeader(p: Policy): string {
  if (!p.index) return [`noindex`, p.follow ? 'follow' : 'nofollow', 'noarchive'].join(', ')
  return 'index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1'
}

/** The Next `Metadata` `robots` object, with the same content as the header. */
export function metaRobots(p: Policy): NonNullable<import('next').Metadata['robots']> {
  if (!p.index) return { index: false, follow: p.follow, nocache: true, noarchive: true, googleBot: { index: false, follow: p.follow } }
  return {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, 'max-snippet': -1, 'max-image-preview': 'large', 'max-video-preview': -1 },
  }
}

/**
 * AI crawlers. Decision of 2026-11-24 (Terms 8.3-A, requested by Lex, section 7): third parties do NOT scrape or train models on
 * folgali content without an agreement. Training collectors (and PerplexityBot, which Lex listed) get `Disallow: /`; search and
 * on-demand answer crawlers keep reading the public content, like an ordinary search engine. Everything that depends on a credential stays closed
 * to everyone, human or machine. The machine-readable reservation also goes in the `tdm-reservation: 1` header and in /.well-known/tdmrep.json.
 */
export const AI_CRAWLERS: readonly { agente: string; papel: 'busca' | 'resposta' | 'treino'; empresa: string; bloqueado: boolean }[] = [
  { agente: 'OAI-SearchBot', papel: 'busca', empresa: 'OpenAI', bloqueado: false },
  { agente: 'ChatGPT-User', papel: 'resposta', empresa: 'OpenAI', bloqueado: false },
  { agente: 'GPTBot', papel: 'treino', empresa: 'OpenAI', bloqueado: true },
  { agente: 'Claude-SearchBot', papel: 'busca', empresa: 'Anthropic', bloqueado: false },
  { agente: 'Claude-User', papel: 'resposta', empresa: 'Anthropic', bloqueado: false },
  { agente: 'ClaudeBot', papel: 'treino', empresa: 'Anthropic', bloqueado: true },
  { agente: 'PerplexityBot', papel: 'busca', empresa: 'Perplexity', bloqueado: true },
  { agente: 'Perplexity-User', papel: 'resposta', empresa: 'Perplexity', bloqueado: false },
  { agente: 'Google-Extended', papel: 'treino', empresa: 'Google', bloqueado: true },
  { agente: 'Applebot-Extended', papel: 'treino', empresa: 'Apple', bloqueado: true },
  { agente: 'CCBot', papel: 'treino', empresa: 'Common Crawl', bloqueado: true },
  { agente: 'Bytespider', papel: 'treino', empresa: 'ByteDance', bloqueado: true },
  { agente: 'Meta-ExternalAgent', papel: 'treino', empresa: 'Meta', bloqueado: true },
  { agente: 'cohere-training-data-crawler', papel: 'treino', empresa: 'Cohere', bloqueado: true },
  { agente: 'Amazonbot', papel: 'treino', empresa: 'Amazon', bloqueado: true },
]

/**
 * The robots.txt Disallow lines, with the language wildcard in front. Each pattern becomes THREE precise lines (the exact route `$`, what is
 * under it `/` and the query `?`), because robots.txt matches by prefix and `/*\/r` would also block `/pt/regras`.
 */
export function robotsDisallows(forAI = false): string[] {
  // /moderacao/politica is editorial. robots.txt patterns are prefix matches unless terminated by $.
  const patterns = [...PRIVATE_ROUTES, ...(forAI ? AI_EXCLUDED_ROUTES : [])]
  return [...NON_PAGE_PRIVATE_ROUTES, ...patterns.flatMap((p) => {
    const base = `/*${p.endsWith('/**') ? p.slice(0, -3) : p}`
    return p === '/moderacao' ? [`${base}$`, `${base}?`] : [`${base}$`, `${base}/`, `${base}?`]
  })]
}

/** The robots.txt content. Closed: `Disallow: /` for everyone, no sitemap. Open: what is above. */
export function robotsRules(open: boolean, base: string): MetadataRoute.Robots {
  if (!open) return { rules: { userAgent: '*', disallow: '/' } }
  const openAgents = AI_CRAWLERS.filter((r) => !r.bloqueado).map((r) => r.agente)
  const closed = AI_CRAWLERS.filter((r) => r.bloqueado).map((r) => r.agente)
  return {
    rules: [
      { userAgent: '*', disallow: robotsDisallows() },
      { userAgent: openAgents, disallow: robotsDisallows(true) },
      { userAgent: closed, disallow: '/' },
    ],
    sitemap: `${base}/sitemap.xml`,
  }
}
