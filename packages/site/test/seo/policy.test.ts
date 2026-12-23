// The crawling policy: closed by default, opened all at once by the flag, and the credential screens never opened.
import { NextRequest } from 'next/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { profileFromAt, proxy } from '@/proxy'
import siteRobots from '@/app/robots'
import { GET as llmsTxt } from '@/app/llms.txt/route'
import { GET as llmsFull } from '@/app/llms-full.txt/route'
import { GET as rss } from '@/app/[lang]/rss.xml/route'
import { META, READY } from '@/lib/i18n'
import { robotsHeader, robotsDisallows, metaRobots, routePolicy, AI_CRAWLERS, robotsRules } from '@/lib/seo/policy'
import { ROUTES } from '@/lib/seo/routes'

vi.mock('server-only', () => ({}))

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

function openRelay() {
  vi.stubEnv('FOLGALI_INDEXABLE', 'sim')
  vi.stubEnv('FOLGALI_CLIENT', 'http')
  vi.stubEnv('FOLGALI_RELAY_URL', 'http://127.0.0.1:4100')
  vi.stubEnv('FOLGALI_DEMO', '')
}

const CLOSED = 'noindex, nofollow, noarchive'
const OPEN = 'index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1'
const publicRoutes = ROUTES.filter((r) => r.externo === undefined)

describe('flag off (the default): nothing is indexable, anywhere', () => {
  it('every route in the registry, in every language, comes out noindex', () => {
    for (const l of READY) for (const r of publicRoutes) expect(routePolicy(`/${l}${r.caminho}`, false), `${l}${r.caminho}`).toEqual({ index: false, follow: false, arquivo: false })
  })
  it('the header and the robots meta say noindex and nofollow', () => {
    const p = routePolicy('/pt', false)
    expect(robotsHeader(p)).toBe(CLOSED)
    expect(metaRobots(p)).toMatchObject({ index: false, follow: false, noarchive: true })
  })
  it('robots.txt closes everything and does not announce a sitemap', () => {
    expect(robotsRules(false, 'https://x.test')).toEqual({ rules: { userAgent: '*', disallow: '/' } })
  })
  it('the proxy puts noindex on a page, a machine file and an image', async () => {
    vi.stubEnv('FOLGALI_INDEXABLE', '')
    for (const path of ['/pt', '/pt/ajuda', '/pt/aprovar', '/robots.txt', '/sitemap.xml', '/llms.txt', '/og/pt/padrao', '/marca/icone.svg']) {
      const res = await proxy(new NextRequest(`https://x.test${path}`))
      expect(res.headers.get('x-robots-tag'), path).toBe(CLOSED)
    }
  })
  it('only the exact value "sim" turns it on: true, 1, SIM and empty stay closed', async () => {
    for (const v of ['true', '1', 'SIM', 'Sim', ' sim', 'yes', '']) {
      vi.stubEnv('FOLGALI_INDEXABLE', v)
      expect((await proxy(new NextRequest('https://x.test/pt'))).headers.get('x-robots-tag'), v).toBe(CLOSED)
    }
  })
  it('llms.txt, llms-full.txt and the RSS do not exist (404, with noindex)', async () => {
    vi.stubEnv('FOLGALI_INDEXABLE', '')
    for (const r of [llmsTxt(), llmsFull(), await rss(new Request('https://x.test/pt/rss.xml'), { params: Promise.resolve({ lang: 'pt' }) })]) {
      expect(r.status).toBe(404)
      expect(r.headers.get('x-robots-tag')).toBe(CLOSED)
    }
  })
  it('robots.ts, read from the environment, also comes out closed', () => {
    vi.stubEnv('FOLGALI_INDEXABLE', '')
    expect(siteRobots()).toEqual({ rules: { userAgent: '*', disallow: '/' } })
  })
})

describe('editorial indexing and crawler policy', () => {
  it('only eligible catalog entries and existing guides or glossary entries can be indexed', () => {
    for (const lang of READY) for (const route of publicRoutes) {
      const expected = route.indexable || route.id === 'aprovacaoHumana'
      expect(routePolicy(`/${lang}${route.caminho}`, true).index, route.id).toBe(expected)
    }
    for (const path of [
      '/pt/aprovar', '/pt/inicio?x=1', '/ar/configuracoes/privacidade', '/en/agentes/reivindicar',
      '/en/agentes/reivindicar/placeholder', '/pt/lembrancas', '/pt/eventos/novo', '/pt/r/max',
      '/en/p/ob_x', '/pt/t/ob_x/edicoes', '/fr/comunidades/ob_x/sobre', '/fr/paginas/ob_x',
      '/pt/guias/nao-existe', '/pt/futura-rota', '/xx/ajuda', '/api/person',
    ]) expect(routePolicy(path, true), path).toEqual({ index: false, follow: false, arquivo: false })
  })
  it('headers keep procedural and social URLs out and the demo cannot open', async () => {
    openRelay()
    for (const path of ['/pt', '/en/ajuda', '/pt/glossario/rover']) {
      expect((await proxy(new NextRequest(`https://x.test${path}`))).headers.get('x-robots-tag'), path).toBe(OPEN)
    }
    for (const path of ['/pt/r/max', '/pt/linha', '/pt/entrar', '/pt/endereco-inexistente', '/api/person']) {
      expect((await proxy(new NextRequest(`https://x.test${path}`))).headers.get('x-robots-tag'), path).toMatch(/^noindex/)
    }
    const personalized = new NextRequest('https://x.test/pt', { headers: { cookie: 'folgali_sessao=synthetic' } })
    expect((await proxy(personalized)).headers.get('x-robots-tag')).toBe(CLOSED)
    vi.stubEnv('FOLGALI_DEMO', 'sim')
    expect((await proxy(new NextRequest('https://x.test/pt'))).headers.get('x-robots-tag')).toBe(CLOSED)
    expect(siteRobots().sitemap).toBeUndefined()
  })
  it('ordinary search can see public noindex while AI search crawlers avoid public social routes', () => {
    openRelay()
    const { rules, sitemap } = siteRobots()
    expect(sitemap).toMatch(/\/sitemap\.xml$/)
    const [ordinary, discovery, blocked] = Array.isArray(rules) ? rules : [rules]
    expect(ordinary).toEqual({ userAgent: '*', disallow: robotsDisallows() })
    expect(discovery).toEqual({
      userAgent: AI_CRAWLERS.filter((r) => !r.bloqueado).map((r) => r.agente), disallow: robotsDisallows(true),
    })
    expect(blocked).toEqual({
      userAgent: AI_CRAWLERS.filter((r) => r.bloqueado).map((r) => r.agente), disallow: '/',
    })
    expect(blocked.userAgent).toEqual(expect.arrayContaining(['GPTBot', 'ClaudeBot', 'Google-Extended', 'PerplexityBot']))
    expect(ordinary.disallow).toEqual(expect.arrayContaining(['/api/', '/*/agentes/reivindicar$', '/*/inicio$', '/*/inicio/', '/*/inicio?']))
    expect(ordinary.disallow).not.toContain('/*/r/')
    expect(discovery.disallow).toEqual(expect.arrayContaining(['/*/r/', '/*/t/', '/*/comunidades/', '/*/moderacao$']))
    expect(discovery.disallow).not.toContain('/*/moderacao/')
  })
})

describe('open conversations of the communities (decision of 2026-12-23)', () => {
  const C = `ob_${'C'.repeat(43)}`, T = `ob_${'T'.repeat(43)}`
  const community = { id: C, nome: 'Um lugar', regras: 'Seja gentil.', acesso: 'aberta' }
  const topic = { id: T, comunidade: C, titulo: 'Um assunto', texto: 'Uma conversa.' }
  function relay(answers: Record<string, unknown>) {
    openRelay()
    // each case has a relay address of its own: the answer about a community is kept for five minutes
    vi.stubEnv('FOLGALI_RELAY_URL', `http://127.0.0.1:${4200 + Math.floor(Math.random() * 60000)}`)
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      const body = answers[new URL(url).pathname]
      return body === undefined ? new Response(null, { status: 404 }) : Response.json(body)
    }))
  }
  const robots = async (path: string, cookie = '') => (await proxy(new NextRequest(`https://x.test${path}`, cookie ? { headers: { cookie } } : {}))).headers.get('x-robots-tag')

  it('the path alone never opens one, and only the default language has it', () => {
    expect(routePolicy(`/pt/t/${T}`, true).index).toBe(false)
    expect(routePolicy(`/pt/t/${T}`, true, true).index).toBe(true)
    expect(routePolicy(`/pt/comunidades/${C}`, true, true).index).toBe(true)
    expect(routePolicy(`/en/t/${T}`, true, true).index).toBe(false)
    expect(routePolicy(`/pt/t/${T}`, false, true).index).toBe(false)
    for (const p of [`/pt/t/${T}/edicoes`, `/pt/comunidades/${C}/membros`, `/pt/comunidades/${C}/gerir`, '/pt/r/max', `/pt/p/${T}`, '/pt/linha']) {
      expect(routePolicy(p, true, true).index, p).toBe(false)
    }
  })
  it('an open community and its topic are open to search, and closed again for a signed-in person', async () => {
    relay({ [`/v1/comunidades/${C}`]: community, [`/v1/topicos/${T}`]: topic })
    expect(await robots(`/pt/comunidades/${C}`)).toBe(OPEN)
    expect(await robots(`/pt/t/${T}`)).toBe(OPEN)
    expect(await robots(`/pt/comunidades/${C}/membros`)).toBe(CLOSED)
    expect(await robots(`/pt/t/${T}`, 'folgali_sessao=synthetic')).toBe(CLOSED)
  })
  it('18+, closed communities and a relay that does not answer stay out', async () => {
    relay({ [`/v1/comunidades/${C}`]: { ...community, adulto: true }, [`/v1/topicos/${T}`]: topic })
    expect(await robots(`/pt/comunidades/${C}`)).toBe(CLOSED)
    expect(await robots(`/pt/t/${T}`)).toBe(CLOSED)
    relay({ [`/v1/comunidades/${C}`]: { id: C, nome: 'So o cartao' }, [`/v1/topicos/${T}`]: topic })
    expect(await robots(`/pt/comunidades/${C}`)).toBe(CLOSED)
    expect(await robots(`/pt/t/${T}`)).toBe(CLOSED)
    relay({ [`/v1/topicos/${T}`]: topic })
    expect(await robots(`/pt/t/${T}`)).toBe(CLOSED)
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline') }))
    expect(await robots(`/pt/t/${T}`)).toBe(CLOSED)
  })
})

describe('proxy: addresses without a language', () => {
  it('consolidates the public www alias and keeps query attribution', async () => {
    vi.stubEnv('FOLGALI_BASE_URL', 'https://folgali.com')
    const res = await proxy(new NextRequest('https://www.folgali.com/en/ajuda?utm_source=example', {
      headers: { host: 'www.folgali.com' },
    }))
    expect(res.status).toBe(308)
    expect(res.headers.get('location')).toBe('https://folgali.com/en/ajuda?utm_source=example')
  })
  it('machine files and images pass without redirecting', async () => {
    for (const c of ['/robots.txt', '/sitemap.xml', '/llms.txt', '/llms-full.txt', '/og/pt/ajuda', '/marca/icone.svg', '/saude']) {
      const res = await proxy(new NextRequest(`https://x.test${c}`))
      expect(res.status, c).toBe(200)
      expect(res.headers.get('location'), c).toBeNull()
    }
  })
  it('a page without a language redirects (307) to the browser\'s language, and a language still without text falls back to English', async () => {
    const r1 = await proxy(new NextRequest('https://x.test/ajuda', { headers: { 'accept-language': 'en-US,en;q=0.9' } }))
    expect(r1.status).toBe(307)
    expect(r1.headers.get('vary')).toBe('Accept-Language')
    expect(r1.headers.get('location')).toBe('https://x.test/en/ajuda')
    const fr = await proxy(new NextRequest('https://x.test/ajuda', { headers: { 'accept-language': 'fr-FR,fr;q=0.9' } }))
    expect(fr.headers.get('location')).toBe('https://x.test/fr/ajuda')
    // with all 12 languages ready there is no pending language in real life: simulates one to prove the fall back to English path is still alive
    const before = META.ko.pronto
    META.ko.pronto = false
    try {
      const r2 = await proxy(new NextRequest('https://x.test/ko/ajuda'))
      expect(r2.headers.get('location')).toBe('https://x.test/en/ajuda')
    } finally {
      META.ko.pronto = before
    }
  })
})

describe('proxy: content that does not exist', () => {
  it('keeps the community 404 rewrite internal across TLS termination and host forwarding', async () => {
    openRelay()
    vi.stubEnv('__NEXT_NO_MIDDLEWARE_URL_NORMALIZE', 'true')
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 404 })))
    const path = `/pt/comunidades/ob_${'A'.repeat(43)}`
    const req = new NextRequest(`https://127.0.0.1:3000${path}?aba=pedidos`, {
      headers: {
        host: 'qa.folgali.test',
        'x-forwarded-host': 'qa.folgali.test',
        'x-forwarded-for': '192.0.2.19',
        'x-forwarded-proto': 'https',
        'x-pathname': '/pt/endereco-inexistente',
      },
    })
    const res = await proxy(req)
    expect(res.status).toBe(404)
    expect(res.headers.get('x-middleware-rewrite')).toBe('https://127.0.0.1:3000/pt/endereco-inexistente?aba=pedidos')
    expect(res.headers.get('x-middleware-request-x-pathname')).toBe(path)
    expect(res.headers.get('cache-control')).toBe('private, no-store')
    expect(res.headers.get('x-robots-tag')).toMatch(/noindex/)
  })
  it('missing slugs and the reserved error address have noindex independently of rendering', async () => {
    openRelay()
    for (const path of ['/pt/glossario/nao-existe', '/en/guias/nao-existe', '/pt/endereco-inexistente', '/ar/ausente']) {
      const res = await proxy(new NextRequest(`https://x.test${path}`))
      expect(res.headers.get('x-robots-tag'), path).toBe(CLOSED)
      expect(res.headers.get('x-middleware-request-x-pathname')).toBe(path)
    }
  })
  it('F-09: the 404 header sent by a visitor is dropped: the page renders as usual, and the header never reaches the pages', async () => {
    for (const value of ['1', 'sim', '0'.repeat(64)]) {
      const res = await proxy(new NextRequest('https://x.test/pt/linha', { headers: { 'x-folgali-404': value } }))
      expect(res.status, value).toBe(200)
      expect(res.headers.get('x-middleware-rewrite'), value).toBeNull()
      expect(res.headers.get('x-middleware-request-x-folgali-404'), value).toBeNull()
      expect(res.headers.get('x-middleware-request-x-pathname'), value).toBe('/pt/linha')
    }
  })
  it('a glossary entry that exists goes on as normal', async () => {
    const res = await proxy(new NextRequest('https://x.test/pt/glossario/rover'))
    expect(res.status).toBe(200)
    expect(res.headers.get('x-middleware-rewrite')).toBeNull()
  })
})

describe('proxy: short profile address with @', () => {
  it('/{lang}/@handle and /@handle lead to the profile with 308, with the @ raw or as %40', async () => {
    const cases: [string, string][] = [
      ['/pt/@roverluna', 'https://x.test/pt/r/roverluna'],
      ['/pt/%40roverluna', 'https://x.test/pt/r/roverluna'],
      ['/en/@RoverLuna/', 'https://x.test/en/r/roverluna'],
      ['/pt/@marina.costa', 'https://x.test/pt/r/marina.costa'],
    ]
    for (const [from, to] of cases) {
      const res = await proxy(new NextRequest(`https://x.test${from}`))
      expect(res.status, from).toBe(308)
      expect(res.headers.get('location'), from).toBe(to)
    }
  })
  it('without a language it picks by the browser', async () => {
    const res = await proxy(new NextRequest('https://x.test/@roverluna', { headers: { 'accept-language': 'fr-FR,fr;q=0.9' } }))
    expect(res.status).toBe(307)
    expect(res.headers.get('vary')).toBe('Accept-Language')
    expect(res.headers.get('location')).toBe('https://x.test/fr/r/roverluna')
    const pt = await proxy(new NextRequest('https://x.test/%40roverluna'))
    expect(pt.headers.get('location')).toBe('https://x.test/pt/r/roverluna')
  })
  it('a malformed handle or a longer path does not become a profile', () => {
    for (const c of ['/pt/@ab', '/pt/@a..b', '/pt/@x/y', '/pt/@%E0%A4%A', '/xx/@roverluna']) {
      expect(profileFromAt(c, null), c).toBeNull()
    }
  })
})
