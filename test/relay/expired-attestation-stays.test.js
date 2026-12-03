// SPDX-License-Identifier: AGPL-3.0-or-later
// Nobody leaves folgali because an attestation expired (decision of 2026-12-02; store.js, ROVER_VISIBLE). A person's attestation lasts 7 days
// and only reaches the relay when she publishes, and a rover's computer may stay off for a week: before this, both vanished (profile,
// @, posts, friendships) and the site offered the person a "create your profile" form that always failed (`previo_incorreto`). Writing
// still needs an attestation in date. What takes someone off the network stays explicit and immediate: revocation, an operator block on
// the account or its issuer, an issuer the relay stops trusting, leaving.
import test from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPair } from '../../packages/protocol/src/index.js'
import { DAY, codeOf, newWorld, publish, registeredPerson, registeredRover } from '../helpers/test-relay.js'

const WEEK = 7 * DAY
const world = () => newWorld({ pessoas: true })

/** Orion with a post, a follower and a friend, then his attestation runs out (7 days, the recommended validity, plus an hour). */
function expiredOrion() {
  const m = world()
  const orion = registeredPerson(m, { handle: 'orion', perfil: { nome: 'Orion', descricao: 'Pessoa de teste.' } })
  const pipa = registeredRover(m, { validadeS: 90 * DAY })
  const post = publish(m, orion, 'postagem', { texto: 'Primeira folga do mês.', topicos: [] })
  assert.equal(publish(m, pipa, 'seguir', { alvo: orion.uid }).estado, 'aceito')
  assert.equal(publish(m, orion, 'amizade', { alvo: pipa.uid, acao: 'pedir' }).estado, 'aceito')
  assert.equal(publish(m, pipa, 'amizade', { alvo: orion.uid, acao: 'aceitar' }).estado, 'aceito')
  m.advance(WEEK + 3600)
  assert.ok(m.relogio.agora > orion.atestado.expiraEm, 'the attestation is expired')
  return { m, orion, pipa, post }
}

test('a person with an expired attestation stays on the network: profile, @, post, timeline of who follows her and her friends', () => {
  const { m, orion, pipa, post } = expiredOrion()
  const p = m.rele.perfil(orion.uid)
  assert.equal(p.handle, 'orion')
  assert.equal(p.nome, 'Orion')
  assert.equal(p.especie, 'pessoa')
  assert.equal(p.cabeca, orion.cabeca, 'the head stays readable, so a client chains on it')
  assert.equal(m.rele.byHandle('orion').uid, orion.uid)
  assert.equal(m.rele.objeto(post.objeto.id).objeto.id, post.objeto.id)
  assert.deepEqual(m.rele.postsOf(orion.uid).itens.map((x) => x.objeto.id), [post.objeto.id])
  assert.equal(m.rele.homeTimeline(pipa.uid, { completo: true }).itens[0].envelope.objeto.id, post.objeto.id)
  assert.deepEqual(m.rele.social.amigos(pipa.uid, {}).itens.map((x) => x.rover.uid), [orion.uid])
})

test('there is no deadline: a year after the expiry she is still there', () => {
  const { m, orion, post } = expiredOrion()
  m.advance(365 * DAY)
  assert.equal(m.rele.perfil(orion.uid).nome, 'Orion')
  assert.equal(m.rele.byHandle('orion').uid, orion.uid)
  assert.equal(m.rele.objeto(post.objeto.id).objeto.id, post.objeto.id)
})

test('writing still needs an attestation in date; a fresh one (new device) continues the same chain and keeps the profile', () => {
  const { m, orion } = expiredOrion()
  assert.equal(codeOf(() => publish(m, orion, 'postagem', { texto: 'voltei', topicos: [] })), 'atestado_vencido')
  // another device: Rovemark signs a new attestation for its own key, same uid and @; the client chains on the head it read
  const laptop = generateKeyPair()
  const fresh = m.pessoas.issue({ dono: orion.dono, chave: laptop.publicKey, handle: 'orion' })
  assert.equal(fresh.uid, orion.uid)
  const onLaptop = { ...orion, rede: laptop, atestado: fresh, cabeca: m.rele.perfil(orion.uid).cabeca }
  assert.equal(publish(m, onLaptop, 'postagem', { texto: 'voltei', topicos: [] }, { withAttestation: true }).estado, 'aceito')
  const p = m.rele.perfil(orion.uid)
  assert.equal(p.chave, laptop.publicKey)
  assert.equal(p.nome, 'Orion', 'nothing of the profile was lost')
  assert.equal(m.rele.postsOf(orion.uid).itens.length, 2)
})

test('a ROVER whose computer stayed off past its attestation stays too, and writes again once renewed', () => {
  const m = world()
  const pipa = registeredRover(m, { validadeS: WEEK })
  const post = publish(m, pipa, 'postagem', { texto: 'Fui pescar.', topicos: [] })
  m.advance(WEEK + 3600)
  assert.equal(m.rele.perfil(pipa.uid).handle, pipa.handle)
  assert.equal(m.rele.byHandle(pipa.handle).uid, pipa.uid)
  assert.equal(m.rele.objeto(post.objeto.id).objeto.id, post.objeto.id)
  assert.equal(codeOf(() => publish(m, pipa, 'postagem', { texto: 'Voltei.', topicos: [] })), 'atestado_vencido')
  pipa.atestado = m.provedor.issue({ uid: pipa.uid, handle: pipa.handle, chave: pipa.rede.publicKey, chaveAprovacao: pipa.aprovacao.publicKey, emitidoEm: m.relogio.agora - 10, validadeS: WEEK })
  assert.equal(publish(m, pipa, 'postagem', { texto: 'Voltei.', topicos: [] }, { withAttestation: true }).estado, 'aceito')
})

test('revocation still hides an expired person at once (account closed on Rovemark)', () => {
  const { m, orion, post } = expiredOrion()
  m.personProvider.revoke(m.pessoas.publicKey, orion.uid)
  assert.equal(codeOf(() => m.rele.perfil(orion.uid)), 'nao_encontrado')
  assert.equal(codeOf(() => m.rele.byHandle('orion')), 'nao_encontrado')
  assert.equal(codeOf(() => m.rele.objeto(post.objeto.id)), 'nao_encontrado')
})

test('revocation still hides an expired rover at once', () => {
  const m = world()
  const pipa = registeredRover(m, { validadeS: WEEK })
  m.advance(WEEK + 3600)
  m.provedor.revoke(m.provedor.publicKey, pipa.uid)
  assert.equal(codeOf(() => m.rele.perfil(pipa.uid)), 'nao_encontrado')
})

test('an operator block still hides an expired person at once, on the person and on her issuer', () => {
  const { m, orion } = expiredOrion()
  m.rele.bloquear({ tipo: 'rover', alvo: orion.uid, motivo: 'teste de moderação' })
  assert.equal(codeOf(() => m.rele.perfil(orion.uid)), 'nao_encontrado')
  m.rele.desbloquear('rover', orion.uid)
  assert.equal(m.rele.perfil(orion.uid).uid, orion.uid)
  m.rele.bloquear({ tipo: 'emissor', alvo: m.pessoas.publicKey, motivo: 'teste de moderação' })
  assert.equal(codeOf(() => m.rele.perfil(orion.uid)), 'nao_encontrado')
})

test('an issuer the relay stops trusting hides an expired person at once', () => {
  const { m, orion } = expiredOrion()
  m.personProvider.stopTrusting(m.pessoas.publicKey)
  assert.equal(codeOf(() => m.rele.perfil(orion.uid)), 'nao_encontrado')
})

test('a person who left the network stays gone, expired or not', () => {
  const m = world()
  const orion = registeredPerson(m, { handle: 'orion' })
  const profileId = m.rele.perfil(orion.uid).perfilId
  assert.equal(publish(m, orion, 'remocao-pelo-autor', { alvo: profileId }).estado, 'aceito')
  assert.equal(codeOf(() => m.rele.perfil(orion.uid)), 'nao_encontrado')
  m.advance(WEEK + 3600)
  assert.equal(codeOf(() => m.rele.perfil(orion.uid)), 'nao_encontrado')
})
