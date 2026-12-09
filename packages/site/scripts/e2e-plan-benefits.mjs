// Private browser proof with the real Rovemark access/entitlement routes and reference relay.
// Run from the site checkout with ROVEMARK_SOURCE and LOGICA_PILOT, optionally passing an evidence directory.
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { createHash, createHmac, randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { pilotPath } from './pilot-path.mjs'
import { createRelayServer } from '../../relay/src/http.js'
import { newWorld, publish, registeredRover } from '../../../test/helpers/test-relay.js'
import { proveRoverGallery } from './e2e-rover-gallery.mjs'
import { proveRoverBadge } from './e2e-rover-badge.mjs'

const platform = process.env.ROVEMARK_SOURCE
assert.ok(platform, 'a private Rovemark checkout is required')
const siteDir = fileURLToPath(new URL('..', import.meta.url))
const { LogicaPilot } = createRequire(import.meta.url)(pilotPath())
const galleryMode = process.argv.includes('--galeria')
const badgeMode = process.argv.includes('--selo')
assert.ok(!(galleryMode && badgeMode), 'run each journey separately')
const outputArg = process.argv.slice(2).find((arg) => !arg.startsWith('--'))
const output = outputArg ? resolve(outputArg) : null
if (output) mkdirSync(output, { recursive: true, mode: 0o700 })
process.env.RVM_AUTH_DB = ':memory:'
process.env.RVM_FOLGALI_ISSUERS_DB = ':memory:'
process.env.RVM_HANGAR_DIREITOS_DB = ':memory:'

const read = (key) => ({
  RVM_FOLGALI_PRIVATE_PLAN_PREVIEW: 'sim',
  RVM_FOLGALI_PESSOAS_SEMENTE: peopleSeed,
  RVM_FOLGALI_PESSOAS_UID_SEGREDO: uidSecret,
})[key]
const peopleSeed = randomBytes(32).toString('hex')
const uidSecret = randomBytes(32).toString('hex')
const load = (name) => import(pathToFileURL(resolve(platform, 'server', name)).href)
const auth = await load('acesso-app.mjs')
const rights = await load('hangar-direito.mjs')
const issuer = await load('folgali-issuers.mjs')
const tmp = mkdtempSync(join(tmpdir(), 'folgali-plans-'))
const galleryToken = galleryMode ? randomBytes(32).toString('hex') : null
const centralKey = randomBytes(32).toString('hex')
const world = newWorld({ agora: Math.floor(Date.now() / 1000) - 30, ...(galleryMode ? { midia: { dir: join(tmp, 'media') } } : {}) })
const relay = createRelayServer({ rele: world.rele, galleryToken, rajada: { capacidade: 5000, porSegundo: 1000 } })
const rover = registeredRover(world, { grafo: 'publico', perfil: { nome: 'Pipa', listado: true } })
const otherRover = galleryMode ? registeredRover(world, { perfil: { nome: 'Bento' } }) : null
publish(world, rover, 'postagem', { texto: 'Primeira nota da bancada.', topicos: [] })
publish(world, rover, 'postagem', { texto: 'Segunda nota da bancada.', topicos: [] })

const users = [
  { id: 'u_plan_qa_a', status: 'active', nome: 'Pessoa A', nascimento: '1990-01-01' },
  { id: 'u_plan_qa_b', status: 'active', nome: 'Pessoa B', nascimento: '1991-01-01' },
]
const codes = new Map()
const json = (res, code, data) => {
  res.writeHead(code, { 'content-type': 'application/json' })
  res.end(JSON.stringify(data))
}
let origin
let signAs = users[0]
const api = createServer((req, res) => {
  void (async () => {
    const url = new URL(req.url, 'http://127.0.0.1')
    if (url.pathname === '/api/auth/oauth/rovemark/start') {
      const back = new URL(url.searchParams.get('volta'))
      assert.equal(back.href, origin + '/api/auth/rovemark/callback')
      assert.equal(url.searchParams.get('app'), 'folgali')
      const code = randomBytes(24).toString('base64url')
      codes.set(code, { who: signAs, digest: url.searchParams.get('desafio') })
      back.searchParams.set('codigo', code)
      back.searchParams.set('estado', url.searchParams.get('estado'))
      res.writeHead(303, { location: back.toString() })
      return res.end()
    }
    const body = async () => {
      const buffers = []
      for await (const chunk of req) buffers.push(chunk)
      return JSON.parse(Buffer.concat(buffers).toString('utf8'))
    }
    if (url.pathname === '/api/auth/app/exchange') {
      const { codigo, verificador } = await body()
      const state = codes.get(codigo)
      if (!state || createHash('sha256').update(verificador).digest('base64url') !== state.digest) {
        return json(res, 400, { codigo: 'pedido_invalido' })
      }
      codes.delete(codigo)
      return json(res, 200, auth.abrir({ app: 'folgali', userId: state.who.id, nome: state.who.nome, adult: true }))
    }
    if (url.pathname === '/api/auth/app/revoke') {
      auth.revogarPorFicha((await body()).token)
      return json(res, 200, { ok: true })
    }
    const handled = await issuer.routes(req, res, url.pathname, {
      ler: read, json, rateLimit: () => ({ ok: true }), ip: () => '127.0.0.1',
      store: { usuarioPorId: (id) => users.find((user) => user.id === id) },
    })
    if (!handled) json(res, 404, { codigo: 'rota' })
  })().catch(() => {
    if (!res.headersSent) json(res, 500, { codigo: 'fixture' })
    else res.destroy()
  })
})

async function listen(server) {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return server.address().port
}
async function close(server) {
  if (!server.listening) return
  server.closeAllConnections()
  await new Promise((done) => server.close(done))
}

const local = (port) => 'http://127.0.0.1:' + port
const grant = (who, plano, estado = 'ativa') => rights.alimentar(who.id, 'stripe', { plano, estado })
const planPage = '/pt/configuracoes/beneficios'
let app, browser, visitor, outbox, serverLog = ''
const benchLogs = []
async function appearance(plan) {
  const actual = await browser.page.eval(`({
    plan: document.querySelector('[data-account-plan]')?.dataset.accountPlan,
    badge: document.querySelector('[data-plan-badge]')?.dataset.planBadge ?? null,
    selected: document.querySelector('.plan-preview thead [data-selected=true]')?.textContent,
    examples: [...document.querySelectorAll('.plan-examples dd')].map(el => el.textContent),
    noCommerce: [...document.querySelectorAll('.plan-preview form')].every(el => el.method === 'get' && new URL(el.action).pathname === location.pathname),
    rovs: document.querySelector('.plan-preview tbody tr:last-child')?.textContent,
    body: document.querySelector('.plan-preview')?.innerText
  })`)
  assert.equal(actual.plan, plan)
  assert.equal(actual.badge, plan === 'gratis' ? null : plan)
  assert.equal(actual.noCommerce, true)
  assert.doesNotMatch(actual.body, /R\$|US\$|1\.500|4\.000/)
  assert.match(actual.rovs, /A confirmar/)
  return actual
}
async function waitFor(expr, target = browser) {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (await target.page.eval(expr).catch(() => false)) return
    await sleep(150)
  }
  const path = await target.page.eval('location.origin + location.pathname').catch(() => 'unknown page')
  throw new Error('the private page did not reach the expected state at ' + path)
}
async function signIn(who) {
  signAs = who
  await browser.goto(origin + '/api/auth/rovemark/inicio?lang=pt&destino=/pt/entrar')
  await waitFor("!!document.querySelector('.join-signed-in') || Object.keys(document.querySelector('input[name=aceito]') ?? {}).some(k => k.startsWith('__reactProps'))")
  await browser.page.eval("document.querySelector('input[name=aceito]')?.click();document.querySelector('form.consent button[type=submit]')?.click()")
  await waitFor("location.pathname === '/pt/linha' || !!document.querySelector('.join-signed-in')")
}
async function savePicture(file, mobile, detailSelector = null, target = browser) {
  if (!output) return
  const width = mobile ? 390 : 1440
  await target.page.send('Emulation.setDeviceMetricsOverride', { width, height: mobile ? 1050 : 1200, deviceScaleFactor: mobile ? 2 : 1, mobile })
  await target.page.send('Emulation.setTouchEmulationEnabled', { enabled: mobile, maxTouchPoints: 1 })
  await target.page.eval("localStorage.setItem('rn-tema','claro');document.documentElement.dataset.tema='claro';window.scrollTo(0,0)")
  if (detailSelector) await target.page.eval(`document.querySelector(${JSON.stringify(detailSelector)})?.scrollIntoView({ block: 'center' })`)
  await target.page.eval('document.fonts.ready.then(() => true)')
  await sleep(250)
  assert.equal(await target.page.eval('document.documentElement.scrollWidth <= innerWidth'), true)
  const image = await target.page.send('Page.captureScreenshot', { format: 'png', fromSurface: true })
  writeFileSync(join(output, file), Buffer.from(image.data, 'base64'), { mode: 0o600 })
}
const snapshots = { gratis: ['0', '0', 'Fora do plano', 'Fora do plano'], plus: ['24', '0', 'Fora do plano', 'Fora do plano'], pro: ['94', '2', 'Disponível', 'Disponível'], max: ['Sem teto previsto', '4', 'Disponível', 'Disponível'] }

async function connectRovers(user, rovers) {
  const raw = JSON.stringify({ pessoa: auth.idDaPessoa('folgali', user.id), rovers })
  const t = Math.floor(Date.now() / 1000)
  const sig = createHmac('sha256', centralKey).update(`${t}.${raw}`).digest('hex')
  const r = await fetch(origin + '/api/rovemark/hangar-rovers', {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-rvm-assinatura': `t=${t},v1=${sig}` }, body: raw,
  })
  assert.equal(r.status, 200, 'fixture Hangar ownership list was accepted')
}

const openBrowser = (name) => new LogicaPilot({
  headless: true, width: 1440, height: 1100, userDataDir: join(tmp, name),
  extraArgs: ['--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
}).launch()

async function proveGalleryErasure() {
  process.env.RVM_HANGAR_EVENTOS_DB = join(tmp, 'events.sqlite')
  process.env.RVM_HANGAR_EVENTOS_URL = ''
  process.env.RVM_FOLGALI_API = ''
  outbox = await load('hangar-eventos.mjs')
  const [a, b] = users.map((user) => auth.idDaPessoa('folgali', user.id))
  const photosOf = (person) => world.store.um(
    'SELECT count(*) AS n FROM rover_galeria WHERE conta = :account',
    { account: createHash('sha256').update('folgali/galeria/conta\n' + person).digest('base64url') },
  ).n
  assert.deepEqual([photosOf(a), photosOf(b)], [6, 1])
  const now = Date.now()
  const read = (key) => ({ RVM_FOLGALI_API: origin, RVM_FOLGALI_SEGREDO: centralKey })[key]
  const pending = () => outbox._db.prepare('SELECT tentativas FROM folgali_contas_apagadas').get()?.tentativas
  let sent
  outbox.enfileirarExclusaoFolgali(a, now)
  await outbox.entregarExclusoesFolgali({
    agora: now, ler: read, buscar: async () => new Response(null, { status: 503 }),
  })
  assert.equal(pending(), 1)
  assert.equal(photosOf(a), 6)
  await outbox.entregarExclusoesFolgali({
    agora: now + 30_000, ler: read, buscar: async (url, init) => {
      assert.equal(url, origin + '/api/rovemark/conta-apagada')
      sent = init
      const response = await fetch(url, init)
      assert.equal(response.status, 200)
      return response
    },
  })
  assert.ok(sent)
  assert.equal(pending(), undefined)
  assert.equal((await fetch(origin + '/api/rovemark/conta-apagada', sent)).status, 200)
  assert.deepEqual([photosOf(a), photosOf(b)], [0, 1])
  console.log('Exclusão integrada: 503 injetado retém a fila, reentrega assinada em loopback retorna 200, repetição é idempotente e o álbum de outro titular fica intacto.')
}

try {
  const relayPort = await listen(relay)
  const apiPort = await listen(api)
  const probe = createServer()
  const port = await listen(probe)
  await close(probe)
  origin = local(port)
  const childEnv = Object.fromEntries(['PATH', 'HOME', 'TMPDIR', 'LANG'].filter((k) => process.env[k]).map((k) => [k, process.env[k]]))
  app = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'dev', '--hostname', '127.0.0.1', '--port', String(port)], {
    cwd: siteDir, env: {
      ...childEnv, NEXT_TELEMETRY_DISABLED: '1', FOLGALI_PRIVATE_PLAN_PREVIEW: 'sim', FOLGALI_INDEXABLE: 'sim',
      FOLGALI_CLIENT: 'http', FOLGALI_RELAY_URL: local(relayPort), FOLGALI_ROVEMARK_API: local(apiPort),
      FOLGALI_BASE_URL: origin, FOLGALI_ROVEMARK_RETURN: origin + '/api/auth/rovemark/callback',
      FOLGALI_DATA_DIR: join(tmp, 'site'), FOLGALI_SESSION_SECRET: randomBytes(32).toString('hex'),
      ...(galleryMode || badgeMode ? { RVM_FOLGALI_SECRET: centralKey } : {}),
      ...(galleryMode ? { FOLGALI_PRIVATE_ROVER_GALLERY: 'sim', FOLGALI_ROVER_GALLERY_TOKEN: galleryToken } : {}),
      ...(badgeMode ? { FOLGALI_PUBLIC_ROVER_BADGE: 'sim' } : {}),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  for (const stream of [app.stdout, app.stderr]) stream.on('data', (d) => { serverLog = (serverLog + d).slice(-5000) })
  let ready = false
  for (let tries = 0; tries < 180 && app.exitCode === null; tries++) {
    const response = await fetch(origin + '/saude', { signal: AbortSignal.timeout(300) }).catch(() => null)
    if (response?.ok) { ready = true; break }
    await sleep(250)
  }
  assert.ok(ready, 'Next did not start')
  const anonymous = await fetch(origin + planPage + '?plano=max')
  assert.equal(anonymous.status, 404)
  assert.match(anonymous.headers.get('x-robots-tag') ?? '', /noindex/)
  browser = await openBrowser('browser')
  await signIn(users[0])
  if (galleryMode) {
    await proveRoverGallery({ siteDir, origin, browser, grant, auth, users, signIn, waitFor, savePicture, connectRovers, rovers: [rover, otherRover] })
    await proveGalleryErasure()
  } else if (badgeMode) {
    visitor = await openBrowser('visitor')
    await proveRoverBadge({ origin, browser, visitor, grant, users, signIn, waitFor, savePicture, connectRovers, rover })
  } else {
    const feed = async () => {
      await browser.goto(origin + '/pt/linha?ordem=novas')
      await waitFor("document.querySelectorAll('.lista-postagens .post').length === 2")
      return browser.page.eval("document.querySelector('.lista-postagens')?.innerText.match(/(?:Primeira|Segunda) nota da bancada\\./g) ?? []")
    }
    const before = await feed()
    assert.equal(before.length, 2)
    for (const tier of ['gratis', 'plus', 'pro', 'max', 'plus', 'gratis']) {
      grant(users[0], tier === 'plus' ? 'pessoal' : tier, tier === 'gratis' ? 'expirada' : 'ativa')
      await browser.goto(origin + planPage)
      assert.deepEqual((await appearance(tier)).examples, snapshots[tier])
      if (tier === 'plus' && !benchLogs.includes('plus')) await savePicture('desktop-plus.png', false)
      if (tier === 'pro') await savePicture('desktop-pro.png', false)
      if (tier === 'max') {
        await savePicture('celular-max.png', true)
        await savePicture('celular-max-limites.png', true, '.plan-examples')
        assert.deepEqual(await feed(), before)
      }
      benchLogs.push(tier)
    }
    await browser.page.eval("document.querySelector('button[name=plano][value=max]').click()")
    await waitFor("location.search === '?plano=max' && !!document.querySelector('.plan-preview')")
    assert.equal((await appearance('gratis')).selected, 'Max')
    assert.deepEqual(await feed(), before)
    auth.revogarTodosDe(users[0].id, 'folgali')
    const denied = await browser.page.eval(`fetch(${JSON.stringify(planPage)},{cache:'no-store'}).then(async r=>[r.status,(await r.text()).includes('data-account-plan')])`)
    assert.deepEqual(denied, [404, false])
    grant(users[1], 'pro')
    await signIn(users[1])
    await browser.goto(origin + planPage)
    assert.deepEqual((await appearance('pro')).examples, snapshots.pro)
    const [pageCache, html] = await browser.page.eval(`fetch(${JSON.stringify(planPage)},{cache:'no-store'}).then(async r=>[r.headers.get('cache-control'),await r.text()])`)
    assert.match(pageCache ?? '', /no-store/)
    assert.doesNotMatch(html, /rmapp_(?:at|rt)_|u_plan_qa_/)
    console.log('Planos na mesma sessão: ' + benchLogs.join(' → '))
    console.log('Confirmados: comparação independente, feed com a mesma ordem, revogação com 404, troca de pessoa e resposta sem cache.')
  }
  console.log('Revisões: Folgali ' + execFileSync('git', ['rev-parse','HEAD'], { cwd: siteDir, encoding: 'utf8' }).trim()
    + '; Rovemark ' + execFileSync('git', ['rev-parse','HEAD'], { cwd: platform, encoding: 'utf8' }).trim())
} catch (e) {
  if (output) writeFileSync(join(output, 'site-erro.log'), serverLog.replace(/([?&](?:codigo|estado)=)[^&\s]*/g, '$1[redigido]'), { mode: 0o600 })
  throw e
} finally {
  await visitor?.close()
  await browser?.close()
  if (app && app.exitCode === null) {
    const exited = once(app, 'exit')
    app.kill('SIGTERM')
    await Promise.race([exited, sleep(3000, undefined, { ref: false })])
    if (app.exitCode === null && app.signalCode === null) app.kill('SIGKILL')
  }
  await Promise.all([close(api), close(relay)])
  world.store.fechar()
  issuer._db.close()
  outbox?._db.close()
  rmSync(tmp, { recursive: true, force: true })
}
