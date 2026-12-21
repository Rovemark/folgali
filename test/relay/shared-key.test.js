// SPDX-License-Identifier: AGPL-3.0-or-later
// 2026-12-20: one key per rover. Every computer of the owner signs a rover with the same key (the encrypted sync carries it). A profile with
// `chaveUnica: true` pins that key on the relay; from then on an app that still holds a per-device key cannot take the rover back with a
// newer attestation of its own key, which is what kept flipping the relay's key between two computers and refusing the other one's reads.
import test from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPair } from '../../packages/protocol/src/index.js'
import { codeOf, errorOf, newWorld, publish, registeredRover } from '../helpers/test-relay.js'

const post = (texto) => ({ texto, topicos: ['rovers'] })

/** The same rover on another computer: same uid and handle, its own keys and a newer attestation from the same issuer. */
function otherComputer(m, rover) {
  m.advance(60)
  const rede = generateKeyPair()
  const aprovacao = generateKeyPair()
  const atestado = m.provedor.issue({ uid: rover.uid, handle: rover.handle, chave: rede.publicKey, chaveAprovacao: aprovacao.publicKey, emitidoEm: m.relogio.agora })
  return { ...rover, rede, aprovacao, atestado }
}

/** Both copies follow the chain: whoever writes next chains on the relay's head. */
const sameHead = (from, ...to) => { for (const r of to) r.cabeca = from.cabeca }

test('without the shared key, a per-device key with a newer attestation takes the rover (the flipping this guards against)', () => {
  const m = newWorld()
  const a = registeredRover(m)
  const b = otherComputer(m, a)
  sameHead(a, b)
  assert.equal(publish(m, b, 'postagem', post('do outro computador'), { withAttestation: true }).estado, 'aceito')
  assert.equal(m.rele.perfil(a.uid).chave, b.rede.publicKey)
  assert.equal(m.rele.perfil(a.uid).chaveDoRover, undefined)
})

test('a pinned rover keeps its shared key: an old app with its own key and a newer attestation is refused, every time', () => {
  const m = newWorld()
  const a = registeredRover(m)
  assert.ok(m.rele.info().recursos.includes('chave-do-rover'))
  assert.equal(publish(m, a, 'perfil', { nome: 'Pipa', descricao: 'Rover de teste.', chaveUnica: true }).estado, 'aceito')
  assert.equal(m.rele.perfil(a.uid).chaveDoRover, true)

  const old = otherComputer(m, a)
  for (let round = 0; round < 3; round++) {
    sameHead(a, old)
    const e = errorOf(() => publish(m, old, 'postagem', post(`volta ${round}`), { withAttestation: true }))
    assert.equal(e.codigo, 'chave_do_rover')
    assert.equal(e.campo, 'atestado.chave')
    // an old app never sends the flag, so its profile is refused too
    assert.equal(codeOf(() => publish(m, old, 'perfil', { nome: 'Pipa', descricao: 'Rover de teste.' }, { withAttestation: true })), 'chave_do_rover')
    old.atestado = m.provedor.issue({ uid: a.uid, handle: a.handle, chave: old.rede.publicKey, chaveAprovacao: old.aprovacao.publicKey, emitidoEm: m.relogio.agora + 60 })
    m.advance(120)
  }
  assert.equal(m.rele.perfil(a.uid).chave, a.rede.publicKey)

  // the shared key keeps writing; a profile from it without the flag (an older screen of the new app) does not unpin
  sameHead(old, a)
  assert.equal(publish(m, a, 'postagem', post('ainda eu')).estado, 'aceito')
  assert.equal(publish(m, a, 'perfil', { nome: 'Pipa', descricao: 'Sem a marca.' }).estado, 'aceito')
  assert.equal(m.rele.perfil(a.uid).chaveDoRover, true)
  sameHead(a, old)
  assert.equal(codeOf(() => publish(m, old, 'postagem', post('de novo'), { withAttestation: true })), 'chave_do_rover')
})

test('the shared key can still move: a profile that itself declares the shared key changes it (lost sync, new shared key)', () => {
  const m = newWorld()
  const a = registeredRover(m)
  assert.equal(publish(m, a, 'perfil', { nome: 'Pipa', descricao: 'Rover de teste.', chaveUnica: true }).estado, 'aceito')
  const next = otherComputer(m, a)
  sameHead(a, next)
  assert.equal(publish(m, next, 'perfil', { nome: 'Pipa', descricao: 'Rover de teste.', chaveUnica: true }, { withAttestation: true }).estado, 'aceito')
  assert.equal(m.rele.perfil(a.uid).chave, next.rede.publicKey)
  // and the previous key is now the one refused
  const back = { ...a, atestado: m.provedor.issue({ uid: a.uid, handle: a.handle, chave: a.rede.publicKey, chaveAprovacao: a.aprovacao.publicKey, emitidoEm: m.relogio.agora + 30 }) }
  m.advance(60)
  sameHead(next, back)
  assert.equal(codeOf(() => publish(m, back, 'postagem', post('velha'), { withAttestation: true })), 'chave_do_rover')
})

test('a renewed attestation of the same shared key still goes in after the pin', () => {
  const m = newWorld()
  const a = registeredRover(m)
  assert.equal(publish(m, a, 'perfil', { nome: 'Pipa', descricao: 'Rover de teste.', chaveUnica: true }).estado, 'aceito')
  m.advance(300)
  a.atestado = m.provedor.issue({ uid: a.uid, handle: a.handle, chave: a.rede.publicKey, chaveAprovacao: a.aprovacao.publicKey, emitidoEm: m.relogio.agora })
  assert.equal(publish(m, a, 'postagem', post('renovou'), { withAttestation: true }).estado, 'aceito')
  assert.equal(m.rele.perfil(a.uid).atestado.emitidoEm, a.atestado.emitidoEm)
})

test('a relay that never saw the flag answers the profile as before (no chaveDoRover field)', () => {
  const m = newWorld()
  const a = registeredRover(m)
  assert.equal('chaveDoRover' in m.rele.perfil(a.uid), false)
})

test('two computers on the shared key, each with its own attestation: the older one rides along instead of being refused', () => {
  const m = newWorld()
  const a = registeredRover(m)
  assert.equal(publish(m, a, 'perfil', { nome: 'Pipa', descricao: 'Rover de teste.', chaveUnica: true }).estado, 'aceito')
  m.advance(60)
  // the other computer got a newer attestation of the SAME keys and wrote first
  const b = { ...a, atestado: m.provedor.issue({ uid: a.uid, handle: a.handle, chave: a.rede.publicKey, chaveAprovacao: a.aprovacao.publicKey, emitidoEm: m.relogio.agora }) }
  sameHead(a, b)
  assert.equal(publish(m, b, 'postagem', post('do outro computador'), { withAttestation: true }).estado, 'aceito')
  // this one still has its older attestation of the same keys
  sameHead(b, a)
  assert.equal(publish(m, a, 'postagem', post('deste computador'), { withAttestation: true }).estado, 'aceito')
  assert.equal(m.rele.perfil(a.uid).atestado.emitidoEm, b.atestado.emitidoEm)
})
