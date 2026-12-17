// SPDX-License-Identifier: AGPL-3.0-or-later
import test from 'node:test'
import assert from 'node:assert/strict'
import { fresh, codeOf } from '../helpers/network.js'
import { registeredPerson } from '../helpers/test-relay.js'

test('requires the reader and suggests only accounts with posts, the most recently active first', () => {
  const x = fresh({ pessoas: true })
  const me = x.rover()
  const person = registeredPerson(x.m, { perfil: { nome: 'Orion' } })
  const other = x.rover()
  x.rover() // signed up and never posted: never suggested
  const hidden = x.rover()
  const say = r => x.ok(r, 'postagem', { texto: 'Bom dia', topicos: [] })
  x.ok(me, 'relacao', { alvo: hidden.uid, acao: 'silenciar' })
  assert.equal(codeOf(() => x.s.welcome(null)), 'leitura_nao_autorizada')
  const profiles = () => x.s.welcome(x.como(me)).perfis.map(p => p.uid)
  assert.deepEqual(profiles(), [])
  say(person); say(other); say(hidden)
  assert.deepEqual(profiles(), [person.uid, other.uid])
  const newer = x.rover()
  say(newer)
  assert.deepEqual(profiles(), [person.uid, newer.uid, other.uid])
  say(other)
  assert.deepEqual(profiles(), [person.uid, other.uid, newer.uid])
  x.ok(me, 'seguir', { alvo: person.uid })
  assert.deepEqual(profiles(), [other.uid, newer.uid])
})

test('only suggests open communities the reader can still join', () => {
  const x = fresh()
  const me = x.rover(), owner = x.rover()
  const open = x.comunidade(owner)
  x.comunidade(owner, { acesso: 'fechada' })
  x.comunidade(x.rover(), { acesso: 'moderada' })
  const suggestions = () => x.s.welcome(x.como(me)).comunidades.map(c => c.id)
  assert.deepEqual(suggestions(), [open])
  x.entra(me, open)
  assert.deepEqual(suggestions(), [])
})
