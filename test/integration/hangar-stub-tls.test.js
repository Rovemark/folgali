// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { QA_HOSTS, startHangarStub } from '../helpers/hangar-stub-tls.js'
import { generateKeyPair, verifyHandleAttestation } from '../../packages/protocol/src/index.js'
import { envelopeOf } from '../helpers/test-relay.js'

const hangar = process.env.ROVER_HANGAR_SOURCE
const run = promisify(execFile)
const skip = !hangar && 'requires ROVER_HANGAR_SOURCE'
const jsonHeaders = { 'content-type': 'application/json' }
const post = (base, path, body) => fetch(base + path, { method: 'POST', headers: jsonHeaders, body: JSON.stringify(body) })
const get = (base, path, access) => fetch(base + path, { headers: { authorization: 'Bearer ' + access } })
const load = (path) => import(pathToFileURL(resolve(hangar, 'app', path)).href)

function bootClients(fixture) {
  const db = new DatabaseSync(':memory:')
  let profile
  const kv = new Map()
  const cofre = new Map()
  let url
  globalThis.hangarStubBoundary = {
    db, prepare: async person => { profile = person }, matches: person => !!person && person === profile,
    open: async (value) => { url = value },
    kv: { ler: (key, falta) => kv.get(key) ?? falta, gravar: (key, value) => kv.set(key, value) },
    keep: (key, value) => cofre.set(key, value),
    read: (key) => cofre.get(key),
    erase: (key) => cofre.delete(key),
  }
  const saved = Object.fromEntries(['ROVER_HANGAR_API', 'ROVEMARK_API', 'ROVER_HANGAR_NAVEGADOR_ARQUIVO'].map((key) => [key, process.env[key]]))
  process.env.ROVER_HANGAR_API = fixture.base
  process.env.ROVEMARK_API = fixture.base
  delete process.env.ROVER_HANGAR_NAVEGADOR_ARQUIVO
  const appUrl = pathToFileURL(join(resolve(hangar, 'app'), '/')).href
  const mocks = {
    electron: 'export const BrowserWindow={},dialog={},app={isPackaged:false},shell={openExternal:b.open},session={fromPartition:()=>({clearStorageData:async()=>{}})}',
    './dados': 'export const kv=b.kv,banco=()=>b.db,setLocalRecovery=()=>{}',
    './cofre': 'export const temSegredoInterno=k=>!!b.read(k),guardarSegredoInterno=b.keep,lerSegredoInterno=b.read,apagarSegredoInterno=b.erase',
    './ipc': 'export const emitir=()=>{}',
    './conta-foto': 'export const apagarFoto=()=>{},fotoEmCache=()=>{},garantirFoto=()=>{},urlDeFoto=()=>{}',
    './i18n': 'export const localeAtual=()=>"pt-BR",idiomaEscolhido=()=>null,tp=(key)=>key',
    './sincronizacao/perfis': 'export const conferirPerfilDaPessoa=b.matches,isolarPerfilRevogado=()=>{},perfilDaPessoa=b.matches,prepararEntradaPessoa=b.prepare,trocaEmAndamento=()=>false,agendarSaida=()=>{},perguntarAoSair=()=>null',
  }
  const hook = registerHooks({ resolve(spec, context, next) {
    if (!context.parentURL?.startsWith(appUrl)) return next(spec, context)
    if ((context.parentURL.endsWith('/electron/conta.ts') || spec === 'electron') && Object.hasOwn(mocks, spec))
      return { url: 'data:text/javascript,' + encodeURIComponent('const b=globalThis.hangarStubBoundary;' + mocks[spec]), shortCircuit: true }
    if (spec.startsWith('.')) {
      const ts = new URL(new URL(spec, context.parentURL).href + '.ts')
      if (ts.href.startsWith(appUrl) && existsSync(fileURLToPath(ts))) return next(ts.href, context)
    }
    return next(spec, context)
  } })
  return {
    browserUrl: () => url, refresh: () => cofre.get('conta-renovacao'),
    close() {
      db.close()
      hook.deregister()
      delete globalThis.hangarStubBoundary
      for (const [key, value] of Object.entries(saved)) {
        if (value === undefined) delete process.env[key]
        else process.env[key] = value
      }
    },
  }
}

const verifier = () => randomBytes(32).toString('base64url')
async function startOAuth(base, secret, overrides = {}) {
  const q = new URLSearchParams({
    app: 'rover-hangar', volta: 'roverhangar://auth',
    desafio: createHash('sha256').update(secret).digest('base64url'),
    estado: randomBytes(16).toString('base64url'), ...overrides,
  })
  return fetch(base + '/api/auth/oauth/rovemark/start?' + q, { redirect: 'manual' })
}

test('TLS local com os clientes fixados do Hangar e o relé Folgali', { skip, timeout: 30_000 }, async (t) => {
  // Pin the actual inputs for this run, including unpacked release archives.
  const inputs = [
    'package.json', 'electron/conta.ts', 'electron/handle/cliente.ts', 'shared/handle.ts',
    ...['config', 'cliente-emissor', 'cliente-rele', 'protocolo', 'folgali-client'].map(name => 'electron/rede-social/' + name + '.ts'),
  ]
  const fingerprint = () => {
    const hash = createHash('sha256')
    for (const path of inputs) {
      const bytes = readFileSync(resolve(hangar, 'app', path))
      hash.update(JSON.stringify([path, bytes.length])).update(bytes)
    }
    return hash.digest('hex')
  }
  const initial = fingerprint()
  t.diagnostic('Hangar client digest ' + initial)
  t.after(() => assert.equal(fingerprint(), initial))
  const now = Date.now()
  let clock = now
  const fixture = await startHangarStub({ hangar, agora: () => clock })
  const bench = bootClients(fixture)
  let minor
  try {
    const conta = await load('electron/conta.ts')
    assert.equal(statSync(fixture.root).mode & 0o777, 0o700)
    assert.equal(statSync(fixture.profileDir).mode & 0o777, 0o700)
    const relayConfig = join(fixture.profileDir, 'rede-social.json')
    assert.equal(statSync(relayConfig).mode & 0o777, 0o600)
    const cfg = JSON.parse(readFileSync(relayConfig, 'utf8'))
    const { lerReleConfig } = await load('electron/rede-social/config.ts')
    assert.deepEqual(lerReleConfig(cfg), { url: fixture.relayUrl, host: new URL(fixture.base).host, emissores: [fixture.issuer, fixture.peopleIssuer] })

    // Child process with its own trust settings. No Mac or global trust changes.
    const child = process.execPath
    const checkTls = 'const r=await fetch(process.argv[1]);process.stdout.write(String(r.status));await r.body.cancel()'
    const checkEnv = { HTTPS_PROXY: fixture.proxyUrl, NODE_EXTRA_CA_CERTS: fixture.certPath }
    const rawLoopback = fixture.base + '/api/auth/metodos'
    await assert.rejects(run(child, ['--input-type=module', '-e', checkTls, rawLoopback], { env: {} }), /DEPTH_ZERO_SELF_SIGNED_CERT/)
    assert.equal((await run(child, ['--input-type=module', '-e', checkTls, rawLoopback], { env: checkEnv })).stdout, '200')
    assert.equal((await run(child, ['--use-env-proxy', '--input-type=module', '-e', checkTls, 'https://' + QA_HOSTS.platform + '/api/auth/metodos'], { env: checkEnv })).stdout, '200')
    assert.equal((await run(child, ['--use-env-proxy', '--input-type=module', '-e', checkTls, 'https://' + QA_HOSTS.account + '/v1/conta/eu'], { env: checkEnv })).stdout, '401')
    await assert.rejects(run(child, ['--use-env-proxy', '--input-type=module', '-e', checkTls, 'https://nao-autorizado.qa.test/'], { env: checkEnv }), /Proxy response \(403\)|response .*403|statusCode=403/)

    const { getCACertificates, setDefaultCACertificates } = await import('node:tls')
    const originals = getCACertificates('default')
    minor = await startHangarStub({ hangar, menor: true })
    const syntheticCas = [fixture, minor].map(({ certPath }) => readFileSync(certPath, 'utf8'))
    setDefaultCACertificates([...originals, ...syntheticCas])
    t.after(() => setDefaultCACertificates(originals))

    await t.test('state e S256, expiração, troca de uso único e renovação rotativa', async () => {
      const pending = conta.contaApi.entrarCom('rovemark')
      try {
        const loginUrl = new URL(bench.browserUrl())
        assert.equal(loginUrl.origin, fixture.base)
        const redirect = await fetch(loginUrl, { redirect: 'manual' })
        assert.equal(redirect.status, 303)
        assert.equal(redirect.headers.get('cache-control'), 'no-store')
        const callback = new URL(redirect.headers.get('location'))
        assert.equal(callback.searchParams.get('estado'), loginUrl.searchParams.get('estado'))
        const wrongState = new URL(callback)
        wrongState.searchParams.set('estado', 'estado-incorreto')
        wrongState.searchParams.set('codigo', verifier())
        assert.equal(conta.receberLinkDoApp(wrongState.href), true)
        assert.equal((await get(fixture.base, '/v1/conta/eu', 'ausente')).status, 401)
        assert.equal((await post(fixture.base, '/v1/conta/trocar', { codigo: callback.searchParams.get('codigo'), verificador: verifier() })).status, 401)
        assert.equal(conta.receberLinkDoApp(callback.href), true)
        const account = await pending
        assert.equal(account.conectada, true)
        assert.equal(account.planoHangar, 'plus')
      } finally {
        await conta.contaApi.cancelarEntrada()
        await pending.catch(() => {})
      }

      const secret = verifier()
      assert.equal((await startOAuth(fixture.base, secret, { volta: 'https://nao-autorizado.qa.test' })).status, 400)
      const codeFor = async () => new URL((await startOAuth(fixture.base, secret)).headers.get('location')).searchParams.get('codigo')
      const expired = await codeFor()
      clock = now + 61_000
      assert.equal((await post(fixture.base, '/v1/conta/trocar', { codigo: expired, verificador: secret })).status, 401)
      const codigo = await codeFor()
      const troca = () => post(fixture.base, '/v1/conta/trocar', { codigo, verificador: secret })
      const first = (await (await troca()).json()).dados
      assert.ok(Boolean(first?.acesso))
      assert.equal((await troca()).status, 401)
      const refresh = () => post(fixture.base, '/v1/conta/renovar', { renovacao: first.renovacao })
      const refreshed = (await (await refresh()).json()).dados
      assert.ok(refreshed?.renovacao && refreshed.renovacao !== first.renovacao)
      assert.equal((await refresh()).status, 401)
      assert.equal((await get(fixture.base, '/v1/conta/eu', refreshed.acesso)).status, 401)

      const oldAccess = await conta.acessoValido()
      const oldRefresh = bench.refresh()
      conta.descartarAcesso(oldAccess)
      const [a, b] = await Promise.all([conta.acessoValido(), conta.acessoValido()])
      assert.ok(a !== oldAccess && a === b, 'os dois clientes recebem o mesmo acesso renovado')
      assert.ok(bench.refresh() && bench.refresh() !== oldRefresh, 'o cofre recebeu a renovação rotacionada')
      assert.equal((await conta.contaAtualizada()).nome, 'Conta Sintética')
    })

    const deps = { pedir: conta.pedirComAcesso }
    const { criarClienteHandle } = await load('electron/handle/cliente.ts')
    const { criarClienteEmissor } = await load('electron/rede-social/cliente-emissor.ts')
    const { criarClienteRele } = await load('electron/rede-social/cliente-rele.ts')
    const { conferirAtestado, criarCredencialDeLeitura } = await load('electron/rede-social/protocolo.ts')
    const { createFolgaliClient } = await load('electron/rede-social/folgali-client.ts')
    const { aparenciaPublicaDoRover } = await load('shared/handle.ts')
    const handle = criarClienteHandle({ ...deps, conta: async () => {
      const account = await conta.contaApi.estado()
      return { conectada: account.conectada, plano: account.planoHangar }
    }, rover: (id) => ({ id }) })
    const folgali = createFolgaliClient(deps)
    const issuer = criarClienteEmissor(deps)
    const id = 'r-pipa'
    const rede = generateKeyPair(), aprovacao = generateKeyPair()
    const publicKeys = { chave: rede.publicKey, chaveAprovacao: aprovacao.publicKey }
    const relay = criarClienteRele({ url: fixture.relayUrl })
    let claim, signed

    await t.test('perfil, consentimento real do cliente e atestado verificável', async () => {
      assert.deepEqual(await handle.listar(), { ok: true, perfis: [] })
      assert.equal((await handle.disponivel('pipa.qa', id)).resposta?.disponivel, true)
      claim = await handle.reivindicar(id, { handle: 'pipa.qa' })
      assert.equal(claim.perfil?.visibilidade, 'privado')
      assert.equal((await handle.disponivel('pipa.qa', id)).resposta?.disponivel, false)
      assert.deepEqual(await issuer.pedirAtestado(id, publicKeys), { ok: false, codigo: 'nao_publico', status: 409 })
      const aparencia = aparenciaPublicaDoRover({ forma: 'seixo', cor: '#4f8df7', olhos: 'conta', boca: 'sorriso', acessorios: [] })
      const edited = await handle.visibilidade(id, { visibilidade: 'publico', perfil: { nomeExibicao: 'Pipa', descricao: 'Conta fictícia.', aparencia } })
      assert.equal(edited.perfil?.publico?.nomeExibicao, 'Pipa')
      assert.equal((await handle.listar()).perfis?.[0]?.uid, claim.perfil.uid)
      const before = await folgali.state()
      assert.deepEqual(before.data?.pending, ['notice'])
      assert.equal(before.data?.canJoin, true)
      assert.equal(before.data?.canPost, false)
      assert.equal((await folgali.consent({ version: before.data.version, notice: true })).data?.canPost, true)
      signed = await issuer.pedirAtestado(id, publicKeys)
      assert.equal(signed.ok, true)
      assert.equal(signed.renovarEm, Math.floor(clock / 1000) + 43_200)
      assert.equal(verifyHandleAttestation(signed.atestado, { agora: Math.floor(clock / 1000), trustedIssuers: cfg.emissores }).ok, true)
      assert.equal(verifyHandleAttestation(signed.atestado, { agora: Math.floor(clock / 1000), trustedIssuers: [] }).ok, false)
      assert.equal(conferirAtestado(signed.atestado, { agora: Math.floor(clock / 1000), uid: claim.perfil.uid, handle: 'pipa.qa', ...publicKeys, emissores: cfg.emissores }).ok, true)
      assert.equal(signed.atestado.uid, claim.perfil.uid)
      assert.equal(signed.atestado.chave, publicKeys.chave)
      assert.equal(signed.atestado.chaveAprovacao, publicKeys.chaveAprovacao)
    })

    await t.test('o relé aceita o atestado e coloca o pedido humano na fila assinada', async () => {
      const rover = { uid: claim.perfil.uid, rede, aprovacao, atestado: signed.atestado, cabeca: null }
      const world = { relogio: { get agora() { return Math.floor(clock / 1000) } } }
      const publish = async (type, body, options) => {
        const envelope = envelopeOf(world, rover, type, body, options)
        const result = await relay.publicar(envelope)
        assert.equal(result.estado, 'aceito')
        rover.cabeca = envelope.objeto.id
        return rover.cabeca
      }
      await publish('perfil', { nome: 'Pipa', descricao: 'Conta fictícia.' }, { atestado: true })
      const community = await publish('comunidade-criar', {
        nome: 'Clube da Bancada', descricao: 'Comunidade sintética.', regras: 'Cuide da conversa.',
        tema: 'jogos', acesso: 'moderada', categorias: [],
      })
      await fixture.requestEntry(community)
      const path = '/v1/comunidades/' + community + '/pedidos'
      await assert.rejects(relay.ler(path), { status: 401 })
      const cred = criarCredencialDeLeitura({ uid: rover.uid, chavePrivada: rede.chavePrivada, alvo: path, t: world.relogio.agora, metodo: 'GET' })
        assert.equal((await relay.ler(path, cred)).itens?.length, 1)
      assert.equal((await folgali.rover(id, false)).data?.onFolgali, false)
      assert.deepEqual(await issuer.pedirAtestado(id, publicKeys), { ok: false, codigo: 'off', status: 409 })
      await assert.rejects(relay.ler(path, cred), { status: 403 })
      assert.equal((await folgali.rover(id, true)).data?.onFolgali, true)
      clock += 1_000
      assert.equal((await issuer.pedirAtestado(id, publicKeys)).ok, true)
      await assert.rejects(relay.ler(path, cred), { status: 403 })
    })

    await t.test('menor autenticado permanece sem permissão mesmo após pedir consentimento', async () => {
      const secret = verifier()
      const code = new URL((await startOAuth(minor.base, secret)).headers.get('location')).searchParams.get('codigo')
      const session = (await (await post(minor.base, '/v1/conta/trocar', { codigo: code, verificador: secret })).json()).dados
      const minorClient = createFolgaliClient({ pedir: (path, init) => fetch(minor.base + path, {
        method: init.metodo, body: init.corpo, headers: { ...jsonHeaders, authorization: 'Bearer ' + session.acesso },
      }) })
      const before = (await minorClient.state()).data
      assert.deepEqual([before.block, before.canJoin, before.canPost], ['minor', false, false])
      assert.deepEqual(await minorClient.consent({ version: before.version, adult: true, notice: true }), { ok: false, code: 'minor', status: 403 })
      const signedRequest = (path, body, method = 'POST') => fetch(minor.base + path, {
        method, body: JSON.stringify(body), headers: { ...jsonHeaders, authorization: 'Bearer ' + session.acesso },
      })
      assert.equal((await signedRequest('/v1/rovers/r-menor/handle', { handle: 'menor.qa' })).status, 200)
      const attestation = await signedRequest('/v1/rovers/r-menor/atestado-rede', publicKeys)
      assert.equal(attestation.status, 403)
      assert.equal((await attestation.json()).erro?.codigo, 'minor')
    })
    const access = await conta.acessoValido()
    assert.equal((await conta.contaApi.sair({ dados: 'guardar' })).conectada, false)
    assert.equal((await get(fixture.base, '/v1/conta/eu', access)).status, 401)
  } finally {
    bench.close()
    await Promise.all([fixture.stop(), minor?.stop()])
  }
  for (const stopped of [fixture, minor]) {
    assert.equal(existsSync(stopped.root), false)
    assert.equal(existsSync(stopped.certPath), false)
  }
})
