#!/usr/bin/env node
// Cross-check a nonempty sitemap with actual HTML, including response headers and reciprocal alternates.
// Usage: node scripts/check-sitemap.mjs http://127.0.0.1:3966
const base = new URL(process.argv[2] ?? 'http://127.0.0.1:3966')
const response = await fetch(new URL('/sitemap.xml', base), { redirect: 'manual' })
if (response.status !== 200) throw new Error('sitemap.xml: HTTP ' + response.status)
const xml = await response.text()
const urls = [...xml.matchAll(/<url>([\s\S]*?)<\/url>/g)].map(([, entry]) => ({
  loc: /<loc>(.*?)<\/loc>/.exec(entry)?.[1],
  alt: [...entry.matchAll(/hreflang="([^"]+)" href="([^"]+)"/g)].map(([, lang, href]) => [lang, href]),
}))
if (urls.length === 0 || urls.some(({ loc }) => !loc)) throw new Error('Sitemap vazio ou sem <loc>. Use o preview editorial habilitado.')
const sitemapOrigin = new URL(urls[0].loc).origin
const failures = []
const titles = new Map()
const descriptions = new Map()
const byLoc = new Map(urls.map((u) => [u.loc, u]))
if (byLoc.size !== urls.length) failures.push('O sitemap contém <loc> duplicado.')

const order = (entries) => entries.map(([lang, href]) => lang + '=' + href).sort().join('|')
const record = (map, key, loc) => {
  const language = new URL(loc).pathname.split('/')[1]
  const id = language + '|' + key
  map.set(id, [...(map.get(id) ?? []), loc])
}
const index = (robots) => /(?:^|,\s*)index(?:,|$)/i.test(robots) && !/\bnoindex\b/i.test(robots)
async function check({ loc, alt }) {
  const absolute = new URL(loc)
  const fail = (message) => failures.push(loc + ' ' + message)
  if (absolute.origin !== sitemapOrigin || absolute.search || absolute.hash) fail('a URL deve compartilhar a origem, sem parâmetros ou fragmento.')
  const target = new URL(base)
  target.pathname = absolute.pathname
  const r = await fetch(target, {
    redirect: 'manual',
    headers: { 'User-Agent': 'bingbot' },
    signal: AbortSignal.timeout(15000),
  })
  if (r.status !== 200) {
    fail('HTTP ' + r.status)
    return
  }
  const html = await r.text()
  const head = html.split('</head>', 1)[0]
  const canon = /<link rel="canonical" href="([^"]+)"/.exec(head)?.[1]
  if (canon !== loc) fail('canonical ' + canon)
  const robots = /<meta name="robots" content="([^"]+)"/.exec(head)?.[1] ?? ''
  if (!index(robots) || !index(r.headers.get('x-robots-tag') ?? '')) fail('diretivas de indexação em desacordo')
  const htmlAlternates = [...head.matchAll(/<link rel="alternate"([^>]*)>/g)]
    .map(([, attrs]) => [/hreflang="([^"]+)"/i.exec(attrs)?.[1], /href="([^"]+)"/.exec(attrs)?.[1]])
    .filter(([lang]) => lang)
  const map = new Map(alt)
  const htmlLang = /<html[^>]*\blang="([^"]+)"/.exec(html)?.[1]
  if (new Map(htmlAlternates).size !== htmlAlternates.length || order(htmlAlternates) !== order(alt)) fail('hreflang no HTML difere do sitemap')
  if (map.size !== alt.length || !map.get('x-default') || map.get(htmlLang) !== loc) fail('faltam auto-referência ou x-default, ou existe hreflang duplicado')
  for (const href of map.values()) {
    if (!byLoc.has(href) || order(byLoc.get(href).alt) !== order(alt)) fail('alternativa sem reciprocidade ' + href)
  }
  const title = /<title>(.*?)<\/title>/.exec(head)?.[1]
  const description = /<meta name="description" content="([^"]*)"/.exec(head)?.[1]
  if (title) record(titles, title, loc)
  else fail('sem título no head')
  if (description) record(descriptions, description, loc)
  else fail('sem descrição no head')
  if ([...html.matchAll(/<h1[ >]/g)].length !== 1) fail('esperava um h1')
  const ogUrl = /<meta property="og:url" content="([^"]+)"/.exec(head)?.[1]
  if (ogUrl !== loc || !/<meta property="og:image" content="https?:\/\/[^"]+"/.test(head)) fail('Open Graph incompleto ou com URL divergente')
}
const workers = 4
await Promise.all(Array.from({ length: workers }, (_, offset) => (async () => {
  for (let i = offset; i < urls.length; i += workers) {
    try { await check(urls[i]) } catch (error) { failures.push(urls[i].loc + ' ' + error.message) }
  }
})()))
for (const [type, map] of [['título', titles], ['descrição', descriptions]]) {
  for (const [key, locations] of map) if (locations.length > 1) failures.push(type + ' repetido ' + key + ' em ' + locations.join(', '))
}
console.log(urls.length + ' URLs conferidas no sitemap e no HTML.')
if (failures.length) {
  for (const failure of failures.slice(0, 60)) console.error(failure)
  console.error(failures.length + ' falha(s).')
  process.exitCode = 1
} else {
  console.log('HTTP 200, canonical, indexação, hreflang recíproco, título, descrição, h1 e Open Graph conferidos.')
}
