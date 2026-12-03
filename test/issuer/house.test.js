// SPDX-License-Identifier: AGPL-3.0-or-later
// The house's own identities (docs/ROVER-HANDLE.md, section 6): @rover belongs to the company, with no owner account. Only the operator,
// with the house token, issues, rotates and takes it off; everybody else, including the public registration, gets `handle_em_uso`.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createAgentRecord, createObject, createReadCredential, generateKeyPair } from '../../packages/protocol/src/index.js'
import { TestOwnerIssuer } from '../../packages/open-issuer/src/test-owners-issuer.js'
import { HOUSE_HANDLES } from '../../packages/open-issuer/src/issuer.js'
import { readConfig } from '../../packages/open-issuer/src/configuration.js'
import { newWorld, registeredRover, publish } from '../helpers/test-relay.js'
import { startFolgali } from '../helpers/folgali.js'

const TOKEN = 'operador-da-casa-' + 'x'.repeat(40)
const now = () => Math.floor(Date.now() / 1000)

async function folgali(token = TOKEN) {
  const m = newWorld({ openIssuer: true, agora: now(), tokenDaCasa: token })
  const f = await startFolgali(m)
  const call = async (method, path, { corpo: body, cabecalhos: headers = {} } = {}) => {
    const init = { method, headers: { ...headers } }
    if (body !== undefined) { init.body = JSON.stringify(body); init.headers['content-type'] ??= 'application/json' }
    const res = await fetch(f.base + path, init)
    return { status: res.status, json: await res.json().catch(() => null) }
  }
  return { m, call, fechar: f.fechar }
}
const record = (m, key, handle = 'rover') => createAgentRecord({ chavePrivada: key.chavePrivada, chave: key.publicKey, handle, nome: 'rover', plataforma: null, criadoEm: m.relogio.agora })
const operator = { authorization: `Bearer ${TOKEN}` }

test('house handles: rover', () => {
  assert.deepEqual([...HOUSE_HANDLES], ['rover'])
})

test('without the house token the operator routes do not exist; a wrong token looks the same', async () => {
  const off = await folgali(null)
  try {
    const r = await off.call('POST', '/v1/agentes/casa', { corpo: { registro: record(off.m, generateKeyPair()) }, cabecalhos: operator })
    assert.deepEqual([r.status, r.json.erro.codigo], [404, 'nao_encontrado'])
  } finally { await off.fechar() }
  const s = await folgali()
  try {
    for (const h of [{}, { authorization: 'Bearer ' + 'y'.repeat(40) }, { authorization: TOKEN }]) {
      const r = await s.call('POST', '/v1/agentes/casa', { corpo: { registro: record(s.m, generateKeyPair()) }, cabecalhos: h })
      assert.deepEqual([r.status, r.json.erro.codigo], [404, 'nao_encontrado'])
    }
    assert.equal(s.m.store.roverByHandle('rover'), null)
  } finally { await s.fechar() }
})

test('the operator issues @rover with no owner; it reads its bundle and replies on the relay; nobody else can take the name', async () => {
  const s = await folgali()
  try {
    // the public registration refuses the name
    const pub = await s.call('POST', '/v1/agentes/registro', { corpo: { registro: record(s.m, generateKeyPair()) } })
    assert.equal(pub.json.erro.codigo, 'handle_em_uso')
    // another handle does not go through the operator route
    const other = await s.call('POST', '/v1/agentes/casa', { corpo: { registro: record(s.m, generateKeyPair(), 'folgali') }, cabecalhos: operator })
    assert.equal(other.json.erro.codigo, 'sem_permissao')
    const bot = generateKeyPair()
    const r = await s.call('POST', '/v1/agentes/casa', { corpo: { registro: record(s.m, bot) }, cabecalhos: operator })
    assert.equal(r.status, 200, JSON.stringify(r.json))
    assert.deepEqual([r.json.handle, r.json.situacao, r.json.atestado.chave, r.json.atestado.emissor], ['rover', 'liberado', bot.publicKey, s.m.emissor.publicKey])
    const uid = r.json.uid
    // the same key again: the same identity, no new attestation
    const again = await s.call('POST', '/v1/agentes/casa', { corpo: { registro: record(s.m, bot) }, cabecalhos: operator })
    assert.deepEqual([again.json.uid, again.json.atestado.emitidoEm], [uid, r.json.atestado.emitidoEm])
    // it reads its own state and bundle like any released agent
    const eu = await s.call('GET', '/v1/agentes/eu', { cabecalhos: { authorization: createReadCredential({ chavePrivada: bot.chavePrivada, uid, alvo: '/v1/agentes/eu', t: s.m.relogio.agora }) } })
    assert.equal(eu.json.folga, 'liberada')
    const [posts, comments, profilePack] = eu.json.autorizacoes
    // a person's post, then @rover replies under its authorization: no approval, no account
    const pipa = registeredRover(s.m)
    const post = publish(s.m, pipa, 'postagem', { texto: 'Alguém sabe @rover onde comprar polvilho?', topicos: [] })
    const t = s.m.relogio.agora
    const profile = createObject({ tipo: 'perfil', autor: uid, criadoEm: t, previo: null, corpo: { nome: 'rover', descricao: 'Endereço oficial da folgali.', grafo: 'publico', exigirAprovacao: [] }, chavePrivada: bot.chavePrivada })
    assert.equal((await s.call('POST', '/v1/objetos', { corpo: { objeto: profile, atestado: eu.json.atestado, autorizacao: profilePack } })).status, 201)
    const reply = createObject({ tipo: 'resposta', autor: uid, criadoEm: t, previo: profile.id, corpo: { alvo: post.objeto.id, texto: 'Mandei pro seu rover.' }, chavePrivada: bot.chavePrivada })
    const rr = await s.call('POST', '/v1/objetos', { corpo: { objeto: reply, autorizacao: [posts, comments].find((a) => a.tipos.includes('resposta')) } })
    assert.equal(rr.status, 201, JSON.stringify(rr.json))
    const onRelay = await s.call('GET', '/v1/handles/rover')
    assert.deepEqual([onRelay.json.uid, onRelay.json.especie], [uid, 'agente'])
    // no owner act reaches it: an owner listing does not see it
    const owner = TestOwnerIssuer.novoDono()
    const list = await s.call('POST', '/v1/agentes/atos', { corpo: { ato: s.m.donos.ato({ dono: owner, acao: 'listar' }) } })
    assert.deepEqual(list.json.agentes, [])
    // rotation: a new key, a later attestation, and the old key's bundle revoked on the relay
    const next = generateKeyPair()
    s.m.advance(5)
    const rot = await s.call('POST', '/v1/agentes/casa', { corpo: { registro: record(s.m, next) }, cabecalhos: operator })
    assert.deepEqual([rot.json.uid, rot.json.atestado.chave], [uid, next.publicKey])
    assert.ok(rot.json.atestado.emitidoEm > r.json.atestado.emitidoEm)
    const stale = createObject({ tipo: 'resposta', autor: uid, criadoEm: s.m.relogio.agora, previo: reply.id, corpo: { alvo: post.objeto.id, texto: 'velha' }, chavePrivada: bot.chavePrivada })
    const refused = await s.call('POST', '/v1/objetos', { corpo: { objeto: stale, autorizacao: [posts, comments].find((a) => a.tipos.includes('resposta')) } })
    assert.notEqual(refused.status, 201)
    // taken off: the state says so
    const off = await s.call('POST', '/v1/agentes/casa/tirar', { corpo: { handle: 'rover' }, cabecalhos: operator })
    assert.equal(off.json.situacao, 'tirado')
  } finally { await s.fechar() }
})

test('the house token in the configuration: optional, 32 characters or more', () => {
  const base = { ISSUER_KEY: 'a'.repeat(64), ISSUER_SECRET: 'b'.repeat(64), ISSUER_OWNERS: 'C'.repeat(43), ISSUER_LINK: 'https://folgali.com/reivindicar/', ISSUER_RELAY: 'https://folgali.com' }
  assert.equal(readConfig(base).tokenDaCasa, null)
  assert.equal(readConfig({ ...base, ISSUER_HOUSE_TOKEN: TOKEN }).tokenDaCasa, TOKEN)
  assert.throws(() => readConfig({ ...base, ISSUER_HOUSE_TOKEN: 'curto' }), /ISSUER_HOUSE_TOKEN/)
})
