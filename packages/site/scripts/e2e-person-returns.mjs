#!/usr/bin/env node
// End to end of a person who comes back after her attestation expired, on a LOCAL relay, never the production one:
//   - the reference relay as a real process, a local person issuer, a stand-in for the Rovemark login (two accounts: Orion and Lyra);
//   - the folgali site for real (standalone build) and real browsers (Logica Pilot), each with its own device key.
// Proves (the fault of 2026-12-02: a week without posting hid the person and the site offered a "create your profile" form that
// always failed): Orion creates his profile on device A with a short attestation, it expires, the relay still shows him, and on a NEW
// device B he is recognized (the composer, not the creation form), publishes on the same chain and keeps his profile. Lyra tries his
// @ and reads why it failed, in plain words.
//
//   npx next build   (then)   LOGICA_PILOT=<pilot>/src/index.js node scripts/e2e-person-returns.mjs .next/standalone [--fotos <dir>]
import assert from 'node:assert/strict'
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
const flag = (n) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args.splice(i, 2)[1] : null }
const photos = flag('fotos')
const SITE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const REPO = path.resolve(SITE_DIR, '..', '..')
const standaloneRoot = path.resolve(args[0] ?? path.join(SITE_DIR, '.next/standalone'))
const standalone = fs.existsSync(path.join(standaloneRoot, 'server.js')) ? standaloneRoot : path.join(standaloneRoot, 'packages/site')
for (const [from, to] of [[path.join(SITE_DIR, 'public'), path.join(standalone, 'public')], [path.join(SITE_DIR, '.next/static'), path.join(standalone, '.next/static')]]) {
  fs.cpSync(from, to, { recursive: true, force: true })
}
const P = await import(pathToFileURL(path.join(REPO, 'packages/protocol/src/index.js')).href)
const M = await import(pathToFileURL(path.join(REPO, 'test/helpers/world.js')).href)
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'folgali-e2e-volta-'))
if (photos) fs.mkdirSync(photos, { recursive: true })

const freePort = async () => { const s = http.createServer(); s.listen(0, '127.0.0.1'); await once(s, 'listening'); const p = s.address().port; await new Promise((ok) => s.close(ok)); return p }
const [pApi, pSite, pRelay] = [await freePort(), await freePort(), await freePort()]
const API = `http://127.0.0.1:${pApi}`
const SITE = `http://127.0.0.1:${pSite}`
const RELAY = `http://127.0.0.1:${pRelay}`
const people = M.newIssuer()
const uidSecret = crypto.randomBytes(32)
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms))
let n = 0
const check = async (label, fn) => { await fn(); n++; console.log(`  ✓ ${label}`) }
const inherited = Object.fromEntries(['PATH', 'TMPDIR', 'LANG', 'HOME'].filter((k) => process.env[k]).map((k) => [k, process.env[k]]))
const FIRST_VALIDITY_S = 40

// ── the Rovemark stand-in: the account that signs in next is `signingIn`; each access token remembers its account ──
const accounts = { orion: { id: 'p_e2e_volta_orion_0001', handle: null }, lyra: { id: 'p_e2e_volta_lyra_00001', handle: null } }
let signingIn = 'orion'
let shortNext = true
const byToken = new Map()
const uidOf = (a) => P.derivePersonUid(uidSecret, accounts[a].id)
const api = http.createServer(async (req, res) => {
  const url = new URL(req.url, API)
  const body = await new Promise((ok) => { let b = ''; req.on('data', (d) => { b += d }); req.on('end', () => ok(b ? JSON.parse(b) : {})) })
  const send = (status, j) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(j)) }
  if (url.pathname === '/api/auth/oauth/rovemark/start') {
    const back = new URL(url.searchParams.get('volta'))
    back.searchParams.set('estado', url.searchParams.get('estado'))
    back.searchParams.set('codigo', crypto.randomBytes(24).toString('base64url'))
    res.writeHead(302, { location: back.toString() })
    return res.end()
  }
  const who = byToken.get(String(req.headers.authorization ?? '').replace(/^Bearer /, '')) ?? signingIn
  if (url.pathname === '/api/auth/app/exchange' || url.pathname === '/api/auth/app/refresh') {
    const at = `rmapp_at_${crypto.randomBytes(32).toString('base64url')}`
    byToken.set(at, signingIn)
    return send(200, { access_token: at, refresh_token: `rmapp_rt_${crypto.randomBytes(32).toString('base64url')}`, expires_in: 900, pessoa: { id: accounts[signingIn].id, nome: 'Conta de teste' } })
  }
  if (url.pathname === '/api/auth/app/folgali/person') return send(200, { ok: true, uid: uidOf(who), handle: accounts[who].handle, adult: true })
  if (url.pathname === '/api/auth/app/folgali/person-attestation') {
    const handle = body.handle || accounts[who].handle
    if (!handle) return send(400, { error: 'Escolha o seu @ na folgali.', codigo: 'handle_required' })
    if (handle !== accounts[who].handle) {
      const holder = await fetch(`${RELAY}/v1/handles/${handle}`).then((r) => (r.ok ? r.json() : null))
      if (holder && holder.uid !== uidOf(who)) return send(409, { error: 'Esse @ já é de outra pessoa ou de outro rover. Escolha outro.', codigo: 'handle_taken' })
    }
    accounts[who].handle = handle
    const t = Math.floor(Date.now() / 1000) - 5
    // device A gets short ones (the site asks again whenever less than a day is left), so the e2e sees them expire; Rovemark issues 7 days
    const validity = shortNext ? FIRST_VALIDITY_S : 7 * 86400
    const attestation = P.createPersonAttestation({ issuerPrivateKey: people.chavePrivada, emissor: people.publicKey, uid: uidOf(who), handle, chave: body.key, emitidoEm: t, expiraEm: t + validity })
    return send(200, { ok: true, attestation })
  }
  send(404, { error: 'not_found' })
})
api.listen(pApi, '127.0.0.1')
await once(api, 'listening')

const children = []
const logs = {}
function start(name, argv, { cwd, env, ready }) {
  return new Promise((ok, fail) => {
    const c = spawn(process.execPath, argv, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] })
    children.push(c)
    logs[name] = ''
    const t = setTimeout(() => fail(new Error(`${name} did not start: ${logs[name].slice(-800)}`)), 60_000)
    const on = (d) => { logs[name] += d; if (ready.test(logs[name])) { clearTimeout(t); ok(c) } }
    c.stdout.on('data', on)
    c.stderr.on('data', on)
  })
}
const relay = async (p) => { const r = await fetch(`${RELAY}${p}`); return { status: r.status, json: await r.json().catch(() => null) } }

const pilots = []
try {
  await start('relay', ['--disable-warning=ExperimentalWarning', path.join(REPO, 'packages/relay/bin/relay.js')], {
    cwd: REPO, ready: /"ouvindo"/,
    env: { ...inherited, RELAY_ISSUERS: people.publicKey, RELAY_PEOPLE_ISSUERS: people.publicKey, RELAY_VERIFIED_ISSUERS: people.publicKey, RELAY_DB: path.join(tmp, 'rele.sqlite'), RELAY_PORT: String(pRelay), RELAY_REPORT_SECRET: crypto.randomBytes(32).toString('hex'), RELAY_GALLERY_BASE: SITE },
  })
  await start('site', ['server.js'], {
    cwd: standalone, ready: /Ready|started|127\.0\.0\.1/i,
    env: { ...inherited, NODE_ENV: 'production', PORT: String(pSite), HOSTNAME: '127.0.0.1', FOLGALI_SESSION_SECRET: crypto.randomBytes(32).toString('base64url'), FOLGALI_ROVEMARK_API: API, FOLGALI_ROVEMARK_RETURN: `${SITE}/api/auth/rovemark/callback`, FOLGALI_DATA_DIR: path.join(tmp, 'folgali'), FOLGALI_CLIENT: 'http', FOLGALI_RELAY_URL: RELAY, FOLGALI_BASE_URL: SITE },
  })
  console.log(`▶ relay ${RELAY}, Rovemark stand-in ${API}, site ${SITE}`)

  const require = createRequire(import.meta.url)
  const { LogicaPilot } = require(pilotPath())
  /** One browser = one device: its own IndexedDB, so its own key. */
  async function device(account) {
    const pilot = await new LogicaPilot({ headless: true, width: 1440, height: 900 }).launch()
    pilots.push(pilot)
    const ev = (js) => pilot.page.eval(js)
    const waitFor = async (js, ms = 30000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(js).catch(() => false)) return true; await sleep(250) } throw new Error(`timed out: ${js}\n--- page ---\n${String(await ev(`location.href+'\\n'+(document.querySelector('main')||document.body).innerText.slice(0,1200)`).catch((x) => x.message))}`) }
    const type = (sel, text) => ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});const set=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e),'value').set;set.call(e,${JSON.stringify(text)});e.dispatchEvent(new Event('input',{bubbles:true}));return true})()`)
    const click = (sel) => ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});e.click();return true})()`)
    const shot = async (name, { width, theme, sel }) => {
      await pilot.page.send('Emulation.setDeviceMetricsOverride', { width, height: width < 700 ? 844 : 900, deviceScaleFactor: width < 700 ? 2 : 1, mobile: false })
      await pilot.page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: theme === 'escuro' ? 'dark' : 'light' }] })
      await ev(`localStorage.setItem('rn-tema','${theme}');document.documentElement.dataset.tema='${theme}'`)
      if (sel) await ev(`document.querySelector(${JSON.stringify(sel)})?.scrollIntoView({block:'center'})`)
      await sleep(700)
      const { data } = await pilot.page.send('Page.captureScreenshot', { format: 'jpeg', quality: 80, fromSurface: true })
      fs.writeFileSync(path.join(photos, `${name}-${width}-${theme}.jpg`), Buffer.from(data, 'base64'))
    }
    const shots4 = async (name, sel) => { if (!photos) return; for (const width of [1440, 390]) for (const theme of ['claro', 'escuro']) await shot(name, { width, theme, sel }); await pilot.page.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false }) }
    signingIn = account
    await pilot.goto(`${SITE}/api/auth/rovemark/inicio?lang=pt&destino=/pt/entrar`)
    await waitFor(`location.pathname==='/pt/entrar'`)
    await sleep(800)
    if (await ev(`!!document.querySelector('input[name=aceito]')`)) {
      await click('input[name=aceito]')
      await sleep(300)
      await click('form.consent button[type=submit]')
      await waitFor(`!document.querySelector('input[name=aceito]')`)
    }
    return { pilot, ev, waitFor, type, click, shots4 }
  }

  // ── device A: Orion creates his profile and posts ──
  const a = await device('orion')
  await a.pilot.goto(`${SITE}/pt/linha`)
  await a.waitFor(`!!document.querySelector('.pw-box input')`)
  const inputs = await a.ev(`[...document.querySelectorAll('.pw-box input')].map((i)=>'#'+CSS.escape(i.id))`)
  await a.type(inputs[0], 'orion')
  await a.type(inputs[1], 'Orion')
  await a.type(inputs[2], 'Olhando o céu nas folgas.')
  await a.click('.pw-box button[type=submit]')
  await a.waitFor(`!!document.querySelector('.pw-box textarea')`)
  await a.type('.pw-box textarea', 'Primeira folga do mês.')
  await a.click('.pw-box button[type=submit]')
  await a.waitFor(`(()=>{const b=document.querySelector('.pw-box');return !!b && /Publicado/.test(b.innerText)})()`)
  const orion = uidOf('orion')
  await check('device A: Orion creates his profile and posts (his attestations last 40 s)', async () => {
    const r = await relay(`/v1/rovers/${orion}`)
    assert.equal(r.status, 200)
    assert.equal(r.json.nome, 'Orion')
    assert.ok(r.json.atestado.expiraEm - r.json.atestado.emitidoEm <= FIRST_VALIDITY_S)
  })

  // ── his attestation expires ──
  const expiresAt = (await relay(`/v1/rovers/${orion}`)).json.atestado.expiraEm
  while (Math.floor(Date.now() / 1000) <= expiresAt + 2) await sleep(1000)
  await check('after the expiry the relay still shows Orion: profile, @ and post (a person is not hidden for not posting)', async () => {
    const r = await relay(`/v1/rovers/${orion}`)
    assert.equal(r.status, 200, JSON.stringify(r.json))
    assert.ok(r.json.atestado.expiraEm < Math.floor(Date.now() / 1000), 'the attestation is expired')
    assert.equal((await relay('/v1/handles/orion')).json.uid, orion)
    assert.equal((await relay(`/v1/rovers/${orion}/postagens`)).json.itens.length, 1)
  })
  await a.pilot.goto(`${SITE}/pt/r/orion`)
  await a.waitFor(`!!document.querySelector('.pf-title')`)
  await check('his public page still shows him to everyone', async () => assert.equal(await a.ev(`document.querySelector('.pf-title').textContent`), 'Orion'))

  // ── device B: a new browser, a new key, the same account (attestations of 7 days from now on) ──
  shortNext = false
  const keyA = (await relay(`/v1/rovers/${orion}`)).json.chave
  const b = await device('orion')
  await b.pilot.goto(`${SITE}/pt/linha`)
  await b.waitFor(`!!document.querySelector('.pw-box textarea') || !!document.querySelector('.pw-box input')`)
  await check('device B recognizes Orion: the composer, never the "create your profile" form', async () => {
    assert.equal(await b.ev(`!!document.querySelector('.pw-box textarea')`), true)
    assert.equal(await b.ev(`!!document.querySelector('.pw-box input[maxlength="31"]')`), false)
  })
  await check('just opening the site, device B renewed in silence: the relay keeps its key and a fresh attestation, the profile unchanged', async () => {
    const t0 = Date.now()
    let r
    while (Date.now() - t0 < 20000) {
      r = await relay(`/v1/rovers/${orion}`)
      if (r.json.atestado.expiraEm > Math.floor(Date.now() / 1000) + 86400) break
      await sleep(500)
    }
    assert.ok(r.json.atestado.expiraEm > Math.floor(Date.now() / 1000) + 86400, 'renewed')
    assert.notEqual(r.json.chave, keyA, 'the relay now knows device B, with its own key')
    assert.equal(r.json.nome, 'Orion')
    assert.equal(r.json.descricao, 'Olhando o céu nas folgas.')
    assert.equal((await relay(`/v1/rovers/${orion}/postagens`)).json.itens.length, 1, 'nothing was posted for her')
  })
  await b.shots4('volta-aparelho-novo-compositor', '.pw-box')
  await b.type('.pw-box textarea', 'Voltei, agora pelo notebook.')
  await b.click('.pw-box button[type=submit]')
  await b.waitFor(`(()=>{const x=document.querySelector('.pw-box');return !!x && /Publicado/.test(x.innerText)})()`)
  await check('device B publishes on the same chain: two posts, the same profile, the new device key', async () => {
    const r = await relay(`/v1/rovers/${orion}`)
    assert.equal(r.json.nome, 'Orion')
    assert.equal(r.json.descricao, 'Olhando o céu nas folgas.')
    assert.ok(r.json.atestado.expiraEm > Math.floor(Date.now() / 1000) + 86400, 'a fresh attestation')
    assert.equal((await relay(`/v1/rovers/${orion}/postagens`)).json.itens.length, 2)
  })

  // ── "My profile": the top avatar (computer), the last tab (phone) and the left card open HIS profile, on his posts ──
  await b.pilot.goto(`${SITE}/pt/linha`)
  await b.waitFor(`!!document.querySelector('.nav-top-me')`)
  await check('"Meu perfil" in the top bar, the bottom bar and the left column, pointing at his own posts', async () => {
    const want = '/pt/r/orion?aba=postagens'
    assert.equal(await b.ev(`document.querySelector('.nav-top-me').getAttribute('href')`), want)
    assert.equal(await b.ev(`document.querySelector('.nav-top-me').getAttribute('aria-label')`), 'Meu perfil')
    assert.equal(await b.ev(`document.querySelector('.tabs .tab-me').getAttribute('href')`), want)
    assert.equal(await b.ev(`document.querySelector('.tabs .tab-me').innerText.trim()`), 'Meu perfil')
    assert.equal(await b.ev(`document.querySelector('.rail-me').getAttribute('href')`), want)
  })
  await b.click('.nav-top-me')
  await b.waitFor(`location.pathname==='/pt/r/orion' && !!document.querySelector('.pf-title') && document.querySelectorAll('.pf-tab .post, .pf-tab article').length>=2`)
  await b.waitFor(`[...document.querySelectorAll('.pf-actions a')].some((a)=>a.getAttribute('href')==='/pt/configuracoes/perfil')`)
  await b.waitFor(`!!document.querySelector('.my-rovers')`)
  await check('his profile: his posts in order, "Editar perfil", and his rovers listed only for him', async () => {
    const texts = await b.ev(`[...document.querySelectorAll('.pf-tab .post, .pf-tab article')].map((x)=>x.innerText)`)
    assert.ok(texts[0].includes('Voltei, agora pelo notebook.') && texts[1].includes('Primeira folga do mês.'), JSON.stringify(texts).slice(0, 300))
    assert.equal(await b.ev(`document.querySelector('.tabs .tab-me').getAttribute('aria-current')`), 'page')
    assert.ok((await b.ev(`document.querySelector('.my-rovers').innerText`)).includes('Só você vê esta lista.'))
  })
  await b.shots4('meu-perfil-postagens')
  await b.shots4('meu-perfil-rovers', '.my-rovers')

  // ── Lyra, another account, tries Orion's @ ──
  const c = await device('lyra')
  await c.pilot.goto(`${SITE}/pt/linha`)
  await c.waitFor(`!!document.querySelector('.pw-box input')`)
  const li = await c.ev(`[...document.querySelectorAll('.pw-box input')].map((i)=>'#'+CSS.escape(i.id))`)
  await c.type(li[0], 'orion')
  await c.type(li[1], 'Lyra')
  await c.click('.pw-box button[type=submit]')
  await c.waitFor(`!!document.querySelector('.pw-box [role=alert]')`)
  await check('Lyra reads why: the @ already has an owner, pick another (not a bare "try again")', async () => {
    assert.equal(await c.ev(`document.querySelector('.pw-box [role=alert]').textContent`), 'Esse @ já tem dono. Escolha outro.')
  })
  await c.shots4('volta-arroba-de-outro', '.pw-box [role=alert]')
  await c.pilot.goto(`${SITE}/pt/r/orion`)
  await c.waitFor(`!!document.querySelector('.pf-title')`)
  await sleep(1500)
  await check("on Orion's profile, Lyra sees neither his rovers nor his edit button, and her menu has no profile of hers yet", async () => {
    assert.equal(await c.ev(`!!document.querySelector('.my-rovers')`), false)
    assert.equal(await c.ev(`[...document.querySelectorAll('.pf-actions a')].some((a)=>a.getAttribute('href')==='/pt/configuracoes/perfil')`), false)
    assert.equal(await c.ev(`document.querySelector('.nav-top-me').getAttribute('href')`), '/pt/inicio')
  })
  console.log(`\n${n} checks passed${photos ? `, photos in ${photos}` : ''}`)
} catch (e) {
  console.error(e)
  for (const [k, v] of Object.entries(logs)) console.error(`--- ${k} ---\n${v.slice(-1500)}`)
  process.exitCode = 1
} finally {
  for (const p of pilots) { try { await p.close() } catch { /* closed */ } }
  for (const c of children) c.kill()
  api.close()
}
