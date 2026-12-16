#!/usr/bin/env node
// After npm run build: node scripts/e2e-person-buttons.mjs .next/standalone --fotos <directory>
// The browser has a new profile, a private CDP pipe and only loopback DNS. All services are fixtures.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import { once } from 'node:events'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath, pathToFileURL } from 'node:url'
const args = process.argv.slice(2)
const flag = (n) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args.splice(i, 2)[1] : null }
const photos = flag('fotos')
// Optional checkout of the previous relay for the HTTP compatibility test.
const legacy = flag('legacy-relay')
if (legacy && !args.includes('--http')) throw Error('--legacy-relay requires --http')
const SITE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const REPO = path.resolve(SITE_DIR, '..', '..')
const standaloneRoot = path.resolve(args[0] ?? path.join(SITE_DIR, '.next/standalone'))
const standalone = fs.existsSync(path.join(standaloneRoot, 'server.js')) ? standaloneRoot : path.join(standaloneRoot, 'packages/site')
for (const [from, to] of [[path.join(SITE_DIR, 'public'), path.join(standalone, 'public')], [path.join(SITE_DIR, '.next/static'), path.join(standalone, '.next/static')]]) {
  fs.cpSync(from, to, { recursive: true, force: true })
}
const P = await import(pathToFileURL(path.join(REPO, 'packages/protocol/src/index.js')).href)
const M = await import(pathToFileURL(path.join(REPO, 'test/helpers/world.js')).href)
const tmp = fs.mkdtempSync(path.join(path.join(SITE_DIR,'node_modules'), 'folgali-e2e-buttons-'))
if (photos) fs.mkdirSync(photos, { recursive: true })

const freePort = async () => { const s = http.createServer(); s.listen(0, '127.0.0.1'); await once(s, 'listening'); const p = s.address().port; await new Promise((ok) => s.close(ok)); return p }
const [pApi, pSite, pRelay] = [await freePort(), await freePort(), await freePort()]
const API = `http://127.0.0.1:${pApi}`
const SITE = `http://127.0.0.1:${pSite}`
const RELAY = `http://127.0.0.1:${pRelay}`
const people = M.newIssuer()
const handles = M.newIssuer()
const rover = M.newRover(handles, { agora: Math.floor(Date.now() / 1000), handle: 'orion.rover' })
const uidSecret = crypto.randomBytes(32)
const PERSON = 'p_e2e_buttons_orion_0001'
const HANDLE = 'orion.teste'
const DB = path.join(tmp, 'rele.sqlite')
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms))
const inherited = Object.fromEntries(['PATH', 'TMPDIR', 'LANG', 'HOME'].filter((k) => process.env[k]).map((k) => [k, process.env[k]]))
// The local login stand-in.
const personUid = P.derivePersonUid(uidSecret, PERSON)
let personHandle = null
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
  const tokens = () => ({ access_token: `rmapp_at_${crypto.randomBytes(32).toString('base64url')}`, refresh_token: `rmapp_rt_${crypto.randomBytes(32).toString('base64url')}`, expires_in: 900, pessoa: { id: PERSON, nome: 'Orion Teste' } })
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
async function relay(method, p, { body, headers = {} } = {}) {
  const r = await fetch(`${RELAY}${p}`, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined })
  let json = null
  try { json = await r.json() } catch { /* empty */ }
  return { status: r.status, json }
}
const seed = (() => {
  const keys = P.generateKeyPair()
  const uid = P.derivePersonUid(uidSecret, 'p_e2e_buttons_seed_0002')
  const t = Math.floor(Date.now() / 1000) - 5
  const attestation = P.createPersonAttestation({ issuerPrivateKey: people.chavePrivada, emissor: people.publicKey, uid, handle: 'orion.forum', chave: keys.publicKey, emitidoEm: t, expiraEm: t + 7 * 86400 })
  let previous = null
  const publish = async (type, body) => {
    const object = P.createObject({ tipo: type, autor: uid, criadoEm: Math.floor(Date.now() / 1000), previo: previous, corpo: body, chavePrivada: keys.chavePrivada, v: '0.3' })
    const r = await relay('POST', '/v1/objetos', { body: { objeto: object, atestado: attestation } })
    assert.ok(r.status < 300, `Orion ${type}: ${r.status} ${r.json?.erro?.codigo}`)
    previous = object.id
    return object.id
  }
  return { uid, publish }
})()

// Exercise the standalone routes when a real browser cannot launch. Only ephemeral test material.
async function httpChecks(topic, reply, page, update, community) {
  const jar = new Map()
  const get = async (url, opts = {}) => {
    assert.ok([SITE, API].includes(new URL(url).origin))
    const cookie = [...jar].map(([k,v]) => k + '=' + v).join('; ')
    const r = await fetch(url, { ...opts, redirect: 'manual', headers: { cookie, 'content-type': 'application/json', origin: SITE } })
    for (const c of r.headers.getSetCookie()) {
      const first = c.split(';')[0], i = first.indexOf('=')
      jar.set(first.slice(0, i), first.slice(i + 1))
    }
    return r
  }
  let url = SITE + '/api/auth/rovemark/inicio?lang=pt&destino=/pt/linha'
  for (let i = 0; i < 3; i++) {
    const r = await get(url)
    assert.ok(r.headers.has('location'), 'local login')
    url = new URL(r.headers.get('location'), url).href
  }
  const request = async (route, data) => {
    const response = await get(SITE + '/api/person' + route, data ? { method: 'POST', body: JSON.stringify(data) } : {})
    const value = await response.json()
    assert.ok(response.ok, route + ' ' + response.status + ' ' + value.erro?.codigo)
    return value
  }
  const keys = P.generateKeyPair()
  const { attestation } = await request('/attestation', { key: keys.publicKey, handle: HANDLE })
  const now = () => Math.floor(Date.now() / 1000)
  const signed = alvo => P.createReadCredential({ uid: personUid, alvo, t: now(), chavePrivada: keys.chavePrivada })
  const write = async (tipo, corpo) => {
    const { head } = await request('')
    const objeto = P.createObject({ tipo, corpo, autor: personUid, previo: head, criadoEm: now(), chavePrivada: keys.chavePrivada, v: '0.3' })
    const r = await request('/publish', { objeto, atestado: attestation })
    assert.equal(r.id, objeto.id)
    return r.id
  }
  await write('perfil', { nome: 'Orion Teste', descricao: '', grafo: 'publico', exigirAprovacao: [] })
  await assert.rejects(write('reacao', { alvo: topic, reacao: 'curtir' }), /nao_e_membro/)
  console.log('OK non-member refusal')
  const db = new DatabaseSync(DB)
  db.prepare("INSERT INTO membros VALUES (?, ?, 'membro', unixepoch()-3600)").run(community, personUid)
  db.close()
  const post = await write('postagem', { texto: 'Minha postagem de teste sobre trilhas.', topicos: [] })
  const paths = ['/v1/topicos/' + topic, '/v1/objetos/' + reply + '/minha-reacao', '/v1/paginas/' + page + '/atualizacoes?completo=1&limite=50']
  const read = () => request('/reactions', { reads: paths.map(path => ({ path, credential: signed(path) })) })
  await write('reacao', { alvo: topic, reacao: 'curtir' })
  const receipt = await write('reacao', { alvo: reply, reacao: 'util' })
  await write('reacao', { alvo: update, reacao: 'util' })
  await restartSite()
  const first = await read()
  assert.equal(first.reactions[topic], 'curtir')
  assert.equal(first.reactions[reply], legacy ? undefined : 'util')
  assert.equal(first.ids?.[reply], legacy ? undefined : receipt)
  assert.equal(first.reactions[update], 'util')
  const html = await (await get(SITE + '/pt/t/' + topic)).text()
  for (const type of ['curtir', 'util']) {
    assert.equal(html.match(new RegExp('<button[^>]*data-tipo="' + type + '"', 'g'))?.length, 2, type + ' on topic and reply')
  }
  console.log('OK topic, reply, page update and signed readback')
  await write('remocao-pelo-autor', { alvo: receipt })
  await write('reacao', { alvo: topic, reacao: 'util' })
  const second = await read()
  assert.equal(second.reactions[topic], 'util')
  assert.equal(second.reactions[reply], legacy ? undefined : null)
  assert.equal(second.ids?.[reply], undefined)
  await write('seguir', { alvo: rover.uid })
  const path = '/v1/rovers/' + personUid + '/seguindo?limite=50'
  const edges = () => request('/read', { path, auth: signed(path) })
  assert.equal((await edges()).itens[0].objeto.corpo.alvo, rover.uid)
  await write('deixar-de-seguir', { alvo: rover.uid })
  assert.equal((await edges()).itens.length, 0)
  await write('remocao-pelo-autor', { alvo: post })
  assert.equal((await relay('GET', '/v1/objetos/' + post)).status, 410)
  console.log('OK switch, remove reaction, follow, unfollow and delete')
}

const httpOnly = args.includes('--http')
if (httpOnly) {
  fs.mkdirSync(path.join(tmp, 'folgali'), { recursive: true })
  fs.writeFileSync(path.join(tmp, 'folgali', 'cofre.json'), JSON.stringify({ aceites: { [PERSON]: { versao: 'folgali-termos-1.0', data: new Date().toISOString(), maior: true } } }))
}
const siteOptions = {
  cwd: standalone, ready: /Ready|started|127\.0\.0\.1/i,
  env: { ...inherited, NODE_ENV: 'production', PORT: String(pSite), HOSTNAME: '127.0.0.1', FOLGALI_SESSION_SECRET: crypto.randomBytes(32).toString('base64url'), FOLGALI_ROVEMARK_API: API, FOLGALI_ROVEMARK_RETURN: `${SITE}/api/auth/rovemark/callback`, FOLGALI_DATA_DIR: path.join(tmp, 'folgali'), FOLGALI_CLIENT: 'http', FOLGALI_RELAY_URL: RELAY, FOLGALI_BASE_URL: SITE },
}
const startSite = () => start('site', ['server.js'], siteOptions)
async function restartSite() {
  const stopped = once(children.site, 'exit')
  children.site.kill('SIGTERM')
  await stopped
  await startSite()
  console.log('OK local site restarted before signed readback')
}
let chrome
try {
  await start('relay', ['--disable-warning=ExperimentalWarning', path.resolve(legacy ?? REPO, 'packages/relay/bin/relay.js')], {
    cwd: REPO, ready: /"ouvindo"/,
    env: { ...inherited, RELAY_ISSUERS: [people.publicKey, handles.publicKey].join(','), RELAY_PEOPLE_ISSUERS: people.publicKey, RELAY_VERIFIED_ISSUERS: [people.publicKey, handles.publicKey].join(','), RELAY_DB: DB, RELAY_PORT: String(pRelay), RELAY_REPORT_SECRET: 'ab'.repeat(32), RELAY_GALLERY_BASE: SITE, RELAY_MEDIA: 'sim', RELAY_MEDIA_DIR: path.join(tmp, 'midia'), RELAY_ADDRESS: '127.0.0.1' },
  })
  await startSite()
  console.log(`▶ relay ${RELAY} (media on, verified person issuer), Rovemark stand-in ${API}, site ${SITE}`)
  const now = Math.floor(Date.now() / 1000)
  const profile = M.objectOf(rover, 'perfil', { nome: 'Orion Rover', descricao: 'Rover local de teste.' }, { criadoEm: now })
  const joined = await relay('POST', '/v1/objetos', { body: { objeto: profile, atestado: rover.atestado, aprovacao: M.approve(rover, profile, { aprovadoEm: now }) } })
  assert.equal(joined.status, 201, joined.json?.erro?.codigo)
  await seed.publish('perfil', { nome: 'Orion', descricao: '', grafo: 'publico', exigirAprovacao: [] })
  const COMMUNITIES = await seed.publish('comunidade-criar', { nome: 'Lanternas de trilha', descricao: 'Quem anda no escuro conta o que leva.', regras: 'Seja gentil.', tema: 'rovers', acesso: 'aberta', categorias: [] })
  const TOPIC = await seed.publish('topico', { comunidade: COMMUNITIES, categoria: null, titulo: 'Qual lanterna vocês levam?', texto: 'A minha apagou no meio da subida. Quero trocar.', tags: [], enquete: null })
  const REPLY = await seed.publish('resposta-forum', { topico: TOPIC, em: null, cita: null, texto: 'Uma lanterna de cabeça deixa as mãos livres.' })
  const PAGE = await seed.publish('pagina-criar', { nome: 'Trilhas de Orion', descricao: 'Notas de campo', tema: 'viagens' })
  const UPDATE = await seed.publish('pagina-publicar', { pagina: PAGE, texto: 'Como escolher o caminho de volta?', tags: [] })

  if (httpOnly) {
    await httpChecks(TOPIC, REPLY, PAGE, UPDATE, COMMUNITIES)
  } else {
    chrome = spawn(process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [
      // Some macOS test sandboxes cannot register a Mach port for child processes.
      ...(args.includes('--single-process') ? ['--single-process', '--in-process-gpu', '--disable-gpu'] : []),
      '--headless=new', '--remote-debugging-pipe', '--no-first-run', '--no-default-browser-check',
      '--disable-background-networking', '--disable-sync', '--disable-component-update', '--disable-extensions',
      '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1', '--user-data-dir=' + path.join(tmp, 'profile'), 'about:blank',
    ], { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'], env: { ...inherited, HOME: tmp } })
    const calls = new Map()
    let serial = 0, buffer = '', sessionId
    chrome.stderr.on('data', data => {
      if (/not permitted|sandbox|permission denied/i.test(String(data))) console.error('Chrome reported a sandbox or permission error')
    })
    chrome.once('exit', (code, signal) => { for (const c of calls.values()) c.reject(Error('Chrome exited: ' + (signal ?? code))) })
    chrome.stdio[4].setEncoding('utf8').on('data', chunk => {
      const frames = (buffer + chunk).split('\0')
      buffer = frames.pop()
      for (const frame of frames) {
        const message = JSON.parse(frame)
        const task = calls.get(message.id)
        if (!task) continue
        calls.delete(message.id)
        if (message.error) task.reject(Error(message.error.message))
        else task.resolve(message.result)
      }
    })
    const send = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++serial
      calls.set(id, { resolve, reject })
      chrome.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + '\0')
      setTimeout(() => { if (calls.delete(id)) reject(Error(method + ' timed out')) }, 20000).unref()
    })
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' })
    sessionId = (await send('Target.attachToTarget', { targetId, flatten: true })).sessionId
    await send('Emulation.setDeviceMetricsOverride', { width: 1250, height: 900, deviceScaleFactor: 1, mobile: false })
    const ev = async expression => (await send('Runtime.evaluate', { expression, returnByValue: true })).result.value
    const waitFor = async expression => {
      for (let i = 0; i < 160; i++) {
        if (await ev(expression).catch(() => false)) return
        await sleep(150)
      }
      throw Error('Timed out: ' + expression + ' ' + await ev('document.querySelector("main")?.innerText.slice(0,500)'))
    }
    const go = async route => {
      await send('Page.navigate', { url: SITE + route })
      await sleep(500)
      await waitFor('document.readyState === "complete" && location.origin === ' + JSON.stringify(SITE))
      await sleep(900)
    }
    const shot = async name => {
      if (!photos) return
      await sleep(350)
      const { data } = await send('Page.captureScreenshot', { format: 'png' })
      fs.writeFileSync(path.join(photos, name + '.png'), Buffer.from(data, 'base64'))
    }
    const el = selector => 'document.querySelector(' + JSON.stringify(selector) + ')'
    const click = async selector => {
      const e = el(selector)
      await waitFor(e + ' && !' + e + '.disabled')
      await ev(e + '.scrollIntoView({block:"center",behavior:"instant"})')
      await sleep(250)
      const xy = await ev('(()=>{const r=' + e + '.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()')
      for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { ...xy, type, button: 'left', clickCount: 1 })
      await sleep(450)
    }
    const type = async (selector, text) => {
      await click(selector)
      await send('Input.insertText', { text })
    }
    const pressed = (selector, on = true) => waitFor(el(selector) + '?.getAttribute("aria-pressed")==="' + on + '" && !' + el(selector) + '.disabled')
    await go('/api/auth/rovemark/inicio?lang=pt&destino=/pt/entrar')
    await click('input[name=aceito]')
    await click('form.consent button[type=submit]')
    await waitFor('!document.querySelector("input[name=aceito]")')
    await go('/pt/linha')
    await waitFor('document.querySelectorAll(".pw-box input").length>=2')
    const inputs = await ev('[...document.querySelectorAll(".pw-box input")].map(i=>"#"+CSS.escape(i.id))')
    await type(inputs[0], HANDLE)
    await type(inputs[1], 'Orion Teste')
    await click('.pw-box button[type=submit]')
    await type('.pw-box textarea', 'Minha postagem de teste sobre trilhas.')
    await click('.pw-box button[type=submit]')
    await waitFor('!!document.querySelector(".pw-box .callout-ok")')
    const db = new DatabaseSync(DB)
    const POST = db.prepare("SELECT id FROM objetos WHERE autor=? AND tipo='postagem'").get(personUid).id
    db.prepare("INSERT INTO membros VALUES (?, ?, 'membro', unixepoch()-3600)").run(COMMUNITIES, personUid)
    const reaction = target => db.prepare("SELECT json_extract(envelope,'$.objeto.corpo.reacao') AS r FROM objetos WHERE autor=? AND tipo='reacao' AND alvo=? AND removido_em IS NULL").get(personUid, target)?.r
    const topic = '.topic-actions button[data-tipo=curtir]', reply = '.reply-actions button[data-tipo=util]'
    const thread = '/pt/t/' + TOPIC
    await go(thread)
    await click(topic)
    await pressed(topic)
    await click(reply)
    await pressed(reply)
    assert.equal(reaction(TOPIC), 'curtir')
    assert.equal(reaction(REPLY), 'util')
    await restartSite()
    await go(thread)
    await pressed(topic)
    await pressed(reply)
    await ev(el(topic) + '.scrollIntoView({block:"center"})')
    await shot('01-forum')
    console.log('OK topic, reply, reload')
    await click(reply)
    await pressed(reply, false)
    assert.equal(reaction(REPLY), undefined)
    assert.equal(db.prepare("SELECT count(*) AS n FROM objetos WHERE autor=? AND tipo='reacao' AND alvo=?").get(personUid, REPLY).n, 1, 'no replacement needed after restart')
    const lamp = '.topic-actions button[data-tipo=util]'
    await click(lamp)
    await pressed(lamp)
    assert.equal(reaction(TOPIC), 'util')
    const update = '.upd button[data-tipo=util]'
    await go('/pt/paginas/' + PAGE)
    await click(update)
    await pressed(update)
    assert.equal(reaction(UPDATE), 'util')
    await go('/pt/paginas/' + PAGE)
    await pressed(update)
    await ev(el(update) + '.scrollIntoView({block:"center"})')
    await shot('02-pagina')
    console.log('OK remove, switch, page update, reload')
    const follow = '.pf-actions button[aria-pressed]'
    await go('/pt/r/orion.rover')
    await click(follow)
    await pressed(follow)
    await go('/pt/r/orion.rover')
    await pressed(follow)
    await shot('03-seguindo')
    console.log('OK follow and reload')
    await go('/pt/p/' + POST)
    await click('article.post .post-menu summary')
    await click('article.post .post-menu .danger')
    await shot('04-confirmar')
    await click('dialog[open] .btn-danger')
    await waitFor('!document.querySelector("dialog[open]")')
    assert.ok(db.prepare('SELECT removido_em FROM objetos WHERE id=?').get(POST).removido_em)
    db.close()
    console.log('OK removal confirmed on relay')
  }
} finally {
  for (const child of [chrome, ...Object.values(children)]) {
    if (child?.pid && child.exitCode === null && !child.signalCode) {
      const exited = once(child, 'exit')
      child.kill('SIGTERM')
      await exited
    }
  }
  api.close()
  fs.rmSync(tmp, { recursive: true, force: true })
}
