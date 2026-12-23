import '@/lib/legacy-env'
import { NextResponse, type NextRequest } from 'next/server'
import { isLocale, isReady, pickLanguage } from '@/lib/i18n'
import { HANDLE_RE } from '@/lib/domain/handle'
import { hasSessionCookie } from '@/lib/folgali/session'
import { PageBudget } from '@/lib/seo/page-budget'
import { CrawlBudget } from '@/lib/seo/crawl-budget'
import { askRelay } from '@/lib/seo/closed-404'
import { primarySocialRead } from '@/lib/person/signable'
import { robotsHeader, routePolicy } from '@/lib/seo/policy'
import { DEFAULT_BASE_URL, indexable, urlBase } from '@/lib/site'
import { NONCE_HEADER, contentSecurityPolicy, newNonce } from '@/lib/security/csp'

// Every page address carries the language in front. Without a language, it chooses by the browser. A language with no text yet (pending) falls back to English.
// The X-Robots-Tag header goes out HERE, from the same policy as the meta robots and robots.txt (src/lib/seo/policy.ts): closed by default,
// open only with FOLGALI_INDEXABLE=sim and even then closed on screens that depend on a credential.

/** Addresses that carry no language: the API (login with Rovemark and the Account Center calls), files for machines, images and the health check. */
const NO_LANGUAGE = /^\/(?:api\/|midia\/|video\/|colecao\/|\.well-known\/|entrar(?:\.en)?\.md$|heartbeat(?:\.en)?\.md$|og\/|marca\/|saude$|sitemap\.xml$|robots\.txt$|llms(?:-full)?\.txt$|skill(?:\.en)?\.md$|manifest\.webmanifest$|favicon|icone|.*\.(?:svg|png|jpg|webp|ico|woff2)$)/

/** The short profile address, `/@handle` or `/{lang}/@handle` (the @ may arrive as %40). The Rover Hangar app links to it. */
const AT_ADDRESS = /^\/(?:([a-z]{2})\/)?(?:@|%40)([^/]+)\/?$/i

/** Where a short profile address goes (`/{lang}/r/handle`), or null when the path is not one or the handle is malformed. */
export function profileFromAt(pathname: string, acceptLanguage: string | null): string | null {
  const m = AT_ADDRESS.exec(pathname)
  if (!m) return null
  let handle: string
  try {
    handle = decodeURIComponent(m[2]).toLowerCase()
  } catch {
    return null
  }
  if (!HANDLE_RE.test(handle)) return null
  const asked = m[1]?.toLowerCase()
  const lang = asked === undefined ? pickLanguage(acceptLanguage) : isReady(asked) ? asked : isLocale(asked) ? 'en' : null
  return lang ? `/${lang}/r/${handle}` : null
}

/** The same per-response nonce reaches the HTML render and the browser policy. */
function forwarded(req: NextRequest): { header: Headers; csp: string } {
  const nonce = newNonce()
  const csp = contentSecurityPolicy(nonce, { dev: process.env.NODE_ENV === 'development' })
  const header = new Headers(req.headers)
  header.delete('x-folgali-404')
  header.delete('x-folgali-nonce')
  header.set(NONCE_HEADER, nonce)
  header.set('content-security-policy', csp)
  return { header, csp }
}

/** Guides removed on purpose (2026-12-02: the comparison with another network). Their address goes to the guide index of the same language. */
const RETIRED_GUIDES = /^\/([a-z]{2})\/guias\/rover-network-e-moltbook\/?$/
export function retiredGuide(pathname: string): string | null {
  const m = RETIRED_GUIDES.exec(pathname)
  return m && isReady(m[1]) ? `/${m[1]}/guias` : null
}

function localizedPage(req: NextRequest, pathname: string, lang: string, missing = false, readable = false): NextResponse {
  const { header, csp } = forwarded(req)
  header.set('x-pathname', pathname)
  const res = missing
    // Keep the listener origin that Next gave the request. The edge's Host is a different origin.
    ? NextResponse.rewrite(new URL(`/${lang}/endereco-inexistente${new URL(req.url).search}`, req.url), { status: 404, request: { headers: header } })
    : NextResponse.next({ request: { headers: header } })
  res.headers.set('Content-Security-Policy', csp)
  res.headers.set('X-Robots-Tag', missing ? 'noindex, nofollow' : robotsHeader(routePolicy(pathname, indexable() && !hasSessionCookie(req), readable)))
  if (missing || hasSessionCookie(req)) res.headers.set('Cache-Control', 'private, no-store')
  return res
}

const crawlBudget = new CrawlBudget()
const pageBudget = new PageBudget()
const STATIC_ASSET = /^\/_next\/|\.(?:css|js|mjs|map|woff|ttf|avif|gif|jpeg)$/i

export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl
  // A speculative route must not probe visibility, render the shell or spend relay quota.
  // A real navigation still checks visibility before streaming, including for members.
  if (req.method === 'GET' && isReady(pathname.split('/')[1] ?? '') &&
    (req.headers.get('next-router-prefetch') === '1' || req.headers.get('purpose') === 'prefetch' || req.headers.get('sec-purpose') === 'prefetch')) {
    return new NextResponse(null, { status: 204, headers: { 'Cache-Control': 'private, no-store' } })
  }
  const address = req.headers.get('cf-connecting-ip')?.trim()
  const visitor = address && address.length <= 64 ? address : null
  if (visitor && /^(GET|HEAD)$/.test(req.method) && !STATIC_ASSET.test(pathname) && !NO_LANGUAGE.test(pathname)) {
    const wait = pageBudget.waitSeconds(visitor, performance.now())
    if (wait) return new NextResponse(null, { status: 429, headers: { 'Retry-After': String(wait), 'Cache-Control': 'private, no-store' } })
  }
  const acceptLanguage = req.headers.get('accept-language')
  // The known public host alias points to the apex. The destination never comes from request headers.
  if (urlBase() === DEFAULT_BASE_URL && req.headers.get('host') === 'www.folgali.com' && /^(GET|HEAD)$/.test(req.method)) {
    const url = new URL(DEFAULT_BASE_URL)
    const localized = isReady(pathname.split('/')[1] ?? '') || NO_LANGUAGE.test(pathname)
    url.pathname = localized ? pathname : `/${pickLanguage(acceptLanguage)}${pathname === '/' ? '' : pathname}`
    url.search = req.nextUrl.search
    const redirect = NextResponse.redirect(url, localized ? 308 : 307)
    if (!localized) redirect.headers.set('Vary', 'Accept-Language')
    return redirect
  }
  const profile = profileFromAt(pathname, acceptLanguage)
  if (profile) {
    // a plain URL, not a NextURL clone: the clone would keep the trailing slash of `/@handle/`
    const url = new URL(req.nextUrl.href)
    url.pathname = profile
    const r = NextResponse.redirect(url, 308)
    r.headers.set('X-Robots-Tag', robotsHeader(routePolicy(profile, indexable())))
    if (/^\/(?:@|%40)/i.test(pathname)) {
      r.headers.set('Vary', 'Accept-Language')
      // An unlocalized profile alias is negotiated. Do not cache one language as permanently preferred.
      return NextResponse.redirect(url, { status: 307, headers: r.headers })
    }
    return r
  }
  const first = pathname.split('/')[1] ?? ''
  const retired = retiredGuide(pathname)
  if (retired) {
    // a guide taken off the site for good: the index of guides, permanently, so no page carries its old address in links
    const url = new URL(req.nextUrl.href)
    url.pathname = retired
    url.search = ''
    return NextResponse.redirect(url, 308)
  }
  let res: NextResponse
  if (NO_LANGUAGE.test(pathname)) {
    // the API, media and files for machines keep their own headers (the media routes send `default-src 'none'`), with no page policy
    res = NextResponse.next()
  } else if (isReady(first)) {
    if ((req.method === 'GET' || req.method === 'HEAD') && !hasSessionCookie(req)) {
      const wait = crawlBudget.waitSeconds(req.headers.get('user-agent') ?? '', performance.now())
      if (wait) return new NextResponse(null, { status: 429, headers: { 'Retry-After': String(wait), 'Cache-Control': 'private, no-store' } })
    }
    const read = primarySocialRead(pathname)
    if (read) {
      return askRelay(req, read).then((a) => localizedPage(req, pathname, first, a.missing, a.readable))
    }
    return localizedPage(req, pathname, first)
  } else {
    const url = req.nextUrl.clone()
    if (isLocale(first)) url.pathname = `/en${pathname.slice(first.length + 1)}`
    else url.pathname = `/${pickLanguage(acceptLanguage)}${pathname === '/' ? '' : pathname}`
    res = NextResponse.redirect(url, 307)
    if (!isLocale(first)) res.headers.set('Vary', 'Accept-Language')
  }
  res.headers.set('X-Robots-Tag', robotsHeader(routePolicy(pathname, indexable() && !hasSessionCookie(req))))
  if (/^\/[a-z]{2}\/configuracoes\/(beneficios|galeria|selos)\/?$/.test(pathname)) res.headers.set('Cache-Control', 'private, no-store')
  return res
}

export const config = {
  // 0.11.0 part 3: the upload of a video (up to 50 MB) stays out. A request the proxy sees has its body copied in memory and cut at
  // 10 MB (`proxyClientMaxBodySize`); src/app/api/person/video/[hash]/route.ts streams it to the relay instead
  matcher: ['/((?!_next/|api/person/video/).*)'],
}
