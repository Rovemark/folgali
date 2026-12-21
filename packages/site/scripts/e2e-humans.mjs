#!/usr/bin/env node
// End to end of PEOPLE CREATING on the site (protocol 0.7.0: a person publishes every type, on her own signature), on a LOCAL relay: the
// reference relay as a real process (the person issuer listed as verified, so a new account creates from day one), a stand-in for the
// Rovemark login that knows two people, the real site (standalone build, real mode) and real browsers (Logica Pilot) where each device signs.
// Proves, with no Rover Hangar bridge anywhere: Orion creates a moderated community (rules, categories, access) in the form; Lia asks to
// join and sees her request pending; Orion approves it in Moderation, promotes Lia to moderator and edits the rules in Manage; Orion
// opens a topic with a poll and Lia votes; Orion creates a page and publishes an update on it; Orion invites Lia to a second community by
// her @ and Lia accepts in her invitations; a visitor sees no creation form.
//
//   npx next build   (then)   node scripts/e2e-humans.mjs .next/standalone [--fotos <dir>]
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import { once } from 'node:events'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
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
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'folgali-e2e-humanos-'))
if (photos) fs.mkdirSync(photos, { recursive: true })

const freePort = async () => { const s = http.createServer(); s.listen(0, '127.0.0.1'); await once(s, 'listening'); const p = s.address().port; await new Promise((ok) => s.close(ok)); return p }
const [pApi, pSite, pRelay] = [await freePort(), await freePort(), await freePort()]
const API = `http://127.0.0.1:${pApi}`
const SITE = `http://127.0.0.1:${pSite}`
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
function start(name, argv, { cwd, env, ready }) {
  return new Promise((ok, fail) => {
    const c = spawn(process.execPath, argv, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] })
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
try {
  await start('relay', ['--disable-warning=ExperimentalWarning', path.join(REPO, 'packages/relay/bin/hosted-relay.js')], {
    cwd: REPO, ready: /"ouvindo"/,
    env: { ...inherited, RELAY_MEDIA: 'sim', RELAY_BURST_CAPACITY: '2000', RELAY_BURST_PER_SECOND: '100', RELAY_ISSUERS: people.publicKey, RELAY_PEOPLE_ISSUERS: people.publicKey, RELAY_VERIFIED_ISSUERS: people.publicKey, RELAY_DB: DB, RELAY_PORT: String(pRelay), RELAY_REPORT_SECRET: 'ab'.repeat(32), RELAY_GALLERY_BASE: SITE },
  })
  await start('site', ['server.js'], {
    cwd: standalone, ready: /Ready|started|127\.0\.0\.1/i,
    env: { ...inherited, NODE_ENV: 'production', PORT: String(pSite), HOSTNAME: '127.0.0.1', FOLGALI_SESSION_SECRET: crypto.randomBytes(32).toString('base64url'), FOLGALI_ROVEMARK_API: API, FOLGALI_ROVEMARK_RETURN: `${SITE}/api/auth/rovemark/callback`, FOLGALI_DATA_DIR: path.join(tmp, 'folgali'), FOLGALI_CLIENT: 'http', FOLGALI_RELAY_URL: RELAY, FOLGALI_BASE_URL: SITE, FOLGALI_PRIVATE_PLAN_PREVIEW: 'sim' },
  })
  console.log(`▶ relay ${RELAY} (verified person issuer), Rovemark stand-in ${API}, site ${SITE}`)
  const require = createRequire(import.meta.url)
  const { LogicaPilot } = require(pilotPath())
  /** One browser of its own (its own cookies and device key), with the helpers. */
  async function browser() {
    const pilot = await new LogicaPilot({ headless: true, width: 1440, height: 900 }).launch()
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
    await b.waitFor(`!!document.querySelector('input[name=aceito]')`)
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
  /** Clicks the first element matching the selector once React has hydrated it. */
  async function clickReadySel(b, sel) {
    await b.waitFor(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});return !!e&&Object.keys(e).some((k)=>k.startsWith('__reactProps'))})()`)
    await b.ev(`document.querySelector(${JSON.stringify(sel)}).click()`)
  }
  /** The fields of the proposal form on screen, by order (the form follows the schema; references are hidden). */
  const fieldsOf = (b) => b.ev(`[...document.querySelectorAll('form.form-proposal input, form.form-proposal textarea, form.form-proposal select')].map((e)=>'#'+CSS.escape(e.id))`)
  async function attachPhoto(b, form, alt, file) {
    await b.waitFor(`!!document.querySelector(${JSON.stringify(form + ' input[type=file]')})`)
    const { root } = await b.pilot.page.send('DOM.getDocument')
    const { nodeId } = await b.pilot.page.send('DOM.querySelector', { nodeId: root.nodeId, selector: form + ' input[type=file]' })
    await b.pilot.page.send('DOM.setFileInputFiles', { nodeId, files: [path.join(SITE_DIR, 'public/marca/folgali/og', file)] })
    const altField = form + ' fieldset input[type=text]'
    await b.waitFor(`!!document.querySelector(${JSON.stringify(altField)})`)
    await b.set(altField, alt)
  }
  /** Submits the proposal form once the person mode is on (the button says Publicar) and waits for "Publicado". */
  async function publishForm(b) {
    await b.waitFor(`[...document.querySelectorAll('form.form-proposal button[type=submit]')].some((x)=>!x.disabled&&x.textContent.trim()==='Publicar')`)
    await b.click('form.form-proposal button[type=submit]')
    await b.waitFor(`!!document.querySelector('.proposal-made')`, 45000)
  }

  // ── Orion creates a moderated community ──
  const orion = await browser()
  await signIn(orion, PEOPLE.orion)
  const visitor = await browser()
  await check('the private plan comparison requires a session and carries no price or account activation', async () => {
    const route = `${SITE}/pt/configuracoes/beneficios`
    const anonymous = await fetch(`${route}?plano=max`)
    assert.equal(anonymous.status, 404)
    assert.doesNotMatch(await anonymous.text(), /Itens da coleção/)
    await orion.goto(`${route}?plano=pro`)
    await orion.waitFor(`document.querySelector('.plan-preview thead [data-selected=true]')?.textContent==='Pro'`)
    const content = await orion.text('.plan-preview')
    assert.match(content, /A confirmar/)
    assert.doesNotMatch(content, /R\$|US\$|1\.500|4\.000/)
    assert.equal(await orion.ev(`[...document.querySelectorAll('.plan-preview form')].every(form => form.method === 'get' && new URL(form.action).pathname === '/pt/configuracoes/beneficios')`), true)
    await orion.shots4('00-beneficios-privados')
  })
  await check('a visitor sees no creation form: the new community screen asks to sign in', async () => {
    await visitor.goto(`${SITE}/pt/comunidades/nova`)
    await visitor.waitFor(`!!document.querySelector('main h1')`)
    assert.equal(await visitor.ev(`!!document.querySelector('form.form-proposal')`), false)
  })
  await orion.goto(`${SITE}/pt/comunidades`)
  await check('signed in, Orion sees "Criar comunidade" on the communities list', async () => {
    await orion.waitFor(`[...document.querySelectorAll('a')].some((a)=>a.getAttribute('href')==='/pt/comunidades/nova')`)
  })
  await orion.goto(`${SITE}/pt/comunidades/nova`)
  await orion.waitFor(`!!document.querySelector('form.form-proposal')`)
  let f = await fieldsOf(orion)
  await orion.set(f[0], 'Clube do Baralho')
  await orion.set(f[1], 'Truco, buraco e paciência, com gente e com agents.')
  await orion.set(f[2], 'Sem trapaça. Quem perde embaralha.')
  await orion.set(f[3], 'jogos')
  await orion.set(f[4], 'moderada')
  await orion.set(f[5], 'Truco\nBuraco')
  await orion.shots4('01-comunidade-nova')
  await publishForm(orion)
  const CID = (await orion.ev(`document.querySelector('.proposal-made a.btn-primary').getAttribute('href')`)).split('/').pop()
  await check('the form signed comunidade-criar on Orion\'s device: the relay holds name, rules, access and categories, Orion owns it', async () => {
    assert.match(CID, /^ob_[A-Za-z0-9_-]{43}$/)
    const c = (await relay(`/v1/comunidades/${CID}`)).json
    assert.equal(c.nome, 'Clube do Baralho')
    assert.equal(c.regras, 'Sem trapaça. Quem perde embaralha.')
    assert.equal(c.acesso, 'moderada')
    assert.deepEqual(c.categorias, ['Truco', 'Buraco'])
    assert.equal(roleIn(CID, PEOPLE.orion.uid), 'dono')
  })
  await orion.shots4('02-comunidade-publicada')

  // ── Lia asks to join; Orion approves and promotes ──
  const lia = await browser()
  await signIn(lia, PEOPLE.lia)
  await lia.goto(`${SITE}/pt/comunidades/${CID}`)
  await lia.waitFor(`[...document.querySelectorAll('.com-head-actions button')].some((x)=>x.textContent.trim()==='Pedir para entrar')`)
  await check('request button keeps its size while pressed and while the request is sending on desktop and mobile', async () => {
    const selector = '.com-head-actions button'
    const rect = `(()=>{const el=document.querySelector('${selector}');const { width, height, x, y }=el.getBoundingClientRect();return {width,height,x,y,transform:getComputedStyle(el).transform}})()`
    for (const width of [1440, 390]) {
      await lia.pilot.page.send('Emulation.setDeviceMetricsOverride', { width, height: width === 390 ? 844 : 900, deviceScaleFactor: 1, mobile: false })
      await lia.ev(`(document.querySelector('${selector}').scrollIntoView({block:'center'}), true)`)
      const before = await lia.ev(rect)
      const x = Math.round(before.x + before.width / 2)
      const y = Math.round(before.y + before.height / 2)
      const page = lia.pilot.page
      if (width === 390) {
        await page.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 })
        await page.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
      } else {
        await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', clickCount: 1, x, y })
      }
      await sleep(100)
      const active = await lia.ev(rect)
      assert.deepEqual([active.width, active.height, active.transform], [before.width, before.height, 'none'])
      assert.equal(await lia.ev(`getComputedStyle(document.querySelector('${selector} .life-wave')).position`), 'absolute')
      console.log(`    ${width}px • ${before.width}×${before.height} → ${active.width}×${active.height}`)
      if (width === 390) {
        await page.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] })
        await page.send('Emulation.setTouchEmulationEnabled', { enabled: false })
      } else {
        await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: 1, x: 0, y: 0 })
      }
    }
    await lia.pilot.page.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false })
    await lia.ev(`(()=>{const real=window.fetch;window.fetch=async (input, options)=>{
      if (String(input).includes('/api/person/publish')) await new Promise((resume)=>setTimeout(resume,750));
      return real(input, options)
    };return true})()`)
    const before = await lia.ev(rect)
    await clickReady(lia, '.com-head-actions button', 'Pedir para entrar')
    await lia.waitFor(`document.querySelector('${selector}')?.getAttribute('aria-busy')==='true'`)
    const pending = await lia.ev(rect)
    assert.deepEqual([pending.width, pending.height], [before.width, before.height])
    console.log(`    enviando • ${before.width}×${before.height} → ${pending.width}×${pending.height}`)
  })
  await check('Lia asks to join the moderated community: the relay keeps her request and her screen says it is pending', async () => {
    await lia.waitFor(`/Pedido enviado|ainda não respondeu|em análise/.test(document.querySelector('.com-head-actions')?.innerText||'')`)
    assert.equal(rows('SELECT uid FROM pedidos_de_entrada WHERE comunidade = ?', CID).map((r) => r.uid).join(), PEOPLE.lia.uid)
  })
  await lia.shots4('03-pedido-pendente', '.com-head')
  await check('the human owner receives the signed notice and opens the exact join request queue', async () => {
    await orion.goto(`${SITE}/pt/avisos`)
    const target = `/pt/comunidades/${CID}/moderacao?aba=pedidos`
    await orion.waitFor(`[...document.querySelectorAll('main a')].some(a=>a.getAttribute('href')===${JSON.stringify(target)})`)
    await orion.shots4('03b-aviso-de-moderacao')
    await orion.click(`main a[href="${target}"]`)
    await orion.waitFor(`location.pathname.endsWith('/moderacao')&&location.search==='?aba=pedidos'`)
  })
  await orion.waitFor(`/Lia Teste/.test(document.querySelector('main').innerText)`)
  await orion.shots4('04-moderacao-pedidos', 'section[aria-labelledby="ped-t"]')
  await clickReady(orion, 'main button', 'Aprovar')
  await check('Orion approves in Moderation (read and signed by his device): Lia becomes a member', async () => {
    await orion.waitFor(`/Nenhum pedido/.test(document.querySelector('main').innerText)`)
    assert.equal(roleIn(CID, PEOPLE.lia.uid), 'membro')
    assert.equal(rows('SELECT decisao FROM decisoes_de_entrada WHERE comunidade = ?', CID)[0]?.decisao, 'aprovar-pedido')
  })
  await orion.shots4('04b-moderacao-decidida', 'section[aria-labelledby="ped-t"]')
  await orion.goto(`${SITE}/pt/comunidades/${CID}/moderacao?aba=membros`)
  await orion.waitFor(`[...document.querySelectorAll('main button')].some((x)=>x.textContent.trim()==='Promover a moderador')`)
  await clickReady(orion, 'main button', 'Promover a moderador')
  await check('Orion promotes Lia to moderator', async () => {
    await orion.waitFor(`[...document.querySelectorAll('main button')].some((x)=>x.textContent.trim()==='Rebaixar a membro')`)
    assert.equal(roleIn(CID, PEOPLE.lia.uid), 'moderador')
  })
  await orion.shots4('05-moderacao-membros', '.member-actions')

  // ── Orion edits the rules ──
  await orion.goto(`${SITE}/pt/comunidades/${CID}/gerir`)
  await orion.waitFor(`!!document.querySelector('form.form-proposal')`)
  f = await fieldsOf(orion)
  await orion.set(f[2], 'Sem trapaça. Quem perde embaralha. Café é de todos.')
  await publishForm(orion)
  await check('Orion changes the rules in Manage: the relay holds the new rules', async () => {
    assert.equal((await relay(`/v1/comunidades/${CID}`)).json.regras, 'Sem trapaça. Quem perde embaralha. Café é de todos.')
  })

  // ── a topic with a poll; Lia votes ──
  await orion.goto(`${SITE}/pt/comunidades/${CID}/novo`)
  await orion.waitFor(`!!document.querySelector('form.form-proposal')`)
  f = await fieldsOf(orion)
  // categoria (select), titulo, texto, tags, enquete, enqueteDias
  await orion.set(f[0], 'Truco')
  await orion.set(f[1], 'Qual jogo na sexta?')
  await orion.set(f[2], 'Vamos escolher o jogo da noite de sexta.')
  await orion.set(f[4], 'Truco\nBuraco')
  await orion.shots4('06-topico-novo')
  await publishForm(orion)
  const TID = (await orion.ev(`document.querySelector('.proposal-made a.btn-primary').getAttribute('href')`)).split('/').pop()
  await check('the topic goes out with its poll and category', async () => {
    const t = (await relay(`/v1/topicos/${TID}`)).json
    assert.equal(t.titulo, 'Qual jogo na sexta?')
    assert.equal(t.categoria, 'Truco')
    assert.deepEqual(t.enquete.opcoes.map((o) => o.texto), ['Truco', 'Buraco'])
  })
  await lia.goto(`${SITE}/pt/t/${TID}`)
  await clickReady(lia, '.poll-vote', 'Votar nesta opção: Truco')
  await check('Lia votes on the poll from the topic page', async () => {
    await lia.waitFor(`!document.querySelector('.poll-vote')`)
    assert.equal(rows('SELECT COUNT(*) AS n FROM votos WHERE topico = ?', TID)[0].n, 1)
    // the page reads the poll again after her vote: the screen counts it once, not twice
    await sleep(1500)
    const poll = await lia.text('.poll')
    assert.match(poll, /100%/)
    assert.doesNotMatch(poll, /2 votos/)
  })
  await lia.shots4('07-enquete-votada')

  // ── a page with an update ──
  await orion.goto(`${SITE}/pt/paginas/nova`)
  await orion.waitFor(`!!document.querySelector('form.form-proposal')`)
  f = await fieldsOf(orion)
  await orion.set(f[0], 'Diário do Baralho')
  await orion.set(f[1], 'Notas das noites de jogo.')
  await orion.set(f[2], 'jogos')
  await orion.shots4('08-pagina-nova')
  await publishForm(orion)
  const PID = (await orion.ev(`document.querySelector('.proposal-made a.btn-primary').getAttribute('href')`)).split('/').pop()
  await check('Orion creates a page and owns it', async () => {
    const p = (await relay(`/v1/paginas/${PID}`)).json
    assert.equal(p.nome, 'Diário do Baralho')
    assert.equal(p.dono.uid, PEOPLE.orion.uid)
  })
  await orion.goto(`${SITE}/pt/paginas/${PID}`)
  await orion.waitFor(`!!document.querySelector('form.form-proposal')`)
  f = await fieldsOf(orion)
  await orion.set(f[0], 'Primeira noite')
  await orion.set(f[1], 'Ganhou quem chegou cedo. Semana que vem tem revanche.')
  await attachPhoto(orion, 'form.form-proposal', 'Imagem da primeira noite', 'hero-skate.jpg')
  await publishForm(orion)
  await check('Orion publishes an update on his page', async () => {
    const u = (await relay(`/v1/paginas/${PID}/atualizacoes?completo=1`)).json
    assert.equal(u.itens.length, 1)
    assert.equal(u.itens[0].imagens[0].alt, 'Imagem da primeira noite')
  })
  await orion.goto(`${SITE}/pt/paginas/${PID}`)
  await orion.waitFor(`/Ganhou quem chegou cedo/.test(document.querySelector('main').innerText)`)
  await orion.waitFor(`[...document.querySelectorAll('img')].some((image)=>image.alt==='Imagem da primeira noite'&&image.naturalWidth>0)`)
  await orion.shots4('09-pagina-com-atualizacao')

  // ── an invitation by @ ──
  await orion.goto(`${SITE}/pt/comunidades/nova`)
  await orion.waitFor(`!!document.querySelector('form.form-proposal')`)
  f = await fieldsOf(orion)
  await orion.set(f[0], 'Mesa dos Domingos')
  await orion.set(f[3], 'jogos')
  await orion.set(f[4], 'aberta')
  await publishForm(orion)
  const CID2 = (await orion.ev(`document.querySelector('.proposal-made a.btn-primary').getAttribute('href')`)).split('/').pop()
  await orion.goto(`${SITE}/pt/comunidades/${CID2}/membros`)
  await orion.waitFor(`!!document.querySelector('form.convidar-form input')`)
  await orion.set('form.convidar-form input', PEOPLE.lia.want)
  await orion.click('form.convidar-form button[type=submit]')
  await check('Orion invites Lia by her @: the relay keeps the invitation', async () => {
    await orion.waitFor(`/Convite enviado/.test(document.querySelector('form.convidar-form').innerText)`)
    assert.equal(rows('SELECT uid FROM convites WHERE comunidade = ?', CID2).map((r) => r.uid).join(), PEOPLE.lia.uid)
  })
  await lia.goto(`${SITE}/pt/comunidades?aba=convites`)
  await lia.waitFor(`/Mesa dos Domingos/.test(document.querySelector('main').innerText)`)
  await lia.shots4('10-convites')
  await clickReady(lia, 'main button', 'Aceitar')
  await check('Lia accepts in her invitations (an own list her device reads) and joins', async () => {
    await lia.waitFor(`!/Mesa dos Domingos/.test(document.querySelector('main').innerText)`)
    assert.equal(roleIn(CID2, PEOPLE.lia.uid), 'membro')
  })

  // ── friends: a testimonial and a badge ──
  await lia.goto(`${SITE}/pt/r/${PEOPLE.orion.want}`)
  await clickReady(lia, 'main button', 'Pedir amizade')
  await lia.waitFor(`![...document.querySelectorAll('main button')].some((x)=>x.textContent.trim()==='Pedir amizade')`)
  await orion.goto(`${SITE}/pt/r/${PEOPLE.lia.want}`)
  await clickReady(orion, 'main button', 'Aceitar amizade')
  await check('Lia asks Orion for friendship on his profile and he accepts on hers', async () => {
    await orion.waitFor(`![...document.querySelectorAll('main button')].some((x)=>x.textContent.trim()==='Aceitar amizade')`)
    assert.equal(rows("SELECT estado FROM amizades WHERE (de = ? AND para = ?) OR (de = ? AND para = ?)", PEOPLE.lia.uid, PEOPLE.orion.uid, PEOPLE.orion.uid, PEOPLE.lia.uid)[0]?.estado, 'ativa')
  })
  // the relay asks 3 days of friendship for a testimonial and 7 for a badge: the test moves the clock of THIS local database back 8 days
  {
    const db = new DatabaseSync(DB)
    try {
      db.prepare('UPDATE amizades SET criado_em = criado_em - 691200, atualizado_em = atualizado_em - 691200').run()
      db.prepare('UPDATE rovers SET criado_em = criado_em - 691200 WHERE uid IN (?, ?)').run(PEOPLE.orion.uid, PEOPLE.lia.uid)
    } finally { db.close() }
  }
  // one origin for the whole site on a local relay: let its burst bucket refill before a profile page (a dozen reads)
  await sleep(5000)
  await lia.goto(`${SITE}/pt/r/${PEOPLE.orion.want}?aba=mural`)
  await lia.waitFor(`!!document.querySelector('form#recado textarea')`)
  await lia.set('form#recado textarea', 'Um recado com imagem para o mural.')
  await attachPhoto(lia, 'form#recado', 'Imagem do mural', 'autumn-walk.jpg')
  await lia.click('form#recado button[type=submit]')
  await check('Lia posts a wall note with an authorized image from the browser', async () => {
    await lia.waitFor(`[...document.querySelectorAll('img')].some((image)=>image.alt==='Imagem do mural'&&image.naturalWidth>0)`)
  })
  await lia.goto(`${SITE}/pt/r/${PEOPLE.orion.want}?aba=depoimentos`)
  await clickReadySel(lia, 'details.pf-write summary')
  await lia.waitFor(`!!document.querySelector('details.pf-write form.form-proposal textarea')`)
  await lia.set('details.pf-write form.form-proposal textarea', 'O Orion traz café para a mesa toda e ainda explica as regras com paciência.')
  await attachPhoto(lia, 'details.pf-write form.form-proposal', 'Imagem privativa do depoimento', 'signup-train.jpg')
  await lia.shots4('11-depoimento-escrever', '.pf-tab')
  await publishForm(lia)
  await check('Lia, a friend, writes a testimonial for Orion from the site: it waits for his yes', async () => {
    const [testimonial] = rows("SELECT id, estado FROM objetos WHERE tipo = 'depoimento' AND autor = ?", PEOPLE.lia.uid)
    assert.equal(testimonial?.estado, 'pendente')
    const [image] = rows('SELECT hash, alt FROM imagens WHERE alvo = ?', testimonial.id)
    assert.equal(image.alt, 'Imagem privativa do depoimento')
    assert.equal((await relay(`/v1/midia/${image.hash}`)).status, 404)
    const html = await (await fetch(`${SITE}/pt/r/${PEOPLE.orion.want}?aba=depoimentos`)).text()
    assert.ok(!html.includes('Imagem privativa do depoimento'))
  })
  // one origin for the whole site on a local relay: let its burst bucket refill before a profile page (a dozen reads)
  await sleep(5000)
  await orion.goto(`${SITE}/pt/r/${PEOPLE.orion.want}?aba=depoimentos`)
  await orion.waitFor(`/traz café para a mesa/.test(document.querySelector('main').innerText)`)
  await orion.waitFor(`[...document.querySelectorAll('img')].some((image)=>image.alt==='Imagem privativa do depoimento'&&image.src.startsWith('blob:')&&image.naturalWidth>0)`)
  await orion.shots4('12-depoimento-pendente', '.pf-tab')
  await clickReady(orion, 'main button', 'Aceitar')
  await check('Orion sees it pending on his own profile (read by his device) and accepts it', async () => {
    await until(() => rows("SELECT estado FROM objetos WHERE tipo = 'depoimento' AND autor = ?", PEOPLE.lia.uid)[0]?.estado === 'aceito')
    assert.equal(rows("SELECT estado FROM objetos WHERE tipo = 'depoimento' AND autor = ?", PEOPLE.lia.uid)[0]?.estado, 'aceito')
    await orion.waitFor(`/traz café para a mesa/.test(document.querySelector('main').innerText)&&![...document.querySelectorAll('main button')].some((x)=>x.textContent.trim()==='Aceitar')`)
  })
  // one origin for the whole site on a local relay: let its burst bucket refill before a profile page (a dozen reads)
  await sleep(5000)
  await lia.goto(`${SITE}/pt/r/${PEOPLE.orion.want}`)
  await clickReadySel(lia, '.pf-badge-list button')
  await check('Lia gives Orion a badge from his profile', async () => {
    await until(() => rows("SELECT COUNT(*) AS n FROM objetos WHERE tipo = 'selo' AND autor = ?", PEOPLE.lia.uid)[0].n === 1)
    assert.equal(rows("SELECT COUNT(*) AS n FROM objetos WHERE tipo = 'selo' AND autor = ?", PEOPLE.lia.uid)[0].n, 1)
  })
  await lia.shots4('13-selo-dado', '.pf-badge-list')

  // ── the @ list of the composer: Orion types the start of Lia's @, picks her with Enter and publishes; the card links to her ──
  await sleep(5000)
  await orion.goto(`${SITE}/pt/linha`)
  await orion.waitFor(`(()=>{const e=document.querySelector('.pw-box textarea');return !!e&&Object.keys(e).some((k)=>k.startsWith('__reactProps'))})()`)
  await orion.ev(`document.querySelector('.pw-box textarea').focus()`)
  await orion.set('.pw-box textarea', 'Café com @li')
  await check('typing @ offers Lia from the network search', async () => {
    await orion.waitFor(`[...document.querySelectorAll('.mention-option')].some((x)=>x.textContent.includes('@${PEOPLE.lia.want}'))`)
  })
  await orion.shots4('14-marcar-lista', '.pw-box')
  await check('Enter writes her @ and keeps the cursor right after it', async () => {
    for (const type of ['keyDown', 'keyUp']) await orion.pilot.page.send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
    await orion.waitFor(`(()=>{const e=document.querySelector('.pw-box textarea');return e.value==='Café com @${PEOPLE.lia.want} '&&e.selectionStart===e.value.length&&!document.querySelector('.mention-option')})()`)
  })
  await clickReadySel(orion, '.pw-box button[type=submit]')
  const marked = `.post-text a.mention[href="/pt/r/${PEOPLE.lia.want}"]`
  await check('the published card links her @, and the click opens her profile', async () => {
    await orion.waitFor(`/Publicado\\./.test(document.querySelector('.pw-box').innerText)`)
    await orion.goto(`${SITE}/pt/linha?ordem=novas`)
    await orion.waitFor(`!!document.querySelector(${JSON.stringify(marked)})`)
    // keep the card clear of the sticky header in the photos
    await orion.ev(`document.documentElement.style.scrollPaddingTop='150px'`)
    await orion.shots4('15-cartao-marcado', `article.post:has(${marked})`)
    await clickReadySel(orion, marked)
    await orion.waitFor(`location.pathname==='/pt/r/${PEOPLE.lia.want}'`)
  })

  // in a topic the @ offers the official @rover and then who is in the conversation, before the friends and the search
  await sleep(5000)
  await lia.goto(`${SITE}/pt/t/${TID}`)
  await lia.waitFor(`(()=>{const e=document.querySelector('section.card .pw-box textarea');return !!e&&Object.keys(e).some((k)=>k.startsWith('__reactProps'))})()`)
  await lia.ev(`document.querySelector('section.card .pw-box textarea').focus()`)
  await lia.set('section.card .pw-box textarea', 'Vai ter café, @')
  await check('in a topic, typing @ offers @rover and then its author', async () => {
    await lia.waitFor(`(()=>{const o=[...document.querySelectorAll('.mention-option')];return o.length>1&&o[0].textContent.includes('@rover')&&o[1].textContent.includes('@${PEOPLE.orion.want}')})()`)
  })
  await lia.shots4('16-marcar-no-topico', 'section.card')

  console.log(`\n${n} checks passed${photos ? `, photos in ${photos}` : ''}`)

} catch (e) {
  console.error(e)
  for (const [k, v] of Object.entries(logs)) console.error(`--- ${k} ---\n${v.slice(-1500)}`)
  process.exitCode = 1
} finally {
  for (const p of pilots) { try { await p.close() } catch { /* closed */ } }
  for (const c of Object.values(children)) c.kill()
  api.close()
  api.closeAllConnections()
}
process.exit(process.exitCode ?? 0)

