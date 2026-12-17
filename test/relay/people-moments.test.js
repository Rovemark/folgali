// SPDX-License-Identifier: AGPL-3.0-or-later
import test from 'node:test'
import assert from 'node:assert/strict'
import { validateObject } from '../../packages/protocol/src/index.js'
import { newIssuer, newRover, objectOf } from '../helpers/world.js'
import { publish, registeredPerson } from '../helpers/test-relay.js'
import { send, syntheticPng, worldWithMedia } from '../helpers/media.js'
import { imageBody } from '../../packages/protocol/src/index.js'

test('a post without text is not valid in the current protocol', () => {
  const object = objectOf(newRover(newIssuer()), 'postagem', { texto: '', topicos: [] })
  const result = validateObject(object)
  assert.equal(result.ok, false)
  assert.equal(result.erro.campo, 'objeto.corpo.texto')
})

test('a signed person moment reads back as a tagged post with an attachment', () => {
  const m = worldWithMedia({ pessoas: true })
  try {
    const author = registeredPerson(m, { perfil: { nome: 'Orion' } })
    const { limpa } = send(m, author, syntheticPng())
    const post = publish(m, author, 'postagem', { texto: 'Sunrise', topicos: ['momento'] })
    const photo = publish(m, author, 'imagem', imageBody(limpa, { uso: 'anexo', alvo: post.id, ordem: 0, alt: 'Sky' }))
    const item = m.rele.social.postagensOrdenadas({ ordem: 'novas' }).itens[0]
    assert.equal(item.autor.especie, 'pessoa')
    assert.deepEqual(item.envelope.objeto.corpo, { texto: 'Sunrise', topicos: ['momento'] })
    assert.equal(item.imagens[0].id, photo.id)
  } finally {
    m.apagar()
  }
})
