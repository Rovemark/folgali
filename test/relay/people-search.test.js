// SPDX-License-Identifier: AGPL-3.0-or-later
import test from 'node:test'
import assert from 'node:assert/strict'
import { fresh } from '../helpers/network.js'
import { editBody } from '../../packages/protocol/src/edits.js'

function setup() {
  const x = fresh(), author = x.rover()
  const search = q => x.s.buscar({ q, tipo: 'conversas' }, x.m.relogio.agora).itens.map(i => i.id)
  const post = x.ok(author, 'postagem', { texto: 'Coffee #red-sky', topicos: ['rain'] }).id
  const reply = x.ok(author, 'resposta', { alvo: post, texto: 'Café #red' }).id
  return { x, author, post, reply, search }
}

test('matches exact declared and inline tags, uses FTS for plain words, backfills once', () => {
  const { x, post, reply, search } = setup()
  x.s.unindex('resposta', reply)
  x.s.backfillConversations()
  x.s.backfillConversations()
  assert.deepEqual(search('cafe'), [reply])
  assert.deepEqual(search('#RED'), [reply])
  assert.deepEqual(search('#red-sky'), [post])
  assert.deepEqual(search('#rain'), [post])
  assert.deepEqual(search('red'), [reply, post])
  const query = { q: 'coffee' }
  assert.equal(x.s.buscar(query, x.m.relogio.agora).conversas, undefined)
  assert.equal(x.s.buscar({ ...query, conversas: true }, x.m.relogio.agora).conversas[0].id, post)
})

test('tracks edit, reversal and removal, hides replies beneath removed posts', () => {
  const { x, author, post, reply, search } = setup()
  const edit = x.ok(author, 'edicao', editBody(reply, { texto: 'Apricot' })).id
  assert.deepEqual(search('cafe'), [])
  assert.deepEqual(search('apri'), [reply])
  x.ok(author, 'remocao-pelo-autor', { alvo: edit })
  assert.deepEqual(search('cafe'), [reply])
  x.ok(author, 'remocao-pelo-autor', { alvo: post })
  assert.deepEqual(search('red'), [])
})

test('an adult edit hides both the parent and its replies from public searches', () => {
  const { x, author, post, search } = setup()
  assert.equal(search('red').length, 2)
  x.ok(author, 'edicao', editBody(post, { texto: 'Coffee #red-sky', adulto: true }))
  assert.deepEqual(search('red'), [])
})

test('only shows public live forum discussions, with their replies', () => {
  const { x, author, search } = setup()
  const open = x.topico(author, x.comunidade(author), { titulo: 'Apricot', tags: ['rain'] })
  const reply = x.replies(author, open, 'Apricot #rain')
  const closed = x.topico(author, x.comunidade(author, { acesso: 'fechada' }), { titulo: 'Apricot' })
  x.replies(author, closed, 'Apricot #rain')
  assert.deepEqual(search('Apricot'), [reply, open])
  x.rele.bloquear({ tipo: 'objeto', alvo: open, motivo: 'test' })
  assert.deepEqual(search('Apricot'), [])
})
