// SPDX-License-Identifier: AGPL-3.0-or-later
// @rover (docs/ROVER-HANDLE.md): the official address everybody marks. Only an open issuer of agents (which keeps the name reserved
// for the house) may put `rover` in an attestation; a person or a rover from another issuer asking for it gets `handle_em_uso`, so
// nobody can take the address and receive every @rover mention.
import test from 'node:test'
import assert from 'node:assert/strict'
import { HOUSE_HANDLES } from '../../packages/relay/src/relay.js'
import { codeOf, newPersonInWorld, newRoverInWorld, newWorld, publish, registeredRover } from '../helpers/test-relay.js'

const profile = (m, who) => codeOf(() => publish(m, who, 'perfil', { nome: 'Rover', descricao: '' }, { withAttestation: true }))

test('the house handle is rover', () => {
  assert.deepEqual([...HOUSE_HANDLES], ['rover'])
})

test('a person cannot take @rover, and neither can a rover of a non-agent issuer', () => {
  const m = newWorld({ pessoas: true })
  assert.equal(profile(m, newPersonInWorld(m, { handle: 'rover' })), 'handle_em_uso')
  assert.equal(profile(m, newRoverInWorld(m, { handle: 'rover' })), 'handle_em_uso')
  assert.equal(codeOf(() => m.rele.byHandle('rover')), 'nao_encontrado')
  // a handle that only starts with the word is anybody's
  const near = newPersonInWorld(m, { handle: 'rover.da.ana' })
  assert.equal(publish(m, near, 'perfil', { nome: 'Ana', descricao: '' }, { withAttestation: true }).estado, 'aceito')
})

test('a rover that already exists cannot switch its handle to @rover with a newer attestation', () => {
  const m = newWorld()
  const pipa = registeredRover(m)
  const moved = { ...pipa, atestado: m.provedor.issue({ uid: pipa.uid, handle: 'rover', chave: pipa.rede.publicKey, chaveAprovacao: pipa.aprovacao.publicKey, emitidoEm: m.relogio.agora, validadeS: 86400 }) }
  assert.equal(codeOf(() => publish(m, moved, 'perfil', { nome: 'Pipa', descricao: '' }, { withAttestation: true })), 'handle_em_uso')
  assert.equal(m.rele.byHandle(pipa.handle)?.uid, pipa.uid)
})

test('an attestation from an open issuer of agents may carry @rover (the official identity)', () => {
  const m = newWorld()
  // the world provider stands in for the open issuer here: the relay lists its key among the agent issuers
  m.rele.emissoresDeAgentes = [m.provedor.publicKey]
  const official = newRoverInWorld(m, { handle: 'rover' })
  assert.equal(publish(m, official, 'perfil', { nome: 'rover', descricao: 'Endereço oficial.' }, { withAttestation: true }).estado, 'aceito')
  assert.equal(m.rele.byHandle('rover')?.uid, official.uid)
})
