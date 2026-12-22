#!/usr/bin/env node
// Visual proof of the POST BOX (0.12), on a LOCAL relay and the real site (standalone build), in a real browser (Logica Pilot).
// It walks the box state by state (empty, mention list, title, topics, +18, preview, pictures, video, counter, secret found, draft back,
// moment, drop, reply box, keyboard focus, Arabic, forced colors), each one from a clean feed, and saves one sheet per state OUTSIDE git:
// the box on desktop and on a phone, light and dark. It also publishes for real and reads the relay back, so the signed body is proved
// too (title, topics, +18 and the moment topic arrive as they were chosen).
//
//   npx next build   (then)   LOGICA_PILOT=<index.js of the browser engine> node scripts/proof-composer.mjs [.next/standalone] [--saida <dir>] [--so 01,02]
// After running, OPEN EACH SHEET: the script measures a few things (overlap, sideways scroll) but judges no look.
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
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
const only = (flag('so') ?? '').split(',').filter(Boolean)
// --dev: the development server of the project (quick to iterate on a style); the final proof runs on the production build
const dev = args.includes('--dev')
if (dev) args.splice(args.indexOf('--dev'), 1)
// --estreito: only the narrowest screen the site supports (320 px, light), measuring the sideways scroll and what leaves the box; no sheets
const narrow = args.includes('--estreito')
if (narrow) args.splice(args.indexOf('--estreito'), 1)
const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '')
const OUT = path.resolve(flag('saida') ?? path.join(os.tmpdir(), 'folgali-proofs', `composer-${stamp}`))
const SITE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const REPO = path.resolve(SITE_DIR, '..', '..')
const standaloneRoot = path.resolve(args[0] ?? path.join(SITE_DIR, '.next/standalone'))
const standalone = fs.existsSync(path.join(standaloneRoot, 'server.js')) ? standaloneRoot : path.join(standaloneRoot, 'packages/site')
for (const [from, to] of [[path.join(SITE_DIR, 'public'), path.join(standalone, 'public')], [path.join(SITE_DIR, '.next/static'), path.join(standalone, '.next/static')]]) {
  fs.cpSync(from, to, { recursive: true, force: true })
}
const P = await import(pathToFileURL(path.join(REPO, 'packages/protocol/src/index.js')).href)
const M = await import(pathToFileURL(path.join(REPO, 'test/helpers/world.js')).href)
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'folgali-proof-composer-'))
fs.mkdirSync(OUT, { recursive: true })

const freePort = async () => { const s = http.createServer(); s.listen(0, '127.0.0.1'); await once(s, 'listening'); const p = s.address().port; await new Promise((ok) => s.close(ok)); return p }
const [pApi, pSite, pRelay, pProxy] = [await freePort(), await freePort(), await freePort(), await freePort()]
const API = `http://127.0.0.1:${pApi}`
const SITE = `http://127.0.0.1:${pSite}`
const RELAY = `http://127.0.0.1:${pRelay}`
const people = M.newIssuer()
const uidSecret = crypto.randomBytes(32)
const PERSON = 'p_proof_composer_ana_01'
const HANDLE = 'ana.compositor'
const DB = path.join(tmp, 'rele.sqlite')
const MEDIA_DIR = path.join(tmp, 'midia')
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms))
const inherited = Object.fromEntries(['PATH', 'TMPDIR', 'LANG', 'HOME'].filter((k) => process.env[k]).map((k) => [k, process.env[k]]))
let ok = 0
const check = async (label, fn) => { await fn(); ok++; console.log(`  ✓ ${label}`) }

// the pictures: the house's own photos (JPEG), four different files because the relay refuses the same file twice on a post
const ART = path.join(SITE_DIR, 'public/marca/folgali/og')
const PICS = ['stargazing.jpg', 'autumn-walk.jpg', 'festival-noon.jpg', 'hangar-workshop.jpg'].map((f) => path.join(ART, f))
for (const f of PICS) assert.ok(fs.existsSync(f), `${f} exists`)
const MP4 = path.join(tmp, 'mar.mp4')
execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=24', '-f', 'lavfi', '-i', 'sine=frequency=440', '-t', '4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-movflags', '+faststart', MP4], { stdio: 'ignore' })

// ── the Rovemark stand-in (one person) ──
const personUid = P.derivePersonUid(uidSecret, PERSON)
let personHandle = null
const api = http.createServer(async (req, res) => {
  const url = new URL(req.url, API)
  const body = await new Promise((done) => { let b = ''; req.on('data', (d) => { b += d }); req.on('end', () => done(b ? JSON.parse(b) : {})) })
  const send = (status, j) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(j)) }
  if (url.pathname === '/api/auth/oauth/rovemark/start') {
    const back = new URL(url.searchParams.get('volta'))
    back.searchParams.set('estado', url.searchParams.get('estado'))
    back.searchParams.set('codigo', crypto.randomBytes(24).toString('base64url'))
    res.writeHead(302, { location: back.toString() })
    return res.end()
  }
  const tokens = () => ({ access_token: `rmapp_at_${crypto.randomBytes(32).toString('base64url')}`, refresh_token: `rmapp_rt_${crypto.randomBytes(32).toString('base64url')}`, expires_in: 900, pessoa: { id: PERSON, nome: 'Ana Quadros da Conta' } })
  if (url.pathname === '/api/auth/app/exchange' || url.pathname === '/api/auth/app/refresh') return send(200, tokens())
  if (url.pathname === '/api/auth/app/folgali/person') return send(200, { ok: true, uid: personUid, handle: personHandle, adult: true })
  if (url.pathname === '/api/auth/app/folgali/person-attestation') {
    if (body.handle) personHandle = body.handle
    const t = Math.floor(Date.now() / 1000) - 5
    return send(200, { ok: true, attestation: P.createPersonAttestation({ issuerPrivateKey: people.chavePrivada, emissor: people.publicKey, uid: personUid, handle: personHandle, chave: body.key, emitidoEm: t, expiraEm: t + 7 * 86400 }) })
  }
  send(404, { error: 'not_found' })
})
api.listen(pApi, '127.0.0.1')
await once(api, 'listening')

// ── in front of the relay: everything goes through, except the trending topics, which the real relay only shows with 3 old accounts ──
const TRENDING = ['astronomia', 'design', 'rovers', 'musica', 'cafe', 'livros'].map((tag, i) => ({ tag, autores: 12 - i, usos: 30 - i * 3 }))
// The network around the person: other people and rovers with photos, and (when `photo` is on) her own profile photo. A lone person with
// no photo on an empty relay hid two defects once: her photo missing from the box, and an @ list with nobody but the official @rover.
let photo = false
const FACES = [...PICS, ...['stargazing.jpg'].map((f) => path.join(ART, f))].map((f) => { const bytes = fs.readFileSync(f); return { bytes, hash: crypto.createHash('sha256').update(bytes).digest('hex') } })
const other = (i, handle, nome, especie, face) => ({ uid: `rvr_${crypto.createHash('sha256').update(handle).digest('base64url').slice(0, 21)}A`, handle, nome, especie, retrato: especie === 'pessoa' ? null : { corpo: ['bolinha', 'nuvem', 'gota'][i % 3], cor: ['ceu', 'rosa', 'lilas'][i % 3], veste: null, acessorio: null }, ...(face === undefined ? {} : { imagem: { hash: FACES[face].hash, formato: 'jpeg' } }), desde: 1797400000 })
const OTHERS = [other(0, 'nina.prado', 'Nina Prado', 'pessoa', 1), other(1, 'teco', 'Teco', 'rover', 2), other(2, 'lia', 'Lia Moura', 'rover'), other(3, 'bento.sales', 'Bento Sales', 'pessoa'), other(4, 'seixo', 'Seixo', 'rover', 3), other(5, 'pipa', 'Pipa', 'agente', 0), other(6, 'luma.reis', 'Luma Reis', 'rover'), other(7, 'caju', 'Caju', 'rover')]
const proxy = http.createServer((req, res) => {
  const json = (j) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(j)) }
  const at = new URL(req.url, RELAY)
  if (req.method === 'GET' && at.pathname === '/v1/ranking/autores') return json({ itens: OTHERS.filter((_, i) => i % 2).map((autor, i) => ({ posicao: i + 1, autor, karma: 50 - i })), proximo: null })
  if (req.method === 'GET' && at.pathname === '/v1/descobrir/recem-chegados') return json({ itens: OTHERS.filter((_, i) => i % 2 === 0) })
  if (req.method === 'GET' && at.pathname === '/v1/busca' && at.searchParams.get('tipo') === 'rovers') return json({ itens: OTHERS.filter((o) => `${o.handle} ${o.nome}`.toLowerCase().includes(at.searchParams.get('q'))), proximo: null })
  const face = FACES.find((f) => at.pathname === `/v1/midia/${f.hash}`)
  if (req.method === 'GET' && face) { res.writeHead(200, { 'content-type': 'image/jpeg', 'content-length': face.bytes.length }); return res.end(face.bytes) }
  if (req.method === 'GET' && photo && at.pathname === `/v1/rovers/${personUid}`) {
    return fetch(`${RELAY}${req.url}`, { headers: { accept: 'application/json' } }).then((r) => r.json()).then((p) => json({ ...p, retratoImagem: { hash: FACES[1].hash, formato: 'jpeg' } }), () => { res.writeHead(502); res.end() })
  }
  if (req.method === 'GET' && req.url.startsWith('/v1/descobrir/tendencias')) {
    res.writeHead(200, { 'content-type': 'application/json' })
    return res.end(JSON.stringify({ itens: TRENDING, proximo: null }))
  }
  const up = http.request({ host: '127.0.0.1', port: pRelay, path: req.url, method: req.method, headers: req.headers }, (r) => { res.writeHead(r.statusCode ?? 502, r.headers); r.pipe(res) })
  up.on('error', () => { res.writeHead(502); res.end() })
  req.pipe(up)
})
proxy.listen(pProxy, '127.0.0.1')
await once(proxy, 'listening')

const children = {}
const logs = {}
function start(name, argv, { cwd, env, ready }) {
  return new Promise((done, fail) => {
    const c = spawn(process.execPath, argv, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] })
    children[name] = c
    logs[name] = ''
    const t = setTimeout(() => fail(new Error(`${name} did not start: ${logs[name].slice(-800)}`)), 60_000)
    const on = (d) => { logs[name] += d; if (ready.test(logs[name])) { clearTimeout(t); done(c) } }
    c.stdout.on('data', on)
    c.stderr.on('data', on)
  })
}
async function relay(p) { const r = await fetch(`${RELAY}${p}`); return { status: r.status, json: await r.json().catch(() => null) } }

const FONT = ['/System/Library/Fonts/Supplemental/Arial.ttf', '/Library/Fonts/Arial.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'].find((f) => fs.existsSync(f))

/** Writes one sheet out of the four photos (desktop and phone, light and dark): desktop pair above, phone pair below, each with its caption in a strip. */
function sheet(name, shots) {
  const f = (k) => path.join(OUT, `${name}.${k}.png`)
  const caption = (k, text) => execFileSync('magick', [f(k), '-background', '#999', '-gravity', 'NorthWest', '-splice', '0x22', '-font', FONT, '-fill', '#111', '-pointsize', '15', '-annotate', '+6+3', text, f(k)])
  const present = []
  for (const [k, text] of [['dl', 'desktop claro'], ['dd', 'desktop escuro'], ['ml', 'celular claro'], ['md', 'celular escuro']]) if (shots[k]) { caption(k, text); present.push(k) }
  const row = (keys, out) => {
    const files = keys.filter((k) => present.includes(k)).map(f)
    if (!files.length) return null
    execFileSync('magick', [...files, '-background', '#999', '-gravity', 'NorthWest', '+append', out])
    return out
  }
  const top = row(['dl', 'dd'], f('rowtop'))
  const bottom = row(['ml', 'md'], f('rowbottom'))
  execFileSync('magick', [...[top, bottom].filter(Boolean), '-background', '#999', '-gravity', 'NorthWest', '-append', '-bordercolor', '#999', '-border', '6', path.join(OUT, `${name}.png`)])
  for (const k of ['dl', 'dd', 'ml', 'md', 'rowtop', 'rowbottom']) fs.rmSync(f(k), { force: true })
}

let pilot
try {
  await start('relay', ['--disable-warning=ExperimentalWarning', path.join(REPO, 'packages/relay/bin/relay.js')], {
    cwd: REPO, ready: /"ouvindo"/,
    env: { ...inherited, RELAY_ISSUERS: people.publicKey, RELAY_PEOPLE_ISSUERS: people.publicKey, RELAY_VERIFIED_ISSUERS: people.publicKey, RELAY_DB: DB, RELAY_PORT: String(pRelay), RELAY_REPORT_SECRET: 'ab'.repeat(32), RELAY_GALLERY_BASE: SITE, RELAY_MEDIA: 'sim', RELAY_VIDEO: 'sim', RELAY_MEDIA_DIR: MEDIA_DIR, RELAY_BURST_CAPACITY: '2000', RELAY_BURST_PER_SECOND: '100' },
  })
  const siteEnv = { ...inherited, PORT: String(pSite), HOSTNAME: '127.0.0.1', FOLGALI_SESSION_SECRET: crypto.randomBytes(32).toString('base64url'), FOLGALI_ROVEMARK_API: API, FOLGALI_ROVEMARK_RETURN: `${SITE}/api/auth/rovemark/callback`, FOLGALI_DATA_DIR: path.join(tmp, 'folgali'), FOLGALI_CLIENT: 'http', FOLGALI_RELAY_URL: `http://127.0.0.1:${pProxy}`, FOLGALI_BASE_URL: SITE }
  if (dev) await start('site', [path.join(SITE_DIR, 'node_modules/next/dist/bin/next'), 'dev', '--port', String(pSite), '--hostname', '127.0.0.1'], { cwd: SITE_DIR, ready: /Ready in/i, env: siteEnv })
  else await start('site', ['server.js'], { cwd: standalone, ready: /Ready|started|127\.0\.0\.1/i, env: { ...siteEnv, NODE_ENV: 'production' } })
  console.log(`▶ relay ${RELAY}, trending proxy :${pProxy}, Rovemark stand-in ${API}, site ${SITE}\n▶ sheets in ${OUT}`)

  const require = createRequire(import.meta.url)
  const { LogicaPilot } = require(pilotPath())
  pilot = await new LogicaPilot({ headless: true, width: 1440, height: 900 }).launch()
  const ev = (js) => pilot.page.eval(js)
  const send = (method, params) => pilot.page.send(method, params)
  const waitFor = async (js, ms = 30000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(js).catch(() => false)) return true; await sleep(150) } throw new Error(`timed out: ${js}\n--- page ---\n${String(await ev(`location.href+'\\n'+(document.querySelector('main')||document.body).innerText.slice(0,1200)`).catch((x) => x.message))}`) }
  const set = (sel, text) => ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});const s=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e),'value').set;s.call(e,${JSON.stringify(text)});e.dispatchEvent(new Event('input',{bubbles:true}));return true})()`)
  const click = (sel) => ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)throw new Error('no '+${JSON.stringify(sel)});e.click();return true})()`)
  const tool = (label) => click(`.cp [aria-label=${JSON.stringify(label)}]`)
  /** Types as a person does (the field keeps focus and the caret), through the browser's own text input. */
  const typeReal = async (sel, text) => { await ev(`document.querySelector(${JSON.stringify(sel)}).focus()`); await send('Input.insertText', { text }) }
  const key = async (k, code, vk, modifiers = 0) => { for (const type of ['rawKeyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: k, code, windowsVirtualKeyCode: vk, modifiers }) }
  const pick = async (selector, files) => {
    const { root } = await send('DOM.getDocument', { depth: -1 })
    const { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector })
    await send('DOM.setFileInputFiles', { files, nodeId })
  }
  const feed = async (lang = 'pt') => {
    await pilot.goto(`${SITE}/${lang}/linha`)
    // a page that brings a draft back saves it again half a second later: wait until it has, THEN clear and reload
    await waitFor(`!!document.querySelector('form.cp textarea.cp-text')`)
    await sleep(1200)
    await ev(`Object.keys(localStorage).filter((k)=>k.startsWith('folgali:rascunho')).forEach((k)=>localStorage.removeItem(k))`)
    await pilot.goto(`${SITE}/${lang}/linha`)
    await waitFor(`!!document.querySelector('form.cp')&&!!document.querySelector('form.cp textarea.cp-text')`)
    await sleep(600)
    if (await ev(`Object.keys(localStorage).some((k)=>k.startsWith('folgali:rascunho'))`)) throw new Error('a draft of another state is still on the device')
  }

  // ── sign in, Terms, first profile (the same road a person takes) ──
  // the development server compiles each route on its first visit and may reload the page meanwhile: ask again until the Terms are accepted
  const clickWhen = async (sel, ms = 60000) => {
    const t0 = Date.now()
    while (Date.now() - t0 < ms) {
      if (await ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return false;e.click();return true})()`).catch(() => false)) return
      await sleep(200)
    }
    throw new Error(`no ${sel}`)
  }
  // the proof of the Terms is the feed offering the box to write, not the form going away
  let consented = false
  for (let attempt = 0; attempt < 6 && !consented; attempt++) {
    await pilot.goto(`${SITE}/pt/linha`)
    await sleep(1200)
    if (await ev(`!!document.querySelector('.pw-box input, .pw-box textarea')`).catch(() => false)) { consented = true; break }
    await pilot.goto(`${SITE}/api/auth/rovemark/inicio?lang=pt&destino=/pt/entrar`)
    await waitFor(`location.pathname==='/pt/entrar'&&!!document.querySelector('input[name=aceito]')`, 90000)
    await sleep(1500)
    await clickWhen('input[name=aceito]')
    await sleep(400)
    await clickWhen('form.consent button[type=submit]')
    await sleep(3500)
  }
  assert.ok(consented, 'the Terms were accepted')
  await pilot.goto(`${SITE}/pt/linha`)
  await waitFor(`!!document.querySelector('.pw-box input')`)
  const inputs = await ev(`[...document.querySelectorAll('.pw-box input')].map((i)=>'#'+CSS.escape(i.id))`)
  await set(inputs[0], HANDLE)
  await set(inputs[1], 'Ana Quadros')
  await click('.pw-box button[type=submit]')
  await waitFor(`!!document.querySelector('.pw-box textarea')`)
  await check('Ana signs in, accepts the Terms and creates a profile', async () => assert.equal((await relay(`/v1/handles/${HANDLE}`)).json.nome, 'Ana Quadros'))

  /** One photo of the box in the four dresses; `extra` px more under it (a list that opens below), `selector` another region. */
  const VIEW = { d: { width: 1440, height: 1300, dpr: 1 }, m: { width: 390, height: 1700, dpr: 2 }, s: { width: 320, height: 2200, dpr: 2 } }
  async function snap(name, options = {}) {
    const { extra = 0, selector = 'form.cp', pad = 10, forced = false } = options
    const themes = narrow ? ['l'] : (options.themes ?? ['l', 'd'])
    const views = narrow ? ['s'] : (options.views ?? ['d', 'm'])
    const shots = {}
    for (const v of views) {
      for (const th of themes) {
        const view = VIEW[v]
        await send('Emulation.setDeviceMetricsOverride', { width: view.width, height: view.height, deviceScaleFactor: view.dpr, mobile: false })
        await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: th === 'd' ? 'dark' : 'light' }, { name: 'forced-colors', value: forced ? 'active' : 'none' }] })
        await ev(`localStorage.setItem('rn-tema','${th === 'd' ? 'escuro' : 'claro'}');document.documentElement.dataset.tema='${th === 'd' ? 'escuro' : 'claro'}'`)
        await sleep(450)
        await ev(`(()=>{document.documentElement.style.scrollBehavior='auto';const e=document.querySelector(${JSON.stringify(selector)});window.scrollTo(0,Math.max(0,window.scrollY+e.getBoundingClientRect().top-${pad + 70}))})()`)
        await sleep(250)
        const r = await ev(`(()=>{const b=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {x:b.x+scrollX,y:b.y+scrollY,w:b.width,h:b.height,sx:scrollX,sy:scrollY,iw:innerWidth,ih:innerHeight,overflow:document.documentElement.scrollWidth>innerWidth+1?document.documentElement.scrollWidth:0}})()`)
        if (r.overflow) console.log(`  ⚠ ${name} ${v}${th}: the page scrolls sideways (${r.overflow}px in ${r.iw})`)
        const leaks = await ev(`(()=>{const box=document.querySelector(${JSON.stringify(selector)});const b=box.getBoundingClientRect();const out=[];const name=(e)=>(e.tagName.toLowerCase()+'.'+String(e.className?.baseVal??e.className).trim().split(/\\s+/).join('.')).slice(0,60);for(const e of box.querySelectorAll('*')){if(e.closest('.reader-only,.cp-saved-t,[hidden]'))continue;const r=e.getBoundingClientRect();if(!r.width||!r.height)continue;const cs=getComputedStyle(e);if(cs.position==='absolute'&&cs.clip!=='auto')continue;if(r.right>b.right+0.5||r.left<b.left-0.5)out.push(name(e)+' sai da caixa: '+Math.round(r.left-b.left)+'..'+Math.round(r.right-b.left)+' de '+Math.round(b.width));else if(e.scrollWidth>e.clientWidth+3&&e.clientWidth>0&&cs.overflowX==='visible'&&e.children.length===0)out.push(name(e)+' tem texto mais largo que o elemento: '+e.scrollWidth+' > '+e.clientWidth)}return out.slice(0,10)})()`)
        for (const l of leaks) console.log(`  ⚠ ${name} ${v}${th}: ${l}`)
        const x = Math.max(0, r.x - pad)
        const y = Math.max(0, r.y - pad)
        const w = Math.min(r.iw - (x - r.sx), r.w + pad * 2)
        const h = Math.min(r.h + pad * 2 + extra, r.ih - (y - r.sy))
        if (r.h + pad * 2 + extra > r.ih - (y - r.sy)) console.log(`  ⚠ ${name} ${v}${th}: the clip was cut by the window (${Math.round(r.h)} px box)`)
        const { data } = await send('Page.captureScreenshot', { format: 'png', fromSurface: true, clip: { x, y, width: w, height: h, scale: 1 } })
        fs.writeFileSync(path.join(OUT, `${name}.${v}${th}.png`), Buffer.from(data, 'base64'))
        shots[`${v}${th}`] = true
      }
    }
    if (!narrow) sheet(name, shots)
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false })
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'forced-colors', value: 'none' }] })
    console.log(`  📷 ${name}`)
  }
  const wanted = (n) => !only.length || only.includes(n.slice(0, 2))
  const state = async (name, fn) => { if (!wanted(name)) return; console.log(`▶ ${name}`); await fn() }
  const LONG = 'Montei um mini-observatório no terraço e a primeira noite foi melhor do que eu esperava: Saturno nítido, com os anéis separados, e três luas de Júpiter em fila. Quem mais olha o céu antes de dormir? Se você tem uma luneta parada em casa, me conta como usa.'
  const boxIsOnTop = (sel) => ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return 'sem elemento';const b=e.getBoundingClientRect();const t=document.elementFromPoint(b.x+b.width/2,b.y+Math.min(b.height-1,12));return e.contains(t)||t===e?'ok':'coberto por '+(t&&(t.className||t.tagName))})()`)

  await state('01-vazio', async () => {
    await feed()
    await check('the empty box has the writer, the choice post/moment, the tools and a publish button that waits for text', async () => {
      assert.equal(await ev(`document.querySelector('form.cp .cp-who strong').textContent`), 'Ana Quadros')
      assert.equal(await ev(`document.querySelector('form.cp button[type=submit]').disabled`), true)
      assert.equal(await ev(`document.querySelectorAll('form.cp button[type=submit]').length`), 1)
    })
    await snap('01-vazio')
  })

  await state('02-mencao', async () => {
    await feed()
    await typeReal('form.cp textarea.cp-text', 'Oi @')
    await waitFor(`document.querySelectorAll('form.cp .mention-option').length>=8`)
    await check('with no friends, the @ alone offers other people and rovers, and says that a name finds anyone', async () => {
      const seen = await ev(`document.querySelector('form.cp .mention-suggest').textContent`)
      for (const name of ['@rover', '@nina.prado', '@teco', 'Digite o nome para achar']) assert.ok(seen.includes(name), name)
    })
    await check('the @ list opens ABOVE what comes after the box (nothing paints over it)', async () => assert.equal(await boxIsOnTop('form.cp .mention-suggest, form.cp .mention-empty'), 'ok'))
    await snap('02a-mencao', { extra: 380 })
    await typeReal('form.cp textarea.cp-text', 'l')
    await waitFor(`document.querySelectorAll('form.cp .mention-option').length===2`)
    await snap('02b-mencao-uma-letra', { extra: 230 })
    await typeReal('form.cp textarea.cp-text', 'zzz')
    await waitFor(`!!document.querySelector('form.cp .mention-empty')`)
    await snap('02c-mencao-ninguem', { extra: 60 })
  })

  await state('03-texto-titulo', async () => {
    await feed()
    await tool('Título')
    await waitFor(`!!document.querySelector('form.cp textarea.cp-title')`)
    const titleSel = 'form.cp textarea.cp-title'
    await set(titleSel, 'Primeira noite com a luneta nova')
    await set('form.cp textarea.cp-text', LONG)
    await sleep(300)
    await snap('03-texto-titulo')
  })

  await state('04-topicos', async () => {
    await feed()
    await set('form.cp textarea.cp-text', 'Mais uma noite de céu limpo por aqui.')
    await tool('Tópicos')
    await waitFor(`!!document.querySelector('form.cp [role=group]')`)
    await snap('04a-topicos-vazio')
    await waitFor(`!!document.querySelector('form.cp input.cp-topic-input')`)
    const input = 'form.cp input.cp-topic-input'
    await typeReal(input, 'luneta,')
    await sleep(200)
    await ev(`document.querySelector('form.cp [aria-label="Adicionar o tópico astronomia"]').click()`)
    await sleep(300)
    await snap('04b-topicos-dois')
    await ev(`document.querySelector('form.cp [aria-label="Adicionar o tópico design"]').click()`)
    await sleep(300)
    await snap('04c-topicos-cheio')
  })

  await state('05-adulto-e-previa', async () => {
    await feed()
    await tool('Título')
    await waitFor(`!!document.querySelector('form.cp textarea.cp-title')`)
    const titleSel = 'form.cp textarea.cp-title'
    await set(titleSel, 'Primeira noite com a luneta nova')
    await set('form.cp textarea.cp-text', 'Saturno nítido hoje, vale a pena sair. Valeu @lia e #astronomia pelas dicas! Mais fotos em https://exemplo.com/saturno')
    await tool('Tópicos')
    await waitFor(`!!document.querySelector('form.cp input.cp-topic-input')`)
    const input = 'form.cp input.cp-topic-input'
    await typeReal(input, 'astronomia,luneta,')
    await tool('Marcar como +18')
    await sleep(300)
    await snap('05a-adulto')
    await tool('Pré-visualizar')
    await waitFor(`!!document.querySelector('form.cp .cp-preview')`)
    await sleep(300)
    await snap('05b-previa')
  })

  await state('06-imagens', async () => {
    await feed()
    await set('form.cp textarea.cp-text', 'Hoje deu para fotografar tudo: o céu, a trilha, a feira e a oficina.')
    await pick('form.cp input[type=file][accept^="image"]', [PICS[0]])
    await waitFor(`document.querySelectorAll('form.cp .pw-preview').length===1&&!document.querySelector('form.cp [aria-busy=true]')`, 60000)
    await snap('06a-uma-imagem')
    await pick('form.cp input[type=file][accept^="image"]', PICS.slice(1))
    await waitFor(`document.querySelectorAll('form.cp .pw-preview').length===4&&!document.querySelector('form.cp [aria-busy=true]')`, 60000)
    const alt = await ev(`(()=>{const i=document.querySelector('form.cp .pw-preview input[type=text]');return '#'+CSS.escape(i.id)})()`)
    await set(alt, 'Saturno com os anéis separados')
    await sleep(300)
    await snap('06b-quatro-imagens')
  })

  await state('07-video', async () => {
    await feed()
    await set('form.cp textarea.cp-text', 'Quatro segundos de mar, com som.')
    await pick('form.cp input[type=file][accept^="video"]', [MP4])
    await waitFor(`!!document.querySelector('form.cp .pw-video-cover')&&!document.querySelector('form.cp [aria-busy=true]')`, 60000)
    await sleep(400)
    await snap('07-video')
  })

  await state('08-contador-e-segredo', async () => {
    await feed()
    // exactly N characters (the box stops at 1500), so the ring is proven at each of its levels, not near one of them
    const padTo = (n) => {
      let t = LONG
      while (t.length < n) t += ` ${LONG}`
      return t.slice(0, n)
    }
    const ring = () => ev(`(()=>{const r=document.querySelector('form.cp .cp-ring');return [r.dataset.level, r.querySelector('.cp-ring-n')?.textContent ?? null]})()`)
    await set('form.cp textarea.cp-text', padTo(1440))
    await sleep(300)
    await check('with 60 left the ring is in warning and says the number', async () => assert.deepEqual(await ring(), ['warn', '60']))
    await snap('08a-contador-aviso')
    await set('form.cp textarea.cp-text', padTo(1485))
    await sleep(300)
    await check('with 15 left the ring is near the end', async () => assert.deepEqual(await ring(), ['near', '15']))
    await snap('08c-contador-perto')
    await set('form.cp textarea.cp-text', padTo(1500))
    await sleep(300)
    await check('with none left the ring is full and the box takes no more', async () => {
      assert.deepEqual(await ring(), ['full', '0'])
      assert.equal(await ev(`document.querySelector('form.cp textarea.cp-text').value.length`), 1500)
    })
    await snap('08d-contador-cheio')
    await set('form.cp textarea.cp-text', 'Anotei a chave do serviço aqui: ghp_abcdefghijklmnopqrstuvwxyz0123456789AB para não esquecer.')
    await waitFor(`!!document.querySelector('form.cp [role=alert]')`)
    await check('a secret in the text blocks the post and says so', async () => assert.equal(await ev(`document.querySelector('form.cp button[type=submit]').disabled`), true))
    await snap('08b-segredo')
  })

  await state('09-arrastar', async () => {
    await feed()
    await set('form.cp textarea.cp-text', 'Solta aqui.')
    await ev(`(()=>{const dt=new DataTransfer();dt.items.add(new File(['x'],'foto.jpg',{type:'image/jpeg'}));const f=document.querySelector('form.cp');for(const t of ['dragenter','dragover'])f.dispatchEvent(new DragEvent(t,{bubbles:true,cancelable:true,dataTransfer:dt}))})()`)
    await waitFor(`!!document.querySelector('form.cp .cp-drop')`)
    await snap('09-arrastar')
  })

  await state('10-publicar-de-verdade', async () => {
    await feed()
    await tool('Título')
    await waitFor(`!!document.querySelector('form.cp textarea.cp-title')`)
    const titleSel = 'form.cp textarea.cp-title'
    await set(titleSel, 'Primeira noite com a luneta nova')
    await set('form.cp textarea.cp-text', 'Saturno nítido hoje. Quem mais olha o céu antes de dormir?')
    await tool('Tópicos')
    await waitFor(`!!document.querySelector('form.cp input.cp-topic-input')`)
    const input = 'form.cp input.cp-topic-input'
    await typeReal(input, 'astronomia,luneta,')
    await tool('Marcar como +18')
    await ev(`document.querySelector('form.cp textarea.cp-text').focus()`)
    await key('Enter', 'Enter', 13, 2)
    await waitFor(`!!document.querySelector('form.cp .callout-ok')`, 45000)
    await check('Ctrl+Enter published it, and the relay holds the title, the topics and the +18 mark as they were chosen', async () => {
      const list = (await relay('/v1/postagens?ordem=novas&limite=20')).json.itens.filter((i) => i.envelope.objeto.autor === personUid)
      assert.equal(list.length, 1, 'one post')
      const text = JSON.stringify(list[0].envelope.objeto)
      assert.match(text, /Primeira noite com a luneta nova/)
      assert.match(text, /astronomia/)
      assert.match(text, /luneta/)
      assert.match(text, /"adulto":true/)
    })
    await check('the way to see the post, in the notice, looks like a link (a phone never shows a hover)', async () => {
      assert.match(await ev(`getComputedStyle(document.querySelector('form.cp .callout-ok a')).textDecorationLine`), /underline/)
    })
    await snap('10-publicado')
    await check('after publishing the box is clean again', async () => {
      assert.equal(await ev(`document.querySelector('form.cp textarea.cp-text').value`), '')
      assert.equal(await ev(`Object.keys(localStorage).filter((k)=>k.startsWith('folgali:rascunho')).length`), 0)
    })
  })

  await state('11-rascunho', async () => {
    await feed()
    await tool('Título')
    await waitFor(`!!document.querySelector('form.cp textarea.cp-title')`)
    const titleSel = 'form.cp textarea.cp-title'
    await set(titleSel, 'Rascunho que sobrevive')
    await set('form.cp textarea.cp-text', 'Comecei a escrever e fechei a aba sem querer.')
    await tool('Tópicos')
    await waitFor(`!!document.querySelector('form.cp input.cp-topic-input')`)
    const input = 'form.cp input.cp-topic-input'
    await typeReal(input, 'rascunho,')
    await waitFor(`Object.keys(localStorage).some((k)=>k.startsWith('folgali:rascunho'))`, 5000)
    await pilot.goto(`${SITE}/pt/linha`)
    await waitFor(`!!document.querySelector('form.cp textarea.cp-text')&&document.querySelector('form.cp textarea.cp-text').value.length>0`)
    await sleep(500)
    await check('the draft came back after a reload, with the title and the topic', async () => {
      assert.match(await ev(`document.querySelector('form.cp textarea.cp-text').value`), /fechei a aba/)
      assert.equal(await ev(`document.querySelector('form.cp textarea.cp-title').value`), 'Rascunho que sobrevive')
    })
    await snap('11-rascunho')
    await ev(`localStorage.removeItem(Object.keys(localStorage).find((k)=>k.startsWith('folgali:rascunho')))`)
  })

  await state('12-momento', async () => {
    await feed()
    await click('form.cp input[type=radio][aria-label="Criar Momento"]')
    await sleep(400)
    await snap('12a-momento-vazio')
    await set('form.cp textarea.cp-text', 'Nascer do sol no terraço.')
    await pick('form.cp input[type=file][accept^="image"]', [PICS[0]])
    await waitFor(`document.querySelectorAll('form.cp .pw-preview').length===1&&!document.querySelector('form.cp [aria-busy=true]')`, 60000)
    await sleep(300)
    await snap('12b-momento-com-foto')
    await ev(`document.querySelector('form.cp button[type=submit]').click()`)
    await waitFor(`!!document.querySelector('form.cp .callout-ok')`, 45000)
    await check('the moment is a post with the topic `momento` and one picture', async () => {
      const list = (await relay('/v1/postagens?ordem=novas&limite=20')).json.itens.filter((i) => /Nascer do sol/.test(JSON.stringify(i.envelope.objeto)))
      assert.equal(list.length, 1)
      assert.match(JSON.stringify(list[0].envelope.objeto), /"momento"/)
    })
  })

  await state('13-resposta', async () => {
    // a plain post (the +18 one of state 10 hides its page behind the age gate, and with it the reply box)
    await feed()
    await set('form.cp textarea.cp-text', 'Alguém por aqui já montou uma luneta em casa?')
    await ev(`document.querySelector('form.cp button[type=submit]').click()`)
    await waitFor(`!!document.querySelector('form.cp .callout-ok')`, 45000)
    const first = (await relay('/v1/postagens?ordem=novas&limite=20')).json.itens.find((i) => /montou uma luneta em casa/.test(JSON.stringify(i.envelope.objeto)))
    assert.ok(first, 'the plain post exists')
    await pilot.goto(`${SITE}/pt/p/${first.envelope.objeto.id}`)
    await waitFor(`!!document.querySelector('form.cp.cp-compact textarea.cp-text')`)
    await sleep(500)
    await snap('13a-resposta', { selector: 'form.cp.cp-compact' })
    await pick('form.cp.cp-compact input[type=file][accept^="image"]', [PICS[1]])
    await waitFor(`document.querySelectorAll('form.cp.cp-compact .pw-preview').length===1&&!document.querySelector('form.cp.cp-compact [aria-busy=true]')`, 60000)
    await set('form.cp.cp-compact textarea.cp-text', 'Também vi! A foto ficou assim aqui.')
    await sleep(300)
    await snap('13b-resposta-com-imagem', { selector: 'form.cp.cp-compact' })
  })

  await state('14-foco-teclado', async () => {
    await feed()
    await set('form.cp textarea.cp-text', 'Navegando só com o teclado.')
    await ev(`document.querySelector('form.cp textarea.cp-text').focus()`)
    for (let i = 0; i < 4; i++) await key('Tab', 'Tab', 9)
    await sleep(300)
    await snap('14-foco-teclado')
  })

  await state('15-arabe', async () => {
    await feed('ar')
    await set('form.cp textarea.cp-text', 'مرحبا بالجميع، هذه أول ليلة مع المنظار الجديد.')
    await tool(await ev(`document.querySelectorAll('form.cp .cp-tool[aria-label]')[1].getAttribute('aria-label')`))
    await sleep(300)
    await snap('15-arabe')
  })

  await state('16-cores-forcadas', async () => {
    await feed()
    await tool('Título')
    await set('form.cp textarea.cp-text', 'Como fica com as cores do sistema.')
    await snap('16-cores-forcadas', { themes: ['l'], forced: true })
  })

  await state('17-japones', async () => {
    await feed('ja')
    await tool(await ev(`document.querySelectorAll('form.cp .cp-tool[aria-label]')[1].getAttribute('aria-label')`))
    await sleep(300)
    await snap('17-japones')
  })
  await state('18-resposta-no-visualizador', async () => {
    // the viewer of moments offers the reply only on the cards a rover draws, and the reference relay draws none: the same wrapper the
    // viewer has (dark frame in the middle of three columns, the area at the bottom that scrolls) is built around the real reply box, so what is looked at is this card
    // inside the viewer's own CSS. An approximation of the page, said so in the report.
    await feed()
    await set('form.cp textarea.cp-text', 'Mais uma noite de céu aberto no terraço, quem aparece?')
    await ev(`document.querySelector('form.cp button[type=submit]').click()`)
    await waitFor(`!!document.querySelector('form.cp .callout-ok')`, 45000)
    const post = (await relay('/v1/postagens?ordem=novas&limite=20')).json.itens.find((i) => /Mais uma noite de céu aberto/.test(JSON.stringify(i.envelope.objeto)))
    assert.ok(post, 'the post exists')
    await pilot.goto(`${SITE}/pt/p/${post.envelope.objeto.id}`)
    await waitFor(`!!document.querySelector('form.cp.cp-compact textarea.cp-text')`)
    await ev(`(()=>{const form=document.querySelector('form.cp.cp-compact');const screen=document.createElement('div');screen.className='moments-screen';const stage=document.createElement('section');stage.className='moment-stage';const frame=document.createElement('figure');frame.className='moment-frame';frame.id='viewer-proof';const bottom=document.createElement('div');bottom.className='moment-bottom';form.parentNode.insertBefore(screen,form);screen.appendChild(stage);stage.appendChild(frame);frame.appendChild(bottom);bottom.appendChild(form);const before=document.createElement('span');const after=document.createElement('span');stage.insertBefore(before,frame);stage.appendChild(after)})()`)
    await sleep(400)
    await snap('18a-resposta-no-visualizador', { selector: '#viewer-proof', pad: 6 })
    await set('form.cp.cp-compact textarea.cp-text', 'Eu! Levo a luneta e um café.')
    await sleep(300)
    await snap('18b-resposta-no-visualizador-escrita', { selector: '#viewer-proof', pad: 6 })
  })
  await state('19-foto-do-perfil', async () => {
    photo = true
    await feed()
    const src = `/midia/${FACES[1].hash}.jpg`
    await waitFor(`document.querySelector('form.cp .cp-head img')?.naturalWidth>0`)
    await check('the box shows the photo of the person profile', async () => assert.equal(await ev(`document.querySelector('form.cp .cp-head img').getAttribute('src')`), src))
    await set('form.cp textarea.cp-text', 'Agora com a minha foto. Valeu, @nina.prado!')
    await snap('19a-foto-do-perfil')
    await tool('Pré-visualizar')
    await waitFor(`document.querySelector('form.cp .cp-pv-head img')?.naturalWidth>0`)
    await snap('19b-foto-na-previa')
    photo = false
  })
  console.log(`\n${ok} checks passed. Sheets in ${OUT}. OPEN EACH ONE.`)
} finally {
  try { await pilot?.close() } catch { /* already closed */ }
  for (const c of Object.values(children)) { try { c.kill('SIGTERM') } catch { /* gone */ } }
  api.close()
  proxy.close()
}
