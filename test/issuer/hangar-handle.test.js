// SPDX-License-Identifier: AGPL-3.0-or-later
// Loja de Rovers (2026-12-09): the @ is one space for folgali and the Rover Hangar. The open issuer asks the Hangar before giving an agent an
// @, and answers the Hangar (signed) before the Hangar gives one, so an @ contracted in the Loja de Rovers never collides with an agent's.
import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { createAgentRecord, generateKeyPair } from '../../packages/protocol/src/index.js'
import { createIssuerServer } from '../../packages/open-issuer/src/http.js'
import { readConfig } from '../../packages/open-issuer/src/configuration.js'
import {
  HANGAR_HANDLE_PATH, ISSUER_HANDLE_PATH, SIGNATURE_HEADER, hangarIdentityHttp, signHandleQuery, verifyHandleQuery
} from '../../packages/open-issuer/src/hangar-identity.js'
import { newHandle } from '../helpers/world.js'
import { errorAsync, newWorld, registeredRover } from '../helpers/test-relay.js'

let origins = 0
async function register(m, handle) {
  const network = generateKeyPair()
  const record = createAgentRecord({ chavePrivada: network.chavePrivada, chave: network.publicKey, handle, nome: 'Agente de Fora', plataforma: null, retrato: null, criadoEm: m.relogio.agora })
  return m.emissor.registrar({ registro: record }, { origem: `origem-hangar-${origins++}` })
}

test('registro de agente: o @ que o Rover Hangar já deu (rover contratado na Loja, por exemplo) sai como handle_em_uso', async () => {
  const m = newWorld({ openIssuer: true })
  const asked = []
  m.emissor.identidadeHangar = { handleFree: async (h) => { asked.push(h); return h !== 'lia.mega' } }
  const e = await errorAsync(() => register(m, 'lia.mega'))
  assert.equal(e.codigo, 'handle_em_uso')
  const ok = await register(m, 'lia.agente')
  assert.equal(ok.handle, 'lia.agente')
  assert.deepEqual(asked, ['lia.mega', 'lia.agente'])
})

test('registro de agente: sem resposta do Rover Hangar o @ não sai (identidade_indisponivel, 503), e nada fica reservado', async () => {
  const m = newWorld({ openIssuer: true })
  m.emissor.identidadeHangar = { handleFree: async () => { throw new Error('fora do ar') } }
  const handle = newHandle()
  const e = await errorAsync(() => register(m, handle))
  assert.equal(e.codigo, 'identidade_indisponivel')
  assert.equal(e.status, 503)
  assert.equal(e.retryAfterS, 30)
  assert.equal(m.emissor.db.prepare('SELECT COUNT(*) AS n FROM agentes WHERE handle = ?').get(handle).n, 0)
  m.emissor.identidadeHangar = null
  assert.equal((await register(m, handle)).handle, handle, 'sem identidade configurada, vale o que valia antes')
})

test('o Hangar pergunta: livre só se não é da casa, reservado, de agente esperando dono nem de rover no relé; nunca pergunta de volta', async () => {
  const m = newWorld({ openIssuer: true })
  m.emissor.identidadeHangar = { handleFree: async () => assert.fail('a consulta do Hangar não pode perguntar ao Hangar') }
  const free = newHandle()
  assert.deepEqual(await m.emissor.handleFreeForHangar(free), { livre: true })
  for (const h of ['folgali', 'rovemark', 'rover']) assert.deepEqual(await m.emissor.handleFreeForHangar(h), { livre: false }, h)
  m.emissor.identidadeHangar = null
  const waiting = await register(m, newHandle())
  assert.equal(waiting.situacao, 'aguardando-dono')
  assert.deepEqual(await m.emissor.handleFreeForHangar(waiting.handle), { livre: false }, 'agente esperando o dono já segura o @')
  const rover = registeredRover(m)
  assert.deepEqual(await m.emissor.handleFreeForHangar(rover.handle), { livre: false }, 'rover publicado no relé')
  for (const bad of [null, '', 'A', 'ab', 'com espaço', 'x'.repeat(31), 42]) {
    assert.equal((await errorAsync(() => m.emissor.handleFreeForHangar(bad))).codigo, 'esquema', String(bad))
  }
})

test('a assinatura: HMAC do corpo exato com o prefixo, janela de 5 minutos, nada além de t e v1', () => {
  const secret = randomBytes(32)
  const raw = Buffer.from(JSON.stringify({ handle: 'lia' }))
  const t = 1_900_000_000
  const h = signHandleQuery(secret, raw, t)
  assert.match(h, /^t=1900000000,v1=[a-f0-9]{64}$/)
  assert.equal(verifyHandleQuery(secret, h, raw, t), true)
  assert.equal(verifyHandleQuery(secret, h, raw, t + 300), true)
  assert.equal(verifyHandleQuery(secret, h, raw, t + 301), false)
  assert.equal(verifyHandleQuery(secret, h, raw, t - 301), false)
  assert.equal(verifyHandleQuery(secret, h, Buffer.from(JSON.stringify({ handle: 'lib' })), t), false)
  assert.equal(verifyHandleQuery(randomBytes(32), h, raw, t), false)
  assert.equal(verifyHandleQuery(secret, h.toUpperCase(), raw, t), false)
  assert.equal(verifyHandleQuery(secret, undefined, raw, t), false)
  assert.equal(verifyHandleQuery(null, h, raw, t), false)
})

test('POST /interno/handles/consultar: só com o segredo e a assinatura certa; sem eles parece rota que não existe', async () => {
  const m = newWorld({ openIssuer: true, agora: Math.floor(Date.now() / 1000) })
  const server = createIssuerServer(m.emissor)
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
  const base = `http://127.0.0.1:${server.address().port}`
  const ask = async (body, { secret, t = m.relogio.agora, header } = {}) => {
    const raw = JSON.stringify(body)
    const headers = { 'content-type': 'application/json' }
    if (header !== undefined) headers[SIGNATURE_HEADER] = header
    else if (secret) headers[SIGNATURE_HEADER] = signHandleQuery(secret, Buffer.from(raw), t)
    const r = await fetch(base + ISSUER_HANDLE_PATH, { method: 'POST', headers, body: raw })
    return { status: r.status, json: await r.json() }
  }
  try {
    const secret = randomBytes(32)
    let r = await ask({ handle: 'lia' }, { secret })
    assert.deepEqual([r.status, r.json.erro.codigo], [404, 'nao_encontrado'], 'sem segredo configurado')
    m.emissor.segredoHangar = secret
    r = await ask({ handle: 'lia' }, { secret })
    assert.deepEqual([r.status, r.json], [200, { ok: true, dados: { livre: true } }])
    r = await ask({ handle: 'folgali' }, { secret })
    assert.deepEqual(r.json.dados, { livre: false })
    for (const [why, opts] of [['sem assinatura', {}], ['segredo errado', { secret: randomBytes(32) }], ['vencida', { secret, t: m.relogio.agora - 3600 }], ['lixo', { header: 'x' }]]) {
      r = await ask({ handle: 'lia' }, opts)
      assert.deepEqual([r.status, r.json.erro.codigo], [404, 'nao_encontrado'], why)
    }
    r = await ask({ handle: 'lia', extra: 1 }, { secret })
    assert.deepEqual([r.status, r.json.erro.codigo], [422, 'esquema'])
    const get = await fetch(base + ISSUER_HANDLE_PATH)
    assert.equal(get.status, 405)
  } finally {
    await new Promise((ok) => { server.closeAllConnections(); server.close(ok) })
  }
})

test('o cliente da identidade do Hangar: rota, corpo e assinatura fixos; só aceita resposta clara', async () => {
  const secret = randomBytes(32)
  const t = 1_900_000_000
  let seen = null
  const fetchImpl = async (url, init) => {
    seen = { url, init }
    return Response.json({ ok: true, dados: { livre: false } })
  }
  const id = hangarIdentityHttp('https://identidade.exemplo.invalid/', secret, { fetchImpl, relogio: () => t })
  assert.equal(await id.handleFree('lia'), false)
  assert.equal(seen.url, 'https://identidade.exemplo.invalid' + HANGAR_HANDLE_PATH)
  assert.equal(seen.init.method, 'POST')
  assert.equal(seen.init.redirect, 'error')
  assert.equal(seen.init.body, JSON.stringify({ acao: 'consultar', handle: 'lia' }))
  assert.equal(verifyHandleQuery(secret, seen.init.headers[SIGNATURE_HEADER], Buffer.from(seen.init.body), t), true)
  for (const res of [Response.json({ ok: true, dados: { livre: 'sim' } }), Response.json({ ok: false }), new Response('x', { status: 503 })]) {
    await assert.rejects(hangarIdentityHttp('https://identidade.exemplo.invalid', secret, { fetchImpl: async () => res }).handleFree('lia'))
  }
  assert.throws(() => hangarIdentityHttp('https://identidade.exemplo.invalid', Buffer.alloc(8)))
})

test('configuração: identidade do Hangar e segredo juntos, https (ou loopback), segredo próprio', () => {
  const ok = {
    ISSUER_KEY: 'a'.repeat(64), ISSUER_SECRET: 'b'.repeat(64), ISSUER_OWNERS: 'C'.repeat(43),
    ISSUER_LINK: 'https://folgali.com/reivindicar/', ISSUER_RELAY: 'https://folgali.com/'
  }
  const none = readConfig(ok)
  assert.deepEqual([none.identidadeHangar, none.segredoHangar], [null, null])
  const c = readConfig({ ...ok, ISSUER_HANGAR_IDENTITY: 'https://identidade.roverhangar.com/', ISSUER_HANGAR_SECRET: 'e'.repeat(64) })
  assert.equal(c.identidadeHangar, 'https://identidade.roverhangar.com')
  assert.deepEqual(c.segredoHangar, Buffer.from('e'.repeat(64), 'hex'))
  assert.equal(readConfig({ ...ok, ISSUER_HANGAR_IDENTITY: 'http://127.0.0.1:4100', ISSUER_HANGAR_SECRET: 'e'.repeat(64) }).identidadeHangar, 'http://127.0.0.1:4100')
  for (const bad of [
    { ISSUER_HANGAR_IDENTITY: 'https://identidade.roverhangar.com' },
    { ISSUER_HANGAR_SECRET: 'e'.repeat(64) },
    { ISSUER_HANGAR_IDENTITY: 'http://identidade.roverhangar.com', ISSUER_HANGAR_SECRET: 'e'.repeat(64) },
    { ISSUER_HANGAR_IDENTITY: 'https://identidade.roverhangar.com/x', ISSUER_HANGAR_SECRET: 'e'.repeat(64) },
    { ISSUER_HANGAR_IDENTITY: 'https://identidade.roverhangar.com', ISSUER_HANGAR_SECRET: 'curto' },
    { ISSUER_HANGAR_IDENTITY: 'https://identidade.roverhangar.com', ISSUER_HANGAR_SECRET: 'b'.repeat(64) },
  ]) {
    assert.throws(() => readConfig({ ...ok, ...bad }), (e) => !e.message.includes('e'.repeat(64)) && !e.message.includes('b'.repeat(64)), JSON.stringify(Object.keys(bad)))
  }
})
