// SPDX-License-Identifier: AGPL-3.0-or-later
// Account, OAuth and attestation stand-ins. These services own only synthetic accounts and loopback sockets.
import { createHash, randomBytes, sign, X509Certificate } from 'node:crypto'
import { createServer as httpServer } from 'node:http'
import { createServer as httpsServer } from 'node:https'
import { connect } from 'node:net'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createHandleAttestation, PUBLIC_KEY_RE } from '../../packages/protocol/src/index.js'
import { createRelayServer } from '../../packages/relay/src/http.js'
import { Relay } from '../../packages/relay/src/relay.js'
import { Store } from '../../packages/relay/src/store.js'
import { TestPeopleIssuer } from '../../packages/relay/src/test-people-issuer.js'
import { localCertificate } from './issuer-https.js'
import { newIssuer, newUid, objectOf } from './world.js'
import { newPersonInWorld } from './test-relay.js'

export const HANGAR_REVISION = '21edd0c55b7951a22e31541315926779adaec70d'
export const QA_HOSTS = Object.freeze({ platform: 'rovemark.qa.test', account: 'hangar-api.qa.test' })
const BUNDLE_HOSTS = ['api.rovemark.co', 'api.roverhangar.com']
const LOOPBACK = '127.0.0.1'
const CALLBACK = 'roverhangar://auth'
const CODE_TTL_MS = 60_000
const ACCESS_TTL_MS = 900_000
const rand = () => randomBytes(32).toString('base64url')
const digest = (x) => createHash('sha256').update(x).digest('base64url')
const claims = (x) => Buffer.from(JSON.stringify(x)).toString('base64url')
const reply = (res, status, body) => {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  res.end(JSON.stringify(body))
}
const ok = (res, dados) => reply(res, 200, { ok: true, dados })
const deny = (res, status, codigo) => reply(res, status, { ok: false, erro: { codigo } })

async function json(req) {
  if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] ?? '')) throw new Error('corpo')
  let length = 0
  const chunks = []
  for await (const chunk of req) {
    length += chunk.length
    if (length > 4096) throw new Error('corpo')
    chunks.push(chunk)
  }
  const value = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new Error('corpo')
  return value
}

async function listen(server) {
  await new Promise((accept, reject) => {
    server.once('error', reject)
    server.listen(0, LOOPBACK, () => { server.off('error', reject); accept() })
  })
  return server.address().port
}

const close = (server) => new Promise((done) => {
  server?.closeAllConnections()
  if (server?.listening) server.close(done)
  else done()
})

/** A restricted transport for QA. CONNECT is translated only to this fixture, with no DNS lookup or external upstream. */
function fixtureProxy(hosts, target, sockets) {
  const proxy = httpServer((_req, res) => deny(res, 405, 'metodo_nao_permitido'))
  const allowed = new Set(hosts.map((host) => `${host}:443`))
  proxy.on('connect', (req, client, head) => {
    if (!allowed.has(req.url)) {
      client.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n')
      return
    }
    const upstream = connect(target, LOOPBACK)
    for (const socket of [client, upstream]) {
      sockets.add(socket)
      socket.once('close', () => sockets.delete(socket))
    }
    upstream.once('connect', () => {
      client.write('HTTP/1.1 200 Connection Established\r\n\r\n')
      if (head.length) upstream.write(head)
      upstream.pipe(client)
      client.pipe(upstream)
    })
    const finish = () => { upstream.destroy(); client.destroy() }
    client.on('error', finish).on('close', finish)
    upstream.on('error', finish).on('close', finish)
  })
  return proxy
}

async function loadContracts(hangar) {
  const contracts = pathToFileURL(join(resolve(hangar), 'app/shared/contratos/')).href
  return {
    ...(await import(new URL('handle.js', contracts))),
    ...(await import(new URL('folgali.js', contracts))),
  }
}

export async function startHangarStub({ hangar, agora = Date.now, menor = false, bancada = false } = {}) {
  const contract = await loadContracts(hangar)
  const root = await mkdtemp(join(tmpdir(), 'hangar-qa-'))
  const profileDir = join(root, 'perfil')
  const relayIssuer = newIssuer()
  const accessIssuer = newIssuer()
  const people = new TestPeopleIssuer({ relogio: () => Math.floor(agora() / 1000) })
  const pessoa = { nome: 'Conta Sintética', email: 'conta@example.test' }
  const conta = `qa-${rand().slice(0, 12)}`
  const date = (ms) => new Date(ms).toISOString()
  const plan = { pessoa, conta, planoHangar: 'plus', pro: false, semChave: 'fixture' }
  const consent = { adult: !menor, minor: menor, country: 'BR' }
  const codes = new Map()
  const access = new Map()
  const refresh = new Map()
  const profiles = new Map()
  const switches = new Map()
  const revoked = new Map()
  let revocationVersion = 1
  const hosts = [...Object.values(QA_HOSTS), ...(bancada ? BUNDLE_HOSTS : [])]
  const sockets = new Set()
  const provider = {
    nome: 'fixture-hangar',
    trustedIssuers: () => [relayIssuer.publicKey, people.publicKey],
    revogados: () => [...revoked.values()],
    get versao() { return revocationVersion },
  }
  const revoke = (profile) => {
    revoked.set(profile.uid, { emissor: relayIssuer.publicKey, uid: profile.uid })
    revocationVersion++
  }
  const reenroll = (profile) => {
    if (revoked.get(profile.uid)?.ate !== undefined || !revoked.has(profile.uid)) return
    revoked.set(profile.uid, { emissor: relayIssuer.publicKey, uid: profile.uid, ate: Math.floor(agora() / 1000) + 1 })
    revocationVersion++
  }
  const onFolgali = (profile) => profile.visibilidade === 'publico' && switches.get(profile.roverId)?.onFolgali !== false
  const roverState = (profile) => ({
    roverId: profile.roverId, uid: profile.uid, handle: profile.handle,
    onFolgali: onFolgali(profile), changedAt: switches.get(profile.roverId)?.changedAt ?? 0,
  })
  let cert, account, proxy, store, port
  let stopped = false

  const publicState = () => ({
    version: contract.FOLGALI_CONSENT_VERSION,
    ...contract.folgaliLegalState(consent),
    rovers: [...profiles.values()].filter((p) => p.visibilidade === 'publico').map(roverState),
  })
  function tokens(family) {
    const expires = agora() + ACCESS_TTL_MS
    const body = `${claims({ alg: 'EdDSA', typ: 'JWT' })}.${claims({ sub: conta, conta, exp: Math.floor(expires / 1000), jti: rand() })}`
    const token = `${body}.${sign(null, Buffer.from(body), accessIssuer.chavePrivada).toString('base64url')}`
    family.current = rand()
    access.set(token, { family, expires })
    refresh.set(family.current, family)
    return { ...plan, acesso: token, renovacao: family.current, expiraEm: date(expires) }
  }
  const validAccess = (value) => {
    const entry = access.get(value?.match(/^Bearer (\S+)$/)?.[1])
    return entry && !entry.family.revoked && entry.expires > agora()
  }

  async function handle(req, res, relay) {
    const authority = req.headers.host
    const local = authority === `${LOOPBACK}:${port}`
    if (!local && !hosts.includes(authority)) return deny(res, 404, 'nao_encontrado')
    if (req.headers.origin) return deny(res, 403, 'origem')
    if (!req.url?.startsWith('/') || req.url.startsWith('//')) return deny(res, 400, 'caminho')
    const path = new URL(req.url, 'https://fixture.invalid')
    const { pathname } = path
    const { method } = req

    if (local && pathname.startsWith('/relay/')) {
      req.url = req.url.slice('/relay'.length)
      return relay(req, res)
    }
    if (method === 'GET' && pathname === '/api/auth/metodos') return reply(res, 200, { metodos: ['rovemark'] })
    if (method === 'GET' && pathname === '/api/auth/oauth/rovemark/start') {
      const q = path.searchParams
      const state = q.get('estado')
      const challenge = q.get('desafio')
      if (q.get('app') !== 'rover-hangar' || q.get('volta') !== CALLBACK ||
        !/^[A-Za-z0-9_-]{22}$/.test(state ?? '') || !/^[A-Za-z0-9_-]{43}$/.test(challenge ?? '')) return deny(res, 400, 'pkce')
      const code = rand()
      codes.set(code, { challenge, expires: agora() + CODE_TTL_MS })
      const callback = new URL(CALLBACK)
      callback.searchParams.set('codigo', code)
      callback.searchParams.set('estado', state)
      res.writeHead(303, { location: callback.href, 'cache-control': 'no-store' })
      return res.end()
    }
    if (method === 'POST' && pathname === '/v1/conta/trocar') {
      const { codigo, verificador } = await json(req)
      const grant = codes.get(codigo)
      if (!grant || grant.expires <= agora() || typeof verificador !== 'string' ||
        !/^[A-Za-z0-9._~-]{43,128}$/.test(verificador) || digest(verificador) !== grant.challenge) return deny(res, 401, 'codigo')
      codes.delete(codigo)
      return ok(res, tokens({ revoked: false, current: null }))
    }
    if (method === 'POST' && (pathname === '/v1/conta/renovar' || pathname === '/v1/conta/sair')) {
      const { renovacao } = await json(req)
      const family = refresh.get(renovacao)
      if (pathname.endsWith('/sair')) {
        if (family) family.revoked = true
        return ok(res, {})
      }
      if (!family || family.revoked) return deny(res, 401, 'sessao')
      if (family.current !== renovacao) { family.revoked = true; return deny(res, 401, 'reuso') }
      return ok(res, tokens(family))
    }

    if (!validAccess(req.headers.authorization)) return deny(res, 401, 'pessoa')
    if (method === 'GET' && pathname === '/v1/conta/eu') return ok(res, plan)
    if (method === 'GET' && pathname === '/v1/rovers/handles') return ok(res, { perfis: [...profiles.values()] })
    if (method === 'GET' && pathname === '/v1/handles/disponivel') {
      const name = contract.validarHandle(path.searchParams.get('handle'))
      const busy = [...profiles.values()].some((p) => p.handle === name)
      return ok(res, { handle: name, disponivel: !busy, ...(busy ? { motivo: 'indisponivel' } : {}), mensagem: busy ? 'Indisponível' : 'Disponível', sugestoes: [] })
    }
    if (method === 'GET' && pathname === '/v1/folgali') return ok(res, publicState())
    if (method === 'POST' && pathname === '/v1/folgali/consent') {
      if (menor) return deny(res, 403, 'minor')
      const choice = contract.validateConsentBody(await json(req))
      if (choice.notice) Object.assign(consent, { noticeAt: agora(), noticeVersion: choice.version })
      if (choice.confirmation) Object.assign(consent, { confirmedAt: agora(), confirmedVersion: choice.version })
      if (choice.country) consent.statedCountry = choice.country
      if (choice.adult) Object.assign(consent, { adultAt: agora(), adultVersion: choice.version })
      return ok(res, publicState())
    }

    const match = /^\/v1\/rovers\/([A-Za-z0-9_-]{1,64})\/(handle|visibilidade|atestado-rede|folgali)$/.exec(pathname)
    if (!match) return deny(res, 404, 'nao_encontrado')
    const [, roverId, action] = match
    const profile = profiles.get(roverId)
    if (action === 'handle' && method === 'POST') {
      const claim = contract.validarCorpoReivindicar(await json(req))
      if (profile) return ok(res, { perfil: profile })
      const name = claim.auto ? `rover.qa.${profiles.size + 1}` : claim.handle
      if ([...profiles.values()].some((p) => p.handle === name)) return deny(res, 409, 'ocupado')
      const found = contract.validarPerfilDoRover({ roverId, uid: newUid(), handle: name, visibilidade: 'privado', trocaEm: null, podeTrocarEm: null, quarentena: [] })
      profiles.set(roverId, found)
      return ok(res, { perfil: found })
    }
    if (!profile) return deny(res, 404, 'nao_encontrado')
    if (action === 'visibilidade' && method === 'PUT') {
      const change = contract.validarCorpoVisibilidade(await json(req))
      const { publico: _old, ...base } = profile
      const next = contract.validarPerfilDoRover({
        ...base, visibilidade: change.visibilidade,
        ...(change.visibilidade === 'publico' ? { publico: { ...change.perfil, publicadoEm: agora() } } : {}),
      })
      profiles.set(roverId, next)
      if (profile.visibilidade !== next.visibilidade) {
        if (onFolgali(next)) reenroll(next)
        else revoke(next)
      }
      return ok(res, { perfil: next })
    }
    if (action === 'folgali' && method === 'POST') {
      if (menor) return deny(res, 403, 'minor')
      if (!publicState().canJoin) return deny(res, 409, 'pending')
      if (profile.visibilidade !== 'publico') return deny(res, 409, 'nao_publico')
      const change = contract.validateRoverToggleBody(await json(req))
      if (onFolgali(profile) !== change.onFolgali) {
        switches.set(roverId, { ...change, changedAt: agora() })
        if (change.onFolgali) reenroll(profile)
        else revoke(profile)
      }
      return ok(res, roverState(profile))
    }
    if (action !== 'atestado-rede' || method !== 'POST') return deny(res, 405, 'metodo_nao_permitido')
    if (menor) return deny(res, 403, 'minor')
    if (!publicState().canJoin) return deny(res, 409, 'pending')
    if (profile.visibilidade !== 'publico') return deny(res, 409, 'nao_publico')
    if (!onFolgali(profile)) return deny(res, 409, 'off')
    const body = await json(req)
    if (Object.keys(body).length !== 2 || typeof body.chave !== 'string' || typeof body.chaveAprovacao !== 'string' ||
      !PUBLIC_KEY_RE.test(body.chave) || !PUBLIC_KEY_RE.test(body.chaveAprovacao) || body.chave === body.chaveAprovacao) return deny(res, 400, 'chave')
    const at = Math.floor(agora() / 1000)
    if ((revoked.get(profile.uid)?.ate ?? 0) > at) return deny(res, 409, 'pending')
    const atestado = createHandleAttestation({
      issuerPrivateKey: relayIssuer.chavePrivada, emissor: relayIssuer.publicKey,
      uid: profile.uid, handle: profile.handle, chave: body.chave, chaveAprovacao: body.chaveAprovacao,
      emitidoEm: at, expiraEm: at + 86_400,
    })
    return ok(res, { atestado, renovarEm: at + 43_200 })
  }

  async function stop() {
    if (stopped) return
    stopped = true
    for (const socket of sockets) socket.destroy()
    await Promise.all([close(proxy), close(account)])
    store?.fechar()
    cert?.apagar()
    await rm(root, { recursive: true, force: true })
  }

  try {
    await mkdir(profileDir, { mode: 0o700 })
    cert = localCertificate({ dnsNames: ['localhost', ...hosts] })
    store = new Store(join(root, 'relay.sqlite'))
    const reference = new Relay({
      store, provedor: provider, relogio: () => Math.floor(agora() / 1000), reportSecret: randomBytes(32),
      emissoresDePessoas: [people.publicKey], emissoresVerificados: [relayIssuer.publicKey, people.publicKey],
    })
    const relay = createRelayServer({ rele: reference }).listeners('request')[0]
    account = httpsServer({ cert: cert.cert, key: cert.key }, (req, res) => {
      void handle(req, res, relay).catch((e) => {
        if (res.destroyed || res.headersSent) return
        deny(res, e instanceof SyntaxError || e?.message === 'corpo' || e?.status === 400 ? 400 : 500, 'corpo')
      })
    })
    port = await listen(account)
    proxy = fixtureProxy(hosts, port, sockets)
    const proxyPort = await listen(proxy)
    const base = `https://${LOOPBACK}:${port}`
    const relayUrl = `${base}/relay`
    await writeFile(join(profileDir, 'rede-social.json'), JSON.stringify({ rele: relayUrl, emissores: [relayIssuer.publicKey, people.publicKey] }), { mode: 0o600, flag: 'wx' })
    return {
      root, profileDir, base, relayUrl, proxyUrl: `http://${LOOPBACK}:${proxyPort}`, certPath: cert.certPath,
      certSpki: createHash('sha256').update(new X509Certificate(cert.cert).publicKey.export({ type: 'spki', format: 'der' })).digest('base64'),
      issuer: relayIssuer.publicKey, peopleIssuer: people.publicKey, stop,
      async requestEntry(community) {
        if (!/^ob_[A-Za-z0-9_-]{43}$/.test(community)) throw new Error('invalid fixture community')
        const clock = { get agora() { return Math.floor(agora() / 1000) } }
        const person = newPersonInWorld({ pessoas: people, relogio: clock }, { handle: `lia.qa${randomBytes(4).toString('hex')}` })
        const profile = objectOf(person, 'perfil', { nome: 'Solicitante Sintético', descricao: 'Conta desta bancada.' }, { criadoEm: clock.agora })
        reference.aceitar({ objeto: profile, atestado: person.atestado })
        const request = objectOf(person, 'comunidade-adesao', { comunidade: community, acao: 'entrar' }, { criadoEm: clock.agora, previo: profile.id })
        const result = reference.aceitar({ objeto: request })
        if (result.resultado !== 'pendente') throw new Error('the fixture community did not leave the request pending')
      },
    }
  } catch (e) {
    await stop()
    throw e
  }
}
