// SPDX-License-Identifier: AGPL-3.0-or-later
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRelayServer } from '../../packages/relay/src/http.js'
import { fresh } from '../helpers/network.js'
import { credentialOf, registeredPerson } from '../helpers/test-relay.js'

// Exercise the actual HTTP router, credential verification and JSON serialization
// without needing a listening socket.
function fixture() {
  const x = fresh({ pessoas: true })
  const server = createRelayServer({ rele: x.rele, loadProbe: () => 0 })
  const me = registeredPerson(x.m, { perfil: { nome: 'Orion' } })
  const author = x.rover()
  x.ok(me, 'seguir', { alvo: author.uid })
  const post = x.ok(author, 'postagem', { texto: 'Morning #coffee', topicos: [] }).id
  x.ok(me, 'reacao', { alvo: post, reacao: 'curtir' })
  const read = (url, sign) => new Promise(resolve => {
    const headers = sign ? { authorization: credentialOf(x.m, me, sign) } : {}
    let status
    server.emit('request', { method: 'GET', url, headers, socket: { remoteAddress: '127.0.0.1' } }, {
      writeHead(code) { status = code },
      end(data) { resolve({ status, body: JSON.parse(data) }) }
    })
  })
  return { read, post }
}

test('private feed and welcome reject unsigned and mismatched paths', async () => {
  const { read, post } = fixture()
  for (const path of ['/v1/linha/seguindo', '/v1/descobrir/boas-vindas']) {
    assert.equal((await read(path)).status, 401)
    assert.equal((await read(path, path + '?antes=42')).status, 401)
    const { status, body } = await read(path, path)
    assert.equal(status, 200)
    if (path.endsWith('seguindo')) assert.equal(body.itens[0].envelope.objeto.id, post)
    else assert.deepEqual(body.perfis, [])
  }
})

test('public discovery, exact hashtag search and score use the real route shapes', async () => {
  const { read, post } = fixture()
  assert.equal((await read('/v1/linha/para-voce')).body.itens[0].envelope.objeto.id, post)
  assert.equal((await read('/v1/busca?q=%23coffee&tipo=conversas')).body.itens[0].id, post)
  assert.equal((await read('/v1/busca?q=morning&tipo=todos&conversas=1')).body.conversas[0].id, post)
  assert.equal((await read('/v1/postagens?ordem=top&placar=1&janela=sempre')).body.itens[0].pontos, 1)
})
