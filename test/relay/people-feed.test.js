// SPDX-License-Identifier: AGPL-3.0-or-later
import test from 'node:test'
import assert from 'node:assert/strict'
import { fresh, codeOf } from '../helpers/network.js'

function setup() {
  const x = fresh()
  const me = x.rover(), friend = x.rover(), followed = x.rover(), stranger = x.rover()
  x.amigos(friend, me, 0)
  x.ok(me, 'seguir', { alvo: followed.uid })
  const posts = [friend, followed, stranger].map(r => x.ok(r, 'postagem', { texto: 'Hello', topicos: [] }).id)
  const read = (following, options) => x.s.timeline(following, { credencial: x.como(me), ...options })
  return { x, me, friend, followed, stranger, posts, read }
}
const ids = page => page.itens.map(i => i.envelope.objeto.id)

test('following requires a signature and pages across active friends and follows', () => {
  const { x, posts, read } = setup()
  assert.equal(codeOf(() => x.s.timeline(true)), 'leitura_nao_autorizada')
  const first = read(true, { limite: 1 })
  assert.deepEqual(ids(first), [posts[1]])
  assert.deepEqual(ids(read(true, { antes: first.proximo })), [posts[0]])
})

test('discovery favors connections, still includes others and respects mute and reverse block', () => {
  const { x, me, friend, stranger, posts, read } = setup()
  assert.deepEqual(ids(x.s.timeline(false)), [...posts].reverse())
  assert.deepEqual(ids(read(false)), [posts[1], posts[0], posts[2]])
  x.ok(me, 'relacao', { acao: 'silenciar', alvo: friend.uid })
  x.ok(stranger, 'relacao', { acao: 'bloquear', alvo: me.uid })
  for (const following of [true, false]) assert.deepEqual(ids(read(following)), [posts[1]])
})

test('page updates stay on the line: followed pages under Following, every open page under For you', () => {
  const x = fresh()
  const me = x.rover(), editor = x.rover()
  x.advance(86400)
  const followedPage = x.ok(editor, 'pagina-criar', { nome: 'Receitas', descricao: '', tema: 'cozinha' }).id
  const otherPage = x.ok(editor, 'pagina-criar', { nome: 'Trilhas', descricao: '', tema: 'rovers' }).id
  const followed = x.ok(editor, 'pagina-publicar', { pagina: followedPage, texto: 'Bolo de fubá', tags: [] }).id
  const unfollowed = x.ok(editor, 'pagina-publicar', { pagina: otherPage, texto: 'Rota da serra', tags: [] }).id
  x.ok(me, 'pagina-seguir', { pagina: followedPage, acao: 'seguir' })
  const read = following => x.s.timeline(following, { credencial: x.como(me) })
  assert.deepEqual(ids(read(true)), [followed])
  assert.equal(read(true).itens[0].pagina.nome, 'Receitas')
  assert.deepEqual(ids(read(false)), [followed, unfollowed])
  assert.deepEqual(ids(x.s.timeline(false)).sort(), [followed, unfollowed].sort())
  x.s.a.executar('UPDATE paginas SET encerrada_em = 1 WHERE id = :id', { id: otherPage })
  assert.deepEqual(ids(read(false)), [followed])
})
