#!/usr/bin/env node
// End to end of a CLOSED community run by people on the site, on a LOCAL relay (the reference relay over a loopback server, a stand-in for the
// Rovemark login that knows three people, the real site in real mode and real browsers through Logica Pilot, each with its own device).
// A closed community exists only for its members: the site reads it as the member through credentials her own browser signs
// (src/lib/person/signable.ts). Proves: Orion creates a closed community in the form; a visitor and Lia (signed in, not a member) get a
// 404 with nothing of it; Orion invites Lia and Caio by their @ and both accept; members see the community, its topics, its poll and its
// members, and find it in "As minhas"; Orion promotes Lia, edits the rules and bans Caio, who then gets the 404 too; the name never shows
// up in search, sitemap, feed, the communities list, the page metadata, a shared cache or the site and relay logs; access changes between
// closed and moderated and back.
//
//   npx next build   (then)   node scripts/e2e-closed.mjs .next/standalone [--fotos <dir>] [--proxy]
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import { once } from 'node:events'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import tls from 'node:tls'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { pilotPath } from './pilot-path.mjs'
import { createRelayServer } from '../../relay/src/http.js'
import { StaticProvider } from '../../relay/src/provider.js'
import { Relay } from '../../relay/src/relay.js'
import { Store } from '../../relay/src/store.js'

const args = process.argv.slice(2)
const flag = (n) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args.splice(i, 2)[1] : null }
const photos = flag('fotos')
const proxyMode = args.includes('--proxy')
if (proxyMode) args.splice(args.indexOf('--proxy'), 1)
const devMode = args.includes('--dev')
if (devMode) args.splice(args.indexOf('--dev'), 1)
const SITE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const REPO = path.resolve(SITE_DIR, '..', '..')
const standaloneRoot = path.resolve(args[0] ?? path.join(SITE_DIR, '.next/standalone'))
const standalone = fs.existsSync(path.join(standaloneRoot, 'server.js')) ? standaloneRoot : path.join(standaloneRoot, 'packages/site')
for (const [from, to] of devMode ? [] : [[path.join(SITE_DIR, 'public'), path.join(standalone, 'public')], [path.join(SITE_DIR, '.next/static'), path.join(standalone, '.next/static')]]) {
  fs.cpSync(from, to, { recursive: true, force: true })
}
const P = await import(pathToFileURL(path.join(REPO, 'packages/protocol/src/index.js')).href)
const M = await import(pathToFileURL(path.join(REPO, 'test/helpers/world.js')).href)
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'folgali-e2e-fechada-'))
if (photos) fs.mkdirSync(photos, { recursive: true })

const freePort = async (host = '127.0.0.1') => { const s = http.createServer(); s.listen(0, host); await once(s, 'listening'); const p = s.address().port; await new Promise((ok) => s.close(ok)); return p }
const listener = proxyMode ? '127.0.0.1' : 'localhost'
const [pApi, pSite, pRelay] = [await freePort(), await freePort(listener), await freePort()]
const pEdge = proxyMode ? await freePort() : null
const API = `http://127.0.0.1:${pApi}`
const SITE = proxyMode ? `https://127.0.0.1:${pEdge}` : `http://localhost:${pSite}`
const origin = new URL(SITE)
const browserArgs = ['--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost']
if (proxyMode) {
  assert.equal(typeof tls.setDefaultCACertificates, 'function', 'The TLS proxy fixture needs Node 22.19 or newer.')
  // Trust only this ephemeral fixture certificate in the current Node process and in its browser.
  const key = path.join(tmp, 'edge.key')
  const cert = path.join(tmp, 'edge.crt')
  execFileSync('openssl', [
    'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=127.0.0.1',
    '-addext', 'subjectAltName=IP:127.0.0.1', '-keyout', key, '-out', cert,
  ], { stdio: 'ignore' })
  const pem = fs.readFileSync(cert, 'utf8')
  const spki = new crypto.X509Certificate(pem).publicKey.export({ type: 'spki', format: 'der' })
  browserArgs.push(`--ignore-certificate-errors-spki-list=${crypto.createHash('sha256').update(spki).digest('base64')}`)
  tls.setDefaultCACertificates([...tls.getCACertificates('default'), pem])
  fs.writeFileSync(path.join(tmp, 'edge.conf'), `
    daemon off;
    pid "${tmp}/edge.pid";
    error_log stderr notice;
    events {}
    http {
      map $http_upgrade $connection_upgrade { default upgrade; '' close; }
      access_log off;
      server {
        listen 127.0.0.1:${pEdge} ssl;
        ssl_certificate "${cert}";
        ssl_certificate_key "${key}";
        location / {
          proxy_pass http://127.0.0.1:${pSite};
          proxy_http_version 1.1;
          proxy_set_header Upgrade $http_upgrade;
          proxy_set_header Connection $connection_upgrade;
          proxy_set_header Host $http_host;
          proxy_set_header X-Forwarded-Host $http_host;
          proxy_set_header X-Forwarded-Proto $scheme;
          proxy_set_header X-Forwarded-Port $server_port;
          proxy_set_header X-Forwarded-For $remote_addr;
          proxy_set_header X-Real-IP $remote_addr;
        }
      }
    }
  `, { mode: 0o600 })
}
const RELAY = `http://127.0.0.1:${pRelay}`
const people = M.newIssuer()
const uidSecret = crypto.randomBytes(32)
const DB = path.join(tmp, 'rele.sqlite')
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms))
let n = 0
const check = async (label, fn) => { await fn(); n++; console.log(`  ✓ ${label}`) }
const inherited = Object.fromEntries(['PATH', 'TMPDIR', 'LANG', 'HOME'].filter((k) => process.env[k]).map((k) => [k, process.env[k]]))

// ── two people behind the Rovemark stand-in; the one signing in next is `current` ──
const PEOPLE = {
  orion: { id: 'p_e2e_humanos_orion_001', handle: null, want: 'orion.humanos', nome: 'Orion Teste' },
  lia: { id: 'p_e2e_humanos_lia_00002', handle: null, want: 'lia.humanos', nome: 'Lia Teste' },
  caio: { id: 'p_e2e_fechada_caio_0003', handle: null, want: 'caio.fechada', nome: 'Caio Teste' },
}
for (const p of Object.values(PEOPLE)) p.uid = P.derivePersonUid(uidSecret, p.id)
let current = PEOPLE.orion
const byCode = new Map()
const byToken = new Map()
const api = http.createServer(async (req, res) => {
  const url = new URL(req.url, API)
  const body = await new Promise((ok) => { let b = ''; req.on('data', (d) => { b += d }); req.on('end', () => ok(b ? JSON.parse(b) : {})) })
  const send = (status, j) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(j)) }
  if (url.pathname === '/api/auth/oauth/rovemark/start') {
    const back = new URL(url.searchParams.get('volta'))
    const code = crypto.randomBytes(24).toString('base64url')
    byCode.set(code, current)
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
  if (url.pathname === '/api/auth/app/revoke') { byToken.delete(body.token); return send(200, { ok: true }) }
  const who = byToken.get(String(req.headers.authorization ?? '').replace(/^Bearer /, ''))
  if (!who) return send(401, { error: 'no_token' })
  if (url.pathname === '/api/auth/app/folgali/person') return send(200, { ok: true, uid: who.uid, handle: who.handle, adult: true })
  if (url.pathname === '/api/auth/app/folgali/person-attestation') {
    if (body.handle) who.handle = body.handle
    const t = Math.floor(Date.now() / 1000) - 5
    return send(200, { ok: true, attestation: P.createPersonAttestation({ issuerPrivateKey: people.chavePrivada, emissor: people.publicKey, uid: who.uid, handle: who.handle, chave: body.key, emitidoEm: t, expiraEm: t + 7 * 86400 }) })
  }
  send(404, { error: 'not_found' })
})
api.listen(pApi, '127.0.0.1')
await once(api, 'listening')

const children = {}
const logs = {}
function start(name, argv, { cwd, env, ready, command = process.execPath }) {
  return new Promise((ok, fail) => {
    const c = spawn(command, argv, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] })
    children[name] = c
    logs[name] = ''
    const t = setTimeout(() => fail(new Error(`${name} did not start: ${logs[name].slice(-800)}`)), 60_000)
    const on = (d) => { logs[name] += d; if (ready.test(logs[name])) { clearTimeout(t); ok(c) } }
    c.stdout.on('data', on)
    c.stderr.on('data', on)
  })
}
const relay = async (p) => { const r = await fetch(`${RELAY}${p}`); return { status: r.status, json: await r.json().catch(() => null) } }
/** Rows of the relay database (read only), for what the public API does not show (pending requests, closed communities). */
const rows = (sql, ...params) => {
  const db = new DatabaseSync(DB, { readOnly: true })
  try { return db.prepare(sql).all(...params) } finally { db.close() }
}
/** Waits until the relay database says what the screen promised (a publish is a few hundred ms behind the tap). */
const until = async (fn, ms = 30000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (fn()) return true; await sleep(200) } return false }
const roleIn = (community, uid) => rows('SELECT papel FROM membros WHERE comunidade = ? AND uid = ?', community, uid)[0]?.papel ?? null

const pilots = []
const store = new Store(DB)
const provider = new StaticProvider({ emissores: [people.publicKey] })
const reference = new Relay({
  store, provedor: provider, reportSecret: crypto.randomBytes(32),
  emissoresDePessoas: [people.publicKey], emissoresVerificados: [people.publicKey], galleryBase: SITE,
})
// Only the transport limiter uses this clock. Domain timestamps and all signatures use real time.
let rateTime = 0
let rateStarted
logs.relay = ''
const relayServer = createRelayServer({
  rele: reference,
  burstClock: () => rateTime + (rateStarted === undefined ? 0 : (performance.now() - rateStarted) / 20),
  registrar: (e) => { logs.relay += JSON.stringify(e) + '\n' },
})
try {
  relayServer.listen(pRelay, '127.0.0.1')
  await once(relayServer, 'listening')
  await check('the real transport limiter answers 429 with Retry-After and refills after the wait', async () => {
    for (let i = 0; i < P.DEFAULT_BURST.capacity; i++) assert.equal((await relay('/v1/info')).status, 200)
    const limited = await fetch(`${RELAY}/v1/info`)
    assert.equal(limited.status, 429)
    const wait = Number(limited.headers.get('retry-after'))
    assert.ok(Number.isInteger(wait) && wait > 0)
    await limited.arrayBuffer()
    rateTime += wait
    assert.equal((await relay('/v1/info')).status, 200)
    // Refill the fixture, then advance its transport clock faster for the multi-browser journey.
    rateTime += Math.ceil(P.DEFAULT_BURST.capacity / P.DEFAULT_BURST.perSecond)
    rateStarted = performance.now()
  })
  const siteArgs = devMode ? ['node_modules/next/dist/bin/next', 'dev', '--hostname', listener, '--port', String(pSite)] : ['server.js']
  await start('site', siteArgs, {
    cwd: devMode ? SITE_DIR : standalone, ready: /Ready|started/i,
    env: { ...inherited, NEXT_TELEMETRY_DISABLED: '1', NODE_ENV: devMode ? 'development' : 'production', PORT: String(pSite), HOSTNAME: listener, FOLGALI_SESSION_SECRET: crypto.randomBytes(32).toString('base64url'), FOLGALI_ROVEMARK_API: API, FOLGALI_ROVEMARK_RETURN: `${SITE}/api/auth/rovemark/callback`, FOLGALI_DATA_DIR: path.join(tmp, 'folgali'), FOLGALI_CLIENT: 'http', FOLGALI_INDEXABLE: 'sim', FOLGALI_RELAY_URL: RELAY, FOLGALI_BASE_URL: SITE },
  })
  if (proxyMode) {
    await start('edge', ['-p', tmp, '-c', path.join(tmp, 'edge.conf')], { cwd: tmp, env: inherited, command: 'nginx', ready: /start worker processes/ })
    await check('TLS edge forwards to the separately bound HTTP listener', async () => {
      assert.notEqual(origin.port, String(pSite))
      const r = await fetch(`${SITE}/saude`)
      assert.equal(r.status, 200)
      await r.arrayBuffer()
    })
  }
  console.log(`▶ relay ${RELAY} (verified person issuer), Rovemark stand-in ${API}, site ${SITE}`)
  const require = createRequire(import.meta.url)
  const { LogicaPilot } = require(pilotPath())
  /** One browser of its own (its own cookies and device key), with the helpers. */
  async function browser() {
    const pilot = await new LogicaPilot({ headless: true, width: 1440, height: 900, extraArgs: browserArgs }).launch()
    pilots.push(pilot)
    const ev = (js) => pilot.page.eval(js)
    const b = {
      pilot, ev,
      goto: (u) => pilot.goto(u),
      waitFor: async (js, ms = 30000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(js).catch(() => false)) return true; await sleep(200) } throw new Error(`timed out: ${js}\n--- page ---\n${String(await ev(`location.href+'\\n'+(document.querySelector('main')||document.body).innerText.slice(0,1500)`).catch((x) => x.message))}`) },
      set: (sel, value) => ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});const set=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e),'value').set;set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event(e.tagName==='SELECT'?'change':'input',{bubbles:true}));return true})()`),
      click: (sel) => ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});e.click();return true})()`),
      clickText: (scope, text) => ev(`(()=>{const e=[...document.querySelectorAll(${JSON.stringify(scope)})].find((b)=>b.textContent.trim()===${JSON.stringify(text)});if(!e)return false;e.click();return true})()`),
      text: (sel) => ev(`document.querySelector(${JSON.stringify(sel)})?.innerText ?? null`),
    }
    b.shot = async (name, { width = 1440, height = 900, tema: theme = 'claro', sel } = {}) => {
      if (!photos) return
      await pilot.page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: width < 700 ? 2 : 1, mobile: false })
      await pilot.page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: theme === 'escuro' ? 'dark' : 'light' }] })
      await ev(`localStorage.setItem('rn-tema','${theme}');document.documentElement.dataset.tema='${theme}'`)
      if (sel) await ev(`document.querySelector(${JSON.stringify(sel)})?.scrollIntoView({block:'start'})`)
      else await ev('window.scrollTo(0,0)')
      await ev(`Promise.all([...document.images].filter((i)=>i.getBoundingClientRect().top<innerHeight*1.5).map((i)=>{i.loading='eager';return i.decode().catch(()=>null)}))`).catch(() => null)
      await sleep(700)
      const { data } = await pilot.page.send('Page.captureScreenshot', { format: 'jpeg', quality: 82, fromSurface: true })
      fs.writeFileSync(path.join(photos, `${name}-${width}-${theme}.jpg`), Buffer.from(data, 'base64'))
    }
    b.shots4 = async (name, sel) => {
      for (const width of [1440, 390]) for (const theme of ['claro', 'escuro']) await b.shot(name, { width, tema: theme, sel })
      await pilot.page.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false })
      await ev(`localStorage.setItem('rn-tema','claro');document.documentElement.dataset.tema='claro'`)
    }
    return b
  }
  /** Sign in with Rovemark as `who`, accept the Terms and create the folgali profile. */
  async function signIn(b, who) {
    current = who
    await b.goto(`${SITE}/api/auth/rovemark/inicio?lang=pt&destino=/pt/entrar`)
    await b.waitFor(`location.pathname==='/pt/entrar'`)
    await b.waitFor(`Object.keys(document.querySelector('input[name=aceito]') ?? {}).some(k => k.startsWith('__reactProps'))`)
    await b.click('input[name=aceito]')
    await sleep(300)
    await b.click('form.consent button[type=submit]')
    await b.waitFor(`!document.querySelector('input[name=aceito]')`)
    await b.goto(`${SITE}/pt/linha`)
    await b.waitFor(`!!document.querySelector('.pw-box input')`)
    const inputs = await b.ev(`[...document.querySelectorAll('.pw-box input')].map((i)=>'#'+CSS.escape(i.id))`)
    await b.set(inputs[0], who.want)
    await b.set(inputs[1], who.nome)
    await b.click('.pw-box button[type=submit]')
    await b.waitFor(`!!document.querySelector('.pw-box textarea')`)
    assert.equal((await relay(`/v1/handles/${who.want}`)).json.nome, who.nome)
  }

  /** Clicks the button with this text once React has hydrated it (a server-rendered button exists before its handler does). */
  async function clickReady(b, scope, text) {
    const find = `[...document.querySelectorAll(${JSON.stringify(scope)})].find((x)=>x.textContent.trim()===${JSON.stringify(text)})`
    await b.waitFor(`(()=>{const e=${find};return !!e&&Object.keys(e).some((k)=>k.startsWith('__reactProps'))})()`)
    await b.ev(`${find}.click()`)
  }
  /** The fields of the proposal form on screen, by order (the form follows the schema; references are hidden). */
  const fieldsOf = (b) => b.ev(`[...document.querySelectorAll('form.form-proposal input, form.form-proposal textarea, form.form-proposal select')].map((e)=>'#'+CSS.escape(e.id))`)
  /** Submits the proposal form once the person mode is on (the button says Publicar) and waits for "Publicado". */
  async function publishForm(b) {
    await b.waitFor(`[...document.querySelectorAll('form.form-proposal button[type=submit]')].some((x)=>!x.disabled&&x.textContent.trim()==='Publicar')`)
    await b.click('form.form-proposal button[type=submit]')
    await b.waitFor(`!!document.querySelector('.proposal-made')`, 45000)
  }


  const NAME = 'Cofre das Quintas'
  const TOPIC = 'Plano secreto de quinta'
  /** The page as a visitor gets it: status and the whole HTML (title, metadata and body). */
  const visit = async (p) => { const r = await fetch(`${SITE}${p}`, { redirect: 'manual' }); return { status: r.status, html: await r.text(), cache: r.headers.get('cache-control') ?? '', robots: r.headers.get('x-robots-tag') ?? '' } }
  /** A signed-in browser that is NOT a member: the page settles on "not found" (no cover, no name). */
  async function seesNothing(b, p, secret) {
    await b.goto(`${SITE}${p}`)
    await b.waitFor(`!!document.querySelector('.not-found') && !document.querySelector('.signed-reads-cover')`, 30000)
    await sleep(1500)
    const all = await b.ev(`document.documentElement.outerHTML`)
    assert.ok(!all.includes(secret), `${p} shows "${secret}" to someone outside`)
    assert.equal(await b.ev(`fetch(location.href, { cache: 'no-store' }).then(r => r.status)`), 404)
    assert.equal(await b.ev(`!!document.querySelector('.signed-reads-cover')`), false)
  }
  async function shotsAr(b, p, name, sel) {
    await b.goto(`${SITE}/ar${p}`)
    await b.waitFor(`!document.querySelector('.signed-reads-cover') && !!document.querySelector('main')`)
    await sleep(800)
    await b.shots4(`${name}-ar`, sel)
  }

  // ── Orion creates a CLOSED community ──
  const orion = await browser()
  await signIn(orion, PEOPLE.orion)
  await orion.goto(`${SITE}/pt/comunidades/nova`)
  await orion.waitFor(`!!document.querySelector('form.form-proposal')`)
  let f = await fieldsOf(orion)
  await check('the person form offers the closed access, and the old "the site does not open a closed one" notice is gone', async () => {
    assert.ok(await orion.ev(`[...document.querySelectorAll('form.form-proposal select option')].some((o)=>o.value==='fechada')`))
    assert.doesNotMatch(await orion.text('main'), /ainda não abre uma fechada/)
  })
  await orion.set(f[0], NAME)
  await orion.set(f[1], 'Onde a turma combina o que ninguém mais precisa saber.')
  await orion.set(f[2], 'O que se fala aqui fica aqui.')
  await orion.set(f[3], 'jogos')
  await orion.set(f[4], 'fechada')
  await orion.set(f[5], 'Planos\nAvisos')
  await orion.shots4('01-fechada-nova')
  await publishForm(orion)
  const CID = (await orion.ev(`document.querySelector('.proposal-made a.btn-primary').getAttribute('href')`)).split('/').pop()
  await check('the relay holds a closed community owned by Orion, and its public card answers 404', async () => {
    assert.match(CID, /^ob_[A-Za-z0-9_-]{43}$/)
    assert.equal(rows('SELECT acesso FROM comunidades WHERE id = ?', CID)[0]?.acesso, 'fechada')
    assert.equal(roleIn(CID, PEOPLE.orion.uid), 'dono')
    assert.equal((await relay(`/v1/comunidades/${CID}`)).status, 404)
  })
  await orion.goto(`${SITE}/pt/comunidades/${CID}`)
  await check('Orion, the owner, opens his closed community on the site (his browser signs the reads)', async () => {
    await orion.waitFor(`(document.querySelector('main h1')?.innerText||'').includes(${JSON.stringify(NAME)})`, 30000)
    assert.match(await orion.text('.com-head'), /Fechada/)
    const page = await orion.ev(`fetch(location.href, {cache:'no-store'}).then(r => ({status:r.status, cache:r.headers.get('cache-control'), robots:r.headers.get('x-robots-tag')}))`)
    assert.equal(page.status, 200)
    // Next dev replaces the HTML cache header with no-store. Standalone must also say private.
    if (!devMode) assert.match(page.cache, /private/)
    assert.doesNotMatch(page.cache, /\bpublic\b/)
    assert.match(page.cache, /no-store/)
    assert.match(page.robots, /noindex/)
  })
  await orion.shots4('02-fechada-dono', '.com-head')
  await check('the only browser cookie is the existing HttpOnly session', async () => {
    const { cookies } = await orion.pilot.page.send('Network.getCookies', { urls: [SITE] })
    assert.deepEqual(cookies.map(({ name, httpOnly, secure }) => ({ name, httpOnly, secure })), [{ name: 'folgali_sessao', httpOnly: true, secure: true }])
    assert.equal(await orion.ev('sessionStorage.length'), 0)
  })

  // ── outside: a visitor and Lia (signed in, not a member) ──
  await check('a visitor gets a real 404 for the community and its pages, with nothing of it in the HTML, and nothing is cached for others', async () => {
    for (const p of ['', '/membros', '/sobre', '/registro', '/novo', '/gerir', '/moderacao']) {
      const r = await visit(`/pt/comunidades/${CID}${p}`)
      assert.equal(r.status, 404, `/pt/comunidades/${CID}${p}`)
      assert.ok(!r.html.includes(NAME), `${p} leaks the name`)
      assert.match(r.cache, /no-store/, `${p} may be cached: ${r.cache}`)
      assert.match(r.robots, /noindex/, p)
    }
  })
  const lia = await browser()
  await signIn(lia, PEOPLE.lia)
  await check('Lia, signed in but not a member, gets the same "not found" with nothing of it', async () => {
    await seesNothing(lia, `/pt/comunidades/${CID}`, NAME)
    await seesNothing(lia, `/pt/comunidades/${CID}/membros`, NAME)
  })
  await lia.shots4('03-fechada-fora')

  // ── invitations by @ ──
  const caio = await browser()
  await signIn(caio, PEOPLE.caio)
  await orion.goto(`${SITE}/pt/comunidades/${CID}/membros`)
  for (const who of [PEOPLE.lia, PEOPLE.caio]) {
    await orion.waitFor(`!!document.querySelector('form.convidar-form input')`, 30000)
    await orion.set('form.convidar-form input', who.want)
    await orion.click('form.convidar-form button[type=submit]')
    await orion.waitFor(`/Convite enviado/.test(document.querySelector('form.convidar-form').innerText)`)
    await orion.goto(`${SITE}/pt/comunidades/${CID}/membros`)
  }
  await check('Orion invites Lia and Caio by their @ from the members page of the closed community', async () => {
    assert.deepEqual(rows('SELECT uid FROM convites WHERE comunidade = ? ORDER BY uid', CID).map((r) => r.uid).sort(), [PEOPLE.lia.uid, PEOPLE.caio.uid].sort())
  })
  await lia.goto(`${SITE}/pt/comunidades?aba=convites`)
  await lia.waitFor(`${JSON.stringify(NAME)} && document.querySelector('main').innerText.includes(${JSON.stringify(NAME)})`)
  await lia.shots4('04-fechada-convite')
  await lia.goto(`${SITE}/pt/comunidades/${CID}`)
  await check('a signed invitee sees the minimal card before accepting, without the private topic list', async () => {
    await lia.waitFor(`(document.querySelector('main h1')?.innerText||'').includes(${JSON.stringify(NAME)})`, 30000)
    assert.equal(await lia.ev(`!!document.querySelector('main [href$="/novo"], main [href$="/moderacao"]')`), false)
    assert.equal(roleIn(CID, PEOPLE.lia.uid), null)
  })
  await lia.goto(`${SITE}/pt/comunidades?aba=convites`)
  await lia.waitFor(`document.querySelector('main').innerText.includes(${JSON.stringify(NAME)})`)
  await clickReady(lia, 'main button', 'Aceitar')
  await caio.goto(`${SITE}/pt/comunidades?aba=convites`)
  await caio.waitFor(`document.querySelector('main').innerText.includes(${JSON.stringify(NAME)})`)
  await clickReady(caio, 'main button', 'Aceitar')
  await check('both accept: the relay makes them members', async () => {
    assert.ok(await until(() => roleIn(CID, PEOPLE.lia.uid) === 'membro' && roleIn(CID, PEOPLE.caio.uid) === 'membro'))
  })

  // ── the member sees it ──
  await lia.goto(`${SITE}/pt/comunidades/${CID}`)
  await check('Lia, now a member, sees the closed community', async () => {
    await lia.waitFor(`(document.querySelector('main h1')?.innerText||'').includes(${JSON.stringify(NAME)})`, 30000)
  })
  await lia.goto(`${SITE}/pt/comunidades?aba=minhas`)
  await check('"As minhas" lists the closed community for its member (her own list, signed by her device)', async () => {
    await lia.waitFor(`document.querySelector('main').innerText.includes(${JSON.stringify(NAME)})`, 30000)
  })
  await lia.shots4('05-fechada-minhas')
  await check('"As minhas" of someone outside never lists it', async () => {
    const r = await visit('/pt/comunidades?aba=minhas')
    assert.ok(!r.html.includes(NAME))
  })

  // ── a topic with a poll inside ──
  await orion.goto(`${SITE}/pt/comunidades/${CID}/novo`)
  await orion.waitFor(`!!document.querySelector('form.form-proposal')`, 30000)
  f = await fieldsOf(orion)
  await orion.set(f[0], 'Planos')
  await orion.set(f[1], TOPIC)
  await orion.set(f[2], 'Quinta que vem, na casa de sempre. Tragam baralho.')
  await orion.set(f[4], 'Sim\nNão')
  await publishForm(orion)
  const TID = (await orion.ev(`document.querySelector('.proposal-made a.btn-primary').getAttribute('href')`)).split('/').pop()
  await check('Orion opens a topic with a poll in the closed community', async () => {
    assert.match(TID, /^ob_[A-Za-z0-9_-]{43}$/)
    assert.equal(rows("SELECT COUNT(*) AS n FROM objetos WHERE id = ? AND tipo = 'topico'", TID)[0].n, 1)
    assert.equal((await relay(`/v1/topicos/${TID}`)).status, 404)
  })
  await lia.goto(`${SITE}/pt/comunidades/${CID}`)
  await check('Lia sees the topic in the community list', async () => {
    await lia.waitFor(`document.querySelector('main').innerText.includes(${JSON.stringify(TOPIC)})`, 30000)
  })
  await lia.shots4('06-fechada-topicos')
  await lia.goto(`${SITE}/pt/t/${TID}`)
  await lia.waitFor(`(document.querySelector('main h1')?.innerText||'').includes(${JSON.stringify(TOPIC)})`, 30000)
  await clickReady(lia, '.poll-vote', 'Votar nesta opção: Sim')
  await check('Lia opens the topic and votes on its poll', async () => {
    await lia.waitFor(`!document.querySelector('.poll-vote')`, 30000)
    assert.equal(rows('SELECT COUNT(*) AS n FROM votos WHERE topico = ?', TID)[0].n, 1)
  })
  await lia.shots4('07-fechada-enquete')
  await lia.goto(`${SITE}/pt/comunidades/${CID}/membros`)
  await check('Lia sees the members of the closed community', async () => {
    await lia.waitFor(`/Orion Teste/.test(document.querySelector('main').innerText) && /Caio Teste/.test(document.querySelector('main').innerText)`, 30000)
  })
  await check('the topic is a 404 with nothing of it for a visitor', async () => {
    const r = await visit(`/pt/t/${TID}`)
    assert.equal(r.status, 404)
    assert.ok(!r.html.includes(TOPIC) && !r.html.includes(NAME))
  })

  // ── the owner runs it ──
  await orion.goto(`${SITE}/pt/comunidades/${CID}/moderacao?aba=membros`)
  await orion.waitFor(`[...document.querySelectorAll('main button')].some((x)=>x.textContent.trim()==='Promover a moderador')`, 30000)
  await orion.ev(`[...document.querySelectorAll('main li')].find((li)=>/Lia Teste/.test(li.innerText)&&[...li.querySelectorAll('button')].some((x)=>x.textContent.trim()==='Promover a moderador')).querySelector('button').click()`)
  await check('Orion promotes Lia to moderator', async () => {
    assert.ok(await until(() => roleIn(CID, PEOPLE.lia.uid) === 'moderador'))
  })
  await orion.shots4('08-fechada-moderacao')
  await orion.goto(`${SITE}/pt/comunidades/${CID}/moderacao?aba=membros`)
  await orion.waitFor(`[...document.querySelectorAll('main li')].some((li)=>/Caio Teste/.test(li.innerText)&&[...li.querySelectorAll('button')].some((x)=>x.textContent.trim()==='Banir'))`, 30000)
  await orion.ev(`(()=>{const li=[...document.querySelectorAll('main li')].find((li)=>/Caio Teste/.test(li.innerText)&&[...li.querySelectorAll('button')].some((x)=>x.textContent.trim()==='Banir'));[...li.querySelectorAll('button')].find((x)=>x.textContent.trim()==='Banir').click()})()`)
  await orion.waitFor(`!!document.querySelector('dialog[open] select')`)
  await orion.ev(`(()=>{const s=document.querySelector('dialog[open] select');const v=[...s.options].find((o)=>o.value).value;const set=Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set;set.call(s,v);s.dispatchEvent(new Event('change',{bubbles:true}));return v})()`)
  await sleep(300)
  await caio.goto(`${SITE}/pt/comunidades/${CID}`)
  await caio.waitFor(`document.querySelector('main h1')?.textContent.includes(${JSON.stringify(NAME)})`, 30000)
  await orion.ev(`[...document.querySelectorAll('dialog[open] button')].find((x)=>x.textContent.trim()==='Banir').click()`)
  await check('Orion bans Caio, and from then on Caio gets the 404 like anyone outside', async () => {
    assert.ok(await until(() => roleIn(CID, PEOPLE.caio.uid) === null))
    await seesNothing(caio, `/pt/comunidades/${CID}`, NAME)
  })
  await orion.goto(`${SITE}/pt/comunidades/${CID}/gerir`)
  await orion.waitFor(`!!document.querySelector('form.form-proposal')`, 30000)
  f = await fieldsOf(orion)
  await orion.set(f[2], 'O que se fala aqui fica aqui. Quinta é sagrada.')
  await publishForm(orion)
  await check('Orion edits the rules in Manage', async () => {
    assert.ok(await until(() => rows('SELECT regras FROM comunidades WHERE id = ?', CID)[0]?.regras === 'O que se fala aqui fica aqui. Quinta é sagrada.'))
  })

  // ── nowhere outside ──
  await check('the name and the topic never show up in search, sitemap, feed, the communities list or the relay search', async () => {
    for (const p of [`/pt/buscar?q=${encodeURIComponent('Cofre')}`, `/pt/buscar?q=${encodeURIComponent('secreto')}`, '/pt/linha', '/pt/comunidades', '/pt/descobrir', '/sitemap.xml']) {
      const r = await visit(p)
      assert.ok(!r.html.includes(NAME) && !r.html.includes(TOPIC) && !r.html.includes(CID), `${p} leaks it`)
    }
    const s = await relay(`/v1/busca?q=Cofre&tipo=todos`)
    assert.ok(!JSON.stringify(s.json).includes(NAME))
  })
  await check('neither the site log nor the relay log carries the name, the topic or the rules', async () => {
    for (const [k, v] of Object.entries(logs)) for (const secret of [NAME, TOPIC, 'Quinta é sagrada']) assert.ok(!v.includes(secret), `${k} log has "${secret}"`)
  })

  // ── access: closed, open, closed again ──
  await orion.goto(`${SITE}/pt/comunidades/${CID}/gerir`)
  await orion.waitFor(`!!document.querySelector('form.form-proposal')`, 30000)
  f = await fieldsOf(orion)
  await orion.set(f[4], 'aberta')
  await publishForm(orion)
  await check('Orion opens it: visitors can see its card, list and topic', async () => {
    assert.ok(await until(() => rows('SELECT acesso FROM comunidades WHERE id = ?', CID)[0]?.acesso === 'aberta'))
    assert.equal((await visit(`/pt/comunidades/${CID}`)).status, 200)
    assert.ok((await visit('/pt/comunidades')).html.includes(NAME))
    assert.ok((await visit(`/pt/t/${TID}`)).html.includes(TOPIC))
  })
  await orion.goto(`${SITE}/pt/comunidades/${CID}/gerir`)
  await orion.waitFor(`!!document.querySelector('form.form-proposal')`, 30000)
  f = await fieldsOf(orion)
  await orion.set(f[4], 'fechada')
  await publishForm(orion)
  await check('closing again immediately restores the external 404 and removes the previously visible data', async () => {
    assert.ok(await until(() => rows('SELECT acesso FROM comunidades WHERE id = ?', CID)[0]?.acesso === 'fechada'))
    for (const p of [`/pt/comunidades/${CID}`, `/pt/t/${TID}`]) {
      const r = await visit(p)
      assert.equal(r.status, 404, p)
      assert.ok(!r.html.includes(NAME) && !r.html.includes(TOPIC))
    }
    for (const p of ['/pt/comunidades', '/pt/linha', '/pt/buscar?q=Cofre', '/sitemap.xml']) {
      const r = await visit(p)
      assert.ok(!r.html.includes(NAME) && !r.html.includes(TOPIC) && !r.html.includes(CID), p)
    }
  })

  // ── photos in Arabic ──
  await shotsAr(lia, `/comunidades/${CID}`, '09-fechada-membro', '.com-head')
  await shotsAr(lia, `/t/${TID}`, '10-fechada-topico')
  await shotsAr(caio, `/comunidades/${CID}`, '11-fechada-fora')

  await check('signing out revokes use of the session even while the device key remains', async () => {
    await lia.goto(`${SITE}/pt/comunidades/${CID}`)
    await lia.waitFor(`document.querySelector('main h1')?.textContent.includes(${JSON.stringify(NAME)})`, 30000)
    await lia.ev(`fetch('/api/auth/sair?lang=pt', { method: 'POST' }).then(r => r.ok)`)
    await seesNothing(lia, `/pt/comunidades/${CID}`, NAME)
    assert.equal(roleIn(CID, PEOPLE.lia.uid), 'moderador')
  })

  await check('relay revocation denies a previously authorized read while the owner session still exists', async () => {
    await orion.goto(`${SITE}/pt/comunidades/${CID}`)
    await orion.waitFor(`document.querySelector('main h1')?.textContent.includes(${JSON.stringify(NAME)})`, 30000)
    provider.revoke(people.publicKey, PEOPLE.orion.uid)
    await seesNothing(orion, `/pt/comunidades/${CID}`, NAME)
    const { cookies } = await orion.pilot.page.send('Network.getCookies', { urls: [SITE] })
    assert.ok(cookies.some((c) => c.name === 'folgali_sessao' && c.httpOnly))
  })

  console.log(`\n${n} checks passed${photos ? `, photos in ${photos}` : ''}`)

} catch (e) {
  console.error(e)
  for (const [k, v] of Object.entries(logs)) console.error(`--- ${k} ---\n${v.slice(-1500)}`)
  process.exitCode = 1
} finally {
  for (const p of pilots) { try { await p.close() } catch { /* closed */ } }
  for (const c of Object.values(children)) c.kill()
  relayServer.closeAllConnections()
  await new Promise((resolve) => relayServer.close(resolve))
  store.fechar()
  api.close()
}
