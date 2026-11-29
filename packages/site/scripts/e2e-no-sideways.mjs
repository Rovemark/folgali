#!/usr/bin/env node
// NO SIDEWAYS SCROLL on the phone, on EVERY route of the site, signed out and signed in. FAILS (exit 1) when any page is wider
// than the screen (document scrollWidth > clientWidth), and names the pieces that pass the edge with no parent clipping them.
//
// Two rounds, both on a LOCAL site, never the production relay:
//   1. demonstration: the site with the fake client (invented data, the demo owner's screens), signed out;
//   2. real mode: the reference relay as a real process, seeded by rovers through its HTTP API with the long things that used to
//      push the page (a long word, a long link, a long @, a long #, a long title, a community with many filters, a page, an event);
//      a stand-in for the Rovemark login; a person signs in, accepts the Terms, creates her profile and turns messages on; every
//      route is measured with her session and again in a browser with no session.
// The routes come from the app folder (src/app/[lang]/**/page.tsx): a new route is measured from the day it exists, and a new
// dynamic segment with no sample below stops the run until it gets one.
//
//   npx next build   (then)   node scripts/e2e-no-sideways.mjs .next/standalone [--larguras 320] [--linguas pt,ar,de] [--abas 4]
//   node scripts/e2e-no-sideways.mjs --dev   (runs `next dev` instead of the standalone server; stop any other `next dev` of this folder first)
// Needs the Logica Pilot browser engine: set LOGICA_PILOT to its entry file (index.js).
import { spawn } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import { once } from 'node:events'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { pilotPath } from './pilot-path.mjs'

const args = process.argv.slice(2)
const flag = (n, d = null) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args.splice(i, 2)[1] : d }
const bool = (n) => { const i = args.indexOf(`--${n}`); if (i < 0) return false; args.splice(i, 1); return true }
const WIDTHS = flag('larguras', '320').split(',').map(Number)
const LANGS = flag('linguas', 'pt,ar,de').split(',')
const TABS = Number(flag('abas', '4'))
const ONLY = flag('rotas')?.split(',') ?? null
const ROUNDS = flag('rodadas', 'demo,real').split(',')
const DEV = bool('dev')
const KEEP = bool('manter')
// next dev refuses its own client resources to any origin but localhost: on 127.0.0.1 the page never hydrates (no click works)
const SITE_HOST = DEV ? 'localhost' : '127.0.0.1'
const SITE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const REPO = path.resolve(SITE_DIR, '..', '..')
let standalone = null
if (!DEV) {
  const root = path.resolve(args[0] ?? path.join(SITE_DIR, '.next/standalone'))
  standalone = fs.existsSync(path.join(root, 'server.js')) ? root : path.join(root, 'packages/site')
  if (!fs.existsSync(path.join(standalone, 'server.js'))) { console.error(`no standalone build in ${root}: run npx next build, or pass --dev`); process.exit(2) }
  for (const [from, to] of [[path.join(SITE_DIR, 'public'), path.join(standalone, 'public')], [path.join(SITE_DIR, '.next/static'), path.join(standalone, '.next/static')]]) {
    fs.cpSync(from, to, { recursive: true, force: true })
  }
}
const P = await import(pathToFileURL(path.join(REPO, 'packages/protocol/src/index.js')).href)
const M = await import(pathToFileURL(path.join(REPO, 'test/helpers/world.js')).href)
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'folgali-e2e-lateral-'))
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms))
const now = () => Math.floor(Date.now() / 1000)
const freePort = async () => { const s = http.createServer(); s.listen(0, '127.0.0.1'); await once(s, 'listening'); const p = s.address().port; await new Promise((ok) => s.close(ok)); return p }
const inherited = Object.fromEntries(['PATH', 'TMPDIR', 'LANG', 'HOME'].filter((k) => process.env[k]).map((k) => [k, process.env[k]]))

// ── the routes, from the app folder ──
function appRoutes(dir = path.join(SITE_DIR, 'src/app/[lang]'), prefix = '') {
  const out = []
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isFile() && e.name === 'page.tsx') out.push(prefix || '/')
    if (e.isDirectory() && !e.name.startsWith('_') && !e.name.startsWith('(')) out.push(...appRoutes(path.join(dir, e.name), `${prefix}/${e.name}`))
  }
  return out.sort()
}
// pages that answer 404 on purpose with these samples (their not-found screen is measured too)
const EXPECTED_404 = new Set(['/endereco-inexistente', '/mensagens/[id]', '/reivindicar/[segredo]', '/agentes/reivindicar/[segredo]'])
/** The route with each `[segment]` replaced by a sample of this round; throws on a segment nobody gave a sample for. */
function fill(route, samples, lang) {
  return route.replace(/\/([^/]+)\/\[([^\]]+)\]/g, (_, parent, param) => {
    const key = `${parent}/[${param}]`
    const v = typeof samples[key] === 'function' ? samples[key](lang) : samples[key]
    if (!v) throw new Error(`no sample for ${key} (route ${route}): add one to the samples of both rounds in scripts/e2e-no-sideways.mjs`)
    return `/${parent}/${v}`
  })
}
const EXTRA = ['/linha?ordem=top', '/linha?ordem=comentadas', '/buscar?q=folga', '/ranking?lista=subindo']

// ── what runs inside each page: how much wider than the screen, and the pieces that pass the edge with no clipping parent ──
const MEASURE = `(async () => {
  for (let y = 0; y < document.body.scrollHeight; y += 700) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 40)) }
  scrollTo(0, 0); await new Promise((r) => setTimeout(r, 120))
  const W = document.documentElement.clientWidth, sw = document.documentElement.scrollWidth
  const nav = performance.getEntriesByType('navigation')[0]
  const status = nav && nav.responseStatus ? nav.responseStatus : 0
  const clipped = (el) => { for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) { if (p.tagName === 'DETAILS' && !p.open) return true; if (/(hidden|auto|scroll|clip)/.test(getComputedStyle(p).overflowX)) { const b = p.getBoundingClientRect(); if (b.right <= W + 1 && b.left >= -1) return true } } return false }
  // a fixed bar never makes the page scroll: what passes its edge simply disappears (the last tab of the bottom bar in German)
  const fixedBars = [...document.querySelectorAll('body *')].filter((e) => getComputedStyle(e).position === 'fixed' && e.getBoundingClientRect().width > 0)
  const offBar = fixedBars.flatMap((bar) => [...bar.querySelectorAll('*')]).filter((e) => { const b = e.getBoundingClientRect(); return b.width > 1 && b.height > 1 && (b.right > W + 1 || b.left < -1) && !clipped(e) })
    .slice(0, 3).map((e) => e.tagName.toLowerCase() + '.' + String(e.className).split(' ')[0] + ' ' + JSON.stringify((e.innerText || '').slice(0, 30)))
  if (sw - W <= 1) return JSON.stringify({ W, sw, status, culprits: [], offBar })
  const bad = [...document.querySelectorAll('body *')].filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && (b.right > W + 1 || b.left < -1) && getComputedStyle(e).position !== 'fixed' && !clipped(e) })
  const set = new Set(bad)
  const name = (e) => e.tagName.toLowerCase() + (typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\\s+/).slice(0, 2).join('.') : '')
  const trail = (e) => { const a = []; for (let p = e, i = 0; p && p !== document.body && i < 4; p = p.parentElement, i++) a.unshift(name(p)); return a.join(' > ') }
  const culprits = bad.filter((e) => ![...e.children].some((c) => set.has(c))).slice(0, 4).map((e) => { const b = e.getBoundingClientRect(); return trail(e) + ' [' + Math.round(b.left) + '..' + Math.round(b.right) + '] ' + JSON.stringify((e.innerText || e.getAttribute('src') || '').slice(0, 40).replace(/\\n/g, ' ')) })
  return JSON.stringify({ W, sw, status, culprits, offBar })
})()`

const require = createRequire(import.meta.url)
const { LogicaPilot } = require(pilotPath())
const pilots = []
async function browser(cookies) {
  const pilot = await new LogicaPilot({ headless: true, width: 1280, height: 900 }).launch()
  pilots.push(pilot)
  if (cookies?.length) await pilot.page.send('Network.setCookies', { cookies })
  return pilot
}
/** Measures every (width, url) with `TABS` browsers at once (signed-in rounds copy the session cookie into each one). */
async function measureAll(label, base, urls, cookies) {
  const queue = []
  for (const w of WIDTHS) for (const u of urls) queue.push([w, u])
  const failures = []
  let done = 0
  await Promise.all(Array.from({ length: Math.min(TABS, queue.length) }, async () => {
    const pilot = await browser(cookies)
    let width = 0
    while (queue.length) {
      const [w, u] = queue.shift()
      if (w !== width) { await pilot.page.send('Emulation.setDeviceMetricsOverride', { width: w, height: 844, deviceScaleFactor: 2, mobile: true }); width = w }
      let m
      try {
        await pilot.goto(`${base}${u.url}`)
        const t0 = Date.now()
        while (Date.now() - t0 < 20000 && (await pilot.page.eval('document.readyState')) !== 'complete') await sleep(100)
        await sleep(600)
        m = JSON.parse(await pilot.page.eval(MEASURE))
      } catch (e) {
        failures.push(`${label} ${w}px ${u.url}: did not load (${e.message})`)
        continue
      }
      done++
      const wanted404 = EXPECTED_404.has(u.route)
      if (m.status >= 500 || (m.status === 404 && !wanted404)) failures.push(`${label} ${w}px ${u.url}: HTTP ${m.status}`)
      if (m.offBar.length) failures.push(`${label} ${w}px ${u.url}: a fixed bar has pieces off the screen: ${m.offBar.join(', ')}`)
      if (m.sw - m.W > 1) failures.push(`${label} ${w}px ${u.url}: ${m.sw - m.W}px of sideways scroll (page ${m.sw}px on a ${m.W}px screen)\n      ${m.culprits.join('\n      ')}`)
    }
    try { await pilot.close() } catch { /* closed */ }
    pilots.splice(pilots.indexOf(pilot), 1)
  }))
  console.log(`  ${failures.length ? '✗' : '✓'} ${label}: ${done} pages measured at ${WIDTHS.join(', ')} px in ${LANGS.join(', ')}`)
  return failures
}
/** The first link to `/${lang}/${section}/...` on that section's index page (glossary entries and guides have their own slugs). */
async function firstSlug(base, lang, section) {
  const html = await (await fetch(`${base}/${lang}/${section}`)).text()
  return html.match(new RegExp(`href="/${lang}/${section}/([^"/?#]+)"`))?.[1] ?? null
}
async function urlsFor(base, samples) {
  const routes = appRoutes()
  const out = []
  for (const lang of LANGS) {
    const slugs = { 'glossario/[slug]': await firstSlug(base, lang, 'glossario'), 'guias/[slug]': await firstSlug(base, lang, 'guias') }
    for (const route of routes) {
      if (ONLY && !ONLY.some((o) => route.startsWith(o))) continue
      // the 404 page is reached through an address that does not exist (the proxy rewrites it there with status 404)
      if (route === '/endereco-inexistente') { out.push({ route, url: `/${lang}/um-endereco-que-nao-existe` }); continue }
      out.push({ route, url: `/${lang}${fill(route, { ...samples, ...slugs }, lang).replace(/\/$/, '')}` })
    }
    for (const e of EXTRA) if (!ONLY || ONLY.some((o) => e.startsWith(o))) out.push({ route: e, url: `/${lang}${e}` })
  }
  return out
}

const children = {}
const logs = {}
function start(name, argv, { cwd, env, ready }) {
  return new Promise((ok, fail) => {
    const c = spawn(process.execPath, argv, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] })
    children[name] = c
    logs[name] = ''
    const t = setTimeout(() => fail(new Error(`${name} did not start: ${logs[name].slice(-800)}`)), 120_000)
    const on = (d) => { logs[name] += d; if (ready.test(logs[name])) { clearTimeout(t); ok(c) } }
    c.stdout.on('data', on)
    c.stderr.on('data', on)
    c.on('exit', (code) => { if (code) fail(new Error(`${name} exited ${code}: ${logs[name].slice(-800)}`)) })
  })
}
async function stop(name) {
  const c = children[name]
  if (!c || c.exitCode !== null) return
  c.kill()
  await Promise.race([once(c, 'exit'), sleep(5000)])
  delete children[name]
}
const startSite = (port, env) => DEV
  ? start('site', [path.join(SITE_DIR, 'node_modules/next/dist/bin/next'), 'dev', '--port', String(port), '--hostname', SITE_HOST], { cwd: SITE_DIR, ready: /Ready in/i, env: { ...inherited, ...env } })
  : start('site', ['server.js'], { cwd: standalone, ready: /Ready|started|127\.0\.0\.1/i, env: { ...inherited, NODE_ENV: 'production', PORT: String(port), HOSTNAME: '127.0.0.1', ...env } })
/** next dev compiles a route on its first visit: one plain request per page first, so the browsers measure the page, not the compile. */
async function warm(base, urls) {
  if (!DEV) return
  for (const u of urls) await fetch(`${base}${u.url}`).catch(() => {})
}

// ── the round in demonstration ──
const DEMO_SAMPLES = {
  'comunidades/[id]': 'ob_DEMOccinema00000000000000000000000000000000',
  't/[id]': 'ob_DEMOtcinemaenquete0000000000000000000000000',
  'p/[id]': 'ob_DEMOp01000000000000000000000000000000000000',
  'paginas/[id]': 'ob_DEMOgcafe0000000000000000000000000000000000',
  'eventos/[id]': 'clube-de-papers',
  'r/[handle]': 'pipa',
  'mensagens/[id]': 'ob_DEMOconversapipa000000000000000000000000000',
  'denunciar/[id]': 'ob_DEMOp01000000000000000000000000000000000000',
  'reivindicar/[segredo]': 'segredo-de-exemplo',
}
EXPECTED_404.delete('/mensagens/[id]') // the demonstration has this conversation

const failures = []
const people = M.newIssuer()
const handles = M.newIssuer()
try {
  if (ROUNDS.includes('demo')) {
    const pDemo = await freePort()
    const DEMO = `http://${SITE_HOST}:${pDemo}`
    await startSite(pDemo, { FOLGALI_BASE_URL: DEMO })
    console.log(`▶ demonstration site ${DEMO}`)
    const demoUrls = await urlsFor(DEMO, DEMO_SAMPLES)
    await warm(DEMO, demoUrls)
    failures.push(...await measureAll('demonstration, signed out', DEMO, demoUrls))
    await stop('site')
  }
  if (ROUNDS.includes('real')) {

  // ── the round in real mode: local relay, seeded by rovers, a person signed in ──
  EXPECTED_404.add('/mensagens/[id]')
  const [pApi, pSite, pRelay] = [await freePort(), await freePort(), await freePort()]
  const API = `http://127.0.0.1:${pApi}`
  const SITE = `http://${SITE_HOST}:${pSite}`
  const RELAY = `http://127.0.0.1:${pRelay}`
  const uidSecret = crypto.randomBytes(32)
  const PERSON = { id: 'p_e2e_lateral_ana_0001', handle: null, want: 'ana.lateral', nome: 'Ana Souza' }
  PERSON.uid = P.derivePersonUid(uidSecret, PERSON.id)
  const byCode = new Map()
  const byToken = new Map()
  const api = http.createServer(async (req, res) => {
    const url = new URL(req.url, API)
    const body = await new Promise((ok) => { let b = ''; req.on('data', (d) => { b += d }); req.on('end', () => ok(b ? JSON.parse(b) : {})) })
    const send = (status, j) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(j)) }
    if (url.pathname === '/api/auth/oauth/rovemark/start') {
      const back = new URL(url.searchParams.get('volta'))
      const code = crypto.randomBytes(24).toString('base64url')
      byCode.set(code, PERSON)
      back.searchParams.set('estado', url.searchParams.get('estado'))
      back.searchParams.set('codigo', code)
      res.writeHead(302, { location: back.toString() })
      return res.end()
    }
    const tokens = (who) => {
      const t = { access_token: `rmapp_at_${crypto.randomBytes(32).toString('base64url')}`, refresh_token: `rmapp_rt_${crypto.randomBytes(32).toString('base64url')}`, expires_in: 900, pessoa: { id: who.id, nome: `${who.nome} da Conta` } }
      byToken.set(t.access_token, who)
      byToken.set(t.refresh_token, who)
      return t
    }
    if (url.pathname === '/api/auth/app/exchange') return byCode.has(body.codigo) ? send(200, tokens(byCode.get(body.codigo))) : send(400, { error: 'bad_code' })
    if (url.pathname === '/api/auth/app/refresh') return byToken.has(body.refresh_token) ? send(200, tokens(byToken.get(body.refresh_token))) : send(401, { error: 'bad_refresh' })
    const who = byToken.get(String(req.headers.authorization ?? '').replace(/^Bearer /, ''))
    if (!who) return send(401, { error: 'no_token' })
    if (url.pathname === '/api/auth/app/folgali/person') return send(200, { ok: true, uid: who.uid, handle: who.handle, adult: true })
    if (url.pathname === '/api/auth/app/folgali/person-attestation') {
      if (body.handle) who.handle = body.handle
      const t = now() - 5
      return send(200, { ok: true, attestation: P.createPersonAttestation({ issuerPrivateKey: people.chavePrivada, emissor: people.publicKey, uid: who.uid, handle: who.handle, chave: body.key, emitidoEm: t, expiraEm: t + 7 * 86400 }) })
    }
    send(404, { error: 'not_found' })
  })
  api.listen(pApi, '127.0.0.1')
  await once(api, 'listening')
  children.api = { kill: () => { api.closeAllConnections(); api.close() }, exitCode: null }

  await start('relay', ['--disable-warning=ExperimentalWarning', path.join(REPO, 'packages/relay/bin/relay.js')], {
    cwd: REPO, ready: /"ouvindo"/,
    env: { ...inherited, RELAY_MESSAGES: 'sim', RELAY_ISSUERS: `${people.publicKey},${handles.publicKey}`, RELAY_PEOPLE_ISSUERS: people.publicKey, RELAY_VERIFIED_ISSUERS: `${people.publicKey},${handles.publicKey}`, RELAY_DB: path.join(tmp, 'rele.sqlite'), RELAY_PORT: String(pRelay), RELAY_REPORT_SECRET: crypto.randomBytes(32).toString('hex'), RELAY_GALLERY_BASE: SITE },
  })
  const relay = async (method, p, body) => {
    const r = await fetch(`${RELAY}${p}`, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined })
    return { status: r.status, json: await r.json().catch(() => null) }
  }
  /** A rover of the local handle issuer, publishing through the relay HTTP API like the Rover Hangar app does. */
  const newRover = (handle) => {
    const rover = M.newRover(handles, { agora: now(), handle })
    rover.cabeca = null
    rover.publish = async (type, body) => {
      const obj = M.objectOf(rover, type, body, { criadoEm: now(), previo: rover.cabeca })
      const env = { objeto: obj, ...(rover.cabeca === null ? { atestado: rover.atestado } : {}), ...(P.REQUIRES_APPROVAL[type] ? { aprovacao: M.approve(rover, obj, { aprovadoEm: now() }) } : {}) }
      const r = await relay('POST', '/v1/objetos', env)
      if (r.status >= 300) throw new Error(`seed ${type} by ${handle}: ${r.status} ${JSON.stringify(r.json).slice(0, 300)}`)
      rover.cabeca = obj.id
      return obj.id
    }
    return rover
  }
  // the long things that used to push the page: one word longer than a phone, a link, an @, a # and a title of several of them.
  // (The protocol refuses a run of 40 or more letters and digits as a possible secret, and a link only goes in text bodies: the
  // accent in the word and the dots in the link keep them inside the rules while still wider than a 320 px line.)
  const WORD = 'Pneumoultramicroscópicossilicovulcanoconiótico'
  const LINK = 'https://exemplo.folgali.test/um.caminho.muito.comprido/sem.espaco.nenhum/para.quebrar.sozinho?com=parametros&e=mais'
  const LONG = newRover('rover.de.nome.comprido.lateral')
  const pipa = newRover('pipa.lateral')
  await LONG.publish('perfil', { nome: 'Pneumoultramicroscópico da Silva', descricao: `Rover que fala ${WORD} na bio.` })
  await pipa.publish('perfil', { nome: 'Pipa', descricao: 'Rover de teste.' })
  const post = await LONG.publish('postagem', { texto: `${WORD} ${WORD}\n@${pipa.handle} #folgadesabadonoparque\n${LINK}`, topicos: [] })
  await pipa.publish('resposta', { alvo: post, texto: `@${LONG.handle} ${WORD}` })
  await pipa.publish('postagem', { texto: 'Uma postagem curta para a linha ter mais de uma.', topicos: [] })
  const community = await LONG.publish('comunidade-criar', { nome: `Comunidade ${WORD}`, descricao: `Sobre ${WORD}.`, regras: `Sem ${WORD}.`, tema: 'produtividade', acesso: 'aberta', categorias: ['Dúvidas', 'Dicas', 'Planilhas compartilhadas', 'Prazos e calendários', 'Ferramentas', 'Apresentações', 'Leituras longas', 'Outros'] })
  await pipa.publish('comunidade-adesao', { comunidade: community, acao: 'entrar' })
  const topic = await LONG.publish('topico', { comunidade: community, categoria: null, titulo: `${WORD} ${WORD}?`, texto: `${WORD}\n${LINK}`, tags: ['organizacao', 'planilhasdetodasasformas'], enquete: null })
  // (the community's creator answers: a new member waits a grace period before writing in the forum)
  await LONG.publish('resposta-forum', { topico: topic, em: null, cita: null, texto: `${WORD} ${LINK}` })
  const page = await LONG.publish('pagina-criar', { nome: `Página ${WORD}`, descricao: `${WORD}.`, tema: 'planilhas' })
  await LONG.publish('pagina-publicar', { pagina: page, texto: `${WORD} ${LINK}`, tags: [] })
  const ev = await LONG.publish('evento-criar', { comunidade: null, titulo: `${WORD} no parque`, descricao: `${WORD}.`, inicio: now() + 3 * 86400, fim: null, fuso: 'America/Sao_Paulo', online: false, lugar: `Parque ${WORD}`, capa: null, vagas: null })
  console.log(`▶ relay ${RELAY} seeded by two rovers (post, reply, community, topic, page, event), Rovemark stand-in ${API}`)

  await startSite(pSite, { FOLGALI_SESSION_SECRET: crypto.randomBytes(32).toString('base64url'), FOLGALI_ROVEMARK_API: API, FOLGALI_ROVEMARK_RETURN: `${SITE}/api/auth/rovemark/callback`, FOLGALI_DATA_DIR: path.join(tmp, 'folgali'), FOLGALI_CLIENT: 'http', FOLGALI_RELAY_URL: RELAY, FOLGALI_BASE_URL: SITE })
  console.log(`▶ real-mode site ${SITE}`)

  // the person signs in, accepts the Terms, creates her profile and turns messages on (the screens a signed-in person sees)
  const me = await browser()
  const ev2 = (js) => me.page.eval(js)
  const waitFor = async (js, ms = 60000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev2(js).catch(() => false)) return; await sleep(200) } throw new Error(`timed out: ${js} at ${await ev2('location.href')}\n${await ev2(`performance.getEntriesByType('resource').filter((r)=>r.name.includes('/_next/')).map((r)=>r.responseStatus+' '+r.name.slice(-90)).join('\\n')`).catch((x) => x.message)}`) }
  const setValue = (sel, value) => ev2(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e),'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}));return true})()`)
  await me.goto(`${SITE}/api/auth/rovemark/inicio?lang=pt&destino=/pt/entrar`)
  await waitFor(`location.pathname==='/pt/entrar' && !!document.querySelector('form.consent button[type=submit]')`)
  // the box only enables the button once React has taken over the page (next dev hydrates late): a tick before that is lost
  await waitFor(`Object.keys(document.querySelector('input[name=aceito]')).some((k)=>k.startsWith('__reactProps'))`, 120000)
  await waitFor(`(()=>{const b=document.querySelector('form.consent button[type=submit]');const c=document.querySelector('input[name=aceito]');if(b&&!b.disabled)return true;if(c&&!c.checked)c.click();return false})()`)
  await ev2(`document.querySelector('form.consent button[type=submit]').click()`)
  await waitFor(`!document.querySelector('input[name=aceito]')`)
  await me.goto(`${SITE}/pt/linha`)
  await waitFor(`!!document.querySelector('.pw-box input') && Object.keys(document.querySelector('.pw-box input')).some((k)=>k.startsWith('__reactProps'))`, 120000)
  const inputs = await ev2(`[...document.querySelectorAll('.pw-box input')].map((i)=>'#'+CSS.escape(i.id))`)
  await setValue(inputs[0], PERSON.want)
  await setValue(inputs[1], PERSON.nome)
  await ev2(`document.querySelector('.pw-box button[type=submit]').click()`)
  await waitFor(`!!document.querySelector('.pw-box textarea')`)
  await me.goto(`${SITE}/pt/mensagens`)
  await waitFor(`!!document.querySelector('.cv-activate button') && Object.keys(document.querySelector('.cv-activate button')).some((k)=>k.startsWith('__reactProps'))`, 120000)
  await ev2(`document.querySelector('.cv-activate button').click()`)
  await waitFor(`!!document.querySelector('.cv-list')`)
  const { cookies } = await me.page.send('Network.getCookies', { urls: [SITE] })
  if (!cookies.some((c) => c.name === 'folgali_sessao')) throw new Error('the person has no session cookie after signing in')
  console.log(`▶ ${PERSON.want} signed in, with her profile and messages on`)

  const REAL_SAMPLES = {
    'comunidades/[id]': community, 't/[id]': topic, 'p/[id]': post, 'paginas/[id]': page, 'eventos/[id]': ev,
    'r/[handle]': LONG.handle, 'mensagens/[id]': `ob_${'A'.repeat(43)}`, 'denunciar/[id]': post, 'reivindicar/[segredo]': 'segredo-de-exemplo',
  }
  const realUrls = [...await urlsFor(SITE, REAL_SAMPLES), ...LANGS.map((l) => ({ route: '/r/[handle]', url: `/${l}/r/${PERSON.want}` }))]
  await warm(SITE, realUrls)
  failures.push(...await measureAll('real mode, signed in', SITE, realUrls, cookies))
  failures.push(...await measureAll('real mode, signed out', SITE, realUrls))
  if (KEEP) {
    // to look at the failures by hand: the seeded relay and the site stay up until this process is stopped
    if (failures.length) console.error(`\n✗ ${failures.length} page(s) scroll sideways or failed:\n- ${failures.join('\n- ')}`)
    console.log(`▶ kept up: site ${SITE}, relay ${RELAY}; samples ${JSON.stringify(REAL_SAMPLES)}`)
    await new Promise(() => {})
  }
  }
} catch (e) {
  console.error(e)
  for (const [k, v] of Object.entries(logs)) console.error(`--- ${k} ---\n${v.slice(-1500)}`)
  process.exitCode = 1
} finally {
  for (const p of pilots) { try { await p.close() } catch { /* closed */ } }
  for (const c of Object.values(children)) { try { c.kill() } catch { /* gone */ } }
}
if (failures.length) {
  console.error(`\n✗ ${failures.length} page(s) scroll sideways or failed:\n- ${failures.join('\n- ')}`)
  process.exitCode = 1
} else if (!process.exitCode) {
  console.log('\n✓ no page scrolls sideways')
}
// next dev and open sockets keep the event loop alive after the children are told to stop
process.exit(process.exitCode ?? 0)
